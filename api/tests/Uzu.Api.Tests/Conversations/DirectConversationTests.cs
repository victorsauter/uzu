using System.Net;
using Uzu.Api.Features.Conversations;
using Uzu.Api.Tests.Infrastructure;
using Microsoft.EntityFrameworkCore;

namespace Uzu.Api.Tests.Conversations;

/// <summary>Direct conversations: who may open one, one per pair, messages, accounts (V2 spec §4.13, §4.16).</summary>
public sealed class DirectConversationTests(ApiFixture fixture) : ConversationTestBase(fixture)
{
    [Fact]
    public async Task Allowed_for_friends_or_shared_context()
    {
        var me = await PersonAsync("Me");

        // A stranger: no "message request", a friend request is the way (403 conversation.not_allowed, nothing created).
        var stranger = await PersonAsync("Stranger");
        await AssertProblemAsync(await StartDirectAsync(me, stranger.Id), HttpStatusCode.Forbidden, "conversation.not_allowed");
        Assert.Equal(0, await WithDbAsync(db => db.Conversations.CountAsync(c => c.Kind == ConversationKind.Direct, Ct)));

        // Friends.
        var friend = await PersonAsync("Friend");
        await MakeFriendsAsync(me, friend);
        var withFriend = await StartDirectOkAsync(me, friend, "  Salut !  ");
        Assert.Equal(
            (ConversationKind.Direct, "Friend", true, "Salut !", "Me", (Guid?)null, (Guid?)null),
            (withFriend.Kind, withFriend.Title, withFriend.CanSend, withFriend.LastMessage!.Text, withFriend.LastMessage.AuthorName, withFriend.WalkId, withFriend.CareRequestId));
        Assert.Equal(new[] { me.Id, friend.Id }.Order(), withFriend.Members.Select(m => m.Id).Order());
        Assert.Equal(friend.Id, Assert.Single(withFriend.Avatars).Id);
        Assert.Equivalent(withFriend, await GetConversationOkAsync(me, withFriend.Id), strict: true);

        // A shared walk that is not cancelled, upcoming or past, as organizer or accepted human.
        var organizer = await PersonAsync("Organizer");
        var buddy = await PersonAsync("Buddy");
        var walkId = await UpcomingWalkAsync(organizer, me, buddy);
        await StartDirectOkAsync(me, organizer);
        await StartDirectOkAsync(buddy, me);
        await MoveWalkStartAsync(walkId, DateTimeOffset.UtcNow.AddDays(-60));
        await StartDirectOkAsync(organizer, buddy);

        // A cancelled walk or a pending registration is not shared.
        var other = await PersonAsync("Other");
        var waiting = await PersonAsync("Waiting");
        var cancelled = await UpcomingWalkAsync(other, me);
        Assert.Equal(HttpStatusCode.OK, (await other.Client.PostAsync($"/api/v1/walks/{cancelled}/cancel", null, Ct)).StatusCode);
        var approval = await CreateWalkAsync(other.Client, ("access", "Approval"), ("startsAt", Tomorrow.AddDays(2)));
        var waitingDog = await CreateDogOfSizeAsync(waiting.Client, "Pépite", "Small");
        await RegisterOkAsync(waiting.Client, approval.Id, waitingDog.Id);
        await AssertProblemAsync(await StartDirectAsync(me, other.Id), HttpStatusCode.Forbidden, "conversation.not_allowed");
        await AssertProblemAsync(await StartDirectAsync(waiting, other.Id), HttpStatusCode.Forbidden, "conversation.not_allowed");

        // A care request: its creator and a candidate.
        var owner = await OwnerAsync("Victor");
        var request = await PublishedRequestAsync(owner);
        await ApplyOkAsync(stranger.Client, request.Id);
        await StartDirectOkAsync(owner.Person, stranger);
        await StartDirectOkAsync(stranger, owner.Person);

        // Oneself, and an unknown person.
        await AssertProblemAsync(await StartDirectAsync(me, me.Id), HttpStatusCode.Forbidden, "conversation.not_allowed");
        await AssertProblemAsync(await StartDirectAsync(me, Guid.NewGuid()), HttpStatusCode.NotFound, "user.not_found");
    }

    [Fact]
    public async Task One_per_pair()
    {
        var (anna, ben) = (await PersonAsync("Anna"), await PersonAsync("Ben"));
        await MakeFriendsAsync(anna, ben);

        var first = await StartDirectOkAsync(anna, ben, "Un");
        var second = await StartDirectOkAsync(ben, anna, "Deux");
        Assert.Equal(first.Id, second.Id);
        Assert.Equal(["Un", "Deux"], (await MessagesOkAsync(anna, first.Id)).Items.Select(m => m.Text));

        // Opened by both at the same time, several pairs: exactly one conversation per pair, every message kept.
        var pairs = new List<(Person A, Person B)>();
        for (var i = 0; i < 4; i++)
        {
            var (a, b) = (await PersonAsync($"A{i}"), await PersonAsync($"B{i}"));
            await MakeFriendsAsync(a, b);
            pairs.Add((a, b));
        }

        var responses = await Task.WhenAll(pairs.SelectMany(p => new[] { StartDirectAsync(p.A, p.B.Id, "Ping"), StartDirectAsync(p.B, p.A.Id, "Pong") }));
        Assert.All(responses, r => Assert.Equal(HttpStatusCode.Created, r.StatusCode));
        foreach (var (a, b) in pairs)
        {
            var key = Uzu.Api.Features.Friends.Friendship.PairKeyOf(a.Id, b.Id);
            var conversations = await WithDbAsync(db => db.Conversations.Where(c => c.DirectKey == key).Select(c => c.Id).ToListAsync(Ct));
            var id = Assert.Single(conversations);
            Assert.Equal(["Ping", "Pong"], (await MessagesOkAsync(a, id)).Items.Select(m => m.Text).Order());
            Assert.Equal(2, await WithDbAsync(db => db.ConversationMembers.CountAsync(m => m.ConversationId == id, Ct)));
        }
    }

    [Fact]
    public async Task Message_length()
    {
        var (anna, ben) = (await PersonAsync("Anna"), await PersonAsync("Ben"));
        await MakeFriendsAsync(anna, ben);
        var conversation = await StartDirectOkAsync(anna, ben, new string('a', 1000));

        foreach (var text in new[] { "", "   ", new string('a', 1001), null })
        {
            await AssertValidationProblemAsync(await StartDirectAsync(anna, ben.Id, text!), "text");
            await AssertValidationProblemAsync(await PostAsync(anna, conversation.Id, text), "text");
        }

        Assert.Equal(1000, (await PostOkAsync(ben, conversation.Id, " " + new string('b', 1000) + " ")).Text.Length);
        Assert.Equal(2, (await MessagesOkAsync(anna, conversation.Id)).Items.Count);
    }

    [Fact]
    public async Task Account_deletion_and_suspension()
    {
        var (anna, ben) = (await PersonAsync("Anna"), await PersonAsync("Ben"));
        await MakeFriendsAsync(anna, ben);
        var direct = await StartDirectOkAsync(anna, ben, "Coucou Ben");
        var owner = await OwnerAsync("Victor");
        var request = await PublishedRequestAsync(owner);
        var care = (await ApplyOkAsync(anna.Client, request.Id)).ConversationId!.Value;
        await PostOkAsync(anna, care, "Je peux le promener.");

        // Suspension: memberships kept, messages still shown, writing refused with account.suspended; reading goes on.
        await SuspendAsync(anna.Id);
        await AssertProblemAsync(await PostAsync(anna, direct.Id, "Toujours là ?"), HttpStatusCode.Forbidden, "account.suspended");
        await AssertProblemAsync(await StartDirectAsync(anna, ben.Id), HttpStatusCode.Forbidden, "account.suspended");
        Assert.Equal("Coucou Ben", Assert.Single((await MessagesOkAsync(ben, direct.Id)).Items).Text);
        Assert.Equal(anna.Id, Assert.Single((await MessagesOkAsync(ben, direct.Id)).Items).Author!.Id);
        Assert.Single((await MessagesOkAsync(anna, direct.Id)).Items);
        Assert.Equal(4, await WithDbAsync(db => db.ConversationMembers.CountAsync(m => m.ConversationId == direct.Id || m.ConversationId == care, Ct)));
        await SuspendAsync(anna.Id, suspended: false);
        await PostOkAsync(anna, direct.Id, "De retour.");

        // Deletion: member rows deleted, messages kept without author, conversations kept for the other person with
        // sending closed; the care conversation of the deleted application keeps its messages, without application.
        Assert.Equal(HttpStatusCode.NoContent, (await anna.Client.DeleteAsync("/api/v1/me", Ct)).StatusCode);
        Assert.Equal(0, await WithDbAsync(db => db.ConversationMembers.CountAsync(m => m.UserId == anna.Id, Ct)));
        var seen = await GetConversationOkAsync(ben, direct.Id);
        Assert.Equal(("Ancien membre", false, ben.Id), (seen.Title, seen.CanSend, Assert.Single(seen.Members).Id));
        Assert.Empty(seen.Avatars);
        Assert.All((await MessagesOkAsync(ben, direct.Id)).Items, m => Assert.Null(m.Author));
        Assert.Equal(["Coucou Ben", "De retour."], (await MessagesOkAsync(ben, direct.Id)).Items.Select(m => m.Text));
        await AssertProblemAsync(await PostAsync(ben, direct.Id, "Tu es là ?"), HttpStatusCode.Forbidden, "conversation.not_allowed");
        Assert.Contains(direct.Id, Ids(await InboxAsync(ben)));

        var careSeen = await GetConversationOkAsync(owner.Person, care);
        Assert.Equal(("Ancien membre", (Guid?)null, false), (careSeen.Title, careSeen.CareRequestId, careSeen.CanSend));
        Assert.Null(await WithDbAsync(db => db.Conversations.Where(c => c.Id == care).Select(c => c.CareApplicationId).SingleAsync(Ct)));
        Assert.Equal("Je peux le promener.", Assert.Single((await MessagesOkAsync(owner.Person, care)).Items).Text);
        await AssertProblemAsync(await PostAsync(owner.Person, care, "Dommage"), HttpStatusCode.Forbidden, "conversation.not_allowed");

        // Opening a conversation with the deleted account: like any unknown person.
        await AssertProblemAsync(await StartDirectAsync(ben, anna.Id), HttpStatusCode.NotFound, "user.not_found");
    }

    [Fact]
    public async Task A_message_racing_an_account_deletion_leaves_a_consistent_state()
    {
        for (var round = 0; round < 3; round++)
        {
            var (anna, ben) = (await PersonAsync($"Anna{round}"), await PersonAsync($"Ben{round}"));
            await MakeFriendsAsync(anna, ben);
            var direct = await StartDirectOkAsync(anna, ben, "Premier");

            var post = PostAsync(ben, direct.Id, "En même temps");
            var deletion = anna.Client.DeleteAsync("/api/v1/me", Ct);
            var (posted, deleted) = (await post, await deletion);
            Assert.Equal(HttpStatusCode.NoContent, deleted.StatusCode);
            Assert.Contains(posted.StatusCode, new[] { HttpStatusCode.Created, HttpStatusCode.Forbidden });

            // Either the message landed (and stays, with its author), or it was refused and nothing was written.
            var texts = (await MessagesOkAsync(ben, direct.Id)).Items.Select(m => m.Text).ToList();
            Assert.Equal(posted.StatusCode == HttpStatusCode.Created ? ["Premier", "En même temps"] : ["Premier"], texts);
            Assert.Equal([ben.Id], await WithDbAsync(db => db.ConversationMembers.Where(m => m.ConversationId == direct.Id).Select(m => m.UserId).ToListAsync(Ct)));
        }
    }
}
