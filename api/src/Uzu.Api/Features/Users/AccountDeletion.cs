using Uzu.Api.Features.Auth;
using Uzu.Api.Features.Care;
using Uzu.Api.Features.Dogs;
using Uzu.Api.Features.Notifications;
using Uzu.Api.Features.Organizations;
using Uzu.Api.Features.Photos;
using Uzu.Api.Features.Souvenirs;
using Uzu.Api.Features.Walks;
using Uzu.Api.Infrastructure.Auth;
using Uzu.Api.Infrastructure.Persistence;
using Uzu.Api.Infrastructure.Storage;
using Microsoft.EntityFrameworkCore;
using NetTopologySuite.Geometries;

namespace Uzu.Api.Features.Users;

/// <summary>
/// Deletes an account exactly as spec §4.8 says, in one transaction (ADR 0023): the primary role on each of their dogs
/// handed to the oldest co-owner, or the dog deleted when none remains (V2 spec §4.9, ADR 0050); upcoming walks
/// cancelled, personal data deleted, organisations left without an owner closed and their contact details cleared, messages,
/// reports and walks kept without their author; avatar and photo drafts erased, souvenirs deleted with their
/// photos (files included), carer profile, friendships and friend requests deleted, and
/// interests, area and last activity erased with the user row, conversation memberships deleted while direct and care
/// conversations stay for the other person with sending closed (spec V2 §4.16). The reviews they wrote stay without author
/// (<c>care_reviews.author_id</c> is set to null; a review still private is published at its deadline as usual) and the
/// reviews about them are deleted with the row (cascade). A suspension, and the blocks others put on the account, outlive it as
/// a keyed hash of its sign-in identity (<see cref="IdentityHolds"/>, ADR 0075). Notifications and photo files follow the commit.
/// </summary>
public sealed partial class AccountDeletion(
    UzuDbContext db,
    IPhotoStorage photos,
    IdentityHolds identityHolds,
    NotificationQueue notifications,
    AccountStatusCache accountStatus,
    TimeProvider timeProvider,
    ILogger<AccountDeletion> logger)
{
    /// <summary>Deletes the account; returns false when it does not exist.</summary>
    public async Task<bool> DeleteAsync(Guid userId, CancellationToken cancellationToken)
    {
        var now = timeProvider.GetUtcNow();
        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);

        // The user row lock serialises a deletion with the user's other writes that take it. The people who blocked them are
        // locked with it, by increasing id, for the holds written below.
        var user = await identityHolds.LockAccountToDeleteAsync(userId, cancellationToken);
        if (user is null)
        {
            return false;
        }

        // Then the care requests the deletion touches, before any dog (lock order: account, care requests, dogs, walks;
        // V2 spec §4.11): their own open and confirmed requests, those they applied to or care for, and those of their
        // dogs, so that an acceptance (request, then dogs) cannot deadlock with the deletion.
        var linkedDogIds = await db.DogMembers.Where(m => m.UserId == userId).Select(m => m.DogId).ToListAsync(cancellationToken);
        await CareRules.LockRequestsOfAccountAsync(db, userId, linkedDogIds, cancellationToken);

        // The user's dogs are locked next (ADR 0037, 0042, 0050), by increasing id: a co-owner leaving a shared dog, or a
        // hand-over, at the same time either ran first or waits and finds this user gone. For each dog this user is
        // the primary owner of, the role passes to the oldest co-owner; the dog is deleted only when no
        // co-owner remains, its carer links with it (V2 spec §4.9, §4.16). Their co-owner and carer links
        // just go.
        var lockedDogIds = linkedDogIds.Order().ToArray();
        await db.LockDogsAsync(lockedDogIds, RowLock.Update, cancellationToken);
        var primaryDogs = await db.Dogs.Include(d => d.Members)
            .Where(d => lockedDogIds.Contains(d.Id) && d.Members.Any(m => m.UserId == userId && m.IsPrimary))
            .AsNoTracking()
            .ToListAsync(cancellationToken);
        var handOvers = primaryDogs
            .Select(d => (Dog: d, Successor: DogWrites.OldestCoOwner(d, userId)))
            .Where(x => x.Successor is not null)
            .Select(x => (x.Dog.Id, x.Dog.Name, SuccessorId: x.Successor!.UserId))
            .ToList();
        var lastOwnedDogs = primaryDogs
            .Where(d => DogWrites.OldestCoOwner(d, userId) is null)
            .Select(d => new { d.Id, d.Name, d.PhotoFileName, d.PhotoThumbnailFileName, Carers = d.Members.Where(m => m.UserId != userId).Select(m => m.UserId).ToList() })
            .ToList();

        // Care (V2 spec §4.16): their open and confirmed requests are cancelled (pending candidates and carer told), then
        // kept without creator (foreign key SetNull, like their target: requests aimed at them lose it); their upcoming
        // cares as carer are cancelled, the owners told, and keep no carer (SetNull); their applications are deleted.
        var ownRequestIds = await db.CareRequests
            .Where(r => r.CreatedById == userId && (r.Status == CareRequestStatus.Open || r.Status == CareRequestStatus.Confirmed))
            .Select(r => r.Id)
            .ToListAsync(cancellationToken);
        var careNotifications = await CareRules.CancelLockedRequestsAsync(db, ownRequestIds, userId, now, cancellationToken);
        careNotifications.AddRange(await CareRules.CancelUpcomingCaresOfCarerAsync(db, userId, null, now, cancellationToken));
        await db.CareApplications.Where(a => a.CarerId == userId).ExecuteDeleteAsync(cancellationToken);

        // A request kept without creator keeps nothing of them: their free text, their commune and their cell go.
        await db.CareRequests.Where(r => r.CreatedById == userId)
            .ExecuteUpdateAsync(
                s => s.SetProperty(r => r.Note, "").SetProperty(r => r.Area, (Point?)null).SetProperty(r => r.AreaLabel, (string?)null),
                cancellationToken);

        // The requests of the dogs deleted with the account that are left without any dog are cancelled too (V2 spec
        // §4.9). All of this writes cares before any walk lock: a registration by a one-off carer share-locks its care
        // after the dogs and before the walk, so cares come before walks here.
        careNotifications.AddRange(await CareRules.CancelRequestsLeftWithoutDogsAsync(
            db, lastOwnedDogs.Select(d => d.Id).ToList(), userId, now, cancellationToken));

        // Upcoming walks are cancelled, as the organizer would (shared with the suspension).
        var cancelledWalks = await db.CancelUpcomingWalksAsync(userId, now, cancellationToken);

        // Every walk they organised is kept, without organizer, for its participants' history.
        // Their series stop (the series rows go; walks keep no series).
        await db.Walks.Where(w => w.OrganizerId == userId)
            .ExecuteUpdateAsync(s => s.SetProperty(w => w.OrganizerId, (Guid?)null), cancellationToken);
        await db.WalkSeries.Where(s => s.OrganizerId == userId).ExecuteDeleteAsync(cancellationToken);

        // Registrations (which frees their places), links to dogs, the dogs they were the last
        // owner of (their upcoming registrations by anyone are cancelled, spec §4.1), devices,
        // preferences and sessions. The unused invitations they created for their dogs are revoked with
        // the links (ADR 0074); the rows of those they created or accepted stay, without author (spec §4.8).
        await db.Registrations.Where(r => r.UserId == userId).ExecuteDeleteAsync(cancellationToken);
        await DogWrites.EndLinksAsync(db, lockedDogIds, [userId], now, cancellationToken);
        careNotifications.AddRange(await DogWrites.DeleteLockedDogsAsync(db, lastOwnedDogs.Select(d => d.Id).ToList(), userId, now, cancellationToken));
        foreach (var (dogId, _, successorId) in handOvers)
        {
            await DogWrites.SetPrimaryAsync(db, dogId, successorId, cancellationToken);
        }

        await db.DogInvitations.Where(i => i.CreatedById == userId)
            .ExecuteUpdateAsync(s => s.SetProperty(i => i.CreatedById, (Guid?)null), cancellationToken);
        await db.DogInvitations.Where(i => i.UsedById == userId)
            .ExecuteUpdateAsync(s => s.SetProperty(i => i.UsedById, (Guid?)null), cancellationToken);
        await db.Devices.Where(d => d.UserId == userId).ExecuteDeleteAsync(cancellationToken);
        await db.CarerProfiles.Where(p => p.UserId == userId).ExecuteDeleteAsync(cancellationToken);
        await db.NotificationPreferences.Where(p => p.UserId == userId).ExecuteDeleteAsync(cancellationToken);
        await db.RefreshTokens.Where(t => t.UserId == userId).ExecuteDeleteAsync(cancellationToken);

        // Organisations whose only owner they were are closed, without the contact details and the point, often personal for
        // a small professional, and their waiting change requests are cancelled, silently (V2 spec §4.14); then their memberships go.
        var closedCount = await db.Organizations
            .Where(o => o.Status != OrganizationStatus.Closed
                && o.Memberships.Any(m => m.UserId == userId && m.Role == MembershipRole.Owner && m.Status == MembershipStatus.Accepted)
                && !o.Memberships.Any(m => m.UserId != userId && m.Role == MembershipRole.Owner && m.Status == MembershipStatus.Accepted))
            .ExecuteUpdateAsync(
                s => s.SetProperty(o => o.Status, OrganizationStatus.Closed)
                    .SetProperty(o => o.ClosedAt, now)
                    .SetProperty(o => o.Phone, (string?)null)
                    .SetProperty(o => o.PublicEmail, (string?)null)
                    .SetProperty(o => o.Website, (string?)null)
                    .SetProperty(o => o.AddressLabel, (string?)null)
                    .SetProperty(o => o.Location, (Point?)null),
                cancellationToken);
        await db.CancelRequestsOfClosedAsync(
            db.Organizations.Where(o => o.Memberships.Any(m => m.UserId == userId && m.Role == MembershipRole.Owner && m.Status == MembershipStatus.Accepted)),
            cancellationToken);
        await db.Memberships.Where(m => m.UserId == userId).ExecuteDeleteAsync(cancellationToken);
        await db.Organizations.Where(o => o.CreatedById == userId)
            .ExecuteUpdateAsync(s => s.SetProperty(o => o.CreatedById, (Guid?)null), cancellationToken);

        // Photo drafts are deleted with their files (spec V2 §4.16); other photos keep their row and lose their
        // uploader through the foreign key (SetNull). Uploading a draft takes the account lock held here.
        var drafts = db.Photos.Drafts().Where(p => p.UploaderId == userId);
        // Rows locked as they are read: a variant the backfill commits meanwhile is erased too (LockFileNamesAsync).
        var draftFiles = await drafts.LockFileNamesAsync(db, cancellationToken);
        await drafts.ExecuteDeleteAsync(cancellationToken);

        // Their souvenirs go with their photos (files after the commit) and tags (spec V2 §4.16, ADR 0051); publishing
        // one takes the account lock held here. Tags they put on other souvenirs stay, without tagger (SetNull); the
        // tags of the dogs deleted above went with those dogs.
        // Their souvenirs' paws and comments go with them (cascade). Their paws on other souvenirs are deleted with the
        // account (cascade), and their comments on other souvenirs stay without author (foreign key SetNull), as the
        // photos' uploader does. Writing a paw or a comment takes the account lock held here.
        var souvenirs = db.Souvenirs.Where(s => s.AuthorId == userId);
        var souvenirFiles = await db.Photos.Where(p => souvenirs.Any(s => s.Id == p.SouvenirId)).LockFileNamesAsync(db, cancellationToken);
        await souvenirs.ExecuteDeleteAsync(cancellationToken);

        // Before the blocks and the account go: if it is suspended or blocked, a keyed hash of its identity is kept for a
        // limited time, so that signing in again does not start from scratch (ADR 0075). Nothing for any other account.
        await identityHolds.HoldAsync(user, cancellationToken);

        // Blocks in both directions, then friendships and friend requests on both sides (spec V2 §4.16). A friend write on
        // one of them waits for the account lock held here and then finds the account gone.
        await db.Blocks.Where(b => b.BlockerId == userId || b.BlockedId == userId).ExecuteDeleteAsync(cancellationToken);
        await db.Friendships.Where(f => f.RequesterId == userId || f.AddresseeId == userId).ExecuteDeleteAsync(cancellationToken);

        // Conversations (V2 spec §4.16): their member rows and read markers go; direct and care conversations stay for the
        // other person, sending closed (ContactRules needs both accounts); a care conversation whose application was deleted
        // above stays without it (care_application_id set to null by its foreign key). A message posted at the same time in
        // one of their conversations share-locks this account first, so it either lands before or is refused after.
        await db.ConversationMembers.Where(m => m.UserId == userId).ExecuteDeleteAsync(cancellationToken);

        // Messages and reports are kept without author; reports about them lose that target.
        await db.Messages.Where(m => m.AuthorId == userId)
            .ExecuteUpdateAsync(s => s.SetProperty(m => m.AuthorId, (Guid?)null), cancellationToken);
        await db.Reports.Where(r => r.ReporterId == userId)
            .ExecuteUpdateAsync(s => s.SetProperty(r => r.ReporterId, (Guid?)null), cancellationToken);
        await db.Reports.Where(r => r.TargetUserId == userId)
            .ExecuteUpdateAsync(s => s.SetProperty(r => r.TargetUserId, (Guid?)null), cancellationToken);

        await db.Users.Where(u => u.Id == userId).ExecuteDeleteAsync(cancellationToken);
        await transaction.CommitAsync(cancellationToken);

        // The account check keeps the status for a minute: forget it now that the row is gone, so that the very next
        // request with the account's access token gets 401.
        await accountStatus.InvalidateAsync(userId, cancellationToken);
        LogDeleted(userId, cancelledWalks.Count, closedCount);

        // After the commit: photo files (dogs, avatar, drafts, souvenirs), then the registrants of the cancelled walks (spec §4.8).
        var files = lastOwnedDogs.SelectMany(d => new[] { d.PhotoFileName, d.PhotoThumbnailFileName })
            .Concat(user.PhotoFileNames())
            .Concat(draftFiles)
            .Concat(souvenirFiles);
        foreach (var fileName in files.OfType<string>())
        {
            await photos.DeleteAsync(fileName, cancellationToken);
        }

        notifications.EnqueueAll(cancelledWalks.Concat(careNotifications));

        // V2 spec §4.9: the new primary owners are told like after an explicit hand-over, and the carers of the dogs
        // deleted with the account are told the dog is gone (the actor no longer exists: « Quelqu'un »).
        foreach (var (dogId, dogName, successorId) in handOvers)
        {
            notifications.Enqueue(DogWrites.PrimaryChangedNotification(dogId, dogName, userId, successorId));
        }

        foreach (var dog in lastOwnedDogs.Where(d => d.Carers.Count > 0))
        {
            notifications.Enqueue(DogWrites.DogDeletedNotification(dog.Id, dog.Name, userId, dog.Carers));
        }

        return true;
    }

    [LoggerMessage(Level = LogLevel.Information, Message = "Account {UserId} deleted: {WalkCount} upcoming walks cancelled, {OrganizationCount} organisations closed")]
    private partial void LogDeleted(Guid userId, int walkCount, int organizationCount);
}
