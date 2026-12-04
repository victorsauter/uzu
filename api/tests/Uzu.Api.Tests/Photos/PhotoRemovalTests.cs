using System.Net;
using System.Net.Http.Json;
using Uzu.Api.Features.Dogs;
using Uzu.Api.Features.Users;
using Uzu.Api.Tests.Infrastructure;
using Microsoft.EntityFrameworkCore;

namespace Uzu.Api.Tests.Photos;

/// <summary>
/// Spec V2 §4.1 and §4.16, ADR 0046: deleting a single photo (draft, avatar, dog photo), the removed profile cover (ADR 0069),
/// and what account deletion erases.
/// </summary>
public sealed class PhotoRemovalTests(ApiFixture fixture) : ApiTestBase(fixture)
{
    private string StoredPath(string url) => Path.Combine(Factory.PhotoPath, url.Split('/')[^1]);

    private static async Task<MeResponse> PutAsync(HttpClient client, string url, byte[]? image = null)
    {
        var response = await client.PutAsync(url, PhotoDraftTests.PhotoContent(image ?? TestImages.Jpeg()), Ct);
        Assert.True(response.StatusCode == HttpStatusCode.OK, await response.Content.ReadAsStringAsync(Ct));
        return (await response.Content.ReadFromJsonAsync<MeResponse>(Json, Ct))!;
    }

    [Fact]
    public async Task Draft_is_deleted_by_its_uploader_with_its_files()
    {
        var (client, _) = await SignedInAsync();
        var photo = await PhotoDraftTests.UploadDraftAsync(client);

        var response = await client.DeleteAsync($"/api/v1/photos/{photo.Id}", Ct);

        Assert.Equal(HttpStatusCode.NoContent, response.StatusCode);
        Assert.Equal(0, await WithDbAsync(db => db.Photos.CountAsync(Ct)));
        Assert.False(File.Exists(StoredPath(photo.Url)));
        Assert.False(File.Exists(StoredPath(photo.ThumbnailUrl)));
        Assert.False(File.Exists(StoredPath(photo.SmallThumbnailUrl!)));
        await AssertProblemAsync(await client.DeleteAsync($"/api/v1/photos/{photo.Id}", Ct), HttpStatusCode.NotFound, "photo.not_found");
    }

    [Fact]
    public async Task Cannot_delete_someone_elses_draft()
    {
        var (alice, _) = await SignedInAsync();
        var (bob, _) = await SignedInAsync("bob", "Bob");
        var photo = await PhotoDraftTests.UploadDraftAsync(alice);

        await AssertProblemAsync(await bob.DeleteAsync($"/api/v1/photos/{photo.Id}", Ct), HttpStatusCode.NotFound, "photo.not_found");
        await AssertProblemAsync(await bob.DeleteAsync($"/api/v1/photos/{Guid.NewGuid()}", Ct), HttpStatusCode.NotFound, "photo.not_found");

        Assert.Equal(1, await WithDbAsync(db => db.Photos.CountAsync(Ct)));
        Assert.True(File.Exists(StoredPath(photo.Url)));
        Assert.True(File.Exists(StoredPath(photo.ThumbnailUrl)));

        // A draft that is already attached: lot 1 has no attachment yet (souvenirs, task 44; organisations, task 58),
        // so the case is covered by the draft filter those tasks extend, and tested there.
    }

    [Fact]
    public async Task Profile_cover_no_longer_exists()
    {
        var (client, session) = await SignedInAsync();

        Assert.Equal(HttpStatusCode.NotFound, (await client.PutAsync("/api/v1/me/cover", PhotoDraftTests.PhotoContent(TestImages.Jpeg()), Ct)).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await client.DeleteAsync("/api/v1/me/cover", Ct)).StatusCode);

        Assert.Empty(Directory.Exists(Factory.PhotoPath) ? Directory.GetFiles(Factory.PhotoPath) : []);
        foreach (var json in new[] { await client.GetStringAsync("/api/v1/me", Ct), await client.GetStringAsync($"/api/v1/users/{session.User.Id}", Ct) })
        {
            Assert.DoesNotContain("cover", json, StringComparison.OrdinalIgnoreCase);
        }
    }

    [Fact]
    public async Task Deleting_avatar_removes_files()
    {
        var (client, _) = await SignedInAsync();
        var me = await PutAsync(client, "/api/v1/me/photo");
        Assert.NotNull(me.PhotoUrl);

        Assert.Equal(HttpStatusCode.NoContent, (await client.DeleteAsync("/api/v1/me/photo", Ct)).StatusCode);

        var afterAvatar = (await client.GetFromJsonAsync<MeResponse>("/api/v1/me", Json, Ct))!;
        Assert.Null(afterAvatar.PhotoUrl);
        Assert.False(File.Exists(StoredPath(me.PhotoUrl!)));
        Assert.False(File.Exists(StoredPath(me.PhotoThumbnailUrl!)));
        Assert.Null(afterAvatar.PhotoThumbnailUrl);
        Assert.Null(afterAvatar.PhotoPlaceholder);
        Assert.Empty(Directory.GetFiles(Factory.PhotoPath));

        // Idempotent: nothing left to delete is a success too.
        Assert.Equal(HttpStatusCode.NoContent, (await client.DeleteAsync("/api/v1/me/photo", Ct)).StatusCode);
    }

    [Fact]
    public async Task Only_owner_deletes_dog_photo()
    {
        var (owner, _) = await SignedInAsync("owner", "Owner");
        var (other, _) = await SignedInAsync("other", "Other");
        var dog = await CreateDogAsync(owner);
        var withPhoto = (await (await owner.PutAsync($"/api/v1/dogs/{dog.Id}/photo", PhotoDraftTests.PhotoContent(TestImages.Jpeg()), Ct))
            .Content.ReadFromJsonAsync<DogResponse>(Json, Ct))!;

        await AssertProblemAsync(await other.PutAsync($"/api/v1/dogs/{dog.Id}/photo", PhotoDraftTests.PhotoContent(TestImages.Jpeg()), Ct), HttpStatusCode.Forbidden, "dog.forbidden");
        await AssertProblemAsync(await other.DeleteAsync($"/api/v1/dogs/{dog.Id}/photo", Ct), HttpStatusCode.Forbidden, "dog.forbidden");
        await AssertProblemAsync(await owner.DeleteAsync($"/api/v1/dogs/{Guid.NewGuid()}/photo", Ct), HttpStatusCode.NotFound, "dog.not_found");
        Assert.True(File.Exists(StoredPath(withPhoto.PhotoUrl!)));
        Assert.True(File.Exists(StoredPath(withPhoto.PhotoThumbnailUrl!)));

        Assert.Equal(HttpStatusCode.NoContent, (await owner.DeleteAsync($"/api/v1/dogs/{dog.Id}/photo", Ct)).StatusCode);

        var after = (await owner.GetFromJsonAsync<DogResponse>($"/api/v1/dogs/{dog.Id}", Json, Ct))!;
        Assert.Equal((null, null, null), (after.PhotoUrl, after.PhotoThumbnailUrl, after.PhotoPlaceholder));
        Assert.False(File.Exists(StoredPath(withPhoto.PhotoUrl!)));
        Assert.False(File.Exists(StoredPath(withPhoto.PhotoThumbnailUrl!)));
        Assert.Equal(HttpStatusCode.NoContent, (await owner.DeleteAsync($"/api/v1/dogs/{dog.Id}/photo", Ct)).StatusCode);
    }

    [Fact]
    public async Task Concurrent_dog_photo_uploads_keep_one_file()
    {
        var (owner, _) = await SignedInAsync("owner", "Owner");
        var dog = await CreateDogAsync(owner);

        // Uploads at the same time: one wins, the files of the others are erased, nothing is left behind.
        var responses = await Task.WhenAll(Enumerable.Range(0, 6).Select(_ =>
            owner.PutAsync($"/api/v1/dogs/{dog.Id}/photo", PhotoDraftTests.PhotoContent(TestImages.Jpeg()), Ct)));
        Assert.All(responses, r => Assert.Equal(HttpStatusCode.OK, r.StatusCode));
        var stored = (await owner.GetFromJsonAsync<DogResponse>($"/api/v1/dogs/{dog.Id}", Json, Ct))!;
        Assert.Equal(
            new[] { StoredPath(stored.PhotoUrl!), StoredPath(stored.PhotoThumbnailUrl!) }.Order(),
            Directory.GetFiles(Factory.PhotoPath).Order());
    }

    [Fact]
    public async Task Dog_photo_upload_racing_the_dog_deletion_leaves_no_file()
    {
        var (owner, _) = await SignedInAsync("owner", "Owner");
        for (var i = 0; i < 5; i++)
        {
            var dog = await CreateDogAsync(owner);
            var upload = owner.PutAsync($"/api/v1/dogs/{dog.Id}/photo", PhotoDraftTests.PhotoContent(TestImages.Jpeg()), Ct);
            var deletion = owner.DeleteAsync($"/api/v1/dogs/{dog.Id}", Ct);
            var (uploaded, deleted) = (await upload, await deletion);

            // Never a 500: the upload comes first (its file goes with the dog) or finds no dog (its file is erased).
            Assert.Equal(HttpStatusCode.NoContent, deleted.StatusCode);
            Assert.True(uploaded.StatusCode is HttpStatusCode.OK or HttpStatusCode.NotFound, await uploaded.Content.ReadAsStringAsync(Ct));
            Assert.Empty(Directory.Exists(Factory.PhotoPath) ? Directory.GetFiles(Factory.PhotoPath) : []);
        }
    }

    [Fact]
    public async Task Account_deletion_removes_avatar_and_drafts()
    {
        var (alice, _) = await SignedInAsync();
        var (bob, _) = await SignedInAsync("bob", "Bob");
        var me = await PutAsync(alice, "/api/v1/me/photo");
        var drafts = new[] { await PhotoDraftTests.UploadDraftAsync(alice), await PhotoDraftTests.UploadDraftAsync(alice) };
        var bobsDraft = await PhotoDraftTests.UploadDraftAsync(bob);

        Assert.Equal(HttpStatusCode.NoContent, (await alice.DeleteAsync("/api/v1/me", Ct)).StatusCode);

        Assert.False(File.Exists(StoredPath(me.PhotoUrl!)));
        Assert.False(File.Exists(StoredPath(me.PhotoThumbnailUrl!)));
        foreach (var draft in drafts)
        {
            Assert.False(File.Exists(StoredPath(draft.Url)));
            Assert.False(File.Exists(StoredPath(draft.ThumbnailUrl)));
        }

        Assert.Equal([bobsDraft.Id], await WithDbAsync(db => db.Photos.Select(p => p.Id).ToListAsync(Ct)));
        Assert.True(File.Exists(StoredPath(bobsDraft.Url)));
        Assert.True(File.Exists(StoredPath(bobsDraft.ThumbnailUrl)));
    }

    [Fact]
    public async Task Suspension_keeps_avatar_and_drafts()
    {
        var (alice, session) = await SignedInAsync();
        var (admin, _) = await AdminAsync();
        var me = await PutAsync(alice, "/api/v1/me/photo");
        var draft = await PhotoDraftTests.UploadDraftAsync(alice);

        var suspended = await admin.PostAsync($"/api/v1/admin/users/{session.User.Id}/suspend", null, Ct);

        Assert.True(suspended.IsSuccessStatusCode, await suspended.Content.ReadAsStringAsync(Ct));
        Assert.True(File.Exists(StoredPath(me.PhotoUrl!)));
        Assert.True(File.Exists(StoredPath(draft.ThumbnailUrl)));
        Assert.Equal(1, await WithDbAsync(db => db.Photos.CountAsync(Ct)));
        Assert.Equal(me.PhotoUrl, (await admin.GetFromJsonAsync<PublicUserResponse>($"/api/v1/users/{session.User.Id}", Json, Ct))!.PhotoUrl);
    }
}
