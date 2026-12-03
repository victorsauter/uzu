using Uzu.Api.Features.Organizations;

namespace Uzu.Api.Features.Search;

/// <summary>
/// <c>GET /search</c> (V2 spec §4.17, ADR 0057): what matches the text, in two sections, each cut to <c>limit</c>.
/// </summary>
/// <param name="Organizations">Approved organisations whose name or city contains the text, nearest first when a position was sent, else by name.</param>
/// <param name="Members">Members whose display name, or the name of a dog they own, contains the text: friends first.</param>
public sealed record SearchResponse(List<SearchOrganizationResponse> Organizations, List<SearchMemberResponse> Members);

/// <summary>An organisation found by <c>GET /search</c>.</summary>
/// <param name="Id">The organisation.</param>
/// <param name="Name">Its name.</param>
/// <param name="Kind">What it is.</param>
/// <param name="City">Its city; null when not given.</param>
/// <param name="PhotoUrl">Thumbnail of the first photo of its page (relative path); null when it has none.</param>
/// <param name="Latitude">Latitude of its exact public point; null when the organisation gave none.</param>
/// <param name="Longitude">Longitude of its exact public point; null when the organisation gave none.</param>
/// <param name="DistanceMeters">Distance in metres from the position sent with the request; null when none was sent or the organisation has no point.</param>
/// <param name="PhotoThumbnailUrl">Small thumbnail of that first photo (WebP, short side 384 px; relative path); null when it has none, or until produced.</param>
/// <param name="PhotoPlaceholder">ThumbHash of that first photo, standard Base64 (<c>expo-image</c>: <c>placeholder={{ thumbhash }}</c>); null when there is none.</param>
public sealed record SearchOrganizationResponse(
    Guid Id,
    string Name,
    OrganizationKind Kind,
    string? City,
    string? PhotoUrl,
    double? Latitude,
    double? Longitude,
    double? DistanceMeters,
    string? PhotoThumbnailUrl,
    string? PhotoPlaceholder);

/// <summary>
/// A member found by <c>GET /search</c>. Never a position, an area, a distance or an e-mail: search must not become a
/// way to locate a private person (ADR 0047, ADR 0057).
/// </summary>
/// <param name="Id">The member.</param>
/// <param name="DisplayName">Their display name.</param>
/// <param name="PhotoUrl">Their avatar (relative path); null when they have none.</param>
/// <param name="IsFriend">Whether the viewer and the member are friends.</param>
/// <param name="MutualFriendsCount">How many friends they have in common with the viewer.</param>
/// <param name="Dogs">Up to three dogs they own, the dogs that match the text first.</param>
/// <param name="PhotoThumbnailUrl">The small variant of their avatar (WebP, short side 256 px; relative path); null without avatar, or until produced.</param>
/// <param name="PhotoPlaceholder">ThumbHash of their avatar, standard Base64; null when there is none.</param>
public sealed record SearchMemberResponse(
    Guid Id,
    string DisplayName,
    string? PhotoUrl,
    bool IsFriend,
    int MutualFriendsCount,
    List<SearchDogResponse> Dogs,
    string? PhotoThumbnailUrl,
    string? PhotoPlaceholder);

/// <summary>A dog shown under a member found by <c>GET /search</c>.</summary>
public sealed record SearchDogResponse(Guid Id, string Name);
