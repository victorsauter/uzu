using System.ComponentModel.DataAnnotations;
using Uzu.Api.Common;
using Uzu.Api.Features.Dogs;
using Uzu.Api.Features.Organizations;
using Uzu.Api.Features.Photos;
using Uzu.Api.Features.Reports;
using Uzu.Api.Features.Users;

namespace Uzu.Api.Features.Admin;

/// <summary>An organisation as reviewed by an administrator. <c>createdBy</c> is null once that account has been deleted.</summary>
public sealed record AdminOrganizationResponse(
    Guid Id,
    string Name,
    string Description,
    string? City,
    OrganizationStatus Status,
    UserSummaryResponse? CreatedBy,
    int MemberCount,
    DateTimeOffset CreatedAt);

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

/// <summary>The dog a report is about.</summary>
public sealed record ReportDogResponse(Guid Id, string Name, IReadOnlyList<DogMemberResponse> Members);

/// <summary>The walk a report is about.</summary>
public sealed record ReportWalkResponse(Guid Id, string Title, DateTimeOffset StartsAt);

/// <summary>
/// The reported content as it is now (V2 spec §4.3). <c>exists</c> is false once it was deleted (by its author, or
/// with their account), or when its kind cannot be read yet; the copy kept with the report remains. <c>purged</c>
/// is true once the files of removed content are erased: it can no longer be restored. <c>currentText</c> is null
/// for content without text; <c>photos</c> is empty for content without photos or once purged.
/// </summary>
public sealed record AdminReportContentResponse(
    bool Exists,
    DateTimeOffset? RemovedAt,
    bool Purged,
    string? CurrentText,
    IReadOnlyList<PhotoResponse> Photos)
{
    internal static AdminReportContentResponse From(ReportableItem? item) => item is null
        ? new(false, null, false, null, [])
        : new(true, item.RemovedAt, item.PurgedAt is not null, item.CurrentText, item.Photos);
}

/// <summary>
/// A report with who sent it and what it is about. A reference is null when it was not given or
/// no longer exists (deleted account, dog or walk). A report about content (V2) has <c>contentKind</c>,
/// <c>contentId</c>, the copy taken at report time (<c>contentSnapshot</c>) and the content's current state
/// (<c>content</c>); for a V1 report, these four are null. <c>targetUser</c> is then the content's author.
/// </summary>
public sealed record AdminReportResponse(
    Guid Id,
    ReportType Type,
    string Facts,
    ReportStatus Status,
    string? AdminNote,
    DateTimeOffset CreatedAt,
    UserSummaryResponse? Reporter,
    UserSummaryResponse? TargetUser,
    ReportDogResponse? TargetDog,
    ReportWalkResponse? Walk,
    ReportContentKind? ContentKind,
    Guid? ContentId,
    string? ContentSnapshot,
    AdminReportContentResponse? Content)
{
    /// <summary>
    /// Requires the reporter, target user, target dog and walk to be loaded; <paramref name="content"/> is the
    /// reported content found through <see cref="ReportableContentRegistry"/>, null if deleted or unreadable.
    /// </summary>
    internal static AdminReportResponse From(Report report, ReportableItem? content) => new(
        report.Id,
        report.Type,
        report.Facts,
        report.Status,
        report.AdminNote,
        report.CreatedAt,
        report.Reporter is null ? null : UserSummaryResponse.From(report.Reporter),
        report.TargetUser is null ? null : UserSummaryResponse.From(report.TargetUser),
        report.TargetDog is null ? null : new ReportDogResponse(report.TargetDog.Id, report.TargetDog.Name, DogResponse.AllMembersOf(report.TargetDog)),
        report.Walk is null ? null : new ReportWalkResponse(report.Walk.Id, report.Walk.Title, report.Walk.StartsAt),
        report.ContentKind,
        report.ContentId,
        report.ContentSnapshot,
        report.ContentKind is null ? null : AdminReportContentResponse.From(content));
}

/// <summary>Removes the content of a report.</summary>
public sealed record RemoveContentRequest
{
    public const int ReasonMinLength = 3;
    public const int ReasonMaxLength = 500;

    /// <summary>Sent to the author: 3 to 500 characters once leading and trailing white space is removed.</summary>
    [Required]
    [TrimmedLength(ReasonMinLength, ReasonMaxLength)]
    public required string Reason { get; init; }
}

/// <summary>Classifies a report: an omitted or null property is left unchanged; an empty <c>adminNote</c> clears it.</summary>
public sealed record UpdateReportRequest
{
    public ReportStatus? Status { get; init; }

    [StringLength(Report.AdminNoteMaxLength)]
    public string? AdminNote { get; init; }
}

/// <summary>A user's account status after a suspension or its lifting.</summary>
public sealed record AdminUserResponse(Guid Id, string DisplayName, UserStatus Status);
