using Uzu.Api.Features.Photos;
using Uzu.Api.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;

namespace Uzu.Api.Features.Reports;

/// <summary>
/// A photo (spec §4.3): readable by the readers of its souvenir (task 44), or by everyone for an <c>Approved</c>
/// organisation (task 58). In lot 1 every photo is a draft, which is not published content: nobody can report it
/// yet (404 <c>photo.not_found</c>), and those tasks add their readable case to <see cref="CanReadAsync"/>.
/// Removal, restoration and the erased files (<see cref="Photo.PurgedAt"/>, set by the purge of task 62) already work.
/// </summary>
public sealed class PhotoReportableContent : IReportableContent
{
    public ReportContentKind Kind => ReportContentKind.Photo;

    public async Task<IReadOnlyDictionary<Guid, ReportableItem>> FindAsync(
        UzuDbContext db, IReadOnlyCollection<Guid> ids, CancellationToken cancellationToken)
    {
        var photos = await db.Photos.AsNoTracking().Where(p => ids.Contains(p.Id)).ToListAsync(cancellationToken);
        return photos.ToDictionary(
            p => p.Id,
            p => new ReportableItem(
                p.UploaderId,
                $"{p.FileName}\n{p.ThumbnailFileName}",
                null,
                p.PurgedAt is null ? [PhotoResponse.From(p)] : [],
                p.RemovedAt,
                p.PurgedAt));
    }

    /// <summary>No photo is published in lot 1: drafts are visible to their uploader only.</summary>
    public Task<bool> CanReadAsync(UzuDbContext db, Guid id, Guid readerId, CancellationToken cancellationToken) =>
        Task.FromResult(false);

    public async Task<bool> RemoveAsync(UzuDbContext db, Guid id, DateTimeOffset now, CancellationToken cancellationToken) =>
        await db.Photos
            .Where(p => p.Id == id && p.RemovedAt == null)
            .ExecuteUpdateAsync(s => s.SetProperty(p => p.RemovedAt, now), cancellationToken) == 1;

    public async Task<bool> RestoreAsync(UzuDbContext db, Guid id, CancellationToken cancellationToken) =>
        // Conditional on the files: a purge running at the same time either wins or finds the photo restored.
        await db.Photos
            .Where(p => p.Id == id && p.RemovedAt != null && p.PurgedAt == null)
            .ExecuteUpdateAsync(s => s.SetProperty(p => p.RemovedAt, (DateTimeOffset?)null), cancellationToken) == 1;
}
