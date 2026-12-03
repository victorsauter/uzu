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

    /// <summary>The people and content of <see cref="WorldAsync"/>, by name.</summary>
    protected sealed record FeedWorld(IReadOnlyDictionary<string, Person> People, IReadOnlyDictionary<string, Guid> Ids)
    {
        public Person Reader => People["Reader"];

        public Guid this[string name] => Ids[name];
    }

    /// <summary>
    /// A feed with every kind of item and every visibility rule around one reader in Paris: neighbours, a distant friend
    /// and buddy, a distant stranger, people hidden by a block in each direction (neighbours, a friend, a buddy), a
    /// suspended friend, both audiences, removed and out-of-feed souvenirs, paws and comments by visible and hidden people,
    /// a tagged dog all of whose humans are hidden, a shared dog whose nearest human is hidden, and ties on the instant
    /// across every kind (birthday midnight included). Blocks and the suspension are applied last.
    /// </summary>
    protected async Task<FeedWorld> WorldAsync()
    {
        var people = new Dictionary<string, Person>();
        var ids = new Dictionary<string, Guid>();
        async Task<Person> AddAsync(string name, double? latitude, double longitude = 0, string label = "")
        {
            var person = await PersonAsync(name);
            if (latitude is { } lat)
            {
                await AreaAsync(person, lat, longitude, label);
            }

            people[name] = person;
            return person;
        }

        var reader = await AddAsync("Reader", ParisLatitude, ParisLongitude, "Paris");
        var neighbour = await AddAsync("Neighbour", ParisLatitude, ParisLongitude, "Paris");
        var montreuil = await AddAsync("Montreuil", ParisLatitude + 0.03, ParisLongitude + 0.05, "Montreuil");
        var friend = await AddAsync("Friend", LyonLatitude, LyonLongitude, "Lyon");
        var buddy = await AddAsync("Buddy", LyonLatitude, LyonLongitude, "Lyon");
        var stranger = await AddAsync("Stranger", LyonLatitude, LyonLongitude, "Lyon");
        var blockedNeighbour = await AddAsync("BlockedNeighbour", ParisLatitude, ParisLongitude, "Paris");
        var blockerNeighbour = await AddAsync("BlockerNeighbour", ParisLatitude, ParisLongitude, "Paris");
        var blockedFriend = await AddAsync("BlockedFriend", LyonLatitude, LyonLongitude, "Lyon");
        var blockerBuddy = await AddAsync("BlockerBuddy", LyonLatitude, LyonLongitude, "Lyon");
        var suspendedFriend = await AddAsync("SuspendedFriend", ParisLatitude, ParisLongitude, "Paris");
        await AddAsync("Nowhere", null);

        await MakeFriendsAsync(reader, friend);
        await MakeFriendsAsync(blockedFriend, reader);
        await MakeFriendsAsync(reader, suspendedFriend);
        await DoneWalkAsync(reader, buddy, blockerBuddy);

        // Dogs. « Partage » lives in Lyon with the stranger, and has two humans nearby: the blocked neighbour (the
        // nearest) and Montreuil. « Cache » ends up with the blocked neighbour as its only human.
        ids["ReaderDog"] = await DogOfAsync(reader, "Nala");
        ids["NeighbourDog"] = await DogOfAsync(neighbour, "Brioche");
        ids["SharedDog"] = await DogOfAsync(stranger, "Partage");
        await ShareDogAsync(stranger, ids["SharedDog"], blockedNeighbour);
        await ShareDogAsync(stranger, ids["SharedDog"], montreuil);
        ids["HiddenDog"] = await DogOfAsync(blockedNeighbour, "Cache");
        await ShareDogAsync(blockedNeighbour, ids["HiddenDog"], neighbour);
        ids["BlockerDog"] = await DogOfAsync(blockerNeighbour, "Oslo");
        ids["FriendDog"] = await DogOfAsync(friend, "Filou");
        ids["BuddyDog"] = await DogOfAsync(buddy, "Rocky");
        ids["StrangerDog"] = await DogOfAsync(stranger, "Loin");
        ids["BlockedFriendDog"] = await DogOfAsync(blockedFriend, "Rex");
        ids["BlockerBuddyDog"] = await DogOfAsync(blockerBuddy, "Pixel");
        ids["SuspendedFriendDog"] = await DogOfAsync(suspendedFriend, "Pluto");
        foreach (var name in new[]
        {
            "NeighbourDog", "SharedDog", "HiddenDog", "BlockerDog", "FriendDog", "BuddyDog", "StrangerDog", "BlockedFriendDog",
            "BlockerBuddyDog", "SuspendedFriendDog",
        })
        {
            await SetBirthDateAsync(ids[name], ParisToday.AddYears(-3));
        }

        // Souvenirs.
        var tagged = await SouvenirAsync(neighbour, photos: 3, dogIds: [ids["NeighbourDog"], ids["HiddenDog"]]);
        ids["NeighbourSouvenir"] = tagged.Id;
        ids["NeighbourFriendsOnly"] = (await SouvenirAsync(neighbour, audience: "Friends")).Id;
        ids["NeighbourOutOfFeed"] = (await PublishOkAsync(neighbour, new { photoIds = await DraftsAsync(neighbour, 1), showInFeed = false })).Id;
        ids["NeighbourRemoved"] = (await SouvenirAsync(neighbour)).Id;
        ids["FriendSouvenir"] = (await SouvenirAsync(friend, photos: 2)).Id;
        ids["FriendFriendsOnly"] = (await SouvenirAsync(friend, audience: "Friends")).Id;
        ids["BuddySouvenir"] = (await SouvenirAsync(buddy)).Id;
        ids["BuddyFriendsOnly"] = (await SouvenirAsync(buddy, audience: "Friends")).Id;
        ids["StrangerSouvenir"] = (await SouvenirAsync(stranger)).Id;
        ids["StrangerWalkSouvenir"] = (await SouvenirAsync(stranger, walkId: await DoneWalkAsync(stranger, neighbour))).Id;
        ids["NeighbourWalkDog"] = await WithDbAsync(db => db.Dogs.Where(d => d.Name == "Dog of Neighbour").Select(d => d.Id).SingleAsync(Ct));
        ids["NowhereSouvenir"] = (await SouvenirAsync(people["Nowhere"])).Id;
        ids["ReaderSouvenir"] = (await SouvenirAsync(reader)).Id;
        ids["ReaderFriendsOnly"] = (await SouvenirAsync(reader, audience: "Friends")).Id;
        foreach (var name in new[] { "BlockedNeighbour", "BlockerNeighbour", "BlockedFriend", "BlockerBuddy", "SuspendedFriend" })
        {
            ids[$"{name}Souvenir"] = (await SouvenirAsync(people[name])).Id;
        }

        // Paws and comments on the tagged souvenir, by visible people and by people hidden or suspended later.
        foreach (var who in new[] { reader, friend, blockedNeighbour, suspendedFriend })
        {
            await PawOkAsync(who, tagged.Id);
        }

        foreach (var who in new[] { friend, blockerNeighbour, neighbour })
        {
            await CommentOkAsync(who, tagged.Id);
        }

        // New walks: nearby (visible, hidden either way, suspended organizer) and distant.
        ids["NeighbourWalk"] = (await CreateWalkAsync(neighbour.Client)).Id;
        ids["MontreuilWalk"] = (await CreateWalkAsync(montreuil.Client, ("maxDogs", 3))).Id;
        ids["BlockedNeighbourWalk"] = (await CreateWalkAsync(blockedNeighbour.Client)).Id;
        ids["BlockerNeighbourWalk"] = (await CreateWalkAsync(blockerNeighbour.Client)).Id;
        ids["SuspendedFriendWalk"] = (await CreateWalkAsync(suspendedFriend.Client)).Id;
        ids["StrangerWalk"] = (await CreateWalkAsync(stranger.Client, ("location", new { latitude = LyonLatitude, longitude = LyonLongitude }))).Id;
        await RegisterOkAsync(neighbour.Client, ids["MontreuilWalk"], ids["NeighbourDog"]);

        // Care requests: one visible, one of a neighbour hidden later.
        ids["NeighbourCare"] = await CareRequestAsync(neighbour, ids["NeighbourDog"]);
        ids["BlockedNeighbourCare"] = await CareRequestAsync(blockedNeighbour, ids["HiddenDog"]);

        // Ties: midnight in Paris (the instant of today's birthday cards) for one item of every other kind, and one
        // earlier instant shared by several kinds.
        var midnight = FeedQueries.MidnightInParis(ParisToday);
        var earlier = midnight.AddMinutes(-30);
        await SetSouvenirCreatedAtAsync(ids["NeighbourSouvenir"], midnight);
        await SetSouvenirCreatedAtAsync(ids["ReaderSouvenir"], midnight);
        await SetWalkCreatedAtAsync(ids["NeighbourWalk"], midnight);
        await SetDogCreatedAtAsync(ids["NeighbourDog"], midnight);
        await WithDbAsync(db => db.CareRequests.Where(r => r.Id == ids["NeighbourCare"])
            .ExecuteUpdateAsync(s => s.SetProperty(r => r.CreatedAt, midnight), Ct));
        foreach (var name in new[] { "FriendSouvenir", "FriendFriendsOnly", "BuddySouvenir", "StrangerWalkSouvenir" })
        {
            await SetSouvenirCreatedAtAsync(ids[name], earlier);
        }

        await SetWalkCreatedAtAsync(ids["MontreuilWalk"], earlier);
        await SetDogCreatedAtAsync(ids["SharedDog"], earlier);
        await SetDogCreatedAtAsync(ids["ReaderDog"], earlier);

        // Hidden and removed content, last: « Cache » loses its only visible human, then the blocks, the removal and
        // the suspension.
        await WithDbAsync(db => db.DogMembers.Where(m => m.DogId == ids["HiddenDog"] && m.UserId == neighbour.Id).ExecuteDeleteAsync(Ct));
        await BlockAsync(reader, blockedNeighbour.Id);
        await BlockAsync(blockerNeighbour, reader.Id);
        await BlockAsync(reader, blockedFriend.Id);
        await BlockAsync(blockerBuddy, reader.Id);
        var reportId = await ReportOkAsync(reader, "Souvenir", ids["NeighbourRemoved"]);
        Assert.Equal(HttpStatusCode.OK, (await RemoveContentAsync(reportId)).StatusCode);
        await SuspendAsync(suspendedFriend.Id);
        return new FeedWorld(people, ids);
    }

    /// <summary>A published, upcoming care request of <paramref name="creator"/> for one dog.</summary>
    protected static async Task<Guid> CareRequestAsync(Person creator, Guid dogId)
    {
        var startsAt = TruncateToSecond(DateTimeOffset.UtcNow.Date.AddDays(10).AddHours(10));
        var response = await creator.Client.PostAsJsonAsync(
            "/api/v1/care-requests",
            new
            {
                kind = "OneOffWalk",
                place = "OwnerHome",
                startsAt,
                endsAt = startsAt.AddHours(2),
                dogIds = new[] { dogId },
                repeatWeekly = false,
                isPublished = true,
            },
            Ct);
        Assert.True(response.StatusCode == HttpStatusCode.Created, await response.Content.ReadAsStringAsync(Ct));
        return (await response.Content.ReadFromJsonAsync<Uzu.Api.Features.Care.CareRequestResponse>(Json, Ct))!.Id;
    }
}
