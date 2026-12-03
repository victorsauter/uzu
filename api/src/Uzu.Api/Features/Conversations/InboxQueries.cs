using Uzu.Api.Features.Blocks;
using Uzu.Api.Features.Messages;
using Uzu.Api.Features.Notifications;
using Uzu.Api.Features.Users;
using Uzu.Api.Features.Walks;
using Uzu.Api.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;

namespace Uzu.Api.Features.Conversations;

/// <summary>
/// The inbox (V2 spec §4.13, ADR 0052 points 9 and 11): which conversations a person sees, their summaries and the unread
/// counts, each in a fixed number of queries whatever the number of conversations (no query per row).
/// </summary>
/// <remarks>
/// <list type="bullet">
/// <item><description>A <b>walk</b> conversation is in the inbox of its members (V1 rule) while the walk is upcoming or
/// ended less than <see cref="RecentWalkDays"/> days ago, and afterwards if it has messages.</description></item>
/// <item><description>A <b>direct</b> or <b>care</b> conversation is in the inbox of its members, unless another member is
/// hidden for them (a block either way): then it is absent, as if it did not exist.</description></item>
/// <item><description><b>Unread</b>: messages created after the reader's <c>lastReadAt</c> (all of them without a marker),
/// excluding the reader's own, removed ones and those of a hidden author.</description></item>
/// </list>
/// </remarks>
public static class InboxQueries
{
    public const int RecentWalkDays = 7;

    /// <summary>The conversations in the inbox of <paramref name="userId"/> (see the class remarks), unordered.</summary>
    public static IQueryable<Conversation> InboxOf(UzuDbContext db, Guid userId, DateTimeOffset now)
    {
        var hidden = BlockQueries.HiddenUserIds(db, userId);
        var since = now.AddDays(-RecentWalkDays);
        return db.Conversations.Where(c =>
            (c.Kind == ConversationKind.Walk
                && (c.Walk!.OrganizerId == userId
                    || db.Registrations.Any(r => r.WalkId == c.WalkId
                        && r.UserId == userId
                        && r.Status == RegistrationStatus.Accepted
                        && r.DogId != null))
                && (c.LastMessageAt != null || c.Walk.StartsAt.AddMinutes(c.Walk.DurationMinutes) > since))
            || (c.Kind != ConversationKind.Walk
                && c.Members.Any(m => m.UserId == userId)
                && !c.Members.Any(m => hidden.Contains(m.UserId))));
    }

    /// <summary>
    /// Creates the conversations of the walks <paramref name="userId"/> is a member of and that the inbox shows without
    /// messages (upcoming or recently ended), so that each has an id to open and mark as read.
    /// </summary>
    public static async Task EnsureRecentWalkConversationsAsync(UzuDbContext db, Guid userId, DateTimeOffset now, CancellationToken cancellationToken)
    {
        var since = now.AddDays(-RecentWalkDays);
        var missing = await db.Walks
            .Where(w => w.StartsAt.AddMinutes(w.DurationMinutes) > since
                && (w.OrganizerId == userId
                    || db.Registrations.Any(r => r.WalkId == w.Id && r.UserId == userId && r.Status == RegistrationStatus.Accepted && r.DogId != null))
                && !db.Conversations.Any(c => c.WalkId == w.Id))
            .Select(w => w.Id)
            .ToListAsync(cancellationToken);
        await ConversationWrites.EnsureWalkConversationsAsync(db, missing, now, cancellationToken);
    }

    /// <summary>The messages unread by <paramref name="userId"/>, in every conversation (filter them by conversation).</summary>
    public static IQueryable<Message> UnreadBy(UzuDbContext db, Guid userId) =>
        db.Messages
            .Where(m => m.AuthorId != userId
                && m.RemovedAt == null
                && !db.ConversationMembers.Any(cm => cm.ConversationId == m.ConversationId && cm.UserId == userId && cm.LastReadAt >= m.CreatedAt))
            .WhereNotHidden(db, userId, m => m.AuthorId);

    /// <summary>The unread counts of the inbox: total and per filter, in one query.</summary>
    public static async Task<UnreadCountResponse> UnreadCountsAsync(UzuDbContext db, Guid userId, DateTimeOffset now, CancellationToken cancellationToken)
    {
        var inbox = InboxOf(db, userId, now).Select(c => c.Id);
        var counts = await UnreadBy(db, userId)
            .Where(m => inbox.Contains(m.ConversationId))
            .GroupBy(m => m.Conversation.Kind)
            .Select(g => new { Kind = g.Key, Count = g.Count() })
            .ToDictionaryAsync(g => g.Kind, g => g.Count, cancellationToken);
        var walks = counts.GetValueOrDefault(ConversationKind.Walk);
        var direct = counts.GetValueOrDefault(ConversationKind.Direct);
        var care = counts.GetValueOrDefault(ConversationKind.Care);
        return new UnreadCountResponse(walks + direct + care, walks, direct, care);
    }

    /// <summary>
    /// The summaries of these conversations for <paramref name="viewerId"/>, in the order of <paramref name="ids"/>.
    /// The caller has checked that the viewer may read each of them.
    /// </summary>
    public static async Task<List<ConversationSummaryResponse>> SummariesAsync(
        UzuDbContext db, Guid viewerId, IReadOnlyList<Guid> ids, CancellationToken cancellationToken)
    {
        if (ids.Count == 0)
        {
            return [];
        }

        var rows = await db.Conversations.AsNoTracking()
            .Where(c => ids.Contains(c.Id))
            .Select(c => new
            {
                c.Id,
                c.Kind,
                c.WalkId,
                WalkTitle = c.Walk != null ? c.Walk.Title : null,
                Organizer = c.Walk != null ? c.Walk.Organizer : null,
                CareRequestId = c.CareApplication != null ? (Guid?)c.CareApplication.CareRequestId : null,
                CareKind = c.CareApplication != null ? (CareKind?)c.CareApplication.CareRequest.Kind : null,
            })
            .ToDictionaryAsync(c => c.Id, cancellationToken);

        // The other person of each direct and care conversation (absent once their account is deleted).
        var others = (await db.ConversationMembers.AsNoTracking()
                .Where(m => ids.Contains(m.ConversationId) && m.UserId != viewerId && m.Conversation.Kind != ConversationKind.Walk)
                .Select(m => new { m.ConversationId, m.User })
                .ToListAsync(cancellationToken))
            .GroupBy(m => m.ConversationId)
            .ToDictionary(g => g.Key, g => g.Select(m => m.User).OrderBy(u => u.Id).First());

        var lastMessages = await db.Messages.AsNoTracking()
            .Where(m => ids.Contains(m.ConversationId))
            .GroupBy(m => m.ConversationId)
            .Select(g => g
                .OrderByDescending(m => m.CreatedAt).ThenByDescending(m => m.Id)
                .Select(m => new
                {
                    m.ConversationId,
                    m.Text,
                    m.AuthorId,
                    AuthorName = m.Author != null ? m.Author.DisplayName : null,
                    m.RemovedAt,
                    m.CreatedAt,
                })
                .First())
            .ToDictionaryAsync(m => m.ConversationId, cancellationToken);

        var unread = await UnreadBy(db, viewerId)
            .Where(m => ids.Contains(m.ConversationId))
            .GroupBy(m => m.ConversationId)
            .Select(g => new { ConversationId = g.Key, Count = g.Count() })
            .ToDictionaryAsync(g => g.ConversationId, g => g.Count, cancellationToken);

        var hidden = await BlockQueries.HiddenUserIdSetAsync(db, viewerId, cancellationToken);
        var summaries = new List<ConversationSummaryResponse>(ids.Count);
        foreach (var id in ids)
        {
            if (!rows.TryGetValue(id, out var row))
            {
                continue;
            }

            var other = others.GetValueOrDefault(id);
            var (title, avatars) = row.Kind switch
            {
                ConversationKind.Walk => (row.WalkTitle!, row.Organizer is null ? [] : new List<UserSummaryResponse> { UserSummaryResponse.From(row.Organizer) }),
                _ => (
                    Title(row.Kind, row.CareKind, other?.DisplayName),
                    other is null ? [] : new List<UserSummaryResponse> { UserSummaryResponse.From(other) }),
            };

            LastMessageResponse? lastMessage = null;
            if (lastMessages.TryGetValue(id, out var last))
            {
                var masked = last.RemovedAt is not null || (last.AuthorId is { } authorId && hidden.Contains(authorId));
                lastMessage = new LastMessageResponse(masked ? "" : last.Text, masked ? null : last.AuthorName, last.CreatedAt);
            }

            summaries.Add(new ConversationSummaryResponse(
                id,
                row.Kind,
                title,
                avatars,
                lastMessage,
                unread.GetValueOrDefault(id),
                row.WalkId,
                row.CareRequestId));
        }

        return summaries;
    }

    /// <summary>
    /// The title of a direct or care conversation as one member sees it, from the other person's name (null once their
    /// account is deleted). Also the title of the <c>message_posted</c> notification, seen by its recipient.
    /// </summary>
    public static string Title(ConversationKind kind, CareKind? careKind, string? otherName)
    {
        var name = otherName ?? NotificationTexts.FormerMember;
        return kind == ConversationKind.Care && careKind is { } k ? NotificationTexts.CareConversationTitle(k, name) : name;
    }
}
