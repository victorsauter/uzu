using Uzu.Api.Common;
using Uzu.Api.Features.Care;
using Uzu.Api.Features.Notifications;
using Uzu.Api.Features.Walks;
using Uzu.Api.Infrastructure.Persistence;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.EntityFrameworkCore;

namespace Uzu.Api.Features.Dogs;

/// <summary>
/// The shared writes of dogs and of their links to humans, with the limits and notifications that go with them: used by the
/// dog and invitation endpoints, by the deletion of an account and by the demo data. Callers own the transaction and the
/// row locks.
/// </summary>
internal static class DogWrites
{
    /// <summary>
    /// The co-owner who takes over the primary role when the primary owner <paramref name="leavingUserId"/> leaves or
    /// deletes their account: the oldest co-owner link (V2 spec §4.9); null when there is none. Requires
    /// <see cref="Dog.Members"/> to be loaded, after the dog row was locked.
    /// </summary>
    public static DogMember? OldestCoOwner(Dog dog, Guid leavingUserId) =>
        dog.Members
            .Where(m => m.UserId != leavingUserId && m.Role == DogMemberRole.Owner && !m.IsPrimary)
            .OrderBy(m => m.CreatedAt).ThenBy(m => m.UserId)
            .FirstOrDefault();

    /// <summary>Makes <paramref name="userId"/>'s link the primary one; the previous primary link must already be cleared or deleted.</summary>
    public static Task SetPrimaryAsync(UzuDbContext db, Guid dogId, Guid userId, CancellationToken cancellationToken) =>
        db.DogMembers.Where(m => m.DogId == dogId && m.UserId == userId)
            .ExecuteUpdateAsync(s => s.SetProperty(m => m.IsPrimary, true), cancellationToken);

    /// <summary><c>dog_primary_changed</c> to the new primary owner (V2 spec §4.15): always sent, opens the dog.</summary>
    public static NotificationRequest PrimaryChangedNotification(Guid dogId, string dogName, Guid actorId, Guid newPrimaryId) =>
        new(NotificationType.DogPrimaryChanged, NotificationSubject.ForDog(dogId, dogName), actorId, [newPrimaryId]);

    /// <summary><c>dog_deleted</c> to the dog's other humans, carers included (V2 spec §4.15): always sent, without link.</summary>
    public static NotificationRequest DogDeletedNotification(Guid dogId, string dogName, Guid actorId, IReadOnlyCollection<Guid> recipientIds) =>
        new(NotificationType.DogDeleted, NotificationSubject.ForDeletedDog(dogId, dogName), actorId, recipientIds);

    /// <summary>
    /// Deletes dogs whose rows the caller has locked, with what spec §4.1 and V2 §4.9 say: their upcoming
    /// registrations (whoever made them) are cancelled, which frees their places; registrations of
    /// past walks are kept as history (the foreign key sets their dog to null); links (carers included),
    /// invitations, souvenir tags and the dog's place in care requests go by cascade. An open or confirmed care request
    /// left without any dog is cancelled with its upcoming cares (by <paramref name="actorId"/>; its pending candidates
    /// and its carer get <c>care_request_cancelled</c>); a request that keeps other dogs goes on without this one (V2 spec
    /// §4.9, §4.11). The caller has locked the dogs' care requests before the dogs (lock order, V2 spec §4.11). Returns the
    /// care notifications; photo files and notifications are the caller's business, after the commit.
    /// </summary>
    public static async Task<List<NotificationRequest>> DeleteLockedDogsAsync(
        UzuDbContext db, IReadOnlyCollection<Guid> dogIds, Guid? actorId, DateTimeOffset now, CancellationToken cancellationToken)
    {
        if (dogIds.Count == 0)
        {
            return [];
        }

        var told = await CareRules.CancelRequestsLeftWithoutDogsAsync(db, dogIds, actorId, now, cancellationToken);

        await db.Registrations
            .Where(r => r.DogId != null && dogIds.Contains(r.DogId.Value))
            .Active()
            .Where(r => r.Walk.StartsAt > now)
            .ExecuteUpdateAsync(s => s.SetProperty(r => r.Status, RegistrationStatus.Cancelled), cancellationToken);
        await db.Dogs.Where(d => dogIds.Contains(d.Id)).ExecuteDeleteAsync(cancellationToken);
        return told;
    }

    /// <summary>
    /// Ends the links between humans and dogs: the only way a person stops being one of a dog's humans while the dog
    /// survives (leaving, being removed, account deletion, removal of the demo accounts). The unused invitations they created
    /// for those dogs are revoked with the link, whatever the role, so that neither they nor someone they gave the link to
    /// can use one (ADR 0074). The caller has locked the dog rows, which an acceptance locks too: it either ran before or
    /// finds the invitation revoked. The primary role, when it was theirs, is then passed on by the caller.
    /// </summary>
    public static async Task EndLinksAsync(
        UzuDbContext db, IReadOnlyCollection<Guid> dogIds, IReadOnlyCollection<Guid> userIds, DateTimeOffset now, CancellationToken cancellationToken)
    {
        await db.DogMembers.Where(m => dogIds.Contains(m.DogId) && userIds.Contains(m.UserId)).ExecuteDeleteAsync(cancellationToken);
        await RevokeAsync(
            db.DogInvitations.Where(i => dogIds.Contains(i.DogId) && i.CreatedById != null && userIds.Contains(i.CreatedById.Value)),
            now,
            cancellationToken);
    }

    /// <summary>
    /// Revokes the unused co-owner invitations of the dog that its former primary owner created, when they hand over the role
    /// and stay a co-owner (ADR 0072): inviting a co-owner is no longer their right. Their carer invitations stay. Under the
    /// dog lock, like <see cref="EndLinksAsync"/>.
    /// </summary>
    public static Task RevokeCoOwnerInvitationsAsync(
        UzuDbContext db, Guid dogId, Guid formerPrimaryId, DateTimeOffset now, CancellationToken cancellationToken) =>
        RevokeAsync(
            db.DogInvitations.Where(i => i.DogId == dogId && i.CreatedById == formerPrimaryId && i.Role == DogMemberRole.Owner),
            now,
            cancellationToken);

    /// <summary>Revokes those of the invitations that are still unused, with the same effect as an explicit revocation.</summary>
    private static Task<int> RevokeAsync(IQueryable<DogInvitation> invitations, DateTimeOffset now, CancellationToken cancellationToken) =>
        invitations.Where(i => i.UsedAt == null && i.RevokedAt == null)
            .ExecuteUpdateAsync(s => s.SetProperty(i => i.RevokedAt, now), cancellationToken);

    /// <summary>
    /// Whether the user already has <see cref="Dog.MaxPerOwner"/> dogs, counted on their <c>Owner</c> links (shared dogs
    /// included, dogs they look after excluded; V2 spec §4.9).
    /// </summary>
    public static async Task<bool> HasReachedLimitAsync(UzuDbContext db, Guid userId, CancellationToken cancellationToken) =>
        await db.DogMembers.CountAsync(m => m.UserId == userId && m.Role == DogMemberRole.Owner, cancellationToken) >= Dog.MaxPerOwner;

    /// <summary>Whether the user is already the regular carer of <see cref="Dog.MaxCarerLinksPerUser"/> dogs (V2 spec §4.9).</summary>
    public static async Task<bool> HasReachedCarerLimitAsync(UzuDbContext db, Guid userId, CancellationToken cancellationToken) =>
        await db.DogMembers.CountAsync(m => m.UserId == userId && m.Role == DogMemberRole.Carer, cancellationToken) >= Dog.MaxCarerLinksPerUser;

    public static ProblemHttpResult LimitReached() =>
        Problems.Conflict(ErrorCodes.DogLimitReached, $"A human cannot have more than {Dog.MaxPerOwner} dogs.");

    public static ProblemHttpResult CarerLimitReached() =>
        Problems.Conflict(ErrorCodes.DogCarerLimitReached, $"A human cannot be the regular carer of more than {Dog.MaxCarerLinksPerUser} dogs.");
}
