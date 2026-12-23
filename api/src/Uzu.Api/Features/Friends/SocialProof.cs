using Uzu.Api.Features.Users;
using Uzu.Api.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;

namespace Uzu.Api.Features.Friends;

/// <summary>
/// The social proof of a profile (V2 spec §4.6, ADR 0056 point 9), computed for one viewer: friends in common, walks
/// done together, and the viewer's friends who walked with the person. Every person named is a friend of the viewer
/// (<see cref="FriendQueries.FriendIdsOf(UzuDbContext, Guid)"/>), so hidden and suspended people never appear.
/// </summary>
public static class SocialProof
{
    public const int MaxNames = 3;

    /// <summary>The social proof of <paramref name="userId"/> for <paramref name="viewerId"/>; null on one's own profile.</summary>
    public static async Task<SocialProofResponse?> ForAsync(
        UzuDbContext db, Guid viewerId, Guid userId, DateTimeOffset now, CancellationToken cancellationToken)
    {
        if (viewerId == userId)
        {
            return null;
        }

        var mutualIds = FriendQueries.MutualFriendIds(db, viewerId, userId);
        var mutualCount = await mutualIds.CountAsync(cancellationToken);
        var mutualNames = mutualCount == 0 ? [] : await NamesAsync(db, mutualIds, cancellationToken);

        // Walks done together: the intersection of the two sets of walks done (the single definition of UserStats).
        var theirWalks = UserStats.WalkIdsDoneBy(db, userId, now);
        var walksTogether = await UserStats.WalkIdsDoneBy(db, viewerId, now)
            .Where(id => theirWalks.Contains(id))
            .CountAsync(cancellationToken);

        // My friends among the person's walk buddies (people hidden for the person already excluded there).
        var buddyIds = UserStats.WalkBuddiesOf(db, userId, now).Select(b => b.UserId);
        var walkedWithIds = FriendQueries.FriendIdsOf(db, viewerId).Where(id => buddyIds.Contains(id));
        var walkedWithCount = await walkedWithIds.CountAsync(cancellationToken);
        var walkedWithNames = walkedWithCount == 0 ? [] : await NamesAsync(db, walkedWithIds, cancellationToken);

        return new SocialProofResponse(
            mutualCount,
            mutualNames,
            walksTogether,
            new FriendsWhoWalkedWithResponse(walkedWithCount, walkedWithNames));
    }

    /// <summary>At most <see cref="MaxNames"/> of these people, by name, for a stable display.</summary>
    private static async Task<List<UserSummaryResponse>> NamesAsync(UzuDbContext db, IQueryable<Guid> ids, CancellationToken cancellationToken)
    {
        var users = await db.Users.AsNoTracking()
            .Where(u => ids.Contains(u.Id))
            .OrderBy(u => u.DisplayName).ThenBy(u => u.Id)
            .Take(MaxNames)
            .ToListAsync(cancellationToken);
        return users.Select(UserSummaryResponse.From).ToList();
    }
}
