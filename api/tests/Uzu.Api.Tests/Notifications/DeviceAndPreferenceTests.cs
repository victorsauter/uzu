using System.Net;
using System.Net.Http.Json;
using Uzu.Api.Features.Notifications;
using Uzu.Api.Tests.Infrastructure;
using Microsoft.EntityFrameworkCore;

namespace Uzu.Api.Tests.Notifications;

public sealed class DeviceAndPreferenceTests(ApiFixture fixture) : ApiTestBase(fixture)
{
    private const string Token = "ExponentPushToken[abc123]";

    private static Task<HttpResponseMessage> PutDeviceAsync(HttpClient client, object body) =>
        client.PutAsJsonAsync("/api/v1/me/devices", body, Ct);

    [Fact]
    public async Task Registering_a_device_stores_it()
    {
        var (client, session) = await SignedInAsync();

        var response = await PutDeviceAsync(client, new { expoPushToken = Token, platform = "Ios" });

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var device = (await response.Content.ReadFromJsonAsync<DeviceResponse>(Json, Ct))!;
        Assert.Equal(Token, device.ExpoPushToken);
        Assert.Equal(DevicePlatform.Ios, device.Platform);
        var stored = Assert.Single(await WithDbAsync(db => db.Devices.ToListAsync(Ct)));
        Assert.Equal(session.User.Id, stored.UserId);
        Assert.Equal(Token, stored.ExpoPushToken);
        Assert.Equal(device.UpdatedAt, stored.UpdatedAt);
    }

    [Fact]
    public async Task Registering_the_same_token_again_updates_it()
    {
        var (client, _) = await SignedInAsync();
        await PutDeviceAsync(client, new { expoPushToken = Token, platform = "Ios" });

        var response = await PutDeviceAsync(client, new { expoPushToken = Token, platform = "Android" });

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var stored = Assert.Single(await WithDbAsync(db => db.Devices.ToListAsync(Ct)));
        Assert.Equal(DevicePlatform.Android, stored.Platform);
    }

    [Fact]
    public async Task A_user_may_have_several_devices()
    {
        var (client, _) = await SignedInAsync();

        await RegisterDeviceAsync(client, "phone");
        await RegisterDeviceAsync(client, "tablet", "Android");

        Assert.Equal(2, await WithDbAsync(db => db.Devices.CountAsync(Ct)));
    }

    [Fact]
    public async Task A_token_registered_by_another_user_moves_to_them()
    {
        var (alice, _) = await SignedInAsync("alice", "Alice");
        var (bob, bobSession) = await SignedInAsync("bob", "Bob");
        await PutDeviceAsync(alice, new { expoPushToken = Token, platform = "Ios" });

        await PutDeviceAsync(bob, new { expoPushToken = Token, platform = "Ios" });

        var stored = Assert.Single(await WithDbAsync(db => db.Devices.ToListAsync(Ct)));
        Assert.Equal(bobSession.User.Id, stored.UserId);
    }

    [Fact]
    public async Task Concurrent_registrations_of_a_token_keep_one_device()
    {
        var (alice, _) = await SignedInAsync("alice", "Alice");
        var (bob, _) = await SignedInAsync("bob", "Bob");

        var responses = await Task.WhenAll(Enumerable.Range(0, 10).Select(i =>
            PutDeviceAsync(i % 2 == 0 ? alice : bob, new { expoPushToken = Token, platform = "Android" })));

        Assert.All(responses, r => Assert.Equal(HttpStatusCode.OK, r.StatusCode));
        Assert.Equal(1, await WithDbAsync(db => db.Devices.CountAsync(Ct)));
    }

    [Fact]
    public async Task Deleting_a_device_is_idempotent_and_limited_to_ones_own()
    {
        var (alice, _) = await SignedInAsync("alice", "Alice");
        var (bob, _) = await SignedInAsync("bob", "Bob");
        await PutDeviceAsync(alice, new { expoPushToken = Token, platform = "Ios" });
        var path = $"/api/v1/me/devices/{Uri.EscapeDataString(Token)}";

        Assert.Equal(HttpStatusCode.NoContent, (await bob.DeleteAsync(path, Ct)).StatusCode);
        Assert.Equal(1, await WithDbAsync(db => db.Devices.CountAsync(Ct)));

        Assert.Equal(HttpStatusCode.NoContent, (await alice.DeleteAsync(path, Ct)).StatusCode);
        Assert.Equal(0, await WithDbAsync(db => db.Devices.CountAsync(Ct)));
        Assert.Equal(HttpStatusCode.NoContent, (await alice.DeleteAsync(path, Ct)).StatusCode);
    }

    [Fact]
    public async Task Device_registration_is_validated()
    {
        var (client, _) = await SignedInAsync();

        await AssertValidationProblemAsync(await PutDeviceAsync(client, new { expoPushToken = "", platform = "Ios" }), "expoPushToken");
        await AssertValidationProblemAsync(await PutDeviceAsync(client, new { expoPushToken = new string('x', 256), platform = "Ios" }), "expoPushToken");
        await AssertValidationProblemAsync(await PutDeviceAsync(client, new { expoPushToken = Token, platform = "Windows" }), "platform");
        await AssertValidationProblemAsync(await PutDeviceAsync(client, new { platform = "Ios" }), "expoPushToken");
        Assert.Equal(0, await WithDbAsync(db => db.Devices.CountAsync(Ct)));
    }

    [Theory]
    [InlineData("not-a-token")]
    [InlineData("ExponentPushToken[]")]
    [InlineData("ExponentPushToken[abc")]
    [InlineData("ExponentPushToken[a b]")]
    [InlineData("ExponentPushToken[a]]")]
    [InlineData("SomethingPushToken[abc]")]
    [InlineData("x ExponentPushToken[abc]")]
    public async Task A_value_that_is_not_an_expo_push_token_is_refused(string token)
    {
        var (client, _) = await SignedInAsync();

        await AssertValidationProblemAsync(await PutDeviceAsync(client, new { expoPushToken = token, platform = "Ios" }), "expoPushToken");
        Assert.Equal(0, await WithDbAsync(db => db.Devices.CountAsync(Ct)));
    }

    [Theory]
    [InlineData("ExponentPushToken[xxxxxxxxxxxxxxxxxxxxxx]")]
    [InlineData("ExpoPushToken[AbC-123_xyz]")]
    [InlineData("a1b2c3d4-e5f6-a7b8-c9d0-e1f2a3b4c5d6")]
    public async Task Expo_push_token_formats_are_accepted(string token)
    {
        var (client, _) = await SignedInAsync();

        Assert.Equal(HttpStatusCode.OK, (await PutDeviceAsync(client, new { expoPushToken = token, platform = "Android" })).StatusCode);
    }

    [Fact]
    public async Task Registering_more_than_the_maximum_replaces_the_least_recently_registered_devices()
    {
        var (client, session) = await SignedInAsync();
        var (bob, _) = await SignedInAsync("bob", "Bob");
        var bobToken = await RegisterDeviceAsync(bob, "bob");
        for (var i = 0; i < NotificationEndpoints.MaxDevicesPerUser; i++)
        {
            await RegisterDeviceAsync(client, $"phone-{i}");
        }

        // Registering phone-0 again makes it the most recent: phone-1 is the oldest.
        await RegisterDeviceAsync(client, "phone-0");
        await RegisterDeviceAsync(client, "new-phone");

        var tokens = await WithDbAsync(db => db.Devices.Where(d => d.UserId == session.User.Id).Select(d => d.ExpoPushToken).ToListAsync(Ct));
        Assert.Equal(NotificationEndpoints.MaxDevicesPerUser, tokens.Count);
        Assert.Contains("ExponentPushToken[new-phone]", tokens);
        Assert.Contains("ExponentPushToken[phone-0]", tokens);
        Assert.DoesNotContain("ExponentPushToken[phone-1]", tokens);
        Assert.True(await WithDbAsync(db => db.Devices.AnyAsync(d => d.ExpoPushToken == bobToken, Ct)));
    }

    [Fact]
    public async Task Devices_require_authentication()
    {
        var response = await PutDeviceAsync(CreateClient(), new { expoPushToken = Token, platform = "Ios" });

        await AssertProblemAsync(response, HttpStatusCode.Unauthorized, "auth.unauthenticated");
    }

    [Fact]
    public async Task Preferences_are_all_on_by_default_without_a_row()
    {
        var (client, _) = await SignedInAsync();

        var preferences = await client.GetFromJsonAsync<NotificationPreferencesResponse>("/api/v1/me/notification-preferences", Json, Ct);

        Assert.Equal(new NotificationPreferencesResponse(true, true, true, true, true, true), preferences);
        Assert.Equal(0, await WithDbAsync(db => db.NotificationPreferences.CountAsync(Ct)));
    }

    [Fact]
    public async Task Preferences_are_replaced()
    {
        var (client, _) = await SignedInAsync();
        var (other, _) = await SignedInAsync("bob", "Bob");

        var response = await client.PutAsJsonAsync("/api/v1/me/notification-preferences",
            new { registrations = false, walkChanges = true, messages = false, reminders = true }, Ct);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Equal(new NotificationPreferencesResponse(false, true, false, true, true, true), await response.Content.ReadFromJsonAsync<NotificationPreferencesResponse>(Json, Ct));

        await client.PutAsJsonAsync("/api/v1/me/notification-preferences",
            new { registrations = true, walkChanges = false, messages = false, reminders = false }, Ct);

        Assert.Equal(
            new NotificationPreferencesResponse(true, false, false, false, true, true),
            await client.GetFromJsonAsync<NotificationPreferencesResponse>("/api/v1/me/notification-preferences", Json, Ct));
        Assert.Equal(
            new NotificationPreferencesResponse(true, true, true, true, true, true),
            await other.GetFromJsonAsync<NotificationPreferencesResponse>("/api/v1/me/notification-preferences", Json, Ct));
        Assert.Equal(1, await WithDbAsync(db => db.NotificationPreferences.CountAsync(Ct)));
    }

    [Fact]
    public async Task Preferences_need_all_four_values()
    {
        var (client, _) = await SignedInAsync();

        var response = await client.PutAsJsonAsync("/api/v1/me/notification-preferences", new { registrations = false }, Ct);

        await AssertValidationProblemAsync(response, "walkChanges", "messages", "reminders");
    }

    [Fact]
    public async Task Social_preference_is_on_by_default_and_kept_when_omitted()
    {
        var (client, _) = await SignedInAsync();
        const string Url = "/api/v1/me/notification-preferences";

        var off = await client.PutAsJsonAsync(Url, new { registrations = true, walkChanges = true, messages = true, reminders = true, social = false }, Ct);
        Assert.Equal(new NotificationPreferencesResponse(true, true, true, true, false, true), await off.Content.ReadFromJsonAsync<NotificationPreferencesResponse>(Json, Ct));

        // A client written before the social preference sends the four V1 values: social keeps its value.
        var omitted = await client.PutAsJsonAsync(Url, new { registrations = false, walkChanges = true, messages = true, reminders = true }, Ct);
        Assert.Equal(new NotificationPreferencesResponse(false, true, true, true, false, true), await omitted.Content.ReadFromJsonAsync<NotificationPreferencesResponse>(Json, Ct));
        Assert.Equal(
            new NotificationPreferencesResponse(false, true, true, true, false, true),
            await client.GetFromJsonAsync<NotificationPreferencesResponse>(Url, Json, Ct));

        // Without a row, omitted means on.
        var (other, _) = await SignedInAsync("bob", "Bob");
        var first = await other.PutAsJsonAsync(Url, new { registrations = true, walkChanges = true, messages = false, reminders = true }, Ct);
        Assert.Equal(new NotificationPreferencesResponse(true, true, false, true, true, true), await first.Content.ReadFromJsonAsync<NotificationPreferencesResponse>(Json, Ct));
    }

    [Fact]
    public async Task Care_preference_is_on_by_default_and_kept_when_omitted()
    {
        var (client, _) = await SignedInAsync();
        const string Url = "/api/v1/me/notification-preferences";

        var off = await client.PutAsJsonAsync(Url, new { registrations = true, walkChanges = true, messages = true, reminders = true, care = false }, Ct);
        Assert.Equal(new NotificationPreferencesResponse(true, true, true, true, true, false), await off.Content.ReadFromJsonAsync<NotificationPreferencesResponse>(Json, Ct));

        // Omitted, care keeps its value; social likewise.
        var omitted = await client.PutAsJsonAsync(Url, new { registrations = true, walkChanges = true, messages = true, reminders = true, social = false }, Ct);
        Assert.Equal(new NotificationPreferencesResponse(true, true, true, true, false, false), await omitted.Content.ReadFromJsonAsync<NotificationPreferencesResponse>(Json, Ct));
    }
}
