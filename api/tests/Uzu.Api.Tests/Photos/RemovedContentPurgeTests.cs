using System.Net;
using System.Net.Http.Json;
using Uzu.Api.Features.Organizations;
using Uzu.Api.Features.Photos;
using Uzu.Api.Features.Reports;
using Uzu.Api.Features.Souvenirs;
using Uzu.Api.Infrastructure.Storage;
using Uzu.Api.Tests.Infrastructure;
using Uzu.Api.Tests.Souvenirs;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Time.Testing;

namespace Uzu.Api.Tests.Photos;

/// <summary>
/// Spec V2 §4.3, §6: the files of content removed by an administrator are erased when every report on it is closed, and
/// at the latest after <c>Photos:RemovedRetention</c>; the rows and the copy of the report stay; restoring is then refused; the job never
/// erases a file twice, whatever the number of instances.
/// </summary>
public sealed class RemovedContentPurgeTests(ApiFixture fixture) : SouvenirTestBase(fixture)
{
    private async Task<int> RunPurgeAsync(DateTimeOffset now)
    {
        await using var scope = Factory.Services.CreateAsyncScope();
        var job = ActivatorUtilities.CreateInstance<RemovedContentPurgeJob>(scope.ServiceProvider, new FakeTimeProvider(now));
        return await job.RunAsync(Ct);
    }

    private async Task CloseAsync(Guid reportId)
    {
        var (admin, _) = await AdminAsync($"admin-{Guid.NewGuid():N}");
        var response = await admin.PatchAsJsonAsync($"/api/v1/admin/reports/{reportId}", new { status = "Closed" }, Ct);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
    }

    private async Task SetStatusAsync(Guid reportId, string status)
    {
        var (admin, _) = await AdminAsync($"admin-{Guid.NewGuid():N}");
        Assert.Equal(HttpStatusCode.OK, (await admin.PatchAsJsonAsync($"/api/v1/admin/reports/{reportId}", new { status }, Ct)).StatusCode);
    }

    /// <summary>Publishes a souvenir, has someone report it and has an administrator remove it; returns the souvenir and the report.</summary>
    private async Task<(SouvenirResponse Souvenir, Guid ReportId)> RemovedSouvenirAsync(Person author, Person reporter, int photos = 2)
    {
        var souvenir = await SouvenirAsync(author, photos);
        var reportId = await ReportOkAsync(reporter, "Souvenir", souvenir.Id);
        Assert.Equal(HttpStatusCode.OK, (await RemoveContentAsync(reportId)).StatusCode);
        return (souvenir, reportId);
    }

    private bool FilesExist(SouvenirResponse souvenir) =>
        souvenir.Photos.All(p => File.Exists(StoredPath(p.Url)) && File.Exists(StoredPath(p.ThumbnailUrl)) && File.Exists(StoredPath(p.SmallThumbnailUrl!)));

    private bool NoFileExists(IEnumerable<Features.Photos.PhotoResponse> photos) =>
        photos.All(p => !File.Exists(StoredPath(p.Url)) && !File.Exists(StoredPath(p.ThumbnailUrl)) && !File.Exists(StoredPath(p.SmallThumbnailUrl!)));

    [Fact]
    public async Task Files_erased_at_close_or_retention()
    {
        var alice = await PersonAsync("Alice");
        var bob = await PersonAsync("Bob");
        var carol = await PersonAsync("Carol");
        var now = DateTimeOffset.UtcNow;

        // A kept souvenir, never touched by the job.
        var kept = await SouvenirAsync(alice);

        // Removed souvenirs: one with its report open, one reviewed, one closed.
        var (open, openReport) = await RemovedSouvenirAsync(alice, bob);
        var (reviewed, reviewedReport) = await RemovedSouvenirAsync(alice, bob);
        var (closed, closedReport) = await RemovedSouvenirAsync(alice, bob);
        await SetStatusAsync(reviewedReport, "Reviewed");
        await CloseAsync(closedReport);

        // Two reports on one souvenir: the files wait for both to be closed.
        var twice = await SouvenirAsync(alice, 2);
        var firstReport = await ReportOkAsync(bob, "Souvenir", twice.Id);
        var secondReport = await ReportOkAsync(carol, "Souvenir", twice.Id);
        Assert.Equal(HttpStatusCode.OK, (await RemoveContentAsync(firstReport)).StatusCode);
        await CloseAsync(firstReport);

        // A removed photo of a souvenir: only that photo.
        var album = await SouvenirAsync(alice, 2);
        var removedPhoto = album.Photos[0];
        var photoReport = await ReportOkAsync(bob, "Photo", removedPhoto.Id);
        Assert.Equal(HttpStatusCode.OK, (await RemoveContentAsync(photoReport)).StatusCode);
        await CloseAsync(photoReport);

        // A removed photo of an organisation page, its report closed.
        var (orgPhoto, orgReport) = await RemovedOrganizationPhotoAsync(alice, bob, closed: true);

        // A report on one photo of a removed souvenir holds all its files back.
        var held = await SouvenirAsync(alice, 2);
        var heldReport = await ReportOkAsync(bob, "Souvenir", held.Id);
        var heldPhotoReport = await ReportOkAsync(carol, "Photo", held.Photos[1].Id);
        Assert.Equal(HttpStatusCode.OK, (await RemoveContentAsync(heldReport)).StatusCode);
        await CloseAsync(heldReport);

        var purged = await RunPurgeAsync(now);

        // Closed reports: erased, the rows stay with their date, the copy of the report stays.
        Assert.Equal(2 + 1 + 1, purged);
        Assert.True(NoFileExists(closed.Photos));
        Assert.True(NoFileExists([removedPhoto]));
        Assert.True(NoFileExists([orgPhoto]));
        Assert.True(FilesExist(kept));
        Assert.True(FilesExist(open) && FilesExist(reviewed) && FilesExist(twice) && FilesExist(held));
        Assert.True(File.Exists(StoredPath(album.Photos[1].Url)));
        await WithDbAsync(async db =>
        {
            var photos = await db.Photos.AsNoTracking().ToDictionaryAsync(p => p.Id, Ct);
            Assert.All(closed.Photos, p => Assert.NotNull(photos[p.Id].PurgedAt));
            Assert.NotNull(photos[removedPhoto.Id].PurgedAt);
            Assert.NotNull(photos[orgPhoto.Id].PurgedAt);
            Assert.Null(photos[album.Photos[1].Id].PurgedAt);
            Assert.All(kept.Photos.Concat(open.Photos).Concat(reviewed.Photos).Concat(twice.Photos).Concat(held.Photos), p => Assert.Null(photos[p.Id].PurgedAt));
        });
        var report = await AdminReportAsync(closedReport);
        Assert.True(report.Content!.Purged);
        Assert.Empty(report.Content.Photos);
        Assert.Equal(closed.Photos.SelectMany(p => new[] { p.Url[(p.Url.LastIndexOf('/') + 1)..], p.ThumbnailUrl[(p.ThumbnailUrl.LastIndexOf('/') + 1)..] }).Aggregate(
            "Belle balade au bord du lac.", (text, file) => text + "\n" + file), report.ContentSnapshot);

        // The reports close one after the other, and the last one releases the files.
        await CloseAsync(secondReport);
        await CloseAsync(heldPhotoReport);
        Assert.Equal(2 + 2, await RunPurgeAsync(now));
        Assert.True(NoFileExists(twice.Photos));
        Assert.True(NoFileExists(held.Photos));
        Assert.True(FilesExist(open) && FilesExist(reviewed));

        // Past the retention, open and reviewed reports no longer hold anything back.
        Assert.Equal(4, await RunPurgeAsync(now.AddDays(91)));
        Assert.True(NoFileExists(open.Photos) && NoFileExists(reviewed.Photos));
        Assert.True(FilesExist(kept));
        Assert.True(File.Exists(StoredPath(album.Photos[1].Url)));

        // Nothing is left to do.
        Assert.Equal(0, await RunPurgeAsync(now.AddDays(200)));
        Assert.Equal((ReportStatus.Open, ReportStatus.Reviewed), ((await AdminReportAsync(openReport)).Status, (await AdminReportAsync(reviewedReport)).Status));
        Assert.NotEqual(Guid.Empty, orgReport);
    }

    [Fact]
    public async Task Restore_after_purge_and_once_only()
    {
        var alice = await PersonAsync("Alice");
        var bob = await PersonAsync("Bob");
        var now = DateTimeOffset.UtcNow;

        // Restored before the purge: nothing is erased, the souvenir is back.
        var (restored, restoredReport) = await RemovedSouvenirAsync(alice, bob);
        await CloseAsync(restoredReport);
        Assert.Equal(HttpStatusCode.OK, (await RestoreContentAsync(restoredReport)).StatusCode);

        // Purged, then restored: 409, still hidden, nothing comes back.
        var (purged, purgedReport) = await RemovedSouvenirAsync(alice, bob);
        var album = await SouvenirAsync(alice, 2);
        var photoReport = await ReportOkAsync(bob, "Photo", album.Photos[0].Id);
        Assert.Equal(HttpStatusCode.OK, (await RemoveContentAsync(photoReport)).StatusCode);
        await CloseAsync(purgedReport);
        await CloseAsync(photoReport);

        Assert.Equal(2 + 1, await RunPurgeAsync(now));

        await AssertProblemAsync(await RestoreContentAsync(purgedReport), HttpStatusCode.Conflict, "report.content_purged");
        await AssertProblemAsync(await RestoreContentAsync(photoReport), HttpStatusCode.Conflict, "report.content_purged");
        await AssertSouvenirNotFoundAsync(alice, purged.Id);
        Assert.True(FilesExist(restored));
        Assert.True(NoFileExists(purged.Photos));
        Assert.True((await AdminReportAsync(purgedReport)).Content!.Purged);
        Assert.NotNull((await AdminReportAsync(photoReport)).Content!.RemovedAt);

        // Never twice: the dates are those of the first run, and a later run (or ten years later) erases nothing.
        var dates = await WithDbAsync(db => db.Photos.AsNoTracking().Where(p => p.PurgedAt != null).OrderBy(p => p.Id).Select(p => p.PurgedAt).ToListAsync(Ct));
        Assert.Equal(3, dates.Count);
        Assert.Equal(0, await RunPurgeAsync(now.AddDays(1)));
        Assert.Equal(0, await RunPurgeAsync(now.AddYears(10)));
        Assert.Equal(dates, await WithDbAsync(db => db.Photos.AsNoTracking().Where(p => p.PurgedAt != null).OrderBy(p => p.Id).Select(p => p.PurgedAt).ToListAsync(Ct)));

        // Several instances at the same time share the work: each photo is purged by exactly one of them.
        var many = new List<SouvenirResponse>();
        for (var i = 0; i < 6; i++)
        {
            var (souvenir, report) = await RemovedSouvenirAsync(alice, bob, photos: 2);
            await CloseAsync(report);
            many.Add(souvenir);
        }

        var counts = await Task.WhenAll(RunPurgeAsync(now), RunPurgeAsync(now), RunPurgeAsync(now));
        Assert.Equal(12, counts.Sum());
        Assert.All(many, s => Assert.True(NoFileExists(s.Photos)));
        Assert.Equal(12, await WithDbAsync(db => db.Photos.CountAsync(p => many.Select(s => s.Id).Contains(p.SouvenirId!.Value) && p.PurgedAt != null, Ct)));
    }

    [Fact]
    public async Task A_souvenir_whose_removed_photo_was_purged_can_still_be_restored()
    {
        var alice = await PersonAsync("Alice");
        var bob = await PersonAsync("Bob");
        var now = DateTimeOffset.UtcNow;

        // One photo of a three-photo souvenir is removed, its report closed, and its files purged.
        var souvenir = await SouvenirAsync(alice, 3);
        var removedPhoto = souvenir.Photos[0];
        var photoReport = await ReportOkAsync(bob, "Photo", removedPhoto.Id);
        Assert.Equal(HttpStatusCode.OK, (await RemoveContentAsync(photoReport)).StatusCode);
        await CloseAsync(photoReport);
        Assert.Equal(1, await RunPurgeAsync(now));

        // Then the souvenir itself is removed: its own files are intact, so it is not purged, and it can be restored.
        var souvenirReport = await ReportOkAsync(bob, "Souvenir", souvenir.Id);
        Assert.Equal(HttpStatusCode.OK, (await RemoveContentAsync(souvenirReport)).StatusCode);
        Assert.False((await AdminReportAsync(souvenirReport)).Content!.Purged);
        Assert.Equal(HttpStatusCode.OK, (await RestoreContentAsync(souvenirReport)).StatusCode);
        Assert.False((await AdminReportAsync(souvenirReport)).Content!.Purged);

        // Back with its other photos; the removed one stays removed.
        var back = await GetOkAsync(bob, souvenir.Id);
        Assert.Equal(souvenir.Photos.Skip(1).Select(p => p.Id), back.Photos.Select(p => p.Id));
        Assert.NotNull((await AdminReportAsync(photoReport)).Content!.RemovedAt);
        Assert.True(FilesExist(back));
    }

    [Fact]
    public async Task A_restoration_and_a_purge_at_the_same_time_never_leave_a_restored_content_without_its_files()
    {
        var alice = await PersonAsync("Alice");
        var bob = await PersonAsync("Bob");
        var now = DateTimeOffset.UtcNow;
        var removed = new List<(SouvenirResponse Souvenir, Guid Report)>();
        for (var i = 0; i < 8; i++)
        {
            var (souvenir, report) = await RemovedSouvenirAsync(alice, bob, photos: 1);
            await CloseAsync(report);
            removed.Add((souvenir, report));
        }

        var (admin, _) = await AdminAsync("admin-race");
        var restores = removed.Select(r => admin.PostAsync($"/api/v1/admin/reports/{r.Report}/restore-content", null, Ct)).ToList();
        var purge = RunPurgeAsync(now);
        await Task.WhenAll(restores.Cast<Task>().Append(purge));

        foreach (var (souvenir, report) in removed)
        {
            var response = await restores[removed.FindIndex(r => r.Report == report)];
            var row = await WithDbAsync(db => db.Souvenirs.AsNoTracking().Include(s => s.Photos).SingleAsync(s => s.Id == souvenir.Id, Ct));
            if (row.RemovedAt is null)
            {
                // Restored: its files are there and it is shown again.
                Assert.Equal(HttpStatusCode.OK, response.StatusCode);
                Assert.True(FilesExist(souvenir));
                Assert.All(row.Photos, p => Assert.Null(p.PurgedAt));
            }
            else
            {
                // Purged first: refused, hidden, files gone.
                Assert.Equal(HttpStatusCode.Conflict, response.StatusCode);
                Assert.True(NoFileExists(souvenir.Photos));
                Assert.All(row.Photos, p => Assert.NotNull(p.PurgedAt));
            }
        }
    }

    /// <summary>
    /// A photo of an approved organisation's page, removed after a report. The page, its photo and its report are inserted
    /// directly: the page is validated by hand in the product and tested elsewhere (<c>OrganizationShowcaseTests</c>).
    /// </summary>
    private async Task<(PhotoResponse Photo, Guid Report)> RemovedOrganizationPhotoAsync(Person owner, Person reporter, bool closed)
    {
        await using var scope = Factory.Services.CreateAsyncScope();
        var storage = scope.ServiceProvider.GetRequiredService<IPhotoStorage>();
        await using var original = new MemoryStream(TestImages.Jpeg());
        await using var thumbnail = new MemoryStream(TestImages.Jpeg());
        await using var smallThumbnail = new MemoryStream(TestImages.SolidWebP(32, 32));
        var photo = new Photo
        {
            UploaderId = owner.Id,
            FileName = await storage.SaveAsync(original, ".jpg", Ct),
            ThumbnailFileName = await storage.SaveAsync(thumbnail, ".jpg", Ct),
            SmallThumbnailFileName = await storage.SaveAsync(smallThumbnail, ".webp", Ct),
            Width = 64,
            Height = 64,
            RemovedAt = DateTimeOffset.UtcNow,
        };
        var report = new Report
        {
            ReporterId = reporter.Id,
            TargetUserId = owner.Id,
            ContentKind = ReportContentKind.Photo,
            ContentId = photo.Id,
            ContentSnapshot = $"{photo.FileName}\n{photo.ThumbnailFileName}",
            Type = ReportType.InappropriateContent,
            Facts = Facts,
            Status = closed ? ReportStatus.Closed : ReportStatus.Open,
        };
        await WithDbAsync(async db =>
        {
            var organization = new Organization { Name = "Club canin du lac", Kind = OrganizationKind.Club, Status = OrganizationStatus.Approved, CreatedById = owner.Id };
            db.Organizations.Add(organization);
            photo.OrganizationId = organization.Id;
            db.Photos.Add(photo);
            db.Reports.Add(report);
            await db.SaveChangesAsync(Ct);
        });
        return (new PhotoResponse(photo.Id, PhotoUrls.Of(photo.FileName), PhotoUrls.Of(photo.ThumbnailFileName), 64, 64, PhotoUrls.For(photo.SmallThumbnailFileName), null), report.Id);
    }
}
