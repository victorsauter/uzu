using Uzu.Api.Features.Blocks;
using Uzu.Api.Features.Reports;
using Uzu.Api.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;

namespace Uzu.Api.Features.Friends;

/// <summary>
/// The message of a friend request, reportable by its addressee (V2 spec §4.3, ADR 0049, ADR 0056). The content id is the
/// <see cref="Friendship"/> id; its author is the requester. Removing it sets <see cref="Friendship.MessageRemovedAt"/>:
/// the request (or the friendship) stays, without its message, since a removal neither creates nor destroys a
/// relationship. A request without message has nothing to report. No files: never purged.
/// </summary>
public sealed class FriendRequestReportableContent : IReportableContent
{
    public ReportContentKind Kind => ReportContentKind.FriendRequest;

    public async Task<IReadOnlyDictionary<Guid, ReportableItem>> FindAsync(
        UzuDbContext db, IReadOnlyCollection<Guid> ids, CancellationToken cancellationToken) =>
        await db.Friendships.AsNoTracking()
            .Where(f => ids.Contains(f.Id) && f.Message != null)
            .Select(f => new { f.Id, f.RequesterId, f.Message, f.MessageRemovedAt })
            .ToDictionaryAsync(
                f => f.Id,
                f => new ReportableItem(f.RequesterId, f.Message!, f.Message, [], f.MessageRemovedAt),
                cancellationToken);

    public Task<bool> CanReadAsync(UzuDbContext db, Guid id, Guid readerId, CancellationToken cancellationToken) =>
        // Its addressee only, while the message is there, and unless the requester is hidden for them.
        db.Friendships
            .Where(f => f.Id == id && f.AddresseeId == readerId && f.Message != null && f.MessageRemovedAt == null)
            .WhereNotHidden(db, readerId, f => f.RequesterId)
            .AnyAsync(cancellationToken);

    public async Task<bool> RemoveAsync(UzuDbContext db, Guid id, DateTimeOffset now, CancellationToken cancellationToken) =>
        // Conditional: of two removals at the same time, only one changes the row (and notifies).
        await db.Friendships
            .Where(f => f.Id == id && f.Message != null && f.MessageRemovedAt == null)
            .ExecuteUpdateAsync(s => s.SetProperty(f => f.MessageRemovedAt, now), cancellationToken) == 1;

    public async Task<bool> RestoreAsync(UzuDbContext db, Guid id, CancellationToken cancellationToken) =>
        await db.Friendships
            .Where(f => f.Id == id && f.MessageRemovedAt != null)
            .ExecuteUpdateAsync(s => s.SetProperty(f => f.MessageRemovedAt, (DateTimeOffset?)null), cancellationToken) == 1;
}
