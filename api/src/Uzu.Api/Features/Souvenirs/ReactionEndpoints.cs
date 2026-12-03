using System.ComponentModel.DataAnnotations;
using System.Security.Claims;
using Uzu.Api.Common;
using Uzu.Api.Features.Notifications;
using Uzu.Api.Features.Users;
using Uzu.Api.Features.Walks;
using Uzu.Api.Infrastructure.Persistence;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.EntityFrameworkCore;

namespace Uzu.Api.Features.Souvenirs;

/// <summary>
/// Paws on souvenirs (V2 spec §4.7, ADR 0051): one per person and per souvenir, <c>PUT</c> and <c>DELETE</c> idempotent.
/// A souvenir the caller cannot read answers 404 <c>souvenir.not_found</c> for each of them
/// (<see cref="SouvenirQueries.CanReadAsync"/>). The author is told by <c>souvenir_pawed</c>, at most once an hour.
/// </summary>
public static class ReactionEndpoints
{
    public const int DefaultListLimit = 50;
    public const int MaxListLimit = 100;

    public static IEndpointRouteBuilder MapReactionEndpoints(this IEndpointRouteBuilder routes)
    {
        var group = routes.MapGroup("/souvenirs/{id:guid}").WithTags("Souvenirs");

        group.MapPut("/paw", PawSouvenir)
            .WithName("pawSouvenir")
            .WithSummary("Put your paw on a souvenir you can read. Idempotent: a second call changes nothing and notifies nobody. The author is told once an hour at most.")
            .ProducesProblem(StatusCodes.Status404NotFound);

        group.MapDelete("/paw", UnpawSouvenir)
            .WithName("unpawSouvenir")
            .WithSummary("Take your paw back. Idempotent: no paw is not an error.")
            .ProducesProblem(StatusCodes.Status404NotFound);

        group.MapGet("/paws", ListPaws)
            .WithName("listSouvenirPaws")
            .WithSummary("The people who put a paw on a souvenir you can read, newest first, without hidden or suspended people (who are not in pawCount either); limit 1 to 100, 50 by default.")
            .ProducesValidationProblem()
            .ProducesProblem(StatusCodes.Status404NotFound);

        return routes;
    }

    private static async Task<Results<NoContent, ProblemHttpResult>> PawSouvenir(
        Guid id,
        ClaimsPrincipal principal,
        UzuDbContext db,
        NotificationQueue notifications,
        TimeProvider timeProvider,
        CancellationToken cancellationToken)
    {
        var userId = principal.GetUserId();
        var now = timeProvider.GetUtcNow();
        bool added;
        await using (var transaction = await db.Database.BeginTransactionAsync(cancellationToken))
        {
            var target = await SouvenirSocial.LockAsync(db, userId, id, cancellationToken);
            if (target.Problem is not null)
            {
                return target.Problem;
            }

            // The account lock serialises this person's writes: no other call can insert this paw between the two steps.
            added = !await db.SouvenirReactions.AnyAsync(r => r.SouvenirId == id && r.UserId == userId, cancellationToken);
            if (added)
            {
                db.SouvenirReactions.Add(new SouvenirReaction { SouvenirId = id, UserId = userId });
                await db.SaveChangesAsync(cancellationToken);
            }

            await transaction.CommitAsync(cancellationToken);
        }

        if (added)
        {
            await SouvenirSocial.NotifyPawAsync(db, notifications, id, userId, WalkEndpoints.TruncateToMicroseconds(now), cancellationToken);
        }

        return TypedResults.NoContent();
    }

    private static async Task<Results<NoContent, ProblemHttpResult>> UnpawSouvenir(
        Guid id, ClaimsPrincipal principal, UzuDbContext db, CancellationToken cancellationToken)
    {
        var userId = principal.GetUserId();
        if (!await SouvenirQueries.CanReadAsync(db, id, userId, cancellationToken))
        {
            return SouvenirEndpoints.SouvenirNotFound();
        }

        await db.SouvenirReactions.Where(r => r.SouvenirId == id && r.UserId == userId).ExecuteDeleteAsync(cancellationToken);
        return TypedResults.NoContent();
    }

    private static async Task<Results<Ok<List<UserSummaryResponse>>, ProblemHttpResult>> ListPaws(
        Guid id,
        ClaimsPrincipal principal,
        UzuDbContext db,
        CancellationToken cancellationToken,
        [Range(1, MaxListLimit)] int limit = DefaultListLimit)
    {
        var viewerId = principal.GetUserId();
        if (!await SouvenirQueries.CanReadAsync(db, id, viewerId, cancellationToken))
        {
            return SouvenirEndpoints.SouvenirNotFound();
        }

        var people = await SouvenirQueries.VisiblePaws(db, viewerId)
            .Where(r => r.SouvenirId == id)
            .OrderByDescending(r => r.CreatedAt).ThenByDescending(r => r.UserId)
            .Take(limit)
            .Select(r => r.User)
            .AsNoTracking()
            .ToListAsync(cancellationToken);
        return TypedResults.Ok(people.Select(UserSummaryResponse.From).ToList());
    }
}
