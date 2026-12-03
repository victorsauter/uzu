namespace Uzu.Api.Features.Users;

/// <summary>
/// A cell of the home-area grid: its centre (the only point ever stored), its bounds in degrees, and the radius of the
/// circle drawn around the centre, which contains the whole cell.
/// </summary>
public readonly record struct HomeAreaCell(
    double Latitude,
    double Longitude,
    double South,
    double North,
    double West,
    double East,
    int RadiusMeters);

/// <summary>
/// The fixed grid that turns a position sent by the phone into the centre of its cell (spec §4.2, ADR 0047). The
/// received point never leaves <see cref="Snap"/>: callers store and return the cell only.
/// </summary>
/// <remarks>
/// <para>
/// Rows: the latitude step is <c>size / 111.32 km</c>, rows are counted from the equator, and the rows that touch a
/// pole stop at the pole (their centre is halfway between their southern and northern bounds, so it never passes 90°).
/// </para>
/// <para>
/// Columns: the longitude step is computed on the row's centre latitude (<c>size / (111.32 km × cos φ)</c>), then
/// widened just enough for a whole number of columns to fill the 360° of the row. Columns therefore meet exactly at
/// the antimeridian: -180° and 180° fall in the same cell, and no thin leftover cell exists there. Near a pole, where one
/// step would exceed 360°, the row is a single cell.
/// </para>
/// <para>
/// A cell's centre depends only on its row and column numbers, never on the received point: every point of a cell gives
/// exactly the same centre, bit for bit.
/// </para>
/// <para>
/// <see cref="HomeAreaCell.RadiusMeters"/> is half the cell's diagonal, measured on the WGS 84 ellipsoid with the
/// largest metres-per-degree found in the cell (meridian at the poleward edge, parallel at the equatorward edge), then
/// rounded up to the metre: the circle always contains the cell, hence the true position. About 1,414 m for 2 km.
/// </para>
/// </remarks>
public sealed class HomeAreaGrid
{
    /// <summary>Kilometres per degree of latitude used to size the grid (spec §4.2).</summary>
    public const double KmPerDegree = 111.32;

    // WGS 84 ellipsoid, as used by PostGIS for geography distances.
    private const double SemiMajorAxisMeters = 6_378_137.0;
    private const double EccentricitySquared = 6.69437999014e-3;

    private readonly int _southernmostRow;
    private readonly int _northernmostRow;

    public HomeAreaGrid(double cellSizeKm)
    {
        if (!double.IsFinite(cellSizeKm) || cellSizeKm <= 0)
        {
            throw new ArgumentOutOfRangeException(nameof(cellSizeKm), "The cell size must be a positive number of kilometres.");
        }

        CellSizeKm = cellSizeKm;
        LatitudeStep = cellSizeKm / KmPerDegree;
        _southernmostRow = (int)Math.Floor(-90 / LatitudeStep);
        _northernmostRow = (int)Math.Ceiling(90 / LatitudeStep) - 1;
    }

    /// <summary>Side of a cell, in kilometres (<c>HomeArea:CellSizeKm</c>).</summary>
    public double CellSizeKm { get; }

    /// <summary>Height of a row, in degrees of latitude.</summary>
    public double LatitudeStep { get; }

    /// <summary>
    /// The cell containing a point. Latitude in [-90, 90] and longitude in [-180, 180], already validated by the caller;
    /// the exception thrown otherwise never contains the value.
    /// </summary>
    public HomeAreaCell Snap(double latitude, double longitude)
    {
        if (!(latitude is >= -90 and <= 90) || !(longitude is >= -180 and <= 180))
        {
            throw new ArgumentException("The position is outside the valid range of latitudes and longitudes.");
        }

        var row = Math.Clamp((int)Math.Floor(latitude / LatitudeStep), _southernmostRow, _northernmostRow);
        var south = Math.Max(row * LatitudeStep, -90);
        var north = Math.Min((row + 1) * LatitudeStep, 90);
        var centerLatitude = (south + north) / 2;

        var columns = ColumnsAt(centerLatitude);
        var longitudeStep = 360.0 / columns;
        var column = (int)Math.Floor((longitude + 180) / longitudeStep);
        column = ((column % columns) + columns) % columns; // 180° is the same meridian as -180°.
        var west = -180 + (column * longitudeStep);
        var centerLongitude = west + (longitudeStep / 2);

        return new HomeAreaCell(
            centerLatitude,
            centerLongitude,
            south,
            north,
            west,
            west + longitudeStep,
            RadiusMeters(south, north, longitudeStep));
    }

    /// <summary>Number of columns of the row whose centre is at <paramref name="centerLatitude"/>.</summary>
    private int ColumnsAt(double centerLatitude)
    {
        var longitudeStep = LatitudeStep / Math.Cos(DegreesToRadians(centerLatitude));
        var columns = Math.Floor(360 / longitudeStep);
        return double.IsFinite(columns) && columns >= 1 ? (int)columns : 1;
    }

    /// <summary>Half the diagonal of the cell, in metres, rounded up.</summary>
    private static int RadiusMeters(double south, double north, double longitudeStep)
    {
        var poleward = Math.Max(Math.Abs(south), Math.Abs(north));
        var equatorward = south <= 0 && north >= 0 ? 0 : Math.Min(Math.Abs(south), Math.Abs(north));
        var height = (north - south) * MeridianMetersPerDegree(poleward);
        var width = longitudeStep * ParallelMetersPerDegree(equatorward);
        return (int)Math.Ceiling(Math.Sqrt((height * height) + (width * width)) / 2);
    }

    /// <summary>Length of one degree of latitude at <paramref name="latitude"/>; grows towards the poles.</summary>
    private static double MeridianMetersPerDegree(double latitude)
    {
        var sin = Math.Sin(DegreesToRadians(latitude));
        var w = 1 - (EccentricitySquared * sin * sin);
        return DegreesToRadians(SemiMajorAxisMeters * (1 - EccentricitySquared) / (w * Math.Sqrt(w)));
    }

    /// <summary>Length of one degree of longitude at <paramref name="latitude"/>; shrinks towards the poles.</summary>
    private static double ParallelMetersPerDegree(double latitude)
    {
        var radians = DegreesToRadians(latitude);
        var sin = Math.Sin(radians);
        return DegreesToRadians(SemiMajorAxisMeters * Math.Cos(radians) / Math.Sqrt(1 - (EccentricitySquared * sin * sin)));
    }

    private static double DegreesToRadians(double degrees) => degrees * Math.PI / 180;
}
