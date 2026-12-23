using Uzu.Api.Common;
using Uzu.Api.Features.Blocks;
using Uzu.Api.Features.Messages;
using Uzu.Api.Infrastructure.Persistence;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.EntityFrameworkCore;

namespace Uzu.Api.Features.Conversations;

/// <summary>
/// The shared reads of a conversation's messages, for the conversation endpoints and the walk discussion endpoints. Callers
/// check first that the viewer may read the conversation (<see cref="ConversationAccess"/>).
/// </summary>
internal static class ConversationQueries
{
    /// <summary>
    /// A page of messages of a conversation (V1 contract, V2 spec §1): the most recent ones, or those strictly older than
    /// the message <paramref name="before"/>, returned oldest first; <c>hasMore</c> when older ones exist. A
    /// <paramref name="before"/> that is not a message of this conversation is a validation error.
    /// </summary>
    public static async Task<Results<Ok<MessagePageResponse>, ProblemHttpResult>> MessagePageAsync(
        UzuDbContext db, Guid conversationId, Guid viewerId, Guid? before, int limit, CancellationToken cancellationToken)
    {
        var messages = db.Messages.AsNoTracking().Where(m => m.ConversationId == conversationId);
        if (before is { } beforeId)
        {
            var cursor = await db.Messages.AsNoTracking()
                .Where(m => m.Id == beforeId && m.ConversationId == conversationId)
                .Select(m => new { m.CreatedAt, m.Id })
                .SingleOrDefaultAsync(cancellationToken);
            if (cursor is null)
            {
                return Problems.Validation(nameof(before), "The message does not exist in this thread.");
            }

            // Row value comparison: strictly older in the (created_at, id) order.
            messages = messages.Where(m => EF.Functions.LessThan(
                ValueTuple.Create(m.CreatedAt, m.Id), ValueTuple.Create(cursor.CreatedAt, cursor.Id)));
        }

        // One extra row tells whether older messages exist.
        var page = await messages
            .OrderByDescending(m => m.CreatedAt).ThenByDescending(m => m.Id)
            .Take(limit + 1)
            .Include(m => m.Author)
            .ToListAsync(cancellationToken);
        var hasMore = page.Count > limit;
        var hidden = await BlockQueries.HiddenUserIdSetAsync(db, viewerId, cancellationToken);
        var items = page.Take(limit).Reverse().Select(m => MessageResponse.From(m, viewerId, hidden)).ToList();
        return TypedResults.Ok(new MessagePageResponse(items, hasMore));
    }
}
