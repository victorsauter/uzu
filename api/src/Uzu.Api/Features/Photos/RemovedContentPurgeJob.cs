using Uzu.Api.Features.Reports;
using Uzu.Api.Infrastructure.Persistence;
using Uzu.Api.Infrastructure.Storage;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;

namespace Uzu.Api.Features.Photos;

/// <summary>
/// Erases the files of content an administrator removed (V2 spec §4.3, ADR 0049): the photos of a removed souvenir, a removed photo
/// of a souvenir and a removed photo of an organisation page. The files go when every report on the content is <c>Closed</c>, and
/// at the latest <see cref="PhotoProcessingOptions.RemovedRetention"/> (90 days) after the removal, whatever its reports say; the
/// rows stay, <see cref="Photo.PurgedAt"/> is set, and the text copy kept with each report is untouched. A purged content can no
/// longer be restored (409 <c>report.content_purged</c>). Content its author deleted is erased at once, files included (tasks 36, 44),
/// and never reaches this job. Called periodically by <see cref="Infrastructure.Jobs.BackgroundJobsService"/>; tests call it
/// with a controlled clock.
/// </summary>
/// <remarks>
/// <para>
/// A report counts when it targets the content itself, or, for a souvenir, one of its photos: the moderator who still reads a report on
/// a photo keeps its files. A content without any report counts as having them all closed (it can only be removed through one).
/// </para>
/// <para>
/// Works in batches, once per file. A batch locks its candidates with <c>FOR UPDATE SKIP LOCKED</c> (the souvenir rows for the
/// photos of a removed souvenir, the photo rows otherwise), so that two instances share the work and never take the same row;
/// it then reads the candidates again under the lock, so that content restored or purged since is left alone, sets
/// <see cref="Photo.PurgedAt"/> and commits. The files are erased only after the commit, so that a failure before it leaves
/// them in place (erasing a file twice is harmless, but never needed). A restoration waits for the lock too
/// (<see cref="Souvenirs.SouvenirReportableContent.RestoreAsync"/>, <see cref="PhotoReportableContent.RestoreAsync"/>) and then finds the
/// files erased: it either wins before the purge or answers 409.
/// </para>
/// </remarks>
public sealed partial class RemovedContentPurgeJob(
    UzuDbContext db,
    IPhotoStorage storage,
    TimeProvider timeProvider,
    IOptions<PhotoProcessingOptions> options,
    ILogger<RemovedContentPurgeJob> logger)
{
    public const int BatchSize = 100;

    /// <summary>Erases the files that are due; returns how many photos were purged (rows marked, two files each).</summary>
    public async Task<int> RunAsync(CancellationToken cancellationToken)
    {
        var now = timeProvider.GetUtcNow();
        var cutoff = now - options.Value.RemovedRetention;
        var purged = await PurgeSouvenirsAsync(now, cutoff, cancellationToken) + await PurgePhotosAsync(now, cutoff, cancellationToken);
        if (purged > 0)
        {
            LogPurged(purged);
        }

        return purged;
    }

    /// <summary>Removed souvenirs whose photos still have their files, and whose reports are closed or old enough.</summary>
    private IQueryable<Souvenirs.Souvenir> DueSouvenirs(DateTimeOffset cutoff) =>
        db.Souvenirs.Where(s => s.RemovedAt != null
            && s.Photos.Any(p => p.PurgedAt == null)
            && (s.RemovedAt <= cutoff
                || (!db.Reports.Any(r => r.ContentKind == ReportContentKind.Souvenir && r.ContentId == s.Id && r.Status != ReportStatus.Closed)
                    && !db.Reports.Any(r => r.ContentKind == ReportContentKind.Photo && r.Status != ReportStatus.Closed
                        && s.Photos.Any(p => p.Id == r.ContentId)))));

    /// <summary>Removed photos that still have their files, and whose reports are closed or old enough.</summary>
    private IQueryable<Photo> DuePhotos(DateTimeOffset cutoff) =>
        db.Photos.Where(p => p.RemovedAt != null
            && p.PurgedAt == null
            && (p.RemovedAt <= cutoff
                || !db.Reports.Any(r => r.ContentKind == ReportContentKind.Photo && r.ContentId == p.Id && r.Status != ReportStatus.Closed)));

    private async Task<int> PurgeSouvenirsAsync(DateTimeOffset now, DateTimeOffset cutoff, CancellationToken cancellationToken)
    {
        var purged = 0;
        while (true)
        {
            var candidates = await DueSouvenirs(cutoff).OrderBy(s => s.RemovedAt).Select(s => s.Id).Take(BatchSize).ToArrayAsync(cancellationToken);
            if (candidates.Length == 0)
            {
                break;
            }

            List<string> files = [];
            await using (var transaction = await db.Database.BeginTransactionAsync(cancellationToken))
            {
                var locked = await db.Database
                    .SqlQuery<Guid>($"SELECT id AS \"Value\" FROM souvenirs WHERE id = ANY({candidates}) ORDER BY id FOR UPDATE SKIP LOCKED")
                    .ToArrayAsync(cancellationToken);

                // Read again under the lock: a souvenir restored or purged since is no longer due.
                var due = await DueSouvenirs(cutoff).Where(s => locked.Contains(s.Id)).Select(s => s.Id).ToArrayAsync(cancellationToken);

                // The photo rows are locked too (waiting for a purge of one of them by the other path, if any), then read.
                await db.Database
                    .SqlQuery<Guid>($"SELECT id AS \"Value\" FROM photos WHERE souvenir_id = ANY({due}) AND purged_at IS NULL ORDER BY id FOR UPDATE")
                    .ToArrayAsync(cancellationToken);
                var photos = db.Photos.Where(p => p.SouvenirId != null && due.Contains(p.SouvenirId.Value) && p.PurgedAt == null);
                files = await NamesAsync(photos, cancellationToken);
                purged += await photos.ExecuteUpdateAsync(s => s.SetProperty(p => p.PurgedAt, now), cancellationToken);
                await transaction.CommitAsync(cancellationToken);
            }

            await EraseAsync(files, cancellationToken);

            // Every candidate was locked by someone else (another run, a restoration): leave them to it.
            if (files.Count == 0 || candidates.Length < BatchSize)
            {
                break;
            }
        }

        return purged;
    }

    private async Task<int> PurgePhotosAsync(DateTimeOffset now, DateTimeOffset cutoff, CancellationToken cancellationToken)
    {
        var purged = 0;
        while (true)
        {
            var candidates = await DuePhotos(cutoff).OrderBy(p => p.RemovedAt).Select(p => p.Id).Take(BatchSize).ToArrayAsync(cancellationToken);
            if (candidates.Length == 0)
            {
                break;
            }

            List<string> files;
            await using (var transaction = await db.Database.BeginTransactionAsync(cancellationToken))
            {
                var locked = await db.Database
                    .SqlQuery<Guid>($"SELECT id AS \"Value\" FROM photos WHERE id = ANY({candidates}) ORDER BY id FOR UPDATE SKIP LOCKED")
                    .ToArrayAsync(cancellationToken);
                var photos = DuePhotos(cutoff).Where(p => locked.Contains(p.Id));
                files = await NamesAsync(photos, cancellationToken);
                purged += await photos.ExecuteUpdateAsync(s => s.SetProperty(p => p.PurgedAt, now), cancellationToken);
                await transaction.CommitAsync(cancellationToken);
            }

            await EraseAsync(files, cancellationToken);
            if (files.Count == 0 || candidates.Length < BatchSize)
            {
                break;
            }
        }

        return purged;
    }

    private static async Task<List<string>> NamesAsync(IQueryable<Photo> photos, CancellationToken cancellationToken) =>
        (await photos.Select(p => new { p.FileName, p.ThumbnailFileName }).ToListAsync(cancellationToken))
            .SelectMany(p => new[] { p.FileName, p.ThumbnailFileName })
            .ToList();

    private async Task EraseAsync(List<string> files, CancellationToken cancellationToken)
    {
        foreach (var file in files)
        {
            await storage.DeleteAsync(file, cancellationToken);
        }
    }

    [LoggerMessage(Level = LogLevel.Information, Message = "Erased the files of {Count} photos of removed content")]
    private partial void LogPurged(int count);
}
