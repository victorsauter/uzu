using System.Net;
using System.Net.Http.Json;
using Uzu.Api.Features.Conversations;
using Uzu.Api.Features.Messages;
using Uzu.Api.Features.Walks;
using Uzu.Api.Tests.Care;
using Uzu.Api.Tests.Infrastructure;

namespace Uzu.Api.Tests.Conversations;

/// <summary>People, walks, friends and care requests for the conversation tests (V2 spec §4.13).</summary>
public abstract class ConversationTestBase(ApiFixture fixture) : CareTestBase(fixture)
{
    protected static Task<HttpResponseMessage> StartDirectAsync(Person from, Guid toId, string text = "Salut !") =>
        from.Client.PostAsJsonAsync("/api/v1/conversations/direct", new { userId = toId, text }, Ct);

    protected static async Task<ConversationResponse> StartDirectOkAsync(Person from, Person to, string text = "Salut !")
    {
        var response = await StartDirectAsync(from, to.Id, text);
        Assert.True(response.StatusCode == HttpStatusCode.Created, await response.Content.ReadAsStringAsync(Ct));
        return (await response.Content.ReadFromJsonAsync<ConversationResponse>(Json, Ct))!;
    }

    protected static async Task<ConversationPageResponse> InboxAsync(Person who, string query = "") =>
        await OkAsync<ConversationPageResponse>(await who.Client.GetAsync($"/api/v1/me/conversations{query}", Ct));

    protected static async Task<UnreadCountResponse> UnreadAsync(Person who) =>
        await OkAsync<UnreadCountResponse>(await who.Client.GetAsync("/api/v1/me/conversations/unread-count", Ct));

    protected static Task<HttpResponseMessage> GetConversationAsync(Person who, Guid id) =>
        who.Client.GetAsync($"/api/v1/conversations/{id}", Ct);

    protected static async Task<ConversationResponse> GetConversationOkAsync(Person who, Guid id) =>
        await OkAsync<ConversationResponse>(await GetConversationAsync(who, id));

    protected static Task<HttpResponseMessage> MessagesAsync(Person who, Guid id, string query = "") =>
        who.Client.GetAsync($"/api/v1/conversations/{id}/messages{query}", Ct);

    protected static async Task<MessagePageResponse> MessagesOkAsync(Person who, Guid id, string query = "") =>
        await OkAsync<MessagePageResponse>(await MessagesAsync(who, id, query));

    protected static Task<HttpResponseMessage> PostAsync(Person who, Guid id, string? text) =>
        who.Client.PostAsJsonAsync($"/api/v1/conversations/{id}/messages", new { text }, Ct);

    protected static async Task<MessageResponse> PostOkAsync(Person who, Guid id, string text)
    {
        var response = await PostAsync(who, id, text);
        Assert.True(response.StatusCode == HttpStatusCode.Created, await response.Content.ReadAsStringAsync(Ct));
        return (await response.Content.ReadFromJsonAsync<MessageResponse>(Json, Ct))!;
    }

    protected static Task<HttpResponseMessage> MarkReadAsync(Person who, Guid id) =>
        who.Client.PostAsync($"/api/v1/conversations/{id}/read", null, Ct);

    protected static async Task<MessageResponse> PostWalkMessageOkAsync(Person who, Guid walkId, string text)
    {
        var response = await who.Client.PostAsJsonAsync($"/api/v1/walks/{walkId}/messages", new { text }, Ct);
        Assert.True(response.StatusCode == HttpStatusCode.Created, await response.Content.ReadAsStringAsync(Ct));
        return (await response.Content.ReadFromJsonAsync<MessageResponse>(Json, Ct))!;
    }

    private readonly Dictionary<Guid, Guid> _walkDogs = [];

    /// <summary>An upcoming walk of <paramref name="organizer"/> that each participant's dog joined (accepted).</summary>
    protected async Task<Guid> UpcomingWalkAsync(Person organizer, params Person[] participants)
    {
        var walk = await CreateWalkAsync(organizer.Client, ("maxDogs", 20));
        foreach (var participant in participants)
        {
            if (!_walkDogs.TryGetValue(participant.Id, out var dogId))
            {
                dogId = (await CreateDogOfSizeAsync(participant.Client, $"Walker of {participant.Name}", "Medium")).Id;
                _walkDogs[participant.Id] = dogId;
            }

            var registrations = await RegisterOkAsync(participant.Client, walk.Id, dogId);
            Assert.All(registrations, r => Assert.Equal(RegistrationStatus.Accepted, r.Status));
        }

        return walk.Id;
    }

    /// <summary>The ids of an inbox page, in order.</summary>
    protected static List<Guid> Ids(ConversationPageResponse page) => page.Items.Select(i => i.Id).ToList();
}
