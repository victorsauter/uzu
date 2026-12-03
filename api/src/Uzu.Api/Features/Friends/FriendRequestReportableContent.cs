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
/// Only a <c>Pending</c> request is content of this kind: once accepted, its message lives in the direct conversation
/// and is reported as a <c>Message</c>; reporting, removing or restoring it through the request then answers like
/// content that no longer exists. Removal takes the pair lock, as an acceptance does, so the two are mutually exclusive:
/// a message removed first is not copied, and a removal that comes after the acceptance changes nothing.
/// </summary>
public sealed class FriendRequestReportableContent : IReportableContent
{
    public ReportContentKind Kind => ReportContentKind.FriendRequest;

    public async Task<IReadOnlyDictionary<Guid, ReportableItem>> FindAsync(
        UzuDbContext db, IReadOnlyCollection<Guid> ids, CancellationToken cancellationToken) =>
        await db.Friendships.AsNoTracking()
            .Where(f => ids.Contains(f.Id) && f.Message != null && f.Status == FriendshipStatus.Pending)
            .Select(f => new { f.Id, f.RequesterId, f.Message, f.MessageRemovedAt })
            .ToDictionaryAsync(
                f => f.Id,
                f => new ReportableItem(f.RequesterId, f.Message!, f.Message, [], f.MessageRemovedAt),
                cancellationToken);

    public Task<bool> CanReadAsync(UzuDbContext db, Guid id, Guid readerId, CancellationToken cancellationToken) =>
        // Its addressee only, while the request is pending and its message there, and unless the requester is hidden for them.
        db.Friendships
            .Where(f => f.Id == id && f.AddresseeId == readerId && f.Status == FriendshipStatus.Pending && f.Message != null && f.MessageRemovedAt == null)
            .WhereNotHidden(db, readerId, f => f.RequesterId)
            .AnyAsync(cancellationToken);

    public async Task<bool> RemoveAsync(UzuDbContext db, Guid id, DateTimeOffset now, CancellationToken cancellationToken)
    {
        // Under the pair lock, like an acceptance: an acceptance that committed first is seen (the request is no longer
        // pending, so nothing changes and nobody is told), one that comes after finds the message removed and copies nothing.
        // Conditional: of two removals at the same time, only one changes the row (and notifies).
        var pair = await db.Friendships.AsNoTracking()
            .Where(f => f.Id == id)
            .Select(f => new { f.RequesterId, f.AddresseeId })
            .SingleOrDefaultAsync(cancellationToken);
        if (pair is null)
        {
            return false;
        }

        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
        await FriendshipWrites.LockPairAsync(db, pair.RequesterId, pair.AddresseeId, cancellationToken);
        var removed = await db.Friendships
            .Where(f => f.Id == id && f.Status == FriendshipStatus.Pending && f.Message != null && f.MessageRemovedAt == null)
            .ExecuteUpdateAsync(s => s.SetProperty(f => f.MessageRemovedAt, now), cancellationToken) == 1;
        await transaction.CommitAsync(cancellationToken);
        return removed;
    }

    public async Task<bool> RestoreAsync(UzuDbContext db, Guid id, CancellationToken cancellationToken) =>
        await db.Friendships
            .Where(f => f.Id == id && f.Status == FriendshipStatus.Pending && f.MessageRemovedAt != null)
            .ExecuteUpdateAsync(s => s.SetProperty(f => f.MessageRemovedAt, (DateTimeOffset?)null), cancellationToken) == 1;
}
