using System.ComponentModel.DataAnnotations;
using System.Security.Claims;
using Uzu.Api.Common;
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
            .WithSummary("Block a user: they can no longer register to the signed-in user's walks, the two are hidden from each other (profile, dogs' humans, walk messages), and the blocked user is not told. Idempotent.")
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
        CreateBlockRequest request, ClaimsPrincipal principal, UzuDbContext db, TimeProvider timeProvider, CancellationToken cancellationToken)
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

        // One statement, safe when the same block is sent twice at once.
        var now = WalkEndpoints.TruncateToMicroseconds(timeProvider.GetUtcNow());
        await db.Database.ExecuteSqlAsync(
            $"""
            INSERT INTO blocks (id, blocker_id, blocked_id, created_at)
            VALUES ({Guid.CreateVersion7()}, {userId}, {blocked.Id}, {now})
            ON CONFLICT (blocker_id, blocked_id) DO NOTHING
            """,
            cancellationToken);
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

    private static async Task<NoContent> UnblockUser(
        Guid userId, ClaimsPrincipal principal, UzuDbContext db, CancellationToken cancellationToken)
    {
        // Unknown or not blocked: nothing to do.
        var blockerId = principal.GetUserId();
        await db.Blocks.Where(b => b.BlockerId == blockerId && b.BlockedId == userId).ExecuteDeleteAsync(cancellationToken);
        return TypedResults.NoContent();
    }
}
