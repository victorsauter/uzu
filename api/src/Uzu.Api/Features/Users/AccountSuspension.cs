using Uzu.Api.Features.Care;
using Uzu.Api.Features.Notifications;
using Uzu.Api.Features.Walks;
using Uzu.Api.Infrastructure.Auth;
using Uzu.Api.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;

namespace Uzu.Api.Features.Users;

/// <summary>
/// Suspends an account (spec §4.7, ADR 0036): « geler, annuler, laisser partir ». In one
/// transaction the account is frozen (writes refused, sessions revoked), its weekly series
/// stopped, its upcoming walks cancelled with their registrants told, its push devices removed,
/// and its upcoming registrations to other people's walks cancelled. The account may still
/// delete itself. Lifting the suspension restores none of it.
/// The V2 profile data are kept untouched (spec V2 §4.16): the carer profile stays, but the public profile and the map
/// leave it out while the account is suspended (<see cref="PublicUserResponse"/>; task 59 for the map), so it comes back
/// on reinstatement; interests, area and last activity stay as they are. Friendships and friend requests are kept: the
/// account disappears from others' friends, counts, suggestions and social proof while it is suspended
/// (<see cref="Friends.FriendQueries"/> reads only active accounts) and comes back on reinstatement; no notification
/// reaches it since its devices are removed. Its souvenirs and their photos stay untouched and are hidden while it is
/// suspended (<see cref="Souvenirs.SouvenirQueries.VisibleTo"/> reads only active authors): absent from lists,
/// galleries and the feed, 404 on direct access; they come back on reinstatement. Its paws are kept and its comments too,
/// both hidden and left out of the counts while it is suspended (<see cref="Souvenirs.SouvenirQueries.VisiblePaws"/>,
/// <see cref="Souvenirs.SouvenirQueries.VisibleComments"/>); they come back on reinstatement. Its links to dogs are kept,
/// the primary role included (V2 spec §4.9, ADR 0050): nothing is handed over, the actions reserved to the primary owner
/// are frozen with the account's other writes, and the co-owners keep their own rights. The reviews it wrote are hidden
/// while it is suspended (<see cref="CareReviews.VisibleTo"/> reads only active authors, so the list, the summaries and
/// the reports leave them out) and come back on reinstatement; the reviews about it stay. Its open and confirmed care
/// requests are cancelled, its upcoming cares as carer cancelled and its pending applications withdrawn (V2 spec §4.16);
/// they are not restored on reinstatement. Its conversation memberships and messages are kept and its messages stay
/// displayed; writing is refused like every write of a suspended account (<c>account.suspended</c>), and a message being
/// posted at the same time share-locks the account row taken here, so it lands before or is refused after.
/// </summary>
public sealed partial class AccountSuspension(
    UzuDbContext db,
    NotificationQueue notifications,
    AccountStatusCache accountStatus,
    TimeProvider timeProvider,
    ILogger<AccountSuspension> logger)
{
    /// <summary>Suspends the account; returns null when it does not exist. Idempotent.</summary>
    public async Task<User?> SuspendAsync(Guid userId, CancellationToken cancellationToken)
    {
        var now = timeProvider.GetUtcNow();
        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);

        // The user row lock serialises the suspension with a deletion of the same account. It is
        // FOR NO KEY UPDATE, not FOR UPDATE: the foreign-key check of a registration or a dog being
        // created by this very account takes FOR KEY SHARE on the row, and FOR UPDATE would make it
        // wait while holding its dog and walk locks, against the walk locks taken below
        // (a deadlock, ADR 0037: the lock order is user row, dogs, then walks).
        var user = (await db.Users.FromSql($"SELECT * FROM users WHERE id = {userId} FOR NO KEY UPDATE").ToListAsync(cancellationToken))
            .SingleOrDefault();
        if (user is null)
        {
            return null;
        }

        // Then the care requests the suspension touches, before anything else (lock order: account, care requests, dogs,
        // walks; V2 spec §4.11): an acceptance at the same time either ran first or finds them changed.
        await CareRules.LockRequestsOfAccountAsync(db, userId, [], cancellationToken);

        // Frozen: writes are refused at once (the status is read on every request); revoking the
        // refresh tokens ends the sessions when the current access token expires.
        user.Status = UserStatus.Suspended;
        await db.SaveChangesAsync(cancellationToken);
        await db.RefreshTokens
            .Where(t => t.UserId == userId && t.RevokedAt == null)
            .ExecuteUpdateAsync(s => s.SetProperty(t => t.RevokedAt, now), cancellationToken);

        // Care (V2 spec §4.16): their open and confirmed requests are cancelled (pending candidates and carer told), their
        // upcoming cares as carer cancelled (owners told), their pending applications withdrawn without notification.
        // Nothing of it comes back on reinstatement. Done before any walk lock: a registration by a one-off carer
        // share-locks its care after the dogs and before the walk, so cares come before walks here.
        var ownRequestIds = await db.CareRequests
            .Where(r => r.CreatedById == userId && (r.Status == CareRequestStatus.Open || r.Status == CareRequestStatus.Confirmed))
            .Select(r => r.Id)
            .ToListAsync(cancellationToken);
        var careNotifications = await CareRules.CancelLockedRequestsAsync(db, ownRequestIds, userId, now, cancellationToken);
        careNotifications.AddRange(await CareRules.CancelUpcomingCaresOfCarerAsync(db, userId, userId, now, cancellationToken));
        await db.CareApplications.Where(a => a.CarerId == userId && a.Status == CareApplicationStatus.Pending)
            .ExecuteUpdateAsync(s => s.SetProperty(a => a.Status, CareApplicationStatus.Withdrawn), cancellationToken);

        // Their weekly series stop: no new walk is created in their name. The series job locks
        // the series row and reads Active again under the lock, so it cannot race this update.
        var stoppedSeries = await db.WalkSeries.Where(s => s.OrganizerId == userId && s.Active)
            .ExecuteUpdateAsync(s => s.SetProperty(x => x.Active, false), cancellationToken);

        // Their upcoming walks are cancelled, as if they had cancelled them.
        var cancelledWalks = await db.CancelUpcomingWalksAsync(userId, now, cancellationToken);

        // No notification reaches a suspended account.
        await db.Devices.Where(d => d.UserId == userId).ExecuteDeleteAsync(cancellationToken);

        var cancelledRegistrations = await CancelUpcomingRegistrationsAsync(userId, now, cancellationToken);

        await transaction.CommitAsync(cancellationToken);

        // The account check keeps the status for a minute: forget it now that the suspension is committed, so that the
        // very next request of the account is refused.
        await accountStatus.InvalidateAsync(userId, cancellationToken);
        LogSuspended(userId, stoppedSeries, cancelledWalks.Count, cancelledRegistrations);

        foreach (var notification in cancelledWalks.Concat(careNotifications))
        {
            notifications.Enqueue(notification);
        }

        return user;
    }

    /// <summary>
    /// Lifts the suspension; returns null when the account does not exist. Restores nothing:
    /// series stay stopped, walks cancelled, devices removed, sessions revoked. The person signs
    /// in again, and the app registers its device again.
    /// </summary>
    public async Task<User?> UnsuspendAsync(Guid userId, CancellationToken cancellationToken)
    {
        var user = await db.Users.SingleOrDefaultAsync(u => u.Id == userId, cancellationToken);
        if (user is null)
        {
            return null;
        }

        user.Status = UserStatus.Active;
        await db.SaveChangesAsync(cancellationToken);
        await accountStatus.InvalidateAsync(userId, cancellationToken);
        return user;
    }

    /// <summary>
    /// Extension of the owner's decision (ADR 0036, removable on its own): the account's
    /// pending and accepted registrations to walks that have not started are cancelled, which
    /// frees their places, as if the person had cancelled them (the organizer is not notified).
    /// </summary>
    private async Task<int> CancelUpcomingRegistrationsAsync(Guid userId, DateTimeOffset now, CancellationToken cancellationToken)
    {
        var walkIds = await db.Registrations
            .Where(r => r.UserId == userId
                && (r.Status == RegistrationStatus.Pending || r.Status == RegistrationStatus.Accepted)
                && r.Walk.Status == WalkStatus.Scheduled
                && r.Walk.StartsAt > now)
            .Select(r => r.WalkId)
            .Distinct()
            .ToArrayAsync(cancellationToken);
        if (walkIds.Length == 0)
        {
            return 0;
        }

        // The walk row locks serialise this with registrations and acceptances in progress
        // (ADR 0015); taken in id order so that two such operations cannot deadlock.
        await db.Database.SqlQuery<Guid>(
                $"""SELECT id AS "Value" FROM walks WHERE id = ANY({walkIds}) ORDER BY id FOR UPDATE""")
            .ToListAsync(cancellationToken);
        return await db.Registrations
            .Where(r => r.UserId == userId
                && walkIds.Contains(r.WalkId)
                && (r.Status == RegistrationStatus.Pending || r.Status == RegistrationStatus.Accepted))
            .ExecuteUpdateAsync(s => s.SetProperty(r => r.Status, RegistrationStatus.Cancelled), cancellationToken);
    }

    [LoggerMessage(Level = LogLevel.Information, Message = "Account {UserId} suspended: {SeriesCount} weekly series stopped, {WalkCount} upcoming walks cancelled, {RegistrationCount} upcoming registrations cancelled")]
    private partial void LogSuspended(Guid userId, int seriesCount, int walkCount, int registrationCount);
}
