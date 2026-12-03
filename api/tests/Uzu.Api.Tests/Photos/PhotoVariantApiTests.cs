using System.Net;
using System.Net.Http.Json;
using Uzu.Api.Features.Dogs;
using Uzu.Api.Features.Feed;
using Uzu.Api.Features.Photos;
using Uzu.Api.Features.Search;
using Uzu.Api.Features.Users;
using Uzu.Api.Tests.Feed;
using Uzu.Api.Tests.Infrastructure;
using Microsoft.EntityFrameworkCore;

namespace Uzu.Api.Tests.Photos;

/// <summary>
/// The small variants and placeholders in the responses: every DTO that carries an avatar, a cover, a dog photo or a
/// gallery photo also carries its small variant (served as WebP) and its placeholder; photos stored before the variants
/// answer null; account deletion erases the variants with the originals.
/// </summary>
public sealed class PhotoVariantApiTests(ApiFixture fixture) : FeedTestBase(fixture)
{
    private const string VariantUrl = "^/photos/[0-9a-f]{32}\\.webp$";

    private static async Task<T> PutPhotoAsync<T>(HttpClient client, string url)
    {
        var response = await client.PutAsync(url, PhotoDraftTests.PhotoContent(TestImages.JpegWithMetadata(1, 400, 300)), Ct);
        Assert.True(response.StatusCode == HttpStatusCode.OK, await response.Content.ReadAsStringAsync(Ct));
        return (await response.Content.ReadFromJsonAsync<T>(Json, Ct))!;
    }

    private async Task AssertVariantAsync(string? url, string? placeholder)
    {
        Assert.Matches(VariantUrl, url);
        var served = await CreateClient().GetAsync(url, Ct);
        Assert.Equal(HttpStatusCode.OK, served.StatusCode);
        Assert.Equal("image/webp", served.Content.Headers.ContentType?.MediaType);
        Assert.NotNull(placeholder);
        Assert.InRange(Convert.FromBase64String(placeholder).Length, 5, 25);
    }

    [Fact]
    public async Task Avatar_cover_and_dog_photo_carry_their_variant_and_placeholder_everywhere()
    {
        var alice = await PersonInParisAsync("Alice");
        var bob = await PersonInParisAsync("Bob");
        var dogId = await DogOfAsync(alice, "Brioche");

        var avatar = await PutPhotoAsync<MeResponse>(alice.Client, "/api/v1/me/photo");
        var cover = await PutPhotoAsync<MeResponse>(alice.Client, "/api/v1/me/cover");
        var dog = await PutPhotoAsync<DogResponse>(alice.Client, $"/api/v1/dogs/{dogId}/photo");

        await AssertVariantAsync(avatar.PhotoThumbnailUrl, avatar.PhotoPlaceholder);
        await AssertVariantAsync(cover.CoverThumbnailUrl, cover.CoverPlaceholder);
        await AssertVariantAsync(dog.PhotoThumbnailUrl, dog.PhotoPlaceholder);
        var (photo, photoPlaceholder) = (avatar.PhotoThumbnailUrl, avatar.PhotoPlaceholder);
        var (coverPhoto, coverPlaceholder) = (cover.CoverThumbnailUrl, cover.CoverPlaceholder);
        var (dogPhoto, dogPlaceholder) = (dog.PhotoThumbnailUrl, dog.PhotoPlaceholder);

        // Own profile and public profile.
        var me = (await alice.Client.GetFromJsonAsync<MeResponse>("/api/v1/me", Json, Ct))!;
        Assert.Equal((photo, photoPlaceholder, coverPhoto, coverPlaceholder), (me.PhotoThumbnailUrl, me.PhotoPlaceholder, me.CoverThumbnailUrl, me.CoverPlaceholder));
        var profile = (await bob.Client.GetFromJsonAsync<PublicUserResponse>($"/api/v1/users/{alice.Id}", Json, Ct))!;
        Assert.Equal((photo, photoPlaceholder, coverPhoto, coverPlaceholder), (profile.PhotoThumbnailUrl, profile.PhotoPlaceholder, profile.CoverThumbnailUrl, profile.CoverPlaceholder));

        // The dog, and its members (a user summary).
        var detail = (await bob.Client.GetFromJsonAsync<DogResponse>($"/api/v1/dogs/{dogId}", Json, Ct))!;
        Assert.Equal((dogPhoto, dogPlaceholder), (detail.PhotoThumbnailUrl, detail.PhotoPlaceholder));
        var member = Assert.Single(detail.Members).User;
        Assert.Equal((photo, photoPlaceholder), (member.PhotoThumbnailUrl, member.PhotoPlaceholder));

        // Search: the member.
        var search = (await bob.Client.GetFromJsonAsync<SearchResponse>("/api/v1/search?q=alice", Json, Ct))!;
        var found = Assert.Single(search.Members);
        Assert.Equal((photo, photoPlaceholder), (found.PhotoThumbnailUrl, found.PhotoPlaceholder));

        // Feed: the new dog and birthday cards (read in the feed's own command), and a souvenir with its photo, author and tag.
        await SetBirthDateAsync(dogId, ParisToday.AddYears(-2));
        var souvenir = await SouvenirAsync(alice, photos: 1, dogIds: [dogId]);
        var feed = await FeedOkAsync(bob, AtParis);
        var dogCards = feed.Items.Where(i => i.Kind is FeedItemKind.NewDog or FeedItemKind.DogBirthday).Select(i => i.Dog!).ToList();
        Assert.Equal(2, dogCards.Count);
        Assert.All(dogCards, d => Assert.Equal((dogPhoto, dogPlaceholder), (d.PhotoThumbnailUrl, d.PhotoPlaceholder)));
        var card = feed.Items.Single(i => i.Kind == FeedItemKind.Souvenir).Souvenir!;
        var gallery = Assert.Single(souvenir.Photos);
        await AssertVariantAsync(gallery.SmallThumbnailUrl, gallery.Placeholder);
        Assert.Equal((gallery.SmallThumbnailUrl, gallery.Placeholder), (card.Photos[0].SmallThumbnailUrl, card.Photos[0].Placeholder));
        Assert.Equal((photo, photoPlaceholder), (card.Author.PhotoThumbnailUrl, card.Author.PhotoPlaceholder));
        Assert.Equal((dogPhoto, dogPlaceholder), (card.Dogs[0].PhotoThumbnailUrl, card.Dogs[0].PhotoPlaceholder));
        var souvenirDetail = await GetOkAsync(bob, souvenir.Id);
        Assert.Equal((dogPhoto, dogPlaceholder), (souvenirDetail.Dogs[0].PhotoThumbnailUrl, souvenirDetail.Dogs[0].PhotoPlaceholder));
    }

    [Fact]
    public async Task Photos_stored_before_the_variants_answer_null_variant_and_placeholder()
    {
        var alice = await PersonInParisAsync("Alice");
        var bob = await PersonInParisAsync("Bob");
        var dogId = await DogOfAsync(alice, "Brioche");
        var souvenir = await SouvenirAsync(alice, photos: 1);

        // As the rows were before the migration: originals (and thumbnails) only.
        await WithDbAsync(async db =>
        {
            await db.Users.Where(u => u.Id == alice.Id).ExecuteUpdateAsync(
                s => s.SetProperty(u => u.PhotoFileName, "0123456789abcdef0123456789abcdef.jpg").SetProperty(u => u.CoverPhotoFileName, "1123456789abcdef0123456789abcdef.jpg"),
                Ct);
            await db.Dogs.Where(d => d.Id == dogId).ExecuteUpdateAsync(s => s.SetProperty(d => d.PhotoFileName, "2123456789abcdef0123456789abcdef.jpg"), Ct);
            await db.Photos.ExecuteUpdateAsync(s => s.SetProperty(p => p.SmallThumbnailFileName, (string?)null).SetProperty(p => p.Placeholder, (string?)null), Ct);
        });

        var me = (await alice.Client.GetFromJsonAsync<MeResponse>("/api/v1/me", Json, Ct))!;
        Assert.NotNull(me.PhotoUrl);
        Assert.NotNull(me.CoverUrl);
        Assert.Equal((null, null, null, null), (me.PhotoThumbnailUrl, me.PhotoPlaceholder, me.CoverThumbnailUrl, me.CoverPlaceholder));
        var profile = (await bob.Client.GetFromJsonAsync<PublicUserResponse>($"/api/v1/users/{alice.Id}", Json, Ct))!;
        Assert.Equal((null, null, null, null), (profile.PhotoThumbnailUrl, profile.PhotoPlaceholder, profile.CoverThumbnailUrl, profile.CoverPlaceholder));
        var dog = (await bob.Client.GetFromJsonAsync<DogResponse>($"/api/v1/dogs/{dogId}", Json, Ct))!;
        Assert.NotNull(dog.PhotoUrl);
        Assert.Equal((null, null), (dog.PhotoThumbnailUrl, dog.PhotoPlaceholder));
        Assert.Equal((null, null), (dog.Members[0].User.PhotoThumbnailUrl, dog.Members[0].User.PhotoPlaceholder));
        var photo = Assert.Single((await GetOkAsync(bob, souvenir.Id)).Photos);
        Assert.NotNull(photo.ThumbnailUrl);
        Assert.Equal((null, null), (photo.SmallThumbnailUrl, photo.Placeholder));
        var card = (await FeedOkAsync(bob, AtParis)).Items.Single(i => i.Kind == FeedItemKind.Souvenir).Souvenir!;
        Assert.Equal((null, null), (card.Photos[0].SmallThumbnailUrl, card.Photos[0].Placeholder));
        Assert.Equal((null, null), (card.Author.PhotoThumbnailUrl, card.Author.PhotoPlaceholder));
    }

    [Fact]
    public async Task Account_deletion_erases_every_variant_with_the_originals()
    {
        var alice = await PersonInParisAsync("Alice");
        var dogId = await DogOfAsync(alice, "Brioche");
        var avatar = await PutPhotoAsync<MeResponse>(alice.Client, "/api/v1/me/photo");
        var cover = await PutPhotoAsync<MeResponse>(alice.Client, "/api/v1/me/cover");
        var dog = await PutPhotoAsync<DogResponse>(alice.Client, $"/api/v1/dogs/{dogId}/photo");
        var draft = await PhotoDraftTests.UploadDraftAsync(alice.Client);
        var souvenir = await SouvenirAsync(alice, photos: 1);
        var stored = new[]
        {
            avatar.PhotoUrl!, avatar.PhotoThumbnailUrl!, cover.CoverUrl!, cover.CoverThumbnailUrl!, dog.PhotoUrl!, dog.PhotoThumbnailUrl!,
            draft.Url, draft.ThumbnailUrl, draft.SmallThumbnailUrl!,
            souvenir.Photos[0].Url, souvenir.Photos[0].ThumbnailUrl, souvenir.Photos[0].SmallThumbnailUrl!,
        }.Select(u => Path.Combine(Factory.PhotoPath, u.Split('/')[^1])).ToList();
        Assert.Equal(stored.Order(), Directory.GetFiles(Factory.PhotoPath).Order());

        Assert.Equal(HttpStatusCode.NoContent, (await alice.Client.DeleteAsync("/api/v1/me", Ct)).StatusCode);

        Assert.Empty(Directory.GetFiles(Factory.PhotoPath));
    }

    [Fact]
    public async Task A_photo_row_lists_its_small_thumbnail_among_its_files()
    {
        var alice = await PersonInParisAsync("Alice");
        var draft = await PhotoDraftTests.UploadDraftAsync(alice.Client);

        var names = await WithDbAsync(db => db.Photos.Where(p => p.Id == draft.Id).FileNamesAsync(Ct));

        Assert.Equal(new[] { draft.Url, draft.ThumbnailUrl, draft.SmallThumbnailUrl! }.Select(u => u.Split('/')[^1]).Order(), names.Order());
    }
}
