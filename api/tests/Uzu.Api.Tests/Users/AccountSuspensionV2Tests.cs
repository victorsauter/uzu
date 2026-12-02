using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Uzu.Api.Features.Care;
using Uzu.Api.Features.Conversations;
using Uzu.Api.Features.Dogs;
using Uzu.Api.Features.Friends;
using Uzu.Api.Features.Users;
using Uzu.Api.Tests.DemoData;
using Uzu.Api.Tests.Infrastructure;
using Microsoft.EntityFrameworkCore;

namespace Uzu.Api.Tests.Users;

/// <summary>
/// The table of V2 spec §4.16 for a suspension, row by row, on the demo set: what stays untouched in the database, what other
/// people no longer see (profile data, friends, souvenirs, paws, comments, reviews, map, requests), what the suspension cancels, and that
/// lifting it brings back what was only hidden.
/// </summary>
public sealed class AccountSuspensionV2Tests(ApiFixture fixture) : DemoDataTestBase(fixture)
{
    private Task<Guid> IdOfAsync(string key) =>
        WithDbAsync(db => db.Users.Where(u => u.ProviderSubject == "demo-" + key).Select(u => u.Id).SingleAsync(Ct));

    private async Task<HttpClient> AdminClientAsync() => (await AdminAsync("admin")).Client;

    private async Task SuspendAsync(string key)
    {
        var id = await IdOfAsync(key);
        Assert.Equal(HttpStatusCode.OK, (await (await AdminClientAsync()).PostAsync($"/api/v1/admin/users/{id}/suspend", null, Ct)).StatusCode);
    }

    private async Task UnsuspendAsync(string key)
    {
        var id = await IdOfAsync(key);
        Assert.Equal(HttpStatusCode.OK, (await (await AdminClientAsync()).PostAsync($"/api/v1/admin/users/{id}/unsuspend", null, Ct)).StatusCode);
    }

    private static async Task<JsonElement> GetAsync(HttpClient client, string url) => await client.GetFromJsonAsync<JsonElement>(url, Json, Ct);

    private bool Exists(string fileName) => File.Exists(Path.Combine(Factory.PhotoPath, fileName));

    /// <summary>What a reader of the app sees about one person and their contents.</summary>
    private sealed record Seen(bool OnMap, bool ShowsCarerProfile, int FriendCount, int WelcomePaws, int WelcomeComments, bool SouvenirReadable, bool InUserList, bool InGallery, bool InFeed, bool InPaws);

    private async Task<Seen> SeenByAsync(HttpClient reader, Guid camilleId, Guid julieId, Guid welcomeSouvenirId, Guid camilleSouvenirId)
    {
        var places = await GetAsync(reader, "/api/v1/places?radiusKm=30&limit=200");
        var profile = await GetAsync(reader, $"/api/v1/users/{camilleId}");
        var julie = await GetAsync(reader, $"/api/v1/users/{julieId}");
        var welcome = await GetAsync(reader, $"/api/v1/souvenirs/{welcomeSouvenirId}");
        var paws = await GetAsync(reader, $"/api/v1/souvenirs/{welcomeSouvenirId}/paws");
        var own = await reader.GetAsync($"/api/v1/souvenirs/{camilleSouvenirId}", Ct);
        var list = await reader.GetAsync($"/api/v1/users/{camilleId}/souvenirs", Ct);
        var gallery = await reader.GetAsync($"/api/v1/users/{camilleId}/photos", Ct);
        var feed = await GetAsync(reader, "/api/v1/feed?limit=50");
        return new Seen(
            places.EnumerateArray().Any(p => p.GetProperty("userId").ValueKind == JsonValueKind.String && p.GetProperty("userId").GetGuid() == camilleId),
            profile.GetProperty("carerProfile").ValueKind == JsonValueKind.Object,
            julie.GetProperty("friendCount").GetInt32(),
            welcome.GetProperty("pawCount").GetInt32(),
            welcome.GetProperty("commentCount").GetInt32(),
            own.StatusCode == HttpStatusCode.OK,
            list.StatusCode == HttpStatusCode.OK && (await ReadJsonAsync(list)).GetProperty("items").EnumerateArray().Any(),
            gallery.StatusCode == HttpStatusCode.OK && (await ReadJsonAsync(gallery)).GetProperty("items").EnumerateArray().Any(),
            feed.GetProperty("items").EnumerateArray().Any(i => i.GetProperty("kind").GetString() == "Souvenir" && i.GetProperty("souvenir").GetProperty("id").GetGuid() == camilleSouvenirId),
            paws.EnumerateArray().Any(u => u.GetProperty("id").GetGuid() == camilleId));
    }

    [Fact]
    public async Task Suspension_keeps_what_the_table_says_and_hides_the_rest_until_it_is_lifted()
    {
        await GenerateAsync();
        var camilleId = await IdOfAsync("camille-aubry");
        var julieId = await IdOfAsync("julie-bernard");
        var (welcomeId, camilleSouvenirId) = await WithDbAsync(async db => (
            await db.Souvenirs.Where(s => s.Author.ProviderSubject == "demo-julie-bernard" && s.WalkId != null).Select(s => s.Id).SingleAsync(Ct),
            await db.Souvenirs.Where(s => s.AuthorId == camilleId).Select(s => s.Id).SingleAsync(Ct)));

        // Camille is signed in before the suspension, with a device, preferences and a photo draft.
        var camille = await SignInAsDemoAsync("demo-camille-aubry");
        await RegisterDeviceAsync(camille, "camille");
        Assert.Equal(HttpStatusCode.OK, (await camille.PutAsJsonAsync(
            "/api/v1/me/notification-preferences",
            new { registrations = true, walkChanges = true, messages = true, reminders = true, care = false, social = false }, Ct)).StatusCode);
        await Photos.PhotoDraftTests.UploadDraftAsync(camille);
        var marie = await SignInAsDemoAsync("demo-marie-schmitt");
        var newcomer = (await SignedInAsync("newcomer", "Nouveau")).Client;
        var directId = await WithDbAsync(db => db.Conversations.Where(c => c.Kind == ConversationKind.Direct && c.Members.Any(m => m.UserId == camilleId) && c.Members.Any(m => m.UserId == julieId)).Select(c => c.Id).SingleAsync(Ct));
        var julie = await SignInAsDemoAsync("demo-julie-bernard");

        var before = await SeenByAsync(marie, camilleId, julieId, welcomeId, camilleSouvenirId);
        var beforeNewcomer = await SeenByAsync(newcomer, camilleId, julieId, welcomeId, camilleSouvenirId);
        Assert.True(before.OnMap && before.ShowsCarerProfile && before.SouvenirReadable && before.InUserList && before.InGallery && before.InPaws);
        Assert.True(beforeNewcomer.OnMap && beforeNewcomer.ShowsCarerProfile);
        var rows = await RowsOfAsync(camilleId);

        await SuspendAsync("camille-aubry");

        // Kept untouched: everything but her devices, and what the suspension cancels (below).
        Assert.Equal(rows with { Devices = 0, PendingApplications = 0, ScheduledCares = 0 }, await RowsOfAsync(camilleId));
        Assert.Equal(1, rows.Devices);
        Assert.Equal(1, await WithDbAsync(db => db.NotificationPreferences.CountAsync(p => p.UserId == camilleId && !p.Care && !p.Social, Ct)));
        Assert.Equal(1, await WithDbAsync(db => db.Photos.CountAsync(p => p.UploaderId == camilleId && p.SouvenirId == null && p.OrganizationId == null, Ct)));
        var user = await WithDbAsync(db => db.Users.AsNoTracking().SingleAsync(u => u.Id == camilleId, Ct));
        Assert.Equal(UserStatus.Suspended, user.Status);
        Assert.NotNull(user.HomeArea);
        Assert.NotEmpty(user.InterestTags);
        Assert.NotNull(user.CoverPhotoFileName);
        Assert.True(Exists(user.CoverPhotoFileName));
        Assert.All(await WithDbAsync(db => db.Photos.Where(p => p.Souvenir!.AuthorId == camilleId).ToListAsync(Ct)), p => Assert.True(Exists(p.FileName) && Exists(p.ThumbnailFileName)));

        // The public profile stays visible as in V1 (cover and area included), without the carer profile; she leaves the map.
        var profile = await GetAsync(marie, $"/api/v1/users/{camilleId}");
        Assert.Equal(user.HomeAreaLabel, profile.GetProperty("homeAreaLabel").GetString());
        Assert.NotNull(profile.GetProperty("coverUrl").GetString());

        // Everyone else no longer sees her: friends and their count, souvenirs (404, lists, galleries, feed), paws, comments.
        var after = await SeenByAsync(marie, camilleId, julieId, welcomeId, camilleSouvenirId);
        Assert.Equal(
            new Seen(false, false, before.FriendCount - 1, before.WelcomePaws - 1, before.WelcomeComments - 1, false, false, false, false, false), after);
        Assert.False((await SeenByAsync(newcomer, camilleId, julieId, welcomeId, camilleSouvenirId)).OnMap);
        Assert.DoesNotContain(
            (await GetAsync(julie, "/api/v1/me/friends?limit=50")).GetProperty("items").EnumerateArray(),
            f => f.GetProperty("user").GetProperty("id").GetGuid() == camilleId);
        Assert.DoesNotContain(
            (await GetAsync(marie, "/api/v1/me/friend-suggestions?limit=50")).EnumerateArray(),
            s => s.GetProperty("user").GetProperty("id").GetGuid() == camilleId);

        // Her requests and conversations stay, but she can no longer write; what she wrote stays displayed.
        var messageUrl = $"/api/v1/conversations/{directId}/messages";
        await AssertProblemAsync(await camille.PostAsJsonAsync(messageUrl, new { text = "Coucou" }, Ct), HttpStatusCode.Forbidden, "account.suspended");
        Assert.Equal(HttpStatusCode.OK, (await camille.GetAsync(messageUrl, Ct)).StatusCode);
        var thread = await GetAsync(julie, messageUrl);
        Assert.Contains(thread.GetProperty("items").EnumerateArray(), m => m.GetProperty("author").ValueKind == JsonValueKind.Object && m.GetProperty("author").GetProperty("id").GetGuid() == camilleId);

        // Lifting it brings back what was only hidden; what it cancelled stays cancelled.
        await UnsuspendAsync("camille-aubry");
        var restored = await SeenByAsync(marie, camilleId, julieId, welcomeId, camilleSouvenirId);
        Assert.Equal(before, restored);
        Assert.True((await SeenByAsync(newcomer, camilleId, julieId, welcomeId, camilleSouvenirId)).OnMap);
        Assert.Equal(0, await WithDbAsync(db => db.CareApplications.CountAsync(a => a.CarerId == camilleId && a.Status == CareApplicationStatus.Pending, Ct)));
        Assert.Equal(0, await WithDbAsync(db => db.Cares.CountAsync(c => c.CarerId == camilleId && c.Status == CareStatus.Scheduled, Ct)));
    }

    /// <summary>What belongs to one person in the database, as counts: it must not change by a suspension (except what the table cancels).</summary>
    private sealed record Rows(
        int Friendships, int Souvenirs, int Paws, int Comments, int DogLinks, int Tags, int CarerProfiles, int Memberships, int Messages,
        int Applications, int Cares, int Reviews, int Reports, int Devices, int PendingApplications, int ScheduledCares);

    private Task<Rows> RowsOfAsync(Guid userId) => WithDbAsync(async db => new Rows(
        await db.Friendships.CountAsync(f => f.RequesterId == userId || f.AddresseeId == userId, Ct),
        await db.Souvenirs.CountAsync(s => s.AuthorId == userId, Ct),
        await db.SouvenirReactions.CountAsync(r => r.UserId == userId, Ct),
        await db.Comments.CountAsync(c => c.AuthorId == userId, Ct),
        await db.DogMembers.CountAsync(m => m.UserId == userId, Ct),
        await db.SouvenirDogs.CountAsync(d => d.TaggedById == userId, Ct),
        await db.CarerProfiles.CountAsync(p => p.UserId == userId, Ct),
        await db.ConversationMembers.CountAsync(m => m.UserId == userId, Ct),
        await db.Messages.CountAsync(m => m.AuthorId == userId, Ct),
        await db.CareApplications.CountAsync(a => a.CarerId == userId, Ct),
        await db.Cares.CountAsync(c => c.CarerId == userId, Ct),
        await db.CareReviews.CountAsync(r => r.AuthorId == userId || r.SubjectUserId == userId, Ct),
        await db.Reports.CountAsync(r => r.ReporterId == userId || r.TargetUserId == userId, Ct),
        await db.Devices.CountAsync(d => d.UserId == userId, Ct),
        await db.CareApplications.CountAsync(a => a.CarerId == userId && a.Status == CareApplicationStatus.Pending, Ct),
        await db.Cares.CountAsync(c => c.CarerId == userId && c.Status == CareStatus.Scheduled && c.StartsAt > DateTimeOffset.UtcNow, Ct)));

    [Fact]
    public async Task A_suspended_carer_withdraws_her_pending_applications_and_cancels_her_upcoming_cares()
    {
        await GenerateAsync();
        var camilleId = await IdOfAsync("camille-aubry");
        var marieId = await IdOfAsync("marie-schmitt");
        var rows = await RowsOfAsync(camilleId);
        Assert.Equal((1, 1), (rows.PendingApplications, rows.ScheduledCares));
        var request = await WithDbAsync(db => db.CareRequests.SingleAsync(r => r.CreatedById == marieId && r.Status == CareRequestStatus.Confirmed, Ct));
        await RegisterDeviceAsync(await SignInAsDemoAsync("demo-marie-schmitt"), "marie");
        await WaitForNotificationsAsync();
        var pushesBefore = Pushes.Count;

        await SuspendAsync("camille-aubry");
        await WaitForNotificationsAsync();

        await WithDbAsync(async db =>
        {
            // The pending application is withdrawn, the accepted one stays; the care she was to give is cancelled and keeps her as carer.
            Assert.Equal(CareApplicationStatus.Withdrawn, (await db.CareApplications.SingleAsync(a => a.CarerId == camilleId && a.CareRequest.Note.StartsWith("Je travaille"), Ct)).Status);
            Assert.Equal(CareApplicationStatus.Accepted, (await db.CareApplications.SingleAsync(a => a.CarerId == camilleId && a.CareRequestId == request.Id, Ct)).Status);
            var care = await db.Cares.SingleAsync(c => c.CareRequestId == request.Id, Ct);
            Assert.Equal((CareStatus.Cancelled, camilleId), (care.Status, care.CarerId));
        });

        // The owner is told (a withdrawal is silent).
        var pushes = Pushes.Skip(pushesBefore).Where(p => p.UserId == marieId).ToList();
        Assert.Contains(pushes, p => p.Data["type"] == "care_cancelled");
        Assert.DoesNotContain(pushes, p => p.Data["type"] == "care_declined");
    }

    [Fact]
    public async Task A_suspended_creator_cancels_her_requests_and_leaves_the_map_but_keeps_her_dogs()
    {
        await GenerateAsync();
        var julieId = await IdOfAsync("julie-bernard");
        var marieId = await IdOfAsync("marie-schmitt");
        var openRequest = await WithDbAsync(db => db.CareRequests.SingleAsync(r => r.CreatedById == julieId && r.Status == CareRequestStatus.Open, Ct));
        var confirmed = await WithDbAsync(db => db.CareRequests.SingleAsync(r => r.CreatedById == marieId && r.Status == CareRequestStatus.Confirmed, Ct));
        var newcomer = (await SignedInAsync("newcomer", "Nouveau")).Client;
        Assert.Contains((await GetAsync(newcomer, "/api/v1/places?radiusKm=30&limit=200")).EnumerateArray(),
            p => p.GetProperty("careRequestId").ValueKind == JsonValueKind.String && p.GetProperty("careRequestId").GetGuid() == openRequest.Id);

        await SuspendAsync("julie-bernard");
        await SuspendAsync("marie-schmitt");

        await WithDbAsync(async db =>
        {
            // Open and confirmed requests are cancelled with their pending applications (declined) and their upcoming cares; kept with their creator.
            var julies = await db.CareRequests.SingleAsync(r => r.Id == openRequest.Id, Ct);
            Assert.Equal((CareRequestStatus.Cancelled, julieId), (julies.Status, julies.CreatedById));
            Assert.All(await db.CareApplications.Where(a => a.CareRequestId == openRequest.Id && a.Status != CareApplicationStatus.Withdrawn).ToListAsync(Ct), a => Assert.Equal(CareApplicationStatus.Declined, a.Status));
            var maries = await db.CareRequests.SingleAsync(r => r.Id == confirmed.Id, Ct);
            Assert.Equal((CareRequestStatus.Cancelled, marieId), (maries.Status, maries.CreatedById));
            Assert.All(await db.Cares.Where(c => c.CareRequestId == confirmed.Id).ToListAsync(Ct), c => Assert.Equal(CareStatus.Cancelled, c.Status));

            // Dog links are kept, the primary role included: nothing is handed over.
            Assert.True(await db.DogMembers.AnyAsync(m => m.UserId == marieId && m.IsPrimary, Ct));
            Assert.Equal(2, await db.DogMembers.CountAsync(m => m.UserId == marieId && m.Role == DogMemberRole.Owner, Ct));
        });
        Assert.DoesNotContain((await GetAsync(newcomer, "/api/v1/places?radiusKm=30&limit=200")).EnumerateArray(),
            p => p.GetProperty("careRequestId").ValueKind == JsonValueKind.String && p.GetProperty("careRequestId").GetGuid() == openRequest.Id);
    }

    [Fact]
    public async Task The_reviews_a_suspended_person_wrote_are_hidden_and_those_about_her_stay()
    {
        await GenerateAsync();
        var leonieId = await IdOfAsync("leonie-muller");
        var melanieId = await IdOfAsync("melanie-roth");
        var reader = await SignInAsDemoAsync("demo-pierre-obrecht");
        Assert.Equal(1, (await GetAsync(reader, $"/api/v1/users/{melanieId}/reviews")).GetProperty("items").GetArrayLength());
        Assert.Equal(1, (await GetAsync(reader, $"/api/v1/users/{leonieId}/reviews")).GetProperty("items").GetArrayLength());
        Assert.Equal(1, (await GetAsync(reader, $"/api/v1/users/{melanieId}")).GetProperty("reviews").GetProperty("count").GetInt32());

        await SuspendAsync("leonie-muller");

        Assert.Equal(0, (await GetAsync(reader, $"/api/v1/users/{melanieId}/reviews")).GetProperty("items").GetArrayLength());
        Assert.Equal(0, (await GetAsync(reader, $"/api/v1/users/{melanieId}")).GetProperty("reviews").GetProperty("count").GetInt32());
        Assert.Equal(1, (await GetAsync(reader, $"/api/v1/users/{leonieId}/reviews")).GetProperty("items").GetArrayLength());
        Assert.Equal(2, await WithDbAsync(db => db.CareReviews.CountAsync(r => r.AuthorId == leonieId || r.SubjectUserId == leonieId, Ct)));

        await UnsuspendAsync("leonie-muller");
        Assert.Equal(1, (await GetAsync(reader, $"/api/v1/users/{melanieId}/reviews")).GetProperty("items").GetArrayLength());
    }

    [Fact]
    public async Task Friend_requests_of_a_suspended_account_are_kept_and_the_suspended_friends_leave_every_list()
    {
        await GenerateAsync();
        var marieId = await IdOfAsync("marie-schmitt");
        var thomasId = await IdOfAsync("thomas-haas");
        var marie = await SignInAsDemoAsync("demo-marie-schmitt");
        var requests = await WithDbAsync(db => db.Friendships.CountAsync(f => f.Status == FriendshipStatus.Pending && (f.RequesterId == marieId || f.AddresseeId == marieId), Ct));
        Assert.True(requests >= 5);
        var friendsBefore = (await GetAsync(marie, "/api/v1/me/friends?limit=50")).GetProperty("items").GetArrayLength();

        await SuspendAsync("thomas-haas");
        await SuspendAsync("kevin-ritter");

        // The requests are kept (nothing is notified: no device is kept either), the friend of Marie who is suspended leaves her list.
        Assert.Equal(requests, await WithDbAsync(db => db.Friendships.CountAsync(f => f.Status == FriendshipStatus.Pending && (f.RequesterId == marieId || f.AddresseeId == marieId), Ct)));
        Assert.Equal(friendsBefore - 1, (await GetAsync(marie, "/api/v1/me/friends?limit=50")).GetProperty("items").GetArrayLength());
        Assert.Equal(1, await WithDbAsync(db => db.Friendships.CountAsync(f => f.PairKey == Friendship.PairKeyOf(marieId, thomasId) && f.Status == FriendshipStatus.Accepted, Ct)));
        Assert.Equal(0, await WithDbAsync(db => db.Devices.CountAsync(d => d.UserId == thomasId, Ct)));
    }
}
