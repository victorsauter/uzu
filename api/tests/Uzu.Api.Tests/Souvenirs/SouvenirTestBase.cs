using System.Net;
using System.Net.Http.Json;
using System.Text.Json.Nodes;
using Uzu.Api.Features.Admin;
using Uzu.Api.Features.Dogs;
using Uzu.Api.Features.Photos;
using Uzu.Api.Features.Souvenirs;
using Uzu.Api.Tests.Friends;
using Uzu.Api.Tests.Infrastructure;
using Uzu.Api.Tests.Photos;

namespace Uzu.Api.Tests.Souvenirs;

/// <summary>People, drafts, souvenirs, galleries and reports, for the souvenir tests (V2 spec §4.1, §4.7).</summary>
public abstract class SouvenirTestBase(ApiFixture fixture) : FriendTestBase(fixture)
{
    protected const string Facts = "Ce souvenir est insultant envers moi.";

    protected static Task<PhotoResponse> DraftAsync(Person who) => PhotoDraftTests.UploadDraftAsync(who.Client);

    protected static async Task<List<Guid>> DraftsAsync(Person who, int count)
    {
        var ids = new List<Guid>();
        for (var i = 0; i < count; i++)
        {
            ids.Add((await DraftAsync(who)).Id);
        }

        return ids;
    }

    protected static Task<HttpResponseMessage> PublishAsync(Person who, object body) =>
        who.Client.PostAsJsonAsync("/api/v1/souvenirs", body, Ct);

    protected static async Task<SouvenirResponse> PublishOkAsync(Person who, object body)
    {
        var response = await PublishAsync(who, body);
        var text = await response.Content.ReadAsStringAsync(Ct);
        Assert.True(response.StatusCode == HttpStatusCode.Created, $"Expected Created, got {response.StatusCode}: {text}");
        return (await response.Content.ReadFromJsonAsync<SouvenirResponse>(Json, Ct))!;
    }

    /// <summary>A souvenir with <paramref name="photos"/> new drafts of the author.</summary>
    protected static async Task<SouvenirResponse> SouvenirAsync(
        Person who,
        int photos = 1,
        Guid[]? dogIds = null,
        string audience = "Members",
        string text = "Belle balade au bord du lac.",
        Guid? walkId = null) =>
        await PublishOkAsync(who, new { text, photoIds = await DraftsAsync(who, photos), dogIds, audience, walkId });

    protected static Task<HttpResponseMessage> GetAsync(Person viewer, Guid souvenirId) =>
        viewer.Client.GetAsync($"/api/v1/souvenirs/{souvenirId}", Ct);

    protected static async Task<SouvenirResponse> GetOkAsync(Person viewer, Guid souvenirId) =>
        await OkAsync<SouvenirResponse>(await GetAsync(viewer, souvenirId));

    protected static Task<HttpResponseMessage> PatchAsync(Person who, Guid souvenirId, object body) =>
        who.Client.PatchAsJsonAsync($"/api/v1/souvenirs/{souvenirId}", body, Ct);

    protected static Task<HttpResponseMessage> DeleteAsync(Person who, Guid souvenirId) =>
        who.Client.DeleteAsync($"/api/v1/souvenirs/{souvenirId}", Ct);

    protected static Task<HttpResponseMessage> DeletePhotoAsync(Person who, Guid souvenirId, Guid photoId) =>
        who.Client.DeleteAsync($"/api/v1/souvenirs/{souvenirId}/photos/{photoId}", Ct);

    protected static Task<HttpResponseMessage> UntagAsync(Person who, Guid souvenirId, Guid dogId) =>
        who.Client.DeleteAsync($"/api/v1/souvenirs/{souvenirId}/dogs/{dogId}", Ct);

    protected static Task<HttpResponseMessage> UserSouvenirsAsync(Person viewer, Guid userId, string query = "") =>
        viewer.Client.GetAsync($"/api/v1/users/{userId}/souvenirs{query}", Ct);

    protected static Task<HttpResponseMessage> DogSouvenirsAsync(Person viewer, Guid dogId, string query = "") =>
        viewer.Client.GetAsync($"/api/v1/dogs/{dogId}/souvenirs{query}", Ct);

    protected static Task<HttpResponseMessage> UserGalleryAsync(Person viewer, Guid userId, string query = "") =>
        viewer.Client.GetAsync($"/api/v1/users/{userId}/photos{query}", Ct);

    protected static Task<HttpResponseMessage> DogGalleryAsync(Person viewer, Guid dogId, string query = "") =>
        viewer.Client.GetAsync($"/api/v1/dogs/{dogId}/photos{query}", Ct);

    /// <summary>The ids of the souvenirs of a person's list, in order.</summary>
    protected static async Task<List<Guid>> UserSouvenirIdsAsync(Person viewer, Guid userId) =>
        (await OkAsync<SouvenirPageResponse>(await UserSouvenirsAsync(viewer, userId))).Items.Select(s => s.Id).ToList();

    protected static async Task<List<Guid>> DogSouvenirIdsAsync(Person viewer, Guid dogId) =>
        (await OkAsync<SouvenirPageResponse>(await DogSouvenirsAsync(viewer, dogId))).Items.Select(s => s.Id).ToList();

    /// <summary>The photo ids of a person's gallery, in order.</summary>
    protected static async Task<List<Guid>> UserGalleryIdsAsync(Person viewer, Guid userId) =>
        (await OkAsync<GalleryPageResponse>(await UserGalleryAsync(viewer, userId))).Items.Select(p => p.Photo.Id).ToList();

    protected static async Task<List<Guid>> DogGalleryIdsAsync(Person viewer, Guid dogId) =>
        (await OkAsync<GalleryPageResponse>(await DogGalleryAsync(viewer, dogId))).Items.Select(p => p.Photo.Id).ToList();

    protected static async Task<Guid> DogOfAsync(Person owner, string name) =>
        (await CreateDogOfSizeAsync(owner.Client, name, "Medium")).Id;

    /// <summary><paramref name="owner"/> invites <paramref name="coOwner"/> on the dog, who accepts (ADR 0042).</summary>
    protected static async Task ShareDogAsync(Person owner, Guid dogId, Person coOwner)
    {
        var invitation = await owner.Client.PostAsJsonAsync($"/api/v1/dogs/{dogId}/invitations", new { role = "Owner" }, Ct);
        Assert.True(invitation.StatusCode == HttpStatusCode.Created, await invitation.Content.ReadAsStringAsync(Ct));
        var token = (await invitation.Content.ReadFromJsonAsync<CreatedDogInvitationResponse>(Json, Ct))!.Token;
        var accepted = await coOwner.Client.PostAsync($"/api/v1/dog-invitations/{token}/accept", null, Ct);
        Assert.True(accepted.StatusCode == HttpStatusCode.OK, await accepted.Content.ReadAsStringAsync(Ct));
    }

    protected static Task<HttpResponseMessage> PawAsync(Person who, Guid souvenirId) =>
        who.Client.PutAsync($"/api/v1/souvenirs/{souvenirId}/paw", null, Ct);

    protected static Task<HttpResponseMessage> UnpawAsync(Person who, Guid souvenirId) =>
        who.Client.DeleteAsync($"/api/v1/souvenirs/{souvenirId}/paw", Ct);

    protected static async Task PawOkAsync(Person who, Guid souvenirId) =>
        Assert.Equal(HttpStatusCode.NoContent, (await PawAsync(who, souvenirId)).StatusCode);

    protected static Task<HttpResponseMessage> PawsAsync(Person viewer, Guid souvenirId) =>
        viewer.Client.GetAsync($"/api/v1/souvenirs/{souvenirId}/paws", Ct);

    /// <summary>The ids of the people who put a paw, as the viewer sees them, newest first.</summary>
    protected static async Task<List<Guid>> PawerIdsAsync(Person viewer, Guid souvenirId) =>
        (await OkAsync<List<Uzu.Api.Features.Users.UserSummaryResponse>>(await PawsAsync(viewer, souvenirId))).Select(u => u.Id).ToList();

    protected static Task<HttpResponseMessage> CommentAsync(Person who, Guid souvenirId, object body) =>
        who.Client.PostAsJsonAsync($"/api/v1/souvenirs/{souvenirId}/comments", body, Ct);

    protected static async Task<CommentResponse> CommentOkAsync(Person who, Guid souvenirId, string text = "Super photo !")
    {
        var response = await CommentAsync(who, souvenirId, new { text });
        var body = await response.Content.ReadAsStringAsync(Ct);
        Assert.True(response.StatusCode == HttpStatusCode.Created, $"Expected Created, got {response.StatusCode}: {body}");
        return (await response.Content.ReadFromJsonAsync<CommentResponse>(Json, Ct))!;
    }

    protected static Task<HttpResponseMessage> CommentsAsync(Person viewer, Guid souvenirId, string query = "") =>
        viewer.Client.GetAsync($"/api/v1/souvenirs/{souvenirId}/comments{query}", Ct);

    protected static async Task<CommentPageResponse> CommentPageAsync(Person viewer, Guid souvenirId, string query = "") =>
        await OkAsync<CommentPageResponse>(await CommentsAsync(viewer, souvenirId, query));

    /// <summary>The ids of the comments of a souvenir, as the viewer sees them, oldest first.</summary>
    protected static async Task<List<Guid>> CommentIdsAsync(Person viewer, Guid souvenirId) =>
        (await CommentPageAsync(viewer, souvenirId)).Items.Select(c => c.Id).ToList();

    protected static Task<HttpResponseMessage> DeleteCommentAsync(Person who, Guid souvenirId, Guid commentId) =>
        who.Client.DeleteAsync($"/api/v1/souvenirs/{souvenirId}/comments/{commentId}", Ct);

    /// <summary>Where a photo URL is stored by the local storage of the tests.</summary>
    protected string StoredPath(string url) => Path.Combine(Factory.PhotoPath, url.Split('/')[^1]);

    protected static Task<HttpResponseMessage> ReportAsync(Person reporter, string kind, Guid contentId) =>
        reporter.Client.PostAsJsonAsync("/api/v1/reports", new { type = "InappropriateContent", facts = Facts, contentKind = kind, contentId }, Ct);

    protected static async Task<Guid> ReportOkAsync(Person reporter, string kind, Guid contentId)
    {
        var response = await ReportAsync(reporter, kind, contentId);
        Assert.True(response.StatusCode == HttpStatusCode.Created, await response.Content.ReadAsStringAsync(Ct));
        return (await ReadJsonAsync(response)).GetProperty("id").GetGuid();
    }

    protected async Task<HttpResponseMessage> RemoveContentAsync(Guid reportId)
    {
        var (admin, _) = await AdminAsync($"admin-{Guid.NewGuid():N}");
        return await admin.PostAsJsonAsync($"/api/v1/admin/reports/{reportId}/remove-content", new { reason = "Contenu inapproprié" }, Ct);
    }

    protected async Task<HttpResponseMessage> RestoreContentAsync(Guid reportId)
    {
        var (admin, _) = await AdminAsync($"admin-{Guid.NewGuid():N}");
        return await admin.PostAsync($"/api/v1/admin/reports/{reportId}/restore-content", null, Ct);
    }

    protected async Task<AdminReportResponse> AdminReportAsync(Guid reportId)
    {
        var (admin, _) = await AdminAsync($"admin-{Guid.NewGuid():N}");
        return await OkAsync<AdminReportResponse>(await admin.GetAsync($"/api/v1/admin/reports/{reportId}", Ct));
    }

    /// <summary>What a client can observe of a response, without what differs on every request (<c>traceId</c>, dates).</summary>
    protected static async Task<string> ObservableAsync(HttpResponseMessage response)
    {
        var body = JsonNode.Parse(await response.Content.ReadAsStringAsync(Ct))!.AsObject();
        body.Remove("traceId");
        var headers = string.Join(",", response.Headers.Select(h => h.Key).Concat(response.Content.Headers.Select(h => h.Key))
            .Where(name => !name.Equals("Date", StringComparison.OrdinalIgnoreCase)).Order());
        return $"{(int)response.StatusCode}|{response.Content.Headers.ContentType}|{headers}|{body.ToJsonString()}";
    }

    /// <summary>A 404 <c>souvenir.not_found</c>, byte for byte the answer for an unknown id.</summary>
    protected static async Task AssertSouvenirNotFoundAsync(Person viewer, Guid souvenirId)
    {
        var unknown = await ObservableAsync(await GetAsync(viewer, Guid.NewGuid()));
        var response = await GetAsync(viewer, souvenirId);
        Assert.Equal(unknown, await ObservableAsync(response));
        Assert.Contains("souvenir.not_found", unknown, StringComparison.Ordinal);
    }
}
