using System.ComponentModel.DataAnnotations;
using System.Security.Claims;
using Uzu.Api.Common;
using Uzu.Api.Features.Notifications;
using Uzu.Api.Features.Organizations;
using Uzu.Api.Features.Reports;
using Uzu.Api.Features.Users;
using Uzu.Api.Infrastructure.Persistence;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.EntityFrameworkCore;

namespace Uzu.Api.Features.Admin;

/// <summary>
/// Administration (spec §4.7, ADR 0020): approving organisations, handling reports and removing reported content
/// (V2 spec §4.3, ADR 0049), suspending accounts. Every endpoint answers 403 <c>admin.forbidden</c> to
/// non-administrators.
/// </summary>
public static class AdminEndpoints
{
    public static IEndpointRouteBuilder MapAdminEndpoints(this IEndpointRouteBuilder routes)
    {
        var group = routes.MapGroup("/admin")
            .WithTags("Admin")
            .RequireAdmin()
            .ProducesProblem(StatusCodes.Status403Forbidden);

        group.MapGet("/organizations", ListOrganizations)
            .WithName("adminListOrganizations")
            .WithSummary("List organisations in one status (Pending by default), oldest first.")
            .ProducesValidationProblem();

        group.MapPost("/organizations/{id:guid}/approve", ApproveOrganization)
            .WithName("adminApproveOrganization")
            .WithSummary("Approve an organisation under the name and kind that were read, refused if they changed since; its owner is notified. Idempotent.")
            .ProducesValidationProblem()
            .ProducesProblem(StatusCodes.Status404NotFound)
            .ProducesProblem(StatusCodes.Status409Conflict);

        group.MapPost("/organizations/{id:guid}/reject", RejectOrganization)
            .WithName("adminRejectOrganization")
            .WithSummary("Reject an organisation (pending, or approved to withdraw it). Idempotent.")
            .ProducesProblem(StatusCodes.Status404NotFound)
            .ProducesProblem(StatusCodes.Status409Conflict);

        group.MapGet("/reports", ListReports)
            .WithName("adminListReports")
            .WithSummary("List reports in one status (Open by default), oldest first, with the reporter, what they are about, and for content its copy and current state.")
            .ProducesValidationProblem();

        group.MapGet("/reports/{id:guid}", GetReport)
            .WithName("adminGetReport")
            .WithSummary("Read a report, with the copy of its content and the content's current state.")
            .ProducesProblem(StatusCodes.Status404NotFound);

        group.MapPost("/reports/{id:guid}/remove-content", RemoveContent)
            .WithName("adminRemoveReportContent")
            .WithSummary("Remove the reported content: hidden from everyone at once; its author is told the reason, never who reported it. Idempotent: a second removal changes nothing and notifies no one.")
            .ProducesValidationProblem()
            .ProducesProblem(StatusCodes.Status404NotFound)
            .ProducesProblem(StatusCodes.Status409Conflict);

        group.MapPost("/reports/{id:guid}/restore-content", RestoreContent)
            .WithName("adminRestoreReportContent")
            .WithSummary("Restore removed content, while its files still exist. Idempotent.")
            .ProducesProblem(StatusCodes.Status404NotFound)
            .ProducesProblem(StatusCodes.Status409Conflict);

        group.MapPatch("/reports/{id:guid}", UpdateReport)
            .WithName("adminUpdateReport")
            .WithSummary("Classify a report and write an administration note.")
            .ProducesValidationProblem()
            .ProducesProblem(StatusCodes.Status404NotFound);

        group.MapPost("/users/{id:guid}/suspend", SuspendUser)
            .WithName("adminSuspendUser")
            .WithSummary("Suspend an account: writes refused (except deleting the account), sessions revoked, weekly series stopped, upcoming walks cancelled with their registrants notified, push devices removed, upcoming registrations to other walks cancelled. Idempotent.")
            .ProducesProblem(StatusCodes.Status404NotFound)
            .ProducesProblem(StatusCodes.Status409Conflict);

        group.MapPost("/users/{id:guid}/unsuspend", UnsuspendUser)
            .WithName("adminUnsuspendUser")
            .WithSummary("Lift an account's suspension. Restores nothing: series stay stopped, walks and registrations cancelled, devices and sessions gone. Idempotent.")
            .ProducesProblem(StatusCodes.Status404NotFound);

        return routes;
    }

    private static async Task<Ok<List<AdminOrganizationResponse>>> ListOrganizations(
        UzuDbContext db,
        CancellationToken cancellationToken,
        OrganizationStatus status = OrganizationStatus.Pending,
        [Range(1, Paging.MaxLimit)] int limit = Paging.DefaultLimit)
    {
        var organizations = await db.Organizations.AsNoTracking()
            .Where(o => o.Status == status)
            .OrderBy(o => o.CreatedAt).ThenBy(o => o.Id)
            .Take(limit)
            .Select(o => new { Organization = o, o.CreatedBy, MemberCount = o.Memberships.Count(m => m.Status == MembershipStatus.Accepted) })
            .ToListAsync(cancellationToken);
        return TypedResults.Ok(organizations.Select(o => ToResponse(o.Organization, o.CreatedBy, o.MemberCount)).ToList());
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
        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
        var (organization, problem) = await LockOpenOrganizationAsync(db, id, cancellationToken);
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
        organization.DateUndatedApproval();
        organization.Status = OrganizationStatus.Approved;
        organization.ApprovedAt ??= timeProvider.GetUtcNowMicroseconds();
        await db.SaveChangesAsync(cancellationToken);
        await transaction.CommitAsync(cancellationToken);

        if (!alreadyApproved)
        {
            // Spec §4.4: the owner is told, once the approval is committed.
            notifications.Enqueue(new NotificationRequest(
                NotificationType.OrganizationApproved,
                NotificationSubject.ForOrganization(organization),
                principal.GetUserId(),
                await db.OwnerIdsAsync(organization.Id, cancellationToken)));
        }

        return TypedResults.Ok(await LoadResponseAsync(db, organization, cancellationToken));
    }

    private static async Task<Results<Ok<AdminOrganizationResponse>, ProblemHttpResult>> RejectOrganization(
        Guid id, UzuDbContext db, CancellationToken cancellationToken)
    {
        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
        var (organization, problem) = await LockOpenOrganizationAsync(db, id, cancellationToken);
        if (organization is null)
        {
            return problem!;
        }

        // The organisation disappears from other users' view; its walks and members are kept, and so is the date of its
        // first approval, which keeps its name and kind locked. No walk is locked here: walks come before organisations in
        // the lock order (ADR 0078).
        organization.DateUndatedApproval();
        organization.Status = OrganizationStatus.Rejected;
        await db.SaveChangesAsync(cancellationToken);
        await transaction.CommitAsync(cancellationToken);
        return TypedResults.Ok(await LoadResponseAsync(db, organization, cancellationToken));
    }

    private static async Task<Ok<List<AdminReportResponse>>> ListReports(
        UzuDbContext db,
        ReportableContentRegistry registry,
        CancellationToken cancellationToken,
        ReportStatus status = ReportStatus.Open,
        [Range(1, Paging.MaxLimit)] int limit = Paging.DefaultLimit)
    {
        var reports = await WithReferences(db.Reports.AsNoTracking())
            .Where(r => r.Status == status)
            .OrderBy(r => r.CreatedAt).ThenBy(r => r.Id)
            .Take(limit)
            .ToListAsync(cancellationToken);
        var contents = await registry.FindItemsAsync(db, reports, cancellationToken);
        return TypedResults.Ok(reports.Select(r => AdminReportResponse.From(r, ContentOf(r, contents))).ToList());
    }

    private static async Task<Results<Ok<AdminReportResponse>, ProblemHttpResult>> GetReport(
        Guid id, UzuDbContext db, ReportableContentRegistry registry, CancellationToken cancellationToken)
    {
        var report = await WithReferences(db.Reports.AsNoTracking()).SingleOrDefaultAsync(r => r.Id == id, cancellationToken);
        return report is null ? ReportNotFound() : TypedResults.Ok(await ToResponseAsync(db, registry, report, cancellationToken));
    }

    /// <summary>
    /// Spec §4.3: sets the removal date of the reported content and tells its author, with the reason, only when
    /// this call removed it. 409 <c>report.no_content</c> for a V1 report or content that no longer exists.
    /// </summary>
    private static async Task<Results<Ok<AdminReportResponse>, ProblemHttpResult>> RemoveContent(
        Guid id,
        RemoveContentRequest request,
        ClaimsPrincipal principal,
        UzuDbContext db,
        ReportableContentRegistry registry,
        NotificationQueue notifications,
        TimeProvider clock,
        CancellationToken cancellationToken)
    {
        var report = await WithReferences(db.Reports.AsNoTracking()).SingleOrDefaultAsync(r => r.Id == id, cancellationToken);
        if (report is null)
        {
            return ReportNotFound();
        }

        var (content, item) = await FindContentAsync(db, registry, report, cancellationToken);
        if (content is null || item is null)
        {
            return NoReportContent();
        }

        var contentId = report.ContentId!.Value;
        if (await content.RemoveAsync(db, contentId, clock.GetUtcNow(), cancellationToken) && item.AuthorId is { } authorId)
        {
            // The reporter is never named; the reason is the administrator's, sent as is.
            notifications.Enqueue(new NotificationRequest(
                NotificationType.ContentRemoved,
                NotificationSubject.ForRemovedContent(content.Kind, contentId),
                principal.GetUserId(),
                [authorId],
                request.Reason.Trim()));
        }

        return TypedResults.Ok(await ToResponseAsync(db, registry, report, cancellationToken));
    }

    /// <summary>
    /// Spec §4.3: clears the removal date. 409 <c>report.no_content</c> as for removal, 409
    /// <c>report.content_purged</c> once the files of the removed content are erased.
    /// </summary>
    private static async Task<Results<Ok<AdminReportResponse>, ProblemHttpResult>> RestoreContent(
        Guid id, UzuDbContext db, ReportableContentRegistry registry, CancellationToken cancellationToken)
    {
        var report = await WithReferences(db.Reports.AsNoTracking()).SingleOrDefaultAsync(r => r.Id == id, cancellationToken);
        if (report is null)
        {
            return ReportNotFound();
        }

        var (content, item) = await FindContentAsync(db, registry, report, cancellationToken);
        if (content is null || item is null)
        {
            return NoReportContent();
        }

        if (!await content.RestoreAsync(db, report.ContentId!.Value, cancellationToken))
        {
            // Not restored: already visible (idempotent), or deleted or purged since it was read.
            var current = await registry.FindItemAsync(db, content.Kind, report.ContentId.Value, cancellationToken);
            if (current is null)
            {
                return NoReportContent();
            }

            if (current.PurgedAt is not null)
            {
                return Problems.Conflict(ErrorCodes.ReportContentPurged, "The files of this content were erased: it can no longer be restored.");
            }
        }

        return TypedResults.Ok(await ToResponseAsync(db, registry, report, cancellationToken));
    }

    private static async Task<Results<Ok<AdminReportResponse>, ProblemHttpResult>> UpdateReport(
        Guid id, UpdateReportRequest request, UzuDbContext db, ReportableContentRegistry registry, CancellationToken cancellationToken)
    {
        var report = await WithReferences(db.Reports).SingleOrDefaultAsync(r => r.Id == id, cancellationToken);
        if (report is null)
        {
            return ReportNotFound();
        }

        if (request.Status is { } status)
        {
            report.Status = status;
        }

        if (request.AdminNote is not null)
        {
            report.AdminNote = request.AdminNote.NullIfBlank();
        }

        await db.SaveChangesAsync(cancellationToken);
        return TypedResults.Ok(await ToResponseAsync(db, registry, report, cancellationToken));
    }

    private static async Task<Results<Ok<AdminUserResponse>, ProblemHttpResult>> SuspendUser(
        Guid id, ClaimsPrincipal principal, AccountSuspension suspension, CancellationToken cancellationToken)
    {
        if (id == principal.GetUserId())
        {
            return Problems.Conflict(ErrorCodes.AdminSelfSuspension, "An administrator cannot suspend their own account.");
        }

        var user = await suspension.SuspendAsync(id, cancellationToken);
        return user is null ? Problems.UserNotFound() : TypedResults.Ok(new AdminUserResponse(user.Id, user.DisplayName, user.Status));
    }

    private static async Task<Results<Ok<AdminUserResponse>, ProblemHttpResult>> UnsuspendUser(
        Guid id, AccountSuspension suspension, CancellationToken cancellationToken)
    {
        var user = await suspension.UnsuspendAsync(id, cancellationToken);
        return user is null ? Problems.UserNotFound() : TypedResults.Ok(new AdminUserResponse(user.Id, user.DisplayName, user.Status));
    }

    /// <summary>
    /// Locks the organisation row (inside the caller's transaction), then loads an organisation an administrator can still
    /// decide on: 404, or 409 <c>organization.closed</c>.
    /// </summary>
    private static async Task<(Organization? Organization, ProblemHttpResult? Problem)> LockOpenOrganizationAsync(
        UzuDbContext db, Guid id, CancellationToken cancellationToken)
    {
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

    private static async Task<AdminOrganizationResponse> LoadResponseAsync(UzuDbContext db, Organization organization, CancellationToken cancellationToken)
    {
        var createdBy = organization.CreatedById is { } createdById
            ? await db.Users.AsNoTracking().SingleOrDefaultAsync(u => u.Id == createdById, cancellationToken)
            : null;
        var memberCount = await db.Memberships.CountAsync(
            m => m.OrganizationId == organization.Id && m.Status == MembershipStatus.Accepted, cancellationToken);
        return ToResponse(organization, createdBy, memberCount);
    }

    private static AdminOrganizationResponse ToResponse(Organization organization, User? createdBy, int memberCount) => new(
        organization.Id,
        organization.Name,
        organization.Description,
        organization.City,
        organization.Status,
        createdBy is null ? null : UserSummaryResponse.From(createdBy),
        memberCount,
        organization.CreatedAt);

    private static IQueryable<Report> WithReferences(IQueryable<Report> reports) =>
        reports.Include(r => r.Reporter).Include(r => r.TargetUser).Include(r => r.TargetDog).ThenInclude(d => d!.Members).ThenInclude(m => m.User).Include(r => r.Walk);

    /// <summary>
    /// The registered kind and the current state of a report's content; both null for a V1 report, an unregistered
    /// kind or deleted content.
    /// </summary>
    private static async Task<(IReportableContent? Content, ReportableItem? Item)> FindContentAsync(
        UzuDbContext db, ReportableContentRegistry registry, Report report, CancellationToken cancellationToken)
    {
        if (report.ContentKind is not { } kind || report.ContentId is not { } contentId || registry.Find(kind) is not { } content)
        {
            return (null, null);
        }

        var item = await registry.FindItemAsync(db, kind, contentId, cancellationToken);
        return item is null ? (null, null) : (content, item);
    }

    private static async Task<AdminReportResponse> ToResponseAsync(
        UzuDbContext db, ReportableContentRegistry registry, Report report, CancellationToken cancellationToken)
    {
        var content = report.ContentKind is { } kind && report.ContentId is { } contentId
            ? await registry.FindItemAsync(db, kind, contentId, cancellationToken)
            : null;
        return AdminReportResponse.From(report, content);
    }

    private static ReportableItem? ContentOf(Report report, Dictionary<(ReportContentKind Kind, Guid Id), ReportableItem> contents) =>
        report.ContentKind is { } kind && report.ContentId is { } contentId ? contents.GetValueOrDefault((kind, contentId)) : null;

    private static ProblemHttpResult ReportNotFound() => Problems.NotFound(ErrorCodes.ReportNotFound, "The report does not exist.");

    private static ProblemHttpResult NoReportContent() =>
        Problems.Conflict(ErrorCodes.ReportNoContent, "This report targets no content, or its content no longer exists.");
}
