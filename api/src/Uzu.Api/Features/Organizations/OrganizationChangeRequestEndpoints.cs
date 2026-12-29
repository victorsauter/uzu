using System.Security.Claims;
using Uzu.Api.Common;
using Uzu.Api.Features.Admin;
using Uzu.Api.Features.Notifications;
using Uzu.Api.Infrastructure.Auth;
using Uzu.Api.Infrastructure.Persistence;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;

namespace Uzu.Api.Features.Organizations;

/// <summary>
/// How the owner of an organisation approved once asks for another name or kind (V2 spec §4.14, ADR 0078): file a request,
/// or withdraw it. The current values stay in force; a requested one shows nowhere but to the owner, the educators and
/// the administrators, who answer it (<see cref="AdminOrganizationEndpoints"/>).
/// </summary>
public static class OrganizationChangeRequestEndpoints
{
    public static IEndpointRouteBuilder MapOrganizationChangeRequestEndpoints(this IEndpointRouteBuilder routes)
    {
        var group = routes.MapGroup("/organizations/{id:guid}/change-requests").WithTags("Organizations");

        group.MapPost("", CreateChangeRequest)
            .WithName("createOrganizationChangeRequest")
            .WithSummary("Ask for another name or kind for an organisation that has been approved (owner only, one waiting request at a time). The current ones stay until an administrator accepts.")
            .ProducesValidationProblem()
            .ProducesProblem(StatusCodes.Status401Unauthorized)
            .ProducesProblem(StatusCodes.Status403Forbidden)
            .ProducesProblem(StatusCodes.Status404NotFound)
            .ProducesProblem(StatusCodes.Status409Conflict);

        group.MapDelete("/{requestId:guid}", WithdrawChangeRequest)
            .WithName("withdrawOrganizationChangeRequest")
            .WithSummary("Withdraw a waiting change request (owner only). Repeating it changes nothing.")
            .ProducesProblem(StatusCodes.Status403Forbidden)
            .ProducesProblem(StatusCodes.Status404NotFound)
            .ProducesProblem(StatusCodes.Status409Conflict);

        return routes;
    }

    /// <summary>
    /// Files a request. Locks the account, then the organisation row (V2 spec §4.11): the new row references the account, so
    /// an account deletion running at the same time either ran first, or waits and cancels the request it finds. The
    /// organisation is read after its lock, so of two requests sent together the second finds the first.
    /// </summary>
    private static async Task<Results<Created<OrganizationChangeRequestResponse>, ProblemHttpResult>> CreateChangeRequest(
        Guid id,
        CreateOrganizationChangeRequestRequest request,
        ClaimsPrincipal principal,
        UzuDbContext db,
        IOptions<AdminOptions> admin,
        NotificationQueue notifications,
        CancellationToken cancellationToken)
    {
        var userId = principal.GetUserId();
        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
        if ((await db.LockUsersAsync([userId], RowLock.KeyShare, cancellationToken)).Count == 0)
        {
            return Problems.Unauthorized(ErrorCodes.Unauthenticated, "The account no longer exists.");
        }

        var (access, problem) = await db.LockManagedAsync(admin.Value, id, userId, cancellationToken);
        if (access is null)
        {
            return problem!;
        }

        var organization = access.Organization;
        if (!organization.IsNameAndKindLocked)
        {
            return Problems.Conflict(
                ErrorCodes.OrganizationNotApproved,
                "The name and kind of an organisation that has never been approved are changed directly.");
        }

        if (await db.OrganizationChangeRequests.AnyAsync(
            r => r.OrganizationId == id && r.Status == OrganizationChangeRequestStatus.Pending, cancellationToken))
        {
            return Problems.Conflict(ErrorCodes.OrganizationChangeAlreadyPending, "A change request of this organisation is already waiting.");
        }

        var name = request.Name?.Trim() ?? organization.Name;
        var kind = request.Kind ?? organization.Kind;
        if (organization.HasNameAndKind(name, kind))
        {
            return Problems.Conflict(ErrorCodes.OrganizationChangeUnchanged, "The organisation already has this name and kind.");
        }

        var changeRequest = new OrganizationChangeRequest
        {
            OrganizationId = id,
            PreviousName = organization.Name,
            PreviousKind = organization.Kind,
            RequestedName = name,
            RequestedKind = kind,
            RequestedById = userId,
        };
        db.OrganizationChangeRequests.Add(changeRequest);
        await db.SaveChangesAsync(cancellationToken);
        await transaction.CommitAsync(cancellationToken);
        notifications.Enqueue(new NotificationRequest(
            NotificationType.OrganizationChangeRequested,
            NotificationSubject.ForOrganizationChangeReview(changeRequest.Id),
            userId,
            await db.AdminIdsAsync(admin.Value, cancellationToken)));
        return TypedResults.Created((string?)null, OrganizationChangeRequestResponse.From(changeRequest));
    }

    /// <summary>
    /// Withdraws a request. The row stays, <c>Withdrawn</c>. Its status is read after the lock of the organisation row, which
    /// every write that changes it takes.
    /// </summary>
    private static async Task<Results<NoContent, ProblemHttpResult>> WithdrawChangeRequest(
        Guid id,
        Guid requestId,
        ClaimsPrincipal principal,
        UzuDbContext db,
        IOptions<AdminOptions> admin,
        CancellationToken cancellationToken)
    {
        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
        var (access, problem) = await db.LockOwnedAsync(admin.Value, id, principal.GetUserId(), cancellationToken);
        if (access is null)
        {
            return problem!;
        }

        var changeRequest = await db.OrganizationChangeRequests
            .SingleOrDefaultAsync(r => r.Id == requestId && r.OrganizationId == id, cancellationToken);
        switch (changeRequest?.Status)
        {
            case null:
                return OrganizationQueries.ChangeRequestNotFound();
            case OrganizationChangeRequestStatus.Withdrawn:
                return TypedResults.NoContent();
            case OrganizationChangeRequestStatus.Pending:
                changeRequest.Status = OrganizationChangeRequestStatus.Withdrawn;
                await db.SaveChangesAsync(cancellationToken);
                await transaction.CommitAsync(cancellationToken);
                return TypedResults.NoContent();
            default:
                return OrganizationQueries.ChangeRequestNotPending();
        }
    }
}
