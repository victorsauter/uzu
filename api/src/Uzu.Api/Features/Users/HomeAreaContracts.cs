using System.ComponentModel.DataAnnotations;
using Uzu.Api.Common;

namespace Uzu.Api.Features.Users;

/// <summary>
/// <c>PUT /me/home-area</c>: a position chosen by the person and a commune. The position is snapped to its grid cell
/// before anything is written; it is never stored, logged, or echoed in an error (the messages below carry no value).
/// </summary>
public sealed record HomeAreaRequest
{
    [Range(-90d, 90d, ErrorMessage = "The latitude must be between -90 and 90.")]
    public required double Latitude { get; init; }

    [Range(-180d, 180d, ErrorMessage = "The longitude must be between -180 and 180.")]
    public required double Longitude { get; init; }

    /// <summary>Commune shown on the profile, suggested by the phone and editable; 2 to 80 characters once trimmed.</summary>
    [Required(ErrorMessage = "The label is required.")]
    [TrimmedLength(User.HomeAreaLabelMinLength, User.HomeAreaLabelMaxLength)]
    public required string Label { get; init; }
}

/// <summary>
/// The person's area as stored: the commune, the centre of the grid cell (never the received point) and the radius of
/// the circle drawn around it, half the cell's diagonal, which always contains the true position.
/// </summary>
public sealed record HomeAreaResponse(string Label, double Latitude, double Longitude, int RadiusMeters)
{
    /// <summary>The stored area of <paramref name="user"/>, or null when they have none.</summary>
    public static HomeAreaResponse? From(User user, HomeAreaGrid grid)
    {
        if (user.HomeArea is not { } center || user.HomeAreaLabel is not { } label)
        {
            return null;
        }

        return From(label, center.Y, center.X, grid);
    }

    /// <summary>
    /// The response for a stored centre. The radius is that of the cell of the current grid containing the centre: the
    /// same cell as at write time unless <c>HomeArea:CellSizeKm</c> has changed since.
    /// </summary>
    public static HomeAreaResponse From(string label, double centerLatitude, double centerLongitude, HomeAreaGrid grid) =>
        new(label, centerLatitude, centerLongitude, grid.Snap(centerLatitude, centerLongitude).RadiusMeters);
}
