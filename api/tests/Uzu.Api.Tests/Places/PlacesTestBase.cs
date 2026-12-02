using System.Net;
using System.Net.Http.Json;
using Uzu.Api.Features.Organizations;
using Uzu.Api.Features.Photos;
using Uzu.Api.Features.Places;
using Uzu.Api.Features.Users;
using Uzu.Api.Tests.Care;
using Uzu.Api.Tests.Infrastructure;
using Uzu.Api.Tests.Photos;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using NetTopologySuite.Geometries;

namespace Uzu.Api.Tests.Places;

/// <summary>Carers, organisations, care requests and map reads for the map tests (V2 spec §4.14).</summary>
public abstract class PlacesTestBase(ApiFixture fixture) : CareTestBase(fixture)
{
    /// <summary>About 7 km north of Seppois-le-Haut, and 18 km north: inside and outside the default radius of 15 km.</summary>
    protected const double KennelLatitude = 47.6000;
    protected const double KennelLongitude = 7.1800;
    protected const double ClubLatitude = 47.7000;
    protected const double ClubLongitude = 7.1800;

    /// <summary>The grid the API snaps areas to (<c>HomeArea:CellSizeKm</c>, 2 km by default).</summary>
    protected HomeAreaGrid Grid => Factory.Services.GetRequiredService<HomeAreaGrid>();

    protected static Task<HttpResponseMessage> PlacesAsync(Person viewer, string query = "") =>
        viewer.Client.GetAsync($"/api/v1/places?{query}", Ct);

    protected static async Task<List<PlaceResponse>> PlacesOkAsync(Person viewer, string query = "") =>
        await OkAsync<List<PlaceResponse>>(await PlacesAsync(viewer, query));

    /// <summary>The raw JSON of a read, for what the typed response could hide.</summary>
    protected static async Task<string> RawPlacesAsync(Person viewer, string query = "")
    {
        var response = await PlacesAsync(viewer, query);
        var body = await response.Content.ReadAsStringAsync(Ct);
        Assert.True(response.StatusCode == HttpStatusCode.OK, body);
        return body;
    }

    protected static async Task<List<PlaceResponse>> OfKindAsync(Person viewer, PlaceKind kind, string query = "") =>
        (await PlacesOkAsync(viewer, query)).Where(p => p.Kind == kind).ToList();

    protected static Dictionary<string, object?> CarerBody(bool isAvailable = true, bool showOnMap = true) => new()
    {
        ["isAvailable"] = isAvailable,
        ["showOnMap"] = showOnMap,
        ["careKinds"] = new[] { "OneOffWalk", "DayCare" },
        ["acceptedSizes"] = new[] { "Small", "Medium" },
    };

    protected static async Task PutCarerProfileAsync(Person person, Dictionary<string, object?> body)
    {
        var response = await person.Client.PutAsJsonAsync("/api/v1/me/carer-profile", body, Ct);
        Assert.True(response.StatusCode == HttpStatusCode.OK, await response.Content.ReadAsStringAsync(Ct));
    }

    /// <summary>A person with an area (a label « Seppois-le-Haut » unless given) and an available carer profile shown on the map.</summary>
    protected async Task<Person> CarerAsync(string name, double latitude = SeppoisLatitude, double longitude = SeppoisLongitude, string label = "Seppois-le-Haut")
    {
        var person = await PersonAsync(name);
        await SetAreaAsync(person, latitude, longitude, label);
        await PutCarerProfileAsync(person, CarerBody());
        return person;
    }

    /// <summary>The stored area of a person: the centre of their cell, as it is in the database.</summary>
    protected Task<Point> StoredAreaAsync(Guid userId) =>
        WithDbAsync(db => db.Users.Where(u => u.Id == userId).Select(u => u.HomeArea!).SingleAsync(Ct));

    /// <summary>Creates an organisation owned by <paramref name="owner"/> and approves it, with a point when given.</summary>
    protected async Task<Guid> OrganizationAsync(
        Person owner, string name, string kind, double? latitude, double? longitude, string? city = "Annecy", bool approve = true)
    {
        var response = await owner.Client.PostAsJsonAsync("/api/v1/organizations", new { name, kind, city, latitude, longitude }, Ct);
        Assert.True(response.StatusCode == HttpStatusCode.Created, await response.Content.ReadAsStringAsync(Ct));
        var id = (await response.Content.ReadFromJsonAsync<OrganizationDetailResponse>(Json, Ct))!.Id;
        if (approve)
        {
            var (admin, _) = await AdminAsync();
            var approved = await admin.PostAsync($"/api/v1/admin/organizations/{id}/approve", null, Ct);
            Assert.True(approved.StatusCode == HttpStatusCode.OK, await approved.Content.ReadAsStringAsync(Ct));
        }

        return id;
    }

    /// <summary>Uploads a draft and attaches it to the page of the organisation; returns the photo.</summary>
    protected static async Task<PhotoResponse> AddPhotoAsync(Person owner, Guid organizationId)
    {
        var draft = await PhotoDraftTests.UploadDraftAsync(owner.Client);
        var response = await owner.Client.PostAsJsonAsync($"/api/v1/organizations/{organizationId}/photos", new { photoId = draft.Id }, Ct);
        Assert.True(response.StatusCode == HttpStatusCode.Created, await response.Content.ReadAsStringAsync(Ct));
        return (await response.Content.ReadFromJsonAsync<PhotoResponse>(Json, Ct))!;
    }

    protected Task RemovePhotoAsync(Guid photoId) =>
        WithDbAsync(db => db.Photos.Where(p => p.Id == photoId).ExecuteUpdateAsync(s => s.SetProperty(p => p.RemovedAt, DateTimeOffset.UtcNow), Ct));

    protected Task MakeUnavailableAsync(Guid userId) =>
        WithDbAsync(db => db.CarerProfiles.Where(p => p.UserId == userId).ExecuteUpdateAsync(s => s.SetProperty(p => p.IsAvailable, false), Ct));
}
