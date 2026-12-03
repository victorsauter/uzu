using Uzu.Api.Features.Blocks;
using Uzu.Api.Features.Reports;
using Uzu.Api.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;

namespace Uzu.Api.Features.Care;

/// <summary>
/// A published review, reportable by any member who can read it (V2 spec §4.3, ADR 0049): <see cref="CareReviews.VisibleTo"/>
/// (published, not removed, author neither suspended nor hidden for the reporter) about someone who is not hidden for them.
/// A review that is still private (double blind) is not readable, so not reportable: 404 <c>review.not_found</c>. The copy is
/// its text; its author is its author. Removal hides it at once from every reader (it leaves
/// <see cref="CareReviews.VisibleTo"/>, so the list and the summaries); restoring brings it back. No files: never purged.
/// </summary>
public sealed class CareReviewReportableContent : IReportableContent
{
    public ReportContentKind Kind => ReportContentKind.Review;

    public async Task<IReadOnlyDictionary<Guid, ReportableItem>> FindAsync(
        UzuDbContext db, IReadOnlyCollection<Guid> ids, CancellationToken cancellationToken) =>
        await db.CareReviews.AsNoTracking()
            .Where(r => ids.Contains(r.Id))
            .Select(r => new { r.Id, r.AuthorId, r.Text, r.RemovedAt })
            .ToDictionaryAsync(
                r => r.Id,
                r => new ReportableItem(r.AuthorId, r.Text, r.Text, [], r.RemovedAt),
                cancellationToken);

    public Task<bool> CanReadAsync(UzuDbContext db, Guid id, Guid readerId, CancellationToken cancellationToken)
    {
        var hidden = BlockQueries.HiddenUserIds(db, readerId);
        return CareReviews.VisibleTo(db, readerId)
            .AnyAsync(r => r.Id == id && !hidden.Contains(r.SubjectUserId), cancellationToken);
    }

    public async Task<bool> RemoveAsync(UzuDbContext db, Guid id, DateTimeOffset now, CancellationToken cancellationToken) =>
        // Conditional: of two removals at the same time, only one changes the row (and notifies).
        await db.CareReviews
            .Where(r => r.Id == id && r.RemovedAt == null)
            .ExecuteUpdateAsync(s => s.SetProperty(r => r.RemovedAt, now), cancellationToken) == 1;

    public async Task<bool> RestoreAsync(UzuDbContext db, Guid id, CancellationToken cancellationToken) =>
        await db.CareReviews
            .Where(r => r.Id == id && r.RemovedAt != null)
            .ExecuteUpdateAsync(s => s.SetProperty(r => r.RemovedAt, (DateTimeOffset?)null), cancellationToken) == 1;
}
