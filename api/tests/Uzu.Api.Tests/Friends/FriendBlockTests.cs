using System.Net;
using System.Text.Json;
using Uzu.Api.Features.Friends;
using Uzu.Api.Features.Users;
using Uzu.Api.Tests.Infrastructure;
using Microsoft.EntityFrameworkCore;

namespace Uzu.Api.Tests.Friends;

/// <summary>
/// V2 spec §4.4, §4.6, ADR 0048, ADR 0056: a block never shows through friend requests, and blocking acts on the
/// friendship in the same transaction.
/// </summary>
public sealed class FriendBlockTests(ApiFixture fixture) : FriendTestBase(fixture)
{
    [Fact]
    public async Task Blocked_request_is_indistinguishable_from_ignored()
    {
        var sender = await PersonAsync("Sender");
        var plain = await PersonAsync("Plain");
        var ignorer = await PersonAsync("Ignorer");
        var blocker = await PersonAsync("Blocker");
        var blockedBySender = await PersonAsync("Target");
        foreach (var person in new[] { plain, ignorer, blocker, blockedBySender })
        {
            await RegisterDeviceAsync(person.Client, person.Name);
        }

        await BlockAsync(blocker, sender.Id);
        await BlockAsync(sender, blockedBySender.Id);

        // The four answers to the request itself: same status, same fields, same state.
        var responses = new Dictionary<string, HttpResponseMessage>
        {
            ["plain"] = await SendAsync(sender, plain.Id, "Salut"),
            ["ignored"] = await SendAsync(sender, ignorer.Id, "Salut"),
            ["blocked"] = await SendAsync(sender, blocker.Id, "Salut"),
            ["blocking"] = await SendAsync(sender, blockedBySender.Id, "Salut"),
        };
        var bodies = new Dictionary<string, JsonElement>();
        foreach (var (name, response) in responses)
        {
            Assert.True(response.StatusCode == HttpStatusCode.OK, name);
            bodies[name] = await ReadJsonAsync(response);
        }

        var ignoredId = bodies["ignored"].GetProperty("friendshipId").GetGuid();
        Assert.Equal(HttpStatusCode.NoContent, (await IgnoreAsync(ignorer, ignoredId)).StatusCode);
        foreach (var (name, body) in bodies)
        {
            Assert.True(
                body.EnumerateObject().Select(p => (p.Name, p.Value.ValueKind)).SequenceEqual(
                    bodies["plain"].EnumerateObject().Select(p => (p.Name, p.Value.ValueKind))),
                name);
            Assert.Equal("RequestSent", body.GetProperty("state").GetString());
            Assert.NotEqual(Guid.Empty, body.GetProperty("friendshipId").GetGuid());
        }

        // Only the plain and the (later) ignored requests were notified; nothing for the blocked ones.
        var notified = (await PushesOfAsync("friend_request")).Select(p => p.UserId).Order().ToList();
        Assert.Equal(new[] { plain.Id, ignorer.Id }.Order(), notified);

        // Asking again and cancelling answer the same for the ignored and the blocked requests.
        foreach (var target in new[] { ignorer, blocker, blockedBySender })
        {
            await AssertProblemAsync(await SendAsync(sender, target.Id), HttpStatusCode.Conflict, "friend.already_requested");
        }

        // The rows: created already ignored, like an ignored one; no friendship.
        var rows = await WithDbAsync(db => db.Friendships.AsNoTracking().Where(f => f.RequesterId == sender.Id).ToListAsync(Ct));
        Assert.Equal(4, rows.Count);
        Assert.All(rows.Where(r => r.AddresseeId != plain.Id), r => Assert.NotNull(r.IgnoredAt));
        Assert.All(rows, r => Assert.Equal(FriendshipStatus.Pending, r.Status));

        // The addressees who blocked or were blocked never see it.
        Assert.Empty((await RequestsAsync(blocker, FriendRequestDirection.Received)).Items);
        Assert.Empty((await RequestsAsync(blockedBySender, FriendRequestDirection.Received)).Items);

        // Cancelling works the same way for the ignored and the blocked requests (the sender cannot tell).
        foreach (var name in new[] { "ignored", "blocked", "blocking" })
        {
            var id = bodies[name].GetProperty("friendshipId").GetGuid();
            Assert.Equal(HttpStatusCode.NoContent, (await CancelAsync(sender, id)).StatusCode);
        }

        // A crossing request with a block makes no friendship: the other person's request stays ignored.
        var other = await PersonAsync("Other");
        var fromOther = await SendOkAsync(other, sender);
        await BlockAsync(sender, other.Id);
        var crossing = await SendOkAsync(sender, other);
        Assert.Equal(new FriendRequestResultResponse(fromOther.FriendshipId, FriendshipState.RequestSent), crossing);
        var row = await WithDbAsync(db => db.Friendships.AsNoTracking().SingleAsync(f => f.Id == fromOther.FriendshipId, Ct));
        Assert.Equal((FriendshipStatus.Pending, other.Id), (row.Status, row.RequesterId));
        Assert.NotNull(row.IgnoredAt);
    }

    [Fact]
    public async Task Sent_list_is_the_same_with_and_without_a_block_from_the_addressee()
    {
        var sender = await PersonAsync("Sender");
        var later = await PersonAsync("Later");
        var before = await PersonAsync("Before");
        var mine = await PersonAsync("Mine");

        // One addressee blocked the sender before the request; the other does after it: the list does not move, pages included.
        await BlockAsync(before, sender.Id);
        var toLater = await SendOkAsync(sender, later, "Balade ?");
        var toBefore = await SendOkAsync(sender, before, "Salut");
        var expected = await RequestsAsync(sender, FriendRequestDirection.Sent);
        var firstPage = await RequestsAsync(sender, FriendRequestDirection.Sent, "&limit=1");
        await BlockAsync(later, sender.Id);
        Assert.Equal(expected.Items, (await RequestsAsync(sender, FriendRequestDirection.Sent)).Items);
        Assert.Equal(firstPage.Items, (await RequestsAsync(sender, FriendRequestDirection.Sent, "&limit=1")).Items);
        Assert.NotNull(firstPage.Next);
        var secondPage = await RequestsAsync(sender, FriendRequestDirection.Sent, $"&limit=1&before={Uri.EscapeDataString(firstPage.Next)}");
        Assert.Equal(toLater.FriendshipId, Assert.Single(secondPage.Items).Id);

        // Both are listed with the summary only (name and avatar), and the list is the same once nobody blocks.
        Assert.Equal([toBefore.FriendshipId, toLater.FriendshipId], expected.Items.Select(r => r.Id));
        Assert.Equal((new UserSummaryResponse(before.Id, "Before", null, null, null), "Salut"), (expected.Items[0].User, expected.Items[0].Message));
        await UnblockAsync(before, sender.Id);
        await UnblockAsync(later, sender.Id);
        Assert.Equal(expected.Items, (await RequestsAsync(sender, FriendRequestDirection.Sent)).Items);

        // The profile stays hidden, and the addressee never sees the request.
        await BlockAsync(before, sender.Id);
        await AssertProblemAsync(await sender.Client.GetAsync($"/api/v1/users/{before.Id}", Ct), HttpStatusCode.NotFound, "user.not_found");
        Assert.Empty((await RequestsAsync(before, FriendRequestDirection.Received)).Items);

        // The sender's own block still hides the person from their list; whether that person blocked them too changes nothing.
        await BlockAsync(sender, mine.Id);
        await SendOkAsync(sender, mine);
        Assert.Equal(expected.Items, (await RequestsAsync(sender, FriendRequestDirection.Sent)).Items);
        await BlockAsync(mine, sender.Id);
        Assert.Equal(expected.Items, (await RequestsAsync(sender, FriendRequestDirection.Sent)).Items);
    }

    [Fact]
    public async Task Accept_with_block_is_not_found()
    {
        var alice = await PersonAsync("Alice");
        var bob = await PersonAsync("Bob");
        var carol = await PersonAsync("Carol");

        // Alice asked Bob, then Bob blocked Alice: her request is ignored, and accepting it is impossible.
        var toBob = await SendOkAsync(alice, bob);
        await BlockAsync(bob, alice.Id);
        await AssertProblemAsync(await AcceptAsync(bob, toBob.FriendshipId), HttpStatusCode.NotFound, "friend.not_found");
        await AssertProblemAsync(await IgnoreAsync(bob, toBob.FriendshipId), HttpStatusCode.NotFound, "friend.not_found");

        // Alice asked Carol, then blocked her: the blocker's request is deleted, so there is nothing to accept.
        var toCarol = await SendOkAsync(alice, carol);
        await BlockAsync(alice, carol.Id);
        await AssertProblemAsync(await AcceptAsync(carol, toCarol.FriendshipId), HttpStatusCode.NotFound, "friend.not_found");

        // Dave blocked Alice before she asked: the request created ignored cannot be accepted while the block lasts.
        var dave = await PersonAsync("Dave");
        await BlockAsync(dave, alice.Id);
        var toDave = await SendOkAsync(alice, dave);
        await AssertProblemAsync(await AcceptAsync(dave, toDave.FriendshipId), HttpStatusCode.NotFound, "friend.not_found");
        Assert.Equal(0, await WithDbAsync(db => db.Friendships.CountAsync(f => f.Status == FriendshipStatus.Accepted, Ct)));

        // Once unblocked, it is an ignored request like any other, which its addressee may accept.
        await UnblockAsync(dave, alice.Id);
        Assert.Equal(HttpStatusCode.OK, (await AcceptAsync(dave, toDave.FriendshipId)).StatusCode);
    }

    [Fact]
    public async Task Block_removes_friendship_and_requests()
    {
        var alice = await PersonAsync("Alice");
        var friend = await PersonAsync("Friend");
        var asked = await PersonAsync("Asked");
        var asker = await PersonAsync("Asker");
        await MakeFriendsAsync(alice, friend);
        var toAsked = await SendOkAsync(alice, asked);
        var fromAsker = await SendOkAsync(asker, alice);

        await BlockAsync(alice, friend.Id);
        await BlockAsync(alice, asked.Id);
        await BlockAsync(alice, asker.Id);

        // The friendship and the blocker's request are gone; the blocked person's request is ignored, still "sent".
        var rows = await WithDbAsync(db => db.Friendships.AsNoTracking().ToListAsync(Ct));
        var remaining = Assert.Single(rows);
        Assert.Equal((fromAsker.FriendshipId, FriendshipStatus.Pending), (remaining.Id, remaining.Status));
        Assert.NotNull(remaining.IgnoredAt);
        Assert.DoesNotContain(rows, r => r.Id == toAsked.FriendshipId);
        await AssertProblemAsync(await SendAsync(asker, alice.Id), HttpStatusCode.Conflict, "friend.already_requested");
        Assert.Empty((await MyFriendsAsync(friend)).Items);
        Assert.Equal(0, (await ProfileAsync(friend, friend.Id)).FriendCount);

        // Blocking again changes nothing; unblocking recreates nothing.
        await BlockAsync(alice, friend.Id);
        await UnblockAsync(alice, friend.Id);
        await UnblockAsync(alice, asker.Id);
        Assert.Empty((await MyFriendsAsync(alice)).Items);
        Assert.Equal(FriendshipState.None, (await ProfileAsync(alice, friend.Id)).FriendshipState);

        // After unblocking, the ignored request is still the asker's, and Alice may still accept it.
        Assert.Empty((await RequestsAsync(alice, FriendRequestDirection.Received)).Items);
        Assert.Equal(HttpStatusCode.OK, (await AcceptAsync(alice, fromAsker.FriendshipId)).StatusCode);

        // Being blocked also ends a friendship (the block works both ways).
        await MakeFriendsAsync(asked, friend);
        await BlockAsync(friend, asked.Id);
        Assert.Empty((await MyFriendsAsync(asked)).Items);
    }

    [Fact]
    public async Task Block_and_request_racing_never_leave_a_live_request()
    {
        for (var round = 0; round < 5; round++)
        {
            var a = await PersonAsync($"A{round}");
            var b = await PersonAsync($"B{round}");
            using var start = new SemaphoreSlim(0);
            var send = Task.Run(async () => { await start.WaitAsync(Ct); return await SendAsync(a, b.Id); }, Ct);
            var block = Task.Run(async () => { await start.WaitAsync(Ct); await BlockAsync(b, a.Id); }, Ct);
            start.Release(2);
            await OkAsync<FriendRequestResultResponse>(await send);
            await block;

            // Whatever the order, a's request ends up ignored and b is never told.
            var pairKey = Friendship.PairKeyOf(a.Id, b.Id);
            var row = await WithDbAsync(db => db.Friendships.AsNoTracking().SingleAsync(f => f.PairKey == pairKey, Ct));
            Assert.Equal((FriendshipStatus.Pending, a.Id), (row.Status, row.RequesterId));
            Assert.NotNull(row.IgnoredAt);
        }
    }
}
