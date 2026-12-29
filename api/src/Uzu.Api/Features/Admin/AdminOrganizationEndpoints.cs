using System.ComponentModel.DataAnnotations;
using System.Security.Claims;
using Uzu.Api.Common;
using Uzu.Api.Features.Notifications;
using Uzu.Api.Features.Organizations;
using Uzu.Api.Features.Photos;
using Uzu.Api.Features.Users;
using Uzu.Api.Infrastructure.Persistence;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.EntityFrameworkCore;

namespace Uzu.Api.Features.Admin;

/// <summary>
/// Administration of the organisations (V2 spec §4.14, ADR 0078): the lists, one organisation or change request with what an
/// administrator needs to decide, and the four decisions. Each decision locks the administrator's own account, then the
/// organisation row, reads the state after the locks, and tells the owner after the commit; repeating it changes nothing and
/// notifies nobody.
/// </summary>
internal static class AdminOrganizationEndpoints
{
    /// <param name="group">The <c>/admin</c> group: it refuses anyone but an administrator.</param>
    public static void MapAdminOrganizationEndpoints(this RouteGroupBuilder group)
    {
        group.MapGet("/organizations", ListOrganizations)
            .WithName("adminListOrganizations")
            .WithSummary("List organisations in one status, or all of them. Pending (the default): the oldest sending first; every other value: the last event first.")
            .ProducesValidationProblem();

        group.MapGet("/organizations/{id:guid}", GetOrganization)
            .WithName("adminGetOrganization")
            .WithSummary("Read an organisation, whatever its status, with its page, its dates, the reason of its latest refusal and its change requests.")
            .ProducesProblem(StatusCodes.Status404NotFound);

        group.MapPost("/organizations/{id:guid}/approve", ApproveOrganization)
            .WithName("adminApproveOrganization")
            .WithSummary("Approve an organisation under the name and kind that were read, refused if they changed since; its owner is notified. Idempotent.")
            .ProducesValidationProblem()
            .ProducesProblem(StatusCodes.Status401Unauthorized)
            .ProducesProblem(StatusCodes.Status404NotFound)
            .ProducesProblem(StatusCodes.Status409Conflict);

        group.MapPost("/organizations/{id:guid}/reject", RejectOrganization)
            .WithName("adminRejectOrganization")
            .WithSummary("Refuse an organisation, or withdraw its approval, with a reason sent to its owner; refused if its status is no longer the one that was read. Idempotent: the first reason stays.")
            .ProducesValidationProblem()
            .ProducesProblem(StatusCodes.Status401Unauthorized)
            .ProducesProblem(StatusCodes.Status404NotFound)
            .ProducesProblem(StatusCodes.Status409Conflict);

        group.MapGet("/organization-change-requests", ListChangeRequests)
            .WithName("adminListOrganizationChangeRequests")
            .WithSummary("List the requests to change the name or kind of an organisation in one status (Pending by default), oldest first.")
            .ProducesValidationProblem();

        group.MapGet("/organization-change-requests/{id:guid}", GetChangeRequest)
            .WithName("adminGetOrganizationChangeRequest")
            .WithSummary("Read a change request, with its organisation as it is now and the requests it sent before.")
            .ProducesProblem(StatusCodes.Status404NotFound);

        group.MapPost("/organization-change-requests/{id:guid}/accept", AcceptChangeRequest)
            .WithName("adminAcceptOrganizationChangeRequest")
            .WithSummary("Accept a waiting change request: its name and kind apply together, and the owner is notified. Refused if the name or kind changed since it was sent. Idempotent.")
            .ProducesProblem(StatusCodes.Status401Unauthorized)
            .ProducesProblem(StatusCodes.Status404NotFound)
            .ProducesProblem(StatusCodes.Status409Conflict);

        group.MapPost("/organization-change-requests/{id:guid}/decline", DeclineChangeRequest)
            .WithName("adminDeclineOrganizationChangeRequest")
            .WithSummary("Decline a waiting change request, with a reason sent to the owner. Idempotent: the first reason stays.")
            .ProducesValidationProblem()
            .ProducesProblem(StatusCodes.Status401Unauthorized)
            .ProducesProblem(StatusCodes.Status404NotFound)
            .ProducesProblem(StatusCodes.Status409Conflict);
    }

    private static async Task<Ok<List<AdminOrganizationResponse>>> ListOrganizations(
        UzuDbContext db,
        CancellationToken cancellationToken,
        AdminOrganizationFilter status = AdminOrganizationFilter.Pending,
        [Range(1, Paging.MaxLimit)] int limit = Paging.DefaultLimit)
    {
        var organizations = db.Organizations.AsNoTracking();
        if (StatusOf(status) is { } only)
        {
            organizations = organizations.Where(o => o.Status == only);
        }

        organizations = status == AdminOrganizationFilter.Pending
            ? organizations.OldestSendingFirst()
            : organizations.LastEventFirst(db);
        var rows = await ToRows(organizations.Take(limit), db).ToListAsync(cancellationToken);
        return TypedResults.Ok(rows.Select(ToResponse).ToList());
    }

    /// <summary>The status a filter keeps; null for every organisation.</summary>
    private static OrganizationStatus? StatusOf(AdminOrganizationFilter filter) => filter switch
    {
        AdminOrganizationFilter.Pending => OrganizationStatus.Pending,
        AdminOrganizationFilter.Approved => OrganizationStatus.Approved,
        AdminOrganizationFilter.Rejected => OrganizationStatus.Rejected,
        AdminOrganizationFilter.Closed => OrganizationStatus.Closed,
        AdminOrganizationFilter.All => null,
        _ => throw new ArgumentOutOfRangeException(nameof(filter), filter, null),
    };

    private static OrganizationStatus StatusOf(RejectableOrganizationStatus status) => status switch
    {
        RejectableOrganizationStatus.Pending => OrganizationStatus.Pending,
        RejectableOrganizationStatus.Approved => OrganizationStatus.Approved,
        _ => throw new ArgumentOutOfRangeException(nameof(status), status, null),
    };

    private static async Task<Results<Ok<AdminOrganizationDetailResponse>, ProblemHttpResult>> GetOrganization(
        Guid id, UzuDbContext db, CancellationToken cancellationToken)
    {
        var row = await ToRows(db.Organizations.AsNoTracking().Where(o => o.Id == id), db).SingleOrDefaultAsync(cancellationToken);
        if (row is null)
        {
            return OrganizationQueries.NotFound();
        }

        var photos = await db.LoadPagePhotosAsync(id, cancellationToken);
        var requests = await db.OrganizationChangeRequests.AsNoTracking()
            .Where(r => r.OrganizationId == id)
            .OrderByDescending(r => r.CreatedAt).ThenByDescending(r => r.Id)
            .Take(Paging.MaxLimit)
            .ToListAsync(cancellationToken);
        var organization = row.Organization;
        var listed = ToResponse(row);
        return TypedResults.Ok(new AdminOrganizationDetailResponse(
            listed.Id,
            listed.Name,
            listed.Description,
            listed.City,
            listed.Status,
            listed.CreatedBy,
            listed.MemberCount,
            listed.CreatedAt,
            listed.Kind,
            listed.Owner,
            listed.Phone,
            listed.Website,
            listed.PublicEmail,
            listed.ApprovedAt,
            listed.ResubmittedAt,
            listed.LastEvent,
            listed.ChangeRequested,
            organization.AddressLabel,
            organization.Location?.Y,
            organization.Location?.X,
            photos.Select(PhotoResponse.From).ToList(),
            organization.RejectedAt,
            organization.RejectionReason,
            organization.LastApprovedAt,
            requests.Select(OrganizationChangeRequestResponse.From).ToList()));
    }

    /// <summary>
    /// V2 spec §4.14 (ADR 0078): approves what the administrator read. The lock alone is not enough, since a rename may
    /// commit just before it: the name and kind of the request are compared with the current ones after the lock.
    /// </summary>
    private static async Task<Results<Ok<AdminOrganizationResponse>, ProblemHttpResult>> ApproveOrganization(
        Guid id,
        ApproveOrganizationRequest request,
        ClaimsPrincipal principal,
        UzuDbContext db,
        NotificationQueue notifications,
        TimeProvider timeProvider,
        CancellationToken cancellationToken)
    {
        var adminId = principal.GetUserId();
        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
        var (organization, problem) = await LockOpenOrganizationAsync(db, adminId, id, cancellationToken);
        if (organization is null)
        {
            return problem!;
        }

        if (!organization.HasNameAndKind(request.Name, request.Kind))
        {
            return Problems.Conflict(
                ErrorCodes.OrganizationChangedSinceReview,
                "The name or kind of the organisation changed since it was read.");
        }

        var alreadyApproved = organization.Status == OrganizationStatus.Approved;
        if (alreadyApproved)
        {
            organization.DateUndatedApproval();
        }
        else
        {
            organization.Approve(timeProvider.GetUtcNowMicroseconds());
        }

        await db.SaveChangesAsync(cancellationToken);
        var response = await LoadResponseAsync(db, id, cancellationToken);
        await transaction.CommitAsync(cancellationToken);

        if (!alreadyApproved)
        {
            // Spec §4.4: the owner is told, once the approval is committed.
            notifications.Enqueue(new NotificationRequest(
                NotificationType.OrganizationApproved,
                NotificationSubject.ForOrganization(organization),
                adminId,
                await db.OwnerIdsAsync(id, cancellationToken)));
        }

        return TypedResults.Ok(response);
    }

    /// <summary>
    /// Refuses an organisation, or withdraws its approval. It disappears from other users' view; its walks and members are
    /// kept, its waiting change request too, and so is the date of its first approval, which keeps its name and kind locked.
    /// No walk is locked here: walks come before organisations in the lock order (ADR 0078).
    /// The status the administrator read is compared with the current one after the lock: a refusal never withdraws an
    /// approval given meanwhile, and a withdrawal never refuses an organisation sent again meanwhile. An organisation already
    /// rejected is what both ask for: a repeat, or the slower of two administrators, changes nothing.
    /// </summary>
    private static async Task<Results<Ok<AdminOrganizationResponse>, ProblemHttpResult>> RejectOrganization(
        Guid id,
        RejectOrganizationRequest request,
        ClaimsPrincipal principal,
        UzuDbContext db,
        NotificationQueue notifications,
        TimeProvider timeProvider,
        CancellationToken cancellationToken)
    {
        var adminId = principal.GetUserId();
        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
        var (organization, problem) = await LockOpenOrganizationAsync(db, adminId, id, cancellationToken);
        if (organization is null)
        {
            return problem!;
        }

        var alreadyRejected = organization.Status == OrganizationStatus.Rejected;
        if (!alreadyRejected && organization.Status != StatusOf(request.ExpectedStatus))
        {
            return Problems.Conflict(
                ErrorCodes.OrganizationDecidedMeanwhile,
                "The status of the organisation changed since it was read.");
        }

        if (!alreadyRejected)
        {
            organization.Reject(request.Reason.Trim(), timeProvider.GetUtcNowMicroseconds());
            await db.SaveChangesAsync(cancellationToken);
        }

        var response = await LoadResponseAsync(db, id, cancellationToken);
        await transaction.CommitAsync(cancellationToken);

        if (!alreadyRejected)
        {
            notifications.Enqueue(new NotificationRequest(
                NotificationType.OrganizationRejected,
                NotificationSubject.ForOrganization(organization),
                adminId,
                await db.OwnerIdsAsync(id, cancellationToken),
                organization.RejectionReason,
                ApprovalWithdrawn: organization.ApprovedAt is not null));
        }

        return TypedResults.Ok(response);
    }

    private static async Task<Ok<List<AdminOrganizationChangeRequestResponse>>> ListChangeRequests(
        UzuDbContext db,
        CancellationToken cancellationToken,
        OrganizationChangeRequestStatus status = OrganizationChangeRequestStatus.Pending,
        [Range(1, Paging.MaxLimit)] int limit = Paging.DefaultLimit)
    {
        var requests = await WithReferences(db.OrganizationChangeRequests.AsNoTracking())
            .Where(r => r.Status == status)
            .OrderBy(r => r.CreatedAt).ThenBy(r => r.Id)
            .Take(limit)
            .ToListAsync(cancellationToken);
        return TypedResults.Ok(requests.Select(ToResponse).ToList());
    }

    private static async Task<Results<Ok<AdminOrganizationChangeRequestDetailResponse>, ProblemHttpResult>> GetChangeRequest(
        Guid id, UzuDbContext db, CancellationToken cancellationToken)
    {
        var request = await WithReferences(db.OrganizationChangeRequests.AsNoTracking()).SingleOrDefaultAsync(r => r.Id == id, cancellationToken);
        if (request is null)
        {
            return OrganizationQueries.ChangeRequestNotFound();
        }

        var earlier = await db.OrganizationChangeRequests.AsNoTracking()
            .Where(r => r.OrganizationId == request.OrganizationId && r.Id != id && r.CreatedAt <= request.CreatedAt)
            .OrderByDescending(r => r.CreatedAt).ThenByDescending(r => r.Id)
            .Take(Paging.MaxLimit)
            .ToListAsync(cancellationToken);
        var listed = ToResponse(request);
        return TypedResults.Ok(new AdminOrganizationChangeRequestDetailResponse(
            listed.Id,
            listed.Organization,
            listed.PreviousName,
            listed.PreviousKind,
            listed.RequestedName,
            listed.RequestedKind,
            listed.Status,
            listed.DecisionReason,
            listed.RequestedBy,
            listed.DecidedBy,
            listed.CreatedAt,
            listed.DecidedAt,
            earlier.Select(OrganizationChangeRequestResponse.From).ToList()));
    }

    /// <summary>
    /// Applies the requested name and kind together. The status of the organisation does not change: one whose approval was
    /// withdrawn is not approved again. Refused when the name or kind in force are no longer those the request recorded: the
    /// administrator would accept a change other than the one they read.
    /// </summary>
    private static async Task<Results<Ok<AdminOrganizationChangeRequestResponse>, ProblemHttpResult>> AcceptChangeRequest(
        Guid id,
        ClaimsPrincipal principal,
        UzuDbContext db,
        NotificationQueue notifications,
        TimeProvider timeProvider,
        CancellationToken cancellationToken)
    {
        var adminId = principal.GetUserId();
        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
        var (request, problem) = await LockChangeRequestAsync(db, adminId, id, OrganizationChangeRequestStatus.Accepted, cancellationToken);
        if (request is null)
        {
            return problem!;
        }

        if (request.Status == OrganizationChangeRequestStatus.Pending)
        {
            var organization = request.Organization;
            if (!organization.HasNameAndKind(request.PreviousName, request.PreviousKind))
            {
                return Problems.Conflict(
                    ErrorCodes.OrganizationChangedSinceReview,
                    "The name or kind of the organisation changed since the request was sent.");
            }

            organization.Name = request.RequestedName;
            organization.Kind = request.RequestedKind;
            Decide(request, OrganizationChangeRequestStatus.Accepted, adminId, timeProvider);
            await db.SaveChangesAsync(cancellationToken);
            await transaction.CommitAsync(cancellationToken);
            await NotifyAnswerAsync(db, notifications, NotificationType.OrganizationChangeAccepted, request, adminId, cancellationToken);
        }

        return TypedResults.Ok(await LoadResponseAsync(db, request, cancellationToken));
    }

    private static async Task<Results<Ok<AdminOrganizationChangeRequestResponse>, ProblemHttpResult>> DeclineChangeRequest(
        Guid id,
        DeclineOrganizationChangeRequestRequest body,
        ClaimsPrincipal principal,
        UzuDbContext db,
        NotificationQueue notifications,
        TimeProvider timeProvider,
        CancellationToken cancellationToken)
    {
        var adminId = principal.GetUserId();
        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
        var (request, problem) = await LockChangeRequestAsync(db, adminId, id, OrganizationChangeRequestStatus.Declined, cancellationToken);
        if (request is null)
        {
            return problem!;
        }

        if (request.Status == OrganizationChangeRequestStatus.Pending)
        {
            request.DecisionReason = body.Reason.Trim();
            Decide(request, OrganizationChangeRequestStatus.Declined, adminId, timeProvider);
            await db.SaveChangesAsync(cancellationToken);
            await transaction.CommitAsync(cancellationToken);
            await NotifyAnswerAsync(db, notifications, NotificationType.OrganizationChangeDeclined, request, adminId, cancellationToken);
        }

        return TypedResults.Ok(await LoadResponseAsync(db, request, cancellationToken));
    }

    private static void Decide(OrganizationChangeRequest request, OrganizationChangeRequestStatus answer, Guid adminId, TimeProvider timeProvider)
    {
        request.Status = answer;
        request.DecidedById = adminId;
        request.DecidedAt = timeProvider.GetUtcNowMicroseconds();
    }

    /// <summary>Tells the owner, once the answer is committed. The organisation then has its new name, if any.</summary>
    private static async Task NotifyAnswerAsync(
        UzuDbContext db, NotificationQueue notifications, NotificationType type, OrganizationChangeRequest request, Guid adminId, CancellationToken cancellationToken) =>
        notifications.Enqueue(new NotificationRequest(
            type,
            NotificationSubject.ForOrganization(request.Organization),
            adminId,
            await db.OwnerIdsAsync(request.OrganizationId, cancellationToken),
            request.DecisionReason,
            OrganizationChange.Of(request)));

    /// <summary>
    /// Locks the administrator's account, then the organisation row (inside the caller's transaction, V2 spec §4.11), and
    /// loads an organisation an administrator can still decide on: 404, or 409 <c>organization.closed</c>.
    /// </summary>
    private static async Task<(Organization? Organization, ProblemHttpResult? Problem)> LockOpenOrganizationAsync(
        UzuDbContext db, Guid adminId, Guid id, CancellationToken cancellationToken)
    {
        if (!await LockAdminAsync(db, adminId, cancellationToken))
        {
            return (null, AccountGone());
        }

        await db.LockOrganizationAsync(id, RowLock.Update, cancellationToken);
        var organization = await db.Organizations.SingleOrDefaultAsync(o => o.Id == id, cancellationToken);
        if (organization is null)
        {
            return (null, OrganizationQueries.NotFound());
        }

        return organization.Status == OrganizationStatus.Closed
            ? (null, OrganizationQueries.Closed())
            : (organization, null);
    }

    /// <summary>
    /// Locks the administrator's account, then the row of the request's organisation, whose lock every write that depends on
    /// the request's status takes, and loads the request with its organisation: one that waits, or that already has
    /// <paramref name="answer"/> (nothing to do). Otherwise 404, or 409 <c>organization_change.not_pending</c>.
    /// </summary>
    private static async Task<(OrganizationChangeRequest? Request, ProblemHttpResult? Problem)> LockChangeRequestAsync(
        UzuDbContext db, Guid adminId, Guid id, OrganizationChangeRequestStatus answer, CancellationToken cancellationToken)
    {
        if (!await LockAdminAsync(db, adminId, cancellationToken))
        {
            return (null, AccountGone());
        }

        // The organisation of a request never changes, so its id may be read before the lock.
        var organizationId = await db.OrganizationChangeRequests
            .Where(r => r.Id == id).Select(r => (Guid?)r.OrganizationId).SingleOrDefaultAsync(cancellationToken);
        if (organizationId is not null)
        {
            await db.LockOrganizationAsync(organizationId.Value, RowLock.Update, cancellationToken);
        }

        var request = organizationId is null
            ? null
            : await db.OrganizationChangeRequests.Include(r => r.Organization).SingleOrDefaultAsync(r => r.Id == id, cancellationToken);
        if (request is null)
        {
            return (null, OrganizationQueries.ChangeRequestNotFound());
        }

        return request.Status == OrganizationChangeRequestStatus.Pending || request.Status == answer
            ? (request, null)
            : (null, OrganizationQueries.ChangeRequestNotPending());
    }

    /// <summary>
    /// <c>FOR KEY SHARE</c> on the administrator's own account, before any other row: the decision may refer to it, and the
    /// deletion of that account locks it before the organisations they own. False once the account is gone.
    /// </summary>
    private static async Task<bool> LockAdminAsync(UzuDbContext db, Guid adminId, CancellationToken cancellationToken) =>
        (await db.LockUsersAsync([adminId], RowLock.KeyShare, cancellationToken)).Count == 1;

    private static ProblemHttpResult AccountGone() =>
        Problems.Unauthorized(ErrorCodes.Unauthenticated, "The account no longer exists.");

    /// <summary>What the list shows of an organisation, read in one query.</summary>
    private sealed record OrganizationRow(
        Organization Organization, User? CreatedBy, User? Owner, int MemberCount, DateTimeOffset? LastChangeRequestedAt, bool ChangeRequested);

    private static IQueryable<OrganizationRow> ToRows(IQueryable<Organization> organizations, UzuDbContext db) =>
        organizations.Select(o => new OrganizationRow(
            o,
            o.CreatedBy,
            o.Memberships
                .Where(m => m.Role == MembershipRole.Owner && m.Status == MembershipStatus.Accepted)
                .OrderBy(m => m.CreatedAt).ThenBy(m => m.Id)
                .Select(m => m.User)
                .FirstOrDefault(),
            o.Memberships.Count(m => m.Status == MembershipStatus.Accepted),
            db.OrganizationChangeRequests.Where(r => r.OrganizationId == o.Id).Max(r => (DateTimeOffset?)r.CreatedAt),
            db.OrganizationChangeRequests.Any(r => r.OrganizationId == o.Id && r.Status == OrganizationChangeRequestStatus.Pending)));

    private static async Task<AdminOrganizationResponse> LoadResponseAsync(UzuDbContext db, Guid id, CancellationToken cancellationToken) =>
        ToResponse(await ToRows(db.Organizations.AsNoTracking().Where(o => o.Id == id), db).SingleAsync(cancellationToken));

    private static AdminOrganizationResponse ToResponse(OrganizationRow row)
    {
        var organization = row.Organization;
        return new(
            organization.Id,
            organization.Name,
            organization.Description,
            organization.City,
            organization.Status,
            row.CreatedBy is null ? null : UserSummaryResponse.From(row.CreatedBy),
            row.MemberCount,
            organization.CreatedAt,
            organization.Kind,
            row.Owner is null ? null : UserSummaryResponse.From(row.Owner),
            organization.Phone,
            organization.Website,
            organization.PublicEmail,
            organization.ApprovedAt,
            organization.ResubmittedAt,
            OrganizationEvents.LastOf(organization, row.LastChangeRequestedAt),
            row.ChangeRequested);
    }

    private static IQueryable<OrganizationChangeRequest> WithReferences(IQueryable<OrganizationChangeRequest> requests) =>
        requests.Include(r => r.Organization).Include(r => r.RequestedBy).Include(r => r.DecidedBy);

    /// <summary>The response after a decision, with the two people the request names.</summary>
    private static async Task<AdminOrganizationChangeRequestResponse> LoadResponseAsync(
        UzuDbContext db, OrganizationChangeRequest request, CancellationToken cancellationToken)
    {
        await db.Entry(request).Reference(r => r.RequestedBy).LoadAsync(cancellationToken);
        await db.Entry(request).Reference(r => r.DecidedBy).LoadAsync(cancellationToken);
        return ToResponse(request);
    }

    /// <summary>Requires the organisation, and who sent and decided it, to be loaded.</summary>
    private static AdminOrganizationChangeRequestResponse ToResponse(OrganizationChangeRequest request) => new(
        request.Id,
        new AdminChangeRequestOrganizationResponse(
            request.Organization.Id,
            request.Organization.Name,
            request.Organization.Kind,
            request.Organization.City,
            request.Organization.Status,
            request.Organization.ApprovedAt),
        request.PreviousName,
        request.PreviousKind,
        request.RequestedName,
        request.RequestedKind,
        request.Status,
        request.DecisionReason,
        request.RequestedBy is null ? null : UserSummaryResponse.From(request.RequestedBy),
        request.DecidedBy is null ? null : UserSummaryResponse.From(request.DecidedBy),
        request.CreatedAt,
        request.DecidedAt);
}
