using System.Net;
using System.Net.Http.Json;
using Uzu.Api.Features.Users;
using Uzu.Api.Tests.Infrastructure;
using Microsoft.EntityFrameworkCore;

namespace Uzu.Api.Tests.Users;

/// <summary>V2 spec §4.5, question 16: « Actif récemment », coarse, optional, written at most once a day.</summary>
public sealed class LastActiveTests(ApiFixture fixture) : ApiTestBase(fixture)
{
    private static DateOnly Today => UserActivity.Today(TimeProvider.System);

    private Task<DateOnly?> LastActiveOnAsync(Guid userId) =>
        WithDbAsync(db => db.Users.Where(u => u.Id == userId).Select(u => u.LastActiveOn).SingleAsync(Ct));

    private async Task SetLastActiveOnAsync(Guid userId, DateOnly? day)
    {
        await WithDbAsync(db => db.Users.Where(u => u.Id == userId).ExecuteUpdateAsync(s => s.SetProperty(u => u.LastActiveOn, day), Ct));
        await ForgetAccountsAsync();
    }

    /// <summary>PostgreSQL's row version: it changes whenever the row is written.</summary>
    private Task<string> RowVersionAsync(Guid userId) =>
        WithDbAsync(db => db.Database.SqlQuery<string>($"SELECT xmin::text AS \"Value\" FROM users WHERE id = {userId}").SingleAsync(Ct));

    private static async Task<bool> ActiveRecentlyAsync(HttpClient viewer, Guid userId) =>
        (await viewer.GetFromJsonAsync<PublicUserResponse>($"/api/v1/users/{userId}", Json, Ct))!.ActiveRecently;

    [Fact]
    public async Task Active_recently_is_coarse_and_optional()
    {
        var (owner, ownerSession) = await SignedInAsync("owner", "Owner");
        var ownerId = ownerSession.User.Id;
        var (viewer, _) = await SignedInAsync("viewer", "Viewer");
        Assert.True((await owner.GetFromJsonAsync<MeResponse>("/api/v1/me", Json, Ct))!.ShowLastActive);

        Assert.True(await ActiveRecentlyAsync(viewer, ownerId));

        // Within 7 days, boundaries included; never active is not active.
        await SetLastActiveOnAsync(ownerId, Today.AddDays(-7));
        Assert.True(await ActiveRecentlyAsync(viewer, ownerId));
        await SetLastActiveOnAsync(ownerId, Today.AddDays(-8));
        Assert.False(await ActiveRecentlyAsync(viewer, ownerId));
        await SetLastActiveOnAsync(ownerId, null);
        Assert.False(await ActiveRecentlyAsync(viewer, ownerId));

        // The date itself is never exposed, to others or to the person.
        var profile = await ReadJsonAsync(await viewer.GetAsync($"/api/v1/users/{ownerId}", Ct));
        var me = await ReadJsonAsync(await owner.GetAsync("/api/v1/me", Ct));
        foreach (var body in new[] { profile, me })
        {
            Assert.DoesNotContain("lastActiveOn", body.GetRawText(), StringComparison.OrdinalIgnoreCase);
        }

        Assert.False(profile.TryGetProperty("showLastActive", out _));

        // Hidden on request, whatever the activity; shown again on request.
        var hide = await owner.PatchAsJsonAsync("/api/v1/me", new { showLastActive = false }, Ct);
        Assert.False((await hide.Content.ReadFromJsonAsync<MeResponse>(Json, Ct))!.ShowLastActive);
        Assert.Equal(Today, await LastActiveOnAsync(ownerId));
        Assert.False(await ActiveRecentlyAsync(viewer, ownerId));
        Assert.False(await ActiveRecentlyAsync(owner, ownerId));

        // Omitted: unchanged.
        await owner.PatchAsJsonAsync("/api/v1/me", new { bio = "Hi" }, Ct);
        Assert.False((await owner.GetFromJsonAsync<MeResponse>("/api/v1/me", Json, Ct))!.ShowLastActive);

        await owner.PatchAsJsonAsync("/api/v1/me", new { showLastActive = true }, Ct);
        Assert.True(await ActiveRecentlyAsync(viewer, ownerId));
    }

    [Fact]
    public async Task Last_active_written_once_a_day()
    {
        var session = await SignInDevAsync();
        var userId = session.User.Id;
        var client = CreateClient(session.AccessToken);

        // Signing in is anonymous: nothing written yet.
        Assert.Null(await LastActiveOnAsync(userId));

        Assert.Equal(HttpStatusCode.OK, (await client.GetAsync("/api/v1/me", Ct)).StatusCode);
        Assert.Equal(Today, await LastActiveOnAsync(userId));

        // Later requests of the same day do not write the row again.
        var version = await RowVersionAsync(userId);
        Assert.Equal(HttpStatusCode.OK, (await client.GetAsync("/api/v1/me", Ct)).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await client.GetAsync($"/api/v1/users/{userId}", Ct)).StatusCode);
        Assert.Equal(version, await RowVersionAsync(userId));

        // The first request of a new day does.
        await SetLastActiveOnAsync(userId, Today.AddDays(-1));
        Assert.Equal(HttpStatusCode.OK, (await client.GetAsync("/api/v1/me", Ct)).StatusCode);
        Assert.Equal(Today, await LastActiveOnAsync(userId));

        // An unauthenticated request writes nothing.
        await SetLastActiveOnAsync(userId, null);
        Assert.Equal(HttpStatusCode.Unauthorized, (await CreateClient().GetAsync("/api/v1/me", Ct)).StatusCode);
        Assert.Null(await LastActiveOnAsync(userId));
    }
}
