using System.Collections.Concurrent;
using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Uzu.Api.Features.Auth;
using Uzu.Api.Features.Places;
using Uzu.Api.Tests.Infrastructure;
using Microsoft.AspNetCore.Hosting;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;

namespace Uzu.Api.Tests.Places;

/// <summary>
/// ADR 0047, 0054, V2 spec §4.4, §4.14, §4.16: the map never shows a private individual as a point at an address, never
/// shows someone who chose not to be there, who is suspended or whom a block hides, and never keeps, logs or echoes the
/// position of the reader. Every test looks at the raw JSON.
/// </summary>
public sealed class PlacesPrivacyTests(ApiFixture fixture) : PlacesTestBase(fixture)
{
    // Positions with distinctive digits, sent as the area of an individual and as the reader's point.
    private const double RawCarerLatitude = 47.5612345678;
    private const double RawCarerLongitude = 7.2212345678;
    private const double RawOwnerLatitude = 47.5287654321;
    private const double RawOwnerLongitude = 7.1587654321;
    private const double RawReaderLatitude = 47.5412345678;
    private const double RawReaderLongitude = 7.1987654321;

    /// <summary>Digit runs of the raw positions, found whatever the formatting (culture, precision, scientific notation).</summary>
    private static readonly string[] RawDigits = ["5612345", "2212345", "5287654", "1587654", "5412345", "1987654"];

    private static readonly string[] ResponseKeys =
        ["kind", "id", "title", "subtitle", "latitude", "longitude", "approximate", "radiusMeters", "photoUrl", "userId", "organizationId", "careRequestId", "photoThumbnailUrl", "photoPlaceholder"];

    private static void AssertNoRawDigits(string text, string where)
    {
        foreach (var digits in RawDigits)
        {
            Assert.False(text.Contains(digits, StringComparison.Ordinal), $"A raw position appears in {where}: {text}");
        }
    }

    /// <summary>The identifiers of the pins, in a fixed order (the pins of one test may sit at the same distance).</summary>
    private static async Task<List<Guid>> IdsAsync(Person viewer, string query = "") =>
        (await PlacesOkAsync(viewer, query)).Select(p => p.Id).Order().ToList();

    private static List<Guid> Sorted(params Guid[] ids) => ids.Order().ToList();

    [Fact]
    public async Task Individuals_are_cell_centers_only()
    {
        var viewer = await PersonAsync("Viewer");
        var julie = await PersonAsync("Julie");
        await SetAreaAsync(julie, RawCarerLatitude, RawCarerLongitude);
        await PutCarerProfileAsync(julie, CarerBody());
        var alice = await OwnerAsync("Alice", withArea: false);
        await SetAreaAsync(alice.Person, RawOwnerLatitude, RawOwnerLongitude);
        var request = await PublishedRequestAsync(alice);
        var manager = await PersonAsync("Manager");
        var kennel = await OrganizationAsync(manager, "Pension", "Kennel", KennelLatitude, KennelLongitude);

        var raw = await RawPlacesAsync(viewer);
        AssertNoRawDigits(raw, "the response");
        var items = JsonDocument.Parse(raw).RootElement.EnumerateArray().ToList();
        Assert.Equal(3, items.Count);

        foreach (var item in items)
        {
            // The shape is the contract: no other property can carry an address.
            Assert.Equal(ResponseKeys.Order(StringComparer.Ordinal), item.EnumerateObject().Select(p => p.Name).Order(StringComparer.Ordinal));
            var kind = Enum.Parse<PlaceKind>(item.GetProperty("kind").GetString()!);
            var approximate = item.GetProperty("approximate").GetBoolean();
            var radius = item.GetProperty("radiusMeters");
            if (kind is PlaceKind.Carer or PlaceKind.CareRequest)
            {
                // An individual: the centre of a cell, always with the radius of the circle to draw.
                Assert.True(approximate);
                Assert.Equal(JsonValueKind.Number, radius.ValueKind);
                var latitude = item.GetProperty("latitude").GetDouble();
                var longitude = item.GetProperty("longitude").GetDouble();
                var cell = Grid.Snap(latitude, longitude);
                Assert.Equal((cell.Latitude, cell.Longitude, cell.RadiusMeters), (latitude, longitude, radius.GetInt32()));
            }
            else
            {
                Assert.False(approximate);
                Assert.Equal(JsonValueKind.Null, radius.ValueKind);
            }
        }

        // Each individual's point is the centre of the cell of the area they sent, and not that area.
        var carer = Assert.Single(items, i => i.GetProperty("kind").GetString() == "Carer");
        var expectedCarer = Grid.Snap(RawCarerLatitude, RawCarerLongitude);
        Assert.Equal((expectedCarer.Latitude, expectedCarer.Longitude), (carer.GetProperty("latitude").GetDouble(), carer.GetProperty("longitude").GetDouble()));
        Assert.NotEqual(RawCarerLatitude, carer.GetProperty("latitude").GetDouble());
        Assert.Equal(julie.Id, carer.GetProperty("id").GetGuid());
        var care = Assert.Single(items, i => i.GetProperty("kind").GetString() == "CareRequest");
        var expectedOwner = Grid.Snap(RawOwnerLatitude, RawOwnerLongitude);
        Assert.Equal((expectedOwner.Latitude, expectedOwner.Longitude), (care.GetProperty("latitude").GetDouble(), care.GetProperty("longitude").GetDouble()));
        Assert.NotEqual(RawOwnerLatitude, care.GetProperty("latitude").GetDouble());
        Assert.Equal(request.Id, care.GetProperty("id").GetGuid());
        var pin = Assert.Single(items, i => i.GetProperty("kind").GetString() == "Kennel");
        Assert.Equal((KennelLatitude, KennelLongitude, kennel), (pin.GetProperty("latitude").GetDouble(), pin.GetProperty("longitude").GetDouble(), pin.GetProperty("id").GetGuid()));

        // Whoever reads (the carer herself, the creator, a stranger, from any point) gets the same cells.
        foreach (var reader in new[] { julie, alice.Person, viewer })
        {
            AssertNoRawDigits(await RawPlacesAsync(reader, $"lat={RawReaderLatitude}&lng={RawReaderLongitude}&radiusKm=100"), "a response");
        }

        // The stored points are cell centres too, so no read can do better.
        foreach (var id in new[] { julie.Id, alice.Id })
        {
            var stored = await StoredAreaAsync(id);
            var cell = Grid.Snap(stored.Y, stored.X);
            Assert.Equal((cell.Latitude, cell.Longitude), (stored.Y, stored.X));
        }
    }

    [Fact]
    public async Task Suspended_accounts_are_absent()
    {
        var viewer = await PersonAsync("Viewer");
        var julie = await CarerAsync("Julie");
        var alice = await OwnerAsync("Alice");
        var request = await PublishedRequestAsync(alice);
        var bob = await OwnerAsync("Bob");
        await PutCarerProfileAsync(bob.Person, CarerBody());
        var bobRequest = await PublishedRequestAsync(bob);
        Assert.Equal(Sorted(julie.Id, request.Id, bob.Id, bobRequest.Id), await IdsAsync(viewer));

        await SuspendAsync(julie.Id);
        await SuspendAsync(alice.Id);
        Assert.Equal(Sorted(bob.Id, bobRequest.Id), await IdsAsync(viewer));

        // A suspended carer who is also a creator takes both pins with them.
        await SuspendAsync(bob.Id);
        Assert.Empty(await PlacesOkAsync(viewer));
        Assert.DoesNotContain(request.Id.ToString(), await RawPlacesAsync(viewer), StringComparison.Ordinal);

        // The carers show again on reinstatement; the requests cancelled by the suspension are not restored (spec §4.16).
        await SuspendAsync(julie.Id, suspended: false);
        await SuspendAsync(alice.Id, suspended: false);
        await SuspendAsync(bob.Id, suspended: false);
        var after = await PlacesOkAsync(viewer);
        Assert.Equal(Sorted(julie.Id, bob.Id), after.Select(p => p.Id).Order().ToList());
        Assert.All(after, p => Assert.Equal(PlaceKind.Carer, p.Kind));
    }

    [Fact]
    public async Task Blocked_people_are_absent_in_both_directions()
    {
        var viewer = await PersonAsync("Viewer");
        var julie = await CarerAsync("Julie");
        var alice = await OwnerAsync("Alice");
        var request = await PublishedRequestAsync(alice);
        var other = await CarerAsync("Other");
        var all = Sorted(julie.Id, other.Id, request.Id);
        Assert.Equal(all, await IdsAsync(viewer));

        foreach (var (blocker, blocked) in new[] { (viewer, julie), (julie, viewer) })
        {
            await BlockAsync(blocker, blocked.Id);
            Assert.Equal(Sorted(other.Id, request.Id), await IdsAsync(viewer));
            await UnblockAsync(blocker, blocked.Id);
            Assert.Equal(all, await IdsAsync(viewer));
        }

        foreach (var (blocker, blocked) in new[] { (viewer, alice.Person), (alice.Person, viewer) })
        {
            await BlockAsync(blocker, blocked.Id);
            Assert.Equal(Sorted(julie.Id, other.Id), await IdsAsync(viewer));
            Assert.DoesNotContain(request.Id.ToString(), await RawPlacesAsync(viewer), StringComparison.Ordinal);
            await UnblockAsync(blocker, blocked.Id);
            Assert.Equal(all, await IdsAsync(viewer));
        }

        // A block between two other people changes nothing for the viewer.
        await BlockAsync(other, julie.Id);
        Assert.Equal(all, await IdsAsync(viewer));
    }

    [Fact]
    public async Task Carers_who_leave_the_map_are_absent()
    {
        var viewer = await PersonAsync("Viewer");
        var optOut = await CarerAsync("OptOut");
        var noArea = await CarerAsync("NoArea");
        var unavailable = await CarerAsync("Unavailable");
        var deleted = await CarerAsync("Deleted");
        Assert.Equal(4, (await PlacesOkAsync(viewer)).Count);

        await PutCarerProfileAsync(optOut, CarerBody(showOnMap: false));
        Assert.Equal(HttpStatusCode.NoContent, (await noArea.Client.DeleteAsync("/api/v1/me/home-area", Ct)).StatusCode);
        await PutCarerProfileAsync(unavailable, CarerBody(isAvailable: false, showOnMap: false));
        Assert.Equal(HttpStatusCode.NoContent, (await deleted.Client.DeleteAsync("/api/v1/me/carer-profile", Ct)).StatusCode);
        Assert.Empty(await PlacesOkAsync(viewer));

        // Clearing the area also turned showOnMap off: setting an area again does not bring the pin back by itself.
        await SetAreaAsync(noArea, SeppoisLatitude, SeppoisLongitude);
        Assert.Empty(await PlacesOkAsync(viewer));
        await PutCarerProfileAsync(noArea, CarerBody());
        Assert.Equal([noArea.Id], (await PlacesOkAsync(viewer)).Select(p => p.Id));
    }

    [Fact]
    public async Task Position_of_the_reader_is_not_stored_logged_or_echoed()
    {
        var logs = new CapturingLoggerProvider();
        await using var factory = Factory.WithWebHostBuilder(builder => builder.ConfigureLogging(logging =>
        {
            // The levels of appsettings.json for the framework, everything the application logs captured.
            logging.AddProvider(logs);
            logging.AddFilter<CapturingLoggerProvider>(null, LogLevel.Trace);
            logging.AddFilter<CapturingLoggerProvider>("Microsoft.AspNetCore", LogLevel.Warning);
            logging.AddFilter<CapturingLoggerProvider>("Microsoft.EntityFrameworkCore.Database.Command", LogLevel.Warning);
        }));
        var signIn = await factory.CreateClient().PostAsJsonAsync("/api/v1/auth/dev", new { subject = "reader", displayName = "Reader" }, Ct);
        var session = (await signIn.Content.ReadFromJsonAsync<SessionResponse>(Json, Ct))!;
        var client = factory.CreateClient();
        client.DefaultRequestHeaders.Authorization = new("Bearer", session.AccessToken);
        var carer = await CarerAsync("Julie");

        var ok = await client.GetAsync($"/api/v1/places?lat={RawReaderLatitude}&lng={RawReaderLongitude}&radiusKm=100", Ct);
        var body = await ok.Content.ReadAsStringAsync(Ct);
        Assert.Equal(HttpStatusCode.OK, ok.StatusCode);
        AssertNoRawDigits(body, "the response");
        Assert.Contains(carer.Id.ToString(), body, StringComparison.Ordinal);

        // Refused, without the value: out of range, one coordinate alone, unreadable.
        foreach (var query in new[]
        {
            "lat=95.5412345678&lng=7.1987654321",
            "lat=47.5412345678",
            "lng=7.1987654321",
            "lat=47.5412345678&lng=188.1987654321",
            "lat=47.5412345678&lng=7.1987654321&radiusKm=500",
            "lat=47.5412345678abc&lng=7.1987654321",
        })
        {
            var refused = await client.GetAsync($"/api/v1/places?{query}", Ct);
            Assert.Equal(HttpStatusCode.BadRequest, refused.StatusCode);
            AssertNoRawDigits(await refused.Content.ReadAsStringAsync(Ct), "the error");
        }

        // Nothing was kept: the reader has no area, and no stored row holds the point.
        await WithDbAsync(async db =>
        {
            Assert.Null(await db.Users.Where(u => u.Id == session.User.Id).Select(u => u.HomeArea).SingleAsync(Ct));
            var rows = await db.Database.SqlQueryRaw<string>("SELECT (u.*)::text AS \"Value\" FROM users u").ToListAsync(Ct);
            Assert.All(rows, row => AssertNoRawDigits(row, "a stored row"));
        });
        Assert.NotEmpty(logs.Entries); // the capture works
        foreach (var entry in logs.Entries)
        {
            AssertNoRawDigits(entry, "a log entry");
        }
    }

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
