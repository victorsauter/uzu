using System.Net;
using Uzu.Api.Features.Feed;
using Uzu.Api.Tests.Infrastructure;
using Microsoft.EntityFrameworkCore;

namespace Uzu.Api.Tests.Feed;

/// <summary>
/// V2 spec §4.8, ADR 0051: which souvenirs reach the feed for each filter, the reader's point, and the exclusion of
/// hidden, removed and suspended content from every item.
/// </summary>
public sealed class FeedTests(ApiFixture fixture) : FeedTestBase(fixture)
{
    [Fact]
    public async Task Souvenirs_local_buddies_and_friends()
    {
        var reader = await PersonInParisAsync("Reader");
        var neighbour = await PersonInParisAsync("Neighbour");
        var buddy = await PersonInLyonAsync("Buddy");
        var friend = await PersonInLyonAsync("Friend");
        var stranger = await PersonInLyonAsync("Stranger");
        var nowhere = await PersonAsync("Nowhere");
        await MakeFriendsAsync(reader, friend);
        await DoneWalkAsync(reader, buddy);

        var local = await SouvenirAsync(neighbour);
        var fromBuddy = await SouvenirAsync(buddy);
        var fromFriend = await SouvenirAsync(friend);
        var distant = await SouvenirAsync(stranger);
        var withoutArea = await SouvenirAsync(nowhere);
        var notInFeed = await PublishOkAsync(neighbour, new { photoIds = await DraftsAsync(neighbour, 1), showInFeed = false });

        // Newest first: friends at any distance, buddies at any distance, local souvenirs; never a distant stranger's,
        // a souvenir without area, or one kept out of the feed by its author.
        var ids = await SouvenirIdsAsync(reader);
        Assert.Equal([fromFriend.Id, fromBuddy.Id, local.Id], ids);
        Assert.DoesNotContain(distant.Id, ids);
        Assert.DoesNotContain(withoutArea.Id, ids);
        Assert.DoesNotContain(notInFeed.Id, ids);
        Assert.Equal(ids, await SouvenirIdsAsync(reader, "filter=All"));

        // A souvenir linked to a walk takes the walk's cell: a walk in Paris makes the stranger's souvenir local.
        var walk = await DoneWalkAsync(stranger, nowhere);
        var fromWalk = await SouvenirAsync(stranger, walkId: walk);
        Assert.Contains(fromWalk.Id, await SouvenirIdsAsync(reader));

        // The item carries the whole souvenir, as GET /souvenirs/{id} shows it.
        var item = (await FeedOkAsync(reader)).Items.First(i => i.Kind == FeedItemKind.Souvenir && i.Souvenir!.Id == local.Id);
        Assert.Equal(local.CreatedAt, item.OccurredAt);
        Assert.Null(item.Walk);
        Assert.Null(item.Dog);
        Assert.Null(item.AreaLabel);
        Assert.Equal(local.Photos.Select(p => p.Id), item.Souvenir!.Photos.Select(p => p.Id));
        Assert.Equal(neighbour.Id, item.Souvenir.Author.Id);
    }

    [Fact]
    public async Task Filter_nearby_excludes_distant_friends()
    {
        var reader = await PersonInParisAsync("Reader");
        var neighbour = await PersonInParisAsync("Neighbour");
        var friend = await PersonInLyonAsync("Friend");
        var buddy = await PersonInLyonAsync("Buddy");
        await MakeFriendsAsync(reader, friend);
        await DoneWalkAsync(reader, buddy);
        var local = await SouvenirAsync(neighbour);
        await SouvenirAsync(friend);
        await SouvenirAsync(buddy);
        var organizer = await PersonAsync("Organizer");
        var walk = await CreateWalkAsync(organizer.Client);

        var page = await FeedOkAsync(reader, "filter=Nearby&limit=50");
        Assert.Equal([local.Id], page.Items.Where(i => i.Kind == FeedItemKind.Souvenir).Select(IdOf));

        // The automatic cards stay with « Autour de moi ».
        Assert.Contains(page.Items, i => i.Kind == FeedItemKind.NewWalk && i.Walk!.Id == walk.Id);

        // A distant friend who publishes from a walk in Paris is nearby.
        var fromParis = await SouvenirAsync(friend, walkId: await DoneWalkAsync(friend, reader));
        Assert.Equal([fromParis.Id, local.Id], await SouvenirIdsAsync(reader, "filter=Nearby"));
    }

    [Fact]
    public async Task Filter_friends_ignores_distance()
    {
        var reader = await PersonInParisAsync("Reader");
        var neighbour = await PersonInParisAsync("Neighbour");
        var farFriend = await PersonInLyonAsync("FarFriend");
        var nearFriend = await PersonInParisAsync("NearFriend");
        var buddy = await PersonInParisAsync("Buddy");
        await MakeFriendsAsync(reader, farFriend);
        await MakeFriendsAsync(nearFriend, reader);
        await DoneWalkAsync(reader, buddy);
        var fromFar = await SouvenirAsync(farFriend);
        var fromNear = await SouvenirAsync(nearFriend);
        await SouvenirAsync(neighbour);
        await SouvenirAsync(buddy);
        await DogOfAsync(neighbour, "Brioche");
        await CreateWalkAsync(neighbour.Client);

        // Only friends' souvenirs, wherever they are, and no automatic card even though a new walk and a new dog are
        // nearby.
        var page = await FeedOkAsync(reader, "filter=Friends&limit=50");
        Assert.All(page.Items, i => Assert.Equal(FeedItemKind.Souvenir, i.Kind));
        Assert.Equal([fromNear.Id, fromFar.Id], page.Items.Select(IdOf));
        Assert.Null(page.Next);

        // Unfriending takes effect on the next read.
        Assert.Equal(HttpStatusCode.NoContent, (await RemoveAsync(reader, farFriend.Id)).StatusCode);
        Assert.Equal([fromNear.Id], await SouvenirIdsAsync(reader, "filter=Friends"));
    }

    [Fact]
    public async Task Friends_only_souvenir_needs_friendship()
    {
        var reader = await PersonInParisAsync("Reader");
        var buddy = await PersonInParisAsync("Buddy");
        var friend = await PersonInLyonAsync("Friend");
        await MakeFriendsAsync(reader, friend);
        await DoneWalkAsync(reader, buddy);
        var buddysPrivate = await SouvenirAsync(buddy, audience: "Friends");
        var buddysPublic = await SouvenirAsync(buddy);
        var friendsPrivate = await SouvenirAsync(friend, audience: "Friends");

        // The buddy is also a neighbour: their « Amis seulement » souvenir reaches no filter, unlike their public one.
        foreach (var filter in new[] { "All", "Nearby", "Friends" })
        {
            Assert.DoesNotContain(buddysPrivate.Id, await SouvenirIdsAsync(reader, $"filter={filter}"));
        }

        Assert.Equal([friendsPrivate.Id, buddysPublic.Id], await SouvenirIdsAsync(reader));
        Assert.Equal([friendsPrivate.Id], await SouvenirIdsAsync(reader, "filter=Friends"));

        // Even when the reader sees it as the human of a tagged dog, it stays out of the feed of a non-friend.
        var readersDog = await DogOfAsync(reader, "Nala");
        await ShareDogAsync(reader, readersDog, buddy);
        var tagged = await SouvenirAsync(buddy, dogIds: [readersDog], audience: "Friends");
        Assert.Equal(tagged.Id, (await GetOkAsync(reader, tagged.Id)).Id);
        Assert.DoesNotContain(tagged.Id, await SouvenirIdsAsync(reader));

        // Becoming friends shows it; the author sees their own.
        await MakeFriendsAsync(buddy, reader);
        Assert.Contains(buddysPrivate.Id, await SouvenirIdsAsync(reader));
        Assert.Contains(buddysPrivate.Id, await SouvenirIdsAsync(buddy, "filter=Nearby"));
    }

    [Fact]
    public async Task Viewer_point_fallbacks()
    {
        var reader = await PersonAsync("Reader");
        var parisian = await PersonInParisAsync("Parisian");
        var villager = await PersonAsync("Villager");
        await AreaAsync(villager, SeppoisLatitude, SeppoisLongitude, "Seppois-le-Haut");
        var inParis = await SouvenirAsync(parisian);
        var inSeppois = await SouvenirAsync(villager);

        // No position, no area: the default point (Seppois-le-Haut).
        Assert.Equal([inSeppois.Id], await SouvenirIdsAsync(reader));

        // The received position wins, and is not stored.
        Assert.Equal([inParis.Id], await SouvenirIdsAsync(reader, AtParis));
        Assert.Null(await WithDbAsync(db => db.Users.Where(u => u.Id == reader.Id).Select(u => u.HomeArea).SingleAsync(Ct)));

        // Without position, the centre of the reader's area.
        await AreaInLyonAsync(reader);
        Assert.Empty(await SouvenirIdsAsync(reader));
        await AreaInParisAsync(reader);
        Assert.Equal([inParis.Id], await SouvenirIdsAsync(reader));
        Assert.Equal([inSeppois.Id], await SouvenirIdsAsync(reader, $"lat={SeppoisLatitude}&lng={SeppoisLongitude}"));

        // Both or neither, and in range; the value is never echoed.
        await AssertValidationProblemAsync(await FeedAsync(reader, "lat=48.8530123"), "lng");
        await AssertValidationProblemAsync(await FeedAsync(reader, "lng=2.3499123"), "lat");
        var outOfRange = await FeedAsync(reader, "lat=91.123456&lng=2.3499");
        await AssertValidationProblemAsync(outOfRange, "lat");
        Assert.DoesNotContain("123456", await outOfRange.Content.ReadAsStringAsync(Ct), StringComparison.Ordinal);
        await AssertValidationProblemAsync(await FeedAsync(reader, "limit=51"), "limit");
        await AssertProblemAsync(await FeedAsync(reader, "filter=Everything"), HttpStatusCode.BadRequest, "request.invalid");
    }

    [Fact]
    public async Task Hidden_content_is_excluded()
    {
        var reader = await PersonInParisAsync("Reader");
        var blocked = await PersonInParisAsync("Blocked");
        var blocker = await PersonInParisAsync("Blocker");
        var suspended = await PersonInParisAsync("Suspended");
        var neighbour = await PersonInParisAsync("Neighbour");
        await MakeFriendsAsync(reader, suspended);
        var fromBlocked = await SouvenirAsync(blocked);
        var fromBlocker = await SouvenirAsync(blocker);
        var fromSuspended = await SouvenirAsync(suspended);
        var removed = await SouvenirAsync(neighbour);
        var kept = await SouvenirAsync(neighbour);

        // Automatic cards of the same people: a new walk, a new dog with a birthday today.
        var walkOfBlocked = await CreateWalkAsync(blocked.Client);
        var walkOfBlocker = await CreateWalkAsync(blocker.Client);
        var dogOfBlocked = await DogOfAsync(blocked, "Rex");
        var dogOfBlocker = await DogOfAsync(blocker, "Oslo");
        var dogOfSuspended = await DogOfAsync(suspended, "Pluto");
        var dogOfNeighbour = await DogOfAsync(neighbour, "Brioche");
        foreach (var dog in new[] { dogOfBlocked, dogOfBlocker, dogOfSuspended, dogOfNeighbour })
        {
            await SetBirthDateAsync(dog, ParisToday.AddYears(-2));
        }

        // Before: everything is there.
        var before = await FeedOkAsync(reader, "limit=50");
        Assert.Equal(5, before.Items.Count(i => i.Kind == FeedItemKind.Souvenir));
        Assert.Equal(2, before.Items.Count(i => i.Kind == FeedItemKind.NewWalk));
        Assert.Equal(4, before.Items.Count(i => i.Kind == FeedItemKind.NewDog));
        Assert.Equal(4, before.Items.Count(i => i.Kind == FeedItemKind.DogBirthday));

        await BlockAsync(reader, blocked.Id);
        await BlockAsync(blocker, reader.Id);
        await SuspendAsync(suspended.Id);
        var reportId = await ReportOkAsync(reader, "Souvenir", removed.Id);
        Assert.Equal(HttpStatusCode.OK, (await RemoveContentAsync(reportId)).StatusCode);

        var after = await FeedOkAsync(reader, "limit=50");
        Assert.Equal([kept.Id], after.Items.Where(i => i.Kind == FeedItemKind.Souvenir).Select(IdOf));
        Assert.DoesNotContain(after.Items, i => i.Kind == FeedItemKind.NewWalk);
        Assert.Equal([dogOfNeighbour], after.Items.Where(i => i.Kind == FeedItemKind.NewDog).Select(IdOf));
        Assert.Equal([dogOfNeighbour], after.Items.Where(i => i.Kind == FeedItemKind.DogBirthday).Select(IdOf));
        Assert.Empty(await SouvenirIdsAsync(reader, "filter=Friends"));
        foreach (var hidden in new[] { fromBlocked.Id, fromBlocker.Id, fromSuspended.Id, removed.Id })
        {
            Assert.DoesNotContain(hidden, await SouvenirIdsAsync(reader, "filter=Nearby"));
        }

        // Walks keep the V1 rule outside the feed: both walks are still found by the search.
        var search = await OkAsync<List<Uzu.Api.Features.Walks.WalkSearchResult>>(
            await reader.Client.GetAsync($"/api/v1/walks?{AtParis}", Ct));
        Assert.Contains(search, w => w.Id == walkOfBlocked.Id);
        Assert.Contains(search, w => w.Id == walkOfBlocker.Id);

        // A dog shared with a visible human stays, through that human; one all of whose humans are hidden does not.
        await ShareDogAsync(blocker, dogOfBlocker, neighbour);
        var shared = await FeedOkAsync(reader, "limit=50");
        Assert.Contains(shared.Items, i => i.Kind == FeedItemKind.NewDog && IdOf(i) == dogOfBlocker);
        Assert.Contains(shared.Items, i => i.Kind == FeedItemKind.DogBirthday && IdOf(i) == dogOfBlocker);
        Assert.DoesNotContain(shared.Items, i => i.Kind != FeedItemKind.Souvenir && IdOf(i) == dogOfBlocked);

        // Unblocking and reinstating bring everything back.
        await UnblockAsync(reader, blocked.Id);
        await UnblockAsync(blocker, reader.Id);
        await SuspendAsync(suspended.Id, suspended: false);
        var restored = await SouvenirIdsAsync(reader);
        Assert.Contains(fromBlocked.Id, restored);
        Assert.Contains(fromBlocker.Id, restored);
        Assert.Contains(fromSuspended.Id, restored);
        Assert.DoesNotContain(removed.Id, restored);
    }
}
