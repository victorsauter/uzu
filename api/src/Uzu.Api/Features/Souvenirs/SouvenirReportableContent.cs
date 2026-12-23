using Uzu.Api.Features.Photos;
using Uzu.Api.Features.Reports;
using Uzu.Api.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;

namespace Uzu.Api.Features.Souvenirs;

/// <summary>
/// A souvenir, text and photos, reportable by its readers (V2 spec §4.3, ADR 0049): <see cref="SouvenirQueries.CanReadAsync"/>.
/// The copy is the text followed by the file names of its photos. Removal hides it at once from every reader (it
/// leaves <see cref="SouvenirQueries.VisibleTo"/>, so every list, gallery and lookup); restoring brings it back unless
/// the files of one of its photos still part of it were erased (<see cref="Photo.PurgedAt"/>, set by
/// <see cref="RemovedContentPurgeJob"/>; a photo removed on its own and purged stays removed).
/// A souvenir deleted by its author no longer exists: its reports keep their copy and answer 409 <c>report.no_content</c>.
/// </summary>
public sealed class SouvenirReportableContent : IReportableContent
{
    public ReportContentKind Kind => ReportContentKind.Souvenir;

    public async Task<IReadOnlyDictionary<Guid, ReportableItem>> FindAsync(
        UzuDbContext db, IReadOnlyCollection<Guid> ids, CancellationToken cancellationToken)
    {
        var souvenirs = await db.Souvenirs.AsNoTracking()
            .Where(s => ids.Contains(s.Id))
            .Include(s => s.Photos.OrderBy(p => p.Position))
            .AsSplitQuery()
            .ToListAsync(cancellationToken);
        return souvenirs.ToDictionary(
            s => s.Id,
            s => new ReportableItem(
                s.AuthorId,
                string.Join('\n', s.Photos.SelectMany(p => new[] { p.FileName, p.ThumbnailFileName }).Prepend(s.Text)),
                s.Text,
                s.Photos.Where(p => p.PurgedAt is null).Select(PhotoResponse.From).ToList(),
                s.RemovedAt,
                // Only the photos that are part of its visible content: one removed on its own and purged since stays removed
                // whatever happens to the souvenir.
                s.Photos.Where(p => p.PurgedAt is not null && p.RemovedAt is null).Select(p => p.PurgedAt).Min()));
    }

    public Task<bool> CanReadAsync(UzuDbContext db, Guid id, Guid readerId, CancellationToken cancellationToken) =>
        SouvenirQueries.CanReadAsync(db, id, readerId, cancellationToken);

    public async Task<bool> RemoveAsync(UzuDbContext db, Guid id, DateTimeOffset now, CancellationToken cancellationToken) =>
        // Conditional: of two removals at the same time, only one changes the row (and notifies).
        await db.Souvenirs
            .Where(s => s.Id == id && s.RemovedAt == null)
            .ExecuteUpdateAsync(s => s.SetProperty(x => x.RemovedAt, now), cancellationToken) == 1;

    public async Task<bool> RestoreAsync(UzuDbContext db, Guid id, CancellationToken cancellationToken)
    {
        // The souvenir row is locked first, as the purge of removed files does (RemovedContentPurgeJob): a purge in progress is
        // awaited, then the files are read again by the statement below (a new snapshot), so that restoring either comes before
        // the purge or finds the files erased. A single statement could not see what the purge commits while it waits.
        var own = db.Database.CurrentTransaction is null ? await db.Database.BeginTransactionAsync(cancellationToken) : null;
        try
        {
            await db.Database
                .SqlQuery<Guid>($"SELECT id AS \"Value\" FROM souvenirs WHERE id = {id} FOR UPDATE")
                .ToListAsync(cancellationToken);
            var restored = await db.Souvenirs
                .Where(s => s.Id == id && s.RemovedAt != null && !s.Photos.Any(p => p.PurgedAt != null && p.RemovedAt == null))
                .ExecuteUpdateAsync(s => s.SetProperty(x => x.RemovedAt, (DateTimeOffset?)null), cancellationToken) == 1;
            if (own is not null)
            {
                await own.CommitAsync(cancellationToken);
            }

            return restored;
        }
        finally
        {
            if (own is not null)
            {
                await own.DisposeAsync();
            }
        }
    }
}
