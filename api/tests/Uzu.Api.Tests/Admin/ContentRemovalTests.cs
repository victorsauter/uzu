using System.Net;
using System.Net.Http.Json;
using Uzu.Api.Features.Photos;
using Uzu.Api.Features.Reports;
using Uzu.Api.Tests.Infrastructure;
using Uzu.Api.Tests.Reports;
using Microsoft.EntityFrameworkCore;

namespace Uzu.Api.Tests.Admin;

/// <summary>Spec V2 §4.3, §4.15, ADR 0049: an administrator removes and restores reported content.</summary>
public sealed class ContentRemovalTests(ApiFixture fixture) : ContentReportTestBase(fixture)
{
    [Fact]
    public async Task Removed_message_is_hidden_to_members()
    {
        var thread = await ThreadWithMessageAsync("Un message insultant.");
        await PostMessageAsync(thread.Organizer, thread.Walk.Id, "Restons courtois.");
        var (admin, _) = await AdminAsync("admin");
        var reportId = await ReportMessageOkAsync(thread.Organizer, thread.Message.Id);

        var removed = await AdminOkAsync(await RemoveContentAsync(admin, reportId));

        Assert.NotNull(removed.Content!.RemovedAt);
        // The administrator still reads it, through the report only.
        Assert.Equal("Un message insultant.", removed.Content.CurrentText);
        foreach (var (client, isAuthor) in new[] { (thread.Organizer, false), (thread.Author, true) })
        {
            var page = await ListMessagesAsync(client, thread.Walk.Id);
            var message = page.Items[0];
            Assert.Equal(thread.Message.Id, message.Id);
            Assert.True(message.Removed);
            Assert.Equal("", message.Text);
            Assert.Null(message.Author);
            Assert.Equal(isAuthor, message.IsMine);
            Assert.Equal(("Restons courtois.", false), (page.Items[1].Text, page.Items[1].Removed));
            Assert.DoesNotContain("insultant", await client.GetStringAsync($"/api/v1/walks/{thread.Walk.Id}/messages", Ct), StringComparison.Ordinal);
        }

        // A removed message cannot be reported any more.
        await AssertProblemAsync(await ReportContentAsync(thread.Organizer, "Message", thread.Message.Id, "Spam"), HttpStatusCode.NotFound, "conversation.not_found");
    }

    [Fact]
    public async Task Author_is_told_without_reporter()
    {
        var thread = await ThreadWithMessageAsync();
        var (admin, _) = await AdminAsync("admin");
        var reportId = await ReportMessageOkAsync(thread.Organizer, thread.Message.Id);
        await RegisterDeviceAsync(thread.Author, "author");
        await RegisterDeviceAsync(thread.Organizer, "organizer");
        await RegisterDeviceAsync(admin, "admin");
        // The author's walk preferences do not apply.
        await thread.Author.PutAsJsonAsync("/api/v1/me/notification-preferences", new { registrations = false, walkChanges = false, messages = false, reminders = false }, Ct);
        Factory.PushSender.Clear();

        await AssertValidationProblemAsync(await RemoveContentAsync(admin, reportId, "  x "), "reason");
        await AssertValidationProblemAsync(await RemoveContentAsync(admin, reportId, new string('r', 501)), "reason");
        await AdminOkAsync(await RemoveContentAsync(admin, reportId, "  Propos injurieux envers un membre.  "));

        var push = Assert.Single(await SentPushesAsync());
        Assert.Equal(thread.AuthorId, push.UserId);
        Assert.Equal("content_removed", push.Data["type"]);
        Assert.Equal(thread.Message.Id.ToString(), push.Data["contentId"]);
        Assert.False(push.Data.ContainsKey("url"));
        Assert.False(push.Data.ContainsKey("reportId"));
        Assert.Equal("Contenu retiré", push.Title);
        Assert.Equal("Un de tes contenus a été retiré : Propos injurieux envers un membre.", push.Body);
        Assert.DoesNotContain("Organizer", push.Title + push.Body + string.Join(' ', push.Data.Values), StringComparison.Ordinal);
        Assert.DoesNotContain(thread.OrganizerId.ToString(), string.Join(' ', push.Data.Values), StringComparison.Ordinal);
    }

    [Fact]
    public async Task Restore_and_idempotent_remove()
    {
        var thread = await ThreadWithMessageAsync("Un message contesté.");
        var (admin, _) = await AdminAsync("admin");
        var reportId = await ReportMessageOkAsync(thread.Organizer, thread.Message.Id);
        await RegisterDeviceAsync(thread.Author, "author");
        Factory.PushSender.Clear();

        var first = await AdminOkAsync(await RemoveContentAsync(admin, reportId));
        var second = await AdminOkAsync(await RemoveContentAsync(admin, reportId, "Une autre raison"));

        // The second removal changes nothing and notifies no one.
        Assert.Equal(first.Content!.RemovedAt, second.Content!.RemovedAt);
        Assert.Single(await SentPushesAsync());

        var restored = await AdminOkAsync(await RestoreContentAsync(admin, reportId));
        Assert.Null(restored.Content!.RemovedAt);
        var message = (await ListMessagesAsync(thread.Organizer, thread.Walk.Id)).Items.Single();
        Assert.Equal(("Un message contesté.", false, thread.AuthorId), (message.Text, message.Removed, message.Author!.Id));

        // Restoring visible content is idempotent too; restoring sends nothing.
        Assert.Null((await AdminOkAsync(await RestoreContentAsync(admin, reportId))).Content!.RemovedAt);
        Assert.Single(await SentPushesAsync());

        // Removable again after a restore, and notified again.
        await AdminOkAsync(await RemoveContentAsync(admin, reportId));
        Assert.Equal(2, (await SentPushesAsync()).Count);
    }

    [Fact]
    public async Task Concurrent_removals_notify_once()
    {
        var thread = await ThreadWithMessageAsync();
        var (admin, _) = await AdminAsync("admin");
        var reportId = await ReportMessageOkAsync(thread.Organizer, thread.Message.Id);
        await RegisterDeviceAsync(thread.Author, "author");
        Factory.PushSender.Clear();

        var responses = await Task.WhenAll(Enumerable.Range(0, 4).Select(_ => RemoveContentAsync(admin, reportId)));

        Assert.All(responses, r => Assert.Equal(HttpStatusCode.OK, r.StatusCode));
        Assert.Single(await SentPushesAsync());
    }

    [Fact]
    public async Task No_content_is_refused()
    {
        var thread = await ThreadWithMessageAsync();
        var (admin, _) = await AdminAsync("admin");

        // A V1 report targets no content.
        var v1 = await thread.Organizer.PostAsJsonAsync("/api/v1/reports", new { type = "HumanBehavior", facts = Facts, targetUserId = thread.AuthorId }, Ct);
        var v1Id = (await ReadJsonAsync(v1)).GetProperty("id").GetGuid();
        await AssertProblemAsync(await RemoveContentAsync(admin, v1Id), HttpStatusCode.Conflict, "report.no_content");
        await AssertProblemAsync(await RestoreContentAsync(admin, v1Id), HttpStatusCode.Conflict, "report.no_content");
        Assert.Null((await GetReportAsync(admin, v1Id)).Content);

        // Content deleted since the report.
        var reportId = await ReportMessageOkAsync(thread.Organizer, thread.Message.Id);
        await WithDbAsync(db => db.Messages.Where(m => m.Id == thread.Message.Id).ExecuteDeleteAsync(Ct));
        await AssertProblemAsync(await RemoveContentAsync(admin, reportId), HttpStatusCode.Conflict, "report.no_content");
        await AssertProblemAsync(await RestoreContentAsync(admin, reportId), HttpStatusCode.Conflict, "report.no_content");

        // A report of a kind no task registered yet (written directly: the API refuses to create it).
        var souvenirReport = await InsertContentReportAsync(ReportContentKind.Souvenir, Guid.NewGuid());
        await AssertProblemAsync(await RemoveContentAsync(admin, souvenirReport), HttpStatusCode.Conflict, "report.no_content");
        Assert.False((await GetReportAsync(admin, souvenirReport)).Content!.Exists);

        // An unknown report.
        await AssertProblemAsync(await RemoveContentAsync(admin, Guid.NewGuid()), HttpStatusCode.NotFound, "report.not_found");
        await AssertProblemAsync(await RestoreContentAsync(admin, Guid.NewGuid()), HttpStatusCode.NotFound, "report.not_found");
        await AssertProblemAsync(await admin.GetAsync($"/api/v1/admin/reports/{Guid.NewGuid()}", Ct), HttpStatusCode.NotFound, "report.not_found");
    }

    [Fact]
    public async Task Restore_after_purge_is_refused()
    {
        var (admin, _) = await AdminAsync("admin");
        var (_, uploaderSession) = await SignedInAsync("uploader", "Uploader");

        // A photo cannot be reported through the API in lot 1 (drafts only): the photo and its report are written directly.
        var photo = new Photo { UploaderId = uploaderSession.User.Id, FileName = "0123456789abcdef0123456789abcdef.jpg", ThumbnailFileName = "fedcba9876543210fedcba9876543210.jpg", Width = 800, Height = 600 };
        await WithDbAsync(async db =>
        {
            db.Photos.Add(photo);
            await db.SaveChangesAsync(Ct);
        });
        var reportId = await InsertContentReportAsync(ReportContentKind.Photo, photo.Id, $"{photo.FileName}\n{photo.ThumbnailFileName}");

        var removed = await AdminOkAsync(await RemoveContentAsync(admin, reportId));
        Assert.NotNull(removed.Content!.RemovedAt);
        Assert.Equal($"/photos/{photo.FileName}", Assert.Single(removed.Content.Photos).Url);
        Assert.Null(removed.Content.CurrentText);
        await AdminOkAsync(await RestoreContentAsync(admin, reportId));
        Assert.Null(await WithDbAsync(db => db.Photos.Where(p => p.Id == photo.Id).Select(p => p.RemovedAt).SingleAsync(Ct)));

        // Removed again, then its files erased (the purge of task 62 sets PurgedAt).
        await AdminOkAsync(await RemoveContentAsync(admin, reportId));
        await WithDbAsync(db => db.Photos.Where(p => p.Id == photo.Id)
            .ExecuteUpdateAsync(s => s.SetProperty(p => p.PurgedAt, DateTimeOffset.UtcNow), Ct));

        await AssertProblemAsync(await RestoreContentAsync(admin, reportId), HttpStatusCode.Conflict, "report.content_purged");
        var report = await GetReportAsync(admin, reportId);
        Assert.True(report.Content!.Purged);
        Assert.NotNull(report.Content.RemovedAt);
        Assert.Empty(report.Content.Photos);
        Assert.Equal($"{photo.FileName}\n{photo.ThumbnailFileName}", report.ContentSnapshot);
        Assert.NotNull(await WithDbAsync(db => db.Photos.Where(p => p.Id == photo.Id).Select(p => p.RemovedAt).SingleAsync(Ct)));

        // Removing purged content stays a no-op.
        await AdminOkAsync(await RemoveContentAsync(admin, reportId));
    }

    [Fact]
    public async Task Non_admin_cannot_remove()
    {
        var thread = await ThreadWithMessageAsync();
        var reportId = await ReportMessageOkAsync(thread.Organizer, thread.Message.Id);

        foreach (var client in new[] { thread.Organizer, thread.Author })
        {
            await AssertProblemAsync(await RemoveContentAsync(client, reportId), HttpStatusCode.Forbidden, "admin.forbidden");
            await AssertProblemAsync(await RestoreContentAsync(client, reportId), HttpStatusCode.Forbidden, "admin.forbidden");
            await AssertProblemAsync(await client.GetAsync($"/api/v1/admin/reports/{reportId}", Ct), HttpStatusCode.Forbidden, "admin.forbidden");
        }

        Assert.Null(await WithDbAsync(db => db.Messages.Where(m => m.Id == thread.Message.Id).Select(m => m.RemovedAt).SingleAsync(Ct)));
    }

    private async Task<Guid> InsertContentReportAsync(ReportContentKind kind, Guid contentId, string snapshot = "copie")
    {
        var report = new Report { ContentKind = kind, ContentId = contentId, ContentSnapshot = snapshot, Type = ReportType.Spam, Facts = Facts };
        await WithDbAsync(async db =>
        {
            db.Reports.Add(report);
            await db.SaveChangesAsync(Ct);
        });
        return report.Id;
    }
}
