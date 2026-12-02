using System.ComponentModel.DataAnnotations;
using System.Security.Claims;
using Uzu.Api.Common;
using Uzu.Api.Features.Conversations;
using Uzu.Api.Features.Notifications;
using Uzu.Api.Features.Walks;
using Uzu.Api.Infrastructure.Persistence;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.EntityFrameworkCore;

namespace Uzu.Api.Features.Messages;

public static class MessageEndpoints
{
    public const int DefaultPageSize = 50;
    public const int MaxPageSize = 100;

    public static IEndpointRouteBuilder MapMessageEndpoints(this IEndpointRouteBuilder routes)
    {
        var group = routes.MapGroup("/walks/{id:guid}/messages").WithTags("Messages");

        group.MapGet("", ListMessages)
            .WithName("listMessages")
            .WithSummary("Read a walk's discussion (organizer and owners of accepted dogs): the most recent messages, or those older than `before`, oldest first. Same as the walk's conversation, whose id is the walk's id.")
            .ProducesValidationProblem()
            .ProducesProblem(StatusCodes.Status403Forbidden)
            .ProducesProblem(StatusCodes.Status404NotFound);

        group.MapPost("", PostMessage)
            .WithName("postMessage")
            .WithSummary("Write in a walk's discussion (organizer and owners of accepted dogs). Refused once the walk is cancelled.")
            .ProducesValidationProblem()
            .ProducesProblem(StatusCodes.Status403Forbidden)
            .ProducesProblem(StatusCodes.Status404NotFound)
            .ProducesProblem(StatusCodes.Status409Conflict);

        return routes;
    }

    private static async Task<Results<Ok<MessagePageResponse>, ProblemHttpResult>> ListMessages(
        Guid id,
        ClaimsPrincipal principal,
        UzuDbContext db,
        CancellationToken cancellationToken,
        Guid? before = null,
        [Range(1, MaxPageSize)] int limit = DefaultPageSize)
    {
        var userId = principal.GetUserId();
        var (walk, problem) = await FindThreadAsync(db, id, userId, cancellationToken);
        if (walk is null)
        {
            return problem!;
        }

        // The walk's conversation has the walk's id (ADR 0052): no row yet simply means no message yet.
        return await ConversationEndpoints.MessagePageAsync(db, id, userId, before, limit, cancellationToken);
    }

    private static async Task<Results<Created<MessageResponse>, ProblemHttpResult>> PostMessage(
        Guid id,
        CreateMessageRequest request,
        ClaimsPrincipal principal,
        UzuDbContext db,
        NotificationQueue notifications,
        TimeProvider timeProvider,
        CancellationToken cancellationToken)
    {
        var userId = principal.GetUserId();
        var (walk, problem) = await FindThreadAsync(db, id, userId, cancellationToken);
        if (walk is null)
        {
            return problem!;
        }

        // A cancelled walk's thread stays readable but is closed.
        if (walk.Status == WalkStatus.Cancelled)
        {
            return RegistrationRules.NotOpen();
        }

        // Delegated to the walk's conversation, created with its first message (ADR 0052).
        var readable = await ConversationAccess.FindReadableAsync(db, id, userId, timeProvider.GetUtcNow(), cancellationToken);
        if (readable is null)
        {
            return Problems.Forbidden(ErrorCodes.MessageForbidden, "Only the organizer and the owners of accepted dogs can use this thread.");
        }

        return await ConversationEndpoints.PostAsync(db, notifications, readable, userId, request.Text.Trim(), cancellationToken);
    }

    /// <summary>
    /// The walk whose thread <paramref name="userId"/> may read and write (spec §4.4): 404
    /// <c>walk.not_found</c>, or 403 <c>message.forbidden</c> unless they organise the walk or
    /// own a dog whose registration is accepted (<see cref="ConversationAccess.WalkMemberIds"/>).
    /// </summary>
    private static async Task<(Walk? Walk, ProblemHttpResult? Problem)> FindThreadAsync(
        UzuDbContext db, Guid walkId, Guid userId, CancellationToken cancellationToken)
    {
        var walk = await db.Walks.AsNoTracking().SingleOrDefaultAsync(w => w.Id == walkId, cancellationToken);
        if (walk is null)
        {
            return (null, WalkEndpoints.WalkNotFound());
        }

        if (await ConversationAccess.IsWalkMemberAsync(db, walkId, userId, cancellationToken))
        {
            return (walk, null);
        }

        return (null, Problems.Forbidden(ErrorCodes.MessageForbidden, "Only the organizer and the owners of accepted dogs can use this thread."));
    }
}
