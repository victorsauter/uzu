using System.Text.Json.Nodes;
using Uzu.Api.Features.Feed;
using Uzu.Api.Tests.Infrastructure;

namespace Uzu.Api.Tests.Feed;

/// <summary>
/// V2 spec §4.8 on one rich feed (<see cref="FeedTestBase.WorldAsync"/>): every kind, every filter, blocks in both
/// directions, friends, buddies, both audiences, ties across kinds, the full content of the items, and the number of
/// database round trips of a page.
/// </summary>
public sealed class FeedWorldTests(ApiFixture fixture) : FeedTestBase(fixture)
{
    private static List<Guid> Of(FeedPageResponse page, FeedItemKind kind) =>
        page.Items.Where(i => i.Kind == kind).Select(IdOf).Order().ToList();

    private static List<Guid> Expected(FeedWorld world, params string[] names) => names.Select(n => world[n]).Order().ToList();

    [Fact]
    public async Task Every_filter_shows_exactly_what_the_rules_allow()
    {
        var world = await WorldAsync();
        var reader = world.Reader;

        var all = await FeedOkAsync(reader, $"{AtParis}&limit=50");
        Assert.Equal(
            Expected(world, "NeighbourSouvenir", "FriendSouvenir", "FriendFriendsOnly", "BuddySouvenir", "StrangerWalkSouvenir", "ReaderSouvenir", "ReaderFriendsOnly"),
            Of(all, FeedItemKind.Souvenir));
        Assert.Equal(Expected(world, "NeighbourWalk", "MontreuilWalk"), Of(all, FeedItemKind.NewWalk));
        Assert.Equal(Expected(world, "ReaderDog", "NeighbourDog", "SharedDog", "NeighbourWalkDog"), Of(all, FeedItemKind.NewDog));
        Assert.Equal(Expected(world, "NeighbourDog", "SharedDog", "FriendDog", "BuddyDog"), Of(all, FeedItemKind.DogBirthday));
        Assert.Equal(Expected(world, "NeighbourCare"), Of(all, FeedItemKind.CareRequest));
        Assert.Null(all.Next);

        var nearby = await FeedOkAsync(reader, $"{AtParis}&limit=50&filter=Nearby");
        Assert.Equal(
            Expected(world, "NeighbourSouvenir", "StrangerWalkSouvenir", "ReaderSouvenir", "ReaderFriendsOnly"),
            Of(nearby, FeedItemKind.Souvenir));
        Assert.Equal(Of(all, FeedItemKind.NewWalk), Of(nearby, FeedItemKind.NewWalk));
        Assert.Equal(Of(all, FeedItemKind.NewDog), Of(nearby, FeedItemKind.NewDog));
        Assert.Equal(Expected(world, "NeighbourDog", "SharedDog"), Of(nearby, FeedItemKind.DogBirthday));
        Assert.Equal(Of(all, FeedItemKind.CareRequest), Of(nearby, FeedItemKind.CareRequest));

        var friends = await FeedOkAsync(reader, $"{AtParis}&limit=50&filter=Friends");
        Assert.Equal(Expected(world, "FriendSouvenir", "FriendFriendsOnly"), friends.Items.Select(IdOf).Order().ToList());
        Assert.All(friends.Items, i => Assert.Equal(FeedItemKind.Souvenir, i.Kind));

        // The reader's own area gives the same feed as their position.
        Assert.Equal(all.Items.Select(IdOf), (await FeedOkAsync(reader, "limit=50")).Items.Select(IdOf));

        // The new dog cards carry the commune of the nearest visible human: « Partage » is nearest to the blocked
        // neighbour, so it shows Montreuil.
        var labels = all.Items.Where(i => i.Kind == FeedItemKind.NewDog).ToDictionary(IdOf, i => i.AreaLabel);
        Assert.Equal("Montreuil", labels[world["SharedDog"]]);
        Assert.Equal("Paris", labels[world["NeighbourDog"]]);
        Assert.Equal("Paris", labels[world["ReaderDog"]]);

        // Seen from a blocker, the reader and everything that comes through them is gone.
        var blocker = await FeedOkAsync(world.People["BlockerNeighbour"], $"{AtParis}&limit=50");
        Assert.DoesNotContain(blocker.Items, i => i.Kind == FeedItemKind.Souvenir && i.Souvenir!.Author.Id == reader.Id);
        Assert.DoesNotContain(world["ReaderDog"], blocker.Items.Where(i => i.Kind == FeedItemKind.NewDog).Select(IdOf));
        Assert.Contains(world["NeighbourSouvenir"], Of(blocker, FeedItemKind.Souvenir));
    }

    [Fact]
    public async Task Items_carry_the_whole_content_as_the_detail_shows_it()
    {
        var world = await WorldAsync();
        var reader = world.Reader;
        var page = await FeedOkAsync(reader, $"{AtParis}&limit=50");
        var json = JsonNode.Parse(await (await FeedAsync(reader, $"{AtParis}&limit=50")).Content.ReadAsStringAsync(Ct))!["items"]!.AsArray();

        // A souvenir is byte for byte its GET /souvenirs/{id}: visible paws and comments only, the reader's paw, the
        // tagged dog all of whose humans are hidden left out, the linked walk.
        foreach (var name in new[] { "NeighbourSouvenir", "StrangerWalkSouvenir", "FriendFriendsOnly", "ReaderSouvenir" })
        {
            var item = json.Single(i => i!["kind"]!.GetValue<string>() == "Souvenir" && i["souvenir"]!["id"]!.GetValue<Guid>() == world[name])!;
            var detail = JsonNode.Parse(await (await GetAsync(reader, world[name])).Content.ReadAsStringAsync(Ct))!;
            Assert.Equal(detail.ToJsonString(), item["souvenir"]!.ToJsonString());
        }

        var tagged = page.Items.Single(i => i.Kind == FeedItemKind.Souvenir && IdOf(i) == world["NeighbourSouvenir"]).Souvenir!;
        Assert.Equal((2, true, 2), (tagged.PawCount, tagged.PawedByMe, tagged.CommentCount));
        Assert.Equal([world["NeighbourDog"]], tagged.Dogs.Select(d => d.Id));
        Assert.Equal(3, tagged.Photos.Count);
        Assert.NotNull(page.Items.Single(i => i.Kind == FeedItemKind.Souvenir && IdOf(i) == world["StrangerWalkSouvenir"]).Souvenir!.Walk);

        // A walk card is the search result; a birthday card the dog, without commune.
        var search = JsonNode.Parse(await (await reader.Client.GetAsync($"/api/v1/walks?{AtParis}", Ct)).Content.ReadAsStringAsync(Ct))!.AsArray();
        foreach (var name in new[] { "NeighbourWalk", "MontreuilWalk" })
        {
            var card = json.Single(i => i!["kind"]!.GetValue<string>() == "NewWalk" && i["walk"]!["id"]!.GetValue<Guid>() == world[name])!;
            Assert.Equal(search.Single(w => w!["id"]!.GetValue<Guid>() == world[name])!.ToJsonString(), card["walk"]!.ToJsonString());
        }

        Assert.Equal(1, page.Items.Single(i => i.Kind == FeedItemKind.NewWalk && IdOf(i) == world["MontreuilWalk"]).Walk!.AcceptedDogsCount);
        Assert.All(page.Items.Where(i => i.Kind == FeedItemKind.DogBirthday), i => Assert.Null(i.AreaLabel));
        var care = page.Items.Single(i => i.Kind == FeedItemKind.CareRequest).CareRequest!;
        Assert.Equal((world.People["Neighbour"].Id, "Paris"), (care.CreatedBy!.Id, care.AreaLabel));
        Assert.Equal([world["NeighbourDog"]], care.Dogs.Select(d => d.Id));
    }

    [Fact]
    public async Task Pages_of_every_size_give_the_same_stream_for_every_filter()
    {
        var world = await WorldAsync();
        var midnight = FeedQueries.MidnightInParis(ParisToday);
        foreach (var filter in new[] { "All", "Nearby", "Friends" })
        {
            var all = (await FeedOkAsync(world.Reader, $"{AtParis}&filter={filter}&limit=50")).Items.Select(Key).ToList();
            Assert.Equal(all.Order().ToList(), all);
            Assert.Equal(all.Count, all.Distinct().Count());
            foreach (var limit in new[] { 1, 2, 3, 4, 7 })
            {
                Assert.Equal(all, await ReadAllAsync(world.Reader, $"{AtParis}&filter={filter}", limit));
            }

            if (filter != "Friends")
            {
                // Every kind meets at midnight, in the order of the kinds, then of the ids (PostgreSQL's uuid order).
                var atMidnight = all.Where(k => k.At == midnight).ToList();
                Assert.Equal(
                    [FeedItemKind.CareRequest, FeedItemKind.DogBirthday, FeedItemKind.NewDog, FeedItemKind.NewWalk, FeedItemKind.Souvenir],
                    atMidnight.Select(k => k.Kind).Distinct());
            }
        }
    }

    [Fact]
    public async Task A_page_costs_two_database_round_trips_plus_the_reader_area()
    {
        var world = await WorldAsync();
        await using var roundTrips = new DatabaseRoundTrips(Fixture);
        var client = world.Reader.Client;

        // Before (19 commands measured on the demo with the account check): one query of keys per kind, then the items
        // kind by kind, souvenirs in eight queries. Now: the page with its items, then the lists inside them (photos and
        // dogs of souvenirs, dogs of care requests). For every filter, and for a next page.
        Assert.Equal(2, await roundTrips.EndpointCommandsAsync(client, $"/api/v1/feed?{AtParis}&limit=50"));
        Assert.Equal(2, await roundTrips.EndpointCommandsAsync(client, $"/api/v1/feed?{AtParis}&filter=Nearby"));
        Assert.Equal(2, await roundTrips.EndpointCommandsAsync(client, $"/api/v1/feed?{AtParis}&filter=Friends"));
        var first = await FeedOkAsync(world.Reader, $"{AtParis}&limit=5");
        Assert.Equal(2, await roundTrips.EndpointCommandsAsync(client, $"/api/v1/feed?{AtParis}&limit=5&before={Uri.EscapeDataString(first.Next!)}"));

        // Without position, the reader's area is read first.
        Assert.Equal(3, await roundTrips.EndpointCommandsAsync(client, "/api/v1/feed?limit=50"));
    }

    [Fact]
    public async Task A_page_without_souvenir_or_care_request_costs_one_database_round_trip()
    {
        var reader = await PersonInParisAsync("Reader");
        var neighbour = await PersonInParisAsync("Neighbour");
        await CreateWalkAsync(neighbour.Client);
        await SetBirthDateAsync(await DogOfAsync(neighbour, "Brioche"), ParisToday.AddYears(-2));
        await using var roundTrips = new DatabaseRoundTrips(Fixture);

        Assert.Equal(3, (await FeedOkAsync(reader, AtParis)).Items.Count);
        Assert.Equal(1, await roundTrips.EndpointCommandsAsync(reader.Client, $"/api/v1/feed?{AtParis}"));
        Assert.Equal(1, await roundTrips.EndpointCommandsAsync(reader.Client, $"/api/v1/feed?{AtParis}&filter=Friends"));
    }

    private static FeedKey Key(FeedItemResponse item) => new(item.OccurredAt, item.Kind, IdOf(item));

    private static async Task<List<FeedKey>> ReadAllAsync(Person reader, string query, int limit)
    {
        var keys = new List<FeedKey>();
        string? before = null;
        do
        {
            var page = await FeedOkAsync(reader, before is null ? $"{query}&limit={limit}" : $"{query}&limit={limit}&before={Uri.EscapeDataString(before)}");
            Assert.True(page.Items.Count <= limit);
            Assert.True(page.Next is null || page.Items.Count == limit);
            keys.AddRange(page.Items.Select(Key));
            before = page.Next;
        }
        while (before is not null);

        return keys;
    }
}
