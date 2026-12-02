using Uzu.Api.Features.Blocks;
using Uzu.Api.Features.Users;
using Uzu.Api.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;

namespace Uzu.Api.Features.Friends;

/// <summary>One side of an accepted friendship: <see cref="UserId"/> is a friend of <see cref="FriendId"/>.</summary>
public sealed class FriendEdge
{
    public Guid UserId { get; init; }

    public Guid FriendId { get; init; }
}

/// <summary>The relation between a viewer and another person (<c>friendshipState</c>, <c>friendshipId</c>).</summary>
public sealed record FriendshipView(FriendshipState State, Guid? FriendshipId)
{
    public static readonly FriendshipView None = new(FriendshipState.None, null);
}

/// <summary>
/// The mandatory path of every "is this a friend?" test and of every « Amis seulement » audience (V2 spec §1, §4.6,
/// ADR 0056), designed like <see cref="BlockQueries"/>: composable queries that the database evaluates with the rest.
/// </summary>
/// <remarks>
/// <para>
/// A <b>friend</b> is the other person of an <c>Accepted</c> friendship whose account is active (not suspended) and who
/// is not hidden (a block in either direction, <see cref="BlockQueries"/>). Deleted accounts drop out by construction
/// (their friendships are deleted with them). A suspended account keeps its friendships but disappears from others'
/// friends, counts, suggestions and social proof until it is reinstated (spec §4.16).
/// </para>
/// <para>Which method to use:</para>
/// <list type="bullet">
/// <item><description>
/// <b>Two known people</b> (can I see this "Friends only" souvenir, can I write to this person, may I read this friend
/// list): <see cref="AreFriendsAsync"/>. False while either account is suspended or either blocked the other.
/// </description></item>
/// <item><description>
/// <b>A query</b> (souvenirs of my friends, the « Mes amis » feed filter, friends first in a ranking): compose
/// <see cref="FriendIdsOf(UzuDbContext, Guid)"/>, as <c>FriendQueries.FriendIdsOf(db, me).Contains(x.AuthorId)</c>.
/// </description></item>
/// <item><description>
/// <b>Someone else's friends shown to a viewer</b> (their friend list, their friend count, mutual friends):
/// <see cref="FriendIdsOf(UzuDbContext, Guid, Guid)"/>, which also removes the people hidden for the viewer.
/// </description></item>
/// </list>
/// <para>
/// Do not query <c>db.Friendships</c> for "is a friend": a pending or ignored request is not a friendship, and the
/// suspension and hiding rules would be forgotten. Only the friend endpoints read the rows themselves, to manage
/// requests.
/// </para>
/// </remarks>
public static class FriendQueries
{
    /// <summary>
    /// The friends of <paramref name="userId"/>: other person of an accepted friendship, active, not hidden for
    /// <paramref name="userId"/>. A subquery to compose, not a list. Served by the indexes on (requester, status) and
    /// (addressee, status).
    /// </summary>
    public static IQueryable<Guid> FriendIdsOf(UzuDbContext db, Guid userId)
    {
        var hidden = BlockQueries.HiddenUserIds(db, userId);
        return db.Friendships
            .Where(f => f.Status == FriendshipStatus.Accepted && (f.RequesterId == userId || f.AddresseeId == userId))
            .Select(f => f.RequesterId == userId ? f.AddresseeId : f.RequesterId)
            .Where(id => db.Users.Any(u => u.Id == id && u.Status == UserStatus.Active))
            .Where(id => !hidden.Contains(id));
    }

    /// <summary>
    /// The friends of <paramref name="userId"/> as <paramref name="viewerId"/> may see them: <see cref="FriendIdsOf(UzuDbContext, Guid)"/>
    /// without the people hidden for the viewer. The viewer themself is included when they are a friend.
    /// </summary>
    public static IQueryable<Guid> FriendIdsOf(UzuDbContext db, Guid userId, Guid viewerId)
    {
        if (userId == viewerId)
        {
            return FriendIdsOf(db, userId);
        }

        var hiddenForViewer = BlockQueries.HiddenUserIds(db, viewerId);
        return FriendIdsOf(db, userId).Where(id => !hiddenForViewer.Contains(id));
    }

    /// <summary>
    /// Whether <paramref name="a"/> and <paramref name="b"/> are friends: an accepted friendship, both accounts active,
    /// and no block in either direction. Symmetric.
    /// </summary>
    public static Task<bool> AreFriendsAsync(UzuDbContext db, Guid a, Guid b, CancellationToken cancellationToken = default)
    {
        if (a == b)
        {
            return Task.FromResult(false);
        }

        var friendsOfA = FriendIdsOf(db, a);
        return db.Users.AnyAsync(u => u.Id == a && u.Status == UserStatus.Active && friendsOfA.Contains(b), cancellationToken);
    }

    /// <summary>
    /// Both directions of every accepted friendship, for aggregates over the graph (friends of friends, mutual friend
    /// counts per person). Applies no rule: combine it with <see cref="FriendIdsOf(UzuDbContext, Guid)"/> or filter the
    /// people yourself.
    /// </summary>
    public static IQueryable<FriendEdge> AcceptedEdges(UzuDbContext db) =>
        db.Friendships.Where(f => f.Status == FriendshipStatus.Accepted)
            .Select(f => new FriendEdge { UserId = f.RequesterId, FriendId = f.AddresseeId })
            .Concat(db.Friendships.Where(f => f.Status == FriendshipStatus.Accepted)
                .Select(f => new FriendEdge { UserId = f.AddresseeId, FriendId = f.RequesterId }));

    /// <summary>
    /// The friends <paramref name="viewerId"/> and <paramref name="otherId"/> have in common, as the viewer may see
    /// them (social proof, care candidates).
    /// </summary>
    public static IQueryable<Guid> MutualFriendIds(UzuDbContext db, Guid viewerId, Guid otherId)
    {
        var theirs = FriendIdsOf(db, otherId, viewerId);
        return FriendIdsOf(db, viewerId).Where(id => theirs.Contains(id));
    }

    /// <summary>
    /// The relation shown to <paramref name="viewerId"/> on the profile of <paramref name="otherId"/>. Reads the row
    /// itself: a suspended friend is still shown as a friend on their profile.
    /// </summary>
    public static async Task<FriendshipView> ViewAsync(UzuDbContext db, Guid viewerId, Guid otherId, CancellationToken cancellationToken)
    {
        if (viewerId == otherId)
        {
            return FriendshipView.None;
        }

        var pairKey = Friendship.PairKeyOf(viewerId, otherId);
        var row = await db.Friendships.AsNoTracking()
            .Where(f => f.PairKey == pairKey)
            .Select(f => new { f.Id, f.Status, f.RequesterId, f.IgnoredAt })
            .SingleOrDefaultAsync(cancellationToken);
        return row switch
        {
            null => FriendshipView.None,
            { Status: FriendshipStatus.Accepted } => new(FriendshipState.Friend, row.Id),
            _ when row.RequesterId == viewerId => new(FriendshipState.RequestSent, row.Id),
            { IgnoredAt: null } => new(FriendshipState.RequestReceived, row.Id),
            // A request the viewer ignored is no longer theirs to see (spec §4.6).
            _ => FriendshipView.None,
        };
    }
}
