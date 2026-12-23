using System.ComponentModel.DataAnnotations;
using System.Security.Claims;
using Uzu.Api.Common;
using Uzu.Api.Features.Blocks;
using Uzu.Api.Features.Conversations;
using Uzu.Api.Features.Notifications;
using Uzu.Api.Features.Users;
using Uzu.Api.Features.Walks;
using Uzu.Api.Infrastructure.Persistence;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;

namespace Uzu.Api.Features.Friends;

/// <summary>
/// Friends and friend requests (V2 spec §4.6, ADR 0056). One row per pair (<see cref="Friendship"/>); every write takes
/// the pair lock first (<see cref="FriendshipWrites.LockPairAsync"/>). A block in either direction never shows: a request
/// towards a hidden person answers like a success and creates a row already ignored, exactly what an ignored request
/// looks like to its sender; ignoring tells nobody.
/// </summary>
public static class FriendEndpoints
{
    public const int DefaultListLimit = 50;
    public const int MaxListLimit = 100;

    private const string FriendsList = "friends";
    private const string ReceivedList = "friend-requests-received";
    private const string SentList = "friend-requests-sent";

    public static IEndpointRouteBuilder MapFriendEndpoints(this IEndpointRouteBuilder routes)
    {
        var group = routes.MapGroup("").WithTags("Friends");

        group.MapPost("/friend-requests", SendFriendRequest)
            .WithName("sendFriendRequest")
            .WithSummary("Send a friend request with an optional message of at most 300 characters. If the person already asked you, you become friends at once (state Friend) and your direct conversation opens with both messages. At most 30 pending sent requests, ignored ones included.")
            .ProducesValidationProblem()
            .ProducesProblem(StatusCodes.Status403Forbidden)
            .ProducesProblem(StatusCodes.Status404NotFound)
            .ProducesProblem(StatusCodes.Status409Conflict);

        group.MapPost("/friend-requests/{id:guid}/accept", AcceptFriendRequest)
            .WithName("acceptFriendRequest")
            .WithSummary("Accept a friend request sent to you, even one you ignored: you become friends, and your direct conversation opens with the request's message.")
            .ProducesProblem(StatusCodes.Status403Forbidden)
            .ProducesProblem(StatusCodes.Status404NotFound);

        group.MapPost("/friend-requests/{id:guid}/ignore", IgnoreFriendRequest)
            .WithName("ignoreFriendRequest")
            .WithSummary("Ignore a friend request sent to you: it leaves your received requests, nobody is told, and its sender still sees it sent. Idempotent.")
            .ProducesProblem(StatusCodes.Status403Forbidden)
            .ProducesProblem(StatusCodes.Status404NotFound);

        group.MapDelete("/friend-requests/{id:guid}", CancelFriendRequest)
            .WithName("cancelFriendRequest")
            .WithSummary("Cancel a pending friend request you sent (ignored ones included). A new request is possible afterwards.")
            .ProducesProblem(StatusCodes.Status403Forbidden)
            .ProducesProblem(StatusCodes.Status404NotFound);

        group.MapDelete("/friends/{userId:guid}", RemoveFriend)
            .WithName("removeFriend")
            .WithSummary("Remove a friend. Nobody is told.")
            .ProducesProblem(StatusCodes.Status403Forbidden)
            .ProducesProblem(StatusCodes.Status404NotFound);

        group.MapGet("/me/friends", ListMyFriends)
            .WithName("listMyFriends")
            .WithSummary("List the signed-in user's friends, most recent friendship first (opaque cursor: send 'next' back as 'before').")
            .ProducesProblem(StatusCodes.Status400BadRequest);

        group.MapGet("/users/{id:guid}/friends", ListUserFriends)
            .WithName("listUserFriends")
            .WithSummary("List a person's friends, most recent friendship first; reserved to the person and their friends (403 friend.list_private otherwise).")
            .ProducesProblem(StatusCodes.Status400BadRequest)
            .ProducesProblem(StatusCodes.Status403Forbidden)
            .ProducesProblem(StatusCodes.Status404NotFound);

        group.MapGet("/me/friend-requests", ListMyFriendRequests)
            .WithName("listMyFriendRequests")
            .WithSummary("List pending friend requests, most recent first: Received excludes the requests you ignored, Sent includes every request you sent that is still pending.")
            .ProducesProblem(StatusCodes.Status400BadRequest);

        group.MapGet("/me/friend-suggestions", ListMyFriendSuggestions)
            .WithName("listMyFriendSuggestions")
            .WithSummary("Suggest people to add: those you walked with, then friends of your friends; sorted by walks together, then friends in common.")
            .ProducesValidationProblem();

        return routes;
    }

    private static async Task<Results<Ok<FriendRequestResultResponse>, ProblemHttpResult>> SendFriendRequest(
        SendFriendRequestRequest request,
        ClaimsPrincipal principal,
        UzuDbContext db,
        NotificationQueue notifications,
        IOptions<FriendOptions> options,
        TimeProvider timeProvider,
        CancellationToken cancellationToken)
    {
        var userId = principal.GetUserId();
        var addresseeId = request.UserId;
        if (addresseeId == userId)
        {
            return Problems.Conflict(ErrorCodes.FriendSelf, "You cannot send a friend request to yourself.");
        }

        var message = string.IsNullOrWhiteSpace(request.Message) ? null : request.Message.Trim();
        var now = WalkEndpoints.TruncateToMicroseconds(timeProvider.GetUtcNow());
        NotificationRequest? notification = null;
        FriendRequestResultResponse result;

        await using (var transaction = await db.Database.BeginTransactionAsync(cancellationToken))
        {
            // An unknown or deleted addressee is the only "not found": a hidden one is answered like any other (spec §4.6).
            if (!await FriendshipWrites.LockPairAsync(db, userId, addresseeId, cancellationToken))
            {
                return Problems.NotFound(ErrorCodes.UserNotFound, "The user does not exist.");
            }

            var hidden = await BlockQueries.IsBlockedEitherWayAsync(db, userId, addresseeId, cancellationToken);
            var pairKey = Friendship.PairKeyOf(userId, addresseeId);
            var existing = await db.Friendships.SingleOrDefaultAsync(f => f.PairKey == pairKey, cancellationToken);
            if (existing is { Status: FriendshipStatus.Accepted })
            {
                return Problems.Conflict(ErrorCodes.FriendAlreadyFriends, "You are already friends.");
            }

            if (existing is not null && existing.RequesterId == userId)
            {
                return Problems.Conflict(ErrorCodes.FriendAlreadyRequested, "You already sent a friend request to this person.");
            }

            if (existing is not null)
            {
                // Crossing requests: the other person asked first. With a block, their request stays ignored and nothing
                // happens, answered like a request sent (spec §4.6, §7.2).
                if (hidden)
                {
                    existing.IgnoredAt ??= now;
                    result = new FriendRequestResultResponse(existing.Id, FriendshipState.RequestSent);
                }
                else
                {
                    existing.Status = FriendshipStatus.Accepted;
                    existing.AcceptedAt = now;
                    result = new FriendRequestResultResponse(existing.Id, FriendshipState.Friend);
                    notification = Accepted(userId, existing.RequesterId);

                    // The direct conversation opens with the waiting request's message, then the one just written (V2 spec §4.13).
                    var conversationId = await OpenConversationAsync(db, existing, now, cancellationToken);
                    if (message is not null)
                    {
                        await ConversationWrites.AddMessageAsync(db, conversationId, userId, message, cancellationToken);
                    }
                }
            }
            else
            {
                var pendingSent = await db.Friendships
                    .CountAsync(f => f.RequesterId == userId && f.Status == FriendshipStatus.Pending, cancellationToken);
                if (pendingSent >= options.Value.MaxPendingSent)
                {
                    return Problems.Conflict(ErrorCodes.FriendPendingLimit, "Too many pending friend requests: cancel one or wait for an answer.");
                }

                var friendship = new Friendship
                {
                    RequesterId = userId,
                    AddresseeId = addresseeId,
                    PairKey = pairKey,
                    Message = message,
                    // Towards or from a hidden person: created already ignored, nobody told (indistinguishable).
                    IgnoredAt = hidden ? now : null,
                };
                db.Friendships.Add(friendship);
                result = new FriendRequestResultResponse(friendship.Id, FriendshipState.RequestSent);
                if (!hidden)
                {
                    notification = new NotificationRequest(
                        NotificationType.FriendRequest, NotificationSubject.ForFriendRequests(userId), userId, [addresseeId]);
                }
            }

            await db.SaveChangesAsync(cancellationToken);
            await transaction.CommitAsync(cancellationToken);
        }

        if (notification is not null)
        {
            notifications.Enqueue(notification);
        }

        return TypedResults.Ok(result);
    }

    private static async Task<Results<Ok<FriendRequestResultResponse>, ProblemHttpResult>> AcceptFriendRequest(
        Guid id, ClaimsPrincipal principal, UzuDbContext db, NotificationQueue notifications, TimeProvider timeProvider, CancellationToken cancellationToken)
    {
        var userId = principal.GetUserId();
        var now = WalkEndpoints.TruncateToMicroseconds(timeProvider.GetUtcNow());
        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
        var friendship = await LockReceivedAsync(db, id, userId, cancellationToken);

        // Between two people one of whom blocked the other, the request does not exist (spec §4.6).
        if (friendship is null || await BlockQueries.IsBlockedEitherWayAsync(db, userId, friendship.RequesterId, cancellationToken))
        {
            return FriendNotFound();
        }

        friendship.Status = FriendshipStatus.Accepted;
        friendship.AcceptedAt = now;
        await OpenConversationAsync(db, friendship, now, cancellationToken);
        await db.SaveChangesAsync(cancellationToken);
        await transaction.CommitAsync(cancellationToken);
        notifications.Enqueue(Accepted(userId, friendship.RequesterId));
        return TypedResults.Ok(new FriendRequestResultResponse(friendship.Id, FriendshipState.Friend));
    }

    private static async Task<Results<NoContent, ProblemHttpResult>> IgnoreFriendRequest(
        Guid id, ClaimsPrincipal principal, UzuDbContext db, TimeProvider timeProvider, CancellationToken cancellationToken)
    {
        var userId = principal.GetUserId();
        var now = WalkEndpoints.TruncateToMicroseconds(timeProvider.GetUtcNow());
        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
        var friendship = await LockReceivedAsync(db, id, userId, cancellationToken);
        if (friendship is null || await BlockQueries.IsBlockedEitherWayAsync(db, userId, friendship.RequesterId, cancellationToken))
        {
            return FriendNotFound();
        }

        // Silent and idempotent: the first date is kept, nobody is told.
        friendship.IgnoredAt ??= now;
        await db.SaveChangesAsync(cancellationToken);
        await transaction.CommitAsync(cancellationToken);
        return TypedResults.NoContent();
    }

    private static async Task<Results<NoContent, ProblemHttpResult>> CancelFriendRequest(
        Guid id, ClaimsPrincipal principal, UzuDbContext db, CancellationToken cancellationToken)
    {
        var userId = principal.GetUserId();
        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
        var friendship = await LockAsync(db, id, cancellationToken);

        // No block check: the sender of a request created ignored cancels it like any ignored request.
        if (friendship is null || friendship.RequesterId != userId || friendship.Status != FriendshipStatus.Pending)
        {
            return FriendNotFound();
        }

        db.Friendships.Remove(friendship);
        await db.SaveChangesAsync(cancellationToken);
        await transaction.CommitAsync(cancellationToken);
        return TypedResults.NoContent();
    }

    private static async Task<Results<NoContent, ProblemHttpResult>> RemoveFriend(
        Guid userId, ClaimsPrincipal principal, UzuDbContext db, CancellationToken cancellationToken)
    {
        var meId = principal.GetUserId();
        if (userId == meId)
        {
            return FriendNotFound();
        }

        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
        if (!await FriendshipWrites.LockPairAsync(db, meId, userId, cancellationToken))
        {
            return FriendNotFound();
        }

        // Silent: the row disappears, nobody is told.
        var pairKey = Friendship.PairKeyOf(meId, userId);
        var removed = await db.Friendships
            .Where(f => f.PairKey == pairKey && f.Status == FriendshipStatus.Accepted)
            .ExecuteDeleteAsync(cancellationToken);
        await transaction.CommitAsync(cancellationToken);
        return removed == 0 ? FriendNotFound() : TypedResults.NoContent();
    }

    private static async Task<Results<Ok<FriendPageResponse>, ProblemHttpResult>> ListMyFriends(
        ClaimsPrincipal principal,
        UzuDbContext db,
        CancellationToken cancellationToken,
        string? before = null,
        [Range(1, MaxListLimit)] int limit = DefaultListLimit)
    {
        var userId = principal.GetUserId();
        return await FriendPageAsync(db, userId, userId, before, limit, cancellationToken);
    }

    private static async Task<Results<Ok<FriendPageResponse>, ProblemHttpResult>> ListUserFriends(
        Guid id,
        ClaimsPrincipal principal,
        UzuDbContext db,
        CancellationToken cancellationToken,
        string? before = null,
        [Range(1, MaxListLimit)] int limit = DefaultListLimit)
    {
        // Same answer as the profile for an unknown, deleted or hidden person (spec §4.4).
        var viewerId = principal.GetUserId();
        var exists = await db.Users.WhereNotHidden(db, viewerId, u => u.Id).AnyAsync(u => u.Id == id, cancellationToken);
        if (!exists)
        {
            return Problems.NotFound(ErrorCodes.UserNotFound, "The user does not exist.");
        }

        if (id != viewerId && !await FriendQueries.AreFriendsAsync(db, viewerId, id, cancellationToken))
        {
            return Problems.Forbidden(ErrorCodes.FriendListPrivate, "Only this person and their friends can see their friends.");
        }

        return await FriendPageAsync(db, id, viewerId, before, limit, cancellationToken);
    }

    /// <summary>
    /// The friends of <paramref name="userId"/> that <paramref name="viewerId"/> may see
    /// (<see cref="FriendQueries.FriendIdsOf(UzuDbContext, Guid, Guid)"/>), most recent friendship first.
    /// </summary>
    private static async Task<Results<Ok<FriendPageResponse>, ProblemHttpResult>> FriendPageAsync(
        UzuDbContext db, Guid userId, Guid viewerId, string? before, int limit, CancellationToken cancellationToken)
    {
        var visible = FriendQueries.FriendIdsOf(db, userId, viewerId);
        var rows = db.Friendships.AsNoTracking()
            .Where(f => f.Status == FriendshipStatus.Accepted && (f.RequesterId == userId || f.AddresseeId == userId))
            .Where(f => visible.Contains(f.RequesterId == userId ? f.AddresseeId : f.RequesterId));
        if (before is not null)
        {
            if (!PageCursor.TryDecode(before, FriendsList, out var cursor))
            {
                return PageCursor.Invalid();
            }

            rows = rows.Where(f => EF.Functions.LessThan(
                ValueTuple.Create(f.AcceptedAt!.Value, f.Id), ValueTuple.Create(cursor.At, cursor.Id)));
        }

        var page = await rows
            .OrderByDescending(f => f.AcceptedAt).ThenByDescending(f => f.Id)
            .Take(limit + 1)
            .Include(f => f.Requester)
            .Include(f => f.Addressee)
            .ToListAsync(cancellationToken);
        var items = page.Take(limit)
            .Select(f => new FriendResponse(
                f.Id,
                UserSummaryResponse.From(f.RequesterId == userId ? f.Addressee : f.Requester),
                f.AcceptedAt!.Value))
            .ToList();
        var next = page.Count > limit ? PageCursor.Encode(FriendsList, new CursorPosition(items[^1].FriendsSince, items[^1].FriendshipId)) : null;
        return TypedResults.Ok(new FriendPageResponse(items, next));
    }

    private static async Task<Results<Ok<FriendRequestPageResponse>, ProblemHttpResult>> ListMyFriendRequests(
        ClaimsPrincipal principal,
        UzuDbContext db,
        CancellationToken cancellationToken,
        FriendRequestDirection direction,
        string? before = null,
        [Range(1, MaxListLimit)] int limit = DefaultListLimit)
    {
        var userId = principal.GetUserId();
        var list = direction == FriendRequestDirection.Received ? ReceivedList : SentList;
        var active = db.Users.Where(u => u.Status == UserStatus.Active).Select(u => u.Id);
        var pending = db.Friendships.AsNoTracking().Where(f => f.Status == FriendshipStatus.Pending);

        // The other person must be active in both. Received: ignored ones and hidden people excluded. Sent: ignored ones
        // included, so that the sender never sees an ignore, and people who blocked the sender too: a request missing here
        // would tell them about the block (ADR 0048, point 4). Hence no WhereNotHidden: only the sender's own blocks hide.
        var rows = direction == FriendRequestDirection.Received
            ? pending.Where(f => f.AddresseeId == userId && f.IgnoredAt == null && active.Contains(f.RequesterId))
                .WhereNotHidden(db, userId, f => f.RequesterId)
            : pending.Where(f => f.RequesterId == userId && active.Contains(f.AddresseeId)
                && !db.Blocks.Any(b => b.BlockerId == userId && b.BlockedId == f.AddresseeId));
        if (before is not null)
        {
            if (!PageCursor.TryDecode(before, list, out var cursor))
            {
                return PageCursor.Invalid();
            }

            rows = rows.Where(f => EF.Functions.LessThan(ValueTuple.Create(f.CreatedAt, f.Id), ValueTuple.Create(cursor.At, cursor.Id)));
        }

        var page = await rows
            .OrderByDescending(f => f.CreatedAt).ThenByDescending(f => f.Id)
            .Take(limit + 1)
            .Include(f => f.Requester)
            .Include(f => f.Addressee)
            .ToListAsync(cancellationToken);
        var items = page.Take(limit)
            .Select(f => new FriendRequestResponse(
                f.Id,
                direction,
                UserSummaryResponse.From(direction == FriendRequestDirection.Received ? f.Requester : f.Addressee),
                f.MessageRemovedAt is null ? f.Message : null,
                f.CreatedAt))
            .ToList();
        var next = page.Count > limit ? PageCursor.Encode(list, new CursorPosition(items[^1].CreatedAt, items[^1].Id)) : null;
        return TypedResults.Ok(new FriendRequestPageResponse(items, next));
    }

    private static async Task<Ok<List<FriendSuggestionResponse>>> ListMyFriendSuggestions(
        ClaimsPrincipal principal,
        UzuDbContext db,
        TimeProvider timeProvider,
        CancellationToken cancellationToken,
        [Range(1, FriendSuggestions.MaxLimit)] int limit = FriendSuggestions.DefaultLimit) =>
        TypedResults.Ok(await FriendSuggestions.ForAsync(db, principal.GetUserId(), limit, timeProvider.GetUtcNow(), cancellationToken));

    /// <summary>The row with this id, locked with its pair; null when it does not exist (any more).</summary>
    private static async Task<Friendship?> LockAsync(UzuDbContext db, Guid id, CancellationToken cancellationToken)
    {
        var pair = await db.Friendships.AsNoTracking()
            .Where(f => f.Id == id)
            .Select(f => new { f.RequesterId, f.AddresseeId })
            .SingleOrDefaultAsync(cancellationToken);
        if (pair is null || !await FriendshipWrites.LockPairAsync(db, pair.RequesterId, pair.AddresseeId, cancellationToken))
        {
            return null;
        }

        // Read again under the lock: a concurrent cancel, accept, removal or block may have changed it.
        return await db.Friendships.SingleOrDefaultAsync(f => f.Id == id, cancellationToken);
    }

    /// <summary>A pending request sent to <paramref name="userId"/>, ignored or not, locked with its pair.</summary>
    private static async Task<Friendship?> LockReceivedAsync(UzuDbContext db, Guid id, Guid userId, CancellationToken cancellationToken)
    {
        var friendship = await LockAsync(db, id, cancellationToken);
        return friendship is { Status: FriendshipStatus.Pending } && friendship.AddresseeId == userId ? friendship : null;
    }

    /// <summary>
    /// Accepting a friend request opens the pair's direct conversation (created, or the existing one) and places the
    /// request's message in it, authored by the requester and dated now, unless there is none or an administrator removed
    /// it (V2 spec §4.6, §4.13). Runs under the pair lock, in the acceptance's transaction; nobody is notified of that
    /// message: its author is told of the acceptance, and its addressee is the one accepting.
    /// </summary>
    private static async Task<Guid> OpenConversationAsync(UzuDbContext db, Friendship friendship, DateTimeOffset now, CancellationToken cancellationToken)
    {
        var conversationId = await ConversationWrites.OpenDirectAsync(db, friendship.RequesterId, friendship.AddresseeId, now, cancellationToken);
        if (friendship.Message is { } message && friendship.MessageRemovedAt is null)
        {
            await ConversationWrites.AddMessageAsync(db, conversationId, friendship.RequesterId, message, cancellationToken);
        }

        return conversationId;
    }

    private static NotificationRequest Accepted(Guid accepterId, Guid requesterId) =>
        new(NotificationType.FriendAccepted, NotificationSubject.ForUser(accepterId), accepterId, [requesterId]);

    private static ProblemHttpResult FriendNotFound() =>
        Problems.NotFound(ErrorCodes.FriendNotFound, "The friend request or friendship does not exist.");
}
