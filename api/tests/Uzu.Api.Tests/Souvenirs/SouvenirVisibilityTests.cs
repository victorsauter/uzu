using System.Net;
using Uzu.Api.Features.Souvenirs;
using Uzu.Api.Tests.Infrastructure;

namespace Uzu.Api.Tests.Souvenirs;

/// <summary>
/// V2 spec §4.7 "Who sees a souvenir", §4.3 (removal), §4.4 (blocking), §4.16 (suspension): an invisible souvenir is
/// 404 <c>souvenir.not_found</c>, exactly like an unknown one, and absent from every list and gallery.
/// </summary>
public sealed class SouvenirVisibilityTests(ApiFixture fixture) : SouvenirTestBase(fixture)
{
    [Fact]
    public async Task Hidden_souvenirs_are_not_listed()
    {
        var alice = await PersonAsync("Alice");
        var bob = await PersonAsync("Bob");
        var dave = await PersonAsync("Dave");
        var shared = await DogOfAsync(dave, "Nala");
        await ShareDogAsync(dave, shared, alice);
        var souvenir = await SouvenirAsync(alice, dogIds: [shared]);
        var davesOwn = await SouvenirAsync(dave, dogIds: [shared]);
        Assert.Equal([souvenir.Id], await UserSouvenirIdsAsync(bob, alice.Id));

        // A block in each direction hides the souvenir from the other, like an unknown one; the shared dog stays
        // visible through Dave, without Alice's souvenir.
        foreach (var (blocker, blocked) in new[] { (bob, alice), (alice, bob) })
        {
            await BlockAsync(blocker, blocked.Id);
            await AssertSouvenirNotFoundAsync(bob, souvenir.Id);
            await AssertProblemAsync(await UserSouvenirsAsync(bob, alice.Id), HttpStatusCode.NotFound, "user.not_found");
            await AssertProblemAsync(await UserGalleryAsync(bob, alice.Id), HttpStatusCode.NotFound, "user.not_found");
            Assert.Equal([davesOwn.Id], await DogSouvenirIdsAsync(bob, shared));
            Assert.Equal(davesOwn.Photos.Select(p => p.Id), await DogGalleryIdsAsync(bob, shared));
            await AssertProblemAsync(await ReportAsync(bob, "Souvenir", souvenir.Id), HttpStatusCode.NotFound, "souvenir.not_found");
            await AssertProblemAsync(await ReportAsync(bob, "Photo", souvenir.Photos[0].Id), HttpStatusCode.NotFound, "photo.not_found");
            await UnblockAsync(blocker, blocked.Id);
            Assert.Equal(souvenir.Id, (await GetOkAsync(bob, souvenir.Id)).Id);
        }

        // A dog all of whose humans are hidden: unknown, its souvenirs and gallery too.
        var alicesDog = await DogOfAsync(alice, "Oslo");
        await SouvenirAsync(alice, dogIds: [alicesDog]);
        await BlockAsync(bob, alice.Id);
        await AssertProblemAsync(await DogSouvenirsAsync(bob, alicesDog), HttpStatusCode.NotFound, "dog.not_found");
        await AssertProblemAsync(await DogGalleryAsync(bob, alicesDog), HttpStatusCode.NotFound, "dog.not_found");
        await UnblockAsync(bob, alice.Id);

        // A removed souvenir is hidden at once from everyone, its author included.
        var reportId = await ReportOkAsync(bob, "Souvenir", souvenir.Id);
        Assert.Equal(HttpStatusCode.OK, (await RemoveContentAsync(reportId)).StatusCode);
        await AssertSouvenirNotFoundAsync(bob, souvenir.Id);
        await AssertSouvenirNotFoundAsync(alice, souvenir.Id);
        Assert.DoesNotContain(souvenir.Id, await UserSouvenirIdsAsync(alice, alice.Id));
        Assert.Equal([davesOwn.Id], await DogSouvenirIdsAsync(dave, shared));
        Assert.DoesNotContain(souvenir.Photos[0].Id, await UserGalleryIdsAsync(bob, alice.Id));
    }

    [Fact]
    public async Task Friends_only_visibility()
    {
        var alice = await PersonAsync("Alice");
        var bob = await PersonAsync("Bob");
        var carol = await PersonAsync("Carol");
        var dave = await PersonAsync("Dave");
        await MakeFriendsAsync(alice, bob);
        var shared = await DogOfAsync(alice, "Oslo");
        await ShareDogAsync(alice, shared, dave);
        var souvenir = await SouvenirAsync(alice, dogIds: [shared], audience: "Friends");

        // The author, a friend, and the humans of the tagged dog (not friends) see it everywhere.
        foreach (var reader in new[] { alice, bob, dave })
        {
            Assert.Equal(SouvenirAudience.Friends, (await GetOkAsync(reader, souvenir.Id)).Audience);
            Assert.Equal([souvenir.Id], await UserSouvenirIdsAsync(reader, alice.Id));
            Assert.Equal([souvenir.Id], await DogSouvenirIdsAsync(reader, shared));
        }

        // Anyone else: 404, absent from lists, not reportable.
        await AssertSouvenirNotFoundAsync(carol, souvenir.Id);
        Assert.Empty(await UserSouvenirIdsAsync(carol, alice.Id));
        Assert.Empty(await DogSouvenirIdsAsync(carol, shared));
        await AssertProblemAsync(await ReportAsync(carol, "Souvenir", souvenir.Id), HttpStatusCode.NotFound, "souvenir.not_found");
        Assert.Equal(HttpStatusCode.Created, (await ReportAsync(dave, "Souvenir", souvenir.Id)).StatusCode);

        // A friend hidden by a block no longer sees it (the block also ends the friendship).
        await BlockAsync(bob, alice.Id);
        await AssertSouvenirNotFoundAsync(bob, souvenir.Id);
    }

    [Fact]
    public async Task Unfriend_hides_friends_only()
    {
        var alice = await PersonAsync("Alice");
        var bob = await PersonAsync("Bob");
        await MakeFriendsAsync(alice, bob);
        var friendsOnly = await SouvenirAsync(alice, audience: "Friends");
        var everyone = await SouvenirAsync(alice);
        Assert.Equal([everyone.Id, friendsOnly.Id], await UserSouvenirIdsAsync(bob, alice.Id));

        Assert.Equal(HttpStatusCode.NoContent, (await RemoveAsync(bob, alice.Id)).StatusCode);
        await AssertSouvenirNotFoundAsync(bob, friendsOnly.Id);
        Assert.Equal([everyone.Id], await UserSouvenirIdsAsync(bob, alice.Id));

        await MakeFriendsAsync(bob, alice);
        Assert.Equal(friendsOnly.Id, (await GetOkAsync(bob, friendsOnly.Id)).Id);
        Assert.Equal([everyone.Id, friendsOnly.Id], await UserSouvenirIdsAsync(bob, alice.Id));
    }

    [Fact]
    public async Task Suspension_hides_and_restores()
    {
        var alice = await PersonAsync("Alice");
        var bob = await PersonAsync("Bob");
        var dog = await DogOfAsync(alice, "Oslo");
        var souvenir = await SouvenirAsync(alice, photos: 2, dogIds: [dog]);
        var photos = souvenir.Photos.Select(p => p.Id).ToList();

        await SuspendAsync(alice.Id);

        // Hidden from everyone (her profile stays visible, as in V1), nothing deleted.
        await AssertSouvenirNotFoundAsync(bob, souvenir.Id);
        Assert.Empty(await UserSouvenirIdsAsync(bob, alice.Id));
        Assert.Empty(await UserGalleryIdsAsync(bob, alice.Id));
        Assert.Empty(await DogSouvenirIdsAsync(bob, dog));
        Assert.Empty(await DogGalleryIdsAsync(bob, dog));
        await AssertProblemAsync(await ReportAsync(bob, "Souvenir", souvenir.Id), HttpStatusCode.NotFound, "souvenir.not_found");
        Assert.All(souvenir.Photos, p => Assert.True(File.Exists(StoredPath(p.Url))));

        // Everything comes back on reinstatement.
        await SuspendAsync(alice.Id, suspended: false);
        Assert.Equal(souvenir.Id, (await GetOkAsync(bob, souvenir.Id)).Id);
        Assert.Equal([souvenir.Id], await UserSouvenirIdsAsync(bob, alice.Id));
        Assert.Equal(photos, await UserGalleryIdsAsync(bob, alice.Id));
        Assert.Equal(photos, await DogGalleryIdsAsync(bob, dog));
    }

    [Fact]
    public async Task Souvenir_and_photo_reports_remove_and_restore()
    {
        var alice = await PersonAsync("Alice");
        var bob = await PersonAsync("Bob");
        var souvenir = await SouvenirAsync(alice, photos: 2, text: "Texte signalé");
        var (first, second) = (souvenir.Photos[0], souvenir.Photos[1]);

        // Reporting a souvenir: the copy is the text and the file names; one's own: 409.
        await AssertProblemAsync(await ReportAsync(alice, "Souvenir", souvenir.Id), HttpStatusCode.Conflict, "report.self");
        var reportId = await ReportOkAsync(bob, "Souvenir", souvenir.Id);
        var report = await AdminReportAsync(reportId);
        Assert.Equal(alice.Id, report.TargetUser!.Id);
        Assert.StartsWith("Texte signalé\n", report.ContentSnapshot);
        Assert.Contains(first.Url.Split('/')[^1], report.ContentSnapshot);
        Assert.Equal(2, report.Content!.Photos.Count);

        // Removal hides it from every reader at once; restoring brings it back.
        Assert.Equal(HttpStatusCode.OK, (await RemoveContentAsync(reportId)).StatusCode);
        await AssertSouvenirNotFoundAsync(bob, souvenir.Id);
        Assert.Empty(await UserGalleryIdsAsync(bob, alice.Id));
        Assert.Equal(HttpStatusCode.OK, (await RestoreContentAsync(reportId)).StatusCode);
        Assert.Equal(souvenir.Id, (await GetOkAsync(bob, souvenir.Id)).Id);

        // Reporting one photo; a draft is not published, so it cannot be reported.
        var draft = await DraftAsync(alice);
        await AssertProblemAsync(await ReportAsync(bob, "Photo", draft.Id), HttpStatusCode.NotFound, "photo.not_found");
        var photoReport = await ReportOkAsync(bob, "Photo", first.Id);
        Assert.Equal(HttpStatusCode.OK, (await RemoveContentAsync(photoReport)).StatusCode);

        // The removed photo leaves the souvenir and the gallery; the souvenir stays, and the photo can no longer be
        // targeted by its author (it no longer counts either: the other one is now the last).
        Assert.Equal([second.Id], (await GetOkAsync(bob, souvenir.Id)).Photos.Select(p => p.Id));
        Assert.Equal([second.Id], await UserGalleryIdsAsync(bob, alice.Id));
        await AssertProblemAsync(await DeletePhotoAsync(alice, souvenir.Id, first.Id), HttpStatusCode.NotFound, "photo.not_found");
        await AssertProblemAsync(await DeletePhotoAsync(alice, souvenir.Id, second.Id), HttpStatusCode.Conflict, "souvenir.last_photo");
        Assert.Equal(HttpStatusCode.OK, (await RestoreContentAsync(photoReport)).StatusCode);
        Assert.Equal([first.Id, second.Id], (await GetOkAsync(bob, souvenir.Id)).Photos.Select(p => p.Id));
    }
}
