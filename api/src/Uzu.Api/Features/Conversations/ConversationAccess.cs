using Uzu.Api.Common;
using Uzu.Api.Features.Blocks;
using Uzu.Api.Features.Walks;
using Uzu.Api.Infrastructure.Persistence;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.EntityFrameworkCore;

namespace Uzu.Api.Features.Conversations;

/// <summary>
/// A conversation the reader may read, with the people it concerns: for a walk, its organizer and accepted owners (the
/// V1 rule); for a direct or care conversation, its members still on Uzu.
/// </summary>
public sealed record ReadableConversation(Conversation Conversation, Walk? Walk, IReadOnlyList<Guid> MemberIds)
{
    /// <summary>The members other than <paramref name="userId"/>.</summary>
    public IEnumerable<Guid> OthersThan(Guid userId) => MemberIds.Where(id => id != userId);
}

/// <summary>
/// Who reads and who writes a conversation (V2 spec §4.13, ADR 0052), per kind. Reading: a walk conversation follows the
/// V1 rule (organizer and owners of accepted dogs); a direct or care conversation, its member rows, unless one of its
/// other members is hidden for the reader (a block either way, <see cref="BlockQueries"/>). Anything else — an unknown
/// id, someone who is not a member, a hidden conversation — is answered 404 <c>conversation.not_found</c>, the same for
/// all three so that nobody learns about a block. Writing adds <see cref="ContactRules"/> (direct and care) or the walk's
/// status (<c>walk.not_open</c> once cancelled).
/// </summary>
public static class ConversationAccess
{
    /// <summary>
    /// The conversation <paramref name="id"/> as <paramref name="userId"/> may read it, or null. A walk's id whose
    /// conversation does not exist yet is answered with that conversation, created, when the user is a member of the walk:
    /// a walk conversation always has its walk's id.
    /// </summary>
    public static async Task<ReadableConversation?> FindReadableAsync(
        UzuDbContext db, Guid id, Guid userId, DateTimeOffset now, CancellationToken cancellationToken)
    {
        var conversation = await db.Conversations.AsNoTracking().Include(c => c.Walk).SingleOrDefaultAsync(c => c.Id == id, cancellationToken);
        if (conversation is null)
        {
            if (!await IsWalkMemberAsync(db, id, userId, cancellationToken))
            {
                return null;
            }

            await ConversationWrites.EnsureWalkConversationsAsync(db, [id], now, cancellationToken);
            conversation = await db.Conversations.AsNoTracking().Include(c => c.Walk).SingleOrDefaultAsync(c => c.Id == id, cancellationToken);
            if (conversation is null)
            {
                return null;
            }
        }

        if (conversation.Kind == ConversationKind.Walk)
        {
            var members = await WalkMemberIds(db, conversation.WalkId!.Value).ToListAsync(cancellationToken);
            return members.Contains(userId) ? new ReadableConversation(conversation, conversation.Walk, members) : null;
        }

        var memberIds = await db.ConversationMembers
            .Where(m => m.ConversationId == id)
            .Select(m => m.UserId)
            .ToListAsync(cancellationToken);
        if (!memberIds.Contains(userId) || await AnyHiddenAsync(db, userId, memberIds, cancellationToken))
        {
            return null;
        }

        return new ReadableConversation(conversation, null, memberIds);
    }

    /// <summary>Whether <paramref name="userId"/> may read the conversation <paramref name="id"/> (reports, V2 spec §4.3).</summary>
    public static async Task<bool> CanReadAsync(UzuDbContext db, Guid id, Guid userId, CancellationToken cancellationToken)
    {
        var kind = await db.Conversations.Where(c => c.Id == id).Select(c => (ConversationKind?)c.Kind).SingleOrDefaultAsync(cancellationToken);
        if (kind is null)
        {
            return false;
        }

        if (kind == ConversationKind.Walk)
        {
            return await IsWalkMemberAsync(db, id, userId, cancellationToken);
        }

        var memberIds = await db.ConversationMembers.Where(m => m.ConversationId == id).Select(m => m.UserId).ToListAsync(cancellationToken);
        return memberIds.Contains(userId) && !await AnyHiddenAsync(db, userId, memberIds, cancellationToken);
    }

    /// <summary>
    /// Why <paramref name="userId"/> cannot send in a conversation they can read, or null when they can: 409
    /// <c>walk.not_open</c> for a cancelled walk; 403 <c>conversation.not_allowed</c> when the contact is lost
    /// (<see cref="ContactRules"/>), the other account deleted included.
    /// </summary>
    public static async Task<ProblemHttpResult?> SendProblemAsync(
        UzuDbContext db, ReadableConversation readable, Guid userId, CancellationToken cancellationToken)
    {
        if (readable.Conversation.Kind == ConversationKind.Walk)
        {
            return readable.Walk!.Status == WalkStatus.Cancelled ? RegistrationRules.NotOpen() : null;
        }

        var others = readable.OthersThan(userId).ToList();
        foreach (var other in others)
        {
            if (!await ContactRules.AreInContactAsync(db, userId, other, cancellationToken))
            {
                return NotAllowed();
            }
        }

        return others.Count == 0 ? NotAllowed() : null;
    }

    /// <summary>
    /// The people who read and write the discussion of a walk (V1 spec §4.4): its organizer and the owners of its accepted
    /// dogs (a registration whose dog was deleted does not count).
    /// </summary>
    public static IQueryable<Guid> WalkMemberIds(UzuDbContext db, Guid walkId) =>
        db.Walks.Where(w => w.Id == walkId && w.OrganizerId != null).Select(w => w.OrganizerId!.Value)
            .Union(db.Registrations
                .Where(r => r.WalkId == walkId && r.Status == RegistrationStatus.Accepted && r.DogId != null)
                .Select(r => r.UserId));

    /// <summary>Whether <paramref name="userId"/> reads and writes the discussion of <paramref name="walkId"/> (V1 rule).</summary>
    public static Task<bool> IsWalkMemberAsync(UzuDbContext db, Guid walkId, Guid userId, CancellationToken cancellationToken) =>
        WalkMemberIds(db, walkId).AnyAsync(id => id == userId, cancellationToken);

    /// <summary>404 <c>conversation.not_found</c>: unknown, not a member, or hidden by a block.</summary>
    public static ProblemHttpResult NotFound() =>
        Problems.NotFound(ErrorCodes.ConversationNotFound, "The conversation does not exist.");

    /// <summary>403 <c>conversation.not_allowed</c>: refused by the contact rules.</summary>
    public static ProblemHttpResult NotAllowed() =>
        Problems.Forbidden(
            ErrorCodes.ConversationNotAllowed,
            "You are not in contact with this person: send them a friend request to write to them.");

    private static async Task<bool> AnyHiddenAsync(UzuDbContext db, Guid userId, IReadOnlyCollection<Guid> memberIds, CancellationToken cancellationToken)
    {
        var others = memberIds.Where(id => id != userId).ToList();
        return others.Count > 0 && await BlockQueries.HiddenUserIds(db, userId).AnyAsync(id => others.Contains(id), cancellationToken);
    }
}
