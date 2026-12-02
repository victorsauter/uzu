using Uzu.Api.Features.Reports;
using Uzu.Api.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;

namespace Uzu.Api.Features.Souvenirs;

/// <summary>
/// A comment on a souvenir, reportable by the readers of its souvenir (V2 spec §4.3, ADR 0049): the reporter must be able
/// to read the souvenir and see the comment (<see cref="SouvenirQueries.VisibleTo"/>, <see cref="SouvenirQueries.VisibleComments"/>).
/// The copy is its text. Removal hides it at once from every reader (it leaves <see cref="SouvenirQueries.VisibleComments"/>,
/// so the list and <c>commentCount</c>); restoring brings it back. It has no files, so it is never purged. A comment
/// deleted by its author or with its souvenir no longer exists: its reports keep their copy and answer 409
/// <c>report.no_content</c>.
/// </summary>
public sealed class CommentReportableContent : IReportableContent
{
    public ReportContentKind Kind => ReportContentKind.Comment;

    public async Task<IReadOnlyDictionary<Guid, ReportableItem>> FindAsync(
        UzuDbContext db, IReadOnlyCollection<Guid> ids, CancellationToken cancellationToken) =>
        await db.Comments.AsNoTracking()
            .Where(c => ids.Contains(c.Id))
            .Select(c => new { c.Id, c.AuthorId, c.Text, c.RemovedAt })
            .ToDictionaryAsync(
                c => c.Id,
                c => new ReportableItem(c.AuthorId, c.Text, c.Text, [], c.RemovedAt),
                cancellationToken);

    public Task<bool> CanReadAsync(UzuDbContext db, Guid id, Guid readerId, CancellationToken cancellationToken)
    {
        var souvenirs = SouvenirQueries.VisibleTo(db, readerId);
        return SouvenirQueries.VisibleComments(db, readerId)
            .AnyAsync(c => c.Id == id && souvenirs.Any(s => s.Id == c.SouvenirId), cancellationToken);
    }

    public async Task<bool> RemoveAsync(UzuDbContext db, Guid id, DateTimeOffset now, CancellationToken cancellationToken) =>
        // Conditional: of two removals at the same time, only one changes the row (and notifies).
        await db.Comments
            .Where(c => c.Id == id && c.RemovedAt == null)
            .ExecuteUpdateAsync(s => s.SetProperty(c => c.RemovedAt, now), cancellationToken) == 1;

    public async Task<bool> RestoreAsync(UzuDbContext db, Guid id, CancellationToken cancellationToken) =>
        await db.Comments
            .Where(c => c.Id == id && c.RemovedAt != null)
            .ExecuteUpdateAsync(s => s.SetProperty(c => c.RemovedAt, (DateTimeOffset?)null), cancellationToken) == 1;
}
