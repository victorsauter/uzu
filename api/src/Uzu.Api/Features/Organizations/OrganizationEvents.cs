using Uzu.Api.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;

namespace Uzu.Api.Features.Organizations;

/// <summary>What can last have happened to an organisation, for the administrator's lists (V2 spec §2, §4.14).</summary>
public enum OrganizationEventKind
{
    /// <summary>Sent for the first time.</summary>
    Submitted,

    /// <summary>Sent again, after a refusal as after a withdrawal of the approval.</summary>
    Resubmitted,

    /// <summary>A change of name or kind was asked for, whatever became of the request.</summary>
    ChangeRequested,

    /// <summary>Refused, without ever having been approved.</summary>
    Rejected,

    /// <summary>Its approval was withdrawn.</summary>
    ApprovalWithdrawn,

    /// <summary>Approved, for the first time or again.</summary>
    Approved,

    Closed,
}

/// <summary>
/// The last event of an organisation (V2 spec §4.14). <c>at</c> is null when the date is not known: the organisation was
/// approved, rejected or closed before these dates were recorded.
/// </summary>
public sealed record OrganizationEventResponse(OrganizationEventKind Kind, DateTimeOffset? At);

/// <summary>
/// The last event of an organisation (V2 spec §4.14, "The last event"), and the orders of the administrator's lists. Only
/// two events can be the last one: the one that gave it its status, and the filing of a change request since. The answer to
/// a request and its withdrawal are not events, nor is an edit of the page.
/// </summary>
internal static class OrganizationEvents
{
    /// <param name="lastChangeRequestedAt">When its latest change request was filed, whatever its status; null without one.</param>
    public static OrganizationEventResponse LastOf(Organization organization, DateTimeOffset? lastChangeRequestedAt)
    {
        var (kind, at) = organization.Status switch
        {
            OrganizationStatus.Approved => (OrganizationEventKind.Approved, organization.LastApprovedAt),
            OrganizationStatus.Rejected when organization.ApprovedAt is null => (OrganizationEventKind.Rejected, organization.RejectedAt),
            OrganizationStatus.Rejected => (OrganizationEventKind.ApprovalWithdrawn, organization.RejectedAt),
            OrganizationStatus.Closed => (OrganizationEventKind.Closed, organization.ClosedAt),
            _ when organization.ResubmittedAt is { } resubmittedAt => (OrganizationEventKind.Resubmitted, resubmittedAt),
            _ => (OrganizationEventKind.Submitted, organization.CreatedAt),
        };

        // Nothing can be filed once closed. A date that is not known is older than the feature, so than the request.
        return organization.Status != OrganizationStatus.Closed && lastChangeRequestedAt is { } askedAt && (at is null || askedAt > at)
            ? new(OrganizationEventKind.ChangeRequested, askedAt)
            : new(kind, at);
    }

    /// <summary>The oldest sending first: the last time it was sent, or its creation.</summary>
    public static IQueryable<Organization> OldestSendingFirst(this IQueryable<Organization> organizations) =>
        organizations.OrderBy(o => o.ResubmittedAt ?? o.CreatedAt).ThenBy(o => o.Id);

    /// <summary>
    /// The last event first: the date of <see cref="LastOf"/>, or the creation date, which gives its place and is never
    /// returned, when that date is not known. <c>GREATEST</c> ignores nulls.
    /// </summary>
    public static IQueryable<Organization> LastEventFirst(this IQueryable<Organization> organizations, UzuDbContext db) =>
        organizations
            .OrderByDescending(o => (o.Status == OrganizationStatus.Closed
                ? o.ClosedAt
                : EF.Functions.Greatest(
                    o.Status == OrganizationStatus.Approved ? o.LastApprovedAt
                        : o.Status == OrganizationStatus.Rejected ? o.RejectedAt
                        : o.ResubmittedAt ?? o.CreatedAt,
                    db.OrganizationChangeRequests.Where(r => r.OrganizationId == o.Id).Max(r => (DateTimeOffset?)r.CreatedAt))) ?? o.CreatedAt)
            .ThenByDescending(o => o.Id);
}
