using System.Net;
using Uzu.Api.Features.Friends;
using Uzu.Api.Tests.Infrastructure;
using Microsoft.EntityFrameworkCore;

namespace Uzu.Api.Tests.Friends;

/// <summary>V2 spec §4.6: cancelling a request, removing a friend, and who appears in friend lists.</summary>
public sealed class FriendRemovalTests(ApiFixture fixture) : FriendTestBase(fixture)
{
    [Fact]
    public async Task Sender_cancels_request_and_can_resend()
    {
        var alice = await PersonAsync("Alice");
        var bob = await PersonAsync("Bob");
        var carol = await PersonAsync("Carol");
        await RegisterDeviceAsync(bob.Client, "bob");
        var first = await SendOkAsync(alice, bob, "Premier");
        await IgnoreAsync(bob, first.FriendshipId);

        // Only the sender: not the addressee, not a third person, not an unknown id.
        await AssertProblemAsync(await CancelAsync(bob, first.FriendshipId), HttpStatusCode.NotFound, "friend.not_found");
        await AssertProblemAsync(await CancelAsync(carol, first.FriendshipId), HttpStatusCode.NotFound, "friend.not_found");
        await AssertProblemAsync(await CancelAsync(alice, Guid.NewGuid()), HttpStatusCode.NotFound, "friend.not_found");

        // Cancelling the ignored request, then sending again: a new request, notified again (spec §4.6, ADR 0056).
        Assert.Equal(HttpStatusCode.NoContent, (await CancelAsync(alice, first.FriendshipId)).StatusCode);
        Assert.Empty((await RequestsAsync(alice, FriendRequestDirection.Sent)).Items);
        await AssertProblemAsync(await CancelAsync(alice, first.FriendshipId), HttpStatusCode.NotFound, "friend.not_found");
        var second = await SendOkAsync(alice, bob, "Second");
        Assert.NotEqual(first.FriendshipId, second.FriendshipId);
        var received = Assert.Single((await RequestsAsync(bob, FriendRequestDirection.Received)).Items);
        Assert.Equal((second.FriendshipId, "Second"), (received.Id, received.Message));
        Assert.Equal(2, (await PushesOfAsync("friend_request")).Count(p => p.UserId == bob.Id));

        // Still bounded by the cap: the new request counts like any other (FriendRequestTests.Pending_sent_cap).
        Assert.Equal(1, await WithDbAsync(db => db.Friendships.CountAsync(f => f.RequesterId == alice.Id && f.Status == FriendshipStatus.Pending, Ct)));
    }

    [Fact]
    public async Task Remove_friend_is_silent()
    {
        var alice = await PersonAsync("Alice");
        var bob = await PersonAsync("Bob");
        var carol = await PersonAsync("Carol");
        await RegisterDeviceAsync(alice.Client, "alice");
        await RegisterDeviceAsync(bob.Client, "bob");
        await MakeFriendsAsync(alice, bob);
        await MakeFriendsAsync(carol, alice);
        var pushesBefore = (await SentPushesAsync()).Count;

        // Either of the two removes; the row disappears; nobody is told.
        Assert.Equal(HttpStatusCode.NoContent, (await RemoveAsync(bob, alice.Id)).StatusCode);
        Assert.Equal(pushesBefore, (await SentPushesAsync()).Count);
        Assert.Equal(carol.Id, Assert.Single((await MyFriendsAsync(alice)).Items).User.Id);
        Assert.Empty((await MyFriendsAsync(bob)).Items);
        Assert.Equal(FriendshipState.None, (await ProfileAsync(alice, bob.Id)).FriendshipState);
        var pairKey = Friendship.PairKeyOf(alice.Id, bob.Id);
        Assert.False(await WithDbAsync(db => db.Friendships.AnyAsync(f => f.PairKey == pairKey, Ct)));
        Assert.Equal(HttpStatusCode.NoContent, (await RemoveAsync(alice, carol.Id)).StatusCode);

        // Not (or no longer) a friend, a pending request, oneself, an unknown person.
        await AssertProblemAsync(await RemoveAsync(alice, bob.Id), HttpStatusCode.NotFound, "friend.not_found");
        await SendOkAsync(alice, bob);
        await AssertProblemAsync(await RemoveAsync(alice, bob.Id), HttpStatusCode.NotFound, "friend.not_found");
        await AssertProblemAsync(await RemoveAsync(bob, alice.Id), HttpStatusCode.NotFound, "friend.not_found");
        await AssertProblemAsync(await RemoveAsync(alice, alice.Id), HttpStatusCode.NotFound, "friend.not_found");
        await AssertProblemAsync(await RemoveAsync(alice, Guid.NewGuid()), HttpStatusCode.NotFound, "friend.not_found");
    }

    [Fact]
    public async Task Remove_and_accept_racing_leave_a_consistent_state()
    {
        for (var round = 0; round < 5; round++)
        {
            // A friendship removed by both at once, and a crossing request against a cancellation.
            var a = await PersonAsync($"A{round}");
            var b = await PersonAsync($"B{round}");
            await MakeFriendsAsync(a, b);
            using var start = new SemaphoreSlim(0);
            var removals = new[] { (Who: a, Other: b), (Who: b, Other: a) }.Select(async pair =>
            {
                await start.WaitAsync(Ct);
                return await RemoveAsync(pair.Who, pair.Other.Id);
            }).ToList();
            start.Release(2);
            var statuses = (await Task.WhenAll(removals)).Select(r => r.StatusCode).Order().ToList();
            Assert.Equal([HttpStatusCode.NoContent, HttpStatusCode.NotFound], statuses);

            var request = await SendOkAsync(a, b);
            using var again = new SemaphoreSlim(0);
            var cancel = Task.Run(async () => { await again.WaitAsync(Ct); return await CancelAsync(a, request.FriendshipId); }, Ct);
            var cross = Task.Run(async () => { await again.WaitAsync(Ct); return await SendAsync(b, a.Id); }, Ct);
            again.Release(2);
            var cancelled = (await cancel).StatusCode == HttpStatusCode.NoContent;
            var crossed = await OkAsync<FriendRequestResultResponse>(await cross);
            var pairKey = Friendship.PairKeyOf(a.Id, b.Id);
            var row = await WithDbAsync(db => db.Friendships.AsNoTracking().SingleOrDefaultAsync(f => f.PairKey == pairKey, Ct));

            // Either the crossing came first (friends, cancel refused) or the cancel did (b's own new request).
            if (crossed.State == FriendshipState.Friend)
            {
                Assert.False(cancelled);
                Assert.Equal(FriendshipStatus.Accepted, row!.Status);
            }
            else
            {
                Assert.True(cancelled);
                Assert.Equal((FriendshipStatus.Pending, b.Id), (row!.Status, row.RequesterId));
            }
        }
    }

    [Fact]
    public async Task Lists_exclude_hidden_and_suspended()
    {
        var alice = await PersonAsync("Alice");
        var bob = await PersonAsync("Bob");
        var blocked = await PersonAsync("Blocked");
        var blocker = await PersonAsync("Blocker");
        var suspended = await PersonAsync("Suspended");
        var deleted = await PersonAsync("Deleted");
        var stranger = await PersonAsync("Stranger");
        await MakeFriendsAsync(alice, bob);
        await MakeFriendsAsync(alice, suspended);
        await MakeFriendsAsync(alice, deleted);
        await MakeFriendsAsync(bob, blocked);
        await MakeFriendsAsync(bob, blocker);
        await MakeFriendsAsync(bob, suspended);
        await DoneWalkAsync(alice, stranger);
        var fromSuspended = await SendOkAsync(suspended, stranger);

        // Alice blocks one of Bob's friends, another one blocked her; one friend is suspended, one deletes their account.
        await BlockAsync(alice, blocked.Id);
        await BlockAsync(blocker, alice.Id);
        await SuspendAsync(suspended.Id);
        Assert.Equal(HttpStatusCode.NoContent, (await deleted.Client.DeleteAsync("/api/v1/me", Ct)).StatusCode);

        // My friends, Bob's friends as I see them, Bob's count as I see it.
        Assert.Equal([bob.Id], (await MyFriendsAsync(alice)).Items.Select(f => f.User.Id));
        var bobsFriends = await OkAsync<FriendPageResponse>(await UserFriendsAsync(alice, bob.Id));
        Assert.Equal([alice.Id], bobsFriends.Items.Select(f => f.User.Id));
        Assert.Equal(1, (await ProfileAsync(alice, bob.Id)).FriendCount);
        Assert.Equal(1, (await ProfileAsync(stranger, alice.Id)).FriendCount);

        // Bob himself still sees the people Alice is hidden from, but not the suspended account.
        Assert.Equal(3, (await MyFriendsAsync(bob)).Items.Count);
        Assert.Equal(3, (await ProfileAsync(bob, bob.Id)).FriendCount);

        // Requests of a suspended account: kept, out of the lists; no suggestion of them either.
        Assert.Empty((await RequestsAsync(stranger, FriendRequestDirection.Received)).Items);
        Assert.True(await WithDbAsync(db => db.Friendships.AnyAsync(f => f.Id == fromSuspended.FriendshipId, Ct)));
        Assert.DoesNotContain(await SuggestionsAsync(alice), s => s.User.Id == suspended.Id || s.User.Id == blocked.Id || s.User.Id == blocker.Id);

        // A friend list of a hidden or unknown person answers like their profile.
        await AssertProblemAsync(await UserFriendsAsync(alice, blocked.Id), HttpStatusCode.NotFound, "user.not_found");
        await AssertProblemAsync(await UserFriendsAsync(alice, blocker.Id), HttpStatusCode.NotFound, "user.not_found");
        await AssertProblemAsync(await UserFriendsAsync(alice, deleted.Id), HttpStatusCode.NotFound, "user.not_found");
    }
}
