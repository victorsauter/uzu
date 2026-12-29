namespace Uzu.Api.Common;

/// <summary>
/// Stable values of the <c>code</c> extension carried by every problem details response.
/// Clients branch on these codes, never on titles. Feature-specific codes are named
/// <c>{feature}.{reason}</c>.
/// </summary>
public static class ErrorCodes
{
    // Generic codes, also used as defaults by ProblemDetailsSetup.
    public const string ValidationFailed = "validation.failed";
    public const string InvalidRequest = "request.invalid";
    public const string RequestTooLarge = "request.too_large";
    public const string UnsupportedMediaType = "request.unsupported_media_type";
    public const string NotFound = "not_found";
    public const string MethodNotAllowed = "method_not_allowed";
    public const string RateLimitExceeded = "rate_limit.exceeded";
    public const string Unauthenticated = "auth.unauthenticated";
    public const string Forbidden = "auth.forbidden";
    public const string ServerError = "server.error";
    public const string Error = "error";

    // Authentication and accounts.
    public const string InvalidToken = "auth.invalid_token";
    public const string AccountSuspended = "account.suspended";

    // Health.
    public const string DatabaseUnavailable = "health.database_unavailable";

    // Demo data (development tools).
    public const string DemoPhotoPackUnavailable = "demo.photo_pack_unavailable";
    public const string DemoGenerationRunning = "demo.generation_running";

    // Users and dogs.
    public const string UserNotFound = "user.not_found";
    public const string DogNotFound = "dog.not_found";
    public const string DogForbidden = "dog.forbidden";
    public const string DogSizeInUse = "dog.size_in_use";
    public const string DogLimitReached = "dog.limit_reached";

    // Dogs shared by several humans and invitations (spec §4.1, ADR 0042); three levels of rights (V2 spec §4.9,
    // ADR 0050), which removed dog.has_other_owners and dog.already_owner.
    public const string DogLastOwner = "dog.last_owner";
    public const string DogNotPrimaryOwner = "dog.not_primary_owner";
    public const string DogTargetNotOwner = "dog.target_not_owner";
    public const string DogCannotRemovePrimary = "dog.cannot_remove_primary";
    public const string DogMemberNotFound = "dog.member_not_found";
    public const string DogAlreadyMember = "dog.already_member";
    public const string DogCarerLimitReached = "dog.carer_limit_reached";
    public const string InvitationLimitReached = "invitation.limit_reached";
    public const string InvitationNotFound = "invitation.not_found";
    public const string InvitationAlreadyUsed = "invitation.already_used";
    public const string InvitationExpired = "invitation.expired";

    // Walks (spec §4.2) and registrations (spec §4.3).
    public const string WalkNotFound = "walk.not_found";
    public const string WalkForbidden = "walk.forbidden";
    public const string WalkNotOpen = "walk.not_open";
    public const string WalkFull = "walk.full";
    public const string WalkSizeNotAllowed = "walk.size_not_allowed";
    public const string WalkCapacityBelowRegistered = "walk.capacity_below_registered";
    public const string WalkSizeInUse = "walk.size_in_use";
    public const string RegistrationNotFound = "registration.not_found";
    public const string RegistrationForbidden = "registration.forbidden";
    public const string RegistrationDuplicate = "registration.duplicate";
    public const string RegistrationNotActive = "registration.not_active";

    // Weekly series (spec §4.5) and walk threads (spec §4.4).
    public const string WalkNotInSeries = "walk.not_in_series";
    public const string MessageForbidden = "message.forbidden";

    // Members-only walks (spec §4.3) and professional walks (spec §4.6).
    public const string WalkMembersOnly = "walk.members_only";
    public const string WalkOrganizationForbidden = "walk.organization_forbidden";

    // Organisations and memberships (spec §4.6).
    public const string OrganizationNotFound = "organization.not_found";
    public const string OrganizationForbidden = "organization.forbidden";
    public const string OrganizationTooManyPending = "organization.too_many_pending";
    public const string OrganizationNotApproved = "organization.not_approved";
    public const string OrganizationClosed = "organization.closed";
    public const string OrganizationPhotoLimit = "organization.photo_limit";

    // Name and kind of an organisation approved once (V2 spec §4.14, ADR 0078).
    public const string OrganizationReviewRequired = "organization.review_required";
    public const string OrganizationChangedSinceReview = "organization.changed_since_review";
    public const string OrganizationDecidedMeanwhile = "organization.decided_meanwhile";
    public const string OrganizationNotRejected = "organization.not_rejected";

    // Requests to change that name or kind (V2 spec §4.14, ADR 0078).
    public const string OrganizationChangeNotFound = "organization_change.not_found";
    public const string OrganizationChangeAlreadyPending = "organization_change.already_pending";
    public const string OrganizationChangeNotPending = "organization_change.not_pending";
    public const string OrganizationChangeUnchanged = "organization_change.unchanged";

    public const string MembershipNotFound = "membership.not_found";
    public const string MembershipDuplicate = "membership.duplicate";
    public const string MembershipNotPending = "membership.not_pending";
    public const string MembershipNotAccepted = "membership.not_accepted";
    public const string MembershipOwnerRole = "membership.owner_role";
    public const string MembershipSoleOwner = "membership.sole_owner";

    // Blocks, reports and administration (spec §4.7).
    public const string BlockSelf = "block.self";
    public const string ReportSelf = "report.self";
    public const string ReportNotFound = "report.not_found";
    public const string AdminForbidden = "admin.forbidden";
    public const string AdminSelfSuspension = "admin.self_suspension";

    // Content reports and removal (V2 spec §4.3).
    public const string ReportDuplicate = "report.duplicate";
    public const string ReportNoContent = "report.no_content";
    public const string ReportContentPurged = "report.content_purged";

    // Unknown or unreadable content, one code per reportable kind (V2 spec §1.1, §4.3); the features that
    // publish this content answer the same codes. photo.not_found is listed with photos.
    public const string ConversationNotFound = "conversation.not_found";
    public const string SouvenirNotFound = "souvenir.not_found";
    public const string CommentNotFound = "comment.not_found";
    public const string CareNotFound = "care.not_found";
    public const string ReviewNotFound = "review.not_found";
    public const string FriendNotFound = "friend.not_found";

    // Conversations (V2 spec §1.1, §4.13): a direct conversation or a send refused by the contact rules.
    public const string ConversationNotAllowed = "conversation.not_allowed";

    // Souvenirs (V2 spec §1.1, §4.7).
    public const string SouvenirForbidden = "souvenir.forbidden";
    public const string SouvenirWalkNotAttended = "souvenir.walk_not_attended";
    public const string SouvenirLastPhoto = "souvenir.last_photo";

    // Comments (V2 spec §1.1, §4.7).
    public const string CommentForbidden = "comment.forbidden";

    // Photos.
    public const string PhotoTooLarge = "photo.too_large";
    public const string PhotoUnsupportedType = "photo.unsupported_type";
    public const string PhotoNotFound = "photo.not_found";
    public const string PhotoDraftLimit = "photo.draft_limit";

    // Carer profile (V2 spec §4.5).
    public const string CarerHomeAreaRequired = "carer.home_area_required";

    // Friends (V2 spec §4.6); friend.not_found is listed with the reportable kinds.
    public const string FriendSelf = "friend.self";
    public const string FriendAlreadyRequested = "friend.already_requested";
    public const string FriendAlreadyFriends = "friend.already_friends";
    public const string FriendPendingLimit = "friend.pending_limit";
    public const string FriendListPrivate = "friend.list_private";

    // Care requests and applications (V2 spec §1.1, §4.11); care.not_found is listed with the reportable kinds.
    public const string CareForbidden = "care.forbidden";
    public const string CareInvalidPeriod = "care.invalid_period";
    public const string CareHomeAreaRequired = "care.home_area_required";
    public const string CareAlreadyApplied = "care.already_applied";
    public const string CareNotOpen = "care.not_open";
    public const string CareApplicationNotPending = "care.application_not_pending";

    // Life of a care (V2 spec §1.1, §4.11).
    public const string CareNotCancellable = "care.not_cancellable";
    public const string CareNotInSeries = "care.not_in_series";

    // Calendar feed (V2 spec §4.18, ADR 0059).
    public const string CalendarFeedNotEnabled = "calendar_feed.not_enabled";

    // Reviews after a care (V2 spec §1.1, §4.12); review.not_found is listed with the reportable kinds.
    public const string ReviewForbidden = "review.forbidden";
    public const string ReviewNotOpen = "review.not_open";
    public const string ReviewDuplicate = "review.duplicate";
    public const string ReviewWindowClosed = "review.window_closed";
}
