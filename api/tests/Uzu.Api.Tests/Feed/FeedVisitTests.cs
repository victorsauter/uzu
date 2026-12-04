using System.Net;
using System.Net.Http.Json;
using Uzu.Api.Features.Feed;
using Uzu.Api.Tests.Infrastructure;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;

namespace Uzu.Api.Tests.Feed;

/// <summary>
/// <c>POST /feed/visit</c>, the feed greeting (V2 spec §4.8): the number of <c>Souvenir</c> and <c>NewWalk</c> cards that
/// appeared in the reader's feed since their previous visit, their own left out, capped by <c>Feed:NewCountCap</c>.
/// </summary>
public sealed class FeedVisitTests(ApiFixture fixture) : FeedTestBase(fixture)
{
    private static Task<HttpResponseMessage> VisitAsync(HttpClient client, object? body = null) =>
        client.PostAsJsonAsync("/api/v1/feed/visit", body ?? new { }, Ct);

    private static async Task<FeedVisitResponse> VisitOkAsync(Person reader, object? body = null) =>
        await OkAsync<FeedVisitResponse>(await VisitAsync(reader.Client, body));

    private Task<DateTimeOffset?> FeedSeenAtAsync(Person who) =>
        WithDbAsync(db => db.Users.Where(u => u.Id == who.Id).Select(u => u.FeedSeenAt).SingleAsync(Ct));

    [Fact]
    public async Task First_visit_answers_zero_and_records_the_visit()
    {
        var reader = await PersonInParisAsync("Reader");
        var neighbour = await PersonInParisAsync("Neighbour");
        await SouvenirAsync(neighbour);
        await CreateWalkAsync(neighbour.Client);
        Assert.Null(await FeedSeenAtAsync(reader));

        var before = DateTimeOffset.UtcNow;
        Assert.Equal(new FeedVisitResponse(0, false), await VisitOkAsync(reader));
        var seenAt = await FeedSeenAtAsync(reader);
        Assert.NotNull(seenAt);
        Assert.InRange(seenAt.Value, before.AddSeconds(-1), DateTimeOffset.UtcNow.AddSeconds(1));
    }

    [Fact]
    public async Task Counts_souvenirs_and_new_walks_since_the_previous_visit_then_zero()
    {
        var reader = await PersonInParisAsync("Reader");
        var neighbour = await PersonInParisAsync("Neighbour");
        await SouvenirAsync(neighbour);
        await CreateWalkAsync(neighbour.Client);
        await VisitOkAsync(reader);

        // After the visit: two souvenirs and one new walk count.
        await SouvenirAsync(neighbour);
        await SouvenirAsync(neighbour);
        await CreateWalkAsync(neighbour.Client);

        // Other kinds of cards, all in the reader's feed, do not count: a new dog, a birthday, a care request.
        var dog = await DogOfAsync(neighbour, "Brioche");
        await SetBirthDateAsync(dog, ParisToday.AddYears(-3));
        var care = await CareRequestAsync(neighbour, dog);
        Assert.Contains(dog, await IdsAsync(reader, FeedItemKind.NewDog));
        Assert.Contains(dog, await IdsAsync(reader, FeedItemKind.DogBirthday));
        Assert.Contains(care, await IdsAsync(reader, FeedItemKind.CareRequest));

        Assert.Equal(new FeedVisitResponse(3, false), await VisitOkAsync(reader));
        Assert.Equal(new FeedVisitResponse(0, false), await VisitOkAsync(reader));

        // Only a walk: counted by kind.
        await CreateWalkAsync(neighbour.Client);
        Assert.Equal(new FeedVisitResponse(1, false), await VisitOkAsync(reader));

        // Only a souvenir.
        await SouvenirAsync(neighbour);
        Assert.Equal(new FeedVisitResponse(1, false), await VisitOkAsync(reader));
    }

    [Fact]
    public async Task Own_items_are_not_counted()
    {
        var reader = await PersonInParisAsync("Reader");
        await VisitOkAsync(reader);
        await SouvenirAsync(reader);
        await SouvenirAsync(reader, audience: "Friends");
        await CreateWalkAsync(reader.Client);
        Assert.Equal(3, (await FeedOkAsync(reader)).Items.Count(i => i.Kind is FeedItemKind.Souvenir or FeedItemKind.NewWalk));

        Assert.Equal(new FeedVisitResponse(0, false), await VisitOkAsync(reader));
    }

    [Fact]
    public async Task Only_what_the_feed_shows_is_counted()
    {
        var reader = await PersonInParisAsync("Reader");
        var neighbour = await PersonInParisAsync("Neighbour");
        var friend = await PersonInLyonAsync("Friend");
        var stranger = await PersonInLyonAsync("Stranger");
        var blocked = await PersonInParisAsync("Blocked");
        var blocker = await PersonInParisAsync("Blocker");
        var suspended = await PersonInParisAsync("Suspended");
        await MakeFriendsAsync(reader, friend);
        await MakeFriendsAsync(reader, suspended);
        await BlockAsync(reader, blocked.Id);
        await BlockAsync(blocker, reader.Id);
        await VisitOkAsync(reader);

        // Counted: a distant friend's souvenirs, both audiences.
        var counted = new[]
        {
            (await SouvenirAsync(friend)).Id,
            (await SouvenirAsync(friend, audience: "Friends")).Id,
        };

        // Not counted: what the feed does not show (§4.7, §4.8).
        await SouvenirAsync(neighbour, audience: "Friends");
        await PublishOkAsync(neighbour, new { photoIds = await DraftsAsync(neighbour, 1), showInFeed = false });
        await SouvenirAsync(stranger);
        await CreateWalkAsync(stranger.Client, ("location", new { latitude = LyonLatitude, longitude = LyonLongitude }));
        await SouvenirAsync(blocked);
        await CreateWalkAsync(blocked.Client);
        await SouvenirAsync(blocker);
        await CreateWalkAsync(blocker.Client);
        await SouvenirAsync(suspended);
        await CreateWalkAsync(suspended.Client);
        var removed = await SouvenirAsync(neighbour);
        await SuspendAsync(suspended.Id);
        var reportId = await ReportOkAsync(reader, "Souvenir", removed.Id);
        Assert.Equal(HttpStatusCode.OK, (await RemoveContentAsync(reportId)).StatusCode);

        var shown = (await FeedOkAsync(reader, "limit=50")).Items
            .Where(i => i.Kind is FeedItemKind.Souvenir or FeedItemKind.NewWalk)
            .Select(IdOf);
        Assert.Equal(counted.Order(), shown.Order());
        Assert.Equal(new FeedVisitResponse(2, false), await VisitOkAsync(reader));
    }

    [Fact]
    public async Task A_new_walk_older_than_the_feed_window_is_not_counted()
    {
        var reader = await PersonInParisAsync("Reader");
        var neighbour = await PersonInParisAsync("Neighbour");
        await VisitOkAsync(reader);
        var old = await CreateWalkAsync(neighbour.Client);
        await SetWalkCreatedAtAsync(old.Id, DateTimeOffset.UtcNow.AddDays(-8));
        await WithDbAsync(db => db.Users.Where(u => u.Id == reader.Id)
            .ExecuteUpdateAsync(s => s.SetProperty(u => u.FeedSeenAt, DateTimeOffset.UtcNow.AddDays(-30)), Ct));

        Assert.Equal(new FeedVisitResponse(0, false), await VisitOkAsync(reader));
    }

    [Fact]
    public async Task Reader_point_as_in_the_feed_and_never_stored()
    {
        var reader = await PersonInParisAsync("Reader");
        var neighbour = await PersonInParisAsync("Neighbour");
        var area = await WithDbAsync(db => db.Users.Where(u => u.Id == reader.Id).Select(u => u.HomeArea).SingleAsync(Ct));
        await VisitOkAsync(reader);

        // A position in Lyon wins over the area in Paris.
        await SouvenirAsync(neighbour);
        Assert.Equal(new FeedVisitResponse(0, false), await VisitOkAsync(reader, new { lat = LyonLatitude, lng = LyonLongitude }));

        // Without position, the centre of the area.
        await SouvenirAsync(neighbour);
        Assert.Equal(new FeedVisitResponse(1, false), await VisitOkAsync(reader, new { lat = (double?)null, lng = (double?)null }));

        // With a position in Paris.
        await SouvenirAsync(neighbour);
        Assert.Equal(new FeedVisitResponse(1, false), await VisitOkAsync(reader, new { lat = ParisLatitude, lng = ParisLongitude }));
        Assert.Equal(area, await WithDbAsync(db => db.Users.Where(u => u.Id == reader.Id).Select(u => u.HomeArea).SingleAsync(Ct)));
    }

    [Fact]
    public async Task Count_is_capped()
    {
        await using var factory = Factory.WithWebHostBuilder(builder =>
            builder.ConfigureAppConfiguration(config => config.AddInMemoryCollection(new Dictionary<string, string?> { ["Feed:NewCountCap"] = "2" })));
        var signIn = await factory.CreateClient().PostAsJsonAsync("/api/v1/auth/dev", new { subject = "reader", displayName = "Reader" }, Ct);
        var session = (await signIn.Content.ReadFromJsonAsync<Uzu.Api.Features.Auth.SessionResponse>(Json, Ct))!;
        var client = factory.CreateClient();
        client.DefaultRequestHeaders.Authorization = new("Bearer", session.AccessToken);
        var reader = new Person(client, session.User.Id, "Reader");
        await AreaInParisAsync(reader);
        var neighbour = await PersonInParisAsync("Neighbour");
        await VisitOkAsync(reader);

        // At the cap: not capped.
        await CreateWalkAsync(neighbour.Client);
        await SouvenirAsync(neighbour);
        Assert.Equal(new FeedVisitResponse(2, false), await VisitOkAsync(reader));

        // Above it: the cap, and capped.
        await CreateWalkAsync(neighbour.Client);
        await CreateWalkAsync(neighbour.Client);
        await SouvenirAsync(neighbour);
        Assert.Equal(new FeedVisitResponse(2, true), await VisitOkAsync(reader));
        Assert.Equal(new FeedVisitResponse(0, false), await VisitOkAsync(reader));
    }

    [Fact]
    public async Task Two_visits_at_once_count_once()
    {
        var reader = await PersonInParisAsync("Reader");
        var neighbour = await PersonInParisAsync("Neighbour");
        await VisitOkAsync(reader);
        await CreateWalkAsync(neighbour.Client);
        await CreateWalkAsync(neighbour.Client);

        var answers = await Task.WhenAll(VisitOkAsync(reader), VisitOkAsync(reader));
        Assert.Equal([0, 2], answers.Select(a => a.NewCount).Order());
    }

    [Fact]
    public async Task Body_is_validated_and_the_position_never_echoed()
    {
        var reader = await PersonInParisAsync("Reader");
        await AssertValidationProblemAsync(await VisitAsync(reader.Client, new { lat = 48.8530123 }), "lng");
        await AssertValidationProblemAsync(await VisitAsync(reader.Client, new { lng = 2.3499123 }), "lat");
        var outOfRange = await VisitAsync(reader.Client, new { lat = 91.123456, lng = 2.3499 });
        await AssertValidationProblemAsync(outOfRange, "lat");
        Assert.DoesNotContain("123456", await outOfRange.Content.ReadAsStringAsync(Ct), StringComparison.Ordinal);
        await AssertValidationProblemAsync(await VisitAsync(reader.Client, new { lat = 48.85, lng = -180.5 }), "lng");
        await AssertValidationProblemAsync(await VisitAsync(reader.Client, new { lat = "48.85", lng = 2.35 }), "lat");

        // A refused visit records nothing.
        Assert.Null(await FeedSeenAtAsync(reader));

        // Without a body: refused, like any write that expects one.
        var noBody = await reader.Client.PostAsync("/api/v1/feed/visit", null, Ct);
        Assert.Equal(HttpStatusCode.BadRequest, noBody.StatusCode);
    }

    [Fact]
    public async Task Requires_an_active_account()
    {
        Assert.Equal(HttpStatusCode.Unauthorized, (await VisitAsync(CreateClient())).StatusCode);

        var reader = await PersonInParisAsync("Reader");
        await SuspendAsync(reader.Id);
        await AssertProblemAsync(await VisitAsync(reader.Client), HttpStatusCode.Forbidden, "account.suspended");
    }
}
