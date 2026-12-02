using Uzu.Api.Features.Friends;
using Uzu.Api.Tests.Infrastructure;

namespace Uzu.Api.Tests.Friends;

/// <summary>V2 spec §4.6, ADR 0056 point 10: who is suggested, in which order, and who never is.</summary>
public sealed class FriendSuggestionTests(ApiFixture fixture) : FriendTestBase(fixture)
{
    [Fact]
    public async Task Ranking_and_exclusions()
    {
        var me = await PersonAsync("Me");
        var friend1 = await PersonAsync("Friend1");
        var friend2 = await PersonAsync("Friend2");
        var walkedTwice = await PersonAsync("WalkedTwice");
        var walkedOnce = await PersonAsync("WalkedOnce");
        var walkedOnceWithMutual = await PersonAsync("WalkedMutual");
        var twoMutual = await PersonAsync("TwoMutual");
        var oneMutual = await PersonAsync("OneMutual");
        var asked = await PersonAsync("Asked");
        var asker = await PersonAsync("Asker");
        var ignoredByMe = await PersonAsync("IgnoredByMe");
        var hidden = await PersonAsync("Hidden");
        var suspended = await PersonAsync("Suspended");

        // My friends, and theirs.
        await MakeFriendsAsync(me, friend1);
        await MakeFriendsAsync(me, friend2);
        await MakeFriendsAsync(friend1, twoMutual);
        await MakeFriendsAsync(friend2, twoMutual);
        await MakeFriendsAsync(friend1, oneMutual);
        await MakeFriendsAsync(friend1, walkedOnceWithMutual);
        await MakeFriendsAsync(friend1, hidden);
        await MakeFriendsAsync(friend1, suspended);
        await MakeFriendsAsync(friend2, asked);
        await MakeFriendsAsync(friend2, asker);
        await MakeFriendsAsync(friend2, ignoredByMe);

        // Walks done together (a friend and people with requests in progress walked with me too).
        await DoneWalkAsync(me, walkedTwice, walkedOnce, walkedOnceWithMutual, friend1, asked, hidden, suspended);
        await DoneWalkAsync(walkedTwice, me);

        // Requests in progress in either direction, ignored included; a block; a suspension.
        await SendOkAsync(me, asked);
        await SendOkAsync(asker, me);
        await IgnoreAsync(me, (await SendOkAsync(ignoredByMe, me)).FriendshipId);
        await BlockAsync(hidden, me.Id);
        await SuspendAsync(suspended.Id);

        var suggestions = await SuggestionsAsync(me);

        // Walked together first (by walks, then friends in common), then friends of friends (by friends in common).
        Assert.Equal(
            [
                (walkedTwice.Id, FriendSuggestionReason.WalkedTogether, 2, 0),
                (walkedOnceWithMutual.Id, FriendSuggestionReason.WalkedTogether, 1, 1),
                (walkedOnce.Id, FriendSuggestionReason.WalkedTogether, 1, 0),
                (twoMutual.Id, FriendSuggestionReason.FriendsOfFriends, 0, 2),
                (oneMutual.Id, FriendSuggestionReason.FriendsOfFriends, 0, 1),
            ],
            suggestions.Select(s => (s.User.Id, s.Reason, s.WalksTogether, s.MutualFriendCount)));
        Assert.Equal("WalkedTwice", suggestions[0].User.DisplayName);

        // Limits: 20 by default, 50 at most; a smaller page keeps the order.
        Assert.Equal([walkedTwice.Id, walkedOnceWithMutual.Id], (await SuggestionsAsync(me, "?limit=2")).Select(s => s.User.Id));
        Assert.Equal([walkedTwice.Id, walkedOnceWithMutual.Id, walkedOnce.Id, twoMutual.Id], (await SuggestionsAsync(me, "?limit=4")).Select(s => s.User.Id));
        await AssertValidationProblemAsync(await me.Client.GetAsync("/api/v1/me/friend-suggestions?limit=51", Ct), "limit");
        await AssertValidationProblemAsync(await me.Client.GetAsync("/api/v1/me/friend-suggestions?limit=0", Ct), "limit");

        // Becoming friends removes a suggestion; there is no other way to hide one in V2.
        await MakeFriendsAsync(walkedTwice, me);
        var after = await SuggestionsAsync(me);
        Assert.DoesNotContain(after, s => s.User.Id == walkedTwice.Id);

        // Walked twice is now a friend: their friends become friends of friends.
        Assert.Equal(walkedOnceWithMutual.Id, after[0].User.Id);
    }

    [Fact]
    public async Task Default_limit_is_twenty()
    {
        var me = await PersonAsync("Me");
        var friend = await PersonAsync("Friend");
        await MakeFriendsAsync(me, friend);
        for (var i = 0; i < 22; i++)
        {
            await MakeFriendsAsync(friend, await PersonAsync($"P{i:D2}"));
        }

        Assert.Equal(FriendSuggestions.DefaultLimit, (await SuggestionsAsync(me)).Count);
        Assert.Equal(22, (await SuggestionsAsync(me, "?limit=50")).Count);
    }
}
