using System.Net;
using Uzu.Api.Features.Souvenirs;
using Uzu.Api.Tests.Infrastructure;

namespace Uzu.Api.Tests.Souvenirs;

/// <summary>V2 spec §4.1, ADR 0046: galleries are derived from the souvenirs visible to the reader; cursor pagination.</summary>
public sealed class GalleryTests(ApiFixture fixture) : SouvenirTestBase(fixture)
{
    [Fact]
    public async Task Friends_only_photos_are_not_in_public_galleries()
    {
        var alice = await PersonAsync("Alice");
        var bob = await PersonAsync("Bob");
        var carol = await PersonAsync("Carol");
        await MakeFriendsAsync(alice, bob);
        var dog = await DogOfAsync(alice, "Oslo");
        var everyone = await SouvenirAsync(alice, dogIds: [dog]);
        var friendsOnly = await SouvenirAsync(alice, photos: 2, dogIds: [dog], audience: "Friends");
        var all = friendsOnly.Photos.Concat(everyone.Photos).Select(p => p.Id).ToList();
        var publicOnly = everyone.Photos.Select(p => p.Id).ToList();

        Assert.Equal(publicOnly, await UserGalleryIdsAsync(carol, alice.Id));
        Assert.Equal(publicOnly, await DogGalleryIdsAsync(carol, dog));
        await AssertProblemAsync(await ReportAsync(carol, "Photo", friendsOnly.Photos[0].Id), HttpStatusCode.NotFound, "photo.not_found");
        foreach (var reader in new[] { alice, bob })
        {
            Assert.Equal(all, await UserGalleryIdsAsync(reader, alice.Id));
            Assert.Equal(all, await DogGalleryIdsAsync(reader, dog));
        }

        // Each item names its souvenir.
        var page = await OkAsync<GalleryPageResponse>(await UserGalleryAsync(bob, alice.Id));
        Assert.Equal([friendsOnly.Id, friendsOnly.Id, everyone.Id], page.Items.Select(i => i.SouvenirId));
        Assert.Equal(friendsOnly.Photos[0], page.Items[0].Photo);
        Assert.Null(page.Next);
    }

    [Fact]
    public async Task Dog_gallery_is_derived()
    {
        var alice = await PersonAsync("Alice");
        var bob = await PersonAsync("Bob");
        var shared = await DogOfAsync(alice, "Oslo");
        await ShareDogAsync(alice, shared, bob);
        var bobsDog = await DogOfAsync(bob, "Rex");

        var first = await SouvenirAsync(alice, photos: 2, dogIds: [shared]);
        var second = await SouvenirAsync(bob, dogIds: [shared, bobsDog]);
        var untagged = await SouvenirAsync(bob, dogIds: [bobsDog]);

        // The photos of the souvenirs that tag the dog, newest souvenir first, each in its order.
        var expected = second.Photos.Concat(first.Photos).Select(p => p.Id).ToList();
        Assert.Equal(expected, await DogGalleryIdsAsync(alice, shared));
        Assert.DoesNotContain(untagged.Photos[0].Id, await DogGalleryIdsAsync(alice, shared));
        Assert.Equal([second.Id, first.Id], await DogSouvenirIdsAsync(alice, shared));

        // Untagging takes the photos out; a person's gallery is their own souvenirs only.
        Assert.Equal(HttpStatusCode.NoContent, (await UntagAsync(alice, first.Id, shared)).StatusCode);
        Assert.Equal(second.Photos.Select(p => p.Id), await DogGalleryIdsAsync(alice, shared));
        Assert.Equal(first.Photos.Select(p => p.Id), await UserGalleryIdsAsync(bob, alice.Id));

        // A photo removed by an administrator is left out.
        var reportId = await ReportOkAsync(alice, "Photo", second.Photos[0].Id);
        Assert.Equal(HttpStatusCode.OK, (await RemoveContentAsync(reportId)).StatusCode);
        Assert.Empty(await DogGalleryIdsAsync(alice, shared));
        Assert.Equal(untagged.Photos.Select(p => p.Id), await UserGalleryIdsAsync(alice, bob.Id));

        await AssertProblemAsync(await DogGalleryAsync(alice, Guid.NewGuid()), HttpStatusCode.NotFound, "dog.not_found");
        await AssertProblemAsync(await UserGalleryAsync(alice, Guid.NewGuid()), HttpStatusCode.NotFound, "user.not_found");
    }

    [Fact]
    public async Task Lists_are_paged_with_an_opaque_cursor()
    {
        var alice = await PersonAsync("Alice");
        var bob = await PersonAsync("Bob");
        var dog = await DogOfAsync(alice, "Oslo");
        var souvenirs = new List<SouvenirResponse>();
        for (var i = 0; i < 3; i++)
        {
            souvenirs.Add(await SouvenirAsync(alice, photos: 2, dogIds: [dog]));
        }

        // Souvenirs: newest first, two then one, no duplicate or gap.
        var newestFirst = souvenirs.Select(s => s.Id).Reverse().ToList();
        var page1 = await OkAsync<SouvenirPageResponse>(await UserSouvenirsAsync(bob, alice.Id, "?limit=2"));
        Assert.NotNull(page1.Next);
        var page2 = await OkAsync<SouvenirPageResponse>(await UserSouvenirsAsync(bob, alice.Id, $"?limit=2&before={page1.Next}"));
        Assert.Null(page2.Next);
        Assert.Equal(newestFirst, page1.Items.Concat(page2.Items).Select(s => s.Id));

        // Gallery: the cursor can stop in the middle of a souvenir's photos.
        var allPhotos = souvenirs.AsEnumerable().Reverse().SelectMany(s => s.Photos).Select(p => p.Id).ToList();
        var collected = new List<Guid>();
        string? next = null;
        var pages = 0;
        do
        {
            var query = next is null ? "?limit=4" : $"?limit=4&before={next}";
            var page = await OkAsync<GalleryPageResponse>(await DogGalleryAsync(bob, dog, query));
            collected.AddRange(page.Items.Select(i => i.Photo.Id));
            next = page.Next;
            pages++;
        }
        while (next is not null);
        Assert.Equal(2, pages);
        Assert.Equal(allPhotos, collected);

        // A malformed cursor, or one from another list: 400 request.invalid. A limit out of range: 400.
        var galleryCursor = (await OkAsync<GalleryPageResponse>(await UserGalleryAsync(bob, alice.Id, "?limit=1"))).Next;
        await AssertProblemAsync(await UserSouvenirsAsync(bob, alice.Id, "?before=nope"), HttpStatusCode.BadRequest, "request.invalid");
        await AssertProblemAsync(await DogGalleryAsync(bob, dog, $"?before={galleryCursor}"), HttpStatusCode.BadRequest, "request.invalid");
        await AssertProblemAsync(await DogSouvenirsAsync(bob, dog, $"?before={page1.Next}"), HttpStatusCode.BadRequest, "request.invalid");
        await AssertProblemAsync(await UserGalleryAsync(bob, alice.Id, $"?before={page1.Next}"), HttpStatusCode.BadRequest, "request.invalid");
        await AssertValidationProblemAsync(await UserSouvenirsAsync(bob, alice.Id, "?limit=101"), "limit");
    }
}
