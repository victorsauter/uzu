using System.Net.Http.Json;
using Uzu.Api.Features.Notifications;
using Uzu.Api.Tests.Infrastructure;

namespace Uzu.Api.Tests.Friends;

/// <summary>V2 spec §4.15: <c>friend_request</c> and <c>friend_accepted</c>, governed by the <c>social</c> preference.</summary>
public sealed class FriendNotificationTests(ApiFixture fixture) : FriendTestBase(fixture)
{
    [Fact]
    public async Task Types_and_preference()
    {
        var alice = await PersonAsync("Alice");
        var bob = await PersonAsync("Bob");
        var carol = await PersonAsync("Carol");
        var blocker = await PersonAsync("Blocker");
        foreach (var person in new[] { alice, bob, carol, blocker })
        {
            await RegisterDeviceAsync(person.Client, person.Name);
        }

        // friend_request to the addressee, with the link to « Mes amis ».
        var toBob = await SendOkAsync(alice, bob, "Hello");
        var request = Assert.Single(await PushesOfAsync("friend_request"));
        Assert.Equal(
            (bob.Id, "Nouvelle demande d'ami", "Alice veut devenir ton ami.", "uzu://friends", alice.Id.ToString()),
            (request.UserId, request.Title, request.Body, request.Data["url"], request.Data["userId"]));

        // friend_accepted to the sender, with the link to the profile of who accepted.
        await AcceptAsync(bob, toBob.FriendshipId);
        var accepted = Assert.Single(await PushesOfAsync("friend_accepted"));
        Assert.Equal(
            (alice.Id, "Demande acceptée", "Bob et toi êtes amis.", $"uzu://users/{bob.Id}"),
            (accepted.UserId, accepted.Title, accepted.Body, accepted.Data["url"]));

        // Never for a request created ignored.
        await BlockAsync(blocker, alice.Id);
        await SendOkAsync(alice, blocker);
        Assert.DoesNotContain(await SentPushesAsync(), p => p.UserId == blocker.Id);

        // Nothing when the recipient turned the social preference off.
        await SetSocialAsync(carol, false);
        var toCarol = await SendOkAsync(alice, carol);
        await SetSocialAsync(alice, false);
        Assert.Equal(System.Net.HttpStatusCode.OK, (await AcceptAsync(carol, toCarol.FriendshipId)).StatusCode);
        var dave = await PersonAsync("Dave");
        await SendOkAsync(dave, alice);
        Assert.Single(await PushesOfAsync("friend_request"));
        Assert.Single(await PushesOfAsync("friend_accepted"));

        // Back on: notified again.
        await SetSocialAsync(alice, true);
        await SendOkAsync(await PersonAsync("Eve"), alice);
        var requests = await PushesOfAsync("friend_request");
        Assert.Equal(2, requests.Count);
        Assert.Equal(alice.Id, requests[^1].UserId);
    }

    private static async Task SetSocialAsync(Person who, bool social)
    {
        var response = await who.Client.PutAsJsonAsync(
            "/api/v1/me/notification-preferences",
            new { registrations = true, walkChanges = true, messages = true, reminders = true, social },
            Ct);
        var preferences = (await response.Content.ReadFromJsonAsync<NotificationPreferencesResponse>(Json, Ct))!;
        Assert.Equal(social, preferences.Social);
        Assert.Equal(social, (await who.Client.GetFromJsonAsync<NotificationPreferencesResponse>("/api/v1/me/notification-preferences", Json, Ct))!.Social);
    }
}
