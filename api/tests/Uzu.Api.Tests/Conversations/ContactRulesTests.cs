using System.Net;
using Uzu.Api.Features.Conversations;
using Uzu.Api.Features.Friends;
using Uzu.Api.Tests.Infrastructure;
using Microsoft.EntityFrameworkCore;

namespace Uzu.Api.Tests.Conversations;

/// <summary>Who can write to whom (<see cref="ContactRules"/>, V2 spec §4.13, ADR 0052 and 0056).</summary>
public sealed class ContactRulesTests(ApiFixture fixture) : ConversationTestBase(fixture)
{
    private Task<Guid?> DirectIdAsync(Person a, Person b)
    {
        var key = Friendship.PairKeyOf(a.Id, b.Id);
        return WithDbAsync(db => db.Conversations.Where(c => c.DirectKey == key).Select(c => (Guid?)c.Id).SingleOrDefaultAsync(Ct));
    }

    [Fact]
    public async Task Accepting_friend_request_opens_conversation()
    {
        // With a message: placed in the new conversation, by the requester, dated at the acceptance.
        var (anna, ben) = (await PersonAsync("Anna"), await PersonAsync("Ben"));
        var sent = await SendOkAsync(anna, ben, "On s'est croisés au parc ?");
        Assert.Null(await DirectIdAsync(anna, ben));
        var beforeAccept = DateTimeOffset.UtcNow.AddSeconds(-1);
        await OkAsync<FriendRequestResultResponse>(await AcceptAsync(ben, sent.FriendshipId));
        var id = (await DirectIdAsync(anna, ben))!.Value;
        var message = Assert.Single((await MessagesOkAsync(ben, id)).Items);
        Assert.Equal(("On s'est croisés au parc ?", anna.Id, false), (message.Text, message.Author!.Id, message.IsMine));
        Assert.True(message.CreatedAt >= beforeAccept);
        Assert.Equal([id], Ids(await InboxAsync(ben)));
        Assert.Equal(1, (await UnreadAsync(ben)).Direct);
        Assert.True((await GetConversationOkAsync(anna, id)).CanSend);

        // Without a message, or with a message an administrator removed: the conversation opens empty.
        var (chloe, dan, eve) = (await PersonAsync("Chloe"), await PersonAsync("Dan"), await PersonAsync("Eve"));
        await MakeFriendsAsync(chloe, dan);
        Assert.Empty((await MessagesOkAsync(dan, (await DirectIdAsync(chloe, dan))!.Value)).Items);
        var removed = await SendOkAsync(eve, dan, "Message retiré");
        await WithDbAsync(db => db.Friendships.Where(f => f.Id == removed.FriendshipId)
            .ExecuteUpdateAsync(s => s.SetProperty(f => f.MessageRemovedAt, DateTimeOffset.UtcNow), Ct));
        await OkAsync<FriendRequestResultResponse>(await AcceptAsync(dan, removed.FriendshipId));
        Assert.Empty((await MessagesOkAsync(dan, (await DirectIdAsync(eve, dan))!.Value)).Items);

        // An existing conversation (walk buddies who already talked) is reused: the message comes last.
        var (fred, gina, organizer) = (await PersonAsync("Fred"), await PersonAsync("Gina"), await PersonAsync("Olga"));
        await UpcomingWalkAsync(organizer, fred, gina);
        var existing = await StartDirectOkAsync(fred, gina, "Belle balade !");
        var request = await SendOkAsync(gina, fred, "Ajoute-moi !");
        await OkAsync<FriendRequestResultResponse>(await AcceptAsync(fred, request.FriendshipId));
        Assert.Equal(existing.Id, await DirectIdAsync(fred, gina));
        Assert.Equal(["Belle balade !", "Ajoute-moi !"], (await MessagesOkAsync(fred, existing.Id)).Items.Select(m => m.Text));

        // Crossing requests: friends at once; the waiting request's message, then the one just written.
        var (hugo, ines) = (await PersonAsync("Hugo"), await PersonAsync("Ines"));
        await SendOkAsync(hugo, ines, "Salut Ines");
        var crossing = await SendOkAsync(ines, hugo, "Salut Hugo");
        Assert.Equal(FriendshipState.Friend, crossing.State);
        var crossed = await MessagesOkAsync(hugo, (await DirectIdAsync(hugo, ines))!.Value);
        Assert.Equal([("Salut Ines", hugo.Id), ("Salut Hugo", ines.Id)], crossed.Items.Select(m => (m.Text, m.Author!.Id)));

        // A crossing request with a block opens nothing (no friendship either).
        var (jade, karl) = (await PersonAsync("Jade"), await PersonAsync("Karl"));
        await SendOkAsync(jade, karl, "Hello");
        await BlockAsync(jade, karl.Id);
        await SendOkAsync(karl, jade, "Hello aussi");
        Assert.Null(await DirectIdAsync(jade, karl));
    }

    [Fact]
    public async Task Blocked_is_not_found()
    {
        var (anna, ben, organizer) = (await PersonAsync("Anna"), await PersonAsync("Ben"), await PersonAsync("Olga"));
        await MakeFriendsAsync(anna, ben);
        var direct = await StartDirectOkAsync(anna, ben);
        await UpcomingWalkAsync(organizer, anna);
        await StartDirectOkAsync(organizer, anna);

        // Either direction: opening a conversation answers like the profile of an unknown person.
        await BlockAsync(anna, ben.Id);
        await BlockAsync(organizer, anna.Id);
        var unknown = await AssertProblemAsync(await StartDirectAsync(ben, Guid.NewGuid()), HttpStatusCode.NotFound, "user.not_found");
        foreach (var (from, to) in new[] { (anna, ben), (ben, anna), (organizer, anna), (anna, organizer) })
        {
            var body = await AssertProblemAsync(await StartDirectAsync(from, to.Id), HttpStatusCode.NotFound, "user.not_found");
            Assert.Equal(unknown.GetProperty("title").GetString(), body.GetProperty("title").GetString());
            await AssertProblemAsync(await from.Client.GetAsync($"/api/v1/users/{to.Id}", Ct), HttpStatusCode.NotFound, "user.not_found");
        }

        // The existing conversation leaves the inbox of both and its id is unknown to them.
        Assert.Empty((await InboxAsync(anna, "?filter=Direct")).Items);
        Assert.Empty((await InboxAsync(ben)).Items);
        await AssertProblemAsync(await GetConversationAsync(ben, direct.Id), HttpStatusCode.NotFound, "conversation.not_found");
        await AssertProblemAsync(await PostAsync(anna, direct.Id, "Coucou"), HttpStatusCode.NotFound, "conversation.not_found");
        Assert.Equal(1, await WithDbAsync(db => db.Messages.CountAsync(m => m.ConversationId == direct.Id, Ct)));
    }

    [Fact]
    public async Task Unfriend_closes_sending()
    {
        var (anna, ben) = (await PersonAsync("Anna"), await PersonAsync("Ben"));
        await MakeFriendsAsync(anna, ben);
        var direct = await StartDirectOkAsync(anna, ben, "Avant");

        // Removing the friend, with no walk or care shared: reading stays, sending is closed for both.
        Assert.Equal(HttpStatusCode.NoContent, (await RemoveAsync(ben, anna.Id)).StatusCode);
        foreach (var who in new[] { anna, ben })
        {
            var conversation = await GetConversationOkAsync(who, direct.Id);
            Assert.False(conversation.CanSend);
            Assert.Equal("Avant", Assert.Single((await MessagesOkAsync(who, direct.Id)).Items).Text);
            await AssertProblemAsync(await PostAsync(who, direct.Id, "Après"), HttpStatusCode.Forbidden, "conversation.not_allowed");
        }

        await AssertProblemAsync(await StartDirectAsync(anna, ben.Id), HttpStatusCode.Forbidden, "conversation.not_allowed");
        Assert.Contains(direct.Id, Ids(await InboxAsync(anna)));

        // A shared walk keeps them in contact without friendship; a new friendship would too.
        var organizer = await PersonAsync("Olga");
        await UpcomingWalkAsync(organizer, anna, ben);
        Assert.True((await GetConversationOkAsync(anna, direct.Id)).CanSend);
        await PostOkAsync(ben, direct.Id, "On se voit à la balade");
    }

    [Fact]
    public async Task Can_message_flag()
    {
        var me = await PersonAsync("Me");
        var (stranger, friend, buddy, organizer) = (await PersonAsync("Stranger"), await PersonAsync("Friend"), await PersonAsync("Buddy"), await PersonAsync("Olga"));
        await MakeFriendsAsync(me, friend);
        await UpcomingWalkAsync(organizer, me, buddy);
        var owner = await OwnerAsync("Victor");
        var request = await PublishedRequestAsync(owner);
        await ApplyOkAsync(me.Client, request.Id);

        Assert.False((await ProfileAsync(me, me.Id)).CanMessage);
        Assert.False((await ProfileAsync(me, stranger.Id)).CanMessage);
        Assert.False((await ProfileAsync(stranger, me.Id)).CanMessage);
        Assert.True((await ProfileAsync(me, friend.Id)).CanMessage);
        Assert.True((await ProfileAsync(friend, me.Id)).CanMessage);
        Assert.True((await ProfileAsync(me, buddy.Id)).CanMessage);
        Assert.True((await ProfileAsync(buddy, organizer.Id)).CanMessage);
        Assert.True((await ProfileAsync(owner.Person, me.Id)).CanMessage);
        Assert.True((await ProfileAsync(me, owner.Id)).CanMessage);

        // It follows the rules as they change: unfriending turns it off.
        Assert.Equal(HttpStatusCode.NoContent, (await RemoveAsync(me, friend.Id)).StatusCode);
        Assert.False((await ProfileAsync(me, friend.Id)).CanMessage);
    }

    [Fact]
    public async Task Suspended_friend_stays_in_contact()
    {
        // Like a walk or a care request shared with a suspended person, a friendship with them keeps the contact: the
        // friend can still write in their direct conversation (the suspended person cannot, as anyone suspended).
        var (anna, ben) = (await PersonAsync("Anna"), await PersonAsync("Ben"));
        await MakeFriendsAsync(anna, ben);
        var direct = await StartDirectOkAsync(anna, ben, "Salut Ben");
        await SuspendAsync(ben.Id);

        Assert.True((await GetConversationOkAsync(anna, direct.Id)).CanSend);
        Assert.Equal("Tu es là ?", (await PostOkAsync(anna, direct.Id, "Tu es là ?")).Text);
        Assert.Equal(direct.Id, (await StartDirectOkAsync(anna, ben, "Encore moi")).Id);
        Assert.True(await WithDbAsync(db => ContactRules.AreInContactAsync(db, anna.Id, ben.Id, Ct)));

        // A block still ends the contact, suspended or not.
        await BlockAsync(anna, ben.Id);
        Assert.False(await WithDbAsync(db => ContactRules.AreInContactAsync(db, anna.Id, ben.Id, Ct)));
    }
}
