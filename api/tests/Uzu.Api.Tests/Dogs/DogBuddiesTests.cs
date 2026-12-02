using System.Net;
using System.Net.Http.Json;
using Uzu.Api.Features.Dogs;
using Uzu.Api.Features.Walks;
using Uzu.Api.Tests.Infrastructure;
using Microsoft.EntityFrameworkCore;

namespace Uzu.Api.Tests.Dogs;

/// <summary>V2 spec §4.9: <c>GET /dogs/{id}/buddies</c>, derived from the walks done (§4.5, <c>UserStats.WhereDone</c>).</summary>
public sealed class DogBuddiesTests(ApiFixture fixture) : SharedDogTestBase(fixture)
{
    private static readonly DateTimeOffset LastMonth = TruncateToSecond(DateTimeOffset.UtcNow.AddDays(-30));

    private static Task<HttpResponseMessage> GetBuddiesAsync(HttpClient client, Guid dogId, string query = "") =>
        client.GetAsync($"/api/v1/dogs/{dogId}/buddies{query}", Ct);

    private static async Task<List<DogBuddyResponse>> BuddiesAsync(HttpClient client, Guid dogId, string query = "")
    {
        var response = await GetBuddiesAsync(client, dogId, query);
        Assert.True(response.StatusCode == HttpStatusCode.OK, await response.Content.ReadAsStringAsync(Ct));
        return (await response.Content.ReadFromJsonAsync<List<DogBuddyResponse>>(Json, Ct))!;
    }

    private static async Task BlockAsync(HttpClient client, Guid userId)
    {
        var response = await client.PostAsJsonAsync("/api/v1/blocks", new { userId }, Ct);
        Assert.True(response.StatusCode == HttpStatusCode.OK, await response.Content.ReadAsStringAsync(Ct));
    }

    /// <summary>A walk of <paramref name="organizer"/> with the given dogs accepted, moved to <paramref name="startedAt"/>.</summary>
    private async Task<Guid> WalkWithAsync(HttpClient organizer, DateTimeOffset startedAt, params (HttpClient Client, Guid DogId)[] dogs)
    {
        var walk = await CreateWalkAsync(organizer, ("maxDogs", 20));
        foreach (var (client, dogId) in dogs)
        {
            var registrations = await RegisterOkAsync(client, walk.Id, dogId);
            Assert.All(registrations, r => Assert.Equal(RegistrationStatus.Accepted, r.Status));
        }

        await MoveWalkStartAsync(walk.Id, startedAt);
        return walk.Id;
    }

    [Fact]
    public async Task Buddies_ranked_by_shared_walks()
    {
        var (organizer, _) = await SignedInAsync("organizer", "Organizer");
        var (me, _, mine) = await DogOwnerAsync("me");
        var (bClient, _, b) = await DogOwnerAsync("b", "Small");
        var (cClient, _, c) = await DogOwnerAsync("c", "Large");
        var (dClient, _, d) = await DogOwnerAsync("d");
        var (eClient, _, e) = await DogOwnerAsync("e");
        var (fClient, _, f) = await DogOwnerAsync("f");
        await PatchAsync(cClient, c.Id, "Category1");

        // B: two shared walks. C: one, long ago. D: one, the most recent. No date limit.
        await WalkWithAsync(organizer, LastMonth.AddDays(-400), (me, mine.Id), (bClient, b.Id), (cClient, c.Id));
        await WalkWithAsync(organizer, LastMonth.AddDays(-20), (me, mine.Id), (bClient, b.Id));
        await WalkWithAsync(organizer, LastMonth, (me, mine.Id), (dClient, d.Id));

        // Not shared walks done: upcoming, cancelled, a pending registration, a walk without my dog.
        var upcoming = await CreateWalkAsync(organizer);
        await RegisterOkAsync(me, upcoming.Id, mine.Id);
        await RegisterOkAsync(eClient, upcoming.Id, e.Id);
        var cancelled = await WalkWithAsync(organizer, LastMonth, (me, mine.Id), (eClient, e.Id));
        await WithDbAsync(db => db.Walks.Where(w => w.Id == cancelled).ExecuteUpdateAsync(s => s.SetProperty(w => w.Status, WalkStatus.Cancelled), Ct));
        var onApproval = await CreateWalkAsync(organizer, ("access", "Approval"));
        await RegisterOkAsync(me, onApproval.Id, mine.Id);
        var pending = Assert.Single(await RegisterOkAsync(fClient, onApproval.Id, f.Id));
        Assert.Equal(RegistrationStatus.Pending, pending.Status);
        await MoveWalkStartAsync(onApproval.Id, LastMonth);
        await WalkWithAsync(organizer, LastMonth, (bClient, b.Id), (eClient, e.Id));

        var buddies = await BuddiesAsync(me, mine.Id);
        Assert.Equal([(b.Id, 2), (d.Id, 1), (c.Id, 1)], buddies.Select(x => (x.Dog.Id, x.SharedWalks)));

        // The summary: name, photo, size and the legal category that drives the muzzle reminder.
        var summary = buddies[2].Dog;
        Assert.Equal((c.Name, null, DogSize.Large, DogLegalCategory.Category1), (summary.Name, summary.PhotoUrl, summary.Size, summary.LegalCategory));

        // Symmetric, readable by any member, and limited.
        var ofB = await BuddiesAsync(organizer, b.Id);
        Assert.Equal((mine.Id, 2), (ofB[0].Dog.Id, ofB[0].SharedWalks));
        Assert.Equal(3, ofB.Count);
        Assert.Equal([b.Id], (await BuddiesAsync(organizer, mine.Id, "?limit=1")).Select(x => x.Dog.Id));
        await AssertValidationProblemAsync(await GetBuddiesAsync(me, mine.Id, "?limit=0"), "limit");
        await AssertValidationProblemAsync(await GetBuddiesAsync(me, mine.Id, "?limit=21"), "limit");
        await AssertProblemAsync(await GetBuddiesAsync(me, Guid.NewGuid()), HttpStatusCode.NotFound, "dog.not_found");
    }

    [Fact]
    public async Task Buddies_default_to_six_and_cap_at_twenty()
    {
        var (organizer, _) = await SignedInAsync("organizer", "Organizer");
        var (me, _, mine) = await DogOwnerAsync("me");
        var dogs = new List<(HttpClient, Guid)> { (me, mine.Id) };
        for (var i = 0; i < 8; i++)
        {
            var (client, _, dog) = await DogOwnerAsync($"buddy{i}");
            dogs.Add((client, dog.Id));
        }

        await WalkWithAsync(organizer, LastMonth, dogs.ToArray());

        Assert.Equal(6, (await BuddiesAsync(me, mine.Id)).Count);
        Assert.Equal(8, (await BuddiesAsync(me, mine.Id, "?limit=20")).Count);
        Assert.Equal(3, (await BuddiesAsync(me, mine.Id, "?limit=3")).Count);
    }

    [Fact]
    public async Task Hidden_dogs_are_excluded()
    {
        var (organizer, _) = await SignedInAsync("organizer", "Organizer");
        var (me, mySession) = await SignedInAsync("me", "Me");
        var mine = await CreateDogOfSizeAsync(me, "Mine", "Medium");
        var (visibleClient, _, visible) = await DogOwnerAsync("visible");
        var (blockedByMeClient, blockedByMeId, blockedByMe) = await DogOwnerAsync("blocked");
        var (blockerClient, _, blocker) = await DogOwnerAsync("blocker");

        // A dog shared by a hidden and a visible human stays; a dog whose humans are all hidden (one I blocked, one who
        // blocked me) goes.
        var halfHidden = await CreateDogOfSizeAsync(visibleClient, "Half hidden", "Medium");
        await ShareAsync(visibleClient, halfHidden.Id, blockedByMeClient);
        var allHidden = await CreateDogOfSizeAsync(blockedByMeClient, "All hidden", "Medium");
        await ShareAsync(blockedByMeClient, allHidden.Id, blockerClient);

        await WalkWithAsync(
            organizer,
            LastMonth,
            (me, mine.Id),
            (visibleClient, visible.Id),
            (visibleClient, halfHidden.Id),
            (blockedByMeClient, blockedByMe.Id),
            (blockedByMeClient, allHidden.Id),
            (blockerClient, blocker.Id));
        Assert.Equal(5, (await BuddiesAsync(me, mine.Id)).Count);

        await BlockAsync(me, blockedByMeId);
        await BlockAsync(blockerClient, mySession.User.Id);

        // A block in each direction: the dogs of the person I blocked and of the person who blocked me are gone, and so
        // is the dog all of whose humans are hidden; the shared dog with a visible human stays.
        var after = await BuddiesAsync(me, mine.Id);
        Assert.Equal(new[] { visible.Id, halfHidden.Id }.Order(), after.Select(x => x.Dog.Id).Order());

        // A third person still sees every dog, and the hidden ones still see each other.
        Assert.Equal(5, (await BuddiesAsync(organizer, mine.Id)).Count);
        Assert.Contains(await BuddiesAsync(visibleClient, visible.Id), x => x.Dog.Id == blocker.Id);

        // My own dog, seen by the people hidden from me, and the dogs of those people, seen by me: unknown, like a
        // dog that does not exist.
        var missing = await AssertProblemAsync(await GetBuddiesAsync(me, Guid.NewGuid()), HttpStatusCode.NotFound, "dog.not_found");
        foreach (var response in new[]
        {
            await GetBuddiesAsync(blockedByMeClient, mine.Id),
            await GetBuddiesAsync(blockerClient, mine.Id),
            await GetBuddiesAsync(me, blockedByMe.Id),
            await GetBuddiesAsync(me, blocker.Id),
            await GetBuddiesAsync(me, allHidden.Id),
        })
        {
            var problem = await AssertProblemAsync(response, HttpStatusCode.NotFound, "dog.not_found");
            Assert.Equal(
                missing.EnumerateObject().Where(p => p.Name != "traceId").Select(p => (p.Name, p.Value.ToString())),
                problem.EnumerateObject().Where(p => p.Name != "traceId").Select(p => (p.Name, p.Value.ToString())));
        }

        Assert.Equal(HttpStatusCode.OK, (await GetBuddiesAsync(me, halfHidden.Id)).StatusCode);
    }

    private static Task<HttpResponseMessage> PatchAsync(HttpClient client, Guid dogId, string category) =>
        client.PatchAsJsonAsync($"/api/v1/dogs/{dogId}", new { legalCategory = category }, Ct);
}
