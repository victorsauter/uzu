using System.Net;
using System.Net.Http.Json;
using Uzu.Api.Features.Friends;
using Uzu.Api.Features.Users;
using Uzu.Api.Features.Walks;
using Uzu.Api.Tests.Infrastructure;
using Uzu.Api.Tests.Walks;

namespace Uzu.Api.Tests.Friends;

/// <summary>People, friend requests, blocks, suspensions and walks done, for the friend tests (V2 spec §4.6).</summary>
public abstract class FriendTestBase(ApiFixture fixture) : WalkTestBase(fixture)
{
    protected static readonly DateTimeOffset LastWeek = TruncateToSecond(DateTimeOffset.UtcNow.AddDays(-7));

    protected sealed record Person(HttpClient Client, Guid Id, string Name);

    protected async Task<Person> PersonAsync(string name)
    {
        var (client, session) = await SignedInAsync(name.ToLowerInvariant(), name);
        return new Person(client, session.User.Id, name);
    }

    protected static Task<HttpResponseMessage> SendAsync(Person from, Guid toId, string? message = null) =>
        from.Client.PostAsJsonAsync("/api/v1/friend-requests", new { userId = toId, message }, Ct);

    protected static async Task<FriendRequestResultResponse> SendOkAsync(Person from, Person to, string? message = null) =>
        await OkAsync<FriendRequestResultResponse>(await SendAsync(from, to.Id, message));

    protected static Task<HttpResponseMessage> AcceptAsync(Person who, Guid friendshipId) =>
        who.Client.PostAsync($"/api/v1/friend-requests/{friendshipId}/accept", null, Ct);

    protected static Task<HttpResponseMessage> IgnoreAsync(Person who, Guid friendshipId) =>
        who.Client.PostAsync($"/api/v1/friend-requests/{friendshipId}/ignore", null, Ct);

    protected static Task<HttpResponseMessage> CancelAsync(Person who, Guid friendshipId) =>
        who.Client.DeleteAsync($"/api/v1/friend-requests/{friendshipId}", Ct);

    protected static Task<HttpResponseMessage> RemoveAsync(Person who, Guid userId) =>
        who.Client.DeleteAsync($"/api/v1/friends/{userId}", Ct);

    /// <summary><paramref name="a"/> asks, <paramref name="b"/> accepts.</summary>
    protected static async Task<Guid> MakeFriendsAsync(Person a, Person b)
    {
        var sent = await SendOkAsync(a, b);
        Assert.Equal(FriendshipState.RequestSent, sent.State);
        var accepted = await OkAsync<FriendRequestResultResponse>(await AcceptAsync(b, sent.FriendshipId));
        Assert.Equal(new FriendRequestResultResponse(sent.FriendshipId, FriendshipState.Friend), accepted);
        return sent.FriendshipId;
    }

    protected static async Task<FriendRequestPageResponse> RequestsAsync(Person who, FriendRequestDirection direction, string query = "") =>
        await OkAsync<FriendRequestPageResponse>(await who.Client.GetAsync($"/api/v1/me/friend-requests?direction={direction}{query}", Ct));

    protected static async Task<FriendPageResponse> MyFriendsAsync(Person who, string query = "") =>
        await OkAsync<FriendPageResponse>(await who.Client.GetAsync($"/api/v1/me/friends{query}", Ct));

    protected static Task<HttpResponseMessage> UserFriendsAsync(Person viewer, Guid userId, string query = "") =>
        viewer.Client.GetAsync($"/api/v1/users/{userId}/friends{query}", Ct);

    protected static async Task<List<FriendSuggestionResponse>> SuggestionsAsync(Person who, string query = "") =>
        await OkAsync<List<FriendSuggestionResponse>>(await who.Client.GetAsync($"/api/v1/me/friend-suggestions{query}", Ct));

    protected static async Task<PublicUserResponse> ProfileAsync(Person viewer, Guid userId) =>
        await OkAsync<PublicUserResponse>(await viewer.Client.GetAsync($"/api/v1/users/{userId}", Ct));

    protected static async Task BlockAsync(Person who, Guid userId)
    {
        var response = await who.Client.PostAsJsonAsync("/api/v1/blocks", new { userId }, Ct);
        Assert.True(response.StatusCode == HttpStatusCode.OK, await response.Content.ReadAsStringAsync(Ct));
    }

    protected static async Task UnblockAsync(Person who, Guid userId) =>
        Assert.Equal(HttpStatusCode.NoContent, (await who.Client.DeleteAsync($"/api/v1/blocks/{userId}", Ct)).StatusCode);

    protected async Task SuspendAsync(Guid userId, bool suspended = true)
    {
        var (admin, _) = await AdminAsync($"admin-{Guid.NewGuid():N}");
        var action = suspended ? "suspend" : "unsuspend";
        var response = await admin.PostAsync($"/api/v1/admin/users/{userId}/{action}", null, Ct);
        Assert.True(response.StatusCode == HttpStatusCode.OK, await response.Content.ReadAsStringAsync(Ct));
    }

    private readonly Dictionary<Guid, Guid> _dogs = [];

    /// <summary>A walk organised by <paramref name="organizer"/> that each participant's dog joined, moved into the past.</summary>
    protected async Task<Guid> DoneWalkAsync(Person organizer, params Person[] participants)
    {
        var walk = await CreateWalkAsync(organizer.Client, ("maxDogs", 20));
        foreach (var participant in participants)
        {
            if (!_dogs.TryGetValue(participant.Id, out var dogId))
            {
                dogId = (await CreateDogOfSizeAsync(participant.Client, $"Dog of {participant.Name}", "Medium")).Id;
                _dogs[participant.Id] = dogId;
            }

            var registrations = await RegisterOkAsync(participant.Client, walk.Id, dogId);
            Assert.All(registrations, r => Assert.Equal(RegistrationStatus.Accepted, r.Status));
        }

        await MoveWalkStartAsync(walk.Id, LastWeek);
        return walk.Id;
    }

    /// <summary>Pushes of one type, once the queue is drained.</summary>
    protected async Task<List<Uzu.Api.Infrastructure.Push.PushMessage>> PushesOfAsync(string type) =>
        (await SentPushesAsync()).Where(p => p.Data["type"] == type).ToList();

    protected static async Task<T> OkAsync<T>(HttpResponseMessage response)
    {
        var body = await response.Content.ReadAsStringAsync(Ct);
        Assert.True(response.StatusCode == HttpStatusCode.OK, $"Expected OK, got {response.StatusCode}: {body}");
        return (await response.Content.ReadFromJsonAsync<T>(Json, Ct))!;
    }
}
