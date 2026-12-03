using System.ComponentModel.DataAnnotations;
using Uzu.Api.Common;
using Uzu.Api.Features.Dogs;

namespace Uzu.Api.Features.Users;

/// <summary>
/// Replaces the whole carer profile (<c>PUT /me/carer-profile</c>, spec §4.5): an omitted list is empty, an omitted
/// text is empty. When <see cref="IsAvailable"/> is true, at least one care kind and one accepted size are required.
/// Lists are without duplicates and stored in enum order.
/// </summary>
public sealed record CarerProfileRequest
{
    public required bool IsAvailable { get; init; }

    /// <summary>Show me on the map (off by default); requires an area (409 <c>carer.home_area_required</c>).</summary>
    public bool ShowOnMap { get; init; }

    [DistinctItems]
    public List<CareKind>? CareKinds { get; init; }

    [DistinctItems]
    public List<CarePlace>? Places { get; init; }

    [DistinctItems]
    public List<DogSize>? AcceptedSizes { get; init; }

    public Housing? Housing { get; init; }

    public bool HasEnclosedGarden { get; init; }

    [StringLength(CarerProfile.OtherAnimalsMaxLength)]
    public string? OtherAnimals { get; init; }

    /// <summary>.NET day names (<c>Monday</c> … <c>Sunday</c>), without duplicates.</summary>
    [DistinctItems]
    public List<DayOfWeek>? UsualDays { get; init; }

    [StringLength(CarerProfile.NoteMaxLength)]
    public string? Note { get; init; }
}

/// <summary>
/// The carer profile: every field of <see cref="CarerProfile"/> except the user id. A person without a profile gets an
/// empty one (<c>isAvailable</c> false, <c>updatedAt</c> null).
/// </summary>
public sealed record CarerProfileResponse(
    bool IsAvailable,
    bool ShowOnMap,
    IReadOnlyList<CareKind> CareKinds,
    IReadOnlyList<CarePlace> Places,
    IReadOnlyList<DogSize> AcceptedSizes,
    Housing? Housing,
    bool HasEnclosedGarden,
    string OtherAnimals,
    IReadOnlyList<DayOfWeek> UsualDays,
    string Note,
    DateTimeOffset? UpdatedAt)
{
    public static readonly CarerProfileResponse Empty = new(false, false, [], [], [], null, false, "", [], "", null);

    public static CarerProfileResponse From(CarerProfile profile) => new(
        profile.IsAvailable,
        profile.ShowOnMap,
        profile.CareKinds,
        profile.Places,
        profile.AcceptedSizes,
        profile.Housing,
        profile.HasEnclosedGarden,
        profile.OtherAnimals,
        profile.UsualDays,
        profile.Note,
        profile.UpdatedAt);
}

/// <summary>A walk buddy (<c>GET /me/walk-buddies</c>): a human I did walks with, and how many.</summary>
public sealed record WalkBuddyResponse(UserSummaryResponse User, int SharedWalks);
