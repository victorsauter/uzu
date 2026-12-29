using System.ComponentModel.DataAnnotations;
using Uzu.Api.Common;
using Uzu.Api.Features.Photos;
using Uzu.Api.Features.Users;
using Uzu.Api.Features.Walks;

namespace Uzu.Api.Features.Organizations;

public sealed record CreateOrganizationRequest
{
    /// <summary>3 to 80 characters once leading and trailing white space is removed.</summary>
    [Required]
    [TrimmedLength(Organization.NameMinLength, Organization.NameMaxLength)]
    public required string Name { get; init; }

    [StringLength(Organization.DescriptionMaxLength)]
    public string? Description { get; init; }

    [StringLength(Organization.CityMaxLength)]
    public string? City { get; init; }

    /// <summary>What it is; required (V2 spec §4.14).</summary>
    public required OrganizationKind Kind { get; init; }

    /// <summary>The exact point of the page, public once approved: both <c>latitude</c> and <c>longitude</c>, or neither.</summary>
    [Range(-90d, 90d)]
    public double? Latitude { get; init; }

    [Range(-180d, 180d)]
    public double? Longitude { get; init; }

    [TrimmedLength(0, Organization.AddressLabelMaxLength)]
    public string? AddressLabel { get; init; }

    [TrimmedLength(0, Organization.PhoneMaxLength)]
    [ContactPhone]
    public string? Phone { get; init; }

    /// <summary><c>https</c> only.</summary>
    [TrimmedLength(0, Organization.WebsiteMaxLength)]
    [HttpsWebsite]
    public string? Website { get; init; }

    [TrimmedLength(0, Organization.PublicEmailMaxLength)]
    [ContactEmail]
    public string? PublicEmail { get; init; }
}

/// <summary>
/// Partial update of an organisation (owner only): an omitted or null property is left unchanged.
/// Send an empty string to clear <c>description</c>, <c>city</c>, <c>addressLabel</c>, <c>phone</c>, <c>website</c> or
/// <c>publicEmail</c>. The point is replaced when both <c>latitude</c> and <c>longitude</c> are sent; one alone is refused.
/// Once the organisation has been approved, even if the approval was withdrawn since, a different <c>name</c> or
/// <c>kind</c> is refused (409 <c>organization.review_required</c>) and nothing is saved; the current values are accepted.
/// </summary>
public sealed record UpdateOrganizationRequest
{
    [TrimmedLength(Organization.NameMinLength, Organization.NameMaxLength)]
    public string? Name { get; init; }

    [StringLength(Organization.DescriptionMaxLength)]
    public string? Description { get; init; }

    [StringLength(Organization.CityMaxLength)]
    public string? City { get; init; }

    public OrganizationKind? Kind { get; init; }

    /// <summary>The exact point of the page, public once approved: both <c>latitude</c> and <c>longitude</c>, or neither; replaces the current point.</summary>
    [Range(-90d, 90d)]
    public double? Latitude { get; init; }

    [Range(-180d, 180d)]
    public double? Longitude { get; init; }

    [TrimmedLength(0, Organization.AddressLabelMaxLength)]
    public string? AddressLabel { get; init; }

    [TrimmedLength(0, Organization.PhoneMaxLength)]
    [ContactPhone]
    public string? Phone { get; init; }

    /// <summary><c>https</c> only.</summary>
    [TrimmedLength(0, Organization.WebsiteMaxLength)]
    [HttpsWebsite]
    public string? Website { get; init; }

    [TrimmedLength(0, Organization.PublicEmailMaxLength)]
    [ContactEmail]
    public string? PublicEmail { get; init; }
}

/// <summary>
/// Another name, another kind or both, for an organisation approved once (V2 spec §4.14): an omitted or null property means
/// the current one. The same name and kind as today: 409 <c>organization_change.unchanged</c>.
/// </summary>
public sealed record CreateOrganizationChangeRequestRequest
{
    /// <summary>3 to 80 characters once leading and trailing white space is removed.</summary>
    [TrimmedLength(Organization.NameMinLength, Organization.NameMaxLength)]
    public string? Name { get; init; }

    public OrganizationKind? Kind { get; init; }
}

/// <summary>Attaches a draft photo of the caller to the page (manager only, V2 spec §4.14).</summary>
public sealed record AddOrganizationPhotoRequest
{
    public required Guid PhotoId { get; init; }
}

/// <summary>New role of a member (owner only): <c>Member</c> or <c>Educator</c>.</summary>
public sealed record UpdateMembershipRequest
{
    public required MembershipRole Role { get; init; }
}

/// <summary>An organisation in a list. <c>memberCount</c> counts accepted members of every role.</summary>
public sealed record OrganizationSummaryResponse(
    Guid Id,
    string Name,
    string Description,
    string? City,
    OrganizationStatus Status,
    int MemberCount,
    DateTimeOffset CreatedAt);

/// <summary>The signed-in user's membership of an organisation.</summary>
public sealed record MyMembershipResponse(Guid Id, MembershipRole Role, MembershipStatus Status)
{
    internal static MyMembershipResponse From(Membership membership) => new(membership.Id, membership.Role, membership.Status);
}

/// <summary>The owner or an educator of an organisation, shown on its page.</summary>
public sealed record OrganizationEducatorResponse(UserSummaryResponse User, MembershipRole Role);

/// <summary>
/// A request to change the name or kind of an organisation (V2 spec §3.3, §4.14): the values in force when it was sent and
/// the values asked for, both complete. <c>decisionReason</c> is set when it was declined, <c>decidedAt</c> when it was
/// accepted or declined.
/// </summary>
public sealed record OrganizationChangeRequestResponse(
    Guid Id,
    string PreviousName,
    OrganizationKind PreviousKind,
    string RequestedName,
    OrganizationKind RequestedKind,
    OrganizationChangeRequestStatus Status,
    string? DecisionReason,
    DateTimeOffset CreatedAt,
    DateTimeOffset? DecidedAt)
{
    internal static OrganizationChangeRequestResponse From(OrganizationChangeRequest request) => new(
        request.Id,
        request.PreviousName,
        request.PreviousKind,
        request.RequestedName,
        request.RequestedKind,
        request.Status,
        request.DecisionReason,
        request.CreatedAt,
        request.DecidedAt);
}

/// <summary>
/// An organisation's page (<c>GET /organizations/{id}</c>), as seen by the signed-in user.
/// <c>myMembership</c> is the user's pending or accepted membership, else their latest declined
/// request, else null. <c>upcomingWalks</c>: its next 20 scheduled walks, soonest first. The showcase (V2 spec §3.3,
/// §4.14): <c>kind</c>; the exact point (<c>latitude</c> and <c>longitude</c>, both null without one) and the contacts,
/// null when not given; <c>photos</c> in order, 10 at most, those removed by an administrator left out.
/// <c>changeRequest</c> is the waiting request to change its name or kind, for its owner and educators; for its owner alone,
/// also their latest request once declined, with its reason, for 30 days; null without one and for anyone else,
/// administrators included. <c>approvedAt</c> is the first approval, kept after a withdrawal: a <c>Rejected</c> organisation
/// that has it had its approval withdrawn. <c>resubmittedAt</c>: when a new validation was last asked for, until an
/// approval. <c>rejectionReason</c>: why it was refused or its approval withdrawn, until an approval, for its owner only;
/// null when none was recorded.
/// </summary>
public sealed record OrganizationDetailResponse(
    Guid Id,
    string Name,
    string Description,
    string? City,
    OrganizationStatus Status,
    DateTimeOffset CreatedAt,
    int MemberCount,
    IReadOnlyList<OrganizationEducatorResponse> Educators,
    MyMembershipResponse? MyMembership,
    IReadOnlyList<WalkListItemResponse> UpcomingWalks,
    OrganizationKind Kind,
    double? Latitude,
    double? Longitude,
    string? AddressLabel,
    string? Phone,
    string? Website,
    string? PublicEmail,
    IReadOnlyList<PhotoResponse> Photos,
    OrganizationChangeRequestResponse? ChangeRequest,
    DateTimeOffset? ApprovedAt,
    DateTimeOffset? ResubmittedAt,
    string? RejectionReason);

/// <summary>
/// One of the signed-in user's memberships (any status) with its organisation (any status). <c>approvedAt</c> is the first
/// approval of the organisation, as on its page: a <c>Rejected</c> one that has it had its approval withdrawn. Null too when
/// the organisation is not <c>Approved</c> and the user is not an accepted member of it: its page is closed to them.
/// </summary>
public sealed record MyOrganizationResponse(OrganizationSummaryResponse Organization, MyMembershipResponse Membership, DateTimeOffset? ApprovedAt);

/// <summary>A member or a join request, as seen by the owner and educators.</summary>
public sealed record MembershipResponse(
    Guid Id,
    Guid OrganizationId,
    UserSummaryResponse User,
    MembershipRole Role,
    MembershipStatus Status,
    DateTimeOffset CreatedAt)
{
    /// <summary>Requires <see cref="Membership.User"/> to be loaded.</summary>
    internal static MembershipResponse From(Membership membership) => new(
        membership.Id,
        membership.OrganizationId,
        UserSummaryResponse.From(membership.User),
        membership.Role,
        membership.Status,
        membership.CreatedAt);
}

/// <summary>
/// Accepted members (owner first, then educators, then members, each by name) and pending
/// requests (oldest first). Visible to the owner and educators only (spec §4.6).
/// </summary>
public sealed record OrganizationMembersResponse(IReadOnlyList<MembershipResponse> Members, IReadOnlyList<MembershipResponse> Requests);
