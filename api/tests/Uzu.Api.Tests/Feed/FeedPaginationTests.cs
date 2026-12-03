using System.Net;
using Uzu.Api.Common;
using Uzu.Api.Features.Feed;
using Uzu.Api.Features.Souvenirs;
using Uzu.Api.Tests.Infrastructure;

namespace Uzu.Api.Tests.Feed;

/// <summary>V2 spec §1, §4.8: one stream ordered by (<c>occurredAt</c>, <c>kind</c>, <c>id</c>), paged with an opaque cursor.</summary>
public sealed class FeedPaginationTests(ApiFixture fixture) : FeedTestBase(fixture)
{
    [Fact]
    public async Task Cursor_is_stable()
    {
        var reader = await PersonInParisAsync("Reader");
        var neighbour = await PersonInParisAsync("Neighbour");
        var organizer = await PersonAsync("Organizer");

        // Every kind, with ties on the instant inside a kind and across kinds.
        var tie = TruncateToSecond(DateTimeOffset.UtcNow.AddHours(-1));
        var souvenirs = new List<Guid>();
        for (var i = 0; i < 3; i++)
        {
            souvenirs.Add((await SouvenirAsync(neighbour)).Id);
        }

        var walks = new[] { (await CreateWalkAsync(organizer.Client)).Id, (await CreateWalkAsync(organizer.Client)).Id };
        var dogs = new[] { await DogOfAsync(neighbour, "A"), await DogOfAsync(neighbour, "B"), await DogOfAsync(neighbour, "C") };
        foreach (var id in souvenirs)
        {
            await SetSouvenirCreatedAtAsync(id, tie);
        }

        await SetSouvenirCreatedAtAsync(souvenirs[0], tie.AddMinutes(-1));
        foreach (var id in walks)
        {
            await SetWalkCreatedAtAsync(id, tie);
        }

        foreach (var id in dogs)
        {
            await SetDogCreatedAtAsync(id, tie);
        }

        await SetBirthDateAsync(dogs[0], ParisToday.AddYears(-1));
        await SetBirthDateAsync(dogs[1], ParisToday.AddYears(-5));

        // One page holds everything, in the stream order: newest first, then the highest kind, then the highest id
        // (PostgreSQL's uuid order).
        var all = (await FeedOkAsync(reader, "limit=50")).Items.Select(Key).ToList();
        Assert.Equal(10, all.Count);
        Assert.Equal(all.Order().ToList(), all);
        Assert.Equal(all.Count, all.Distinct().Count());
        Assert.Equal(
            [FeedItemKind.NewDog, FeedItemKind.NewDog, FeedItemKind.NewDog, FeedItemKind.NewWalk, FeedItemKind.NewWalk,
             FeedItemKind.Souvenir, FeedItemKind.Souvenir, FeedItemKind.Souvenir],
            all.Where(k => k.Kind != FeedItemKind.DogBirthday && k.At >= tie.AddMinutes(-1)).Select(k => k.Kind));

        // Any page size gives the same stream, with no duplicate and no gap, across kinds and ties.
        foreach (var limit in new[] { 1, 2, 3, 4, 9 })
        {
            Assert.Equal(all, await ReadAllAsync(reader, limit));
        }

        // New items arriving between two pages appear at the top only: the rest of the stream is unchanged.
        var first = await FeedOkAsync(reader, "limit=4");
        Assert.Equal(all.Take(4), first.Items.Select(Key));
        await SouvenirAsync(neighbour);
        await CreateWalkAsync(organizer.Client);
        await DogOfAsync(neighbour, "D");
        var rest = await ReadAllAsync(reader, 3, first.Next);
        Assert.Equal(all.Skip(4), rest);
        Assert.Equal(13, (await FeedOkAsync(reader, "limit=50")).Items.Count);
    }

    [Fact]
    public async Task Invalid_cursor()
    {
        var reader = await PersonInParisAsync("Reader");
        var neighbour = await PersonInParisAsync("Neighbour");
        await SouvenirAsync(neighbour);
        await SouvenirAsync(neighbour);
        var valid = (await FeedOkAsync(reader, "limit=1")).Next;
        Assert.NotNull(valid);
        Assert.Single((await FeedOkAsync(reader, $"limit=1&before={valid}")).Items);

        var fromAnotherList = (await OkAsync<SouvenirPageResponse>(await UserSouvenirsAsync(reader, neighbour.Id, "?limit=1"))).Next;
        var position = new CursorPosition(DateTimeOffset.UtcNow, Guid.NewGuid());
        foreach (var cursor in new[]
        {
            "not-a-cursor",
            "%%%",
            fromAnotherList!,
            PageCursor.Encode("feed", position),
            PageCursor.Encode("feed", position, 99),
            PageCursor.Encode("feed", position, -1),
            valid + "x",
        })
        {
            await AssertProblemAsync(await FeedAsync(reader, $"before={Uri.EscapeDataString(cursor)}"), HttpStatusCode.BadRequest, "request.invalid");
        }
    }

    private static FeedKey Key(FeedItemResponse item) => new(item.OccurredAt, item.Kind, IdOf(item));

    /// <summary>Follows <c>next</c> until the end, starting after <paramref name="before"/>.</summary>
    private static async Task<List<FeedKey>> ReadAllAsync(Person reader, int limit, string? before = null)
    {
        var keys = new List<FeedKey>();
        do
        {
            var query = before is null ? $"limit={limit}" : $"limit={limit}&before={Uri.EscapeDataString(before)}";
            var page = await FeedOkAsync(reader, query);
            Assert.True(page.Items.Count <= limit);
            Assert.True(page.Next is null || page.Items.Count == limit);
            keys.AddRange(page.Items.Select(Key));
            before = page.Next;
        }
        while (before is not null);

        return keys;
    }
}
