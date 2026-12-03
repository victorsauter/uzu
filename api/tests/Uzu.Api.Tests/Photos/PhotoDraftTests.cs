using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using Uzu.Api.Features.Photos;
using Uzu.Api.Tests.Infrastructure;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Time.Testing;

namespace Uzu.Api.Tests.Photos;

/// <summary>Spec V2 §4.1, ADR 0046: <c>POST /photos</c> creates a draft; at most 20 pending drafts; purged after 24 h.</summary>
public sealed class PhotoDraftTests(ApiFixture fixture) : ApiTestBase(fixture)
{
    internal static MultipartFormDataContent PhotoContent(byte[] bytes, string contentType = "image/jpeg")
    {
        var file = new ByteArrayContent(bytes);
        file.Headers.ContentType = new MediaTypeHeaderValue(contentType);
        return new MultipartFormDataContent { { file, "file", "photo.bin" } };
    }

    internal static async Task<PhotoResponse> UploadDraftAsync(HttpClient client, byte[]? bytes = null)
    {
        var response = await client.PostAsync("/api/v1/photos", PhotoContent(bytes ?? TestImages.Jpeg()), Ct);
        Assert.True(response.StatusCode == HttpStatusCode.Created, await response.Content.ReadAsStringAsync(Ct));
        return (await response.Content.ReadFromJsonAsync<PhotoResponse>(Json, Ct))!;
    }

    private string StoredPath(string url) => Path.Combine(Factory.PhotoPath, url.Split('/')[^1]);

    [Fact]
    public async Task Draft_is_created_with_its_original_and_thumbnail_served_publicly()
    {
        var (client, session) = await SignedInAsync();

        var photo = await UploadDraftAsync(client, TestImages.SolidJpeg(1600, 1200));

        Assert.Matches("^/photos/[0-9a-f]{32}\\.jpg$", photo.Url);
        Assert.Matches("^/photos/[0-9a-f]{32}\\.jpg$", photo.ThumbnailUrl);
        Assert.NotEqual(photo.Url, photo.ThumbnailUrl);
        Assert.Equal((1600, 1200), (photo.Width, photo.Height));
        Assert.Equal(HttpStatusCode.OK, (await CreateClient().GetAsync(photo.Url, Ct)).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await CreateClient().GetAsync(photo.ThumbnailUrl, Ct)).StatusCode);
        var row = await WithDbAsync(db => db.Photos.SingleAsync(p => p.Id == photo.Id, Ct));
        Assert.Equal(session.User.Id, row.UploaderId);
        Assert.Equal(0, row.Position);
        Assert.Null(row.RemovedAt);
    }

    [Fact]
    public async Task Draft_upload_applies_the_photo_checks()
    {
        var (client, _) = await SignedInAsync();

        await AssertProblemAsync(await client.PostAsync("/api/v1/photos", PhotoContent(TestImages.Heic()), Ct), HttpStatusCode.UnsupportedMediaType, "photo.unsupported_type");
        await AssertProblemAsync(await client.PostAsync("/api/v1/photos", PhotoContent(TestImages.Jpeg((5 * 1024 * 1024) + 1)), Ct), HttpStatusCode.RequestEntityTooLarge, "photo.too_large");
        using var empty = new MultipartFormDataContent { { new StringContent("x"), "other" } };
        await AssertValidationProblemAsync(await client.PostAsync("/api/v1/photos", empty, Ct), "file");
        await AssertProblemAsync(await CreateClient().PostAsync("/api/v1/photos", PhotoContent(TestImages.Jpeg()), Ct), HttpStatusCode.Unauthorized, "auth.unauthenticated");
        Assert.Equal(0, await WithDbAsync(db => db.Photos.CountAsync(Ct)));
        Assert.False(Directory.Exists(Factory.PhotoPath) && Directory.GetFiles(Factory.PhotoPath).Length > 0);
    }

    [Fact]
    public async Task Twenty_first_draft_is_refused()
    {
        var (client, _) = await SignedInAsync();
        var (other, _) = await SignedInAsync("bob", "Bob");
        for (var i = 0; i < 20; i++)
        {
            await UploadDraftAsync(client);
        }

        var refused = await client.PostAsync("/api/v1/photos", PhotoContent(TestImages.Jpeg()), Ct);

        await AssertProblemAsync(refused, HttpStatusCode.Conflict, "photo.draft_limit");
        Assert.Equal(20, await WithDbAsync(db => db.Photos.CountAsync(Ct)));
        Assert.Equal(60, Directory.GetFiles(Factory.PhotoPath).Length); // original, thumbnail and small thumbnail each

        // The limit is per human, and deleting a draft makes room again.
        await UploadDraftAsync(other);
        var first = await WithDbAsync(db => db.Photos.Where(p => p.Uploader!.DisplayName == "Alice").Select(p => p.Id).FirstAsync(Ct));
        Assert.Equal(HttpStatusCode.NoContent, (await client.DeleteAsync($"/api/v1/photos/{first}", Ct)).StatusCode);
        await UploadDraftAsync(client);
    }

    [Fact]
    public async Task Simultaneous_uploads_do_not_go_past_the_draft_limit()
    {
        var (client, _) = await SignedInAsync();
        for (var i = 0; i < 18; i++)
        {
            await UploadDraftAsync(client);
        }

        var responses = await Task.WhenAll(Enumerable.Range(0, 5)
            .Select(_ => client.PostAsync("/api/v1/photos", PhotoContent(TestImages.Jpeg()), Ct)));

        Assert.Equal(2, responses.Count(r => r.StatusCode == HttpStatusCode.Created));
        Assert.Equal(3, responses.Count(r => r.StatusCode == HttpStatusCode.Conflict));
        Assert.Equal(20, await WithDbAsync(db => db.Photos.CountAsync(Ct)));
        Assert.Equal(60, Directory.GetFiles(Factory.PhotoPath).Length); // original, thumbnail and small thumbnail each
    }

    [Fact]
    public async Task Draft_older_than_lifetime_is_purged()
    {
        var (client, _) = await SignedInAsync();
        var old = await UploadDraftAsync(client);
        var recent = await UploadDraftAsync(client);
        var now = DateTimeOffset.UtcNow;
        await WithDbAsync(db => db.Photos.Where(p => p.Id == old.Id)
            .ExecuteUpdateAsync(s => s.SetProperty(p => p.CreatedAt, now.AddHours(-24).AddMinutes(-1)), Ct));
        await WithDbAsync(db => db.Photos.Where(p => p.Id == recent.Id)
            .ExecuteUpdateAsync(s => s.SetProperty(p => p.CreatedAt, now.AddHours(-23)), Ct));

        var deleted = await RunPurgeAsync(now);

        Assert.Equal(1, deleted);
        Assert.Equal([recent.Id], await WithDbAsync(db => db.Photos.Select(p => p.Id).ToListAsync(Ct)));
        Assert.False(File.Exists(StoredPath(old.Url)));
        Assert.False(File.Exists(StoredPath(old.ThumbnailUrl)));
        Assert.False(File.Exists(StoredPath(old.SmallThumbnailUrl!)));
        Assert.True(File.Exists(StoredPath(recent.Url)));
        Assert.True(File.Exists(StoredPath(recent.ThumbnailUrl)));
        Assert.True(File.Exists(StoredPath(recent.SmallThumbnailUrl!)));
        Assert.Equal(HttpStatusCode.NotFound, (await CreateClient().GetAsync(old.Url, Ct)).StatusCode);
    }

    [Fact]
    public async Task Concurrent_purges_delete_each_draft_once()
    {
        var (client, _) = await SignedInAsync();
        for (var i = 0; i < 5; i++)
        {
            await UploadDraftAsync(client);
        }

        var later = DateTimeOffset.UtcNow.AddDays(2);
        var counts = await Task.WhenAll(RunPurgeAsync(later), RunPurgeAsync(later), RunPurgeAsync(later));

        Assert.Equal(5, counts.Sum());
        Assert.Equal(0, await WithDbAsync(db => db.Photos.CountAsync(Ct)));
        Assert.Empty(Directory.GetFiles(Factory.PhotoPath));
    }

    private async Task<int> RunPurgeAsync(DateTimeOffset now)
    {
        await using var scope = Factory.Services.CreateAsyncScope();
        var job = ActivatorUtilities.CreateInstance<DraftPhotoPurgeJob>(scope.ServiceProvider, new FakeTimeProvider(now));
        return await job.RunAsync(Ct);
    }
}
