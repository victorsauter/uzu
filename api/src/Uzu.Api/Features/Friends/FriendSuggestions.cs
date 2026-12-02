using Uzu.Api.Features.Blocks;
using Uzu.Api.Features.Users;
using Uzu.Api.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;

namespace Uzu.Api.Features.Friends;

/// <summary>
/// Friend suggestions (V2 spec §4.6, ADR 0056 point 10): the people I walked with (<c>WalkedTogether</c>), then friends of
/// my friends (<c>FriendsOfFriends</c>); sorted by walks together, then friends in common. Excluded: me, my friends,
/// anyone with a request in progress with me in either direction (ignored included), hidden people and suspended
/// accounts. No way to dismiss a suggestion in V2.
/// </summary>
public static class FriendSuggestions
{
    public const int DefaultLimit = 20;
    public const int MaxLimit = 50;

    private sealed record Candidate(Guid UserId, int WalksTogether, int MutualFriendCount);

    public static async Task<List<FriendSuggestionResponse>> ForAsync(
        UzuDbContext db, Guid userId, int limit, DateTimeOffset now, CancellationToken cancellationToken)
    {
        // Anyone sharing a row with me (friend, request sent or received, ignored or not), the hidden, the suspended.
        var related = db.Friendships
            .Where(f => f.RequesterId == userId || f.AddresseeId == userId)
            .Select(f => f.RequesterId == userId ? f.AddresseeId : f.RequesterId);
        var hidden = BlockQueries.HiddenUserIds(db, userId);
        var active = db.Users.Where(u => u.Status == UserStatus.Active).Select(u => u.Id);
        var myFriends = FriendQueries.FriendIdsOf(db, userId);

        // Friends in common with each person: edges from one of my friends to them.
        var mutualCounts = FriendQueries.AcceptedEdges(db)
            .Where(e => e.UserId != userId && myFriends.Contains(e.FriendId))
            .GroupBy(e => e.UserId)
            .Select(g => new { UserId = g.Key, Count = g.Count() });

        // 1. Walk buddies (hidden for me already excluded), each with its friends in common. They all rank before the
        //    friends of friends who never walked with me, so all of them are read (bounded by my own walks).
        var buddies = await UserStats.WalkBuddiesOf(db, userId, now)
            .Where(b => !related.Contains(b.UserId) && active.Contains(b.UserId))
            .Select(b => new
            {
                b.UserId,
                b.SharedWalks,
                Mutual = mutualCounts.Where(m => m.UserId == b.UserId).Select(m => m.Count).FirstOrDefault(),
            })
            .ToListAsync(cancellationToken);
        var candidates = buddies.Select(b => new Candidate(b.UserId, b.SharedWalks, b.Mutual)).ToList();

        // 2. Friends of friends who are not buddies: only the best `limit` of them can make it into the page.
        if (candidates.Count < limit)
        {
            var buddyIds = buddies.Select(b => b.UserId).ToList();
            var friendsOfFriends = await mutualCounts
                .Where(m => !buddyIds.Contains(m.UserId)
                    && !related.Contains(m.UserId)
                    && !hidden.Contains(m.UserId)
                    && active.Contains(m.UserId))
                .OrderByDescending(m => m.Count).ThenBy(m => m.UserId)
                .Take(limit - candidates.Count)
                .ToListAsync(cancellationToken);
            candidates.AddRange(friendsOfFriends.Select(m => new Candidate(m.UserId, 0, m.Count)));
        }

        var page = candidates
            .OrderByDescending(c => c.WalksTogether).ThenByDescending(c => c.MutualFriendCount).ThenBy(c => c.UserId)
            .Take(limit)
            .ToList();
        var ids = page.Select(c => c.UserId).ToList();
        var users = await db.Users.AsNoTracking().Where(u => ids.Contains(u.Id)).ToDictionaryAsync(u => u.Id, cancellationToken);
        return page
            .Where(c => users.ContainsKey(c.UserId))
            .Select(c => new FriendSuggestionResponse(
                UserSummaryResponse.From(users[c.UserId]),
                c.WalksTogether > 0 ? FriendSuggestionReason.WalkedTogether : FriendSuggestionReason.FriendsOfFriends,
                c.WalksTogether,
                c.MutualFriendCount))
            .ToList();
    }
}
