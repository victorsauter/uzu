using Uzu.Api.Features.Places;
using Uzu.Api.Tests.Infrastructure;

namespace Uzu.Api.Tests.Places;

/// <summary>
/// V2 spec §4.14 on one busy map: pins of every family at the same distance (carers and care requests share cell
/// centres), the order of ties, the cut to the limit, organisation photos, and the database round trips of a read (<see cref="PlacesTestBase.WorldAsync"/>).
/// </summary>
public sealed class PlacesWorldTests(ApiFixture fixture) : PlacesTestBase(fixture)
{
    [Fact]
    public async Task Ties_are_ordered_by_kind_then_id_and_every_limit_is_a_prefix()
    {
        var world = await WorldAsync();
        var all = await PlacesOkAsync(world.Viewer, "limit=200&radiusKm=100");

        // Everyone visible, nobody hidden, unavailable, suspended, unapproved or without a point.
        Assert.Equal(
            new[] { "Anna", "Bruno", "Chloe", "David", "Emma", "Felix", "AliceRequest", "BobRequest", "NearRequest", "Kennel", "Professional", "Educator", "Club" }
                .Select(n => world[n]).Order(),
            all.Select(p => p.Id).Order());

        // Same distance (one cell centre): carers before care requests, then by id as .NET orders Guids.
        var seppois = all.Where(p => p.Subtitle?.EndsWith("Seppois-le-Haut", StringComparison.Ordinal) == true).ToList();
        Assert.Equal(6, seppois.Count);
        Assert.Equal(seppois.OrderBy(p => p.Kind).ThenBy(p => p.Id).Select(p => p.Id), seppois.Select(p => p.Id));
        var first = all.IndexOf(seppois[0]);
        Assert.Equal(seppois, all.Skip(first).Take(seppois.Count));

        for (var limit = 1; limit <= all.Count; limit++)
        {
            Assert.Equal(all.Take(limit).Select(p => p.Id), (await PlacesOkAsync(world.Viewer, $"limit={limit}&radiusKm=100")).Select(p => p.Id));
        }

        // The thumbnail of the first photo not removed, for organisations only.
        Assert.EndsWith(".jpg", all.Single(p => p.Id == world["Kennel"]).PhotoUrl);
        Assert.NotNull(all.Single(p => p.Id == world["Educator"]).PhotoUrl);
        Assert.NotEqual(all.Single(p => p.Id == world["Kennel"]).PhotoUrl, all.Single(p => p.Id == world["Educator"]).PhotoUrl);
        Assert.Null(all.Single(p => p.Id == world["Club"]).PhotoUrl);
        Assert.All(all.Where(p => p.Kind is PlaceKind.Carer or PlaceKind.CareRequest), p => Assert.Null(p.PhotoUrl));
        Assert.Null(all.Single(p => p.Id == world["Professional"]).Subtitle);
    }

    [Fact]
    public async Task A_map_read_costs_one_database_round_trip()
    {
        var world = await WorldAsync();
        await using var roundTrips = new DatabaseRoundTrips(Fixture);
        var client = world.Viewer.Client;

        // Before: one query per family, then one for the organisation photos (4 commands). Now every family and the
        // thumbnails come in one UNION ALL.
        foreach (var query in new[] { "radiusKm=100", "radiusKm=100&size=Large&careKinds=DayCare", "kinds=Carer", "kinds=Kennel,Club", "limit=3" })
        {
            Assert.Equal(1, await roundTrips.EndpointCommandsAsync(client, $"/api/v1/places?{query}"));
        }
    }
}
