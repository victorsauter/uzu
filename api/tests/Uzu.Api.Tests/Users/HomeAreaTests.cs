using System.Collections.Concurrent;
using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Uzu.Api.Features.Users;
using Uzu.Api.Infrastructure.Persistence;
using Uzu.Api.Tests.Infrastructure;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using Npgsql;

namespace Uzu.Api.Tests.Users;

/// <summary>
/// Spec §4.2, §4.16, ADR 0047: the approximate area of a human. The received position must never be stored, returned,
/// logged or echoed: every test that sends one looks for its digits in the database, the responses and the logs.
/// </summary>
public sealed class HomeAreaTests(ApiFixture fixture) : ApiTestBase(fixture)
{
    // A raw position with distinctive digits, about 300 m from the centre of its 2 km cell, so that a leak is visible.
    private const double RawLatitude = 47.5312345678;
    private const double RawLongitude = 7.1858765432;

    /// <summary>Digit runs of the raw position, found whatever the formatting (culture, precision, scientific notation).</summary>
    private static readonly string[] RawDigits = ["5312345", "8587654"];

    private static readonly HomeAreaCell ExpectedCell = new HomeAreaGrid(2).Snap(RawLatitude, RawLongitude);

    private static object Area(double latitude = RawLatitude, double longitude = RawLongitude, string label = "Seppois-le-Haut") =>
        new { latitude, longitude, label };

    private static Task<HttpResponseMessage> PutAreaAsync(HttpClient client, object body) =>
        client.PutAsJsonAsync("/api/v1/me/home-area", body, Ct);

    private Task<StoredArea?> StoredAreaAsync(Guid userId) => WithDbAsync(db => db.Database.SqlQuery<StoredArea>(
        $"""
        SELECT ST_Y(home_area::geometry) AS latitude, ST_X(home_area::geometry) AS longitude,
               ST_AsText(home_area) AS text, ST_AsEWKT(home_area) AS ewkt, home_area_label AS label
        FROM users WHERE id = {userId}
        """).SingleOrDefaultAsync(Ct));

    private sealed record StoredArea(double? Latitude, double? Longitude, string? Text, string? Ewkt, string? Label);

    private static void AssertNoRawDigits(string text, string where)
    {
        foreach (var digits in RawDigits)
        {
            Assert.False(text.Contains(digits, StringComparison.Ordinal), $"The raw position appears in {where}: {text}");
        }
    }

    [Fact]
    public async Task Stored_point_is_cell_center()
    {
        var (client, session) = await SignedInAsync();

        var response = await PutAreaAsync(client, Area());

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var body = await response.Content.ReadAsStringAsync(Ct);
        AssertNoRawDigits(body, "the response");
        var area = JsonSerializer.Deserialize<HomeAreaResponse>(body, Json)!;
        Assert.Equal(new HomeAreaResponse("Seppois-le-Haut", ExpectedCell.Latitude, ExpectedCell.Longitude, ExpectedCell.RadiusMeters), area);
        Assert.NotEqual(RawLatitude, area.Latitude);
        Assert.NotEqual(RawLongitude, area.Longitude);

        // The database holds the centre, exactly, and nothing derived from the received point.
        var stored = (await StoredAreaAsync(session.User.Id))!;
        Assert.Equal(ExpectedCell.Latitude, stored.Latitude);
        Assert.Equal(ExpectedCell.Longitude, stored.Longitude);
        Assert.Equal("SRID=4326;" + stored.Text, stored.Ewkt);
        AssertNoRawDigits(stored.Text!, "the database");
        Assert.Equal("Seppois-le-Haut", stored.Label);

        // GET /me gives the same area back.
        var me = (await client.GetFromJsonAsync<MeResponse>("/api/v1/me", Json, Ct))!;
        Assert.Equal(area, me.HomeArea);

        // Another point of the same cell is indistinguishable: same row, same response.
        var other = await PutAreaAsync(client, Area(ExpectedCell.North - 0.0001, ExpectedCell.West + 0.0001));
        Assert.Equal(area, await other.Content.ReadFromJsonAsync<HomeAreaResponse>(Json, Ct));
        Assert.Equal(stored, await StoredAreaAsync(session.User.Id));
    }

    [Fact]
    public async Task Raw_position_is_never_logged()
    {
        var logs = new CapturingLoggerProvider();
        await using var factory = Factory.WithWebHostBuilder(builder => builder.ConfigureLogging(logging =>
        {
            logging.AddProvider(logs);
            logging.AddFilter<CapturingLoggerProvider>(null, LogLevel.Trace);
        }));
        var signIn = await factory.CreateClient().PostAsJsonAsync("/api/v1/auth/dev", new { subject = "alice", displayName = "Alice" }, Ct);
        var token = (await signIn.Content.ReadFromJsonAsync<Uzu.Api.Features.Auth.SessionResponse>(Json, Ct))!.AccessToken;
        var client = factory.CreateClient();
        client.DefaultRequestHeaders.Authorization = new("Bearer", token);

        // Accepted, refused by validation, and unreadable (a number sent as a string, an unknown extra field).
        Assert.Equal(HttpStatusCode.OK, (await PutAreaAsync(client, Area())).StatusCode);
        await AssertValidationProblemAsync(await PutAreaAsync(client, Area(latitude: 95.5312345678, longitude: -188.8587654321)), "latitude", "longitude");
        await AssertValidationProblemAsync(await PutAreaAsync(client, Area(label: "x")), "label");
        await AssertValidationProblemAsync(await PutAreaAsync(client, new { latitude = "47.5312345678", longitude = RawLongitude, label = "Seppois" }), "latitude");
        Assert.Equal(HttpStatusCode.OK, (await client.GetAsync("/api/v1/me", Ct)).StatusCode);

        var entries = logs.Entries.ToList();
        Assert.Contains(entries, e => e.Contains("/api/v1/me/home-area", StringComparison.Ordinal)); // the capture works
        foreach (var entry in entries)
        {
            AssertNoRawDigits(entry, "a log entry");
        }
    }

    [Fact]
    public async Task Invalid_coordinates_are_rejected_without_echo()
    {
        var (client, session) = await SignedInAsync();
        var cases = new (double Latitude, double Longitude, string[] Fields)[]
        {
            (90.5312345678, RawLongitude, ["latitude"]),
            (-90.5312345678, RawLongitude, ["latitude"]),
            (RawLatitude, 180.8587654321, ["longitude"]),
            (RawLatitude, -180.8587654321, ["longitude"]),
            (1234.5312345678, -1234.8587654321, ["latitude", "longitude"]),
        };

        foreach (var (latitude, longitude, fields) in cases)
        {
            var response = await PutAreaAsync(client, Area(latitude, longitude));

            var body = await response.Content.ReadAsStringAsync(Ct);
            AssertNoRawDigits(body, "the error");
            await AssertValidationProblemAsync(response, fields);
        }

        // Missing coordinates or numbers sent as strings: refused too, without the value.
        var missing = await PutAreaAsync(client, new { label = "Seppois-le-Haut" });
        await AssertValidationProblemAsync(missing, "latitude", "longitude");
        var asText = await PutAreaAsync(client, new { latitude = RawLatitude, longitude = "7.1858765432", label = "Seppois-le-Haut" });
        AssertNoRawDigits(await asText.Content.ReadAsStringAsync(Ct), "the error");
        await AssertValidationProblemAsync(asText, "longitude");

        Assert.Null((await StoredAreaAsync(session.User.Id))!.Latitude);

        // The bounds themselves are valid positions.
        foreach (var (latitude, longitude) in new[] { (90.0, 180.0), (-90.0, -180.0), (0.0, 0.0) })
        {
            Assert.Equal(HttpStatusCode.OK, (await PutAreaAsync(client, Area(latitude, longitude))).StatusCode);
        }
    }

    [Fact]
    public async Task Label_length_is_enforced()
    {
        var (client, session) = await SignedInAsync();

        foreach (var label in new[] { "a", "  a  ", "", "   ", new string('a', 81) })
        {
            await AssertValidationProblemAsync(await PutAreaAsync(client, Area(label: label)), "label");
        }

        await AssertValidationProblemAsync(await PutAreaAsync(client, new { latitude = RawLatitude, longitude = RawLongitude }), "label");
        Assert.Null((await StoredAreaAsync(session.User.Id))!.Label);

        var shortest = await PutAreaAsync(client, Area(label: "  Uz  "));
        Assert.Equal("Uz", (await shortest.Content.ReadFromJsonAsync<HomeAreaResponse>(Json, Ct))!.Label);
        var longest = new string('a', 80);
        var longestResponse = await PutAreaAsync(client, Area(label: $" {longest} "));
        Assert.Equal(longest, (await longestResponse.Content.ReadFromJsonAsync<HomeAreaResponse>(Json, Ct))!.Label);
        Assert.Equal(longest, (await StoredAreaAsync(session.User.Id))!.Label);
    }

    [Fact]
    public async Task Public_profile_exposes_label_only()
    {
        var (owner, ownerSession) = await SignedInAsync("owner", "Owner");
        await PutAreaAsync(owner, Area());
        var (visitor, _) = await SignedInAsync("visitor", "Visitor");

        var response = await visitor.GetAsync($"/api/v1/users/{ownerSession.User.Id}", Ct);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var body = await ReadJsonAsync(response);
        Assert.Equal("Seppois-le-Haut", body.GetProperty("homeAreaLabel").GetString());
        Assert.False(body.TryGetProperty("homeArea", out _));
        var text = body.GetRawText();
        foreach (var name in new[] { "latitude", "longitude", "radiusMeters" })
        {
            Assert.DoesNotContain(name, text, StringComparison.OrdinalIgnoreCase);
        }

        var centerDigits = ExpectedCell.Latitude.ToString("R", System.Globalization.CultureInfo.InvariantCulture)[..6];
        Assert.DoesNotContain(centerDigits, text, StringComparison.Ordinal);
        AssertNoRawDigits(text, "the public profile");

        // The person themselves sees the centre and the radius.
        var me = await ReadJsonAsync(await owner.GetAsync("/api/v1/me", Ct));
        Assert.Equal(["label", "latitude", "longitude", "radiusMeters"], me.GetProperty("homeArea").EnumerateObject().Select(p => p.Name));

        // Without an area, the label is null.
        var visitorProfile = await ReadJsonAsync(await owner.GetAsync($"/api/v1/users/{(await SignInDevAsync("visitor", "Visitor")).User.Id}", Ct));
        Assert.Equal(JsonValueKind.Null, visitorProfile.GetProperty("homeAreaLabel").ValueKind);
    }

    [Fact]
    public async Task Delete_clears_home_area()
    {
        var (client, session) = await SignedInAsync();
        await PutAreaAsync(client, Area());

        var response = await client.DeleteAsync("/api/v1/me/home-area", Ct);

        Assert.Equal(HttpStatusCode.NoContent, response.StatusCode);
        Assert.Equal(new StoredArea(null, null, null, null, null), await StoredAreaAsync(session.User.Id));
        Assert.Null((await client.GetFromJsonAsync<MeResponse>("/api/v1/me", Json, Ct))!.HomeArea);
        var profile = await ReadJsonAsync(await client.GetAsync($"/api/v1/users/{session.User.Id}", Ct));
        Assert.Equal(JsonValueKind.Null, profile.GetProperty("homeAreaLabel").ValueKind);

        // Idempotent.
        Assert.Equal(HttpStatusCode.NoContent, (await client.DeleteAsync("/api/v1/me/home-area", Ct)).StatusCode);
    }

    [Fact]
    public async Task Area_and_label_are_set_together()
    {
        var (_, session) = await SignedInAsync();

        // The database refuses one without the other (spec §3.1: the label is set if and only if the area is).
        var withoutLabel = await Assert.ThrowsAsync<PostgresException>(() => WithDbAsync(db => db.Database.ExecuteSqlAsync(
            $"UPDATE users SET home_area = ST_GeogFromText('SRID=4326;POINT(7 47)') WHERE id = {session.User.Id}", Ct)));
        var withoutPoint = await Assert.ThrowsAsync<PostgresException>(() => WithDbAsync(db => db.Database.ExecuteSqlAsync(
            $"UPDATE users SET home_area_label = 'Seppois' WHERE id = {session.User.Id}", Ct)));

        Assert.Equal(PostgresErrorCodes.CheckViolation, withoutLabel.SqlState);
        Assert.Equal(PostgresErrorCodes.CheckViolation, withoutPoint.SqlState);
    }

    [Fact]
    public async Task Account_deletion_erases_area()
    {
        var (client, session) = await SignedInAsync();
        await PutAreaAsync(client, Area());

        Assert.Equal(HttpStatusCode.NoContent, (await client.DeleteAsync("/api/v1/me", Ct)).StatusCode);

        Assert.Null(await StoredAreaAsync(session.User.Id));
        var remaining = await WithDbAsync(db => db.Users.CountAsync(u => u.HomeArea != null || u.HomeAreaLabel != null, Ct));
        Assert.Equal(0, remaining);
    }

    [Fact]
    public async Task Suspension_keeps_area_and_refuses_changes()
    {
        var (admin, _) = await AdminAsync();
        var (client, session) = await SignedInAsync();
        await PutAreaAsync(client, Area());

        Assert.Equal(HttpStatusCode.OK, (await admin.PostAsync($"/api/v1/admin/users/{session.User.Id}/suspend", null, Ct)).StatusCode);

        await AssertProblemAsync(await PutAreaAsync(client, Area(label: "Ailleurs")), HttpStatusCode.Forbidden, "account.suspended");
        await AssertProblemAsync(await client.DeleteAsync("/api/v1/me/home-area", Ct), HttpStatusCode.Forbidden, "account.suspended");
        var stored = (await StoredAreaAsync(session.User.Id))!;
        Assert.Equal((ExpectedCell.Latitude, ExpectedCell.Longitude, "Seppois-le-Haut"), (stored.Latitude!.Value, stored.Longitude!.Value, stored.Label));
    }

    [Fact]
    public async Task Home_area_requires_authentication()
    {
        await AssertProblemAsync(await PutAreaAsync(CreateClient(), Area()), HttpStatusCode.Unauthorized, "auth.unauthenticated");
        await AssertProblemAsync(await CreateClient().DeleteAsync("/api/v1/me/home-area", Ct), HttpStatusCode.Unauthorized, "auth.unauthenticated");
    }

    [Fact]
    public async Task Cell_size_setting_changes_the_grid()
    {
        await using var factory = WithCellSize("10");
        var signIn = await factory.CreateClient().PostAsJsonAsync("/api/v1/auth/dev", new { subject = "alice", displayName = "Alice" }, Ct);
        var client = factory.CreateClient();
        client.DefaultRequestHeaders.Authorization = new("Bearer", (await signIn.Content.ReadFromJsonAsync<Uzu.Api.Features.Auth.SessionResponse>(Json, Ct))!.AccessToken);

        var area = (await (await PutAreaAsync(client, Area())).Content.ReadFromJsonAsync<HomeAreaResponse>(Json, Ct))!;

        var expected = new HomeAreaGrid(10).Snap(RawLatitude, RawLongitude);
        Assert.Equal((expected.Latitude, expected.Longitude, expected.RadiusMeters), (area.Latitude, area.Longitude, area.RadiusMeters));
        Assert.Equal(10, factory.Services.GetRequiredService<HomeAreaGrid>().CellSizeKm);
    }

    [Theory]
    [InlineData("0.2", 1)]
    [InlineData("50", 10)]
    public async Task Cell_size_out_of_range_is_brought_back_into_range(string configured, double expected)
    {
        await using var factory = WithCellSize(configured);

        Assert.Equal(expected, factory.Services.GetRequiredService<HomeAreaGrid>().CellSizeKm);
    }

    private WebApplicationFactory<Program> WithCellSize(string value) => Factory.WithWebHostBuilder(builder =>
        builder.ConfigureAppConfiguration(config => config.AddInMemoryCollection(new Dictionary<string, string?> { ["HomeArea:CellSizeKm"] = value })));

    [Fact]
    public async Task Migration_adds_and_removes_the_area_columns()
    {
        const string BeforeHomeArea = "20261201231644_AddPhotosAndCovers";
        var database = $"migration_{Guid.NewGuid():N}";
        await using (var connection = new NpgsqlConnection(Fixture.ConnectionString))
        {
            await connection.OpenAsync(Ct);
            await using var create = new NpgsqlCommand($"CREATE DATABASE {database}", connection);
            await create.ExecuteNonQueryAsync(Ct);
        }

        var connectionString = new NpgsqlConnectionStringBuilder(Fixture.ConnectionString) { Database = database, Pooling = false }.ConnectionString;
        var options = new DbContextOptionsBuilder<UzuDbContext>()
            .UseNpgsql(connectionString, npgsql => npgsql.UseNetTopologySuite())
            .UseSnakeCaseNamingConvention()
            .Options;
        await using var db = new UzuDbContext(options, TimeProvider.System);
        var migrator = db.GetService<IMigrator>();

        await migrator.MigrateAsync(cancellationToken: Ct);
        Assert.Equal(2, await AreaColumnsAsync(db));

        await migrator.MigrateAsync(BeforeHomeArea, Ct);
        Assert.Equal(0, await AreaColumnsAsync(db));

        await db.Database.EnsureDeletedAsync(Ct);
    }

    private static Task<int> AreaColumnsAsync(UzuDbContext db) => db.Database
        .SqlQuery<int>($"SELECT count(*)::int AS \"Value\" FROM information_schema.columns WHERE table_name = 'users' AND column_name LIKE 'home_area%'")
        .SingleAsync(Ct);

    /// <summary>Keeps every log entry, formatted message, structured values and exception included.</summary>
    private sealed class CapturingLoggerProvider : ILoggerProvider
    {
        public ConcurrentQueue<string> Entries { get; } = new();

        public ILogger CreateLogger(string categoryName) => new Logger(categoryName, Entries);

        public void Dispose()
        {
        }

        private sealed class Logger(string category, ConcurrentQueue<string> entries) : ILogger
        {
            public IDisposable? BeginScope<TState>(TState state)
                where TState : notnull
            {
                entries.Enqueue($"{category} scope: {state}");
                return null;
            }

            public bool IsEnabled(LogLevel logLevel) => true;

            public void Log<TState>(LogLevel logLevel, EventId eventId, TState state, Exception? exception, Func<TState, Exception?, string> formatter)
            {
                var values = state is IEnumerable<KeyValuePair<string, object?>> pairs
                    ? string.Join(", ", pairs.Select(p => $"{p.Key}={p.Value}"))
                    : "";
                entries.Enqueue($"{category} [{logLevel}] {formatter(state, exception)} | {values} | {exception}");
            }
        }
    }
}
