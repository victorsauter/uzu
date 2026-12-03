using Uzu.Api.Common;
using Uzu.Api.Features.Blocks;
using Uzu.Api.Features.Dogs;
using Uzu.Api.Features.Notifications;
using Uzu.Api.Features.Users;
using Uzu.Api.Features.Walks;
using Uzu.Api.Infrastructure.Persistence;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.EntityFrameworkCore;

namespace Uzu.Api.Features.Care;

/// <summary>
/// The rules of care requests that several endpoints share (V2 spec §4.11, ADR 0053): the periods allowed by kind, who sees
/// a request, the locks and their order, and the cancellation of requests and cares with whom it tells.
/// </summary>
/// <remarks>
/// <para>
/// <b>Lock order</b> (spec §4.11, ADR 0037, 0050, 0053): account, care request, dogs, walks. A transaction that writes a row
/// referencing an account (a care, an application, a request) first takes <see cref="LockAccountsForKeyShareAsync"/> on
/// those accounts, so that the implicit foreign-key lock never comes after a care request lock; requests are locked by
/// increasing id (<see cref="LockRequestsAsync"/>); dogs come after. Deleting a dog, deleting an account and suspending an
/// account lock the affected requests before the dog rows, so they cannot deadlock with an acceptance (request, then dogs).
/// </para>
/// </remarks>
public static class CareRules
{
    public static readonly TimeSpan MaxWalkDuration = TimeSpan.FromHours(3);
    public static readonly TimeSpan MaxDayCareDuration = TimeSpan.FromHours(14);
    public const int MinNights = 1;
    public const int MaxNights = 30;
    public const int HorizonMonths = 6;

    /// <summary>Each occurrence of a repeating request lasts less than this, so that two occurrences never overlap.</summary>
    public static readonly TimeSpan RepeatingDurationLimit = TimeSpan.FromDays(7);

    private static readonly TimeZoneInfo Zone = TimeZoneInfo.FindSystemTimeZoneById(WalkSeries.DefaultTimeZone);

    /// <summary>
    /// Why these dates break the rules of the kind (spec §4.11, Paris time), or null when they are allowed: end after start,
    /// start in the future and within 6 months; a walk lasts 3 h at most; day care stays within one local date and 14 h; a
    /// care with nights lasts 1 to 30 nights (local end date minus local start date); a repeating request lasts less than
    /// 7 days, and its last date comes after its start. Answered as 400 <c>care.invalid_period</c>.
    /// </summary>
    public static string? PeriodError(
        CareKind kind, DateTimeOffset startsAt, DateTimeOffset endsAt, bool repeatWeekly, DateTimeOffset? repeatUntil, DateTimeOffset now)
    {
        if (endsAt <= startsAt)
        {
            return "The end must come after the start.";
        }

        if (startsAt <= now)
        {
            return "The start must be in the future.";
        }

        if (startsAt > now.AddMonths(HorizonMonths))
        {
            return $"The start cannot be more than {HorizonMonths} months ahead.";
        }

        var duration = endsAt - startsAt;
        var localStart = DateOnly.FromDateTime(TimeZoneInfo.ConvertTime(startsAt, Zone).DateTime);
        var localEnd = DateOnly.FromDateTime(TimeZoneInfo.ConvertTime(endsAt, Zone).DateTime);
        switch (kind)
        {
            case CareKind.OneOffWalk when duration > MaxWalkDuration:
                return "A walk lasts 3 hours at most.";
            case CareKind.DayCare when localStart != localEnd:
                return "Day care starts and ends on the same day.";
            case CareKind.DayCare when duration > MaxDayCareDuration:
                return "Day care lasts 14 hours at most.";
            case CareKind.OvernightCare when localEnd.DayNumber - localStart.DayNumber is < MinNights or > MaxNights:
                return $"A care with nights lasts {MinNights} to {MaxNights} nights.";
        }

        if (repeatWeekly && duration >= RepeatingDurationLimit)
        {
            return "Each occurrence of a weekly request lasts less than 7 days.";
        }

        if (repeatUntil is { } until && until <= startsAt)
        {
            return "The end of the series must come after the start.";
        }

        return null;
    }

    public static ProblemHttpResult InvalidPeriod(string reason) =>
        Problems.BadRequest(ErrorCodes.CareInvalidPeriod, "The dates do not fit the rules of this kind of request.", reason);

    public static ProblemHttpResult NotFound() => Problems.NotFound(ErrorCodes.CareNotFound, "The care request does not exist.");

    public static ProblemHttpResult Forbidden(string title) => Problems.Forbidden(ErrorCodes.CareForbidden, title);

    /// <summary>
    /// Whether a request still takes applications and acceptances at <paramref name="now"/>: <c>Open</c> and not started.
    /// The job sets <c>Expired</c> later; until then a started request is answered as no longer open.
    /// </summary>
    public static bool IsOpenAt(CareRequest request, DateTimeOffset now) =>
        request.Status == CareRequestStatus.Open && request.StartsAt > now;

    public static ProblemHttpResult NotOpen() => Problems.Conflict(ErrorCodes.CareNotOpen, "The care request is no longer open.");

    /// <summary>
    /// The requests <paramref name="viewerId"/> may see (spec §4.11): never a removed one; always their own while they
    /// still own every dog of it (review: a creator who left or was removed from one of its dogs is an unlinked person for
    /// it), and those of the dogs they own (primary or co-owner: the dogs' other owners see the request in their Agenda); otherwise only
    /// when the creator is neither hidden for them (block in either direction, <see cref="BlockQueries"/>) nor suspended,
    /// and the request is published, or targets them, or they applied to it. Everything else answers 404
    /// <c>care.not_found</c> and is absent from lists.
    /// </summary>
    public static IQueryable<CareRequest> VisibleTo(this IQueryable<CareRequest> requests, UzuDbContext db, Guid viewerId)
    {
        var hidden = BlockQueries.HiddenUserIds(db, viewerId);
        return requests.Where(r => r.RemovedAt == null
            && ((r.CreatedById == viewerId && r.Dogs.All(d => d.Dog.Members.Any(m => m.UserId == viewerId && m.Role == DogMemberRole.Owner)))
                || r.Dogs.Any(d => d.Dog.Members.Any(m => m.UserId == viewerId && m.Role == DogMemberRole.Owner))
                || ((r.CreatedById == null || (!hidden.Contains(r.CreatedById.Value) && r.CreatedBy!.Status == UserStatus.Active))
                    && (r.IsPublished || r.TargetUserId == viewerId || r.Applications.Any(a => a.CarerId == viewerId)))));
    }

    /// <summary>Whether <paramref name="userId"/> owns (primary or co-owner) one of the request's dogs; requires dogs and their members loaded.</summary>
    public static bool OwnsADog(CareRequest request, Guid userId) =>
        request.Dogs.Any(d => DogAccess.CanCreateCareRequest(DogAccess.LinkOf(d.Dog, userId)));

    /// <summary>
    /// Whether <paramref name="userId"/> is the request's creator and still owns (primary or co-owner) every one of its
    /// dogs; requires dogs and their members loaded. Only such a creator edits the request and decides its applications
    /// (review): a creator who left or was removed from one of its dogs is treated as an unlinked person for it.
    /// </summary>
    public static bool IsActiveCreator(CareRequest request, Guid userId) =>
        request.CreatedById == userId && request.Dogs.All(d => DogAccess.CanCreateCareRequest(DogAccess.LinkOf(d.Dog, userId)));

    /// <summary>The active creator (<see cref="IsActiveCreator"/>), or an owner of one of the dogs: who manages the request (candidates, cancellation).</summary>
    public static bool Manages(CareRequest request, Guid userId) => IsActiveCreator(request, userId) || OwnsADog(request, userId);

    /// <summary>
    /// Loads a request the viewer may see, locked (<c>FOR UPDATE</c>) until the current transaction ends, with its dogs and
    /// their humans; null when it does not exist or is invisible to them. The lock is taken before the visibility is
    /// read, so a removal committed meanwhile is seen.
    /// </summary>
    internal static async Task<CareRequest?> LockVisibleAsync(UzuDbContext db, Guid id, Guid viewerId, CancellationToken cancellationToken)
    {
        var request = (await db.CareRequests.FromSql($"SELECT * FROM care_requests WHERE id = {id} FOR UPDATE").ToListAsync(cancellationToken))
            .SingleOrDefault();
        if (request is null || !await db.CareRequests.VisibleTo(db, viewerId).AnyAsync(r => r.Id == id, cancellationToken))
        {
            return null;
        }

        await db.Entry(request).Collection(r => r.Dogs).Query().Include(d => d.Dog).ThenInclude(d => d.Members).LoadAsync(cancellationToken);
        return request;
    }

    /// <summary>Loads a request the viewer may see, with its dogs and their humans, without lock; null when invisible.</summary>
    internal static Task<CareRequest?> FindVisibleAsync(UzuDbContext db, Guid id, Guid viewerId, CancellationToken cancellationToken) =>
        db.CareRequests.AsNoTracking()
            .VisibleTo(db, viewerId)
            .Include(r => r.Dogs).ThenInclude(d => d.Dog).ThenInclude(d => d.Members)
            .AsSplitQuery()
            .SingleOrDefaultAsync(r => r.Id == id, cancellationToken);

    /// <summary>
    /// Takes <c>FOR KEY SHARE</c> on these accounts, by increasing id: the lock a foreign key to them takes anyway, taken
    /// first so that it respects the lock order (an account deletion holding the account row then waits for us, or we wait
    /// for it while holding nothing else).
    /// </summary>
    internal static Task LockAccountsForKeyShareAsync(UzuDbContext db, IEnumerable<Guid> userIds, CancellationToken cancellationToken)
    {
        var ids = userIds.Distinct().Order().ToArray();
        return db.Database
            .SqlQuery<Guid>($"SELECT id AS \"Value\" FROM users WHERE id = ANY({ids}) ORDER BY id FOR KEY SHARE")
            .ToListAsync(cancellationToken);
    }

    /// <summary>Locks these care requests (<c>FOR UPDATE</c>) by increasing id, until the current transaction ends.</summary>
    internal static Task LockRequestsAsync(UzuDbContext db, IEnumerable<Guid> requestIds, CancellationToken cancellationToken)
    {
        var ids = requestIds.Distinct().Order().ToArray();
        return ids.Length == 0
            ? Task.CompletedTask
            : db.Database
                .SqlQuery<Guid>($"SELECT id AS \"Value\" FROM care_requests WHERE id = ANY({ids}) ORDER BY id FOR UPDATE")
                .ToListAsync(cancellationToken);
    }

    /// <summary>The requests that contain one of these dogs: deleting a dog locks them before the dog (lock order).</summary>
    internal static async Task LockRequestsOfDogsAsync(UzuDbContext db, IReadOnlyCollection<Guid> dogIds, CancellationToken cancellationToken)
    {
        if (dogIds.Count == 0)
        {
            return;
        }

        var ids = await db.CareRequestDogs.Where(d => dogIds.Contains(d.DogId)).Select(d => d.CareRequestId).ToListAsync(cancellationToken);
        await LockRequestsAsync(db, ids, cancellationToken);
    }

    /// <summary>
    /// The requests an account suspension or deletion touches, locked before any dog (lock order): the person's open and
    /// confirmed requests, those they applied to or care for, and those of <paramref name="dogIds"/> (the dogs a deletion
    /// may delete).
    /// </summary>
    internal static async Task LockRequestsOfAccountAsync(
        UzuDbContext db, Guid userId, IReadOnlyCollection<Guid> dogIds, CancellationToken cancellationToken)
    {
        var ids = await db.CareRequests
            .Where(r => (r.CreatedById == userId && (r.Status == CareRequestStatus.Open || r.Status == CareRequestStatus.Confirmed))
                || r.Applications.Any(a => a.CarerId == userId)
                || r.Cares.Any(c => c.CarerId == userId && c.Status == CareStatus.Scheduled)
                || r.Dogs.Any(d => dogIds.Contains(d.DogId)))
            .Select(r => r.Id)
            .ToListAsync(cancellationToken);
        await LockRequestsAsync(db, ids, cancellationToken);
    }

    /// <summary>
    /// The <c>Open</c> requests <paramref name="userId"/> created that include <paramref name="dogId"/>, locked: called when
    /// they leave the dog or are removed from it, after their account is locked (<c>FOR UPDATE</c>, so that they cannot
    /// create another one meanwhile) and before the dog row (lock order). Returns their ids, for
    /// <see cref="CancelOpenRequestsOfLockedAsync"/> once the link is gone.
    /// </summary>
    internal static async Task<List<Guid>> LockOpenRequestsOfCreatorAsync(UzuDbContext db, Guid userId, Guid dogId, CancellationToken cancellationToken)
    {
        var ids = await db.CareRequests
            .Where(r => r.CreatedById == userId && r.Status == CareRequestStatus.Open && r.Dogs.Any(d => d.DogId == dogId))
            .Select(r => r.Id)
            .ToListAsync(cancellationToken);
        await LockRequestsAsync(db, ids, cancellationToken);
        return ids;
    }

    /// <summary>
    /// Cancels, like <see cref="CancelLockedRequestsAsync"/>, those of these locked requests that are still <c>Open</c>:
    /// a creator who no longer owns one of the dogs cannot manage them any more (review). <c>Confirmed</c> requests stay;
    /// the remaining owners can still cancel them.
    /// </summary>
    internal static async Task<List<NotificationRequest>> CancelOpenRequestsOfLockedAsync(
        UzuDbContext db, IReadOnlyCollection<Guid> requestIds, Guid actorId, DateTimeOffset now, CancellationToken cancellationToken)
    {
        if (requestIds.Count == 0)
        {
            return [];
        }

        var open = await db.CareRequests
            .Where(r => requestIds.Contains(r.Id) && r.Status == CareRequestStatus.Open)
            .Select(r => r.Id)
            .ToListAsync(cancellationToken);
        return await CancelLockedRequestsAsync(db, open, actorId, now, cancellationToken);
    }

    /// <summary>A care is upcoming while it is <c>Scheduled</c> and not over (an ongoing care included).</summary>
    internal static IQueryable<Care> Upcoming(this IQueryable<Care> cares, DateTimeOffset now) =>
        cares.Where(c => c.Status == CareStatus.Scheduled && c.EndsAt > now);

    /// <summary>
    /// Cancels, among requests the caller has locked, those still <c>Open</c> or <c>Confirmed</c> (spec §4.11, §4.16):
    /// their pending applications become <c>Declined</c> and their upcoming cares <c>Cancelled</c> (by
    /// <paramref name="actorId"/>), with the registrations their one-off carers made (task 51). Returns one <c>care_request_cancelled</c> per request, to its pending candidates and the
    /// carers of its cancelled cares, to enqueue after the commit.
    /// </summary>
    internal static async Task<List<NotificationRequest>> CancelLockedRequestsAsync(
        UzuDbContext db, IReadOnlyCollection<Guid> requestIds, Guid? actorId, DateTimeOffset now, CancellationToken cancellationToken)
    {
        var requests = await db.CareRequests.AsNoTracking()
            .Where(r => requestIds.Contains(r.Id) && (r.Status == CareRequestStatus.Open || r.Status == CareRequestStatus.Confirmed))
            .Select(r => new { r.Id, r.Kind, r.StartsAt })
            .ToListAsync(cancellationToken);
        if (requests.Count == 0)
        {
            return [];
        }

        var ids = requests.Select(r => r.Id).ToList();
        var candidates = await db.CareApplications
            .Where(a => ids.Contains(a.CareRequestId) && a.Status == CareApplicationStatus.Pending)
            .Select(a => new { a.CareRequestId, UserId = a.CarerId })
            .ToListAsync(cancellationToken);
        var upcoming = await db.Cares.Upcoming(now)
            .Where(c => ids.Contains(c.CareRequestId))
            .Select(c => new { c.Id, c.CareRequestId, c.CarerId })
            .ToListAsync(cancellationToken);
        var carers = upcoming.Where(c => c.CarerId != null).Select(c => new { c.CareRequestId, UserId = c.CarerId!.Value }).ToList();

        await db.CareRequests.Where(r => ids.Contains(r.Id))
            .ExecuteUpdateAsync(s => s.SetProperty(r => r.Status, CareRequestStatus.Cancelled), cancellationToken);
        await db.CareApplications.Where(a => ids.Contains(a.CareRequestId) && a.Status == CareApplicationStatus.Pending)
            .ExecuteUpdateAsync(s => s.SetProperty(a => a.Status, CareApplicationStatus.Declined), cancellationToken);
        await db.Cares.Upcoming(now).Where(c => ids.Contains(c.CareRequestId))
            .ExecuteUpdateAsync(s => s.SetProperty(c => c.Status, CareStatus.Cancelled).SetProperty(c => c.CancelledById, actorId), cancellationToken);
        await CareCancellation.CancelOneOffRegistrationsAsync(db, upcoming.Select(c => c.Id).ToList(), now, cancellationToken);

        var recipients = candidates.Concat(carers).ToLookup(x => x.CareRequestId, x => x.UserId);
        return requests
            .Where(r => recipients[r.Id].Any())
            .Select(r => new NotificationRequest(
                NotificationType.CareRequestCancelled,
                NotificationSubject.ForCareRequest(r.Id, r.Kind, r.StartsAt),
                actorId,
                recipients[r.Id].Distinct().ToList()))
            .ToList();
    }

    /// <summary>
    /// What a block does to care between the two people (review; called in the block's transaction, after the pair lock on
    /// both accounts, so in the lock order: account, care requests, then cares and registrations). Blocking ends the care
    /// relationship: pending applications between them (one the creator, the other the candidate, invitations included) are
    /// closed without notification, <c>Withdrawn</c> when the candidate is the blocker, <c>Declined</c> otherwise; their
    /// upcoming cares (one the creator, the other the carer) are cancelled by the blocker as <c>POST /cares/{id}/cancel</c>
    /// does (one-off registrations cancelled, requests settled), with the ordinary <c>care_cancelled</c>; an <c>Open</c>
    /// request targeted at the other person loses its target, and is cancelled if it is not published either. Returns the
    /// notifications to enqueue after the commit. Unblocking restores nothing.
    /// </summary>
    internal static async Task<List<NotificationRequest>> EndCareBetweenAsync(
        UzuDbContext db, Guid blockerId, Guid blockedId, DateTimeOffset now, CancellationToken cancellationToken)
    {
        Guid[] pair = [blockerId, blockedId];
        var requestIds = await db.CareRequests
            .Where(r => r.CreatedById != null && pair.Contains(r.CreatedById.Value)
                && (r.Applications.Any(a => a.Status == CareApplicationStatus.Pending && pair.Contains(a.CarerId) && a.CarerId != r.CreatedById)
                    || r.Cares.Any(c => c.Status == CareStatus.Scheduled && c.EndsAt > now && c.CarerId != null && pair.Contains(c.CarerId.Value) && c.CarerId != r.CreatedById)
                    || (r.Status == CareRequestStatus.Open && r.TargetUserId != null && pair.Contains(r.TargetUserId.Value) && r.TargetUserId != r.CreatedById)))
            .Select(r => r.Id)
            .ToListAsync(cancellationToken);
        if (requestIds.Count == 0)
        {
            return [];
        }

        // Read again under the locks: an acceptance or a cancellation may have happened meanwhile.
        await LockRequestsAsync(db, requestIds, cancellationToken);
        var between = db.CareRequests.Where(r => requestIds.Contains(r.Id) && r.CreatedById != null && pair.Contains(r.CreatedById.Value));

        await db.CareApplications
            .Where(a => a.Status == CareApplicationStatus.Pending && a.CarerId == blockerId && between.Any(r => r.Id == a.CareRequestId && r.CreatedById == blockedId))
            .ExecuteUpdateAsync(s => s.SetProperty(a => a.Status, CareApplicationStatus.Withdrawn), cancellationToken);
        await db.CareApplications
            .Where(a => a.Status == CareApplicationStatus.Pending && a.CarerId == blockedId && between.Any(r => r.Id == a.CareRequestId && r.CreatedById == blockerId))
            .ExecuteUpdateAsync(s => s.SetProperty(a => a.Status, CareApplicationStatus.Declined), cancellationToken);

        var cares = await db.Cares.AsNoTracking().Upcoming(now)
            .Where(c => c.CarerId != null && pair.Contains(c.CarerId.Value) && between.Any(r => r.Id == c.CareRequestId && r.CreatedById != c.CarerId))
            .Include(c => c.CareRequest).ThenInclude(r => r.Dogs).ThenInclude(d => d.Dog).ThenInclude(d => d.Members)
            .AsSplitQuery()
            .ToListAsync(cancellationToken);
        var careIds = cares.Select(c => c.Id).ToList();
        if (careIds.Count > 0)
        {
            await db.Cares.Where(c => careIds.Contains(c.Id))
                .ExecuteUpdateAsync(s => s.SetProperty(c => c.Status, CareStatus.Cancelled).SetProperty(c => c.CancelledById, blockerId), cancellationToken);
            await CareCancellation.CancelOneOffRegistrationsAsync(db, careIds, now, cancellationToken);
            await CareCancellation.SettleLockedRequestsAsync(db, cares.Select(c => c.CareRequestId).Distinct().ToList(), now, cancellationToken);
        }

        var told = cares
            .Select(c => CareCancellation.Cancelled(c, c.CareRequest.Kind, blockerId, CareCancellation.OtherParty(c, c.CareRequest, blockerId)))
            .ToList();

        // A request targeted at the other person is no longer theirs; left neither targeted nor published, it is cancelled.
        var targeted = between.Where(r => r.Status == CareRequestStatus.Open && r.TargetUserId != null && pair.Contains(r.TargetUserId.Value) && r.TargetUserId != r.CreatedById);
        var unpublished = await targeted.Where(r => !r.IsPublished).Select(r => r.Id).ToListAsync(cancellationToken);
        await targeted.ExecuteUpdateAsync(s => s.SetProperty(r => r.TargetUserId, (Guid?)null), cancellationToken);
        told.AddRange(await CancelLockedRequestsAsync(db, unpublished, blockerId, now, cancellationToken));
        return told;
    }

    /// <summary>
    /// Cancels the upcoming cares of a carer whose account is suspended or deleted (spec §4.16; the caller has locked their
    /// requests): each becomes <c>Cancelled</c> by <paramref name="cancelledById"/> (null on deletion). Returns one
    /// <c>care_cancelled</c> per care, to the request's creator and the owners of its dogs, to enqueue after the commit.
    /// The registrations the carer made for those dogs as one-off carer are cancelled too, and the requests are settled
    /// (<see cref="CareCancellation.SettleLockedRequestsAsync"/>): their series cannot go on without this carer.
    /// </summary>
    internal static async Task<List<NotificationRequest>> CancelUpcomingCaresOfCarerAsync(
        UzuDbContext db, Guid carerId, Guid? cancelledById, DateTimeOffset now, CancellationToken cancellationToken)
    {
        var cares = await db.Cares.AsNoTracking().Upcoming(now)
            .Where(c => c.CarerId == carerId)
            .Select(c => new
            {
                c.Id,
                c.CareRequestId,
                c.CareRequest.Kind,
                c.StartsAt,
                c.CareRequest.CreatedById,
                Owners = c.CareRequest.Dogs.SelectMany(d => d.Dog.Members).Where(m => m.Role == DogMemberRole.Owner).Select(m => m.UserId).ToList(),
            })
            .ToListAsync(cancellationToken);
        if (cares.Count == 0)
        {
            return [];
        }

        var ids = cares.Select(c => c.Id).ToList();
        await db.Cares.Where(c => ids.Contains(c.Id))
            .ExecuteUpdateAsync(s => s.SetProperty(c => c.Status, CareStatus.Cancelled).SetProperty(c => c.CancelledById, cancelledById), cancellationToken);
        await CareCancellation.CancelOneOffRegistrationsAsync(db, ids, now, cancellationToken);
        await CareCancellation.SettleLockedRequestsAsync(
            db, cares.Select(c => c.CareRequestId).Distinct().ToList(), now, cancellationToken, leavingCarerId: carerId);
        return cares
            .Select(c => new NotificationRequest(
                NotificationType.CareCancelled,
                NotificationSubject.ForCare(c.Id, c.Kind, c.StartsAt),
                carerId,
                c.Owners.Concat(c.CreatedById is { } creatorId ? [creatorId] : []).Distinct().ToList()))
            .ToList();
    }

    /// <summary>
    /// Cancels, like <see cref="CancelLockedRequestsAsync"/>, the <c>Open</c> and <c>Confirmed</c> requests (locked by the
    /// caller) whose dogs are all among <paramref name="dogIds"/>, the dogs about to be deleted (spec §4.9, §4.11): a
    /// request left without any dog is cancelled with its upcoming cares. A request that keeps other dogs is left as it
    /// is: the deleted dog just leaves it (cascade) and its care goes on for the others.
    /// </summary>
    internal static async Task<List<NotificationRequest>> CancelRequestsLeftWithoutDogsAsync(
        UzuDbContext db, IReadOnlyCollection<Guid> dogIds, Guid? actorId, DateTimeOffset now, CancellationToken cancellationToken)
    {
        if (dogIds.Count == 0)
        {
            return [];
        }

        var requestIds = await db.CareRequests
            .Where(r => (r.Status == CareRequestStatus.Open || r.Status == CareRequestStatus.Confirmed)
                && r.Dogs.Any(d => dogIds.Contains(d.DogId))
                && r.Dogs.All(d => dogIds.Contains(d.DogId)))
            .Select(r => r.Id)
            .ToListAsync(cancellationToken);
        return await CancelLockedRequestsAsync(db, requestIds, actorId, now, cancellationToken);
    }
}
