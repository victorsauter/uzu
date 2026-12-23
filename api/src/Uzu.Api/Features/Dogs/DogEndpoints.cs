using System.ComponentModel.DataAnnotations;
using System.Security.Claims;
using Uzu.Api.Common;
using Uzu.Api.Features.Blocks;
using Uzu.Api.Features.Care;
using Uzu.Api.Features.Notifications;
using Uzu.Api.Features.Walks;
using Uzu.Api.Infrastructure.Persistence;
using Uzu.Api.Infrastructure.Storage;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.EntityFrameworkCore;

namespace Uzu.Api.Features.Dogs;

public static class DogEndpoints
{
    public const int DefaultListLimit = 50;
    public const int MaxListLimit = 100;

    public static IEndpointRouteBuilder MapDogEndpoints(this IEndpointRouteBuilder routes)
    {
        var group = routes.MapGroup("").WithTags("Dogs");

        group.MapGet("/me/dogs", ListMyDogs)
            .WithName("listMyDogs")
            .WithSummary("List every dog the signed-in user is linked to (primary owner, co-owner or regular carer), each with its humans and myRole. Dogs of a one-off care are not included.")
            .ProducesValidationProblem();

        group.MapPost("/dogs", CreateDog)
            .WithName("createDog")
            .WithSummary("Create a dog; the signed-in user becomes its primary owner (20 owned dogs at most per human, shared dogs included).")
            .ProducesValidationProblem()
            .ProducesProblem(StatusCodes.Status403Forbidden)
            .ProducesProblem(StatusCodes.Status409Conflict);

        group.MapGet("/dogs/{id:guid}", GetDog)
            .WithName("getDog")
            .WithSummary("Get a dog with its humans.")
            .ProducesProblem(StatusCodes.Status404NotFound);

        group.MapPatch("/dogs/{id:guid}", UpdateDog)
            .WithName("updateDog")
            .WithSummary("Update a dog (its primary owner or a co-owner, including its « Il adore » fields and legal category; 403 dog.forbidden for a carer). The size cannot change while the dog is registered to an upcoming walk that does not allow the new size.")
            .ProducesValidationProblem()
            .ProducesProblem(StatusCodes.Status403Forbidden)
            .ProducesProblem(StatusCodes.Status404NotFound)
            .ProducesProblem(StatusCodes.Status409Conflict);

        group.MapGet("/dogs/{id:guid}/buddies", GetDogBuddies)
            .WithName("listDogBuddies")
            .WithSummary("The dog's buddies: other dogs accepted on walks done where it was accepted, most shared walks first (6 by default, 20 at most).")
            .ProducesValidationProblem()
            .ProducesProblem(StatusCodes.Status404NotFound);

        group.MapDelete("/dogs/{id:guid}", DeleteDog)
            .WithName("deleteDog")
            .WithSummary("Delete a dog. Reserved to its primary owner, even if co-owners remain (403 dog.not_primary_owner for a co-owner); the dog's other humans receive dog_deleted.")
            .ProducesProblem(StatusCodes.Status403Forbidden)
            .ProducesProblem(StatusCodes.Status404NotFound);

        group.MapDelete("/dogs/{id:guid}/members/me", LeaveDog)
            .WithName("leaveDog")
            .WithSummary("Stop being one of the dog's humans (any role). A primary owner who leaves hands the role to the oldest co-owner; 409 dog.last_owner when they are its only owner, even if carers remain. Registrations already made are kept.")
            .ProducesProblem(StatusCodes.Status403Forbidden)
            .ProducesProblem(StatusCodes.Status404NotFound)
            .ProducesProblem(StatusCodes.Status409Conflict);

        group.MapDelete("/dogs/{id:guid}/members/{userId:guid}", RemoveDogMember)
            .WithName("removeDogMember")
            .WithSummary("Remove a human from the dog: the primary owner removes a co-owner or a carer, a co-owner removes a carer. 409 dog.cannot_remove_primary for the primary owner, 404 dog.member_not_found for a human not linked to the dog. Registrations already made are kept.")
            .ProducesProblem(StatusCodes.Status403Forbidden)
            .ProducesProblem(StatusCodes.Status404NotFound)
            .ProducesProblem(StatusCodes.Status409Conflict);

        group.MapPost("/dogs/{id:guid}/primary-owner", HandOverPrimaryOwner)
            .WithName("handOverDogPrimaryOwner")
            .WithSummary("Hand the primary role over to a co-owner (primary owner only): the target becomes the primary owner and receives dog_primary_changed, the former primary owner becomes a co-owner. 409 dog.target_not_owner if the target is not a co-owner.")
            .ProducesValidationProblem()
            .ProducesProblem(StatusCodes.Status403Forbidden)
            .ProducesProblem(StatusCodes.Status404NotFound)
            .ProducesProblem(StatusCodes.Status409Conflict);

        return routes;
    }

    private static async Task<Ok<List<DogResponse>>> ListMyDogs(
        ClaimsPrincipal principal,
        UzuDbContext db,
        CancellationToken cancellationToken,
        [Range(1, MaxListLimit)] int limit = DefaultListLimit)
    {
        var userId = principal.GetUserId();
        var dogs = await db.Dogs.AsNoTracking()
            .WithMembers()
            .LinkedTo(userId)
            .OrderForDisplay()
            .Take(limit)
            .ToListAsync(cancellationToken);
        var hidden = await BlockQueries.HiddenUserIdSetAsync(db, userId, cancellationToken);
        return TypedResults.Ok(dogs.Select(d => DogResponse.From(d, hidden, userId)).ToList());
    }

    private static async Task<Results<Created<DogResponse>, ProblemHttpResult>> CreateDog(
        CreateDogRequest request, ClaimsPrincipal principal, UzuDbContext db, CancellationToken cancellationToken)
    {
        // The account row is locked so that concurrent creations and invitation acceptances cannot
        // pass the limit together (ADR 0037, 0042).
        var ownerId = principal.GetUserId();
        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
        await LockUserAsync(db, ownerId, cancellationToken);
        if (await HasReachedLimitAsync(db, ownerId, cancellationToken))
        {
            return LimitReached();
        }

        var owner = await db.Users.SingleAsync(u => u.Id == ownerId, cancellationToken);
        var dog = new Dog
        {
            Name = request.Name.Trim(),
            Size = request.Size,
            BirthDate = request.BirthDate,
            Breed = NullIfBlank(request.Breed),
            Sociability = request.Sociability,
            Reactivity = request.Reactivity,
            LeashHabit = request.LeashHabit,
            Description = request.Description?.Trim() ?? "",
        };
        // The creator is the primary owner (V2 spec §4.9).
        dog.Members.Add(new DogMember { Dog = dog, DogId = dog.Id, User = owner, UserId = owner.Id, Role = DogMemberRole.Owner, IsPrimary = true });
        db.Dogs.Add(dog);
        await db.SaveChangesAsync(cancellationToken);
        await transaction.CommitAsync(cancellationToken);
        return TypedResults.Created($"/api/v1/dogs/{dog.Id}", DogResponse.FromAllMembers(dog, ownerId));
    }

    private static async Task<Results<Ok<DogResponse>, ProblemHttpResult>> GetDog(
        Guid id, ClaimsPrincipal principal, UzuDbContext db, CancellationToken cancellationToken)
    {
        var viewerId = principal.GetUserId();
        var dog = await db.Dogs.AsNoTracking().WithMembers().SingleOrDefaultAsync(d => d.Id == id, cancellationToken);
        var hidden = await BlockQueries.HiddenUserIdSetAsync(db, viewerId, cancellationToken);

        // A dog all of whose humans are hidden is unknown to the viewer (spec §4.4), exactly like a missing one.
        return dog is null || dog.IsHidden(hidden) ? DogNotFound() : TypedResults.Ok(DogResponse.From(dog, hidden, viewerId));
    }

    private static async Task<Results<Ok<List<DogBuddyResponse>>, ProblemHttpResult>> GetDogBuddies(
        Guid id,
        ClaimsPrincipal principal,
        UzuDbContext db,
        TimeProvider timeProvider,
        CancellationToken cancellationToken,
        [Range(1, DogBuddies.MaxLimit)] int limit = DogBuddies.DefaultLimit)
    {
        var viewerId = principal.GetUserId();

        // Same answer as GET /dogs/{id}: a dog all of whose humans are hidden is unknown to the viewer (spec §4.4).
        var dog = await db.Dogs.AsNoTracking().Include(d => d.Members).SingleOrDefaultAsync(d => d.Id == id, cancellationToken);
        var hidden = await BlockQueries.HiddenUserIdSetAsync(db, viewerId, cancellationToken);
        if (dog is null || dog.IsHidden(hidden))
        {
            return DogNotFound();
        }

        return TypedResults.Ok(await DogBuddies.ListAsync(db, id, viewerId, timeProvider.GetUtcNow(), limit, cancellationToken));
    }

    private static async Task<Results<Ok<DogResponse>, ProblemHttpResult>> UpdateDog(
        Guid id,
        UpdateDogRequest request,
        ClaimsPrincipal principal,
        UzuDbContext db,
        TimeProvider timeProvider,
        CancellationToken cancellationToken)
    {
        // The dog row is locked: a registration of this dog running at the same time (which
        // share-locks it) either finishes before the check below, or reads the new size.
        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
        var userId = principal.GetUserId();
        var (dog, _, problem) = await FindDogForAsync(db, id, userId, DogAccess.CanEdit, cancellationToken, forUpdate: true);
        if (dog is null)
        {
            return problem!;
        }

        // A dog cannot take a size that one of the walks it is registered to does not allow.
        var now = timeProvider.GetUtcNow();
        if (request.Size is { } newSize && newSize != dog.Size
            && await db.Registrations.AnyAsync(
                r => r.DogId == id
                    && (r.Status == RegistrationStatus.Pending || r.Status == RegistrationStatus.Accepted)
                    && r.Walk.Status == WalkStatus.Scheduled
                    && r.Walk.StartsAt > now
                    && !r.Walk.AllowedSizes.Contains(newSize),
                cancellationToken))
        {
            return Problems.Conflict(ErrorCodes.DogSizeInUse, "The dog is registered to an upcoming walk that does not allow this size.");
        }

        if (request.Name is not null)
        {
            dog.Name = request.Name.Trim();
        }

        if (request.Size is { } size)
        {
            dog.Size = size;
        }

        if (request.BirthDateSpecified)
        {
            dog.BirthDate = request.BirthDate;
        }

        if (request.BreedSpecified)
        {
            dog.Breed = NullIfBlank(request.Breed);
        }

        if (request.Sociability is { } sociability)
        {
            dog.Sociability = sociability;
        }

        if (request.Reactivity is { } reactivity)
        {
            dog.Reactivity = reactivity;
        }

        if (request.LeashHabit is { } leashHabit)
        {
            dog.LeashHabit = leashHabit;
        }

        if (request.Description is not null)
        {
            dog.Description = request.Description.Trim();
        }

        if (request.FavoriteToySpecified)
        {
            dog.FavoriteToy = NullIfBlank(request.FavoriteToy);
        }

        if (request.FavoriteTreatSpecified)
        {
            dog.FavoriteTreat = NullIfBlank(request.FavoriteTreat);
        }

        if (request.FavoriteTerrainSpecified)
        {
            dog.FavoriteTerrain = NullIfBlank(request.FavoriteTerrain);
        }

        // Only an owner reaches this point (DogAccess.CanEdit): a carer got 403 dog.forbidden above (V2 spec §4.9).
        if (request.LegalCategory is { } legalCategory)
        {
            dog.LegalCategory = legalCategory;
        }

        await db.SaveChangesAsync(cancellationToken);
        await transaction.CommitAsync(cancellationToken);
        var hidden = await BlockQueries.HiddenUserIdSetAsync(db, userId, cancellationToken);
        return TypedResults.Ok(DogResponse.From(dog, hidden, userId));
    }

    private static async Task<Results<NoContent, ProblemHttpResult>> DeleteDog(
        Guid id,
        ClaimsPrincipal principal,
        UzuDbContext db,
        IPhotoStorage photos,
        NotificationQueue notifications,
        TimeProvider timeProvider,
        CancellationToken cancellationToken)
    {
        // The dog row is locked first (ADR 0037): a registration of this dog running at the same
        // time share-locks it, so it either commits before the update below, which then cancels
        // it, or waits and finds no dog. An acceptance racing the update only accepts a
        // registration still pending, and the update below cancels an accepted one. The lock also
        // serialises the deletion with humans leaving, being removed, joining or handing over
        // (ADR 0042, 0050). Lock order: account, care requests, dogs, walks (V2 spec §4.11): the care requests of the
        // dog are locked first, so that an acceptance (request, then dogs) cannot deadlock with the deletion.
        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
        await CareRules.LockRequestsOfDogsAsync(db, [id], cancellationToken);
        var userId = principal.GetUserId();
        var (dog, _, problem) = await FindDogForAsync(db, id, userId, DogAccess.CanDelete, cancellationToken, forUpdate: true);
        if (dog is null)
        {
            return problem!;
        }

        // Reserved to the primary owner, even if co-owners remain (V2 spec §4.9): the others are told.
        var others = dog.Members.Where(m => m.UserId != userId).Select(m => m.UserId).ToList();
        var careNotifications = await DeleteLockedDogsAsync(db, [id], userId, timeProvider.GetUtcNow(), cancellationToken);
        await transaction.CommitAsync(cancellationToken);
        foreach (var fileName in dog.PhotoFileNames())
        {
            await photos.DeleteAsync(fileName, cancellationToken);
        }

        notifications.Enqueue(DogDeletedNotification(dog.Id, dog.Name, userId, others));
        foreach (var notification in careNotifications)
        {
            notifications.Enqueue(notification);
        }

        return TypedResults.NoContent();
    }

    private static async Task<Results<NoContent, ProblemHttpResult>> LeaveDog(
        Guid id,
        ClaimsPrincipal principal,
        UzuDbContext db,
        NotificationQueue notifications,
        TimeProvider timeProvider,
        CancellationToken cancellationToken)
    {
        // The dog row is locked (ADR 0042, 0050): two humans leaving, removing or handing over at the
        // same time run one after the other, so the dog keeps exactly one primary owner. Before it (lock order: account,
        // care requests, dogs), the leaving human's account, so that they create no request meanwhile, and their open
        // requests that include the dog, cancelled below (review).
        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
        var userId = principal.GetUserId();
        await LockUserAsync(db, userId, cancellationToken);
        var requestIds = await CareRules.LockOpenRequestsOfCreatorAsync(db, userId, id, cancellationToken);
        var (dog, link, problem) = await FindDogForAsync(db, id, userId, l => l is not null, cancellationToken, forUpdate: true);
        if (dog is null)
        {
            return problem!;
        }

        // A primary owner who leaves hands the role to the oldest co-owner; alone among the owners, they
        // cannot leave, even if carers remain (V2 spec §4.9): they can only delete the dog.
        var successor = link!.IsPrimary ? OldestCoOwner(dog, userId) : null;
        if (link.IsPrimary && successor is null)
        {
            return Problems.Conflict(ErrorCodes.DogLastOwner, "The only owner cannot leave the dog; it can only be deleted.");
        }

        // Registrations already made by this human for the dog are kept (spec §4.1, V2 §4.9). The link
        // goes first, so that the partial unique index never sees two primary owners.
        await db.DogMembers.Where(m => m.DogId == id && m.UserId == userId).ExecuteDeleteAsync(cancellationToken);
        if (successor is not null)
        {
            await SetPrimaryAsync(db, id, successor.UserId, cancellationToken);
        }

        // A creator who no longer owns one of their request's dogs cannot manage it: their open requests that include
        // this dog are cancelled, candidates told; confirmed ones stay with the remaining owners (review).
        var careNotifications = await CareRules.CancelOpenRequestsOfLockedAsync(db, requestIds, userId, timeProvider.GetUtcNow(), cancellationToken);
        await transaction.CommitAsync(cancellationToken);
        if (successor is not null)
        {
            notifications.Enqueue(PrimaryChangedNotification(dog.Id, dog.Name, userId, successor.UserId));
        }

        foreach (var notification in careNotifications)
        {
            notifications.Enqueue(notification);
        }

        return TypedResults.NoContent();
    }

    private static async Task<Results<NoContent, ProblemHttpResult>> RemoveDogMember(
        Guid id,
        Guid userId,
        ClaimsPrincipal principal,
        UzuDbContext db,
        NotificationQueue notifications,
        TimeProvider timeProvider,
        CancellationToken cancellationToken)
    {
        // Same locks as leaving (V2 spec §4.9): removals, departures and hand-overs run one after the other; the removed
        // human's account and open requests that include the dog come first (lock order, review).
        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
        var callerId = principal.GetUserId();
        await LockUserAsync(db, userId, cancellationToken);
        var requestIds = await CareRules.LockOpenRequestsOfCreatorAsync(db, userId, id, cancellationToken);

        // Removing anyone requires at least the right to remove a carer: a carer or an unlinked person
        // learns nothing about the dog's humans.
        var (dog, link, problem) = await FindDogForAsync(db, id, callerId, DogAccess.CanManageCarers, cancellationToken, forUpdate: true);
        if (dog is null)
        {
            return problem!;
        }

        var target = DogAccess.LinkOf(dog, userId);
        if (target is null)
        {
            return Problems.NotFound(ErrorCodes.DogMemberNotFound, "This human is not linked to the dog.");
        }

        if (target.Role == DogMemberRole.Owner)
        {
            if (!DogAccess.CanRemoveOwner(link))
            {
                return DogAccess.Refusal(link);
            }

            if (target.IsPrimary)
            {
                return Problems.Conflict(ErrorCodes.DogCannotRemovePrimary, "The primary owner cannot be removed; they can hand over the role or leave the dog.");
            }
        }

        // Registrations already made by the removed human are kept (V2 spec §4.9); their open requests that include the dog
        // are cancelled, as when they leave it (review). Their unused invitations are revoked, so that they cannot come back
        // with a link they kept (ADR 0072); an acceptance locks the dog too, so it ran before or finds the invitation revoked.
        var now = timeProvider.GetUtcNow();
        await db.DogMembers.Where(m => m.DogId == id && m.UserId == userId).ExecuteDeleteAsync(cancellationToken);
        await DogInvitationEndpoints.RevokeUnusedOfAuthorAsync(db, id, userId, onlyRole: null, now, cancellationToken);
        var careNotifications = await CareRules.CancelOpenRequestsOfLockedAsync(db, requestIds, callerId, now, cancellationToken);
        await transaction.CommitAsync(cancellationToken);
        foreach (var notification in careNotifications)
        {
            notifications.Enqueue(notification);
        }

        return TypedResults.NoContent();
    }

    private static async Task<Results<Ok<DogResponse>, ProblemHttpResult>> HandOverPrimaryOwner(
        Guid id,
        HandOverPrimaryOwnerRequest request,
        ClaimsPrincipal principal,
        UzuDbContext db,
        NotificationQueue notifications,
        TimeProvider timeProvider,
        CancellationToken cancellationToken)
    {
        // Same lock as leaving and removing (V2 spec §4.9): of two simultaneous hand-overs, the second
        // one finds that its author is no longer the primary owner.
        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
        var userId = principal.GetUserId();
        var (dog, _, problem) = await FindDogForAsync(db, id, userId, DogAccess.CanHandOverPrimary, cancellationToken, forUpdate: true);
        if (dog is null)
        {
            return problem!;
        }

        if (DogAccess.RoleOf(DogAccess.LinkOf(dog, request.UserId)) != DogMyRole.CoOwner)
        {
            return Problems.Conflict(ErrorCodes.DogTargetNotOwner, "The primary role can only be handed over to a co-owner of the dog.");
        }

        // Cleared before it is set: the partial unique index never sees two primary owners.
        await db.DogMembers.Where(m => m.DogId == id && m.UserId == userId)
            .ExecuteUpdateAsync(s => s.SetProperty(m => m.IsPrimary, false), cancellationToken);
        await SetPrimaryAsync(db, id, request.UserId, cancellationToken);

        // Inviting a co-owner is the primary owner's right: the former one's unused co-owner invitations go with the role;
        // their carer invitations stay, since a co-owner may create those (ADR 0072).
        await DogInvitationEndpoints.RevokeUnusedOfAuthorAsync(db, id, userId, DogMemberRole.Owner, timeProvider.GetUtcNow(), cancellationToken);
        await transaction.CommitAsync(cancellationToken);
        notifications.Enqueue(PrimaryChangedNotification(dog.Id, dog.Name, userId, request.UserId));

        var updated = await db.Dogs.AsNoTracking().WithMembers().SingleAsync(d => d.Id == id, cancellationToken);
        var hidden = await BlockQueries.HiddenUserIdSetAsync(db, userId, cancellationToken);
        return TypedResults.Ok(DogResponse.From(updated, hidden, userId));
    }

    /// <summary>
    /// The co-owner who takes over the primary role when the primary owner <paramref name="leavingUserId"/> leaves or
    /// deletes their account: the oldest co-owner link (V2 spec §4.9); null when there is none. Requires
    /// <see cref="Dog.Members"/> to be loaded, after the dog row was locked.
    /// </summary>
    internal static DogMember? OldestCoOwner(Dog dog, Guid leavingUserId) =>
        dog.Members
            .Where(m => m.UserId != leavingUserId && m.Role == DogMemberRole.Owner && !m.IsPrimary)
            .OrderBy(m => m.CreatedAt).ThenBy(m => m.UserId)
            .FirstOrDefault();

    /// <summary>Makes <paramref name="userId"/>'s link the primary one; the previous primary link must already be cleared or deleted.</summary>
    internal static Task SetPrimaryAsync(UzuDbContext db, Guid dogId, Guid userId, CancellationToken cancellationToken) =>
        db.DogMembers.Where(m => m.DogId == dogId && m.UserId == userId)
            .ExecuteUpdateAsync(s => s.SetProperty(m => m.IsPrimary, true), cancellationToken);

    /// <summary><c>dog_primary_changed</c> to the new primary owner (V2 spec §4.15): always sent, opens the dog.</summary>
    internal static NotificationRequest PrimaryChangedNotification(Guid dogId, string dogName, Guid actorId, Guid newPrimaryId) =>
        new(NotificationType.DogPrimaryChanged, NotificationSubject.ForDog(dogId, dogName), actorId, [newPrimaryId]);

    /// <summary><c>dog_deleted</c> to the dog's other humans, carers included (V2 spec §4.15): always sent, without link.</summary>
    internal static NotificationRequest DogDeletedNotification(Guid dogId, string dogName, Guid actorId, IReadOnlyCollection<Guid> recipientIds) =>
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
    internal static async Task<List<NotificationRequest>> DeleteLockedDogsAsync(
        UzuDbContext db, IReadOnlyCollection<Guid> dogIds, Guid? actorId, DateTimeOffset now, CancellationToken cancellationToken)
    {
        if (dogIds.Count == 0)
        {
            return [];
        }

        var told = await CareRules.CancelRequestsLeftWithoutDogsAsync(db, dogIds, actorId, now, cancellationToken);

        await db.Registrations
            .Where(r => r.DogId != null && dogIds.Contains(r.DogId.Value)
                && (r.Status == RegistrationStatus.Pending || r.Status == RegistrationStatus.Accepted)
                && r.Walk.StartsAt > now)
            .ExecuteUpdateAsync(s => s.SetProperty(r => r.Status, RegistrationStatus.Cancelled), cancellationToken);
        await db.Dogs.Where(d => dogIds.Contains(d.Id)).ExecuteDeleteAsync(cancellationToken);
        return told;
    }

    /// <summary>
    /// Loads a dog, with its humans, for an action of <paramref name="userId"/> that <paramref name="right"/> (a row of
    /// <see cref="DogAccess"/>) must allow: 404 <c>dog.not_found</c> when the dog does not exist, or when the user is
    /// not linked to it and all its humans are hidden from them (V2 spec §4.4); otherwise the refusal of
    /// <see cref="DogAccess.Refusal"/> (403 <c>dog.forbidden</c> or <c>dog.not_primary_owner</c>). Returns the user's
    /// link (null when not linked) along with the dog.
    /// </summary>
    /// <param name="forUpdate">Locks the dog row (<c>SELECT … FOR UPDATE</c>) until the current transaction ends.</param>
    internal static async Task<(Dog? Dog, DogMember? Link, ProblemHttpResult? Problem)> FindDogForAsync(
        UzuDbContext db, Guid id, Guid userId, Func<DogMember?, bool> right, CancellationToken cancellationToken, bool forUpdate = false)
    {
        var dog = forUpdate
            ? await LockDogAsync(db, id, cancellationToken)
            : await db.Dogs.SingleOrDefaultAsync(d => d.Id == id, cancellationToken);
        if (dog is null)
        {
            return (null, null, DogNotFound());
        }

        // Read after the lock: these are the humans committed when the lock was obtained.
        await db.Entry(dog).Collection(d => d.Members).Query().Include(m => m.User).LoadAsync(cancellationToken);
        var link = DogAccess.LinkOf(dog, userId);
        if (right(link))
        {
            return (dog, link, null);
        }

        if (link is null && dog.IsHidden(await BlockQueries.HiddenUserIdSetAsync(db, userId, cancellationToken)))
        {
            return (null, null, DogNotFound());
        }

        return (null, link, DogAccess.Refusal(link));
    }

    /// <summary>Loads a dog and locks its row (<c>SELECT … FOR UPDATE</c>) until the current transaction ends.</summary>
    internal static async Task<Dog?> LockDogAsync(UzuDbContext db, Guid id, CancellationToken cancellationToken) =>
        (await db.Dogs.FromSql($"SELECT * FROM dogs WHERE id = {id} FOR UPDATE").ToListAsync(cancellationToken)).SingleOrDefault();

    /// <summary>
    /// Locks the account row until the current transaction ends: creating a dog and accepting an
    /// invitation take it so that the limit of dogs per human holds (ADR 0037, 0042). Taken before
    /// any dog lock (lock order: account, dogs, walks).
    /// </summary>
    internal static Task LockUserAsync(UzuDbContext db, Guid userId, CancellationToken cancellationToken) =>
        db.Database.SqlQuery<Guid>($"SELECT id AS \"Value\" FROM users WHERE id = {userId} FOR UPDATE").ToListAsync(cancellationToken);

    /// <summary>
    /// Whether the user already has <see cref="Dog.MaxPerOwner"/> dogs, counted on their <c>Owner</c> links (shared dogs
    /// included, dogs they look after excluded; V2 spec §4.9).
    /// </summary>
    internal static async Task<bool> HasReachedLimitAsync(UzuDbContext db, Guid userId, CancellationToken cancellationToken) =>
        await db.DogMembers.CountAsync(m => m.UserId == userId && m.Role == DogMemberRole.Owner, cancellationToken) >= Dog.MaxPerOwner;

    /// <summary>Whether the user is already the regular carer of <see cref="Dog.MaxCarerLinksPerUser"/> dogs (V2 spec §4.9).</summary>
    internal static async Task<bool> HasReachedCarerLimitAsync(UzuDbContext db, Guid userId, CancellationToken cancellationToken) =>
        await db.DogMembers.CountAsync(m => m.UserId == userId && m.Role == DogMemberRole.Carer, cancellationToken) >= Dog.MaxCarerLinksPerUser;

    internal static ProblemHttpResult LimitReached() =>
        Problems.Conflict(ErrorCodes.DogLimitReached, $"A human cannot have more than {Dog.MaxPerOwner} dogs.");

    internal static ProblemHttpResult CarerLimitReached() =>
        Problems.Conflict(ErrorCodes.DogCarerLimitReached, $"A human cannot be the regular carer of more than {Dog.MaxCarerLinksPerUser} dogs.");

    internal static ProblemHttpResult DogNotFound() => Problems.NotFound(ErrorCodes.DogNotFound, "The dog does not exist.");

    private static string? NullIfBlank(string? value) => string.IsNullOrWhiteSpace(value) ? null : value.Trim();
}
