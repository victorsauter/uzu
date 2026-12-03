using System.Net;
using System.Net.Http.Json;
using Uzu.Api.Features.Users;
using Uzu.Api.Features.Walks;
using Uzu.Api.Tests.Infrastructure;
using Uzu.Api.Tests.Walks;
using Microsoft.EntityFrameworkCore;

namespace Uzu.Api.Tests.Users;

/// <summary>V2 spec §4.5: walks done and walk buddies, derived from walks and registrations (<see cref="UserStats"/>).</summary>
public sealed class UserStatsTests(ApiFixture fixture) : WalkTestBase(fixture)
{
    private static readonly DateTimeOffset LastWeek = TruncateToSecond(DateTimeOffset.UtcNow.AddDays(-7));

    private static async Task<UserStatsResponse> StatsAsync(HttpClient viewer, Guid userId) =>
        (await viewer.GetFromJsonAsync<PublicUserResponse>($"/api/v1/users/{userId}", Json, Ct))!.Stats;

    private static async Task<List<WalkBuddyResponse>> BuddiesAsync(HttpClient client, string query = "") =>
        (await client.GetFromJsonAsync<List<WalkBuddyResponse>>($"/api/v1/me/walk-buddies{query}", Json, Ct))!;

    /// <summary>A walk of <paramref name="organizer"/> with the given dogs accepted, moved into the past.</summary>
    private async Task<Guid> DoneWalkAsync(HttpClient organizer, DateTimeOffset startedAt, params (HttpClient Client, Guid DogId)[] participants)
    {
        var walk = await CreateWalkAsync(organizer);
        foreach (var (client, dogId) in participants)
        {
            var registrations = await RegisterOkAsync(client, walk.Id, dogId);
            Assert.All(registrations, r => Assert.Equal(RegistrationStatus.Accepted, r.Status));
        }

        await MoveWalkStartAsync(walk.Id, startedAt);
        return walk.Id;
    }

    private static async Task BlockAsync(HttpClient client, Guid userId)
    {
        var response = await client.PostAsJsonAsync("/api/v1/blocks", new { userId }, Ct);
        Assert.True(response.StatusCode == HttpStatusCode.OK, await response.Content.ReadAsStringAsync(Ct));
    }

    [Fact]
    public async Task Walk_done_definition()
    {
        var (organizer, organizerSession) = await SignedInAsync("organizer", "Organizer");
        var organizerId = organizerSession.User.Id;
        var (accepted, acceptedId, acceptedDog) = await DogOwnerAsync("accepted");
        var secondDog = await CreateDogOfSizeAsync(accepted, "Second", "Small");
        var (pending, pendingId, pendingDog) = await DogOwnerAsync("pending");
        var (viewer, _) = await SignedInAsync("viewer", "Viewer");

        // Done: started and not cancelled. Two dogs of the same human count once; a cancelled registration does not count.
        var done = await CreateWalkAsync(organizer);
        await RegisterOkAsync(accepted, done.Id, acceptedDog.Id, secondDog.Id);
        var (cancelling, cancellingId, cancellingDog) = await DogOwnerAsync("cancelling");
        var left = Assert.Single(await RegisterOkAsync(cancelling, done.Id, cancellingDog.Id));
        Assert.Equal(HttpStatusCode.NoContent, (await CancelRegistrationAsync(cancelling, done.Id, left.Id)).StatusCode);
        await MoveWalkStartAsync(done.Id, LastWeek);

        // Not done: not started yet.
        var upcoming = await CreateWalkAsync(organizer);
        await RegisterOkAsync(accepted, upcoming.Id, acceptedDog.Id);

        // Not done: started but cancelled.
        var cancelled = await CreateWalkAsync(organizer);
        await RegisterOkAsync(accepted, cancelled.Id, acceptedDog.Id);
        await MoveWalkStartAsync(cancelled.Id, LastWeek);
        await WithDbAsync(db => db.Walks.Where(w => w.Id == cancelled.Id)
            .ExecuteUpdateAsync(s => s.SetProperty(w => w.Status, WalkStatus.Cancelled), Ct));

        // Done by its organizer, but not by a human whose registration was never accepted.
        var onApproval = await CreateWalkAsync(organizer, ("access", "Approval"));
        var request = Assert.Single(await RegisterOkAsync(pending, onApproval.Id, pendingDog.Id));
        Assert.Equal(RegistrationStatus.Pending, request.Status);
        await MoveWalkStartAsync(onApproval.Id, LastWeek);

        Assert.Equal(new UserStatsResponse(2, 1), await StatsAsync(viewer, organizerId));
        Assert.Equal(new UserStatsResponse(1, 1), await StatsAsync(viewer, acceptedId));
        Assert.Equal(new UserStatsResponse(0, 0), await StatsAsync(viewer, pendingId));
        Assert.Equal(new UserStatsResponse(0, 0), await StatsAsync(viewer, cancellingId));

        var buddy = Assert.Single(await BuddiesAsync(accepted));
        Assert.Equal((organizerId, 1), (buddy.User.Id, buddy.SharedWalks));
        Assert.Empty(await BuddiesAsync(pending));

        // The same queries, used directly by later tasks (dog buddies, feed, social proof).
        var walksDone = await WithDbAsync(db => UserStats.WalkIdsDoneBy(db, organizerId, DateTimeOffset.UtcNow).OrderBy(id => id).ToListAsync(Ct));
        Assert.Equal(new[] { done.Id, onApproval.Id }.Order(), walksDone);
    }

    [Fact]
    public async Task Buddies_exclude_deleted_and_hidden()
    {
        var (me, mySession) = await SignedInAsync("me", "Me");
        var (regular, regularId, regularDog) = await DogOwnerAsync("regular");
        var (blockedByMe, blockedByMeId, blockedByMeDog) = await DogOwnerAsync("blocked");
        var (blocker, _, blockerDog) = await DogOwnerAsync("blocker");
        var (deleted, _, deletedDog) = await DogOwnerAsync("deleted");
        var (other, otherId, otherDog) = await DogOwnerAsync("other");

        await DoneWalkAsync(me, LastWeek.AddDays(-30), (regular, regularDog.Id), (blockedByMe, blockedByMeDog.Id), (blocker, blockerDog.Id), (deleted, deletedDog.Id));
        await DoneWalkAsync(me, LastWeek, (regular, regularDog.Id));
        await DoneWalkAsync(other, LastWeek.AddDays(-400), (regular, regularDog.Id));

        // No date limit; sorted by shared walks; a buddy of a buddy is not mine.
        var before = await BuddiesAsync(me);
        Assert.Equal(4, before.Count);
        Assert.Equal((regularId, 2), (before[0].User.Id, before[0].SharedWalks));
        Assert.All(before.Skip(1), b => Assert.Equal(1, b.SharedWalks));
        Assert.DoesNotContain(before, b => b.User.Id == otherId);
        Assert.Contains(await BuddiesAsync(regular), b => b.User.Id == otherId && b.SharedWalks == 1);
        Assert.Single(await BuddiesAsync(me, "?limit=1"));
        await AssertValidationProblemAsync(await me.GetAsync("/api/v1/me/walk-buddies?limit=51", Ct), "limit");
        await AssertValidationProblemAsync(await me.GetAsync("/api/v1/me/walk-buddies?limit=0", Ct), "limit");

        // A block in each direction, and a deleted account.
        await BlockAsync(me, blockedByMeId);
        await BlockAsync(blocker, mySession.User.Id);
        Assert.Equal(HttpStatusCode.NoContent, (await deleted.DeleteAsync("/api/v1/me", Ct)).StatusCode);

        var after = Assert.Single(await BuddiesAsync(me));
        Assert.Equal((regularId, 2), (after.User.Id, after.SharedWalks));
        Assert.Equal(new UserStatsResponse(2, 1), await StatsAsync(regular, mySession.User.Id));

        // The blocked people do not see me among theirs either.
        Assert.DoesNotContain(await BuddiesAsync(blockedByMe), b => b.User.Id == mySession.User.Id);
        Assert.DoesNotContain(await BuddiesAsync(blocker), b => b.User.Id == mySession.User.Id);

        // The count does not depend on who looks: a viewer's own blocks do not change it.
        await BlockAsync(other, regularId);
        Assert.Equal(new UserStatsResponse(2, 1), await StatsAsync(other, mySession.User.Id));
    }
}
