using Uzu.Api.Features.Blocks;
using Uzu.Api.Features.Notifications;
using Uzu.Api.Features.Walks;
using Uzu.Api.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;

namespace Uzu.Api.Features.Users;

/// <summary>One person present on one walk done: its organizer, or the human of an <c>Accepted</c> registration.</summary>
public sealed class WalkPresence
{
    public Guid WalkId { get; init; }

    public Guid UserId { get; init; }

    public DateTimeOffset StartsAt { get; init; }
}

/// <summary>A walk buddy of a person and the number of walks done they shared.</summary>
public sealed class WalkBuddyRow
{
    public Guid UserId { get; init; }

    public int SharedWalks { get; init; }

    public DateTimeOffset LastSharedWalk { get; init; }
}

/// <summary>
/// The single definition of a <b>walk done</b> and of <b>walk buddies</b> (V2 spec §4.5), as composable queries.
/// Every feature that speaks of walks done uses these: profile statistics (task 40), dog buddies (task 41), the feed
/// (task 46), walks together, social proof and suggestions (task 67), candidate ranking (task 50).
/// </summary>
/// <remarks>
/// <list type="bullet">
/// <item><description>A walk is <b>done</b> when it has started (<c>StartsAt &lt;= now</c>) and is not cancelled.</description></item>
/// <item><description>A person <b>did</b> it when they are its organizer or the human of an <c>Accepted</c> registration
/// (whatever the number of their dogs: one presence per walk and person).</description></item>
/// <item><description>A <b>walk buddy</b> is another person present on a walk done, with no date limit. Deleted accounts
/// drop out by construction (their registrations are deleted and their walks lose their organizer); hidden people
/// (ADR 0048) are removed through <see cref="BlockQueries"/>.</description></item>
/// </list>
/// </remarks>
public static class UserStats
{
    /// <summary>Walks that have started and are not cancelled.</summary>
    public static IQueryable<Walk> WhereDone(this IQueryable<Walk> walks, DateTimeOffset now) =>
        walks.Where(w => w.Status != WalkStatus.Cancelled && w.StartsAt <= now);

    /// <summary>Every presence on every walk done, one row per walk and person (SQL <c>UNION</c>, duplicates removed).</summary>
    public static IQueryable<WalkPresence> PresencesOnWalksDone(UzuDbContext db, DateTimeOffset now) =>
        db.Walks.WhereDone(now)
            .Where(w => w.OrganizerId != null)
            .Select(w => new WalkPresence { WalkId = w.Id, UserId = w.OrganizerId!.Value, StartsAt = w.StartsAt })
            .Union(db.Registrations
                .Where(r => r.Status == RegistrationStatus.Accepted
                    && r.Walk.Status != WalkStatus.Cancelled
                    && r.Walk.StartsAt <= now)
                .Select(r => new WalkPresence { WalkId = r.WalkId, UserId = r.UserId, StartsAt = r.Walk.StartsAt }));

    /// <summary>Ids of the walks done by <paramref name="userId"/>.</summary>
    public static IQueryable<Guid> WalkIdsDoneBy(UzuDbContext db, Guid userId, DateTimeOffset now) =>
        PresencesOnWalksDone(db, now).Where(p => p.UserId == userId).Select(p => p.WalkId);

    /// <summary>Number of walks done by <paramref name="userId"/> (<c>stats.walksDone</c>).</summary>
    public static Task<int> CountWalksDoneAsync(UzuDbContext db, Guid userId, DateTimeOffset now, CancellationToken cancellationToken) =>
        WalkIdsDoneBy(db, userId, now).CountAsync(cancellationToken);

    /// <summary>
    /// The walk buddies of <paramref name="userId"/>, with the walks done they shared, excluding the people hidden for
    /// <paramref name="userId"/> (a block in either direction). Unordered; compose ordering and paging.
    /// </summary>
    public static IQueryable<WalkBuddyRow> WalkBuddiesOf(UzuDbContext db, Guid userId, DateTimeOffset now)
    {
        var walkIds = WalkIdsDoneBy(db, userId, now);
        return PresencesOnWalksDone(db, now)
            .Where(p => p.UserId != userId && walkIds.Contains(p.WalkId))
            .WhereNotHidden(db, userId, p => p.UserId)
            .GroupBy(p => p.UserId)
            .Select(g => new WalkBuddyRow { UserId = g.Key, SharedWalks = g.Count(), LastSharedWalk = g.Max(p => p.StartsAt) });
    }

    /// <summary>Number of walk buddies of <paramref name="userId"/> (<c>stats.walkBuddies</c>).</summary>
    public static Task<int> CountWalkBuddiesAsync(UzuDbContext db, Guid userId, DateTimeOffset now, CancellationToken cancellationToken) =>
        WalkBuddiesOf(db, userId, now).CountAsync(cancellationToken);
}

/// <summary>
/// « Actif récemment » (V2 spec §4.5): coarse on purpose. The last active day is written at most once a day and is
/// never exposed; others only see whether it is at most <see cref="RecentDays"/> days old, and only if the person
/// lets them (<see cref="User.ShowLastActive"/>).
/// </summary>
public static class UserActivity
{
    public const int RecentDays = 7;

    /// <summary>Today's date in Paris, the unit of <see cref="User.LastActiveOn"/>.</summary>
    public static DateOnly Today(TimeProvider timeProvider) => ParisTime.DateOf(timeProvider.GetUtcNow());

    public static bool IsActiveRecently(User user, DateOnly today) =>
        user.ShowLastActive && user.LastActiveOn is { } day && day >= today.AddDays(-RecentDays);
}
