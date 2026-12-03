using System.Net;
using System.Net.Http.Json;
using Uzu.Api.Features.Feed;
using Uzu.Api.Features.Notifications;
using Uzu.Api.Tests.Infrastructure;
using Uzu.Api.Tests.Souvenirs;
using Microsoft.EntityFrameworkCore;

namespace Uzu.Api.Tests.Feed;

/// <summary>Areas, dates moved in the database and feed reads, for the feed tests (V2 spec §4.8).</summary>
public abstract class FeedTestBase(ApiFixture fixture) : SouvenirTestBase(fixture)
{
    /// <summary>Lyon, about 390 km from Paris: always outside the 15 km radius.</summary>
    protected const double LyonLatitude = 45.7640;
    protected const double LyonLongitude = 4.8357;

    /// <summary>Seppois-le-Haut, the default point (<c>Map:Default*</c>).</summary>
    protected const double SeppoisLatitude = 47.5339;
    protected const double SeppoisLongitude = 7.1844;

    protected static readonly string AtParis = $"lat={ParisLatitude}&lng={ParisLongitude}";

    /// <summary>Gives a person an area (stored as its cell centre).</summary>
    protected static async Task AreaAsync(Person who, double latitude, double longitude, string label)
    {
        var response = await who.Client.PutAsJsonAsync("/api/v1/me/home-area", new { latitude, longitude, label }, Ct);
        Assert.True(response.StatusCode == HttpStatusCode.OK, await response.Content.ReadAsStringAsync(Ct));
    }

    protected static Task AreaInParisAsync(Person who) => AreaAsync(who, ParisLatitude, ParisLongitude, "Paris");

    protected static Task AreaInLyonAsync(Person who) => AreaAsync(who, LyonLatitude, LyonLongitude, "Lyon");

    protected async Task<Person> PersonInParisAsync(string name)
    {
        var person = await PersonAsync(name);
        await AreaInParisAsync(person);
        return person;
    }

    protected async Task<Person> PersonInLyonAsync(string name)
    {
        var person = await PersonAsync(name);
        await AreaInLyonAsync(person);
        return person;
    }

    protected static Task<HttpResponseMessage> FeedAsync(Person reader, string query = "") =>
        reader.Client.GetAsync($"/api/v1/feed?{query}", Ct);

    protected static async Task<FeedPageResponse> FeedOkAsync(Person reader, string query = "") =>
        await OkAsync<FeedPageResponse>(await FeedAsync(reader, query));

    /// <summary>The ids of the items of one kind on the first page (50 items).</summary>
    protected static async Task<List<Guid>> IdsAsync(Person reader, FeedItemKind kind, string query = "")
    {
        var page = await FeedOkAsync(reader, $"limit=50&{query}");
        return page.Items.Where(i => i.Kind == kind).Select(IdOf).ToList();
    }

    protected static Task<List<Guid>> SouvenirIdsAsync(Person reader, string query = "") => IdsAsync(reader, FeedItemKind.Souvenir, query);

    /// <summary>The id of what an item shows: the souvenir, the walk, the care request or the dog.</summary>
    protected static Guid IdOf(FeedItemResponse item) => item.Kind switch
    {
        FeedItemKind.Souvenir => item.Souvenir!.Id,
        FeedItemKind.NewWalk => item.Walk!.Id,
        FeedItemKind.CareRequest => item.CareRequest!.Id,
        _ => item.Dog!.Id,
    };

    protected Task SetDogCreatedAtAsync(Guid dogId, DateTimeOffset at) =>
        WithDbAsync(db => db.Dogs.Where(d => d.Id == dogId).ExecuteUpdateAsync(s => s.SetProperty(d => d.CreatedAt, at), Ct));

    protected Task SetBirthDateAsync(Guid dogId, DateOnly? birthDate) =>
        WithDbAsync(db => db.Dogs.Where(d => d.Id == dogId).ExecuteUpdateAsync(s => s.SetProperty(d => d.BirthDate, birthDate), Ct));

    protected Task SetWalkCreatedAtAsync(Guid walkId, DateTimeOffset at) =>
        WithDbAsync(db => db.Walks.Where(w => w.Id == walkId).ExecuteUpdateAsync(s => s.SetProperty(w => w.CreatedAt, at), Ct));

    protected Task SetSouvenirCreatedAtAsync(Guid souvenirId, DateTimeOffset at) =>
        WithDbAsync(db => db.Souvenirs.Where(s => s.Id == souvenirId).ExecuteUpdateAsync(s => s.SetProperty(x => x.CreatedAt, at), Ct));

    /// <summary>Today in Paris, the calendar of birthdays.</summary>
    protected static DateOnly ParisToday => ParisTime.DateOf(DateTimeOffset.UtcNow);
}
