using Uzu.Api.Features.Blocks;
using Uzu.Api.Features.Friends;
using Uzu.Api.Features.Walks;
using Uzu.Api.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;

namespace Uzu.Api.Features.Conversations;

/// <summary>
/// Who can write to whom (V2 spec §4.13, ADR 0052 point 4): the single place that decides whether two people may have a
/// direct conversation, and whether one may still send in a direct or care conversation. Behind
/// <c>POST /conversations/direct</c>, <c>ConversationResponse.canSend</c> and <c>PublicUserResponse.canMessage</c>.
/// </summary>
/// <remarks>
/// Two people are <b>in contact</b> when both accounts exist, neither blocked the other, and they:
/// <list type="bullet">
/// <item><description>are friends (an accepted friendship, whatever the accounts' status, like the two rules below), or</description></item>
/// <item><description>shared a walk that is not cancelled, past or upcoming, each as its organizer or the human of an
/// <c>Accepted</c> registration (no date limit; unlike a "walk done", the walk need not have started), or</description></item>
/// <item><description>share a care request: one created it and the other has an application to it, whatever its state.</description></item>
/// </list>
/// Anyone else is reached through a friend request (ADR 0056): there is no "message request". Losing the contact (a
/// friendship removed with nothing else shared, an account deleted) closes sending; reading stays.
/// </remarks>
public static class ContactRules
{
    /// <summary>Whether <paramref name="a"/> and <paramref name="b"/> are in contact (see the class remarks). Symmetric; false for oneself.</summary>
    public static async Task<bool> AreInContactAsync(UzuDbContext db, Guid a, Guid b, CancellationToken cancellationToken)
    {
        if (a == b
            || await db.Users.CountAsync(u => u.Id == a || u.Id == b, cancellationToken) != 2
            || await BlockQueries.IsBlockedEitherWayAsync(db, a, b, cancellationToken))
        {
            return false;
        }

        return await FriendshipAsync(db, a, b, cancellationToken)
            || await SharedWalkAsync(db, a, b, cancellationToken)
            || await SharedCareRequestAsync(db, a, b, cancellationToken);
    }

    /// <summary>
    /// An accepted friendship between them, decided by its status alone: unlike <see cref="FriendQueries.AreFriendsAsync"/>,
    /// a suspended account keeps the link, as a shared walk or care request does (blocks are checked by the caller).
    /// </summary>
    private static Task<bool> FriendshipAsync(UzuDbContext db, Guid a, Guid b, CancellationToken cancellationToken)
    {
        var pairKey = Friendship.PairKeyOf(a, b);
        return db.Friendships.AnyAsync(f => f.PairKey == pairKey && f.Status == FriendshipStatus.Accepted, cancellationToken);
    }

    /// <summary>A walk not cancelled where both were present (organizer or human of an accepted registration).</summary>
    private static Task<bool> SharedWalkAsync(UzuDbContext db, Guid a, Guid b, CancellationToken cancellationToken)
    {
        var walksOfB = WalkIdsWith(db, b);
        return WalkIdsWith(db, a).AnyAsync(id => walksOfB.Contains(id), cancellationToken);
    }

    /// <summary>Walks not cancelled that <paramref name="userId"/> organises or joined with an accepted registration.</summary>
    private static IQueryable<Guid> WalkIdsWith(UzuDbContext db, Guid userId) =>
        db.Walks.Where(w => w.OrganizerId == userId && w.Status != WalkStatus.Cancelled).Select(w => w.Id)
            .Concat(db.Registrations
                .Where(r => r.UserId == userId && r.Status == RegistrationStatus.Accepted && r.Walk.Status != WalkStatus.Cancelled)
                .Select(r => r.WalkId));

    /// <summary>A care request created by one of them with an application by the other.</summary>
    private static Task<bool> SharedCareRequestAsync(UzuDbContext db, Guid a, Guid b, CancellationToken cancellationToken) =>
        db.CareApplications.AnyAsync(
            x => (x.CarerId == a && x.CareRequest.CreatedById == b) || (x.CarerId == b && x.CareRequest.CreatedById == a),
            cancellationToken);
}
