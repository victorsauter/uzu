using System.Net;
using System.Net.Http.Json;
using Uzu.Api.Features.Souvenirs;
using Uzu.Api.Infrastructure.Persistence;
using Uzu.Api.Tests.Infrastructure;
using Uzu.Api.Tests.Photos;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Npgsql;

namespace Uzu.Api.Tests.Care;

/// <summary>
/// The care journal (V2 spec §4.7, §4.11, ADR 0051, ADR 0053): souvenirs linked to a care by its parties, read by the
/// carer and the humans of its dogs whatever their audience; a souvenir is linked to a walk or a care, not both.
/// </summary>
public sealed class CareJournalTests(ApiFixture fixture) : CareTestBase(fixture)
{
    private static async Task<HttpResponseMessage> PublishAsync(Person who, object body)
    {
        var draft = await PhotoDraftTests.UploadDraftAsync(who.Client);
        var payload = new Dictionary<string, object?> { ["photoIds"] = new[] { draft.Id } };
        foreach (var property in body.GetType().GetProperties())
        {
            payload[property.Name] = property.GetValue(body);
        }

        return await who.Client.PostAsJsonAsync("/api/v1/souvenirs", payload, Ct);
    }

    private static async Task<SouvenirResponse> PublishOkAsync(Person who, object body)
    {
        var response = await PublishAsync(who, body);
        Assert.True(response.StatusCode == HttpStatusCode.Created, await response.Content.ReadAsStringAsync(Ct));
        return (await response.Content.ReadFromJsonAsync<SouvenirResponse>(Json, Ct))!;
    }

    private static Task<HttpResponseMessage> JournalAsync(Person viewer, Guid careId, string query = "") =>
        viewer.Client.GetAsync($"/api/v1/cares/{careId}/journal?{query}", Ct);

    private static async Task<List<Guid>> JournalIdsAsync(Person viewer, Guid careId) =>
        (await OkAsync<SouvenirPageResponse>(await JournalAsync(viewer, careId))).Items.Select(s => s.Id).ToList();

    [Fact]
    public async Task Journal_lists_linked_souvenirs()
    {
        var alice = await OwnerAsync("Alice");
        var bob = await PersonAsync("Bob");
        var regular = await PersonAsync("Regis");
        var stranger = await PersonAsync("Sam");
        await ShareDogAsync(alice.Client, alice.Dog.Id, regular, "Carer");
        var (request, _) = await ConfirmedRequestAsync(alice, bob);
        var care = await CareOfAsync(request.Id);

        var fromBob = await PublishOkAsync(bob, new { careId = care.Id, text = "Oslo a adoré le parc." });
        var fromAlice = await PublishOkAsync(alice.Person, new { careId = care.Id, audience = "Friends", showInFeed = false });
        var unrelated = await PublishOkAsync(bob, new { text = "Sans lien." });
        Assert.Equal((care.Id, (SouvenirWalkResponse?)null), (fromBob.CareId, fromBob.Walk));
        Assert.Null(unrelated.CareId);

        // The carer and every human of the dog read it, newest first; the souvenir says which care it belongs to.
        foreach (var viewer in new[] { alice.Person, bob, regular })
        {
            Assert.Equal([fromAlice.Id, fromBob.Id], await JournalIdsAsync(viewer, care.Id));
        }

        Assert.Equal(care.Id, (await OkAsync<SouvenirResponse>(await bob.Client.GetAsync($"/api/v1/souvenirs/{fromBob.Id}", Ct))).CareId);

        // Someone else does not see the care at all.
        await AssertProblemAsync(await JournalAsync(stranger, care.Id), HttpStatusCode.NotFound, "care.not_found");
        await AssertProblemAsync(await JournalAsync(alice.Person, Guid.NewGuid()), HttpStatusCode.NotFound, "care.not_found");

        // Opaque cursor: one per page, then nothing; a malformed cursor or one of another list is refused.
        var first = await OkAsync<SouvenirPageResponse>(await JournalAsync(alice.Person, care.Id, "limit=1"));
        Assert.Equal([fromAlice.Id], first.Items.Select(s => s.Id));
        var second = await OkAsync<SouvenirPageResponse>(await JournalAsync(alice.Person, care.Id, $"limit=1&before={first.Next}"));
        Assert.Equal([fromBob.Id], second.Items.Select(s => s.Id));
        Assert.Null(second.Next);
        await AssertProblemAsync(await JournalAsync(alice.Person, care.Id, "before=nope"), HttpStatusCode.BadRequest, "request.invalid");
        var otherList = await OkAsync<SouvenirPageResponse>(await bob.Client.GetAsync($"/api/v1/users/{bob.Id}/souvenirs?limit=1", Ct));
        await AssertProblemAsync(await JournalAsync(alice.Person, care.Id, $"before={otherList.Next}"), HttpStatusCode.BadRequest, "request.invalid");

        // A suspended author's souvenirs leave the journal, as they leave every list.
        await SuspendAsync(bob.Id);
        Assert.Equal([fromAlice.Id], await JournalIdsAsync(alice.Person, care.Id));
    }

    [Fact]
    public async Task Parties_see_friends_only_journal_entries()
    {
        var alice = await OwnerAsync("Alice");
        var bob = await PersonAsync("Bob");
        var colette = await PersonAsync("Colette");
        var bobsFriend = await PersonAsync("Fred");
        var stranger = await PersonAsync("Sam");
        await ShareDogAsync(alice.Client, alice.Dog.Id, colette);
        await MakeFriendsAsync(bob, bobsFriend);
        var (request, _) = await ConfirmedRequestAsync(alice, bob);
        var care = await CareOfAsync(request.Id);

        // « Amis seulement », no dog tagged, by the carer who is friends with neither owner.
        var entry = await PublishOkAsync(bob, new { careId = care.Id, audience = "Friends" });

        foreach (var party in new[] { alice.Person, colette })
        {
            Assert.Equal(HttpStatusCode.OK, (await party.Client.GetAsync($"/api/v1/souvenirs/{entry.Id}", Ct)).StatusCode);
            Assert.Equal([entry.Id], await JournalIdsAsync(party, care.Id));
        }

        // Bob's friend sees it as a friend; a stranger does not; it never reaches a party's feed as a non-friend.
        Assert.Equal(HttpStatusCode.OK, (await bobsFriend.Client.GetAsync($"/api/v1/souvenirs/{entry.Id}", Ct)).StatusCode);
        await AssertProblemAsync(await stranger.Client.GetAsync($"/api/v1/souvenirs/{entry.Id}", Ct), HttpStatusCode.NotFound, "souvenir.not_found");
        var feed = await OkAsync<Uzu.Api.Features.Feed.FeedPageResponse>(await alice.Client.GetAsync("/api/v1/feed", Ct));
        Assert.DoesNotContain(feed.Items, i => i.Souvenir?.Id == entry.Id);

        // A block ends the care between them (review): the care, journal included, is now unknown to both.
        await BlockAsync(alice.Person, bob.Id);
        await AssertProblemAsync(await alice.Client.GetAsync($"/api/v1/cares/{care.Id}/journal", Ct), HttpStatusCode.NotFound, "care.not_found");
        await AssertProblemAsync(await bob.Client.GetAsync($"/api/v1/cares/{care.Id}/journal", Ct), HttpStatusCode.NotFound, "care.not_found");
    }

    [Fact]
    public async Task Only_parties_link()
    {
        var alice = await OwnerAsync("Alice");
        var bob = await PersonAsync("Bob");
        var regular = await PersonAsync("Regis");
        var colette = await PersonAsync("Colette");
        var stranger = await PersonAsync("Sam");
        await ShareDogAsync(alice.Client, alice.Dog.Id, regular, "Carer");
        await ShareDogAsync(alice.Client, alice.Dog.Id, colette);
        var (request, _) = await ConfirmedRequestAsync(alice, bob);
        var care = await CareOfAsync(request.Id);

        await AssertProblemAsync(await PublishAsync(stranger, new { careId = care.Id }), HttpStatusCode.Forbidden, "care.forbidden");
        await AssertProblemAsync(await PublishAsync(regular, new { careId = care.Id }), HttpStatusCode.Forbidden, "care.forbidden");
        await AssertProblemAsync(await PublishAsync(alice.Person, new { careId = Guid.NewGuid() }), HttpStatusCode.NotFound, "care.not_found");
        Assert.Equal(care.Id, (await PublishOkAsync(colette, new { careId = care.Id })).CareId);

        // Whatever the care's status: a cancelled care keeps its journal.
        Assert.Equal(HttpStatusCode.OK, (await CancelCareAsync(bob.Client, care.Id)).StatusCode);
        Assert.Equal(care.Id, (await PublishOkAsync(bob, new { careId = care.Id })).CareId);

        // A walk and a care together: 400 validation.failed.
        var walk = await DoneWalkAsync(bob, alice.Person);
        await AssertValidationProblemAsync(await PublishAsync(bob, new { careId = care.Id, walkId = walk }), "careId");
        Assert.Equal(2, await WithDbAsync(db => db.Souvenirs.CountAsync(s => s.CareId == care.Id, Ct)));
    }

    [Fact]
    public async Task Walk_and_care_are_exclusive()
    {
        var alice = await OwnerAsync("Alice");
        var bob = await PersonAsync("Bob");
        var (request, _) = await ConfirmedRequestAsync(alice, bob);
        var care = await CareOfAsync(request.Id);
        var walk = await DoneWalkAsync(bob, alice.Person);

        // Refused by the API before anything is written…
        await AssertValidationProblemAsync(await PublishAsync(bob, new { walkId = walk, careId = care.Id }), "careId");
        Assert.Equal(0, await WithDbAsync(db => db.Souvenirs.CountAsync(Ct)));

        // …and by the database (check constraint ck_souvenirs_walk_or_care).
        var linked = await PublishOkAsync(bob, new { walkId = walk });
        var violation = await Assert.ThrowsAsync<PostgresException>(() => WithDbAsync(db => db.Souvenirs
            .Where(s => s.Id == linked.Id)
            .ExecuteUpdateAsync(s => s.SetProperty(x => x.CareId, care.Id), Ct)));
        Assert.Equal("ck_souvenirs_walk_or_care", violation.ConstraintName);
    }

    [Fact]
    public async Task Migration_rolls_back()
    {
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
        Assert.Equal(1, await CareIdColumnCountAsync(db));

        // Down drops souvenirs.care_id (with its index, foreign key and check) and nothing else.
        await migrator.MigrateAsync("AddCareRequests", Ct);
        Assert.Equal(0, await CareIdColumnCountAsync(db));
        Assert.Equal(1, await db.Database.SqlQuery<int>($"SELECT count(*)::int AS \"Value\" FROM information_schema.tables WHERE table_name = 'cares'").SingleAsync(Ct));

        await db.Database.EnsureDeletedAsync(Ct);
    }

    private static Task<int> CareIdColumnCountAsync(UzuDbContext db) =>
        db.Database
            .SqlQuery<int>($"SELECT count(*)::int AS \"Value\" FROM information_schema.columns WHERE table_name = 'souvenirs' AND column_name = 'care_id'")
            .SingleAsync(Ct);
}
