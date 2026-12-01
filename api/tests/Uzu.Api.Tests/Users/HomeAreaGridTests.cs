using Uzu.Api.Features.Users;
using Uzu.Api.Tests.Infrastructure;
using Microsoft.EntityFrameworkCore;

namespace Uzu.Api.Tests.Users;

/// <summary>
/// Spec §4.2, ADR 0047: the fixed grid of the approximate areas. Distances are measured by PostGIS on the WGS 84
/// ellipsoid (<c>ST_Distance</c> on geography), the same measure as the feed and the map.
/// </summary>
public sealed class HomeAreaGridTests(ApiFixture fixture) : ApiTestBase(fixture)
{
    private static readonly HomeAreaGrid Grid = new(2);

    /// <summary>Places of every kind: the pilot village, both hemispheres, high latitudes, poles and the antimeridian.</summary>
    public static TheoryData<double, double, double> Places => new()
    {
        { 2, 47.5339, 7.1844 },        // Seppois-le-Haut
        { 2, 0.000001, 0.000001 },     // just north-east of (0, 0)
        { 2, -0.000001, -0.000001 },   // just south-west of (0, 0)
        { 2, -33.8688, 151.2093 },
        { 2, 64.1466, -21.9426 },
        { 2, 78.2232, 15.6267 },
        { 2, 89.95, 45 },              // a row near the North Pole, a few columns
        { 2, 90, 0 },                  // the pole itself
        { 2, -90, -120 },
        { 2, 10, 179.99999 },          // antimeridian, east side
        { 2, 10, -180 },               // antimeridian, west side
        { 2, -45, 180 },
        { 1, 47.5339, 7.1844 },
        { 10, 47.5339, 7.1844 },
        { 10, -89.99, 33 },
    };

    [Theory]
    [MemberData(nameof(Places))]
    public void Points_in_same_cell_share_center(double sizeKm, double latitude, double longitude)
    {
        var grid = new HomeAreaGrid(sizeKm);
        var cell = grid.Snap(latitude, longitude);

        Assert.InRange(latitude, cell.South, cell.North);
        Assert.True(cell.South < cell.Latitude && cell.Latitude < cell.North);
        Assert.True(cell.West < cell.Longitude && cell.Longitude < cell.East);
        Assert.InRange(cell.Latitude, -90, 90);
        Assert.InRange(cell.Longitude, -180, 180);

        // A lattice of points spread over the whole cell, edges almost included: all give exactly the same cell.
        var latMargin = (cell.North - cell.South) * 1e-7;
        var lonMargin = (cell.East - cell.West) * 1e-7;
        for (var i = 0; i <= 10; i++)
        {
            for (var j = 0; j <= 10; j++)
            {
                var lat = cell.South + latMargin + ((cell.North - cell.South - (2 * latMargin)) * i / 10);
                var lon = Wrap(cell.West + lonMargin + ((cell.East - cell.West - (2 * lonMargin)) * j / 10));
                Assert.Equal(cell, grid.Snap(lat, lon));
            }
        }

        // The centre is a fixed point, and the same point always gives the same cell.
        Assert.Equal(cell, grid.Snap(cell.Latitude, cell.Longitude));
        Assert.Equal(cell, grid.Snap(latitude, longitude));
    }

    [Fact]
    public void Neighbouring_cells_have_other_centers()
    {
        var cell = Grid.Snap(47.5339, 7.1844);
        var margin = 1e-7;

        Assert.NotEqual(cell, Grid.Snap(cell.North + margin, cell.Longitude));
        Assert.NotEqual(cell, Grid.Snap(cell.South - margin, cell.Longitude));
        Assert.NotEqual(cell, Grid.Snap(cell.Latitude, cell.East + margin));
        Assert.NotEqual(cell, Grid.Snap(cell.Latitude, cell.West - margin));
        Assert.Equal(cell.North, Grid.Snap(cell.North + margin, cell.Longitude).South, 9);
    }

    [Fact]
    public void Antimeridian_and_poles_are_single_cells()
    {
        // -180° and 180° are the same meridian: same cell, centred on it from the east side.
        Assert.Equal(Grid.Snap(10, -180), Grid.Snap(10, 180));
        Assert.Equal(Grid.Snap(-45, -180), Grid.Snap(-45, 180));
        Assert.Equal(-180, Grid.Snap(10, 180).West, 9);

        // The rows touching a pole stop at the pole and form a single cell.
        var north = Grid.Snap(90, 0);
        Assert.Equal(90, north.North);
        Assert.Equal(north, Grid.Snap(90, 179));
        Assert.Equal(north, Grid.Snap(north.South + 1e-9, -179));
        Assert.Equal((-180d, 180d), (north.West, north.East));
        var south = Grid.Snap(-90, 0);
        Assert.Equal(-90, south.South);
        Assert.Equal(south, Grid.Snap(-90, 77));

        // Every row is cut into a whole number of equal columns.
        foreach (var latitude in new[] { 0.5, 47.5339, 70.0, 85.0, 89.9 })
        {
            var cell = Grid.Snap(latitude, 0);
            var columns = 360 / (cell.East - cell.West);
            Assert.Equal(Math.Round(columns), columns, 6);
        }
    }

    [Fact]
    public void The_grid_follows_the_formula_of_the_specification()
    {
        var cell = Grid.Snap(47.5339, 7.1844);
        var latitudeStep = 2 / 111.32;

        // Latitude step = size / 111.32 km, rows counted from the equator.
        Assert.Equal(latitudeStep, cell.North - cell.South, 12);
        Assert.Equal(Math.Floor(47.5339 / latitudeStep) * latitudeStep, cell.South, 9);

        // Longitude step = size / (111.32 km × cos φ) on the snapped latitude, widened to a whole number of columns.
        var rawLongitudeStep = latitudeStep / Math.Cos(cell.Latitude * Math.PI / 180);
        var longitudeStep = cell.East - cell.West;
        Assert.InRange(longitudeStep, rawLongitudeStep, rawLongitudeStep * 1.0001);
    }

    [Theory]
    [MemberData(nameof(Places))]
    public async Task Center_is_within_half_diagonal(double sizeKm, double latitude, double longitude)
    {
        var grid = new HomeAreaGrid(sizeKm);
        var cell = grid.Snap(latitude, longitude);
        var points = CornersAndEdges(cell).Append((latitude, longitude)).ToList();

        var distances = await DistancesFromAsync(cell, points);

        Assert.All(distances, distance => Assert.InRange(distance, 0, cell.RadiusMeters));
    }

    [Fact]
    public void Radius_is_about_1414_meters_for_2_km()
    {
        // The value of the specification: half the diagonal of a 2 km square, √2 km.
        Assert.InRange(Grid.Snap(47.5339, 7.1844).RadiusMeters, 1410, 1420);
        Assert.InRange(Grid.Snap(0.1, 0.1).RadiusMeters, 1405, 1420);
        Assert.InRange(new HomeAreaGrid(1).Snap(47.5339, 7.1844).RadiusMeters, 705, 710);
        Assert.InRange(new HomeAreaGrid(10).Snap(47.5339, 7.1844).RadiusMeters, 7050, 7100);
    }

    [Theory]
    [InlineData(2, 47.5339, 7.1844)]
    [InlineData(2, 0.000001, 0.000001)]
    [InlineData(2, -33.8688, 151.2093)]
    [InlineData(2, 64.1466, -21.9426)]
    [InlineData(2, 10, 180)]
    [InlineData(1, 47.5339, 7.1844)]
    [InlineData(10, -45, 100)]
    public async Task Radius_is_half_diagonal(double sizeKm, double latitude, double longitude)
    {
        var grid = new HomeAreaGrid(sizeKm);
        var cell = grid.Snap(latitude, longitude);

        // Half the diagonal = the distance from the centre to the farthest corner, measured by PostGIS. The radius is that
        // distance rounded up to the metre (plus at most a few metres of margin for the ellipsoid): never less.
        var farthestCorner = (await DistancesFromAsync(cell, Corners(cell).ToList())).Max();

        Assert.InRange(cell.RadiusMeters, farthestCorner, (farthestCorner * 1.003) + 1);
    }

    private static IEnumerable<(double Latitude, double Longitude)> Corners(HomeAreaCell cell)
    {
        // Corners proper: the radius is about the whole cell, edges included.
        yield return (cell.South, cell.West);
        yield return (cell.South, cell.East);
        yield return (cell.North, cell.West);
        yield return (cell.North, cell.East);
    }

    private static IEnumerable<(double Latitude, double Longitude)> CornersAndEdges(HomeAreaCell cell)
    {
        for (var i = 0; i <= 8; i++)
        {
            for (var j = 0; j <= 8; j++)
            {
                if (i is 0 or 8 || j is 0 or 8)
                {
                    yield return (
                        cell.South + ((cell.North - cell.South) * i / 8),
                        cell.West + ((cell.East - cell.West) * j / 8));
                }
            }
        }
    }

    private async Task<List<double>> DistancesFromAsync(HomeAreaCell cell, IReadOnlyList<(double Latitude, double Longitude)> points)
    {
        var latitudes = points.Select(p => p.Latitude).ToArray();
        var longitudes = points.Select(p => Wrap(p.Longitude)).ToArray();
        return await WithDbAsync(db => db.Database.SqlQuery<double>(
            $"""
            SELECT ST_Distance(
                ST_SetSRID(ST_MakePoint({cell.Longitude}, {cell.Latitude}), 4326)::geography,
                ST_SetSRID(ST_MakePoint(p.lon, p.lat), 4326)::geography) AS "Value"
            FROM unnest({latitudes}, {longitudes}) WITH ORDINALITY AS p(lat, lon, n)
            ORDER BY p.n
            """).ToListAsync(Ct));
    }

    private static double Wrap(double longitude) => longitude > 180 ? longitude - 360 : longitude < -180 ? longitude + 360 : longitude;
}
