using System.Net;
using System.Net.Http.Json;
using Uzu.Api.Features.Users;
using Uzu.Api.Infrastructure.Persistence;
using Uzu.Api.Tests.Infrastructure;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Npgsql;

namespace Uzu.Api.Tests.Users;

/// <summary>V2 spec §3.1, §3.3, §4.5: the rich human profile (about, interests, member since, hiding).</summary>
public sealed class RichProfileTests(ApiFixture fixture) : ApiTestBase(fixture)
{
    private static readonly string[] AllTags =
        ["Hiking", "Canicross", "Training", "Agility", "Swimming", "Nature", "CityWalks", "Puppies", "SeniorDogs", "Adoption", "Photography", "DogSports"];

    private static Task<HttpResponseMessage> PatchAsync(HttpClient client, object body) =>
        client.PatchAsJsonAsync("/api/v1/me", body, Ct);

    [Fact]
    public void Interest_tags_match_the_specification()
    {
        Assert.Equal(AllTags, Enum.GetNames<InterestTag>());
    }

    [Fact]
    public async Task Interest_tags_are_bounded()
    {
        var (client, session) = await SignedInAsync();
        var (viewer, _) = await SignedInAsync("viewer", "Viewer");

        await AssertValidationProblemAsync(await PatchAsync(client, new { interestTags = AllTags[..9] }), "interestTags");
        await AssertValidationProblemAsync(await PatchAsync(client, new { interestTags = new[] { "Hiking", "Nature", "Hiking" } }), "interestTags");
        Assert.Equal(HttpStatusCode.BadRequest, (await PatchAsync(client, new { interestTags = new[] { "Knitting" } })).StatusCode);
        Assert.Empty((await client.GetFromJsonAsync<MeResponse>("/api/v1/me", Json, Ct))!.InterestTags);

        // Eight at most, in the order chosen.
        var eight = AllTags[4..].Reverse().ToArray();
        var saved = await PatchAsync(client, new { interestTags = eight });
        Assert.Equal(HttpStatusCode.OK, saved.StatusCode);
        Assert.Equal(eight, (await saved.Content.ReadFromJsonAsync<MeResponse>(Json, Ct))!.InterestTags.Select(t => t.ToString()));
        var profile = await ReadJsonAsync(await viewer.GetAsync($"/api/v1/users/{session.User.Id}", Ct));
        Assert.Equal(eight, profile.GetProperty("interestTags").EnumerateArray().Select(t => t.GetString()));

        // Omitted: unchanged; empty: cleared.
        await PatchAsync(client, new { bio = "Hi" });
        Assert.Equal(8, (await client.GetFromJsonAsync<MeResponse>("/api/v1/me", Json, Ct))!.InterestTags.Count);
        await PatchAsync(client, new { interestTags = Array.Empty<string>() });
        Assert.Empty((await client.GetFromJsonAsync<MeResponse>("/api/v1/me", Json, Ct))!.InterestTags);
    }

    [Fact]
    public async Task Bio_holds_a_thousand_characters()
    {
        var (client, _) = await SignedInAsync();

        await AssertValidationProblemAsync(await PatchAsync(client, new { bio = new string('a', 1001) }), "bio");
        var response = await PatchAsync(client, new { bio = new string('a', 1000) });

        Assert.Equal(1000, (await response.Content.ReadFromJsonAsync<MeResponse>(Json, Ct))!.Bio.Length);
    }

    [Fact]
    public async Task Public_profile_shows_member_since_and_no_private_data()
    {
        var (owner, session) = await SignedInAsync("owner", "Owner", "owner@example.com");
        await owner.PutAsJsonAsync("/api/v1/me/home-area", new { latitude = 47.53, longitude = 7.18, label = "Seppois-le-Haut" }, Ct);
        var (viewer, _) = await SignedInAsync("viewer", "Viewer");
        var createdAt = await WithDbAsync(db => db.Users.Where(u => u.Id == session.User.Id).Select(u => u.CreatedAt).SingleAsync(Ct));

        var profile = await ReadJsonAsync(await viewer.GetAsync($"/api/v1/users/{session.User.Id}", Ct));

        // A date, not an instant.
        Assert.Equal(UserActivity.Today(new FixedTime(createdAt)).ToString("yyyy-MM-dd"), profile.GetProperty("memberSince").GetString());
        Assert.Equal(["walksDone", "walkBuddies"], profile.GetProperty("stats").EnumerateObject().Select(p => p.Name));
        Assert.Equal("Seppois-le-Haut", profile.GetProperty("homeAreaLabel").GetString());
        var text = profile.GetRawText();
        foreach (var hidden in new[] { "owner@example.com", "latitude", "lastActive", "showLastActive", "createdAt" })
        {
            Assert.DoesNotContain(hidden, text, StringComparison.OrdinalIgnoreCase);
        }
    }

    [Fact]
    public async Task Hidden_user_profile_is_not_found()
    {
        var (alice, aliceSession) = await SignedInAsync("alice", "Alice");
        var (bob, bobSession) = await SignedInAsync("bob", "Bob");
        var (carol, carolSession) = await SignedInAsync("carol", "Carol");

        // Alice blocks Bob; Carol is blocked by Alice.
        Assert.Equal(HttpStatusCode.OK, (await alice.PostAsJsonAsync("/api/v1/blocks", new { userId = bobSession.User.Id }, Ct)).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await carol.PostAsJsonAsync("/api/v1/blocks", new { userId = aliceSession.User.Id }, Ct)).StatusCode);

        foreach (var (viewer, target) in new[] { (alice, bobSession.User.Id), (bob, aliceSession.User.Id), (alice, carolSession.User.Id), (carol, aliceSession.User.Id) })
        {
            await AssertProblemAsync(await viewer.GetAsync($"/api/v1/users/{target}", Ct), HttpStatusCode.NotFound, "user.not_found");
        }

        Assert.Equal(HttpStatusCode.OK, (await bob.GetAsync($"/api/v1/users/{carolSession.User.Id}", Ct)).StatusCode);
    }

    [Fact]
    public async Task Migration_adds_and_removes_rich_profiles()
    {
        const string BeforeRichProfiles = "20261201234641_AddContentReports";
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

        // Existing members show « Actif récemment » by default.
        await migrator.MigrateAsync(BeforeRichProfiles, Ct);
        await db.Database.ExecuteSqlAsync(
            $"INSERT INTO users (id, provider, provider_subject, display_name, bio, status, created_at) VALUES ({Guid.NewGuid()}, 'Dev', 'old', 'Old', 'Hi', 'Active', now())", Ct);
        await migrator.MigrateAsync(cancellationToken: Ct);
        Assert.Equal(1, await db.Users.CountAsync(u => u.ShowLastActive && u.InterestTags.Count == 0 && u.LastActiveOn == null, Ct));
        Assert.Equal(1, await TableCountAsync(db, "carer_profiles"));

        // Rolling back: a long bio is cut to the old limit, the new columns and table go.
        await db.Database.ExecuteSqlAsync($"UPDATE users SET bio = {new string('a', 800)}", Ct);
        await migrator.MigrateAsync(BeforeRichProfiles, Ct);
        Assert.Equal(0, await TableCountAsync(db, "carer_profiles"));
        Assert.Equal(0, await db.Database
            .SqlQuery<int>($"SELECT count(*)::int AS \"Value\" FROM information_schema.columns WHERE table_name = 'users' AND column_name IN ('interest_tags', 'last_active_on', 'show_last_active')")
            .SingleAsync(Ct));
        Assert.Equal(500, await db.Database.SqlQuery<int>($"SELECT length(bio) AS \"Value\" FROM users").SingleAsync(Ct));

        await db.Database.EnsureDeletedAsync(Ct);
    }

    private static Task<int> TableCountAsync(UzuDbContext db, string table) => db.Database
        .SqlQuery<int>($"SELECT count(*)::int AS \"Value\" FROM information_schema.tables WHERE table_name = {table}")
        .SingleAsync(Ct);

    private sealed class FixedTime(DateTimeOffset now) : TimeProvider
    {
        public override DateTimeOffset GetUtcNow() => now;
    }
}
