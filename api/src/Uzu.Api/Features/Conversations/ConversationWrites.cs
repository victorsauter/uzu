using System.Collections.Frozen;
using Uzu.Api.Common;
using Uzu.Api.Features.Blocks;
using Uzu.Api.Features.Friends;
using Uzu.Api.Features.Messages;
using Uzu.Api.Features.Notifications;
using Uzu.Api.Features.Users;
using Uzu.Api.Infrastructure.Persistence;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.EntityFrameworkCore;

namespace Uzu.Api.Features.Conversations;

/// <summary>
/// The shared writes of conversations. Creating one is idempotent and safe under concurrency: the unique keys
/// (<c>walk_id</c>, <c>direct_key</c>, the member key) decide, through <c>INSERT … ON CONFLICT DO NOTHING</c>, so that two
/// people opening the same direct conversation at once share one row.
/// </summary>
internal static class ConversationWrites
{
    /// <summary>Creates the missing conversations of these walks (each with its walk's id); existing ones are left alone.</summary>
    public static async Task EnsureWalkConversationsAsync(
        UzuDbContext db, IReadOnlyCollection<Guid> walkIds, DateTimeOffset now, CancellationToken cancellationToken)
    {
        if (walkIds.Count == 0)
        {
            return;
        }

        var ids = walkIds.Distinct().ToArray();
        var at = now.ToUniversalTime().TruncateToMicroseconds();
        await db.Database.ExecuteSqlAsync(
            $"""
            INSERT INTO conversations (id, kind, walk_id, created_at)
            SELECT w.id, 'Walk', w.id, {at} FROM walks w WHERE w.id = ANY({ids})
            ON CONFLICT DO NOTHING
            """,
            cancellationToken);
    }

    /// <summary>
    /// The direct conversation of <paramref name="a"/> and <paramref name="b"/>, created with its two members if it does
    /// not exist. Callers check <see cref="ContactRules"/> first and hold both account locks.
    /// </summary>
    public static async Task<Guid> OpenDirectAsync(UzuDbContext db, Guid a, Guid b, DateTimeOffset now, CancellationToken cancellationToken)
    {
        var key = Friendship.PairKeyOf(a, b);
        var id = Guid.CreateVersion7();
        var at = now.ToUniversalTime().TruncateToMicroseconds();
        await db.Database.ExecuteSqlAsync(
            $"""
            INSERT INTO conversations (id, kind, direct_key, created_at) VALUES ({id}, 'Direct', {key}, {at})
            ON CONFLICT (direct_key) DO NOTHING
            """,
            cancellationToken);
        var conversationId = await db.Conversations.Where(c => c.DirectKey == key).Select(c => c.Id).SingleAsync(cancellationToken);
        Guid[] members = [a, b];
        await db.Database.ExecuteSqlAsync(
            $"""
            INSERT INTO conversation_members (conversation_id, user_id)
            SELECT {conversationId}, member FROM unnest({members}) AS member
            ON CONFLICT DO NOTHING
            """,
            cancellationToken);
        return conversationId;
    }

    /// <summary>
    /// Adds a message (saving every pending change of <paramref name="db"/>) and moves the conversation's
    /// <c>lastMessageAt</c> forward. Its <c>createdAt</c> is the instant of the save.
    /// </summary>
    public static async Task<Message> AddMessageAsync(
        UzuDbContext db, Guid conversationId, Guid? authorId, string text, CancellationToken cancellationToken)
    {
        var message = new Message { ConversationId = conversationId, AuthorId = authorId, Text = text };
        db.Messages.Add(message);
        await db.SaveChangesAsync(cancellationToken);
        await db.Conversations
            .Where(c => c.Id == conversationId && (c.LastMessageAt == null || c.LastMessageAt < message.CreatedAt))
            .ExecuteUpdateAsync(s => s.SetProperty(c => c.LastMessageAt, message.CreatedAt), cancellationToken);
        return message;
    }

    /// <summary>
    /// Moves the read marker of <paramref name="userId"/> to <paramref name="at"/>, never backwards; creates the row of a
    /// walk member. Idempotent. Callers check that the user may read the conversation.
    /// </summary>
    public static Task MarkReadAsync(UzuDbContext db, Guid conversationId, Guid userId, DateTimeOffset at, CancellationToken cancellationToken)
    {
        var readAt = at.ToUniversalTime().TruncateToMicroseconds();
        return db.Database.ExecuteSqlAsync(
            $"""
            INSERT INTO conversation_members (conversation_id, user_id, last_read_at) VALUES ({conversationId}, {userId}, {readAt})
            ON CONFLICT (conversation_id, user_id)
            DO UPDATE SET last_read_at = GREATEST(conversation_members.last_read_at, EXCLUDED.last_read_at)
            """,
            cancellationToken);
    }

    /// <summary>
    /// Takes <c>FOR SHARE</c> on these accounts, by increasing id, and returns those that still exist with their status. It
    /// serialises a send with what closes it: removing a friend or blocking (<c>FOR NO KEY UPDATE</c> on the pair),
    /// deleting or suspending an account; it is compatible with other sends. Call inside a transaction, before any other lock.
    /// </summary>
    public static async Task<Dictionary<Guid, Users.UserStatus>> LockAccountsAsync(
        UzuDbContext db, IEnumerable<Guid> userIds, CancellationToken cancellationToken)
    {
        var ids = userIds.Distinct().Order().ToArray();
        var rows = await db.Users
            .FromSql($"SELECT * FROM users WHERE id = ANY({ids}) ORDER BY id FOR SHARE")
            .AsNoTracking()
            .ToListAsync(cancellationToken);
        return rows.ToDictionary(r => r.Id, r => r.Status);
    }

    /// <summary>
    /// Posts a message in a conversation <paramref name="userId"/> can read, then pushes <c>message_posted</c> to the other
    /// members (not the author, not the people hidden for the author). A direct or care conversation first locks the
    /// accounts of its members (<see cref="LockAccountsAsync"/>) and checks the contact again under
    /// the lock: a friendship removed, a block or an account deleted at the same time either happens before (refused) or
    /// waits for the message.
    /// </summary>
    public static async Task<Results<Created<MessageResponse>, ProblemHttpResult>> PostAsync(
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
                var accounts = await LockAccountsAsync(db, readable.MemberIds.Append(userId), cancellationToken);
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

            message = await AddMessageAsync(db, conversation.Id, userId, text, cancellationToken);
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
}
