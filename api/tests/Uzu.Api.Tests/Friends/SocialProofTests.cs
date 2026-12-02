using System.Net;
using Uzu.Api.Features.Friends;
using Uzu.Api.Features.Walks;
using Uzu.Api.Tests.Infrastructure;
using Microsoft.EntityFrameworkCore;

namespace Uzu.Api.Tests.Friends;

/// <summary>V2 spec §4.6, ADR 0056 points 8 and 9: friend list privacy, friend count and the social proof of a profile.</summary>
public sealed class SocialProofTests(ApiFixture fixture) : FriendTestBase(fixture)
{
    [Fact]
    public async Task Friend_list_is_friends_only()
    {
        var alice = await PersonAsync("Alice");
        var bob = await PersonAsync("Bob");
        var stranger = await PersonAsync("Stranger");
        var asker = await PersonAsync("Asker");
        await MakeFriendsAsync(alice, bob);
        await SendOkAsync(asker, alice);

        // The person and their friends.
        Assert.Equal([bob.Id], (await OkAsync<FriendPageResponse>(await UserFriendsAsync(alice, alice.Id))).Items.Select(f => f.User.Id));
        Assert.Equal([bob.Id], (await OkAsync<FriendPageResponse>(await UserFriendsAsync(bob, alice.Id))).Items.Select(f => f.User.Id));

        // Anyone else, a pending request included: 403, but the count stays visible.
        await AssertProblemAsync(await UserFriendsAsync(stranger, alice.Id), HttpStatusCode.Forbidden, "friend.list_private");
        await AssertProblemAsync(await UserFriendsAsync(asker, alice.Id), HttpStatusCode.Forbidden, "friend.list_private");
        Assert.Equal(1, (await ProfileAsync(stranger, alice.Id)).FriendCount);

        // Unknown person: like the profile.
        await AssertProblemAsync(await UserFriendsAsync(alice, Guid.NewGuid()), HttpStatusCode.NotFound, "user.not_found");

        // No longer friends: private again.
        await RemoveAsync(alice, bob.Id);
        await AssertProblemAsync(await UserFriendsAsync(bob, alice.Id), HttpStatusCode.Forbidden, "friend.list_private");
    }

    [Fact]
    public async Task Friend_count_is_public_and_clean()
    {
        var alice = await PersonAsync("Alice");
        var viewer = await PersonAsync("Viewer");
        var regular = await PersonAsync("Regular");
        var suspended = await PersonAsync("Suspended");
        var hiddenForViewer = await PersonAsync("HiddenForViewer");
        var pending = await PersonAsync("Pending");
        await MakeFriendsAsync(alice, regular);
        await MakeFriendsAsync(alice, suspended);
        await MakeFriendsAsync(alice, hiddenForViewer);
        await SendOkAsync(pending, alice);

        Assert.Equal(3, (await ProfileAsync(viewer, alice.Id)).FriendCount);

        // A suspended friend is not counted, for anyone; a person hidden for the viewer is not counted for the viewer.
        await SuspendAsync(suspended.Id);
        await BlockAsync(viewer, hiddenForViewer.Id);
        Assert.Equal(1, (await ProfileAsync(viewer, alice.Id)).FriendCount);
        Assert.Equal(2, (await ProfileAsync(alice, alice.Id)).FriendCount);
        Assert.Equal(2, (await ProfileAsync(regular, alice.Id)).FriendCount);

        // Reinstated: counted again.
        await SuspendAsync(suspended.Id, suspended: false);
        Assert.Equal(3, (await ProfileAsync(regular, alice.Id)).FriendCount);
    }

    [Fact]
    public async Task Mutual_friends()
    {
        var me = await PersonAsync("Me");
        var them = await PersonAsync("Them");
        var common = new List<Person>();
        foreach (var name in new[] { "Denise", "Albert", "Chloe", "Bruno" })
        {
            var person = await PersonAsync(name);
            common.Add(person);
            await MakeFriendsAsync(me, person);
            await MakeFriendsAsync(person, them);
        }

        await MakeFriendsAsync(me, await PersonAsync("OnlyMine"));
        await MakeFriendsAsync(them, await PersonAsync("OnlyTheirs"));

        // Four in common, three names at most, by name.
        var proof = (await ProfileAsync(me, them.Id)).SocialProof!;
        Assert.Equal(4, proof.MutualFriendCount);
        Assert.Equal(["Albert", "Bruno", "Chloe"], proof.MutualFriends.Select(f => f.DisplayName));

        // A suspended friend in common drops out, and so does one who blocks me (no longer my friend).
        await SuspendAsync(common[1].Id);
        await BlockAsync(common[0], me.Id);
        proof = (await ProfileAsync(me, them.Id)).SocialProof!;
        Assert.Equal(2, proof.MutualFriendCount);
        Assert.Equal(["Bruno", "Chloe"], proof.MutualFriends.Select(f => f.DisplayName));

        // Being friends with the person does not change it, and it is the same seen from the other side.
        await MakeFriendsAsync(me, them);
        Assert.Equal(2, (await ProfileAsync(them, me.Id)).SocialProof!.MutualFriendCount);
    }

    [Fact]
    public async Task Walks_together()
    {
        var me = await PersonAsync("Me");
        var them = await PersonAsync("Them");
        var other = await PersonAsync("Other");

        // Two walks done together (one I organised, one they did), one each without the other, one upcoming.
        await DoneWalkAsync(me, them);
        await DoneWalkAsync(them, me, other);
        await DoneWalkAsync(me, other);
        await DoneWalkAsync(them, other);
        var upcoming = await CreateWalkAsync(them.Client);
        await RegisterOkAsync(me.Client, upcoming.Id, (await CreateDogOfSizeAsync(me.Client, "Extra", "Small")).Id);

        Assert.Equal(2, (await ProfileAsync(me, them.Id)).SocialProof!.WalksTogether);
        Assert.Equal(2, (await ProfileAsync(them, me.Id)).SocialProof!.WalksTogether);
        Assert.Equal(2, (await ProfileAsync(me, other.Id)).SocialProof!.WalksTogether);

        // A walk cancelled after it started no longer counts (task 40's definition of a walk done).
        var cancelled = await DoneWalkAsync(me, them);
        Assert.Equal(3, (await ProfileAsync(me, them.Id)).SocialProof!.WalksTogether);
        await WithDbAsync(db => db.Walks.Where(w => w.Id == cancelled)
            .ExecuteUpdateAsync(s => s.SetProperty(w => w.Status, WalkStatus.Cancelled), Ct));
        Assert.Equal(2, (await ProfileAsync(me, them.Id)).SocialProof!.WalksTogether);
    }

    [Fact]
    public async Task Friends_who_walked_with()
    {
        var me = await PersonAsync("Me");
        var them = await PersonAsync("Them");
        var walkers = new List<Person>();
        foreach (var name in new[] { "Dora", "Anna", "Cleo", "Bea" })
        {
            var person = await PersonAsync(name);
            walkers.Add(person);
            await MakeFriendsAsync(me, person);
        }

        var friendNoWalk = await PersonAsync("NoWalk");
        await MakeFriendsAsync(me, friendNoWalk);
        var notMyFriend = await PersonAsync("NotMine");

        // Each walker did a walk with them; my friend without walk and a non-friend do not count.
        await DoneWalkAsync(them, walkers[0], walkers[1]);
        await DoneWalkAsync(walkers[2], them);
        await DoneWalkAsync(walkers[3], them, notMyFriend);
        await DoneWalkAsync(friendNoWalk, notMyFriend);

        var walkedWith = (await ProfileAsync(me, them.Id)).SocialProof!.FriendsWhoWalkedWith;
        Assert.Equal(4, walkedWith.Count);
        Assert.Equal(["Anna", "Bea", "Cleo"], walkedWith.Friends.Select(f => f.DisplayName));

        // No mutual friendship is needed, and a suspended friend drops out.
        await SuspendAsync(walkers[1].Id);
        walkedWith = (await ProfileAsync(me, them.Id)).SocialProof!.FriendsWhoWalkedWith;
        Assert.Equal(3, walkedWith.Count);
        Assert.Equal(["Bea", "Cleo", "Dora"], walkedWith.Friends.Select(f => f.DisplayName));
        Assert.Equal(0, (await ProfileAsync(me, them.Id)).SocialProof!.MutualFriendCount);
    }

    [Fact]
    public async Task No_social_proof_on_own_profile()
    {
        var me = await PersonAsync("Me");
        var them = await PersonAsync("Them");
        await MakeFriendsAsync(me, them);
        await DoneWalkAsync(me, them);

        var own = await ProfileAsync(me, me.Id);
        Assert.Null(own.SocialProof);
        Assert.Equal((FriendshipState.None, (Guid?)null, 1), (own.FriendshipState, own.FriendshipId, own.FriendCount));

        // On another member's profile it is there, empty or not.
        var stranger = await PersonAsync("Stranger");
        var empty = (await ProfileAsync(stranger, me.Id)).SocialProof!;
        Assert.Equal((0, 0, 0), (empty.MutualFriendCount, empty.WalksTogether, empty.FriendsWhoWalkedWith.Count));
        Assert.Empty(empty.MutualFriends);
        Assert.Empty(empty.FriendsWhoWalkedWith.Friends);

        // A hidden profile answers 404, social proof included.
        await BlockAsync(them, stranger.Id);
        await AssertProblemAsync(await stranger.Client.GetAsync($"/api/v1/users/{them.Id}", Ct), HttpStatusCode.NotFound, "user.not_found");
        await AssertProblemAsync(await them.Client.GetAsync($"/api/v1/users/{stranger.Id}", Ct), HttpStatusCode.NotFound, "user.not_found");
    }
}
