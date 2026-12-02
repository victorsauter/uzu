using System.ComponentModel.DataAnnotations;
using System.Security.Claims;
using Uzu.Api.Common;
using Uzu.Api.Features.Care;
using Uzu.Api.Features.Friends;
using Uzu.Api.Features.Notifications;
using Uzu.Api.Features.Users;
using Uzu.Api.Features.Walks;
using Uzu.Api.Infrastructure.Persistence;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.EntityFrameworkCore;

namespace Uzu.Api.Features.Blocks;

public sealed record CreateBlockRequest
{
    /// <summary>The user to block.</summary>
    public required Guid UserId { get; init; }
}

/// <summary>Someone the signed-in user blocked, and since when.</summary>
public sealed record BlockResponse(UserSummaryResponse User, DateTimeOffset CreatedAt);

/// <summary>
/// Blocks (V1 spec §4.7, V2 spec §4.4). Only the blocker ever sees a block: no endpoint lets the blocked person
/// find out. Registering to the blocker's walks fails exactly like registering to a full walk
/// (<c>walk.full</c>, ADR 0037), and the two people are hidden from each other everywhere else, as if the other
/// account did not exist (ADR 0048): every read of member content goes through <see cref="BlockQueries"/>.
/// </summary>
public static class BlockEndpoints
{
    public const int DefaultListLimit = 50;
    public const int MaxListLimit = 100;

    public static IEndpointRouteBuilder MapBlockEndpoints(this IEndpointRouteBuilder routes)
    {
        var group = routes.MapGroup("").WithTags("Blocks");

        group.MapPost("/blocks", BlockUser)
            .WithName("blockUser")
            .WithSummary("Block a user: they can no longer register to the signed-in user's walks, the two are hidden from each other (profile, dogs' humans, walk messages, friends), their friendship and the signed-in user's friend request are deleted, their friend request becomes ignored, the care between them ends (pending applications closed silently, upcoming cares cancelled with care_cancelled, a request targeted at the other loses its target), and the blocked user is not told of the block. Idempotent.")
            .ProducesValidationProblem()
            .ProducesProblem(StatusCodes.Status403Forbidden)
            .ProducesProblem(StatusCodes.Status404NotFound);

        group.MapGet("/me/blocks", ListMyBlocks)
            .WithName("listMyBlocks")
            .WithSummary("List the users the signed-in user blocked, most recent first.")
            .ProducesValidationProblem();

        group.MapDelete("/blocks/{userId:guid}", UnblockUser)
            .WithName("unblockUser")
            .WithSummary("Unblock a user: everything hidden becomes visible again. Idempotent.")
            .ProducesProblem(StatusCodes.Status403Forbidden);

        return routes;
    }

    private static async Task<Results<Ok<BlockResponse>, ProblemHttpResult>> BlockUser(
        CreateBlockRequest request,
        ClaimsPrincipal principal,
        UzuDbContext db,
        NotificationQueue notifications,
        TimeProvider timeProvider,
        CancellationToken cancellationToken)
    {
        var userId = principal.GetUserId();
        if (request.UserId == userId)
        {
            return Problems.BadRequest(ErrorCodes.BlockSelf, "You cannot block yourself.");
        }

        var blocked = await db.Users.AsNoTracking().SingleOrDefaultAsync(u => u.Id == request.UserId, cancellationToken);
        if (blocked is null)
        {
            return Problems.NotFound(ErrorCodes.UserNotFound, "The user does not exist.");
        }

        // The block and its effect on the friendship in one transaction, under the pair lock that every friend write
        // takes (spec §4.4, §4.6): a request sent at the same time is either deleted or ignored here, or sees the block.
        var now = WalkEndpoints.TruncateToMicroseconds(timeProvider.GetUtcNow());
        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
        if (!await FriendshipWrites.LockPairAsync(db, userId, blocked.Id, cancellationToken))
        {
            return Problems.NotFound(ErrorCodes.UserNotFound, "The user does not exist.");
        }

        // Safe when the same block is sent twice at once.
        await db.Database.ExecuteSqlAsync(
            $"""
            INSERT INTO blocks (id, blocker_id, blocked_id, created_at)
            VALUES ({Guid.CreateVersion7()}, {userId}, {blocked.Id}, {now})
            ON CONFLICT (blocker_id, blocked_id) DO NOTHING
            """,
            cancellationToken);

        // The friendship and the blocker's request go, the blocked person's request becomes ignored; idempotent.
        await FriendshipWrites.ApplyBlockAsync(db, userId, blocked.Id, now, cancellationToken);

        // Blocking ends the care relationship between the two (review): applications closed silently, cares cancelled.
        var careNotifications = await CareRules.EndCareBetweenAsync(db, userId, blocked.Id, now, cancellationToken);
        await transaction.CommitAsync(cancellationToken);
        foreach (var notification in careNotifications)
        {
            notifications.Enqueue(notification);
        }

        var createdAt = await db.Blocks
            .Where(b => b.BlockerId == userId && b.BlockedId == blocked.Id)
            .Select(b => b.CreatedAt)
            .SingleAsync(cancellationToken);
        return TypedResults.Ok(new BlockResponse(UserSummaryResponse.From(blocked), createdAt));
    }

    private static async Task<Ok<List<BlockResponse>>> ListMyBlocks(
        ClaimsPrincipal principal,
        UzuDbContext db,
        CancellationToken cancellationToken,
        [Range(1, MaxListLimit)] int limit = DefaultListLimit)
    {
        var userId = principal.GetUserId();
        var blocks = await db.Blocks.AsNoTracking()
            .Where(b => b.BlockerId == userId)
            .OrderByDescending(b => b.CreatedAt).ThenByDescending(b => b.Id)
            .Take(limit)
            .Include(b => b.Blocked)
            .ToListAsync(cancellationToken);
        return TypedResults.Ok(blocks.Select(b => new BlockResponse(UserSummaryResponse.From(b.Blocked), b.CreatedAt)).ToList());
    }

    /// <summary>Unblocking makes everything visible again but recreates no friendship nor request (spec §4.4).</summary>
    private static async Task<NoContent> UnblockUser(
        Guid userId, ClaimsPrincipal principal, UzuDbContext db, CancellationToken cancellationToken)
    {
        // Unknown or not blocked: nothing to do.
        var blockerId = principal.GetUserId();
        await db.Blocks.Where(b => b.BlockerId == blockerId && b.BlockedId == userId).ExecuteDeleteAsync(cancellationToken);
        return TypedResults.NoContent();
    }
}
