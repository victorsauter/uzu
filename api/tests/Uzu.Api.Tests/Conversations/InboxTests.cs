using System.Net;
using System.Net.Http.Json;
using Uzu.Api.Features.Conversations;
using Uzu.Api.Tests.Infrastructure;
using Microsoft.EntityFrameworkCore;

namespace Uzu.Api.Tests.Conversations;

/// <summary>The inbox and the access rules of each kind of conversation (V2 spec §4.13, ADR 0052).</summary>
public sealed class InboxTests(ApiFixture fixture) : ConversationTestBase(fixture)
{
    [Fact]
    public async Task Walk_threads_follow_v1_access()
    {
        var (organizer, participant, stranger) = (await PersonAsync("Olga"), await PersonAsync("Paul"), await PersonAsync("Sam"));
        var walkId = await UpcomingWalkAsync(organizer, participant);

        // Visible to its members as soon as they are members, without any message yet; its id is the walk's id.
        var item = Assert.Single((await InboxAsync(organizer)).Items);
        Assert.Equal(
            (walkId, ConversationKind.Walk, "Balade au parc", (Guid?)walkId, (Guid?)null, (LastMessageResponse?)null, 0),
            (item.Id, item.Kind, item.Title, item.WalkId, item.CareRequestId, item.LastMessage, item.UnreadCount));
        Assert.Equal(organizer.Id, Assert.Single(item.Avatars).Id);
        Assert.Equal([walkId], Ids(await InboxAsync(participant)));
        Assert.Empty((await InboxAsync(stranger)).Items);

        // Same readers and writers as V1: the conversation endpoints and the walk endpoints are the same thread.
        await PostOkAsync(participant, walkId, "On se retrouve à l'entrée ?");
        await PostWalkMessageOkAsync(organizer, walkId, "Oui, à 10 h.");
        var page = await MessagesOkAsync(participant, walkId);
        Assert.Equal(["On se retrouve à l'entrée ?", "Oui, à 10 h."], page.Items.Select(m => m.Text));
        var v1 = await OkAsync<Uzu.Api.Features.Messages.MessagePageResponse>(await organizer.Client.GetAsync($"/api/v1/walks/{walkId}/messages", Ct));
        Assert.Equal(page.Items.Select(m => m.Id), v1.Items.Select(m => m.Id));
        var conversation = await GetConversationOkAsync(participant, walkId);
        Assert.True(conversation.CanSend);
        Assert.Equal(new[] { organizer.Id, participant.Id }.Order(), conversation.Members.Select(m => m.Id).Order());

        // Not a member: 403 message.forbidden on the walk endpoint (V1), 404 conversation.not_found on the conversation.
        await AssertProblemAsync(await stranger.Client.PostAsync($"/api/v1/walks/{walkId}/messages", JsonContent.Create(new { text = "Coucou" }), Ct), HttpStatusCode.Forbidden, "message.forbidden");
        await AssertProblemAsync(await PostAsync(stranger, walkId, "Coucou"), HttpStatusCode.NotFound, "conversation.not_found");
        await AssertProblemAsync(await GetConversationAsync(stranger, walkId), HttpStatusCode.NotFound, "conversation.not_found");

        // A walk ended more than 7 days ago leaves the inbox unless it has messages; one ended 3 days ago stays.
        var quiet = await UpcomingWalkAsync(organizer, participant);
        var recent = await UpcomingWalkAsync(organizer, participant);
        var talked = await UpcomingWalkAsync(organizer, participant);
        await PostOkAsync(participant, talked, "Merci !");
        await MoveWalkStartAsync(quiet, DateTimeOffset.UtcNow.AddDays(-8));
        await MoveWalkStartAsync(recent, DateTimeOffset.UtcNow.AddDays(-3));
        await MoveWalkStartAsync(talked, DateTimeOffset.UtcNow.AddDays(-30));
        var inbox = Ids(await InboxAsync(participant, "?filter=Walks"));
        Assert.Contains(recent, inbox);
        Assert.Contains(talked, inbox);
        Assert.DoesNotContain(quiet, inbox);

        // A cancelled walk: readable, writing refused with walk.not_open, canSend false.
        Assert.Equal(HttpStatusCode.OK, (await organizer.Client.PostAsync($"/api/v1/walks/{walkId}/cancel", null, Ct)).StatusCode);
        await AssertProblemAsync(await PostAsync(participant, walkId, "Dommage"), HttpStatusCode.Conflict, "walk.not_open");
        Assert.False((await GetConversationOkAsync(participant, walkId)).CanSend);
        Assert.Equal(2, (await MessagesOkAsync(participant, walkId)).Items.Count);
    }

    [Fact]
    public async Task Care_conversation_members()
    {
        var victor = await OwnerAsync("Victor");
        var camille = await PersonAsync("Camille");
        await ShareDogAsync(victor.Client, victor.Dog.Id, camille);
        var (lea, bob) = (await PersonAsync("Lea"), await PersonAsync("Bob"));
        await RegisterDeviceAsync(victor.Client, "victor");

        // An invitation (target Bob) and an application (Lea): one conversation each, created with the application.
        var request = await PublishedRequestAsync(victor, bob.Id);
        var invitation = (await GetRequestOkAsync(bob.Client, request.Id)).MyApplication!;
        var application = await ApplyOkAsync(lea.Client, request.Id, "Je connais bien les border collies.");
        Assert.NotNull(invitation.ConversationId);
        Assert.NotNull(application.ConversationId);
        Assert.NotEqual(invitation.ConversationId, application.ConversationId);
        Assert.Equal(2, await WithDbAsync(db => db.Conversations.CountAsync(c => c.Kind == ConversationKind.Care, Ct)));

        // The creator and the candidate only.
        var conversation = await GetConversationOkAsync(lea, application.ConversationId!.Value);
        Assert.Equal(
            (ConversationKind.Care, "Promenade avec Victor", (Guid?)request.Id, true),
            (conversation.Kind, conversation.Title, conversation.CareRequestId, conversation.CanSend));
        Assert.Equal(new[] { victor.Id, lea.Id }.Order(), conversation.Members.Select(m => m.Id).Order());
        Assert.Equal("Promenade avec Lea", (await GetConversationOkAsync(victor.Person, application.ConversationId.Value)).Title);

        // The dogs' other owner sees the request and its candidates, never the conversations.
        foreach (var id in new[] { invitation.ConversationId!.Value, application.ConversationId.Value })
        {
            await AssertProblemAsync(await GetConversationAsync(camille, id), HttpStatusCode.NotFound, "conversation.not_found");
            await AssertProblemAsync(await PostAsync(camille, id, "Bonjour"), HttpStatusCode.NotFound, "conversation.not_found");
        }

        await AssertProblemAsync(await GetConversationAsync(bob, application.ConversationId.Value), HttpStatusCode.NotFound, "conversation.not_found");

        Assert.All(await CandidatesOkAsync(camille.Client, request.Id), c => Assert.Null(c.Application.ConversationId));
        Assert.All(await CandidatesOkAsync(victor.Client, request.Id), c => Assert.NotNull(c.Application.ConversationId));
        Assert.Empty((await InboxAsync(camille)).Items);
        Assert.Equal(
            new[] { invitation.ConversationId.Value, application.ConversationId.Value }.Order(),
            Ids(await InboxAsync(victor.Person, "?filter=Care")).Order());

        // The address goes through the conversation: the creator is notified, with the conversation's link.
        await PostOkAsync(lea, application.ConversationId.Value, "Je passe à quelle adresse ?");
        var push = Assert.Single(await PushesOfAsync("message_posted"));
        Assert.Equal(
            (victor.Id, "Promenade avec Lea", "Lea : Je passe à quelle adresse ?", $"uzu://conversations/{application.ConversationId}"),
            (push.UserId, push.Title, push.Body, push.Data["url"]));
    }

    [Fact]
    public async Task Unknown_or_hidden_conversation_is_not_found()
    {
        var (anna, ben, chloe) = (await PersonAsync("Anna"), await PersonAsync("Ben"), await PersonAsync("Chloe"));
        await MakeFriendsAsync(anna, ben);
        var direct = (await StartDirectOkAsync(anna, ben)).Id;
        var owner = await OwnerAsync("Victor");
        var request = await PublishedRequestAsync(owner);
        var care = (await ApplyOkAsync(anna.Client, request.Id)).ConversationId!.Value;

        async Task AssertNotFoundAsync(Person who, Guid id)
        {
            await AssertProblemAsync(await GetConversationAsync(who, id), HttpStatusCode.NotFound, "conversation.not_found");
            await AssertProblemAsync(await MessagesAsync(who, id), HttpStatusCode.NotFound, "conversation.not_found");
            await AssertProblemAsync(await PostAsync(who, id, "Coucou"), HttpStatusCode.NotFound, "conversation.not_found");
            await AssertProblemAsync(await MarkReadAsync(who, id), HttpStatusCode.NotFound, "conversation.not_found");
        }

        // Unknown, or not a member.
        await AssertNotFoundAsync(anna, Guid.NewGuid());
        await AssertNotFoundAsync(chloe, direct);
        await AssertNotFoundAsync(chloe, care);

        // A block in either direction hides the direct and the care conversation from both, answered like an unknown id.
        await BlockAsync(ben, anna.Id);
        await BlockAsync(owner.Person, anna.Id);
        await AssertNotFoundAsync(anna, direct);
        await AssertNotFoundAsync(ben, direct);
        await AssertNotFoundAsync(anna, care);
        await AssertNotFoundAsync(owner.Person, care);
        Assert.Empty((await InboxAsync(anna)).Items);
        Assert.Empty((await InboxAsync(ben)).Items);
        Assert.Empty((await InboxAsync(owner.Person)).Items);
        Assert.Equal(new UnreadCountResponse(0, 0, 0, 0), await UnreadAsync(ben));

        // Unblocking shows everything again (the friendship deleted by the block does not come back).
        await UnblockAsync(ben, anna.Id);
        await UnblockAsync(owner.Person, anna.Id);
        Assert.Equal(
            new[] { direct, care }.Order(),
            Ids(await InboxAsync(anna)).Order());
        Assert.Single((await MessagesOkAsync(ben, direct)).Items);
    }

    [Fact]
    public async Task A_private_message_is_reported_by_a_member_and_removed_through_the_report()
    {
        var (anna, ben, chloe) = (await PersonAsync("Anna"), await PersonAsync("Ben"), await PersonAsync("Chloe"));
        await MakeFriendsAsync(anna, ben);
        var direct = await StartDirectOkAsync(anna, ben, "Un message très désagréable.");
        var messageId = Assert.Single((await MessagesOkAsync(ben, direct.Id)).Items).Id;

        // Only those who read the conversation can report it; others get the conversation's 404.
        async Task<HttpResponseMessage> ReportAsync(Person who) =>
            await who.Client.PostAsJsonAsync("/api/v1/reports", new { type = "Harassment", facts = "Ce message est insultant envers moi.", contentKind = "Message", contentId = messageId }, Ct);
        await AssertProblemAsync(await ReportAsync(chloe), HttpStatusCode.NotFound, "conversation.not_found");
        var reported = await ReportAsync(ben);
        Assert.Equal(HttpStatusCode.Created, reported.StatusCode);
        var reportId = (await ReadJsonAsync(reported)).GetProperty("id").GetGuid();

        // The administrator has no access to the conversation itself; the report carries the copy, and removing it masks it.
        var (admin, _) = await AdminAsync();
        Assert.Equal(HttpStatusCode.NotFound, (await admin.GetAsync($"/api/v1/conversations/{direct.Id}/messages", Ct)).StatusCode);
        var removed = await admin.PostAsJsonAsync($"/api/v1/admin/reports/{reportId}/remove-content", new { reason = "Propos injurieux" }, Ct);
        Assert.Equal(HttpStatusCode.OK, removed.StatusCode);
        var shown = Assert.Single((await MessagesOkAsync(ben, direct.Id)).Items);
        Assert.Equal((true, "", (Guid?)null), (shown.Removed, shown.Text, shown.Author?.Id));
        Assert.Equal(("", (string?)null), ((await GetConversationOkAsync(ben, direct.Id)).LastMessage!.Text, (await GetConversationOkAsync(ben, direct.Id)).LastMessage!.AuthorName));
    }

    [Fact]
    public async Task The_inbox_is_sorted_by_last_message_and_paged_with_a_cursor()
    {
        var me = await PersonAsync("Me");
        var friends = new List<Person>();
        foreach (var name in new[] { "Ana", "Bea", "Cid" })
        {
            var friend = await PersonAsync(name);
            await MakeFriendsAsync(me, friend);
            friends.Add(friend);
        }

        var first = (await StartDirectOkAsync(me, friends[0])).Id;
        var second = (await StartDirectOkAsync(me, friends[1])).Id;
        var third = (await StartDirectOkAsync(me, friends[2])).Id;
        await PostOkAsync(friends[0], first, "Je remonte !");

        var page = await InboxAsync(me, "?limit=2");
        Assert.Equal([first, third], Ids(page));
        Assert.NotNull(page.Next);
        var rest = await InboxAsync(me, $"?limit=2&before={page.Next}");
        Assert.Equal([second], Ids(rest));
        Assert.Null(rest.Next);
        Assert.Equal("Je remonte !", (await InboxAsync(me)).Items[0].LastMessage!.Text);
        Assert.Equal("Ana", (await InboxAsync(me)).Items[0].LastMessage!.AuthorName);
        Assert.Equal("Ana", (await InboxAsync(me)).Items[0].Title);

        // Filters, and a cursor of another list or malformed: 400 request.invalid.
        Assert.Equal(3, (await InboxAsync(me, "?filter=Direct")).Items.Count);
        Assert.Empty((await InboxAsync(me, "?filter=Care")).Items);
        await AssertProblemAsync(await me.Client.GetAsync($"/api/v1/me/conversations?filter=Direct&before={page.Next}", Ct), HttpStatusCode.BadRequest, "request.invalid");
        await AssertProblemAsync(await me.Client.GetAsync("/api/v1/me/conversations?before=nope", Ct), HttpStatusCode.BadRequest, "request.invalid");
    }

    [Fact]
    public async Task A_message_notifies_the_other_members_with_the_conversation_link()
    {
        var (anna, ben) = (await PersonAsync("Anna"), await PersonAsync("Ben"));
        await RegisterDeviceAsync(anna.Client, "anna");
        await RegisterDeviceAsync(ben.Client, "ben");
        await MakeFriendsAsync(anna, ben);
        await WaitForNotificationsAsync();
        Factory.PushSender.Clear();

        var direct = await StartDirectOkAsync(anna, ben, "Tu viens samedi ?");
        var push = Assert.Single(await PushesOfAsync("message_posted"));
        Assert.Equal(
            (ben.Id, "Anna", "Anna : Tu viens samedi ?", $"uzu://conversations/{direct.Id}", direct.Id.ToString()),
            (push.UserId, push.Title, push.Body, push.Data["url"], push.Data["conversationId"]));

        // The messages preference is honoured.
        var preferences = await ben.Client.PutAsync("/api/v1/me/notification-preferences", JsonContent.Create(new { registrations = true, walkChanges = true, messages = false, reminders = true }), Ct);
        Assert.Equal(HttpStatusCode.OK, preferences.StatusCode);
        await PostOkAsync(anna, direct.Id, "Alors ?");
        Assert.Single(await PushesOfAsync("message_posted"));

        // In a walk, a member hidden for the author is not notified (nor is the author).
        var (organizer, carl) = (await PersonAsync("Olga"), await PersonAsync("Carl"));
        await RegisterDeviceAsync(organizer.Client, "olga");
        await RegisterDeviceAsync(carl.Client, "carl");
        var walkId = await UpcomingWalkAsync(organizer, anna, carl);
        await BlockAsync(organizer, carl.Id);
        await WaitForNotificationsAsync();
        Factory.PushSender.Clear();
        await PostOkAsync(anna, walkId, "Bonjour à tous");
        var walkPushes = await PushesOfAsync("message_posted");
        Assert.Equal(new[] { organizer.Id, carl.Id }.Order(), walkPushes.Select(p => p.UserId).Order());
        Assert.All(walkPushes, p => Assert.Equal(("Balade au parc", $"uzu://conversations/{walkId}"), (p.Title, p.Data["url"])));
        Factory.PushSender.Clear();
        await PostOkAsync(organizer, walkId, "Bienvenue");
        Assert.Equal([anna.Id], (await PushesOfAsync("message_posted")).Select(p => p.UserId));
    }
}
