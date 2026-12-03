using Uzu.Api.Features.Dogs;
using Uzu.Api.Features.Notifications;
using Uzu.Api.Features.Reports;
using Uzu.Api.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;

namespace Uzu.Api.Features.Care;

/// <summary>
/// A care request, reportable by its readers (V2 spec §4.3, ADR 0049): <see cref="CareRules.VisibleTo"/>. The copy is its
/// note; its author is its creator. Removing it hides it at once from everyone (it leaves <see cref="CareRules.VisibleTo"/>,
/// so every list and lookup); a removed <c>Open</c> request also becomes <c>Cancelled</c>, its pending candidates told
/// (<c>care_request_cancelled</c>). A removed <c>Confirmed</c> request is cancelled too, with its upcoming cares (rights
/// end, the carer's one-off registrations go, the series stops), each party told by the ordinary <c>care_cancelled</c>
/// (the carer, the creator and the owners of the dogs; no actor). Completed cares and their reviews stay. Restoring
/// clears the removal only: a request cancelled by the removal stays cancelled, its cares too.
/// No files: never purged.
/// </summary>
public sealed class CareRequestReportableContent(NotificationQueue notifications) : IReportableContent
{
    public ReportContentKind Kind => ReportContentKind.CareRequest;

    public async Task<IReadOnlyDictionary<Guid, ReportableItem>> FindAsync(
        UzuDbContext db, IReadOnlyCollection<Guid> ids, CancellationToken cancellationToken) =>
        await db.CareRequests.AsNoTracking()
            .Where(r => ids.Contains(r.Id))
            .Select(r => new { r.Id, r.CreatedById, r.Note, r.RemovedAt })
            .ToDictionaryAsync(
                r => r.Id,
                r => new ReportableItem(r.CreatedById, r.Note, r.Note, [], r.RemovedAt),
                cancellationToken);

    public Task<bool> CanReadAsync(UzuDbContext db, Guid id, Guid readerId, CancellationToken cancellationToken) =>
        db.CareRequests.VisibleTo(db, readerId).AnyAsync(r => r.Id == id, cancellationToken);

    public async Task<bool> RemoveAsync(UzuDbContext db, Guid id, DateTimeOffset now, CancellationToken cancellationToken)
    {
        // The request is locked, like for an acceptance: an acceptance at the same time either confirmed it before (it is
        // then only hidden) or finds it cancelled. Conditional: of two removals at the same time, only one changes the row.
        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
        await CareRules.LockRequestsAsync(db, [id], cancellationToken);
        var removed = await db.CareRequests
            .Where(r => r.Id == id && r.RemovedAt == null)
            .ExecuteUpdateAsync(s => s.SetProperty(r => r.RemovedAt, now), cancellationToken) == 1;
        var status = removed
            ? await db.CareRequests.Where(r => r.Id == id).Select(r => (CareRequestStatus?)r.Status).SingleAsync(cancellationToken)
            : null;
        List<NotificationRequest> told = [];
        if (status == CareRequestStatus.Open)
        {
            told = await CareRules.CancelLockedRequestsAsync(db, [id], null, now, cancellationToken);
        }
        else if (status == CareRequestStatus.Confirmed)
        {
            // Its upcoming cares are cancelled with it; each one tells its parties, as a cancelled care does.
            var cares = await db.Cares.AsNoTracking().Upcoming(now)
                .Where(c => c.CareRequestId == id)
                .Select(c => new
                {
                    c.Id,
                    c.CareRequest.Kind,
                    c.StartsAt,
                    c.CarerId,
                    c.CareRequest.CreatedById,
                    Owners = c.CareRequest.Dogs.SelectMany(d => d.Dog.Members).Where(m => m.Role == DogMemberRole.Owner).Select(m => m.UserId).ToList(),
                })
                .ToListAsync(cancellationToken);
            await CareRules.CancelLockedRequestsAsync(db, [id], null, now, cancellationToken);
            told = cares
                .Select(c => new NotificationRequest(
                    NotificationType.CareCancelled,
                    NotificationSubject.ForCare(c.Id, c.Kind, c.StartsAt),
                    null,
                    c.Owners.Concat(new[] { c.CreatedById, c.CarerId }.OfType<Guid>()).Distinct().ToList()))
                .ToList();
        }

        await transaction.CommitAsync(cancellationToken);
        foreach (var notification in told)
        {
            notifications.Enqueue(notification);
        }

        return removed;
    }

    public async Task<bool> RestoreAsync(UzuDbContext db, Guid id, CancellationToken cancellationToken) =>
        await db.CareRequests
            .Where(r => r.Id == id && r.RemovedAt != null)
            .ExecuteUpdateAsync(s => s.SetProperty(r => r.RemovedAt, (DateTimeOffset?)null), cancellationToken) == 1;
}
