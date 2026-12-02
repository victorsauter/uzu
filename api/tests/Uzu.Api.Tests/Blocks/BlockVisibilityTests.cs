using System.Net;
using System.Net.Http.Json;
using System.Text.Json.Nodes;
using Uzu.Api.Features.Dogs;
using Uzu.Api.Features.Messages;
using Uzu.Api.Features.Users;
using Uzu.Api.Features.Walks;
using Uzu.Api.Tests.Infrastructure;
using Uzu.Api.Tests.Reports;

namespace Uzu.Api.Tests.Blocks;

/// <summary>
/// V2 spec §4.4 (ADR 0048): a block hides, both ways, the profile, the humans of a dog and the messages of a walk
/// thread; the blocked person cannot tell a block from an unknown account; walks keep the V1 rule.
/// </summary>
public sealed class BlockVisibilityTests(ApiFixture fixture) : ContentReportTestBase(fixture)
{
    private static async Task BlockOkAsync(HttpClient client, Guid userId)
    {
        var response = await client.PostAsJsonAsync("/api/v1/blocks", new { userId }, Ct);
        Assert.True(response.StatusCode == HttpStatusCode.OK, await response.Content.ReadAsStringAsync(Ct));
    }

    private static async Task UnblockAsync(HttpClient client, Guid userId) =>
        Assert.Equal(HttpStatusCode.NoContent, (await client.DeleteAsync($"/api/v1/blocks/{userId}", Ct)).StatusCode);

    private static Task<HttpResponseMessage> GetUserAsync(HttpClient client, Guid id) => client.GetAsync($"/api/v1/users/{id}", Ct);

    private static Task<HttpResponseMessage> GetDogResponseAsync(HttpClient client, Guid id) => client.GetAsync($"/api/v1/dogs/{id}", Ct);

    private static async Task<List<DogResponse>> MyDogsAsync(HttpClient client) =>
        (await client.GetFromJsonAsync<List<DogResponse>>("/api/v1/me/dogs", Json, Ct))!;

    private static async Task<CreatedDogInvitationResponse> InviteOkAsync(HttpClient client, Guid dogId)
    {
        var response = await client.PostAsJsonAsync($"/api/v1/dogs/{dogId}/invitations", new { role = "Owner" }, Ct);
        Assert.True(response.StatusCode == HttpStatusCode.Created, await response.Content.ReadAsStringAsync(Ct));
        return (await response.Content.ReadFromJsonAsync<CreatedDogInvitationResponse>(Json, Ct))!;
    }

    /// <summary>Two people who share one dog, created by the first.</summary>
    private async Task<(HttpClient Owner, Guid OwnerId, HttpClient CoOwner, Guid CoOwnerId, DogResponse Dog)> CoupleAsync(string owner, string coOwner)
    {
        var (ownerClient, ownerId, dog) = await DogOwnerAsync(owner);
        var (coOwnerClient, coOwnerSession) = await SignedInAsync(coOwner, coOwner);
        var invitation = await InviteOkAsync(ownerClient, dog.Id);
        var accepted = await coOwnerClient.PostAsync($"/api/v1/dog-invitations/{invitation.Token}/accept", null, Ct);
        Assert.True(accepted.StatusCode == HttpStatusCode.OK, await accepted.Content.ReadAsStringAsync(Ct));
        return (ownerClient, ownerId, coOwnerClient, coOwnerSession.User.Id, (await accepted.Content.ReadFromJsonAsync<DogResponse>(Json, Ct))!);
    }

    private static async Task<PublicUserResponse> ReadProfileAsync(HttpResponseMessage response)
    {
        Assert.True(response.StatusCode == HttpStatusCode.OK, await response.Content.ReadAsStringAsync(Ct));
        return (await response.Content.ReadFromJsonAsync<PublicUserResponse>(Json, Ct))!;
    }

    private static async Task<DogResponse> ReadDogAsync(HttpResponseMessage response)
    {
        Assert.True(response.StatusCode == HttpStatusCode.OK, await response.Content.ReadAsStringAsync(Ct));
        return (await response.Content.ReadFromJsonAsync<DogResponse>(Json, Ct))!;
    }

    /// <summary>What a client can observe of a response, without what differs on every request (<c>traceId</c>, dates).</summary>
    private static async Task<string> ObservableAsync(HttpResponseMessage response)
    {
        var body = JsonNode.Parse(await response.Content.ReadAsStringAsync(Ct))!.AsObject();
        body.Remove("traceId");
        var headers = string.Join(",", response.Headers.Select(h => h.Key).Concat(response.Content.Headers.Select(h => h.Key))
            .Where(name => !name.Equals("Date", StringComparison.OrdinalIgnoreCase)).Order());
        return $"{(int)response.StatusCode}|{response.Content.Headers.ContentType}|{headers}|{body.ToJsonString()}";
    }

    [Fact]
    public async Task Profile_is_hidden_both_ways()
    {
        var (blocker, blockerSession) = await SignedInAsync("blocker", "Blocker");
        var (blocked, blockedSession) = await SignedInAsync("blocked", "Blocked");
        var (neutral, _) = await SignedInAsync("neutral", "Neutral");
        var blockerId = blockerSession.User.Id;
        var blockedId = blockedSession.User.Id;
        Assert.Equal(HttpStatusCode.OK, (await GetUserAsync(blocker, blockedId)).StatusCode);

        await BlockOkAsync(blocker, blockedId);

        // The blocker no longer sees the blocked person, nor the blocked person the blocker.
        await AssertProblemAsync(await GetUserAsync(blocker, blockedId), HttpStatusCode.NotFound, "user.not_found");
        await AssertProblemAsync(await GetUserAsync(blocked, blockerId), HttpStatusCode.NotFound, "user.not_found");

        // Everyone else, and oneself, are unaffected.
        Assert.Equal(blockedId, (await ReadProfileAsync(await GetUserAsync(neutral, blockedId))).Id);
        Assert.Equal(blockerId, (await ReadProfileAsync(await GetUserAsync(neutral, blockerId))).Id);
        Assert.Equal(blockerId, (await ReadProfileAsync(await GetUserAsync(blocker, blockerId))).Id);
        Assert.Equal(blockedId, (await ReadProfileAsync(await GetUserAsync(blocked, blockedId))).Id);

        // Hiding is mutual: when both blocked each other, still hidden, and one unblock does not lift it.
        await BlockOkAsync(blocked, blockerId);
        await UnblockAsync(blocker, blockedId);
        await AssertProblemAsync(await GetUserAsync(blocker, blockedId), HttpStatusCode.NotFound, "user.not_found");
        await AssertProblemAsync(await GetUserAsync(blocked, blockerId), HttpStatusCode.NotFound, "user.not_found");
    }

    [Fact]
    public async Task A_hidden_profile_answers_exactly_like_an_unknown_one()
    {
        var (blocker, blockerSession) = await SignedInAsync("blocker", "Blocker");
        var (blocked, blockedSession) = await SignedInAsync("blocked", "Blocked");
        await BlockOkAsync(blocker, blockedSession.User.Id);

        var unknownForBlocker = await ObservableAsync(await GetUserAsync(blocker, Guid.NewGuid()));
        var unknownForBlocked = await ObservableAsync(await GetUserAsync(blocked, Guid.NewGuid()));
        var hiddenFromBlocker = await ObservableAsync(await GetUserAsync(blocker, blockedSession.User.Id));
        var hiddenFromBlocked = await ObservableAsync(await GetUserAsync(blocked, blockerSession.User.Id));

        // Status, content type, header names and every field of the body.
        Assert.Equal(unknownForBlocker, hiddenFromBlocker);
        Assert.Equal(unknownForBlocked, hiddenFromBlocked);
        Assert.DoesNotContain("block", hiddenFromBlocked, StringComparison.OrdinalIgnoreCase);

        // A deleted account answers the same.
        var (gone, goneSession) = await SignedInAsync("gone", "Gone");
        Assert.Equal(HttpStatusCode.NoContent, (await gone.DeleteAsync("/api/v1/me", Ct)).StatusCode);
        Assert.Equal(hiddenFromBlocked, await ObservableAsync(await GetUserAsync(blocked, goneSession.User.Id)));
    }

    [Fact]
    public async Task Dog_hides_blocked_humans()
    {
        var (owner, ownerId, coOwner, coOwnerId, dog) = await CoupleAsync("victor", "camille");
        var (viewer, viewerSession) = await SignedInAsync("viewer", "Viewer");
        var viewerId = viewerSession.User.Id;
        Assert.Equal(2, (await ReadDogAsync(await GetDogResponseAsync(viewer, dog.Id))).Members.Count);

        // The viewer blocked one human: the dog stays, with the other one.
        await BlockOkAsync(viewer, coOwnerId);
        var seen = await ReadDogAsync(await GetDogResponseAsync(viewer, dog.Id));
        Assert.Equal([ownerId], seen.Members.Select(m => m.User.Id));
        Assert.Equal(dog.Name, seen.Name);

        // The same in the other direction: the co-owner blocked the viewer's other side.
        await UnblockAsync(viewer, coOwnerId);
        await BlockOkAsync(coOwner, viewerId);
        Assert.Equal([ownerId], (await ReadDogAsync(await GetDogResponseAsync(viewer, dog.Id))).Members.Select(m => m.User.Id));

        // The humans see each other and the dog as before.
        Assert.Equal(2, (await ReadDogAsync(await GetDogResponseAsync(owner, dog.Id))).Members.Count);
        Assert.Equal(2, (await ReadDogAsync(await GetDogResponseAsync(coOwner, dog.Id))).Members.Count);

        // Every human hidden: the dog does not exist for the viewer, like an unknown dog.
        await BlockOkAsync(viewer, ownerId);
        var hidden = await GetDogResponseAsync(viewer, dog.Id);
        await AssertProblemAsync(hidden, HttpStatusCode.NotFound, "dog.not_found");
        Assert.Equal(
            await ObservableAsync(await GetDogResponseAsync(viewer, Guid.NewGuid())),
            await ObservableAsync(await GetDogResponseAsync(viewer, dog.Id)));
    }

    [Fact]
    public async Task Hidden_humans_disappear_from_every_dog_of_a_response()
    {
        var (owner, ownerId, coOwner, coOwnerId, dog) = await CoupleAsync("victor", "camille");
        var (viewer, _) = await SignedInAsync("viewer", "Viewer");
        await BlockOkAsync(viewer, coOwnerId);

        // Public profile of the visible owner: the dog is listed without the hidden human.
        var profile = await ReadProfileAsync(await GetUserAsync(viewer, ownerId));
        Assert.Equal([ownerId], Assert.Single(profile.Dogs).Members.Select(m => m.User.Id));
        Assert.Equal(2, Assert.Single((await ReadProfileAsync(await GetUserAsync(owner, ownerId))).Dogs).Members.Count);

        // A viewer who is linked to the dog (here the owner, who blocked the co-owner) sees it the same way.
        await BlockOkAsync(owner, coOwnerId);
        Assert.Equal([ownerId], Assert.Single(await MyDogsAsync(owner)).Members.Select(m => m.User.Id));
        Assert.Equal([ownerId], (await ReadDogAsync(await GetDogResponseAsync(owner, dog.Id))).Members.Select(m => m.User.Id));

        // The invitation preview of a dog hides them too.
        var invitation = await InviteOkAsync(owner, dog.Id);
        var preview = await ReadJsonAsync(await viewer.GetAsync($"/api/v1/dog-invitations/{invitation.Token}", Ct));
        Assert.Equal([ownerId], preview.GetProperty("dog").GetProperty("members").EnumerateArray()
            .Select(m => m.GetProperty("user").GetProperty("id").GetGuid()));
    }

    [Fact]
    public async Task Messages_of_hidden_user_are_masked()
    {
        var thread = await ThreadWithMessageAsync("Un message de la participante.");
        var (third, _, thirdDog) = await DogOwnerAsync("third");
        await RegisterOkAsync(third, thread.Walk.Id, thirdDog.Id);
        await PostMessageAsync(thread.Organizer, thread.Walk.Id, "Réponse de l'organisateur.");
        await PostMessageAsync(third, thread.Walk.Id, "Message d'une tierce personne.");
        await BlockOkAsync(thread.Organizer, thread.AuthorId);

        // The blocker: the message stays in its place, without text or author.
        var page = await ListMessagesAsync(thread.Organizer, thread.Walk.Id);
        Assert.Equal([thread.Message.Id], page.Items.Where(m => m.Hidden).Select(m => m.Id));
        var masked = page.Items[0];
        Assert.Equal(thread.Message.Id, masked.Id);
        Assert.True(masked.Hidden);
        Assert.False(masked.Removed);
        Assert.Equal("", masked.Text);
        Assert.Null(masked.Author);
        Assert.False(masked.IsMine);
        Assert.Equal(thread.Message.CreatedAt, masked.CreatedAt);
        Assert.Equal(["", "Réponse de l'organisateur.", "Message d'une tierce personne."], page.Items.Select(m => m.Text));
        Assert.Equal([false, false, false], page.Items.Select(m => m.Removed));
        Assert.All(page.Items.Skip(1), m => Assert.False(m.Hidden));

        // The blocked person: the organizer's message is masked, their own is not.
        var seenByBlocked = await ListMessagesAsync(thread.Author, thread.Walk.Id);
        Assert.Equal([thread.Message.Text, "", "Message d'une tierce personne."], seenByBlocked.Items.Select(m => m.Text));
        Assert.Equal([false, true, false], seenByBlocked.Items.Select(m => m.Hidden));
        Assert.True(seenByBlocked.Items[0].IsMine);
        Assert.Null(seenByBlocked.Items[1].Author);

        // A third person sees everything.
        Assert.All((await ListMessagesAsync(third, thread.Walk.Id)).Items, m => Assert.False(m.Hidden));

        // A masked message cannot be read, so it cannot be reported.
        await AssertProblemAsync(await ReportContentAsync(thread.Organizer, "Message", thread.Message.Id), HttpStatusCode.NotFound, "conversation.not_found");
        await ReportMessageOkAsync(third, thread.Message.Id);
    }

    [Fact]
    public async Task A_hidden_message_can_be_removed_and_is_masked_for_the_reader()
    {
        var thread = await ThreadWithMessageAsync();
        var (admin, _) = await AdminAsync();
        var third = await DogOwnerAsync("third");
        await RegisterOkAsync(third.Client, thread.Walk.Id, third.Dog.Id);
        var reportId = await ReportMessageOkAsync(third.Client, thread.Message.Id);
        await BlockOkAsync(thread.Organizer, thread.AuthorId);
        Assert.Equal(HttpStatusCode.OK, (await RemoveContentAsync(admin, reportId)).StatusCode);

        // Hidden and removed: still no text and no author, both flags are true.
        var item = Assert.Single((await ListMessagesAsync(thread.Organizer, thread.Walk.Id)).Items);
        Assert.True(item.Hidden);
        Assert.True(item.Removed);
        Assert.Equal("", item.Text);
        Assert.Null(item.Author);
    }

    [Fact]
    public async Task Walks_keep_the_v1_rule_and_only_messages_are_masked()
    {
        var thread = await ThreadWithMessageAsync();
        await BlockOkAsync(thread.Organizer, thread.AuthorId);

        // The walk, its organizer and its participants stay visible to both sides, hidden ones included.
        var walkForOrganizer = await GetWalkAsync(thread.Organizer, thread.Walk.Id);
        var walkForAuthor = await GetWalkAsync(thread.Author, thread.Walk.Id);
        Assert.Equal(thread.OrganizerId, walkForAuthor.Organizer!.Id);
        Assert.Equal(thread.AuthorId, Assert.Single(walkForOrganizer.Participants).Owner.Id);
        Assert.Equal(thread.AuthorId, Assert.Single(walkForAuthor.Participants).Owner.Id);

        // V1 flag: only for the blocker, and one way only.
        Assert.True(walkForOrganizer.HasBlockedParticipant);
        Assert.False(walkForAuthor.HasBlockedParticipant);

        // The discussion stays readable and writable by its members, in both directions.
        Assert.Equal(HttpStatusCode.Created, (await thread.Author.PostAsJsonAsync($"/api/v1/walks/{thread.Walk.Id}/messages", new { text = "Toujours là." }, Ct)).StatusCode);
        Assert.Equal(HttpStatusCode.Created, (await thread.Organizer.PostAsJsonAsync($"/api/v1/walks/{thread.Walk.Id}/messages", new { text = "Moi aussi." }, Ct)).StatusCode);
        Assert.Equal(3, (await ListMessagesAsync(thread.Author, thread.Walk.Id)).Items.Count);

        // The response to one's own message is never masked.
        var posted = await PostMessageAsync(thread.Author, thread.Walk.Id, "Encore.");
        Assert.False(posted.Hidden);
        Assert.Equal("Encore.", posted.Text);
        Assert.NotNull(posted.Author);

        // The V1 registration rule is unchanged: refused as a full walk, nothing about a block.
        var (someone, someoneId, dog) = await DogOwnerAsync("someone");
        var otherWalk = await CreateWalkAsync(thread.Organizer, ("startsAt", Tomorrow.AddDays(1)));
        await BlockOkAsync(thread.Organizer, someoneId);
        await AssertProblemAsync(await RegisterAsync(someone, otherWalk.Id, dog.Id), HttpStatusCode.Conflict, "walk.full");
    }

    [Fact]
    public async Task Unblock_restores_visibility()
    {
        var (owner, ownerId, coOwner, coOwnerId, dog) = await CoupleAsync("victor", "camille");
        var (viewer, _) = await SignedInAsync("viewer", "Viewer");
        var thread = await ThreadWithMessageAsync("Texte à retrouver.");
        await BlockOkAsync(viewer, coOwnerId);
        await BlockOkAsync(viewer, ownerId);
        await BlockOkAsync(thread.Organizer, thread.AuthorId);
        await AssertProblemAsync(await GetUserAsync(viewer, ownerId), HttpStatusCode.NotFound, "user.not_found");
        await AssertProblemAsync(await GetDogResponseAsync(viewer, dog.Id), HttpStatusCode.NotFound, "dog.not_found");
        Assert.True(Assert.Single((await ListMessagesAsync(thread.Organizer, thread.Walk.Id)).Items).Hidden);

        await UnblockAsync(viewer, coOwnerId);
        await UnblockAsync(viewer, ownerId);
        await UnblockAsync(thread.Organizer, thread.AuthorId);

        Assert.Equal(ownerId, (await ReadProfileAsync(await GetUserAsync(viewer, ownerId))).Id);
        Assert.Equal(2, Assert.Single((await ReadProfileAsync(await GetUserAsync(viewer, ownerId))).Dogs).Members.Count);
        Assert.Equal([ownerId, coOwnerId], (await ReadDogAsync(await GetDogResponseAsync(viewer, dog.Id))).Members.Select(m => m.User.Id));
        Assert.Equal(2, Assert.Single((await ReadProfileAsync(await GetUserAsync(owner, coOwnerId))).Dogs).Members.Count);
        var restored = Assert.Single((await ListMessagesAsync(thread.Organizer, thread.Walk.Id)).Items);
        Assert.False(restored.Hidden);
        Assert.Equal("Texte à retrouver.", restored.Text);
        Assert.Equal(thread.AuthorId, restored.Author!.Id);
        await ReportMessageOkAsync(thread.Organizer, thread.Message.Id);
        Assert.Equal(2, (await ReadDogAsync(await GetDogResponseAsync(coOwner, dog.Id))).Members.Count);
    }
}
