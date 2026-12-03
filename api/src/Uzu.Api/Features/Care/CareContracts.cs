using System.ComponentModel.DataAnnotations;
using System.Text.Json.Serialization;
using Uzu.Api.Common;
using Uzu.Api.Features.Dogs;
using Uzu.Api.Features.Users;

namespace Uzu.Api.Features.Care;

/// <summary>Which of my requests <c>GET /me/care-requests</c> lists (V2 spec §2).</summary>
public enum MyCareRole
{
    /// <summary>« Mes demandes »: the requests I created and those of the dogs I own.</summary>
    Owner,

    /// <summary>« Mes gardes »: the requests I applied to or was invited to.</summary>
    Carer,
}

public sealed record CreateCareRequestRequest
{
    public required CareKind Kind { get; init; }

    /// <summary><c>OwnerHome</c> for a walk (400 <c>validation.failed</c> otherwise).</summary>
    public required CarePlace Place { get; init; }

    /// <summary>ISO 8601 with an explicit offset; in the future and within 6 months (400 <c>care.invalid_period</c>).</summary>
    [JsonConverter(typeof(ExplicitOffsetDateTimeOffsetConverter))]
    public required DateTimeOffset StartsAt { get; init; }

    /// <summary>ISO 8601 with an explicit offset; after the start, within the limits of the kind (spec §4.11).</summary>
    [JsonConverter(typeof(ExplicitOffsetDateTimeOffsetConverter))]
    public required DateTimeOffset EndsAt { get; init; }

    /// <summary>1 to 5 distinct dogs, each owned (primary or co-owner) by the creator.</summary>
    [Required]
    [MinLength(CareRequest.MinDogs)]
    [MaxLength(CareRequest.MaxDogs)]
    [DistinctItems]
    public required List<Guid> DogIds { get; init; }

    public bool RepeatWeekly { get; init; }

    /// <summary>Last date of a weekly series, after the start; only with <c>repeatWeekly</c>.</summary>
    [JsonConverter(typeof(ExplicitOffsetDateTimeOffsetConverter))]
    public DateTimeOffset? RepeatUntil { get; init; }

    [StringLength(CareRequest.NoteMaxLength)]
    public string? Note { get; init; }

    /// <summary>The person asked; neither oneself nor an owner of one of the dogs. Targeted and/or published: at least one.</summary>
    public Guid? TargetUserId { get; init; }

    /// <summary>Visible to the members around the creator's cell; requires an area (409 <c>care.home_area_required</c>).</summary>
    public bool IsPublished { get; init; }
}

/// <summary>
/// Partial update of an open request by its creator: an omitted or null property is left unchanged, except
/// <c>repeatUntil</c>, which null clears. Dogs, kind and target do not change.
/// </summary>
public sealed record UpdateCareRequestRequest
{
    private readonly DateTimeOffset? _repeatUntil;

    /// <summary>Send an empty string to clear the note.</summary>
    [StringLength(CareRequest.NoteMaxLength)]
    public string? Note { get; init; }

    [JsonConverter(typeof(ExplicitOffsetDateTimeOffsetConverter))]
    public DateTimeOffset? StartsAt { get; init; }

    [JsonConverter(typeof(ExplicitOffsetDateTimeOffsetConverter))]
    public DateTimeOffset? EndsAt { get; init; }

    public CarePlace? Place { get; init; }

    /// <summary>False also clears <c>repeatUntil</c>.</summary>
    public bool? RepeatWeekly { get; init; }

    /// <summary>Null clears the last date of the series.</summary>
    [JsonConverter(typeof(ExplicitOffsetDateTimeOffsetConverter))]
    public DateTimeOffset? RepeatUntil
    {
        get => _repeatUntil;
        init
        {
            _repeatUntil = value;
            RepeatUntilSpecified = true;
        }
    }

    /// <summary>Publishing copies the creator's current cell and commune (409 <c>care.home_area_required</c> without an area).</summary>
    public bool? IsPublished { get; init; }

    [JsonIgnore]
    public bool RepeatUntilSpecified { get; private init; }
}

public sealed record ApplyToCareRequestRequest
{
    [StringLength(CareApplication.MessageMaxLength)]
    public string? Message { get; init; }
}

/// <summary>A request as lists show it (V2 spec §3.3). <c>areaLabel</c> is the creator's commune, set while published.</summary>
public sealed record CareRequestSummaryResponse(
    Guid Id,
    UserSummaryResponse? CreatedBy,
    CareKind Kind,
    CarePlace Place,
    DateTimeOffset StartsAt,
    DateTimeOffset EndsAt,
    bool RepeatWeekly,
    IReadOnlyList<DogSummaryResponse> Dogs,
    string? AreaLabel,
    CareRequestStatus Status);

/// <summary>
/// A request with what the reader may know of it (V2 spec §3.3): the summary fields, then the details. <c>target</c> is
/// shown to the creator, the dogs' owners and the target only; <c>myApplication</c> is the reader's; <c>currentCareId</c>
/// (upcoming or ongoing care) is shown to the creator, the dogs' owners and its carer; <c>myReview</c> is the reader's own review of the request
/// (published or not) and <c>reviewDeadline</c> the end of the review window, shown to the creator and the carer once a care
/// of the request is completed (spec §4.12).
/// </summary>
public sealed record CareRequestResponse(
    Guid Id,
    UserSummaryResponse? CreatedBy,
    CareKind Kind,
    CarePlace Place,
    DateTimeOffset StartsAt,
    DateTimeOffset EndsAt,
    bool RepeatWeekly,
    IReadOnlyList<DogSummaryResponse> Dogs,
    string? AreaLabel,
    CareRequestStatus Status,
    string Note,
    DateTimeOffset? RepeatUntil,
    bool SeriesStopped,
    bool IsPublished,
    UserSummaryResponse? Target,
    CareApplicationResponse? MyApplication,
    Guid? CurrentCareId,
    CareReviewResponse? MyReview,
    DateTimeOffset? ReviewDeadline,
    DateTimeOffset CreatedAt);

/// <summary>
/// An application (V2 spec §3.3). <c>conversationId</c> is the care conversation opened with the application, between the
/// request's creator and the candidate; it is null for anyone else (the dogs' other owners have no access to it).
/// </summary>
public sealed record CareApplicationResponse(
    Guid Id,
    UserSummaryResponse Carer,
    CareApplicationOrigin Origin,
    string Message,
    CareApplicationStatus Status,
    DateTimeOffset CreatedAt,
    Guid? ConversationId)
{
    /// <summary>
    /// Requires <see cref="CareApplication.Carer"/> and <see cref="CareApplication.Conversation"/> loaded.
    /// <paramref name="showConversation"/> is false for a reader who is neither the creator nor the candidate.
    /// </summary>
    public static CareApplicationResponse From(CareApplication application, bool showConversation = true) => new(
        application.Id,
        UserSummaryResponse.From(application.Carer),
        application.Origin,
        application.Message,
        application.Status,
        application.CreatedAt,
        showConversation ? application.Conversation?.Id : null);
}

/// <summary>
/// A candidate as the request's managers see them, ranked (V2 spec §4.11): friendship with the creator, friends in common
/// with the creator, walks done with the creator. <c>suggestWalkFirst</c> is true for someone who is neither a friend of
/// the creator nor has done a walk with them. <c>reviews</c> (count and average of the published reviews the candidate received, as the reader may count them) is null without reviews.
/// </summary>
public sealed record CandidateResponse(
    CareApplicationResponse Application,
    UserSummaryResponse Carer,
    bool IsFriend,
    int MutualFriendCount,
    int WalksTogether,
    bool SuggestWalkFirst,
    ReviewSummaryResponse? Reviews);

/// <summary>Cancels a care (V2 spec §4.11): an optional reason of 500 characters at most, stored trimmed (empty: none).</summary>
public sealed record CancelCareRequest
{
    [StringLength(Care.CancelReasonMaxLength)]
    public string? Reason { get; init; }
}

/// <summary>
/// A confirmed care, one occurrence (V2 spec §3.3). <c>carer</c> is null once their account is deleted, <c>createdBy</c>
/// likewise; <c>cancelledBy</c> and <c>cancelReason</c> are set when it was cancelled (<c>cancelledBy</c> null if that
/// account is gone, or when an administrator's removal cancelled it). « En cours » is <c>Scheduled</c> and started.
/// </summary>
public sealed record CareResponse(
    Guid Id,
    Guid CareRequestId,
    CareKind Kind,
    CarePlace Place,
    UserSummaryResponse? Carer,
    UserSummaryResponse? CreatedBy,
    IReadOnlyList<DogSummaryResponse> Dogs,
    DateTimeOffset StartsAt,
    DateTimeOffset EndsAt,
    CareStatus Status,
    UserSummaryResponse? CancelledBy,
    string? CancelReason);
