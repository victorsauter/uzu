using System.ComponentModel.DataAnnotations;
using Uzu.Api.Common;
using Uzu.Api.Features.Organizations;
using Uzu.Api.Features.Photos;
using Uzu.Api.Features.Users;

namespace Uzu.Api.Features.Admin;

/// <summary>
/// Which organisations an administrator lists (V2 spec §2, §4.14): one status, or every organisation. Not a stored status.
/// </summary>
public enum AdminOrganizationFilter
{
    Pending,
    Approved,
    Rejected,
    Closed,
    All,
}

/// <summary>
/// What an administrator read before rejecting an organisation (V2 spec §4.14): <c>Pending</c>, they refuse it;
/// <c>Approved</c>, they withdraw its approval. Not a stored status.
/// </summary>
public enum RejectableOrganizationStatus
{
    Pending,
    Approved,
}

/// <summary>
/// An organisation as an administrator lists it (V2 spec §3.3, §4.14). <c>createdBy</c> is who sent it, null once that account
/// has been deleted; <c>owner</c> its present owner, null once it is closed. <c>approvedAt</c> is its first approval: a
/// <c>Rejected</c> organisation that has it had its approval withdrawn. <c>resubmittedAt</c>, on a <c>Pending</c> one: it was
/// sent again. <c>changeRequested</c>: a change request waits.
/// </summary>
public sealed record AdminOrganizationResponse(
    Guid Id,
    string Name,
    string Description,
    string? City,
    OrganizationStatus Status,
    UserSummaryResponse? CreatedBy,
    int MemberCount,
    DateTimeOffset CreatedAt,
    OrganizationKind Kind,
    UserSummaryResponse? Owner,
    string? Phone,
    string? Website,
    string? PublicEmail,
    DateTimeOffset? ApprovedAt,
    DateTimeOffset? ResubmittedAt,
    OrganizationEventResponse LastEvent,
    bool ChangeRequested);

/// <summary>
/// An organisation as an administrator reads it before deciding (V2 spec §3.3, §4.14): the fields of the list, then the
/// address, the exact point and the photos of its page, its latest refusal or withdrawal (<c>rejectedAt</c> and
/// <c>rejectionReason</c>, null when not known, cleared by an approval), its latest approval (<c>lastApprovedAt</c>, null when
/// not known) and its change requests, the waiting one included, latest first, 100 at most.
/// </summary>
public sealed record AdminOrganizationDetailResponse(
    Guid Id,
    string Name,
    string Description,
    string? City,
    OrganizationStatus Status,
    UserSummaryResponse? CreatedBy,
    int MemberCount,
    DateTimeOffset CreatedAt,
    OrganizationKind Kind,
    UserSummaryResponse? Owner,
    string? Phone,
    string? Website,
    string? PublicEmail,
    DateTimeOffset? ApprovedAt,
    DateTimeOffset? ResubmittedAt,
    OrganizationEventResponse LastEvent,
    bool ChangeRequested,
    string? AddressLabel,
    double? Latitude,
    double? Longitude,
    IReadOnlyList<PhotoResponse> Photos,
    DateTimeOffset? RejectedAt,
    string? RejectionReason,
    DateTimeOffset? LastApprovedAt,
    IReadOnlyList<OrganizationChangeRequestResponse> ChangeRequests);

/// <summary>
/// Approves an organisation under the name and kind the administrator read (V2 spec §4.14, ADR 0078). If they are no longer
/// the current ones: 409 <c>organization.changed_since_review</c>, and nothing is approved.
/// </summary>
public sealed record ApproveOrganizationRequest
{
    /// <summary>The name read, compared without the spaces around it.</summary>
    [Required]
    [TrimmedLength(Organization.NameMinLength, Organization.NameMaxLength)]
    public required string Name { get; init; }

    /// <summary>The kind read.</summary>
    public required OrganizationKind Kind { get; init; }
}

/// <summary>
/// Refuses an organisation, or withdraws its approval: the status the administrator read tells which (V2 spec §4.14). If it
/// is no longer the current one: 409 <c>organization.decided_meanwhile</c>, and nothing is rejected.
/// </summary>
public sealed record RejectOrganizationRequest
{
    /// <summary>Sent to the owner, who alone reads it: 3 to 500 characters once leading and trailing white space is removed.</summary>
    [Required]
    [TrimmedLength(Organization.RejectionReasonMinLength, Organization.RejectionReasonMaxLength)]
    public required string Reason { get; init; }

    /// <summary>The status read: <c>Pending</c> to refuse the organisation, <c>Approved</c> to withdraw its approval.</summary>
    public required RejectableOrganizationStatus ExpectedStatus { get; init; }
}

/// <summary>Declines a change request.</summary>
public sealed record DeclineOrganizationChangeRequestRequest
{
    /// <summary>Sent to the owner, who alone reads it: 3 to 500 characters once leading and trailing white space is removed.</summary>
    [Required]
    [TrimmedLength(OrganizationChangeRequest.DecisionReasonMinLength, OrganizationChangeRequest.DecisionReasonMaxLength)]
    public required string Reason { get; init; }
}

/// <summary>
/// The organisation of a change request, as it is now: while the request waits, a <c>name</c> or <c>kind</c> other than the
/// request's previous ones changed since it was sent.
/// </summary>
public sealed record AdminChangeRequestOrganizationResponse(
    Guid Id,
    string Name,
    OrganizationKind Kind,
    string? City,
    OrganizationStatus Status,
    DateTimeOffset? ApprovedAt);

/// <summary>
/// A change request as an administrator lists it (V2 spec §3.3, §4.14). <c>requestedBy</c> and <c>decidedBy</c> are null once
/// that account has been deleted; <c>decidedBy</c> and <c>decidedAt</c> also while nobody accepted or declined it.
/// </summary>
public sealed record AdminOrganizationChangeRequestResponse(
    Guid Id,
    AdminChangeRequestOrganizationResponse Organization,
    string PreviousName,
    OrganizationKind PreviousKind,
    string RequestedName,
    OrganizationKind RequestedKind,
    OrganizationChangeRequestStatus Status,
    string? DecisionReason,
    UserSummaryResponse? RequestedBy,
    UserSummaryResponse? DecidedBy,
    DateTimeOffset CreatedAt,
    DateTimeOffset? DecidedAt);

/// <summary>
/// A change request as an administrator reads it before deciding: the fields of the list, then the requests the same
/// organisation sent before it (<c>earlierRequests</c>), latest first, 100 at most.
/// </summary>
public sealed record AdminOrganizationChangeRequestDetailResponse(
    Guid Id,
    AdminChangeRequestOrganizationResponse Organization,
    string PreviousName,
    OrganizationKind PreviousKind,
    string RequestedName,
    OrganizationKind RequestedKind,
    OrganizationChangeRequestStatus Status,
    string? DecisionReason,
    UserSummaryResponse? RequestedBy,
    UserSummaryResponse? DecidedBy,
    DateTimeOffset CreatedAt,
    DateTimeOffset? DecidedAt,
    IReadOnlyList<OrganizationChangeRequestResponse> EarlierRequests);
