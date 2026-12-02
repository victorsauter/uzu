using Uzu.Api.Features.Blocks;
using Uzu.Api.Features.Messages;
using Uzu.Api.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;

namespace Uzu.Api.Features.Reports;

/// <summary>
/// A message, reportable by the members of its thread (spec §4.3): in lot 1, a walk's organizer and the owners of
/// its accepted dogs (V1 spec §4.4), unless its author is hidden for them; task 56 moves this rule to conversations. A removed message stays in the thread,
/// without text or author (<see cref="MessageResponse"/>). Messages have no files: never purged.
/// </summary>
public sealed class MessageReportableContent : IReportableContent
{
    public ReportContentKind Kind => ReportContentKind.Message;

    public async Task<IReadOnlyDictionary<Guid, ReportableItem>> FindAsync(
        UzuDbContext db, IReadOnlyCollection<Guid> ids, CancellationToken cancellationToken) =>
        await db.Messages.AsNoTracking()
            .Where(m => ids.Contains(m.Id))
            .Select(m => new { m.Id, m.AuthorId, m.Text, m.RemovedAt })
            .ToDictionaryAsync(
                m => m.Id,
                m => new ReportableItem(m.AuthorId, m.Text, m.Text, [], m.RemovedAt),
                cancellationToken);

    public async Task<bool> CanReadAsync(UzuDbContext db, Guid id, Guid readerId, CancellationToken cancellationToken)
    {
        // A message of a hidden author is shown masked, so it cannot be read: not reportable (spec §4.3, §4.4).
        var walkId = await db.Messages
            .Where(m => m.Id == id && m.RemovedAt == null)
            .WhereNotHidden(db, readerId, m => m.AuthorId)
            .Select(m => (Guid?)m.WalkId)
            .SingleOrDefaultAsync(cancellationToken);
        return walkId is { } thread && await MessageEndpoints.IsThreadMemberAsync(db, thread, readerId, cancellationToken);
    }

    public async Task<bool> RemoveAsync(UzuDbContext db, Guid id, DateTimeOffset now, CancellationToken cancellationToken) =>
        // Conditional: of two removals at the same time, only one changes the row (and notifies).
        await db.Messages
            .Where(m => m.Id == id && m.RemovedAt == null)
            .ExecuteUpdateAsync(s => s.SetProperty(m => m.RemovedAt, now), cancellationToken) == 1;

    public async Task<bool> RestoreAsync(UzuDbContext db, Guid id, CancellationToken cancellationToken) =>
        await db.Messages
            .Where(m => m.Id == id && m.RemovedAt != null)
            .ExecuteUpdateAsync(s => s.SetProperty(m => m.RemovedAt, (DateTimeOffset?)null), cancellationToken) == 1;
}
