using System.Net;
using System.Net.Http.Json;
using Uzu.Api.Features.Care;
using Uzu.Api.Features.Places;
using Uzu.Api.Features.Walks;
using Uzu.Api.Tests.Infrastructure;
using Microsoft.EntityFrameworkCore;

namespace Uzu.Api.Tests.Places;

/// <summary>
/// <c>GET /places</c> (V2 spec §4.14, ADR 0054): which pins each kind returns, where they sit, how they are ordered, filtered
/// and limited. What must never leak is in <see cref="PlacesPrivacyTests"/>.
/// </summary>
public sealed class PlacesTests(ApiFixture fixture) : PlacesTestBase(fixture)
{
    [Fact]
    public async Task Carer_pins()
    {
        var viewer = await PersonAsync("Viewer");
        var julie = await CarerAsync("Julie", NearLatitude, NearLongitude, "Seppois-le-Bas");

        // The carer sits at the centre of her cell, drawn as a circle: half the cell diagonal, about 1,414 m for 2 km.
        var pin = Assert.Single(await PlacesOkAsync(viewer));
        var cell = await StoredAreaAsync(julie.Id);
        Assert.Equal(PlaceKind.Carer, pin.Kind);
        Assert.Equal(julie.Id, pin.Id);
        Assert.Equal(("Julie", "Seppois-le-Bas"), (pin.Title, pin.Subtitle));
        Assert.Equal((cell.Y, cell.X), (pin.Latitude, pin.Longitude));
        Assert.True(pin.Approximate);
        Assert.Equal(Grid.Snap(cell.Y, cell.X).RadiusMeters, pin.RadiusMeters);
        Assert.InRange(pin.RadiusMeters!.Value, 1_400, 1_450);
        Assert.Equal((julie.Id, null, null, null), (pin.UserId, pin.OrganizationId, pin.CareRequestId, pin.PhotoUrl));
        Assert.Equal((null, null), (pin.PhotoThumbnailUrl, pin.PhotoPlaceholder));

        // Every other situation is absent.
        var optedOut = await CarerAsync("OptedOut");
        await PutCarerProfileAsync(optedOut, CarerBody(showOnMap: false));
        var unavailable = await CarerAsync("Unavailable");
        await MakeUnavailableAsync(unavailable.Id);
        var cleared = await CarerAsync("Cleared");
        Assert.Equal(HttpStatusCode.NoContent, (await cleared.Client.DeleteAsync("/api/v1/me/home-area", Ct)).StatusCode);
        var withoutProfile = await PersonAsync("WithoutProfile");
        await SetAreaAsync(withoutProfile, SeppoisLatitude, SeppoisLongitude);
        var withoutArea = await PersonAsync("WithoutArea");
        await PutCarerProfileAsync(withoutArea, CarerBody(showOnMap: false));
        var far = await CarerAsync("Far", FarLatitude, FarLongitude);
        Assert.Equal([julie.Id], (await PlacesOkAsync(viewer)).Select(p => p.Id));

        // A wider radius reaches the carer 25 km away; the viewer is never their own pin.
        Assert.Equal([julie.Id, far.Id], (await PlacesOkAsync(viewer, "radiusKm=40")).Select(p => p.Id));
        Assert.DoesNotContain(await PlacesOkAsync(julie, "radiusKm=40"), p => p.Id == julie.Id);
        Assert.Equal([far.Id], (await PlacesOkAsync(julie, "radiusKm=40")).Select(p => p.Id));
    }

    [Fact]
    public async Task Organization_pins_by_kind()
    {
        var viewer = await PersonAsync("Viewer");
        var owner = await PersonAsync("Owner");
        var club = await OrganizationAsync(owner, "Club canin", "Club", NearLatitude, NearLongitude);
        var educator = await OrganizationAsync(owner, "Éducateur", "Educator", 47.5400, 7.1900);
        var kennel = await OrganizationAsync(owner, "Pension du Lac", "Kennel", KennelLatitude, KennelLongitude, city: null);
        var professional = await OrganizationAsync(owner, "Toiletteur", "OtherProfessional", 47.5500, 7.1700, city: "Mulhouse");

        // Not shown: awaiting approval, approved without a point, too far.
        await OrganizationAsync(owner, "En attente", "Kennel", 47.5400, 7.1800, approve: false);
        await OrganizationAsync(owner, "Sans point", "Kennel", null, null);
        await OrganizationAsync(owner, "Trop loin", "Club", ClubLatitude, ClubLongitude);

        var places = await PlacesOkAsync(viewer);
        Assert.Equal(
            [
                (PlaceKind.Club, educator),
                (PlaceKind.Professional, professional),
                (PlaceKind.Club, club),
                (PlaceKind.Kennel, kennel),
            ],
            places.Select(p => (p.Kind, p.Id)));

        // An exact point as entered by the manager: no circle, no individual behind it.
        var pin = places.Single(p => p.Id == professional);
        Assert.Equal(("Toiletteur", "Mulhouse", 47.5500, 7.1700), (pin.Title, pin.Subtitle, pin.Latitude, pin.Longitude));
        foreach (var place in places)
        {
            Assert.False(place.Approximate);
            Assert.Null(place.RadiusMeters);
            Assert.Equal((place.Id, null, null), (place.OrganizationId!.Value, place.UserId, place.CareRequestId));
        }

        // Without a city, the displayed address stands in; without either, no subtitle.
        Assert.Null(places.Single(p => p.Id == kennel).Subtitle);
        var withAddress = await owner.Client.PatchAsJsonAsync($"/api/v1/organizations/{kennel}", new { addressLabel = "12 chemin des Prés" }, Ct);
        Assert.Equal(HttpStatusCode.OK, withAddress.StatusCode);
        Assert.Equal("12 chemin des Prés", (await PlacesOkAsync(viewer)).Single(p => p.Id == kennel).Subtitle);

        // The thumbnail of the first photo of the page, never a removed one; none without photo.
        Assert.All(places, p => Assert.Null(p.PhotoUrl));
        Assert.All(places, p => Assert.Null(p.PhotoThumbnailUrl ?? p.PhotoPlaceholder));
        var first = await AddPhotoAsync(owner, kennel);
        var second = await AddPhotoAsync(owner, kennel);
        var withPhoto = (await PlacesOkAsync(viewer)).Single(p => p.Id == kennel);
        Assert.Equal(first.ThumbnailUrl, withPhoto.PhotoUrl);
        Assert.Equal((first.SmallThumbnailUrl, first.Placeholder), (withPhoto.PhotoThumbnailUrl, withPhoto.PhotoPlaceholder));
        Assert.NotNull(withPhoto.PhotoThumbnailUrl);
        await RemovePhotoAsync(first.Id);
        var afterRemoval = (await PlacesOkAsync(viewer)).Single(p => p.Id == kennel);
        Assert.Equal((second.ThumbnailUrl, second.SmallThumbnailUrl, second.Placeholder), (afterRemoval.PhotoUrl, afterRemoval.PhotoThumbnailUrl, afterRemoval.PhotoPlaceholder));
        Assert.Null((await PlacesOkAsync(viewer)).Single(p => p.Id == club).PhotoUrl);
    }

    [Fact]
    public async Task Care_request_pins()
    {
        var viewer = await PersonAsync("Viewer");
        var alice = await OwnerAsync("Alice");
        var published = await PublishedRequestAsync(alice);

        // The request sits at the centre of its creator's cell, drawn as a circle: never the address.
        var pin = Assert.Single(await PlacesOkAsync(viewer));
        var cell = await StoredAreaAsync(alice.Id);
        Assert.Equal(PlaceKind.CareRequest, pin.Kind);
        Assert.Equal(published.Id, pin.Id);
        Assert.Equal(("Promenade", "Alice · Seppois-le-Haut"), (pin.Title, pin.Subtitle));
        Assert.Equal((cell.Y, cell.X), (pin.Latitude, pin.Longitude));
        Assert.True(pin.Approximate);
        Assert.Equal(Grid.Snap(cell.Y, cell.X).RadiusMeters, pin.RadiusMeters);
        Assert.InRange(pin.RadiusMeters!.Value, 1_400, 1_450);
        Assert.Equal((null, null, published.Id, null), (pin.UserId, pin.OrganizationId, pin.CareRequestId, pin.PhotoUrl));
        Assert.Equal((null, null), (pin.PhotoThumbnailUrl, pin.PhotoPlaceholder));

        // The creator sees their own request too (readable through CareRules.VisibleTo).
        Assert.Equal([published.Id], (await PlacesOkAsync(alice.Person)).Select(p => p.Id));

        // Not published (even targeted at the viewer), started, no longer open, cancelled, removed, too far.
        var unpublished = await OwnerAsync("Unpublished");
        await PublishedRequestAsync(unpublished, (await PersonAsync("Someone")).Id, published: false);
        var targeted = await OwnerAsync("Targeted");
        await PublishedRequestAsync(targeted, viewer.Id, published: false);
        var started = await OwnerAsync("Started");
        var startedRequest = await PublishedRequestAsync(started);
        await WithDbAsync(db => db.CareRequests.Where(r => r.Id == startedRequest.Id).ExecuteUpdateAsync(
            s => s.SetProperty(r => r.StartsAt, DateTimeOffset.UtcNow.AddMinutes(-5)).SetProperty(r => r.EndsAt, DateTimeOffset.UtcNow.AddHours(1)), Ct));
        var confirmed = await OwnerAsync("Confirmed");
        var carer = await PersonAsync("Carer");
        await ConfirmedRequestAsync(confirmed, carer);
        var cancelled = await OwnerAsync("Cancelled");
        var cancelledRequest = await PublishedRequestAsync(cancelled);
        Assert.Equal(HttpStatusCode.OK, (await CancelRequestAsync(cancelled.Client, cancelledRequest.Id)).StatusCode);
        var removed = await OwnerAsync("Removed");
        var removedRequest = await PublishedRequestAsync(removed);
        await WithDbAsync(db => db.CareRequests.Where(r => r.Id == removedRequest.Id).ExecuteUpdateAsync(s => s.SetProperty(r => r.RemovedAt, DateTimeOffset.UtcNow), Ct));
        var distant = await OwnerAsync("Distant", withArea: false);
        await SetAreaAsync(distant.Person, FarLatitude, FarLongitude);
        var distantRequest = await PublishedRequestAsync(distant);
        Assert.Equal([published.Id], (await PlacesOkAsync(viewer)).Select(p => p.Id));
        Assert.Equal([published.Id, distantRequest.Id], (await PlacesOkAsync(viewer, "radiusKm=40")).Select(p => p.Id));

        // An area changed after publication does not move the request: it keeps the copied cell.
        await SetAreaAsync(alice.Person, ClubLatitude, ClubLongitude, "Ailleurs");
        var moved = Assert.Single(await PlacesOkAsync(viewer));
        Assert.Equal((cell.Y, cell.X, "Alice · Seppois-le-Haut"), (moved.Latitude, moved.Longitude, moved.Subtitle));
    }

    [Fact]
    public async Task Radius_limit_and_filter()
    {
        var viewer = await PersonAsync("Viewer");
        var owner = await PersonAsync("Owner");
        var alice = await OwnerAsync("Alice");
        var request = await PublishedRequestAsync(alice);
        var carer = await CarerAsync("Julie", NearLatitude, NearLongitude);
        var kennel = await OrganizationAsync(owner, "Pension", "Kennel", KennelLatitude, KennelLongitude);
        var club = await OrganizationAsync(owner, "Club", "Club", ClubLatitude, ClubLongitude);
        var professional = await OrganizationAsync(owner, "Pro", "OtherProfessional", 47.5900, 7.1800);

        // Nearest first (the request and the carer are at the centre of their cells), the default radius is 15 km.
        Assert.Equal([request.Id, carer.Id, professional, kennel], (await PlacesOkAsync(viewer)).Select(p => p.Id));
        Assert.Equal([request.Id, carer.Id, professional, kennel], (await PlacesOkAsync(viewer, "radiusKm=15")).Select(p => p.Id));
        Assert.Equal([request.Id, carer.Id, professional, kennel, club], (await PlacesOkAsync(viewer, "radiusKm=100")).Select(p => p.Id));
        Assert.Equal([request.Id], (await PlacesOkAsync(viewer, "radiusKm=2")).Select(p => p.Id));

        // The point of the request moves the search; without it the default point (Seppois-le-Haut) is used.
        Assert.Equal([club], (await PlacesOkAsync(viewer, $"lat={ClubLatitude}&lng={ClubLongitude}&radiusKm=1")).Select(p => p.Id));
        Assert.Empty(await PlacesOkAsync(viewer, "lat=45.7640&lng=4.8357"));

        // At most `limit` pins, the nearest ones.
        Assert.Equal([request.Id, carer.Id], (await PlacesOkAsync(viewer, "limit=2")).Select(p => p.Id));
        Assert.Equal([request.Id], (await PlacesOkAsync(viewer, "limit=1&radiusKm=100")).Select(p => p.Id));
        Assert.Equal(5, (await PlacesOkAsync(viewer, "limit=200&radiusKm=100")).Count);

        // Kinds: several values, comma-separated or repeated, case-insensitive; Club also covers educators.
        Assert.Equal([carer.Id, kennel], (await PlacesOkAsync(viewer, "kinds=Carer,Kennel")).Select(p => p.Id));
        Assert.Equal([carer.Id, kennel], (await PlacesOkAsync(viewer, "kinds=Kennel&kinds=carer")).Select(p => p.Id));
        Assert.Equal([request.Id], (await PlacesOkAsync(viewer, "kinds=CareRequest")).Select(p => p.Id));
        Assert.Equal([professional, kennel], (await PlacesOkAsync(viewer, "kinds=Professional,Kennel")).Select(p => p.Id));
        Assert.Equal([club], (await PlacesOkAsync(viewer, "kinds=Club&radiusKm=100")).Select(p => p.Id));
        Assert.Equal(4, (await PlacesOkAsync(viewer, "kinds=")).Count);

        // Over the limits, or unreadable: 400 validation.failed, whatever the value.
        await AssertValidationProblemAsync(await PlacesAsync(viewer, "radiusKm=100.5"), "radiusKm");
        await AssertValidationProblemAsync(await PlacesAsync(viewer, "radiusKm=0"), "radiusKm");
        await AssertValidationProblemAsync(await PlacesAsync(viewer, "limit=201"), "limit");
        await AssertValidationProblemAsync(await PlacesAsync(viewer, "limit=0"), "limit");
        await AssertValidationProblemAsync(await PlacesAsync(viewer, "lat=47.5"), "lng");
        await AssertValidationProblemAsync(await PlacesAsync(viewer, "lng=7.1"), "lat");
        await AssertValidationProblemAsync(await PlacesAsync(viewer, "lat=90.5&lng=7.1"), "lat");
        await AssertValidationProblemAsync(await PlacesAsync(viewer, "lat=47.5&lng=181"), "lng");
        await AssertValidationProblemAsync(await PlacesAsync(viewer, "kinds=Walk"), "kinds");
        await AssertValidationProblemAsync(await PlacesAsync(viewer, "kinds=Carer,3"), "kinds");
        Assert.Equal(HttpStatusCode.OK, (await PlacesAsync(viewer, "radiusKm=100&limit=200")).StatusCode);

        // Authentication is required.
        Assert.Equal(HttpStatusCode.Unauthorized, (await CreateClient().GetAsync("/api/v1/places", Ct)).StatusCode);
    }

    [Fact]
    public async Task Walks_are_not_places()
    {
        var viewer = await PersonAsync("Viewer");
        var organizer = await PersonAsync("Organizer");
        var walk = await CreateWalkAsync(organizer.Client);

        var around = $"lat={ParisLatitude}&lng={ParisLongitude}&radiusKm=50";
        Assert.Empty(await PlacesOkAsync(viewer, around));
        var walks = await viewer.Client.GetFromJsonAsync<List<WalkSearchResult>>($"/api/v1/walks?{around}", Json, Ct);
        Assert.Contains(walks!, w => w.Id == walk.Id);
    }
}
