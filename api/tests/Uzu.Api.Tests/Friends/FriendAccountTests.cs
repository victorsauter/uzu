using System.Net;
using Uzu.Api.Features.Friends;
using Uzu.Api.Tests.Infrastructure;
using Microsoft.EntityFrameworkCore;

namespace Uzu.Api.Tests.Friends;

/// <summary>V2 spec §4.16: what account deletion and suspension do to friendships and friend requests.</summary>
public sealed class FriendAccountTests(ApiFixture fixture) : FriendTestBase(fixture)
{
    [Fact]
    public async Task Account_deletion_removes_friendships()
    {
        var leaving = await PersonAsync("Leaving");
        var friend = await PersonAsync("Friend");
        var asked = await PersonAsync("Asked");
        var asker = await PersonAsync("Asker");
        var bystander = await PersonAsync("Bystander");
        await MakeFriendsAsync(leaving, friend);
        await SendOkAsync(leaving, asked);
        await SendOkAsync(asker, leaving);
        await MakeFriendsAsync(friend, bystander);

        Assert.Equal(HttpStatusCode.NoContent, (await leaving.Client.DeleteAsync("/api/v1/me", Ct)).StatusCode);

        // Friendships and requests on both sides are gone; others' rows stay.
        var rows = await WithDbAsync(db => db.Friendships.AsNoTracking().ToListAsync(Ct));
        var remaining = Assert.Single(rows);
        Assert.Equal(Friendship.PairKeyOf(friend.Id, bystander.Id), remaining.PairKey);
        Assert.Equal([bystander.Id], (await MyFriendsAsync(friend)).Items.Select(f => f.User.Id));
        Assert.Empty((await RequestsAsync(asked, FriendRequestDirection.Received)).Items);
        Assert.Empty((await RequestsAsync(asker, FriendRequestDirection.Sent)).Items);

        // The cap of the asker is freed, and a request to the deleted account is "not found".
        await AssertProblemAsync(await SendAsync(asker, leaving.Id), HttpStatusCode.NotFound, "user.not_found");
        Assert.Equal(0, await WithDbAsync(db => db.Friendships.CountAsync(f => f.RequesterId == asker.Id, Ct)));
    }

    [Fact]
    public async Task Suspension_hides_and_restores()
    {
        var suspended = await PersonAsync("Suspended");
        var friend = await PersonAsync("Friend");
        var viewer = await PersonAsync("Viewer");
        var walker = await PersonAsync("Walker");
        var asked = await PersonAsync("Asked");
        var asker = await PersonAsync("Asker");
        await RegisterDeviceAsync(suspended.Client, "suspended");
        await MakeFriendsAsync(suspended, friend);
        await MakeFriendsAsync(viewer, suspended);
        await MakeFriendsAsync(viewer, friend);
        await DoneWalkAsync(walker, suspended);
        var toAsked = await SendOkAsync(suspended, asked);
        var fromAsker = await SendOkAsync(asker, suspended);

        async Task<(int FriendCount, int Mutual, int WalkedWith, bool Suggested, bool InLists, bool AreFriends)> ViewAsync()
        {
            var friendProfile = await ProfileAsync(viewer, friend.Id);
            var walkerProfile = await ProfileAsync(viewer, walker.Id);
            var inLists = (await MyFriendsAsync(friend)).Items.Any(f => f.User.Id == suspended.Id)
                || (await RequestsAsync(asked, FriendRequestDirection.Received)).Items.Any(r => r.User.Id == suspended.Id)
                || (await RequestsAsync(asker, FriendRequestDirection.Sent)).Items.Any(r => r.User.Id == suspended.Id);
            return (
                friendProfile.FriendCount,
                friendProfile.SocialProof!.MutualFriendCount,
                walkerProfile.SocialProof!.FriendsWhoWalkedWith.Count,
                (await SuggestionsAsync(walker)).Any(x => x.User.Id == suspended.Id),
                inLists,
                await WithDbAsync(db => FriendQueries.AreFriendsAsync(db, friend.Id, suspended.Id, Ct)));
        }

        Assert.Equal((2, 1, 1, true, true, true), await ViewAsync());

        // Suspended: gone from others' lists, counts, suggestions and social proof.
        await SuspendAsync(suspended.Id);
        Assert.Equal((1, 0, 0, false, false, false), await ViewAsync());

        // The profile itself stays visible as in V1, with the relation as it is.
        Assert.Equal(FriendshipState.Friend, (await ProfileAsync(friend, suspended.Id)).FriendshipState);

        // The rows are kept; a request accepted meanwhile notifies nobody (the account has no device left).
        Assert.Equal(4, await WithDbAsync(db => db.Friendships.CountAsync(f => f.RequesterId == suspended.Id || f.AddresseeId == suspended.Id, Ct)));
        var pushesBefore = (await SentPushesAsync()).Count(p => p.UserId == suspended.Id);
        Assert.Equal(HttpStatusCode.OK, (await AcceptAsync(asked, toAsked.FriendshipId)).StatusCode);
        Assert.Equal(pushesBefore, (await SentPushesAsync()).Count(p => p.UserId == suspended.Id));

        // Reinstated: everything comes back.
        await SuspendAsync(suspended.Id, suspended: false);
        Assert.Equal((2, 1, 1, true, true, true), await ViewAsync());
        Assert.Equal(fromAsker.FriendshipId, Assert.Single((await RequestsAsync(asker, FriendRequestDirection.Sent)).Items).Id);
        Assert.Contains((await MyFriendsAsync(asked)).Items, f => f.User.Id == suspended.Id);
    }
}
