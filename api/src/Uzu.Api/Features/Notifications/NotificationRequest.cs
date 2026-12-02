using System.Text.Json;
using Uzu.Api.Features.Organizations;
using Uzu.Api.Features.Reports;
using Uzu.Api.Features.Users;
using Uzu.Api.Features.Walks;

namespace Uzu.Api.Features.Notifications;

/// <summary>
/// Events that notify someone (spec §4.4). Sent to the app as <c>data.type</c>, in snake_case
/// (<see cref="NotificationTypes.WireName"/>). Each value has its preference and French texts
/// in <see cref="NotificationTexts"/>.
/// </summary>
public enum NotificationType
{
    /// <summary>To the organizer: a dog was registered to an <c>Open</c> walk.</summary>
    RegistrationCreated,

    /// <summary>To the organizer: a registration request on an <c>Approval</c> walk.</summary>
    RegistrationRequested,

    /// <summary>To the author of the registration.</summary>
    RegistrationAccepted,

    /// <summary>To the author of the registration (request declined or participant removed).</summary>
    RegistrationDeclined,

    /// <summary>
    /// To the author of the registration: another owner of the dog cancelled it (ADR 0042). The
    /// detail is the dog's name.
    /// </summary>
    RegistrationCancelledByOwner,

    /// <summary>To accepted and pending registrants.</summary>
    WalkUpdated,

    /// <summary>To accepted and pending registrants.</summary>
    WalkCancelled,

    /// <summary>
    /// A new message in a conversation (V2 spec §4.13, §4.15): to its members except the author and the people hidden for
    /// the author (a walk: the organizer and accepted owners). Opens <c>uzu://conversations/{id}</c>, the single link of
    /// every conversation; the title is the conversation's as its recipient sees it.
    /// </summary>
    MessagePosted,

    /// <summary>To the organizer and accepted registrants, 2 hours before the start.</summary>
    WalkReminder,

    /// <summary>To the accepted registrants of the previous walk of the series.</summary>
    SeriesWalkCreated,

    /// <summary>To the owner and educators of an organisation: someone asks to join.</summary>
    MembershipRequested,

    /// <summary>To the user whose join request was accepted.</summary>
    MembershipAccepted,

    /// <summary>To the owner of an organisation an administrator approved.</summary>
    OrganizationApproved,

    /// <summary>
    /// To the administrators (except the reporter): a report was created (ADR 0036). Not a walk
    /// notification: sent whatever the preferences, with a link to the moderation screen (ADR 0049).
    /// </summary>
    ReportCreated,

    /// <summary>
    /// To the author of content an administrator removed (V2 spec §4.3, §4.15): the detail is the reason. Sent
    /// whatever the preferences, without link (removed content no longer opens); never names the reporter.
    /// </summary>
    ContentRemoved,

    /// <summary>
    /// To the addressee of a friend request (V2 spec §4.6, §4.15); never for a request created already ignored (block).
    /// Opens « Mes amis ».
    /// </summary>
    FriendRequest,

    /// <summary>To the sender of a friend request that was accepted, or that a crossing request turned into a friendship.</summary>
    FriendAccepted,

    /// <summary>
    /// To the author of a souvenir: someone put a paw on it (V2 spec §4.15). At most one per souvenir per hour
    /// (<c>PawNotifiedAt</c>); the detail is how many other people put one since the previous notification. Opens the souvenir.
    /// </summary>
    SouvenirPawed,

    /// <summary>To the author of a souvenir: a new comment. The detail is the comment. Opens the souvenir.</summary>
    SouvenirCommented,

    /// <summary>
    /// To the humans (all roles) of a dog tagged in a souvenir, except its author; once per person, whatever the number
    /// of their dogs tagged. The detail is the names of their tagged dogs. Opens the souvenir.
    /// </summary>
    DogTagged,

    /// <summary>
    /// To the owners (primary and co-owners) of a dog a carer registered to a walk (V2 spec §4.10, §4.15). The detail is
    /// the dog's name. Opens the walk.
    /// </summary>
    DogRegisteredByCarer,

    /// <summary>
    /// To the new primary owner of a dog, whether the role was handed over explicitly or passed on automatically (the
    /// primary owner left or deleted their account; V2 spec §4.9). Always sent. Opens the dog.
    /// </summary>
    DogPrimaryChanged,

    /// <summary>
    /// To all the other humans of a deleted dog, carers included (V2 spec §4.9, §4.15). Always sent, without link (the
    /// dog no longer opens).
    /// </summary>
    DogDeleted,

    /// <summary>To the target of a targeted care request (V2 spec §4.11, §4.15). Opens the request.</summary>
    CareInvited,

    /// <summary>To the creator of a care request: someone applied. Opens the request.</summary>
    CareApplication,

    /// <summary>
    /// To the other party of an accepted application: the creator when the target accepts an invitation, the candidate
    /// when the creator accepts. Opens the care.
    /// </summary>
    CareAccepted,

    /// <summary>
    /// To a candidate whose application was declined, or set aside because another one was accepted; or to the creator
    /// when the target declines an invitation (the detail is then <see cref="NotificationTexts.CareDeclinedToCreator"/>,
    /// which picks the creator's text). Opens the request.
    /// </summary>
    CareDeclined,

    /// <summary>
    /// To the pending candidates and the carer of a request that was cancelled (by its creator, an owner of its dogs, a
    /// removal, a suspension or an account deletion). Opens the request.
    /// </summary>
    CareRequestCancelled,

    /// <summary>
    /// To the other party of a cancelled care (V2 spec §4.15): the carer when the creator or an owner of the dogs cancels
    /// it, the creator and the owners of the dogs when the carer cancels it or their account is suspended or deleted.
    /// Opens the care.
    /// </summary>
    CareCancelled,

    /// <summary>To the carer and the creator, 2 hours before a care starts, once (V2 spec §4.11, §4.15). Opens the care.</summary>
    CareStarting,

    /// <summary>To the carer and the creator when a care ends (scheduled job, V2 spec §4.11, §4.15). Opens the care.</summary>
    CareCompleted,

    /// <summary>
    /// To the reviewed person when a review about them is published, because both parties wrote or the window closed
    /// (V2 spec §4.12, §4.15). Opens their reviews (<c>uzu://reviews/{userId}</c>); never names the author.
    /// </summary>
    ReviewPublished,
}

/// <summary>What a notification is about; becomes <c>data</c> and the deep link opened by the app.</summary>
/// <param name="IdKey">Name of the id in <c>data</c>, e.g. <c>walkId</c>.</param>
/// <param name="Path">Deep link path after <c>uzu://</c>, e.g. <c>walks/{id}</c>; null for no link (no <c>url</c> in <c>data</c>).</param>
/// <param name="Name">Shown in the texts, e.g. the walk title.</param>
/// <param name="StartsAt">Start of the walk, for texts that show it.</param>
public sealed record NotificationSubject(string IdKey, Guid Id, string? Path, string Name, DateTimeOffset? StartsAt = null)
{
    public static NotificationSubject ForWalk(Walk walk) => new("walkId", walk.Id, $"walks/{walk.Id}", walk.Title, walk.StartsAt);

    public static NotificationSubject ForOrganization(Organization organization) =>
        new("organizationId", organization.Id, $"organizations/{organization.Id}", organization.Name);

    /// <summary>A report: a link to its moderation screen, and only its category in the texts (shown on the lock screen).</summary>
    public static NotificationSubject ForReport(Report report) =>
        new("reportId", report.Id, $"admin/reports/{report.Id}", NotificationTexts.ReportTypeLabel(report.Type));

    /// <summary>A friend request from <paramref name="requesterId"/>: opens « Mes amis » (<c>uzu://friends</c>).</summary>
    public static NotificationSubject ForFriendRequests(Guid requesterId) => new("userId", requesterId, "friends", "");

    /// <summary>A person: opens their profile (<c>uzu://users/{id}</c>).</summary>
    public static NotificationSubject ForUser(Guid userId) => new("userId", userId, $"users/{userId}", "");

    /// <summary>A dog: opens its page (<c>uzu://dogs/{id}</c>); the texts show its name.</summary>
    public static NotificationSubject ForDog(Guid dogId, string dogName) => new("dogId", dogId, $"dogs/{dogId}", dogName);

    /// <summary>A deleted dog: no link, only its name in the texts.</summary>
    public static NotificationSubject ForDeletedDog(Guid dogId, string dogName) => new("dogId", dogId, null, dogName);

    /// <summary>A souvenir: opens it (<c>uzu://souvenirs/{id}</c>).</summary>
    public static NotificationSubject ForSouvenir(Guid souvenirId) => new("souvenirId", souvenirId, $"souvenirs/{souvenirId}", "");

    /// <summary>A care request: opens it (<c>uzu://care-requests/{id}</c>); the texts show its kind (« promenade »…) and its start.</summary>
    public static NotificationSubject ForCareRequest(Guid careRequestId, CareKind kind, DateTimeOffset startsAt) =>
        new("careRequestId", careRequestId, $"care-requests/{careRequestId}", NotificationTexts.CareKindLabel(kind), startsAt);

    /// <summary>A confirmed care: opens it (<c>uzu://cares/{id}</c>, task 51's screen); the texts show its kind and its start.</summary>
    public static NotificationSubject ForCare(Guid careId, CareKind kind, DateTimeOffset startsAt) =>
        new("careId", careId, $"cares/{careId}", NotificationTexts.CareKindLabel(kind), startsAt);

    /// <summary>
    /// A conversation: opens it (<c>uzu://conversations/{id}</c>; a walk conversation has its walk's id and the app shows
    /// it on the walk's discussion screen); <paramref name="title"/> is the conversation title seen by the recipient.
    /// </summary>
    public static NotificationSubject ForConversation(Guid conversationId, string title) =>
        new("conversationId", conversationId, $"conversations/{conversationId}", title);

    /// <summary>The reviews received by a person: opens them (<c>uzu://reviews/{userId}</c>).</summary>
    public static NotificationSubject ForReviews(Guid userId) => new("userId", userId, $"reviews/{userId}", "");

    /// <summary>Removed content: no link, and nothing about the report or the reporter.</summary>
    public static NotificationSubject ForRemovedContent(ReportContentKind kind, Guid contentId) =>
        new("contentId", contentId, null, kind.ToString());
}

/// <summary>
/// An event to notify: <see cref="NotificationService"/> drops the actor, duplicates and users
/// whose preferences refuse this type, then sends to every device of the others.
/// </summary>
/// <param name="ActorId">Who performed the action (never notified); null for scheduled events.</param>
/// <param name="Detail">Extra text for some types, e.g. the message for <see cref="NotificationType.MessagePosted"/>.</param>
public sealed record NotificationRequest(
    NotificationType Type,
    NotificationSubject Subject,
    Guid? ActorId,
    IReadOnlyCollection<Guid> RecipientIds,
    string? Detail = null);

public static class NotificationTypes
{
    /// <summary><c>data.type</c> value, e.g. <c>message_posted</c>.</summary>
    public static string WireName(this NotificationType type) => JsonNamingPolicy.SnakeCaseLower.ConvertName(type.ToString());
}
