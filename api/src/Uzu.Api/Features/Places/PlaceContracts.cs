namespace Uzu.Api.Features.Places;

/// <summary>
/// What a pin of the map is (V2 spec §2, §4.14). The values are explicit: they order the pins at the same distance, and
/// <c>kinds</c> of <c>GET /places</c> names them. Walks are not a place: they stay on <c>GET /walks</c>.
/// </summary>
public enum PlaceKind
{
    /// <summary>« Gardiens »: a member who offers to look after dogs and chose to be on the map. A cell centre, never an address.</summary>
    Carer = 0,

    /// <summary>« Pensions »: an approved organisation of kind <c>Kennel</c>. An exact point.</summary>
    Kennel = 1,

    /// <summary>« Professionnels »: an approved organisation of kind <c>OtherProfessional</c>. An exact point.</summary>
    Professional = 2,

    /// <summary>« Clubs et éducateurs »: an approved organisation of kind <c>Club</c> or <c>Educator</c>. An exact point.</summary>
    Club = 3,

    /// <summary>« Demandes »: a published, open, upcoming care request, at the centre of its creator's cell.</summary>
    CareRequest = 4,
}

/// <summary>
/// One pin of <c>GET /places</c> (V2 spec §3.3, §4.14, ADR 0054). Only the identifier of its kind is set:
/// <see cref="UserId"/> for a carer, <see cref="OrganizationId"/> for an organisation, <see cref="CareRequestId"/> for a
/// care request.
/// </summary>
/// <param name="Kind">What the pin is.</param>
/// <param name="Id">The identifier of what the pin shows: the carer's account, the organisation or the care request.</param>
/// <param name="Title">The name shown on the pin: the carer's or the organisation's name, or the kind of care of a request (French).</param>
/// <param name="Subtitle">A line under the title: the commune of a carer, the creator and commune of a request, the city or address of an organisation; null when there is none.</param>
/// <param name="Latitude">Latitude of the point: the centre of a grid cell for a carer and a care request, an exact point for an organisation.</param>
/// <param name="Longitude">Longitude of the point (same).</param>
/// <param name="Approximate">
/// True for a carer and a care request: the point is the centre of a cell and the app draws a circle of
/// <paramref name="RadiusMeters"/>, never a pin at an address. False for an organisation, whose point was entered by its
/// manager.
/// </param>
/// <param name="RadiusMeters">Half the diagonal of the cell (V2 spec §4.2) when <paramref name="Approximate"/>; null for an exact point.</param>
/// <param name="PhotoUrl">Thumbnail of the first photo of an organisation (relative path); null for a carer and a care request.</param>
/// <param name="PhotoThumbnailUrl">Small thumbnail of that first photo (WebP, short side 384 px; relative path); null when there is none, or until produced.</param>
/// <param name="PhotoPlaceholder">ThumbHash of that first photo, standard Base64 (<c>expo-image</c>: <c>placeholder={{ thumbhash }}</c>); null when there is none.</param>
public sealed record PlaceResponse(
    PlaceKind Kind,
    Guid Id,
    string Title,
    string? Subtitle,
    double Latitude,
    double Longitude,
    bool Approximate,
    int? RadiusMeters,
    string? PhotoUrl,
    Guid? UserId,
    Guid? OrganizationId,
    Guid? CareRequestId,
    string? PhotoThumbnailUrl,
    string? PhotoPlaceholder);
