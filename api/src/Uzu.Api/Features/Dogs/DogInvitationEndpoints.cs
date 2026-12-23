using System.Security.Claims;
using Uzu.Api.Common;
using Uzu.Api.Features.Blocks;
using Uzu.Api.Features.Users;
using Uzu.Api.Infrastructure.Persistence;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.EntityFrameworkCore;

namespace Uzu.Api.Features.Dogs;

/// <summary>
/// Invitations to become one of a dog's humans (spec §4.1, V2 §4.9, ADR 0042, 0050). Who creates, lists and revokes
/// them follows the rights matrix (<see cref="DogAccess"/>): co-owner invitations are the primary owner's, carer
/// invitations any owner's. The invited person, signed in, looks at one by its token and accepts it.
/// </summary>
public static class DogInvitationEndpoints
{
    public static IEndpointRouteBuilder MapDogInvitationEndpoints(this IEndpointRouteBuilder routes)
    {
        var dogs = routes.MapGroup("/dogs/{id:guid}/invitations").WithTags("Dogs");

        dogs.MapPost("", CreateInvitation)
            .WithName("createDogInvitation")
            .WithSummary("Create an invitation to the dog: role Owner (co-owner) by the primary owner only, role Carer (regular carer) by the primary owner or a co-owner. Returns the token and the link uzu://invitation/{token}, once; valid 7 days, single use; 10 pending invitations at most per dog.")
            .ProducesValidationProblem()
            .ProducesProblem(StatusCodes.Status403Forbidden)
            .ProducesProblem(StatusCodes.Status404NotFound)
            .ProducesProblem(StatusCodes.Status409Conflict);

        dogs.MapGet("", ListInvitations)
            .WithName("listDogInvitations")
            .WithSummary("Pending invitations of the dog, oldest first, without their tokens: all of them for the primary owner, Carer invitations only for a co-owner.")
            .ProducesProblem(StatusCodes.Status403Forbidden)
            .ProducesProblem(StatusCodes.Status404NotFound);

        dogs.MapDelete("/{invitationId:guid}", RevokeInvitation)
            .WithName("revokeDogInvitation")
            .WithSummary("Revoke an invitation of the dog that has not been used: a co-owner invitation by the primary owner only, a carer invitation by the primary owner or a co-owner. Idempotent.")
            .ProducesProblem(StatusCodes.Status403Forbidden)
            .ProducesProblem(StatusCodes.Status404NotFound)
            .ProducesProblem(StatusCodes.Status409Conflict);

        var tokens = routes.MapGroup("/dog-invitations/{token}").WithTags("Dogs");

        tokens.MapGet("", GetInvitation)
            .WithName("getDogInvitation")
            .WithSummary("Look at an invitation before accepting it: the dog, who invited, the role offered. Gives no right on the dog.")
            .ProducesProblem(StatusCodes.Status404NotFound)
            .ProducesProblem(StatusCodes.Status409Conflict)
            .ProducesProblem(StatusCodes.Status410Gone);

        tokens.MapPost("/accept", AcceptInvitation)
            .WithName("acceptDogInvitation")
            .WithSummary("Accept an invitation: the signed-in user becomes a co-owner or a regular carer of the dog. 409 dog.already_member when already linked to it, whatever the role. Returns the dog.")
            .ProducesProblem(StatusCodes.Status403Forbidden)
            .ProducesProblem(StatusCodes.Status404NotFound)
            .ProducesProblem(StatusCodes.Status409Conflict)
            .ProducesProblem(StatusCodes.Status410Gone);

        return routes;
    }

    private static async Task<Results<Created<CreatedDogInvitationResponse>, ProblemHttpResult>> CreateInvitation(
        Guid id,
        CreateDogInvitationRequest request,
        ClaimsPrincipal principal,
        UzuDbContext db,
        TimeProvider timeProvider,
        CancellationToken cancellationToken)
    {
        // The dog row is locked so that simultaneous creations cannot pass the cap of pending
        // invitations together (V2 spec §4.9).
        var userId = principal.GetUserId();
        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
        var (dog, _, problem) = await DogEndpoints.FindDogForAsync(db, id, userId, RightToInvite(request.Role), cancellationToken, forUpdate: true);
        if (dog is null)
        {
            return problem!;
        }

        var now = timeProvider.GetUtcNow();
        if (await Pending(db, id, now).CountAsync(cancellationToken) >= DogInvitation.MaxPendingPerDog)
        {
            return Problems.Conflict(ErrorCodes.InvitationLimitReached, $"A dog cannot have more than {DogInvitation.MaxPendingPerDog} pending invitations.");
        }

        var token = DogInvitation.NewToken();
        var invitation = new DogInvitation
        {
            DogId = dog.Id,
            CreatedById = userId,
            Role = request.Role,
            TokenHash = DogInvitation.Hash(token),
            ExpiresAt = TruncateToMicroseconds(now + DogInvitation.Lifetime),
        };
        db.DogInvitations.Add(invitation);
        await db.SaveChangesAsync(cancellationToken);
        await transaction.CommitAsync(cancellationToken);
        return TypedResults.Created(
            (string?)null,
            new CreatedDogInvitationResponse(
                invitation.Id, dog.Id, invitation.Role, token, DogInvitation.LinkPrefix + token, invitation.ExpiresAt, invitation.CreatedAt));
    }

    private static async Task<Results<Ok<List<DogInvitationResponse>>, ProblemHttpResult>> ListInvitations(
        Guid id, ClaimsPrincipal principal, UzuDbContext db, TimeProvider timeProvider, CancellationToken cancellationToken)
    {
        var (dog, link, problem) = await DogEndpoints.FindDogForAsync(db, id, principal.GetUserId(), DogAccess.CanManageCarers, cancellationToken);
        if (dog is null)
        {
            return problem!;
        }

        // A co-owner sees the carer invitations only: the co-owner ones are the primary owner's (V2 spec §4.9).
        var seesOwnerInvitations = DogAccess.CanInviteOwner(link);
        var invitations = await Pending(db, id, timeProvider.GetUtcNow()).AsNoTracking()
            .Where(i => seesOwnerInvitations || i.Role == DogMemberRole.Carer)
            .Include(i => i.CreatedBy)
            .OrderBy(i => i.CreatedAt).ThenBy(i => i.Id)
            .ToListAsync(cancellationToken);
        return TypedResults.Ok(invitations.Select(DogInvitationResponse.From).ToList());
    }

    private static async Task<Results<NoContent, ProblemHttpResult>> RevokeInvitation(
        Guid id, Guid invitationId, ClaimsPrincipal principal, UzuDbContext db, TimeProvider timeProvider, CancellationToken cancellationToken)
    {
        var (dog, link, problem) = await DogEndpoints.FindDogForAsync(db, id, principal.GetUserId(), DogAccess.CanManageCarers, cancellationToken);
        if (dog is null)
        {
            return problem!;
        }

        // Revoking follows the right to create (V2 spec §4.9): a co-owner invitation is the primary owner's.
        var role = await db.DogInvitations.AsNoTracking()
            .Where(i => i.Id == invitationId && i.DogId == id)
            .Select(i => (DogMemberRole?)i.Role)
            .SingleOrDefaultAsync(cancellationToken);
        if (role is null)
        {
            return NotFound();
        }

        if (!RightToInvite(role.Value)(link))
        {
            return DogAccess.Refusal(link);
        }

        // Conditional update: an acceptance running at the same time either used the invitation
        // first (409 below) or finds it revoked.
        var now = timeProvider.GetUtcNow();
        var revoked = await db.DogInvitations
            .Where(i => i.Id == invitationId && i.DogId == id && i.UsedAt == null && i.RevokedAt == null)
            .ExecuteUpdateAsync(s => s.SetProperty(i => i.RevokedAt, now), cancellationToken);
        if (revoked == 1)
        {
            return TypedResults.NoContent();
        }

        var current = await db.DogInvitations.AsNoTracking()
            .Where(i => i.Id == invitationId && i.DogId == id)
            .Select(i => new { i.UsedAt })
            .SingleOrDefaultAsync(cancellationToken);
        return current switch
        {
            null => NotFound(),
            { UsedAt: not null } => AlreadyUsed(),
            _ => TypedResults.NoContent(),
        };
    }

    private static async Task<Results<Ok<DogInvitationPreviewResponse>, ProblemHttpResult>> GetInvitation(
        string token, ClaimsPrincipal principal, UzuDbContext db, TimeProvider timeProvider, CancellationToken cancellationToken)
    {
        var invitation = await FindByTokenAsync(db, token, cancellationToken);
        if (CheckUsable(invitation, timeProvider.GetUtcNow()) is { } problem)
        {
            return problem;
        }

        var dog = await db.Dogs.AsNoTracking().WithMembers().SingleAsync(d => d.Id == invitation!.DogId, cancellationToken);
        var invitedBy = invitation!.CreatedById is { } createdById
            ? await db.Users.AsNoTracking().SingleOrDefaultAsync(u => u.Id == createdById, cancellationToken)
            : null;

        // The inviter is shown like a deleted account when hidden for the viewer (spec §4.4).
        var hidden = await BlockQueries.HiddenUserIdSetAsync(db, principal.GetUserId(), cancellationToken);
        return TypedResults.Ok(new DogInvitationPreviewResponse(
            DogResponse.From(dog, hidden, principal.GetUserId()),
            invitedBy is null || hidden.Contains(invitedBy.Id) ? null : UserSummaryResponse.From(invitedBy),
            invitation.Role,
            invitation.ExpiresAt));
    }

    private static async Task<Results<Ok<DogResponse>, ProblemHttpResult>> AcceptInvitation(
        string token, ClaimsPrincipal principal, UzuDbContext db, TimeProvider timeProvider, CancellationToken cancellationToken)
    {
        var userId = principal.GetUserId();
        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);

        // Lock order (ADR 0037, 0042): the account (limit of dogs), then the dog ("at least one
        // owner" and concurrent acceptances), then the invitation itself. Deleting the dog locks
        // the dog before its invitations go by cascade, so the invitation is never locked first.
        await DogEndpoints.LockUserAsync(db, userId, cancellationToken);
        var found = await FindByTokenAsync(db, token, cancellationToken);
        if (found is null || found.RevokedAt is not null)
        {
            return NotFound();
        }

        var dog = await DogEndpoints.LockDogAsync(db, found.DogId, cancellationToken);
        var invitation = dog is null
            ? null
            : (await db.DogInvitations.FromSql($"SELECT * FROM dog_invitations WHERE id = {found.Id} FOR UPDATE").ToListAsync(cancellationToken)).SingleOrDefault();
        var now = timeProvider.GetUtcNow();
        if (CheckUsable(invitation, now) is { } problem)
        {
            return problem;
        }

        // Spec §4.1, in the order of its table, after the three checks of the invitation itself. Already
        // linked, whatever the role: a carer is never promoted in place (V2 spec §4.9).
        if (await db.DogMembers.AnyAsync(m => m.DogId == dog!.Id && m.UserId == userId, cancellationToken))
        {
            return Problems.Conflict(ErrorCodes.DogAlreadyMember, "You are already one of this dog's humans.");
        }

        // Owner links count towards the 20 dogs, carer links have their own cap (V2 spec §4.9).
        if (invitation!.Role == DogMemberRole.Owner && await DogEndpoints.HasReachedLimitAsync(db, userId, cancellationToken))
        {
            return DogEndpoints.LimitReached();
        }

        if (invitation.Role == DogMemberRole.Carer && await DogEndpoints.HasReachedCarerLimitAsync(db, userId, cancellationToken))
        {
            return DogEndpoints.CarerLimitReached();
        }

        // Never primary: the dog already has its primary owner.
        db.DogMembers.Add(new DogMember { DogId = dog!.Id, UserId = userId, Role = invitation.Role });
        invitation.UsedAt = now;
        invitation.UsedById = userId;
        await db.SaveChangesAsync(cancellationToken);
        await transaction.CommitAsync(cancellationToken);

        var accepted = await db.Dogs.AsNoTracking().WithMembers().SingleAsync(d => d.Id == dog.Id, cancellationToken);
        var hidden = await BlockQueries.HiddenUserIdSetAsync(db, userId, cancellationToken);
        return TypedResults.Ok(DogResponse.From(accepted, hidden, userId));
    }

    /// <summary>
    /// Revokes, like an explicit revocation, the unused invitations of the dog that <paramref name="authorId"/> created:
    /// all of them, or those for <paramref name="onlyRole"/>. Called when the author is removed from the dog or hands over
    /// the primary role (ADR 0072), in that transaction and under the dog lock; not when they leave by themselves or delete
    /// their account (ADR 0042, decision 3).
    /// </summary>
    internal static Task<int> RevokeUnusedOfAuthorAsync(
        UzuDbContext db, Guid dogId, Guid authorId, DogMemberRole? onlyRole, DateTimeOffset now, CancellationToken cancellationToken)
    {
        var unused = db.DogInvitations.Where(i => i.DogId == dogId && i.CreatedById == authorId && i.UsedAt == null && i.RevokedAt == null);
        if (onlyRole is { } role)
        {
            unused = unused.Where(i => i.Role == role);
        }

        return unused.ExecuteUpdateAsync(s => s.SetProperty(i => i.RevokedAt, now), cancellationToken);
    }

    /// <summary>The row of the matrix that creating or revoking an invitation for <paramref name="role"/> needs (V2 spec §4.9).</summary>
    private static Func<DogMember?, bool> RightToInvite(DogMemberRole role) =>
        role == DogMemberRole.Owner ? DogAccess.CanInviteOwner : DogAccess.CanManageCarers;

    /// <summary>The dog's pending invitations: neither used, revoked nor expired at <paramref name="now"/>.</summary>
    private static IQueryable<DogInvitation> Pending(UzuDbContext db, Guid dogId, DateTimeOffset now) =>
        db.DogInvitations.Where(i => i.DogId == dogId && i.UsedAt == null && i.RevokedAt == null && i.ExpiresAt > now);

    /// <summary>The invitation whose token this is, read without tracking; null for a malformed or unknown token.</summary>
    private static async Task<DogInvitation?> FindByTokenAsync(UzuDbContext db, string token, CancellationToken cancellationToken)
    {
        if (!DogInvitation.IsWellFormed(token))
        {
            return null;
        }

        var hash = DogInvitation.Hash(token);
        return await db.DogInvitations.AsNoTracking().SingleOrDefaultAsync(i => i.TokenHash == hash, cancellationToken);
    }

    /// <summary>The first three rules of spec §4.1, in order: exists and not revoked, not used, not expired.</summary>
    private static ProblemHttpResult? CheckUsable(DogInvitation? invitation, DateTimeOffset now) => invitation switch
    {
        null or { RevokedAt: not null } => NotFound(),
        { UsedAt: not null } => AlreadyUsed(),
        _ when invitation.ExpiresAt <= now => Problems.Create(StatusCodes.Status410Gone, ErrorCodes.InvitationExpired, "The invitation has expired."),
        _ => null,
    };

    private static ProblemHttpResult NotFound() => Problems.NotFound(ErrorCodes.InvitationNotFound, "The invitation does not exist or was revoked.");

    private static ProblemHttpResult AlreadyUsed() => Problems.Conflict(ErrorCodes.InvitationAlreadyUsed, "The invitation has already been used.");

    private static DateTimeOffset TruncateToMicroseconds(DateTimeOffset value) =>
        value.AddTicks(-(value.Ticks % TimeSpan.TicksPerMicrosecond)).ToUniversalTime();
}
