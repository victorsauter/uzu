using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Uzu.Api.Features.Feed;
using Uzu.Api.Features.Users;
using Uzu.Api.Features.Walks;
using Uzu.Api.Infrastructure.Persistence;
using Uzu.Api.Tests.Infrastructure;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;

namespace Uzu.Api.Tests.Feed;

/// <summary>
/// V2 spec §4.8: the automatic cards (new walk, new dog, dog birthday, care request), only with « Tout » and « Autour de moi ».
/// </summary>
public sealed class FeedCardsTests(ApiFixture fixture) : FeedTestBase(fixture)
{
    [Fact]
    public async Task New_walk_card()
    {
        var reader = await PersonAsync("Reader");
        var organizer = await PersonAsync("Organizer");
        var fresh = await CreateWalkAsync(organizer.Client);
        var old = await CreateWalkAsync(organizer.Client);
        await SetWalkCreatedAtAsync(old.Id, DateTimeOffset.UtcNow.AddDays(-8));
        var cancelled = await CreateWalkAsync(organizer.Client);
        Assert.Equal(HttpStatusCode.OK, (await organizer.Client.PostAsync($"/api/v1/walks/{cancelled.Id}/cancel", null, Ct)).StatusCode);
        var started = await CreateWalkAsync(organizer.Client);
        await MoveWalkStartAsync(started.Id, DateTimeOffset.UtcNow.AddMinutes(-5));
        var far = await CreateWalkAsync(organizer.Client, ("location", new { latitude = LyonLatitude, longitude = LyonLongitude }));
        var sixDaysOld = await CreateWalkAsync(organizer.Client);
        await SetWalkCreatedAtAsync(sixDaysOld.Id, DateTimeOffset.UtcNow.AddDays(-6));

        // Created at most 7 days ago, scheduled, upcoming, within the radius; newest first.
        var page = await FeedOkAsync(reader, $"{AtParis}&limit=50");
        var walks = page.Items.Where(i => i.Kind == FeedItemKind.NewWalk).ToList();
        Assert.Equal([fresh.Id, sixDaysOld.Id], walks.Select(IdOf));
        Assert.Empty(await IdsAsync(reader, FeedItemKind.NewWalk, $"lat={LyonLatitude + 1}&lng={LyonLongitude}"));
        Assert.Equal([far.Id], await IdsAsync(reader, FeedItemKind.NewWalk, $"lat={LyonLatitude}&lng={LyonLongitude}"));
        Assert.Equal([fresh.Id, sixDaysOld.Id], await IdsAsync(reader, FeedItemKind.NewWalk, $"{AtParis}&filter=Nearby"));
        Assert.Empty(await IdsAsync(reader, FeedItemKind.NewWalk, $"{AtParis}&filter=Friends"));

        // The walk has the shape of a search result, with the distance from the reader's point; occurredAt is its creation.
        var card = walks[0];
        var search = await OkAsync<List<Uzu.Api.Features.Walks.WalkSearchResult>>(await reader.Client.GetAsync($"/api/v1/walks?{AtParis}", Ct));
        var expected = search.Single(w => w.Id == fresh.Id);
        Assert.Equal(expected with { AllowedSizes = [] }, card.Walk! with { AllowedSizes = [] });
        Assert.Equal(expected.AllowedSizes, card.Walk!.AllowedSizes);
        Assert.Equal(fresh.CreatedAt, card.OccurredAt);
        Assert.Null(card.Souvenir);
        Assert.Null(card.Dog);
        Assert.Null(card.AreaLabel);

        // An organizer hidden by a block, either way: no card, while the search keeps the V1 rule (the walk is found,
        // flagged when the reader is the blocker).
        foreach (var (blocker, blocked) in new[] { (reader, organizer), (organizer, reader) })
        {
            await BlockAsync(blocker, blocked.Id);
            Assert.Empty(await IdsAsync(reader, FeedItemKind.NewWalk, AtParis));
            var found = await OkAsync<List<Uzu.Api.Features.Walks.WalkSearchResult>>(await reader.Client.GetAsync($"/api/v1/walks?{AtParis}", Ct));
            Assert.Equal(blocker == reader, found.Single(w => w.Id == fresh.Id).HasBlockedParticipant);
            await UnblockAsync(blocker, blocked.Id);
        }

        // A suspended organizer: no card.
        await SuspendAsync(organizer.Id);
        Assert.Empty(await IdsAsync(reader, FeedItemKind.NewWalk, AtParis));
    }

    /// <summary>
    /// The projection of a walk is written three times (<c>WalkQueries.ToRows</c> for the detail, the search and the feed):
    /// they must agree on the number of accepted dogs and on the flag of a blocked participant.
    /// </summary>
    [Fact]
    public async Task A_walk_counts_its_dogs_and_flags_a_blocked_participant_alike_in_the_search_the_feed_and_its_page()
    {
        var reader = await PersonAsync("Reader");
        var organizer = await PersonAsync("Organizer");
        var guest = await PersonAsync("Guest");
        var waiting = await PersonAsync("Waiting");
        var walk = await CreateWalkAsync(organizer.Client, ("access", "Approval"));
        var accepted = await RegisterOkAsync(guest.Client, walk.Id, await DogOfAsync(guest, "Nala"), await DogOfAsync(guest, "Rex"));
        await RegisterOkAsync(waiting.Client, walk.Id, await DogOfAsync(waiting, "Oslo"));

        // Pending registrations neither count nor flag, even one of a person the reader blocked.
        await BlockAsync(reader, waiting.Id);
        await AssertSameEverywhereAsync(0, false);

        foreach (var registration in accepted)
        {
            Assert.Equal(HttpStatusCode.OK, (await AcceptAsync(organizer.Client, walk.Id, registration.Id)).StatusCode);
        }

        await AssertSameEverywhereAsync(2, false);

        // Only the reader's own blocks flag the walk: being blocked by a participant shows nothing.
        await BlockAsync(guest, reader.Id);
        await AssertSameEverywhereAsync(2, false);
        await UnblockAsync(guest, reader.Id);
        await BlockAsync(reader, guest.Id);
        await AssertSameEverywhereAsync(2, true);

        async Task AssertSameEverywhereAsync(int acceptedDogs, bool blockedParticipant)
        {
            var found = await OkAsync<List<WalkSearchResult>>(await reader.Client.GetAsync($"/api/v1/walks?{AtParis}", Ct));
            var card = Assert.Single((await FeedOkAsync(reader, $"{AtParis}&limit=50")).Items, i => i.Kind == FeedItemKind.NewWalk).Walk!;
            var detail = await GetWalkAsync(reader.Client, walk.Id);
            var expected = (walk.Id, acceptedDogs, blockedParticipant);
            var search = Assert.Single(found);
            Assert.Equal(expected, (search.Id, search.AcceptedDogsCount, search.HasBlockedParticipant));
            Assert.Equal(expected, (card.Id, card.AcceptedDogsCount, card.HasBlockedParticipant));
            Assert.Equal(expected, (detail.Id, detail.AcceptedDogsCount, detail.HasBlockedParticipant));
        }
    }

    [Fact]
    public async Task New_dog_card_shows_commune_only()
    {
        var reader = await PersonInParisAsync("Reader");
        var owner = await PersonAsync("Owner");
        await AreaAsync(owner, ParisLatitude + 0.05, ParisLongitude, "Saint-Denis");
        var farOwner = await PersonInLyonAsync("FarOwner");
        var noArea = await PersonAsync("NoArea");
        var nala = await DogOfAsync(owner, "Nala");
        var old = await DogOfAsync(owner, "Old");
        await SetDogCreatedAtAsync(old, DateTimeOffset.UtcNow.AddDays(-15));
        var lyonDog = await DogOfAsync(farOwner, "Lyon");
        var homeless = await DogOfAsync(noArea, "Homeless");

        // Created at most 14 days ago, one of its humans has an area within the radius; also with « Autour de moi ».
        Assert.Equal([nala], await IdsAsync(reader, FeedItemKind.NewDog));
        Assert.Equal([nala], await IdsAsync(reader, FeedItemKind.NewDog, "filter=Nearby"));
        Assert.Empty(await IdsAsync(reader, FeedItemKind.NewDog, "filter=Friends"));

        // A distant dog joins the radius through a second human who lives nearby; the commune shown is theirs.
        await ShareDogAsync(farOwner, lyonDog, owner);
        Assert.Equal([lyonDog, nala], await IdsAsync(reader, FeedItemKind.NewDog));
        Assert.DoesNotContain(homeless, await IdsAsync(reader, FeedItemKind.NewDog));

        // Only the commune: no point, no distance, nothing that locates the human more precisely than their label.
        var response = await FeedAsync(reader, "limit=50");
        var json = await response.Content.ReadAsStringAsync(Ct);
        var items = JsonDocument.Parse(json).RootElement.GetProperty("items").EnumerateArray()
            .Where(i => i.GetProperty("kind").GetString() == "NewDog")
            .ToList();
        Assert.Equal(2, items.Count);
        foreach (var item in items)
        {
            Assert.Equal("Saint-Denis", item.GetProperty("areaLabel").GetString());
            var text = item.GetRawText();
            Assert.DoesNotContain("latitude", text, StringComparison.OrdinalIgnoreCase);
            Assert.DoesNotContain("distance", text, StringComparison.OrdinalIgnoreCase);
            Assert.DoesNotContain("location", text, StringComparison.OrdinalIgnoreCase);
            Assert.Equal(JsonValueKind.Null, item.GetProperty("souvenir").ValueKind);
            Assert.Equal(JsonValueKind.Null, item.GetProperty("walk").ValueKind);
        }

        var card = (await FeedOkAsync(reader)).Items.First(i => i.Kind == FeedItemKind.NewDog && i.Dog!.Id == nala);
        var created = await WithDbAsync(db => Task.FromResult(db.Dogs.Single(d => d.Id == nala).CreatedAt));
        Assert.Equal(created, card.OccurredAt);
        Assert.Equal("Nala", card.Dog!.Name);

        // The owner clears their area: the dogs leave the radius.
        Assert.Equal(HttpStatusCode.NoContent, (await owner.Client.DeleteAsync("/api/v1/me/home-area", Ct)).StatusCode);
        Assert.Empty(await IdsAsync(reader, FeedItemKind.NewDog));
    }

    [Fact]
    public async Task Birthday_card()
    {
        var reader = await PersonInParisAsync("Reader");
        var neighbour = await PersonInParisAsync("Neighbour");
        var friend = await PersonInLyonAsync("Friend");
        var buddy = await PersonInLyonAsync("Buddy");
        var stranger = await PersonInLyonAsync("Stranger");
        await MakeFriendsAsync(reader, friend);
        await DoneWalkAsync(reader, buddy);
        var today = ParisToday;
        var local = await DogOfAsync(neighbour, "Local");
        var friends = await DogOfAsync(friend, "Friends");
        var buddys = await DogOfAsync(buddy, "Buddys");
        var strangers = await DogOfAsync(stranger, "Strangers");
        var bornToday = await DogOfAsync(neighbour, "BornToday");
        var tomorrow = await DogOfAsync(neighbour, "Tomorrow");
        var unknown = await DogOfAsync(neighbour, "Unknown");
        foreach (var dog in new[] { local, friends, buddys, strangers })
        {
            await SetBirthDateAsync(dog, today.AddYears(-3));
        }

        await SetBirthDateAsync(bornToday, today);
        await SetBirthDateAsync(tomorrow, today.AddDays(1).AddYears(-3));
        await SetBirthDateAsync(unknown, null);

        // Within the radius, a friend's or a buddy's; never a distant stranger's, a dog born today, or tomorrow's.
        var page = await FeedOkAsync(reader, "limit=50");
        var cards = page.Items.Where(i => i.Kind == FeedItemKind.DogBirthday).ToList();
        Assert.Equal(new[] { local, friends, buddys }.Order(), cards.Select(IdOf).Order());
        Assert.All(cards, c => Assert.Equal(FeedQueries.MidnightInParis(today), c.OccurredAt));
        Assert.All(cards, c => Assert.Null(c.AreaLabel));
        Assert.Equal([local], await IdsAsync(reader, FeedItemKind.DogBirthday, "filter=Nearby&" + AtParis));
        Assert.Empty(await IdsAsync(reader, FeedItemKind.DogBirthday, "filter=Friends"));

        // Midnight, Paris time, in winter and in summer.
        Assert.Equal(new DateTimeOffset(2026, 12, 1, 23, 0, 0, TimeSpan.Zero), FeedQueries.MidnightInParis(new DateOnly(2026, 12, 2)));
        Assert.Equal(new DateTimeOffset(2027, 6, 30, 22, 0, 0, TimeSpan.Zero), FeedQueries.MidnightInParis(new DateOnly(2027, 7, 1)));

        // 29 February: celebrated on the 28th in a non-leap year, on the 29th in a leap year.
        Assert.Equal(new[] { (2, 28), (2, 29) }, FeedQueries.BirthdaysOn(new DateOnly(2027, 2, 28)));
        Assert.Equal(new[] { (2, 28) }, FeedQueries.BirthdaysOn(new DateOnly(2028, 2, 28)));
        Assert.Equal(new[] { (2, 29) }, FeedQueries.BirthdaysOn(new DateOnly(2028, 2, 29)));
        Assert.Equal(new[] { (3, 1) }, FeedQueries.BirthdaysOn(new DateOnly(2027, 3, 1)));
        var leapling = await DogOfAsync(neighbour, "Leapling");
        await SetBirthDateAsync(leapling, new DateOnly(2024, 2, 29));
        Assert.Equal([leapling], await BirthdaysAtAsync(reader, new DateTimeOffset(2027, 2, 28, 12, 0, 0, TimeSpan.Zero)));
        Assert.Empty(await BirthdaysAtAsync(reader, new DateTimeOffset(2027, 3, 1, 12, 0, 0, TimeSpan.Zero)));
        Assert.Empty(await BirthdaysAtAsync(reader, new DateTimeOffset(2028, 2, 28, 12, 0, 0, TimeSpan.Zero)));
        Assert.Equal([leapling], await BirthdaysAtAsync(reader, new DateTimeOffset(2028, 2, 29, 12, 0, 0, TimeSpan.Zero)));

        // Paris time decides the day: 23:30 UTC on 27 February 2027 is already the 28th in Paris.
        Assert.Equal([leapling], await BirthdaysAtAsync(reader, new DateTimeOffset(2027, 2, 27, 23, 30, 0, TimeSpan.Zero)));
    }

    [Fact]
    public async Task New_account_of_the_demo_set_has_a_feed()
    {
        var generated = await CreateClient().PostAsJsonAsync("/api/v1/dev/demo-data", new { photos = false }, Ct);
        Assert.True(generated.StatusCode == HttpStatusCode.OK, await generated.Content.ReadAsStringAsync(Ct));
        var newcomer = await PersonAsync("Newcomer");

        // No position, no area: the default point, in the middle of the demo community.
        var page = await FeedOkAsync(newcomer);
        Assert.NotEmpty(page.Items);
        Assert.Contains(page.Items, i => i.Kind != FeedItemKind.Souvenir);
    }

    /// <summary>The dogs of the birthday cards of the reader's feed as if the time were <paramref name="now"/>.</summary>
    private async Task<List<Guid>> BirthdaysAtAsync(Person reader, DateTimeOffset now)
    {
        await using var scope = Factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<UzuDbContext>();
        var point = Uzu.Api.Features.Walks.Walk.CreatePoint(ParisLatitude, ParisLongitude);
        var page = await FeedQueries.PageAsync(db, new FeedQuery(reader.Id, point, FeedFilter.All, null, 50, now), new FeedOptions(), Ct);
        return page.Items.Where(i => i.Kind == FeedItemKind.DogBirthday).Select(IdOf).ToList();
    }

    [Fact]
    public async Task Care_request_card()
    {
        var reader = await PersonInParisAsync("Reader");
        var alice = await PersonInParisAsync("Alice");
        var bob = await PersonAsync("Bob");
        var dog = await DogOfAsync(alice, "Oslo");
        var startsAt = TruncateToSecond(DateTimeOffset.UtcNow.Date.AddDays(10).AddHours(10));

        Task<HttpResponseMessage> RequestAsync(bool published, Guid? targetUserId = null) => alice.Client.PostAsJsonAsync(
            "/api/v1/care-requests",
            new
            {
                kind = "OneOffWalk",
                place = "OwnerHome",
                startsAt,
                endsAt = startsAt.AddHours(2),
                dogIds = new[] { dog },
                repeatWeekly = false,
                isPublished = published,
                targetUserId,
            },
            Ct);

        async Task<Guid> CreateAsync(bool published, Guid? targetUserId = null)
        {
            var response = await RequestAsync(published, targetUserId);
            Assert.True(response.StatusCode == HttpStatusCode.Created, await response.Content.ReadAsStringAsync(Ct));
            return (await response.Content.ReadFromJsonAsync<Uzu.Api.Features.Care.CareRequestResponse>(Json, Ct))!.Id;
        }

        var published = await CreateAsync(published: true);
        var targetedOnly = await CreateAsync(published: false, targetUserId: bob.Id);
        var started = await CreateAsync(published: true);
        await WithDbAsync(db => db.CareRequests.Where(r => r.Id == started).ExecuteUpdateAsync(
            s => s.SetProperty(r => r.StartsAt, DateTimeOffset.UtcNow.AddMinutes(-5)).SetProperty(r => r.EndsAt, DateTimeOffset.UtcNow.AddHours(1)), Ct));

        // Published, open, upcoming, within the radius: one card, whose only place is the creator's commune.
        var page = await FeedOkAsync(reader, $"{AtParis}&limit=50");
        var card = Assert.Single(page.Items, i => i.Kind == FeedItemKind.CareRequest);
        Assert.Equal(published, card.CareRequest!.Id);
        Assert.Equal(("Paris", Uzu.Api.Features.Users.CareKind.OneOffWalk, alice.Id), (card.CareRequest.AreaLabel, card.CareRequest.Kind, card.CareRequest.CreatedBy!.Id));
        Assert.Equal(dog, Assert.Single(card.CareRequest.Dogs).Id);
        Assert.Equal((card.CareRequest.Id, card.OccurredAt), (published, await WithDbAsync(db => db.CareRequests.Where(r => r.Id == published).Select(r => r.CreatedAt).SingleAsync(Ct))));
        Assert.Null(card.Souvenir);
        Assert.Null(card.Walk);
        Assert.Null(card.Dog);
        Assert.Null(card.AreaLabel);
        var json = await (await FeedAsync(reader, $"{AtParis}&limit=50")).Content.ReadAsStringAsync(Ct);
        Assert.DoesNotContain("latitude", json, StringComparison.OrdinalIgnoreCase);
        Assert.DoesNotContain(targetedOnly, page.Items.Select(IdOf));
        Assert.DoesNotContain(started, page.Items.Select(IdOf));

        // « Autour de moi » too; not « Mes amis »; not outside the radius.
        Assert.Equal([published], await IdsAsync(reader, FeedItemKind.CareRequest, $"{AtParis}&filter=Nearby"));
        Assert.Empty(await IdsAsync(reader, FeedItemKind.CareRequest, $"{AtParis}&filter=Friends"));
        Assert.Empty(await IdsAsync(reader, FeedItemKind.CareRequest, $"lat={LyonLatitude}&lng={LyonLongitude}"));

        // A creator hidden by a block, either way, or suspended: no card.
        foreach (var (blocker, blocked) in new[] { (reader, alice), (alice, reader) })
        {
            await BlockAsync(blocker, blocked.Id);
            Assert.Empty(await IdsAsync(reader, FeedItemKind.CareRequest, AtParis));
            await UnblockAsync(blocker, blocked.Id);
        }

        Assert.Equal([published], await IdsAsync(reader, FeedItemKind.CareRequest, AtParis));

        // Once a carer is accepted, the request is no longer open: no card.
        var application = await bob.Client.PostAsJsonAsync($"/api/v1/care-requests/{published}/applications", new { message = "" }, Ct);
        var applicationId = (await application.Content.ReadFromJsonAsync<Uzu.Api.Features.Care.CareApplicationResponse>(Json, Ct))!.Id;
        Assert.Equal(HttpStatusCode.OK, (await alice.Client.PostAsync($"/api/v1/care-requests/{published}/applications/{applicationId}/accept", null, Ct)).StatusCode);
        Assert.Empty(await IdsAsync(reader, FeedItemKind.CareRequest, AtParis));

        // A suspended creator: no card for their other open request.
        var another = await CreateAsync(published: true);
        Assert.Equal([another], await IdsAsync(reader, FeedItemKind.CareRequest, AtParis));
        await SuspendAsync(alice.Id);
        Assert.Empty(await IdsAsync(reader, FeedItemKind.CareRequest, AtParis));
    }
}
