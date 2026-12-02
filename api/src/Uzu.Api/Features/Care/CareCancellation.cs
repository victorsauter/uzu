using Uzu.Api.Features.Dogs;
using Uzu.Api.Features.Notifications;
using Uzu.Api.Features.Users;
using Uzu.Api.Features.Walks;
using Uzu.Api.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;

namespace Uzu.Api.Features.Care;

/// <summary>
/// What happens around the end of a care that does not end normally (V2 spec §4.11, ADR 0053): cancelling one care, the
/// registrations its one-off carer made, and what a confirmed request becomes once none of its cares is left to happen.
/// </summary>
/// <remarks>
/// <para>
/// <b>What a request becomes.</b> A <c>Confirmed</c> request is <i>settled</i> once it has no <c>Scheduled</c> care left
/// and no next occurrence will follow (not weekly, series stopped, <c>repeatUntil</c> reached, or the carer's account no
/// longer active): it becomes <c>Completed</c> if at least one of its cares was completed (reviews need one, task 52),
/// otherwise <c>Cancelled</c>. So cancelling the only care of a one-off request cancels the request; cancelling one
/// occurrence of a series that goes on leaves it <c>Confirmed</c>, and the scheduled job creates the next occurrence at
/// the cancelled one's start (cancelling one occurrence does not stop the series).
/// </para>
/// <para>
/// <b>Locks.</b> Every caller holds the request row (<c>FOR UPDATE</c>, after the accounts, lock order of
/// <see cref="CareRules"/>) before it writes a care. A registration by a one-off carer share-locks the care that gives
/// the right (<c>DogAccess.RegistrableAmongAsync</c>), so a cancellation either commits first (the right is gone) or
/// waits for the registration and then cancels it here.
/// </para>
/// </remarks>
internal static class CareCancellation
{
    /// <summary>
    /// Cancels the upcoming registrations (walk not started, <c>Pending</c> or <c>Accepted</c>) that the carer of each of
    /// <paramref name="careIds"/> made as one-off carer (<see cref="BroughtAs.OneOffCarer"/>) for the dogs of its request,
    /// for walks starting within that care (spec §4.10, §4.11). The organizers are not told, as when a dog is deleted.
    /// </summary>
    public static Task<int> CancelOneOffRegistrationsAsync(
        UzuDbContext db, IReadOnlyCollection<Guid> careIds, DateTimeOffset now, CancellationToken cancellationToken) =>
        careIds.Count == 0
            ? Task.FromResult(0)
            : db.Registrations
                .Where(r => r.BroughtAs == BroughtAs.OneOffCarer
                    && (r.Status == RegistrationStatus.Pending || r.Status == RegistrationStatus.Accepted)
                    && r.DogId != null
                    && r.Walk.StartsAt > now
                    && db.Cares.Any(c => careIds.Contains(c.Id)
                        && c.CarerId == r.UserId
                        && c.StartsAt <= r.Walk.StartsAt
                        && c.EndsAt >= r.Walk.StartsAt
                        && c.CareRequest.Dogs.Any(d => d.DogId == r.DogId)))
                .ExecuteUpdateAsync(s => s.SetProperty(r => r.Status, RegistrationStatus.Cancelled), cancellationToken);

    /// <summary>
    /// Settles, among requests the caller has locked, the <c>Confirmed</c> ones that have no <c>Scheduled</c> care left
    /// and no next occurrence to come (see the remarks of the class). <paramref name="leavingCarerId"/> is a carer whose
    /// account is being suspended or deleted in this transaction: their series cannot go on. Returns how many were settled.
    /// </summary>
    public static async Task<int> SettleLockedRequestsAsync(
        UzuDbContext db, IReadOnlyCollection<Guid> requestIds, DateTimeOffset now, CancellationToken cancellationToken, Guid? leavingCarerId = null)
    {
        if (requestIds.Count == 0)
        {
            return 0;
        }

        var candidates = await db.CareRequests.AsNoTracking()
            .Where(r => requestIds.Contains(r.Id)
                && r.Status == CareRequestStatus.Confirmed
                && !r.Cares.Any(c => c.Status == CareStatus.Scheduled))
            .Select(r => new
            {
                r.Id,
                r.RepeatWeekly,
                r.SeriesStoppedAt,
                r.RepeatUntil,
                AnyCompleted = r.Cares.Any(c => c.Status == CareStatus.Completed),
                Latest = r.Cares
                    .OrderByDescending(c => c.StartsAt).ThenByDescending(c => c.Id)
                    .Select(c => new { c.StartsAt, c.EndsAt, c.CarerId, CarerActive = c.Carer != null && c.Carer.Status == UserStatus.Active })
                    .FirstOrDefault(),
            })
            .ToListAsync(cancellationToken);

        var settled = 0;
        foreach (var request in candidates)
        {
            var goesOn = request.Latest is { } latest
                && CareSeries.NextOccurrence(
                    request.RepeatWeekly,
                    request.SeriesStoppedAt,
                    request.RepeatUntil,
                    latest.StartsAt,
                    latest.EndsAt,
                    latest.CarerActive && latest.CarerId != leavingCarerId,
                    now) is not null;
            if (goesOn)
            {
                continue;
            }

            var status = request.AnyCompleted ? CareRequestStatus.Completed : CareRequestStatus.Cancelled;
            settled += await db.CareRequests
                .Where(r => r.Id == request.Id && r.Status == CareRequestStatus.Confirmed)
                .ExecuteUpdateAsync(s => s.SetProperty(r => r.Status, status), cancellationToken);
        }

        return settled;
    }

    /// <summary>
    /// Who is told that <paramref name="actorId"/> cancelled a care (<c>care_cancelled</c>, spec §4.15): the other party.
    /// The carer cancelling tells the request's creator and the owners (primary and co-owners) of its dogs; the creator or
    /// an owner cancelling tells the carer.
    /// </summary>
    public static List<Guid> OtherParty(Care care, CareRequest request, Guid actorId)
    {
        if (care.CarerId == actorId)
        {
            return request.Dogs
                .SelectMany(d => d.Dog.Members)
                .Where(m => m.Role == DogMemberRole.Owner)
                .Select(m => m.UserId)
                .Concat(request.CreatedById is { } creatorId ? [creatorId] : [])
                .Distinct()
                .ToList();
        }

        return care.CarerId is { } carerId ? [carerId] : [];
    }

    /// <summary>The notification of a cancelled care, from <paramref name="actorId"/> to <paramref name="recipients"/>.</summary>
    public static NotificationRequest Cancelled(Care care, CareKind kind, Guid? actorId, IReadOnlyCollection<Guid> recipients) =>
        new(NotificationType.CareCancelled, NotificationSubject.ForCare(care.Id, kind, care.StartsAt), actorId, recipients);
}
