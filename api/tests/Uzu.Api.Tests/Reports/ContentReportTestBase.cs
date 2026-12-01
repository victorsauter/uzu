using System.Net;
using System.Net.Http.Json;
using Uzu.Api.Features.Admin;
using Uzu.Api.Features.Messages;
using Uzu.Api.Features.Walks;
using Uzu.Api.Tests.Infrastructure;
using Uzu.Api.Tests.Walks;

namespace Uzu.Api.Tests.Reports;

/// <summary>A walk thread with a message to report, and the calls of content reports and removal (spec §4.3).</summary>
public abstract class ContentReportTestBase(ApiFixture fixture) : WalkTestBase(fixture)
{
    protected const string Facts = "Ce message est insultant envers moi.";

    /// <summary>
    /// An organizer, an accepted participant who wrote <paramref name="text"/> in the walk thread, and the walk.
    /// </summary>
    protected async Task<MessageThread> ThreadWithMessageAsync(string text = "Un message très désagréable.")
    {
        var (organizer, organizerSession) = await SignedInAsync("organizer", "Organizer");
        var walk = await CreateWalkAsync(organizer);
        var (author, authorId, dog) = await DogOwnerAsync("author");
        await RegisterOkAsync(author, walk.Id, dog.Id);
        var message = await PostMessageAsync(author, walk.Id, text);
        return new MessageThread(walk, organizer, organizerSession.User.Id, author, authorId, message);
    }

    protected static async Task<MessageResponse> PostMessageAsync(HttpClient client, Guid walkId, string text)
    {
        var response = await client.PostAsJsonAsync($"/api/v1/walks/{walkId}/messages", new { text }, Ct);
        Assert.True(response.StatusCode == HttpStatusCode.Created, await response.Content.ReadAsStringAsync(Ct));
        return (await response.Content.ReadFromJsonAsync<MessageResponse>(Json, Ct))!;
    }

    protected static async Task<MessagePageResponse> ListMessagesAsync(HttpClient client, Guid walkId)
    {
        var response = await client.GetAsync($"/api/v1/walks/{walkId}/messages", Ct);
        Assert.True(response.StatusCode == HttpStatusCode.OK, await response.Content.ReadAsStringAsync(Ct));
        return (await response.Content.ReadFromJsonAsync<MessagePageResponse>(Json, Ct))!;
    }

    protected static Task<HttpResponseMessage> ReportContentAsync(
        HttpClient client, string kind, Guid contentId, string type = "Harassment") =>
        client.PostAsJsonAsync("/api/v1/reports", new { type, facts = Facts, contentKind = kind, contentId }, Ct);

    protected static async Task<Guid> ReportMessageOkAsync(HttpClient client, Guid messageId, string type = "Harassment")
    {
        var response = await ReportContentAsync(client, "Message", messageId, type);
        Assert.True(response.StatusCode == HttpStatusCode.Created, await response.Content.ReadAsStringAsync(Ct));
        return (await ReadJsonAsync(response)).GetProperty("id").GetGuid();
    }

    protected static Task<HttpResponseMessage> RemoveContentAsync(HttpClient client, Guid reportId, string reason = "Propos injurieux") =>
        client.PostAsJsonAsync($"/api/v1/admin/reports/{reportId}/remove-content", new { reason }, Ct);

    protected static Task<HttpResponseMessage> RestoreContentAsync(HttpClient client, Guid reportId) =>
        client.PostAsync($"/api/v1/admin/reports/{reportId}/restore-content", null, Ct);

    protected static async Task<AdminReportResponse> AdminOkAsync(HttpResponseMessage response)
    {
        Assert.True(response.StatusCode == HttpStatusCode.OK, await response.Content.ReadAsStringAsync(Ct));
        return (await response.Content.ReadFromJsonAsync<AdminReportResponse>(Json, Ct))!;
    }

    protected static async Task<AdminReportResponse> GetReportAsync(HttpClient admin, Guid reportId) =>
        await AdminOkAsync(await admin.GetAsync($"/api/v1/admin/reports/{reportId}", Ct));

    protected sealed record MessageThread(
        WalkDetailResponse Walk,
        HttpClient Organizer,
        Guid OrganizerId,
        HttpClient Author,
        Guid AuthorId,
        MessageResponse Message);
}
