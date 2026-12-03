using System.Net.Http.Json;
using Uzu.Api.Features.Search;
using Uzu.Api.Tests.Infrastructure;
using Uzu.Api.Tests.Places;
using Microsoft.EntityFrameworkCore;

namespace Uzu.Api.Tests.Search;

/// <summary>
/// <c>GET /search</c> (V2 spec §4.17, ADR 0057) with photos and dogs on both sections: what the follow-up lists show
/// (first photo not removed, dogs matching first then oldest then by id), and the database round trips of a call.
/// </summary>
public sealed class SearchRoundTripTests(ApiFixture fixture) : PlacesTestBase(fixture)
{
    /// <summary>Organisations and members whose names contain « se », with photos and dogs.</summary>
    private async Task<(Person Viewer, Dictionary<string, Guid> Ids)> SearchWorldAsync()
    {
        var ids = new Dictionary<string, Guid>();
        var viewer = await PersonAsync("Viewer");
        var manager = await PersonAsync("Manager");
        ids["Pension"] = await OrganizationAsync(manager, "Pension Sereine", "Kennel", KennelLatitude, KennelLongitude);
        await RemovePhotoAsync((await AddPhotoAsync(manager, ids["Pension"])).Id);
        ids["PensionPhoto"] = (await AddPhotoAsync(manager, ids["Pension"])).Id;
        await AddPhotoAsync(manager, ids["Pension"]);
        ids["Club"] = await OrganizationAsync(manager, "Club de Seppois", "Club", null, null);
        ids["Educ"] = await OrganizationAsync(manager, "Éducation", "Educator", ClubLatitude, ClubLongitude, city: "Sélestat");

        var owner = await PersonAsync("Serge");
        ids["Serge"] = owner.Id;
        foreach (var name in new[] { "Aaa", "Bbb", "Ccc", "Ddd", "Sel" })
        {
            ids[name] = (await CreateDogAsync(owner.Client, ValidDog(name))).Id;
        }

        // Four dogs created at the same instant: the order of their ids decides.
        var tie = DateTimeOffset.UtcNow.AddDays(-1);
        await WithDbAsync(db => db.Dogs.Where(d => d.Name.Length == 3 && d.Name != "Sel").ExecuteUpdateAsync(s => s.SetProperty(d => d.CreatedAt, tie), Ct));
        var friend = await PersonAsync("Selma");
        ids["Selma"] = friend.Id;
        await MakeFriendsAsync(viewer, friend);
        ids["SelmaDog"] = (await CreateDogAsync(friend.Client, ValidDog("Filou"))).Id;
        ids["Josette"] = (await PersonAsync("Josette")).Id;
        return (viewer, ids);
    }

    [Fact]
    public async Task Photos_and_dogs_of_both_sections()
    {
        var (viewer, ids) = await SearchWorldAsync();
        var result = await OkAsync<SearchResponse>(await viewer.Client.GetAsync("/api/v1/search?q=se", Ct));

        Assert.Equal([ids["Club"], ids["Educ"], ids["Pension"]], result.Organizations.Select(o => o.Id));
        var photo = await WithDbAsync(db => db.Photos.Where(p => p.Id == ids["PensionPhoto"]).Select(p => p.ThumbnailFileName).SingleAsync(Ct));
        Assert.EndsWith(photo, result.Organizations.Single(o => o.Id == ids["Pension"]).PhotoUrl);
        Assert.Null(result.Organizations.Single(o => o.Id == ids["Club"]).PhotoUrl);

        // Friends first, then by name.
        Assert.Equal([ids["Selma"], ids["Josette"], ids["Serge"]], result.Members.Select(m => m.Id));
        Assert.Equal([ids["SelmaDog"]], result.Members[0].Dogs.Select(d => d.Id));
        Assert.Empty(result.Members[1].Dogs);

        // The matching dog first, then the oldest; among dogs created at the same instant, the order of .NET Guids.
        var tied = new[] { ids["Aaa"], ids["Bbb"], ids["Ccc"], ids["Ddd"] }.Order().Take(2);
        Assert.Equal([ids["Sel"], .. tied], result.Members[2].Dogs.Select(d => d.Id));

        // With a position: nearest first, organisations without a point last.
        var near = await OkAsync<SearchResponse>(await viewer.Client.GetAsync($"/api/v1/search?q=se&lat={SeppoisLatitude}&lng={SeppoisLongitude}&limit=2", Ct));
        Assert.Equal([ids["Pension"], ids["Educ"]], near.Organizations.Select(o => o.Id));
        Assert.Equal(2, near.Members.Count);
    }

    [Fact]
    public async Task A_search_costs_two_database_round_trips()
    {
        var (viewer, _) = await SearchWorldAsync();
        await using var roundTrips = new DatabaseRoundTrips(Fixture);

        // Before: organisations, their photos, members, their dogs (4 commands). Now: organisations with their
        // thumbnail, members with their dogs.
        Assert.Equal(2, await roundTrips.EndpointCommandsAsync(viewer.Client, "/api/v1/search?q=se"));
        Assert.Equal(2, await roundTrips.EndpointCommandsAsync(viewer.Client, $"/api/v1/search?q=se&lat={SeppoisLatitude}&lng={SeppoisLongitude}"));
        Assert.Equal(2, await roundTrips.EndpointCommandsAsync(viewer.Client, "/api/v1/search?q=zzzz"));
    }
}
