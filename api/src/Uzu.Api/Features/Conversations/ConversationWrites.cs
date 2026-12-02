using Uzu.Api.Features.Friends;
using Uzu.Api.Features.Messages;
using Uzu.Api.Features.Walks;
using Uzu.Api.Infrastructure.Persistence;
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
        var at = WalkEndpoints.TruncateToMicroseconds(now.ToUniversalTime());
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
        var at = WalkEndpoints.TruncateToMicroseconds(now.ToUniversalTime());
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
        var readAt = WalkEndpoints.TruncateToMicroseconds(at.ToUniversalTime());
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
}
