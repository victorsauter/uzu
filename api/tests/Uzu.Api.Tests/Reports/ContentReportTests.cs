using System.Net;
using System.Net.Http.Json;
using Uzu.Api.Features.Reports;
using Uzu.Api.Infrastructure.Persistence;
using Uzu.Api.Tests.Infrastructure;
using Uzu.Api.Tests.Photos;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Microsoft.Extensions.DependencyInjection;
using Npgsql;

namespace Uzu.Api.Tests.Reports;

/// <summary>Spec V2 §4.3, ADR 0049: reporting a piece of content, with a copy taken at report time.</summary>
public sealed class ContentReportTests(ApiFixture fixture) : ContentReportTestBase(fixture)
{
    [Fact]
    public async Task Cannot_report_unreadable_content()
    {
        var thread = await ThreadWithMessageAsync();
        var (outsider, _) = await SignedInAsync("outsider", "Outsider");

        // Unknown content of every kind, implemented or not yet: 404 with the code of the kind.
        var codes = new Dictionary<string, string>
        {
            ["Message"] = "conversation.not_found",
            ["Souvenir"] = "souvenir.not_found",
            ["Photo"] = "photo.not_found",
            ["Comment"] = "comment.not_found",
            ["CareRequest"] = "care.not_found",
            ["Review"] = "review.not_found",
            ["FriendRequest"] = "friend.not_found",
        };
        Assert.Equal(Enum.GetNames<ReportContentKind>(), codes.Keys);
        foreach (var (kind, code) in codes)
        {
            await AssertProblemAsync(await ReportContentAsync(outsider, kind, Guid.NewGuid()), HttpStatusCode.NotFound, code);
        }

        // A message of a thread one is not a member of: like an unknown message.
        await AssertProblemAsync(await ReportContentAsync(outsider, "Message", thread.Message.Id), HttpStatusCode.NotFound, "conversation.not_found");

        // A removed message is no longer readable, even by a member of the thread.
        await WithDbAsync(db => db.Messages.Where(m => m.Id == thread.Message.Id)
            .ExecuteUpdateAsync(s => s.SetProperty(m => m.RemovedAt, DateTimeOffset.UtcNow), Ct));
        await AssertProblemAsync(await ReportContentAsync(thread.Organizer, "Message", thread.Message.Id), HttpStatusCode.NotFound, "conversation.not_found");

        // A photo draft is not published content: nobody can report it, its uploader included.
        var draft = await PhotoDraftTests.UploadDraftAsync(thread.Author);
        await AssertProblemAsync(await ReportContentAsync(thread.Organizer, "Photo", draft.Id), HttpStatusCode.NotFound, "photo.not_found");
        await AssertProblemAsync(await ReportContentAsync(thread.Author, "Photo", draft.Id), HttpStatusCode.NotFound, "photo.not_found");

        Assert.Equal(0, await WithDbAsync(db => db.Reports.CountAsync(Ct)));
        Assert.Empty(Factory.ReportNotifier.Reported);
    }

    [Fact]
    public async Task Second_open_report_is_refused()
    {
        var thread = await ThreadWithMessageAsync();
        var (admin, _) = await AdminAsync("admin");
        var first = await ReportMessageOkAsync(thread.Organizer, thread.Message.Id);

        // Open, then Reviewed: still open.
        await AssertProblemAsync(await ReportContentAsync(thread.Organizer, "Message", thread.Message.Id, "Spam"), HttpStatusCode.Conflict, "report.duplicate");
        await admin.PatchAsJsonAsync($"/api/v1/admin/reports/{first}", new { status = "Reviewed" }, Ct);
        await AssertProblemAsync(await ReportContentAsync(thread.Organizer, "Message", thread.Message.Id), HttpStatusCode.Conflict, "report.duplicate");

        // Another member may report it too.
        var (other, _, otherDog) = await DogOwnerAsync("other");
        await RegisterOkAsync(other, thread.Walk.Id, otherDog.Id);
        await ReportMessageOkAsync(other, thread.Message.Id);

        // Once closed, the same person may report it again.
        await admin.PatchAsJsonAsync($"/api/v1/admin/reports/{first}", new { status = "Closed" }, Ct);
        await ReportMessageOkAsync(thread.Organizer, thread.Message.Id);

        Assert.Equal(3, await WithDbAsync(db => db.Reports.CountAsync(Ct)));
    }

    [Fact]
    public async Task Concurrent_identical_reports_store_one()
    {
        var thread = await ThreadWithMessageAsync();

        var responses = await Task.WhenAll(Enumerable.Range(0, 4).Select(_ => ReportContentAsync(thread.Organizer, "Message", thread.Message.Id)));

        Assert.Single(responses, r => r.StatusCode == HttpStatusCode.Created);
        Assert.All(responses.Where(r => r.StatusCode != HttpStatusCode.Created), r => Assert.Equal(HttpStatusCode.Conflict, r.StatusCode));
        Assert.Equal(1, await WithDbAsync(db => db.Reports.CountAsync(Ct)));
    }

    [Fact]
    public async Task Snapshot_keeps_original_text()
    {
        var thread = await ThreadWithMessageAsync("Le texte d'origine, signalé.");
        var (admin, _) = await AdminAsync("admin");
        var reportId = await ReportMessageOkAsync(thread.Organizer, thread.Message.Id);

        // The author's text changes (task 56 may allow editing; here directly in the database).
        await WithDbAsync(db => db.Database.ExecuteSqlAsync(
            $"UPDATE messages SET text = 'Un texte adouci.' WHERE id = {thread.Message.Id}", Ct));

        var report = await GetReportAsync(admin, reportId);
        Assert.Equal(ReportContentKind.Message, report.ContentKind);
        Assert.Equal(thread.Message.Id, report.ContentId);
        Assert.Equal("Le texte d'origine, signalé.", report.ContentSnapshot);
        Assert.Equal(thread.AuthorId, report.TargetUser!.Id);
        Assert.NotNull(report.Content);
        Assert.True(report.Content.Exists);
        Assert.Equal("Un texte adouci.", report.Content.CurrentText);
        Assert.Null(report.Content.RemovedAt);
        Assert.False(report.Content.Purged);
        Assert.Empty(report.Content.Photos);

        // Deleted content: the copy stays, the content shows as gone; the list says the same.
        await WithDbAsync(db => db.Messages.Where(m => m.Id == thread.Message.Id).ExecuteDeleteAsync(Ct));
        var listed = Assert.Single((await admin.GetFromJsonAsync<List<Uzu.Api.Features.Admin.AdminReportResponse>>("/api/v1/admin/reports", Json, Ct))!);
        Assert.Equal("Le texte d'origine, signalé.", listed.ContentSnapshot);
        Assert.False(listed.Content!.Exists);
        Assert.Null(listed.Content.CurrentText);

        // The author's account deletion keeps the report and its copy, without target.
        Assert.Equal(HttpStatusCode.NoContent, (await thread.Author.DeleteAsync("/api/v1/me", Ct)).StatusCode);
        var afterDeletion = await GetReportAsync(admin, reportId);
        Assert.Null(afterDeletion.TargetUser);
        Assert.Equal("Le texte d'origine, signalé.", afterDeletion.ContentSnapshot);
    }

    [Fact]
    public void Snapshot_is_truncated_without_splitting_a_character()
    {
        Assert.Equal("court", ReportableContentRegistry.Truncate("court"));
        Assert.Equal(Report.ContentSnapshotMaxLength, ReportableContentRegistry.Truncate(new string('a', 3000)).Length);

        // An emoji (two UTF-16 units) across the limit is dropped whole.
        var text = new string('a', Report.ContentSnapshotMaxLength - 1) + "🐕" + "fin";
        var truncated = ReportableContentRegistry.Truncate(text);
        Assert.Equal(new string('a', Report.ContentSnapshotMaxLength - 1), truncated);
    }

    [Fact]
    public async Task Cannot_report_own_content()
    {
        var thread = await ThreadWithMessageAsync();

        await AssertProblemAsync(await ReportContentAsync(thread.Author, "Message", thread.Message.Id), HttpStatusCode.Conflict, "report.self");
        Assert.Equal(0, await WithDbAsync(db => db.Reports.CountAsync(Ct)));
    }

    [Fact]
    public async Task Content_and_v1_targets_are_exclusive()
    {
        var thread = await ThreadWithMessageAsync();
        var messageId = thread.Message.Id;

        foreach (var body in new object[]
        {
            new { type = "Spam", facts = Facts, contentKind = "Message", contentId = messageId, targetUserId = thread.AuthorId },
            new { type = "Spam", facts = Facts, contentKind = "Message", contentId = messageId, targetDogId = Guid.NewGuid() },
            new { type = "Spam", facts = Facts, contentKind = "Message", contentId = messageId, walkId = thread.Walk.Id },
            new { type = "Spam", facts = Facts, contentKind = "Message" },
            new { type = "Spam", facts = Facts, contentId = messageId },
        })
        {
            await AssertProblemAsync(await thread.Organizer.PostAsJsonAsync("/api/v1/reports", body, Ct), HttpStatusCode.BadRequest, "validation.failed");
        }

        Assert.Equal(0, await WithDbAsync(db => db.Reports.CountAsync(Ct)));

        // The content form alone: the author becomes the target; every report type is accepted.
        var reportId = await ReportMessageOkAsync(thread.Organizer, messageId, "PrivacyViolation");
        var report = await WithDbAsync(db => db.Reports.SingleAsync(r => r.Id == reportId, Ct));
        Assert.Equal((thread.OrganizerId, thread.AuthorId, (Guid?)null, (Guid?)null), (report.ReporterId, report.TargetUserId, report.TargetDogId, report.WalkId));
        Assert.Equal((ReportContentKind.Message, messageId, ReportType.PrivacyViolation, Facts), (report.ContentKind, report.ContentId, report.Type, report.Facts));
        Assert.Equal([reportId], Factory.ReportNotifier.Reported);

        // The new types are accepted with V1 targets too.
        var v1 = await thread.Organizer.PostAsJsonAsync("/api/v1/reports", new { type = "InappropriateContent", facts = Facts, targetUserId = thread.AuthorId }, Ct);
        Assert.Equal(HttpStatusCode.Created, v1.StatusCode);
    }

    [Fact]
    public async Task Admin_notification_has_link()
    {
        var thread = await ThreadWithMessageAsync("Un message à signaler.");
        var (admin, adminSession) = await AdminAsync("admin");
        await RegisterDeviceAsync(admin, "admin");
        Factory.PushSender.Clear();

        var reportId = await ReportMessageOkAsync(thread.Organizer, thread.Message.Id, "Harassment");

        var push = Assert.Single(await SentPushesAsync());
        Assert.Equal(adminSession.User.Id, push.UserId);
        Assert.Equal("report_created", push.Data["type"]);
        Assert.Equal($"uzu://admin/reports/{reportId}", push.Data["url"]);
        Assert.Equal("Nouveau signalement", push.Title);
        Assert.Equal("Un signalement « Harcèlement » attend d'être examiné.", push.Body);
        Assert.DoesNotContain("signaler", push.Body, StringComparison.Ordinal);
        Assert.DoesNotContain("author", push.Title + push.Body, StringComparison.Ordinal);
        Assert.DoesNotContain("Organizer", push.Title + push.Body, StringComparison.Ordinal);
    }

    [Fact]
    public async Task Migration_adds_and_removes_the_content_columns()
    {
        const string BeforeContentReports = "20261201233354_AddHomeArea";
        var database = $"migration_{Guid.NewGuid():N}";
        await using (var connection = new NpgsqlConnection(Fixture.ConnectionString))
        {
            await connection.OpenAsync(Ct);
            await using var create = new NpgsqlCommand($"CREATE DATABASE {database}", connection);
            await create.ExecuteNonQueryAsync(Ct);
        }

        var connectionString = new NpgsqlConnectionStringBuilder(Fixture.ConnectionString) { Database = database, Pooling = false }.ConnectionString;
        var options = new DbContextOptionsBuilder<UzuDbContext>()
            .UseNpgsql(connectionString, npgsql => npgsql.UseNetTopologySuite())
            .UseSnakeCaseNamingConvention()
            .Options;
        await using var db = new UzuDbContext(options, TimeProvider.System);
        var migrator = db.GetService<IMigrator>();

        await migrator.MigrateAsync(cancellationToken: Ct);
        Assert.Equal(4, await ContentColumnsAsync(db));

        await migrator.MigrateAsync(BeforeContentReports, Ct);
        Assert.Equal(0, await ContentColumnsAsync(db));

        await db.Database.EnsureDeletedAsync(Ct);
    }

    private static Task<int> ContentColumnsAsync(UzuDbContext db) => db.Database.SqlQuery<int>(
        $"""
        SELECT count(*)::int AS "Value" FROM information_schema.columns
        WHERE (table_name = 'reports' AND column_name IN ('content_kind', 'content_id', 'content_snapshot'))
           OR (table_name = 'messages' AND column_name = 'removed_at')
        """).SingleAsync(Ct);
}
