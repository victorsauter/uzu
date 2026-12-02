using System.Net;
using System.Net.Http.Json;
using Uzu.Api.Features.DemoData;
using Uzu.Api.Tests.Infrastructure;
using Uzu.Api.Tests.Organizations;
using Microsoft.EntityFrameworkCore;

namespace Uzu.Api.Tests.DemoData;

/// <summary>Helpers shared by the demo data tests.</summary>
public abstract class DemoDataTestBase(ApiFixture fixture) : OrganizationTestBase(fixture)
{
    protected const string Url = "/api/v1/dev/demo-data";

    /// <summary>Seppois-le-Haut, centre of the demo community.</summary>
    protected const double SeppoisLatitude = 47.5339;
    protected const double SeppoisLongitude = 7.1844;

    /// <summary>Number of demo dogs, from the tables (owners and educators).</summary>
    protected static int TableDogCount => DemoPeople.Owners.Concat(DemoPeople.Educators).Sum(p => p.Dogs.Count);

    /// <summary>Number of demo accounts, from the tables: owners, educators and members without a dog.</summary>
    protected static int TablePeopleCount => DemoPeople.Owners.Count + DemoPeople.Educators.Count + DemoPeople.Members.Count;

    /// <summary>
    /// Files of the V2 pictures stored with the set (souvenir and page photos with their thumbnail, covers); the files of the
    /// erased photos of removed content are gone, and the dogs' and people's photos are counted by the generation itself.
    /// </summary>
    protected Task<int> V2FileCountAsync() => WithDbAsync(async db =>
        (2 * await db.Photos.CountAsync(p => p.PurgedAt == null, Ct)) + await db.Users.CountAsync(u => u.CoverPhotoFileName != null, Ct));

    protected async Task<DemoDataGenerationResponse> GenerateAsync(bool photos = false)
    {
        var response = await CreateClient().PostAsJsonAsync(Url, new { photos }, Ct);
        Assert.True(response.StatusCode == HttpStatusCode.OK, await response.Content.ReadAsStringAsync(Ct));
        return (await response.Content.ReadFromJsonAsync<DemoDataGenerationResponse>(Json, Ct))!;
    }

    protected async Task<DemoDataStatusResponse> StatusAsync() =>
        (await CreateClient().GetFromJsonAsync<DemoDataStatusResponse>(Url, Json, Ct))!;

    protected async Task RemoveAsync()
    {
        var response = await CreateClient().DeleteAsync(Url, Ct);
        Assert.Equal(HttpStatusCode.NoContent, response.StatusCode);
    }

    /// <summary>Signs in a demo account through the dev sign-in, as the app does.</summary>
    protected async Task<HttpClient> SignInAsDemoAsync(string subject)
    {
        var (client, _) = await SignedInAsync(subject, "ignored for an existing account");
        return client;
    }

    /// <summary>Files currently stored by the photo storage of the test host.</summary>
    protected string[] StoredPhotoFiles() =>
        Directory.Exists(Factory.PhotoPath) ? Directory.GetFiles(Factory.PhotoPath) : [];
}
