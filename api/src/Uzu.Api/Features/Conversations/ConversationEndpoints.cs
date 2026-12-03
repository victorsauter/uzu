using System.Collections.Frozen;
using System.ComponentModel.DataAnnotations;
using System.Security.Claims;
using Uzu.Api.Common;
using Uzu.Api.Features.Blocks;
using Uzu.Api.Features.Messages;
using Uzu.Api.Features.Notifications;
using Uzu.Api.Features.Users;
using Uzu.Api.Infrastructure.Persistence;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.EntityFrameworkCore;

namespace Uzu.Api.Features.Conversations;

/// <summary>
/// Unified conversations (V2 spec §4.13, ADR 0052): the inbox, its unread counts, direct conversations, and reading,
/// writing and marking as read any conversation. Nothing in real time (ADR 0008): the app refreshes, and new messages
/// are pushed (<c>message_posted</c>). An administrator reads a private message only through a report (V2 spec §4.3):
/// these endpoints give them no other access.
/// </summary>
public static class ConversationEndpoints
{
    public const int DefaultListLimit = 50;
    public const int MaxListLimit = 100;

    public static IEndpointRouteBuilder MapConversationEndpoints(this IEndpointRouteBuilder routes)
    {
        var group = routes.MapGroup("").WithTags("Conversations");

        group.MapGet("/me/conversations", ListMyConversations)
            .WithName("listMyConversations")
            .WithSummary("The inbox: walk discussions (upcoming walks, walks ended less than 7 days ago, or with messages), direct and care conversations, most recent activity first (opaque cursor: send 'next' back as 'before').")
            .ProducesValidationProblem()
            .ProducesProblem(StatusCodes.Status400BadRequest);

        group.MapGet("/me/conversations/unread-count", GetMyUnreadCount)
            .WithName("getMyConversationUnreadCount")
            .WithSummary("Unread messages in the inbox: the total and the total per filter (walks, direct, care).");

        group.MapPost("/conversations/direct", StartDirectConversation)
            .WithName("startDirectConversation")
            .WithSummary("Open the direct conversation with a person, or resume the existing one, and post a first message. Allowed between friends and between people who shared a walk or a care request; to write to anyone else, send a friend request.")
            .ProducesValidationProblem()
            .ProducesProblem(StatusCodes.Status403Forbidden)
            .ProducesProblem(StatusCodes.Status404NotFound);

        group.MapGet("/conversations/{id:guid}", GetConversation)
            .WithName("getConversation")
            .WithSummary("A conversation with its members and whether you can write in it (a walk conversation's id is its walk's id).")
            .ProducesProblem(StatusCodes.Status404NotFound);

        group.MapGet("/conversations/{id:guid}/messages", ListConversationMessages)
            .WithName("listConversationMessages")
            .WithSummary("Read a conversation: the most recent messages, or those older than `before` (a message id), oldest first.")
            .ProducesValidationProblem()
            .ProducesProblem(StatusCodes.Status404NotFound);

        group.MapPost("/conversations/{id:guid}/messages", PostConversationMessage)
            .WithName("postConversationMessage")
            .WithSummary("Write in a conversation (1 to 1,000 characters). Refused once the contact is lost (conversation.not_allowed) or the walk cancelled (walk.not_open).")
            .ProducesValidationProblem()
            .ProducesProblem(StatusCodes.Status403Forbidden)
            .ProducesProblem(StatusCodes.Status404NotFound)
            .ProducesProblem(StatusCodes.Status409Conflict);

        group.MapPost("/conversations/{id:guid}/read", MarkConversationRead)
            .WithName("markConversationRead")
            .WithSummary("Mark a conversation as read up to now. Idempotent.")
            .ProducesProblem(StatusCodes.Status404NotFound);

        return routes;
    }

    // Internal: the start-up warm-up runs this very query once so that EF Core compiles it before the first user does.
    internal static async Task<Results<Ok<ConversationPageResponse>, ProblemHttpResult>> ListMyConversations(
        ClaimsPrincipal principal,
        UzuDbContext db,
        TimeProvider timeProvider,
        CancellationToken cancellationToken,
        ConversationFilter filter = ConversationFilter.All,
        string? before = null,
        [Range(1, MaxListLimit)] int limit = DefaultListLimit)
    {
        var userId = principal.GetUserId();
        var now = timeProvider.GetUtcNow();
        var list = $"conversations-{filter}";
        CursorPosition? cursor = null;
        if (before is not null)
        {
            if (!PageCursor.TryDecode(before, list, out var position))
            {
                return PageCursor.Invalid();
            }

            cursor = position;
        }

        await InboxQueries.EnsureRecentWalkConversationsAsync(db, userId, now, cancellationToken);
        var query = InboxQueries.InboxOf(db, userId, now);
        query = filter switch
        {
            ConversationFilter.Walks => query.Where(c => c.Kind == ConversationKind.Walk),
            ConversationFilter.Direct => query.Where(c => c.Kind == ConversationKind.Direct),
            ConversationFilter.Care => query.Where(c => c.Kind == ConversationKind.Care),
            _ => query,
        };
        if (cursor is { } at)
        {
            query = query.Where(c => EF.Functions.LessThan(
                ValueTuple.Create(c.LastMessageAt ?? c.CreatedAt, c.Id), ValueTuple.Create(at.At, at.Id)));
        }

        var page = await query
            .OrderByDescending(c => c.LastMessageAt ?? c.CreatedAt).ThenByDescending(c => c.Id)
            .Take(limit + 1)
            .Select(c => new { c.Id, SortAt = c.LastMessageAt ?? c.CreatedAt })
            .ToListAsync(cancellationToken);
        var shown = page.Take(limit).ToList();
        var items = await InboxQueries.SummariesAsync(db, userId, shown.Select(c => c.Id).ToList(), cancellationToken);
        var next = page.Count > limit ? PageCursor.Encode(list, new CursorPosition(shown[^1].SortAt, shown[^1].Id)) : null;
        return TypedResults.Ok(new ConversationPageResponse(items, next));
    }

    private static async Task<Ok<UnreadCountResponse>> GetMyUnreadCount(
        ClaimsPrincipal principal, UzuDbContext db, TimeProvider timeProvider, CancellationToken cancellationToken) =>
        TypedResults.Ok(await InboxQueries.UnreadCountsAsync(db, principal.GetUserId(), timeProvider.GetUtcNow(), cancellationToken));

    private static async Task<Results<Created<ConversationResponse>, ProblemHttpResult>> StartDirectConversation(
        StartDirectConversationRequest request,
        ClaimsPrincipal principal,
        UzuDbContext db,
        NotificationQueue notifications,
        TimeProvider timeProvider,
        CancellationToken cancellationToken)
    {
        var userId = principal.GetUserId();
        var otherId = request.UserId;
        if (otherId == userId)
        {
            return ConversationAccess.NotAllowed();
        }

        var now = timeProvider.GetUtcNow();
        Message message;
        Guid conversationId;
        await using (var transaction = await db.Database.BeginTransactionAsync(cancellationToken))
        {
            // Lock order: the two accounts first. An unknown, deleted or hidden person is answered like the profile.
            var accounts = await ConversationWrites.LockAccountsAsync(db, [userId, otherId], cancellationToken);
            if (!accounts.ContainsKey(otherId) || await BlockQueries.IsBlockedEitherWayAsync(db, userId, otherId, cancellationToken))
            {
                return Problems.NotFound(ErrorCodes.UserNotFound, "The user does not exist.");
            }

            if (accounts.GetValueOrDefault(userId) != UserStatus.Active)
            {
                return Problems.AccountSuspended();
            }

            if (!await ContactRules.AreInContactAsync(db, userId, otherId, cancellationToken))
            {
                return ConversationAccess.NotAllowed();
            }

            conversationId = await ConversationWrites.OpenDirectAsync(db, userId, otherId, now, cancellationToken);
            message = await ConversationWrites.AddMessageAsync(db, conversationId, userId, request.Text.Trim(), cancellationToken);
            await transaction.CommitAsync(cancellationToken);
        }

        await db.Entry(message).Reference(m => m.Author).LoadAsync(cancellationToken);
        notifications.Enqueue(new NotificationRequest(
            NotificationType.MessagePosted,
            NotificationSubject.ForConversation(conversationId, message.Author!.DisplayName),
            userId,
            [otherId],
            message.Text));

        var readable = await ConversationAccess.FindReadableAsync(db, conversationId, userId, now, cancellationToken);
        if (readable is null)
        {
            // Closed in between (a block): the message is posted, the conversation is no longer readable.
            return ConversationAccess.NotFound();
        }

        return TypedResults.Created($"/api/v1/conversations/{conversationId}", await ResponseAsync(db, readable, userId, cancellationToken));
    }

    private static async Task<Results<Ok<ConversationResponse>, ProblemHttpResult>> GetConversation(
        Guid id, ClaimsPrincipal principal, UzuDbContext db, TimeProvider timeProvider, CancellationToken cancellationToken)
    {
        var userId = principal.GetUserId();
        var readable = await ConversationAccess.FindReadableAsync(db, id, userId, timeProvider.GetUtcNow(), cancellationToken);
        return readable is null ? ConversationAccess.NotFound() : TypedResults.Ok(await ResponseAsync(db, readable, userId, cancellationToken));
    }

    private static async Task<Results<Ok<MessagePageResponse>, ProblemHttpResult>> ListConversationMessages(
        Guid id,
        ClaimsPrincipal principal,
        UzuDbContext db,
        TimeProvider timeProvider,
        CancellationToken cancellationToken,
        Guid? before = null,
        [Range(1, MessageEndpoints.MaxPageSize)] int limit = MessageEndpoints.DefaultPageSize)
    {
        var userId = principal.GetUserId();
        var readable = await ConversationAccess.FindReadableAsync(db, id, userId, timeProvider.GetUtcNow(), cancellationToken);
        return readable is null
            ? ConversationAccess.NotFound()
            : await MessagePageAsync(db, readable.Conversation.Id, userId, before, limit, cancellationToken);
    }

    private static async Task<Results<Created<MessageResponse>, ProblemHttpResult>> PostConversationMessage(
        Guid id,
        CreateMessageRequest request,
        ClaimsPrincipal principal,
        UzuDbContext db,
        NotificationQueue notifications,
        TimeProvider timeProvider,
        CancellationToken cancellationToken)
    {
        var userId = principal.GetUserId();
        var now = timeProvider.GetUtcNow();
        var readable = await ConversationAccess.FindReadableAsync(db, id, userId, now, cancellationToken);
        return readable is null
            ? ConversationAccess.NotFound()
            : await PostAsync(db, notifications, readable, userId, request.Text.Trim(), cancellationToken);
    }

    private static async Task<Results<NoContent, ProblemHttpResult>> MarkConversationRead(
        Guid id, ClaimsPrincipal principal, UzuDbContext db, TimeProvider timeProvider, CancellationToken cancellationToken)
    {
        var userId = principal.GetUserId();
        var now = timeProvider.GetUtcNow();
        var readable = await ConversationAccess.FindReadableAsync(db, id, userId, now, cancellationToken);
        if (readable is null)
        {
            return ConversationAccess.NotFound();
        }

        await ConversationWrites.MarkReadAsync(db, readable.Conversation.Id, userId, now, cancellationToken);
        return TypedResults.NoContent();
    }

    /// <summary>
    /// A page of messages of a conversation (V1 contract, V2 spec §1): the most recent ones, or those strictly older than
    /// the message <paramref name="before"/>, returned oldest first; <c>hasMore</c> when older ones exist. A
    /// <paramref name="before"/> that is not a message of this conversation is a validation error.
    /// </summary>
    internal static async Task<Results<Ok<MessagePageResponse>, ProblemHttpResult>> MessagePageAsync(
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

    /// <summary>
    /// Posts a message in a conversation <paramref name="userId"/> can read, then pushes <c>message_posted</c> to the other
    /// members (not the author, not the people hidden for the author). A direct or care conversation first locks the
    /// accounts of its members (<see cref="ConversationWrites.LockAccountsAsync"/>) and checks the contact again under
    /// the lock: a friendship removed, a block or an account deleted at the same time either happens before (refused) or
    /// waits for the message.
    /// </summary>
    internal static async Task<Results<Created<MessageResponse>, ProblemHttpResult>> PostAsync(
        UzuDbContext db, NotificationQueue notifications, ReadableConversation readable, Guid userId, string text, CancellationToken cancellationToken)
    {
        var conversation = readable.Conversation;
        List<Guid> recipients;
        Message message;
        await using (var transaction = await db.Database.BeginTransactionAsync(cancellationToken))
        {
            if (conversation.Kind == ConversationKind.Walk)
            {
                if (await ConversationAccess.SendProblemAsync(db, readable, userId, cancellationToken) is { } closed)
                {
                    return closed;
                }

                var hidden = await BlockQueries.HiddenUserIdSetAsync(db, userId, cancellationToken);
                recipients = readable.OthersThan(userId).Where(id => !hidden.Contains(id)).ToList();
            }
            else
            {
                var accounts = await ConversationWrites.LockAccountsAsync(db, readable.MemberIds.Append(userId), cancellationToken);
                if (!accounts.TryGetValue(userId, out var status))
                {
                    return ConversationAccess.NotFound();
                }

                if (status != UserStatus.Active)
                {
                    return Problems.AccountSuspended();
                }

                // Read again under the locks: the other member may have deleted their account meanwhile.
                var members = await db.ConversationMembers
                    .Where(m => m.ConversationId == conversation.Id)
                    .Select(m => m.UserId)
                    .ToListAsync(cancellationToken);
                if (!members.Contains(userId))
                {
                    return ConversationAccess.NotFound();
                }

                var current = readable with { MemberIds = members };
                if (await ConversationAccess.SendProblemAsync(db, current, userId, cancellationToken) is { } closed)
                {
                    return closed;
                }

                recipients = current.OthersThan(userId).ToList();
            }

            message = await ConversationWrites.AddMessageAsync(db, conversation.Id, userId, text, cancellationToken);
            await transaction.CommitAsync(cancellationToken);
        }

        await db.Entry(message).Reference(m => m.Author).LoadAsync(cancellationToken);
        var title = conversation.Kind switch
        {
            ConversationKind.Walk => readable.Walk!.Title,
            ConversationKind.Care => InboxQueries.Title(
                ConversationKind.Care,
                await db.CareApplications
                    .Where(a => a.Id == conversation.CareApplicationId)
                    .Select(a => (CareKind?)a.CareRequest.Kind)
                    .SingleOrDefaultAsync(cancellationToken),
                message.Author!.DisplayName),
            _ => message.Author!.DisplayName,
        };
        notifications.Enqueue(new NotificationRequest(
            NotificationType.MessagePosted, NotificationSubject.ForConversation(conversation.Id, title), userId, recipients, message.Text));

        // The author of the message is the reader: nobody is hidden from themselves.
        return TypedResults.Created((string?)null, MessageResponse.From(message, userId, FrozenSet<Guid>.Empty));
    }

    /// <summary>The full response of a conversation the reader can read: summary, members and <c>canSend</c>.</summary>
    private static async Task<ConversationResponse> ResponseAsync(UzuDbContext db, ReadableConversation readable, Guid userId, CancellationToken cancellationToken)
    {
        var summary = (await InboxQueries.SummariesAsync(db, userId, [readable.Conversation.Id], cancellationToken)).Single();
        var memberIds = readable.MemberIds.ToList();
        var members = await db.Users.AsNoTracking()
            .Where(u => memberIds.Contains(u.Id))
            .OrderBy(u => u.DisplayName).ThenBy(u => u.Id)
            .ToListAsync(cancellationToken);
        var canSend = await ConversationAccess.SendProblemAsync(db, readable, userId, cancellationToken) is null;
        return ConversationResponse.From(summary, members.Select(UserSummaryResponse.From).ToList(), canSend);
    }
}
