using Uzu.Api.Features.Dogs;
using Uzu.Api.Features.Users;

namespace Uzu.Api.Features.Walks;

/// <summary>Organisation carrying a professional walk.</summary>
public sealed record WalkOrganizationResponse(Guid Id, string Name);

/// <summary>A walk in the search results (<c>GET /walks</c>). <c>organizer</c> is null once their account has been deleted.</summary>
public sealed record WalkSearchResult(
    Guid Id,
    string Title,
    DateTimeOffset StartsAt,
    int DurationMinutes,
    GeoPoint Location,
    string LocationLabel,
    double DistanceMeters,
    int MaxDogs,
    int AcceptedDogsCount,
    IReadOnlyList<DogSize> AllowedSizes,
    LeashRule LeashRule,
    WalkAccess Access,
    WalkStatus Status,
    UserSummaryResponse? Organizer,
    bool IsProfessional,
    WalkOrganizationResponse? Organization,
    bool RepeatsWeekly,
    bool HasBlockedParticipant)
{
    internal static WalkSearchResult From(WalkRow row, double distanceMeters, WalkContextFields context) => new(
        row.Walk.Id,
        row.Walk.Title,
        row.Walk.StartsAt,
        row.Walk.DurationMinutes,
        row.Location,
        row.Walk.LocationLabel,
        Math.Round(distanceMeters, 1),
        row.Walk.MaxDogs,
        row.AcceptedDogsCount,
        row.Walk.AllowedSizes,
        row.Walk.LeashRule,
        row.Walk.Access,
        row.Walk.Status,
        row.Organizer is null ? null : UserSummaryResponse.From(row.Organizer),
        context.IsProfessional,
        context.Organization,
        context.RepeatsWeekly,
        context.HasBlockedParticipant);
}

/// <summary>A walk in a list without distance, e.g. the upcoming walks of an organisation. Same fields as a search result otherwise.</summary>
public sealed record WalkListItemResponse(
    Guid Id,
    string Title,
    DateTimeOffset StartsAt,
    int DurationMinutes,
    GeoPoint Location,
    string LocationLabel,
    int MaxDogs,
    int AcceptedDogsCount,
    IReadOnlyList<DogSize> AllowedSizes,
    LeashRule LeashRule,
    WalkAccess Access,
    WalkStatus Status,
    UserSummaryResponse? Organizer,
    bool IsProfessional,
    WalkOrganizationResponse? Organization,
    bool RepeatsWeekly,
    bool HasBlockedParticipant)
{
    internal static WalkListItemResponse From(WalkRow row, WalkContextFields context) => new(
        row.Walk.Id,
        row.Walk.Title,
        row.Walk.StartsAt,
        row.Walk.DurationMinutes,
        row.Location,
        row.Walk.LocationLabel,
        row.Walk.MaxDogs,
        row.AcceptedDogsCount,
        row.Walk.AllowedSizes,
        row.Walk.LeashRule,
        row.Walk.Access,
        row.Walk.Status,
        row.Organizer is null ? null : UserSummaryResponse.From(row.Organizer),
        context.IsProfessional,
        context.Organization,
        context.RepeatsWeekly,
        context.HasBlockedParticipant);
}

/// <summary>A walk in <c>GET /me/walks</c>, with the signed-in user's registrations on it. <c>organizer</c> is null once their account has been deleted.</summary>
public sealed record MyWalkResponse(
    Guid Id,
    string Title,
    DateTimeOffset StartsAt,
    int DurationMinutes,
    GeoPoint Location,
    string LocationLabel,
    int MaxDogs,
    int AcceptedDogsCount,
    IReadOnlyList<DogSize> AllowedSizes,
    LeashRule LeashRule,
    WalkAccess Access,
    WalkStatus Status,
    UserSummaryResponse? Organizer,
    bool IsProfessional,
    WalkOrganizationResponse? Organization,
    bool RepeatsWeekly,
    bool HasBlockedParticipant,
    IReadOnlyList<MyRegistrationResponse> MyRegistrations)
{
    internal static MyWalkResponse From(WalkRow row, WalkContextFields context, IReadOnlyList<MyRegistrationResponse> myRegistrations) => new(
        row.Walk.Id,
        row.Walk.Title,
        row.Walk.StartsAt,
        row.Walk.DurationMinutes,
        row.Location,
        row.Walk.LocationLabel,
        row.Walk.MaxDogs,
        row.AcceptedDogsCount,
        row.Walk.AllowedSizes,
        row.Walk.LeashRule,
        row.Walk.Access,
        row.Walk.Status,
        row.Organizer is null ? null : UserSummaryResponse.From(row.Organizer),
        context.IsProfessional,
        context.Organization,
        context.RepeatsWeekly,
        context.HasBlockedParticipant,
        myRegistrations);
}

/// <summary>Full walk page (<c>GET /walks/{id}</c>), as seen by the signed-in user. <c>organizer</c> is null once their account has been deleted.</summary>
public sealed record WalkDetailResponse(
    Guid Id,
    string Title,
    string Description,
    DateTimeOffset StartsAt,
    int DurationMinutes,
    GeoPoint Location,
    string LocationLabel,
    int MaxDogs,
    int AcceptedDogsCount,
    IReadOnlyList<DogSize> AllowedSizes,
    LeashRule LeashRule,
    string Rules,
    WalkAccess Access,
    WalkStatus Status,
    UserSummaryResponse? Organizer,
    bool IsProfessional,
    WalkOrganizationResponse? Organization,
    bool RepeatsWeekly,
    bool HasBlockedParticipant,
    DateTimeOffset CreatedAt,
    bool IsOrganizer,
    IReadOnlyList<ParticipantResponse> Participants,
    IReadOnlyList<MyRegistrationResponse> MyRegistrations,
    IReadOnlyList<ParticipantResponse> PendingRegistrations,
    IReadOnlyList<DogRegistrationResponse> MyDogsRegistrations)
{
    internal static WalkDetailResponse From(
        WalkRow row,
        WalkContextFields context,
        bool isOrganizer,
        IReadOnlyList<ParticipantResponse> participants,
        IReadOnlyList<MyRegistrationResponse> myRegistrations,
        IReadOnlyList<ParticipantResponse> pendingRegistrations,
        IReadOnlyList<DogRegistrationResponse> myDogsRegistrations) => new(
        row.Walk.Id,
        row.Walk.Title,
        row.Walk.Description,
        row.Walk.StartsAt,
        row.Walk.DurationMinutes,
        row.Location,
        row.Walk.LocationLabel,
        row.Walk.MaxDogs,
        row.AcceptedDogsCount,
        row.Walk.AllowedSizes,
        row.Walk.LeashRule,
        row.Walk.Rules,
        row.Walk.Access,
        row.Walk.Status,
        row.Organizer is null ? null : UserSummaryResponse.From(row.Organizer),
        context.IsProfessional,
        context.Organization,
        context.RepeatsWeekly,
        context.HasBlockedParticipant,
        row.Walk.CreatedAt,
        isOrganizer,
        participants,
        myRegistrations,
        pendingRegistrations,
        myDogsRegistrations);
}

/// <summary>
/// An active (<c>Pending</c> or <c>Accepted</c>) registration of one of the dogs the signed-in user
/// is linked to, whatever the role, whoever made it (ADR 0042, V2 §4.10): <c>registeredBy</c> is the human
/// who comes with the dog. Lets the app show « Déjà inscrit par Camille » and offer to cancel it (any owner may).
/// </summary>
public sealed record DogRegistrationResponse(Guid Id, Guid DogId, RegistrationStatus Status, UserSummaryResponse RegisteredBy)
{
    /// <summary>Requires <see cref="Registration.User"/> to be loaded, and the dog not deleted.</summary>
    internal static DogRegistrationResponse From(Registration registration) =>
        new(registration.Id, registration.DogId!.Value, registration.Status, UserSummaryResponse.From(registration.User));
}

/// <summary>
/// A registered dog with the human who brings it (<c>owner</c>, an owner or a carer of the dog) and in which capacity
/// (<c>broughtAs</c>: « Oslo y va avec Thomas · En garde », V2 spec §4.10): accepted participants, or pending requests
/// for the organizer. Walks keep the V1 rule (ADR 0048): participants are shown even when hidden, so the dog keeps all
/// its humans.
/// </summary>
public sealed record ParticipantResponse(Guid RegistrationId, DogResponse Dog, UserSummaryResponse Owner, BroughtAs BroughtAs)
{
    /// <summary>Requires <see cref="Registration.Dog"/> and <see cref="Registration.User"/> to be loaded; <c>dog.myRole</c> is <paramref name="viewerId"/>'s.</summary>
    internal static ParticipantResponse From(Registration registration, Guid viewerId) =>
        new(registration.Id, DogResponse.FromAllMembers(registration.Dog!, viewerId), UserSummaryResponse.From(registration.User), registration.BroughtAs);
}

/// <summary>One of the signed-in user's registrations on a walk, in any status. <c>dogId</c> is null if the dog was deleted.</summary>
public sealed record MyRegistrationResponse(Guid Id, Guid? DogId, RegistrationStatus Status)
{
    internal static MyRegistrationResponse From(Registration registration) => new(registration.Id, registration.DogId, registration.Status);
}

/// <summary>A registration as returned by the registration endpoints.</summary>
public sealed record RegistrationResponse(Guid Id, Guid WalkId, Guid? DogId, Guid UserId, RegistrationStatus Status, DateTimeOffset CreatedAt)
{
    internal static RegistrationResponse From(Registration registration) => new(
        registration.Id,
        registration.WalkId,
        registration.DogId,
        registration.UserId,
        registration.Status,
        registration.CreatedAt);
}
