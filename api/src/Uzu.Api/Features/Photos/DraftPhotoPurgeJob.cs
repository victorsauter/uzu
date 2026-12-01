using Uzu.Api.Infrastructure.Persistence;
using Uzu.Api.Infrastructure.Storage;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;

namespace Uzu.Api.Features.Photos;

/// <summary>
/// Deletes the drafts older than <see cref="PhotoProcessingOptions.DraftLifetime"/>, row and files (spec §4.1,
/// ADR 0046). Called periodically by <see cref="Infrastructure.Jobs.BackgroundJobsService"/>; tests call it with a
/// controlled clock.
/// </summary>
/// <remarks>
/// Works in batches. Each batch locks its candidates with <c>FOR UPDATE SKIP LOCKED</c>, so concurrent runs share
/// the work and a draft being deleted or attached by its uploader is left alone; it then reads the locked rows again
/// through <see cref="PhotoQueries.Drafts"/>, so that a photo attached just before is never purged, deletes them and
/// commits. Files are erased only after the commit; erasing a file twice is harmless.
/// </remarks>
public sealed partial class DraftPhotoPurgeJob(
    UzuDbContext db,
    IPhotoStorage storage,
    TimeProvider timeProvider,
    IOptions<PhotoProcessingOptions> options,
    ILogger<DraftPhotoPurgeJob> logger)
{
    public const int BatchSize = 200;

    /// <summary>Deletes the expired drafts; returns how many were deleted.</summary>
    public async Task<int> RunAsync(CancellationToken cancellationToken)
    {
        var before = timeProvider.GetUtcNow() - options.Value.DraftLifetime;
        var deleted = 0;
        while (true)
        {
            var candidates = await db.Photos.Drafts()
                .Where(p => p.CreatedAt < before)
                .OrderBy(p => p.CreatedAt)
                .Select(p => p.Id)
                .Take(BatchSize)
                .ToArrayAsync(cancellationToken);
            if (candidates.Length == 0)
            {
                break;
            }

            List<(string FileName, string ThumbnailFileName)> files;
            await using (var transaction = await db.Database.BeginTransactionAsync(cancellationToken))
            {
                var locked = await db.Database
                    .SqlQuery<Guid>($"SELECT id AS \"Value\" FROM photos WHERE id = ANY({candidates}) FOR UPDATE SKIP LOCKED")
                    .ToArrayAsync(cancellationToken);
                var expired = db.Photos.Drafts().Where(p => locked.Contains(p.Id) && p.CreatedAt < before);
                files = (await expired.Select(p => new { p.FileName, p.ThumbnailFileName }).ToListAsync(cancellationToken))
                    .Select(p => (p.FileName, p.ThumbnailFileName))
                    .ToList();
                await expired.ExecuteDeleteAsync(cancellationToken);
                await transaction.CommitAsync(cancellationToken);
            }

            foreach (var (fileName, thumbnailFileName) in files)
            {
                await storage.DeleteAsync(fileName, cancellationToken);
                await storage.DeleteAsync(thumbnailFileName, cancellationToken);
            }

            deleted += files.Count;

            // Every candidate was locked by someone else (another run, an uploader): leave them to that run.
            if (files.Count == 0 || candidates.Length < BatchSize)
            {
                break;
            }
        }

        if (deleted > 0)
        {
            LogPurged(deleted);
        }

        return deleted;
    }

    [LoggerMessage(Level = LogLevel.Information, Message = "Purged {Count} photo drafts older than their lifetime")]
    private partial void LogPurged(int count);
}
