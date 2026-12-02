using Uzu.Api.Features.Notifications;
using Uzu.Api.Features.Users;
using Uzu.Api.Features.Walks;
using Uzu.Api.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;

namespace Uzu.Api.Features.Care;

/// <summary>
/// Date arithmetic of weekly care series (V2 spec §4.11, ADR 0053): the logic of <see cref="WeeklyRecurrence"/>, reused
/// as it is. The next occurrence starts seven days (or a whole number of weeks, after a long downtime) after the latest
/// one, at the same local time in Paris, and ends at the same local time as it did, so a care keeps its hours across
/// daylight-saving changes.
/// </summary>
public static class CareSeries
{
    private static readonly TimeZoneInfo Zone = TimeZoneInfo.FindSystemTimeZoneById(WalkSeries.DefaultTimeZone);

    /// <summary>
    /// The occurrence that follows the latest one (<paramref name="latestStartsAt"/>, <paramref name="latestEndsAt"/>):
    /// the first weekly start strictly after <paramref name="now"/> (or after the latest start when it is still ahead),
    /// or null when the series does not go on: not weekly, stopped, that start after <paramref name="repeatUntil"/>, or
    /// the carer no longer active (<paramref name="carerActive"/>).
    /// </summary>
    public static (DateTimeOffset StartsAt, DateTimeOffset EndsAt)? NextOccurrence(
        bool repeatWeekly,
        DateTimeOffset? seriesStoppedAt,
        DateTimeOffset? repeatUntil,
        DateTimeOffset latestStartsAt,
        DateTimeOffset latestEndsAt,
        bool carerActive,
        DateTimeOffset now)
    {
        if (!repeatWeekly || seriesStoppedAt is not null || !carerActive)
        {
            return null;
        }

        var startsAt = WeeklyRecurrence.NextStart(latestStartsAt, Zone, now);
        if (repeatUntil is { } until && startsAt > until)
        {
            return null;
        }

        // The same number of weeks on the local end, so that both keep their local time.
        var localStart = TimeZoneInfo.ConvertTime(latestStartsAt, Zone).DateTime;
        var weeks = (int)Math.Round((TimeZoneInfo.ConvertTime(startsAt, Zone).DateTime.Date - localStart.Date).TotalDays / 7);
        var endsAt = WeeklyRecurrence.ToInstant(TimeZoneInfo.ConvertTime(latestEndsAt, Zone).DateTime.AddDays(7 * weeks), Zone);
        if (endsAt <= startsAt)
        {
            // Only a care shorter than the hour skipped when clocks go forward could get here: keep its length.
            endsAt = startsAt + (latestEndsAt - latestStartsAt);
        }

        return (startsAt, endsAt);
    }
}

/// <summary>
/// The scheduled life of cares (V2 spec §4.11, §6, ADR 0019, ADR 0053), called periodically by
/// <see cref="Infrastructure.Jobs.BackgroundJobsService"/>; tests call it, or each of its steps, with a controlled clock.
/// The last step publishes the reviews whose window closed (spec §4.12).
/// </summary>
/// <remarks>
/// Every effect happens at most once, even after a restart or with several instances, because each step decides in the
/// database: the end of a care, the expiry of a request and the reminder are single conditional <c>UPDATE … RETURNING</c>
/// statements on the state they change (the publication of reviews sets <c>published_at</c> once; the reminder reserves <c>reminder_sent_at</c> before sending, like walk
/// reminders: a crash between the two loses it, never duplicates it); the next occurrence and the settling of a request
/// lock the request row (<c>FOR UPDATE</c>, after the carer's account: lock order account, care request, dogs, walks) and
/// check their condition again under the lock.
/// </remarks>
public sealed partial class CareJob(
    UzuDbContext db,
    TimeProvider timeProvider,
    NotificationQueue notifications,
    ILogger<CareJob> logger)
{
    /// <summary>How long before its start a care is reminded (spec §4.11).</summary>
    public static readonly TimeSpan ReminderLead = TimeSpan.FromHours(2);

    /// <summary>Runs every step once; returns how many effects were applied.</summary>
    public async Task<int> RunAsync(CancellationToken cancellationToken)
    {
        var count = await CreateNextOccurrencesAsync(cancellationToken);
        count += await CompleteEndedCaresAsync(cancellationToken);
        count += await SettleRequestsAsync(cancellationToken);
        count += await ExpireOpenRequestsAsync(cancellationToken);
        count += await SendRemindersAsync(cancellationToken);
        count += await PublishDueReviewsAsync(cancellationToken);
        return count;
    }

    /// <summary>
    /// Sets to <c>Completed</c> the <c>Scheduled</c> cares whose end has passed, and tells their carer and creator
    /// (<c>care_completed</c>). Returns how many were completed.
    /// </summary>
    public async Task<int> CompleteEndedCaresAsync(CancellationToken cancellationToken)
    {
        var now = Now();
        var scheduled = nameof(CareStatus.Scheduled);
        var completed = nameof(CareStatus.Completed);
        var careIds = await db.Database.SqlQuery<Guid>(
                $"""
                UPDATE cares SET status = {completed}
                WHERE status = {scheduled} AND ends_at <= {now}
                RETURNING id AS "Value"
                """)
            .ToListAsync(cancellationToken);
        if (careIds.Count == 0)
        {
            return 0;
        }

        foreach (var care in await PartiesAsync(careIds, cancellationToken))
        {
            notifications.Enqueue(new NotificationRequest(
                NotificationType.CareCompleted, NotificationSubject.ForCare(care.Id, care.Kind, care.StartsAt), null, care.Recipients));
        }

        LogCompleted(careIds.Count);
        return careIds.Count;
    }

    /// <summary>
    /// Settles the <c>Confirmed</c> requests that have no <c>Scheduled</c> care left and no occurrence to come
    /// (<see cref="CareCancellation.SettleLockedRequestsAsync"/>): <c>Completed</c> after a completed care, otherwise
    /// <c>Cancelled</c>. Returns how many were settled.
    /// </summary>
    public async Task<int> SettleRequestsAsync(CancellationToken cancellationToken)
    {
        var now = Now();
        var requestIds = await db.CareRequests.AsNoTracking()
            .Where(r => r.Status == CareRequestStatus.Confirmed && !r.Cares.Any(c => c.Status == CareStatus.Scheduled))
            .Select(r => r.Id)
            .ToListAsync(cancellationToken);

        var settled = 0;
        foreach (var requestId in requestIds)
        {
            await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
            await CareRules.LockRequestsAsync(db, [requestId], cancellationToken);
            settled += await CareCancellation.SettleLockedRequestsAsync(db, [requestId], now, cancellationToken);
            await transaction.CommitAsync(cancellationToken);
        }

        return settled;
    }

    /// <summary>Sets to <c>Expired</c> the <c>Open</c> requests whose start has passed without an accepted carer. Returns how many.</summary>
    public async Task<int> ExpireOpenRequestsAsync(CancellationToken cancellationToken)
    {
        var now = Now();
        var open = nameof(CareRequestStatus.Open);
        var expired = nameof(CareRequestStatus.Expired);

        // An acceptance holds the request row: this statement waits for it and then skips the request, now Confirmed.
        var count = await db.Database.ExecuteSqlAsync(
            $"UPDATE care_requests SET status = {expired} WHERE status = {open} AND starts_at <= {now}",
            cancellationToken);
        if (count > 0)
        {
            LogExpired(count);
        }

        return count;
    }

    /// <summary>
    /// Reserves and sends the reminder of the <c>Scheduled</c> cares that start within <see cref="ReminderLead"/>, to the
    /// carer and the creator (<c>care_starting</c>, preference <c>reminders</c>). Returns how many cares were reminded.
    /// </summary>
    public async Task<int> SendRemindersAsync(CancellationToken cancellationToken)
    {
        var now = Now();
        var dueUntil = now + ReminderLead;
        var scheduled = nameof(CareStatus.Scheduled);
        var careIds = await db.Database.SqlQuery<Guid>(
                $"""
                UPDATE cares SET reminder_sent_at = {now}
                WHERE reminder_sent_at IS NULL AND status = {scheduled} AND starts_at > {now} AND starts_at <= {dueUntil}
                RETURNING id AS "Value"
                """)
            .ToListAsync(cancellationToken);
        if (careIds.Count == 0)
        {
            return 0;
        }

        foreach (var care in await PartiesAsync(careIds, cancellationToken))
        {
            notifications.Enqueue(new NotificationRequest(
                NotificationType.CareStarting, NotificationSubject.ForCare(care.Id, care.Kind, care.StartsAt), null, care.Recipients));
        }

        LogReminded(careIds.Count);
        return careIds.Count;
    }

    /// <summary>
    /// Publishes the reviews still private whose window has closed: 14 days after the end of the latest <c>Completed</c>
    /// care of their request (<see cref="CareReviews.Window"/>, whatever the status of the request: a series cancelled
    /// later keeps its completed cares). One conditional <c>UPDATE … RETURNING</c>, so that each review is published,
    /// and its subject told (<c>review_published</c>), once, even after a restart or with several instances. A removed
    /// review is left alone. Returns how many reviews were published.
    /// </summary>
    public async Task<int> PublishDueReviewsAsync(CancellationToken cancellationToken)
    {
        var now = Now();
        var completed = nameof(CareStatus.Completed);

        // A window is closed when the last completed care ended at or before this instant.
        var endedBefore = now - CareReviews.Window;
        var reviewIds = await db.Database.SqlQuery<Guid>(
                $"""
                UPDATE care_reviews r SET published_at = {now}
                WHERE r.published_at IS NULL AND r.removed_at IS NULL
                  AND (SELECT max(c.ends_at) FROM cares c WHERE c.care_request_id = r.care_request_id AND c.status = {completed}) <= {endedBefore}
                RETURNING r.id AS "Value"
                """)
            .ToListAsync(cancellationToken);
        if (reviewIds.Count == 0)
        {
            return 0;
        }

        await CareReviews.NotifyPublishedAsync(db, notifications, reviewIds, cancellationToken);
        LogReviewsPublished(reviewIds.Count);
        return reviewIds.Count;
    }

    /// <summary>
    /// Creates the next occurrence of each weekly request whose latest care has started (cancelled or not): seven days
    /// later at the same local time, same carer, unless the series is stopped, <c>repeatUntil</c> is passed or the carer
    /// is no longer active. Never two upcoming occurrences. Returns how many were created.
    /// </summary>
    public async Task<int> CreateNextOccurrencesAsync(CancellationToken cancellationToken)
    {
        var now = Now();
        var due = await db.CareRequests.AsNoTracking()
            .Where(r => r.Status == CareRequestStatus.Confirmed
                && r.RepeatWeekly
                && r.SeriesStoppedAt == null
                && r.Cares.Any()
                && !r.Cares.Any(c => c.StartsAt > now))
            .Select(r => new
            {
                r.Id,
                CarerId = r.Cares.OrderByDescending(c => c.StartsAt).ThenByDescending(c => c.Id).Select(c => c.CarerId).FirstOrDefault(),
            })
            .ToListAsync(cancellationToken);

        var created = 0;
        foreach (var request in due.Where(r => r.CarerId is not null))
        {
            try
            {
                if (await TryCreateNextAsync(request.Id, request.CarerId!.Value, now, cancellationToken))
                {
                    created++;
                }
            }
            catch (Exception e) when (e is not OperationCanceledException)
            {
                // One faulty series must not block the others.
                LogSeriesFailed(e, request.Id);
            }
            finally
            {
                db.ChangeTracker.Clear();
            }
        }

        return created;
    }

    private async Task<bool> TryCreateNextAsync(Guid requestId, Guid carerId, DateTimeOffset now, CancellationToken cancellationToken)
    {
        // Lock order: the carer's account (the new care references it), then the request.
        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
        await CareRules.LockAccountsForKeyShareAsync(db, [carerId], cancellationToken);
        await CareRules.LockRequestsAsync(db, [requestId], cancellationToken);

        // Checked again under the lock: another run, a stop or a cancellation may have happened meanwhile.
        var request = await db.CareRequests.AsNoTracking().SingleOrDefaultAsync(r => r.Id == requestId, cancellationToken);
        if (request is not { Status: CareRequestStatus.Confirmed, RepeatWeekly: true, SeriesStoppedAt: null })
        {
            return false;
        }

        var latest = await db.Cares.AsNoTracking()
            .Where(c => c.CareRequestId == requestId)
            .OrderByDescending(c => c.StartsAt).ThenByDescending(c => c.Id)
            .Select(c => new { c.StartsAt, c.EndsAt, c.CarerId, CarerActive = c.Carer != null && c.Carer.Status == UserStatus.Active })
            .FirstOrDefaultAsync(cancellationToken);
        if (latest is null || latest.StartsAt > now || latest.CarerId != carerId)
        {
            return false;
        }

        var next = CareSeries.NextOccurrence(
            request.RepeatWeekly, request.SeriesStoppedAt, request.RepeatUntil, latest.StartsAt, latest.EndsAt, latest.CarerActive, now);
        if (next is not { } occurrence)
        {
            // The series ends here; the request is settled once its last care is over.
            return false;
        }

        var care = new Care { CareRequestId = requestId, CarerId = carerId, StartsAt = occurrence.StartsAt, EndsAt = occurrence.EndsAt };
        db.Cares.Add(care);
        await db.SaveChangesAsync(cancellationToken);
        await transaction.CommitAsync(cancellationToken);
        LogCreated(care.Id, requestId, care.StartsAt);
        return true;
    }

    /// <summary>The carer and the creator of each care, with what the texts show.</summary>
    private async Task<List<(Guid Id, CareKind Kind, DateTimeOffset StartsAt, List<Guid> Recipients)>> PartiesAsync(
        List<Guid> careIds, CancellationToken cancellationToken) =>
        (await db.Cares.AsNoTracking()
            .Where(c => careIds.Contains(c.Id))
            .Select(c => new { c.Id, c.CareRequest.Kind, c.StartsAt, c.CarerId, c.CareRequest.CreatedById })
            .ToListAsync(cancellationToken))
        .Select(c => (c.Id, c.Kind, c.StartsAt, new[] { c.CarerId, c.CreatedById }.OfType<Guid>().Distinct().ToList()))
        .ToList();

    /// <summary>Now, to the microsecond PostgreSQL stores, so that comparisons agree with stored instants.</summary>
    private DateTimeOffset Now() => WalkEndpoints.TruncateToMicroseconds(timeProvider.GetUtcNow());

    [LoggerMessage(Level = LogLevel.Information, Message = "Completed {Count} cares")]
    private partial void LogCompleted(int count);

    [LoggerMessage(Level = LogLevel.Information, Message = "Published {Count} reviews at the end of their window")]
    private partial void LogReviewsPublished(int count);

    [LoggerMessage(Level = LogLevel.Information, Message = "Expired {Count} open care requests")]
    private partial void LogExpired(int count);

    [LoggerMessage(Level = LogLevel.Information, Message = "Reminders claimed for {Count} cares")]
    private partial void LogReminded(int count);

    [LoggerMessage(Level = LogLevel.Information, Message = "Created care {CareId} of request {CareRequestId}, starting at {StartsAt}")]
    private partial void LogCreated(Guid careId, Guid careRequestId, DateTimeOffset startsAt);

    [LoggerMessage(Level = LogLevel.Error, Message = "Creating the next care of request {CareRequestId} failed")]
    private partial void LogSeriesFailed(Exception exception, Guid careRequestId);
}
