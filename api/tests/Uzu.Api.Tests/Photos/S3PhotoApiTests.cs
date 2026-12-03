using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using Amazon.S3;
using Amazon.S3.Model;
using Uzu.Api.Features.Photos;
using Uzu.Api.Features.Users;
using Uzu.Api.Tests.Infrastructure;

namespace Uzu.Api.Tests.Photos;

/// <summary>
/// The photo endpoints on top of the S3 storage (<c>Storage:Provider=S3</c>, ADR 0043): the client sees no difference,
/// the bytes come from the bucket, and replacing a photo removes the previous object. Drafts and their thumbnails
/// behave the same as on disk (ADR 0046).
/// </summary>
public sealed class S3PhotoApiTests(ApiFixture fixture, MinioFixture minio) : ApiTestBase(fixture), IClassFixture<MinioFixture>
{
    private static MultipartFormDataContent PhotoContent(byte[] bytes)
    {
        var file = new ByteArrayContent(bytes);
        file.Headers.ContentType = new MediaTypeHeaderValue("image/jpeg");
        return new MultipartFormDataContent { { file, "file", "photo.jpg" } };
    }

    [Fact]
    public async Task Photos_are_stored_in_the_bucket_served_by_the_api_and_replaced_cleanly()
    {
        var options = await minio.CreateBucketAsync(Ct);
        using var bucket = MinioFixture.CreateClient(options);
        // The token comes from the regular test host (same database, same signing key).
        var session = await SignInDevAsync();
        await using var host = new UzuApiFactory(Fixture.ConnectionString, new Dictionary<string, string?>
        {
            ["Storage:Provider"] = "S3",
            ["Storage:S3:ServiceUrl"] = options.ServiceUrl,
            ["Storage:S3:Bucket"] = options.Bucket,
            ["Storage:S3:Region"] = options.Region,
            ["Storage:S3:AccessKeyId"] = options.AccessKeyId,
            ["Storage:S3:SecretAccessKey"] = options.SecretAccessKey,
        });
        var client = host.CreateClient();
        client.DefaultRequestHeaders.Authorization = new("Bearer", session.AccessToken);

        var first = (await (await client.PutAsync("/api/v1/me/photo", PhotoContent(TestImages.Jpeg()), Ct)).Content.ReadFromJsonAsync<MeResponse>(Json, Ct))!;

        Assert.Matches("^/photos/[0-9a-f]{32}\\.jpg$", first.PhotoUrl);
        var served = await client.GetAsync(first.PhotoUrl, Ct);
        Assert.Equal(HttpStatusCode.OK, served.StatusCode);
        Assert.Equal("image/jpeg", served.Content.Headers.ContentType?.MediaType);
        Assert.True(served.Headers.CacheControl!.Private);
        Assert.Equal(TimeSpan.FromDays(365), served.Headers.CacheControl.MaxAge);
        Assert.Equal(new byte[] { 0xFF, 0xD8, 0xFF }, (await served.Content.ReadAsByteArrayAsync(Ct))[..3]);
        Assert.False(Directory.Exists(host.PhotoPath), "nothing is written to the local disk");
        var keys = (await bucket.ListObjectsV2Async(new ListObjectsV2Request { BucketName = options.Bucket }, Ct)).S3Objects!.Select(o => o.Key).Order().ToList();
        Assert.Equal(new[] { first.PhotoUrl!, first.PhotoThumbnailUrl! }.Select(u => u.Split('/')[^1]).Order(), keys);
        Assert.Equal("image/webp", (await client.GetAsync(first.PhotoThumbnailUrl, Ct)).Content.Headers.ContentType?.MediaType);

        var second = (await (await client.PutAsync("/api/v1/me/photo", PhotoContent(TestImages.Jpeg()), Ct)).Content.ReadFromJsonAsync<MeResponse>(Json, Ct))!;

        Assert.NotEqual(first.PhotoUrl, second.PhotoUrl);
        Assert.Equal(HttpStatusCode.NotFound, (await client.GetAsync(first.PhotoUrl, Ct)).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await client.GetAsync(second.PhotoUrl, Ct)).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await client.GetAsync(first.PhotoThumbnailUrl, Ct)).StatusCode);
        var remaining = (await bucket.ListObjectsV2Async(new ListObjectsV2Request { BucketName = options.Bucket }, Ct)).S3Objects!.Select(o => o.Key).Order().ToList();
        Assert.Equal(new[] { second.PhotoUrl!, second.PhotoThumbnailUrl! }.Select(u => u.Split('/')[^1]).Order(), remaining);
    }

    private async Task<(UzuApiFactory Host, HttpClient Client, AmazonS3Client Bucket, string BucketName)> S3HostAsync()
    {
        var options = await minio.CreateBucketAsync(Ct);
        var session = await SignInDevAsync();
        var host = new UzuApiFactory(Fixture.ConnectionString, new Dictionary<string, string?>
        {
            ["Storage:Provider"] = "S3",
            ["Storage:S3:ServiceUrl"] = options.ServiceUrl,
            ["Storage:S3:Bucket"] = options.Bucket,
            ["Storage:S3:Region"] = options.Region,
            ["Storage:S3:AccessKeyId"] = options.AccessKeyId,
            ["Storage:S3:SecretAccessKey"] = options.SecretAccessKey,
        });
        var client = host.CreateClient();
        client.DefaultRequestHeaders.Authorization = new("Bearer", session.AccessToken);
        return (host, client, MinioFixture.CreateClient(options), options.Bucket!);
    }

    private static async Task<List<string>> KeysAsync(AmazonS3Client bucket, string name) =>
        ((await bucket.ListObjectsV2Async(new ListObjectsV2Request { BucketName = name }, Ct)).S3Objects ?? []).Select(o => o.Key).Order().ToList();

    [Fact]
    public async Task A_photo_from_the_bucket_is_served_with_a_year_long_cache_an_etag_its_length_and_304()
    {
        var (host, client, bucket, name) = await S3HostAsync();
        await using var _ = host;
        using var __ = bucket;
        var me = (await (await client.PutAsync("/api/v1/me/photo", PhotoContent(TestImages.Jpeg()), Ct)).Content.ReadFromJsonAsync<MeResponse>(Json, Ct))!;
        var key = me.PhotoUrl!.Split('/')[^1];
        var size = (await bucket.GetObjectMetadataAsync(name, key, Ct)).ContentLength;

        var served = await host.CreateClient().GetAsync(me.PhotoUrl, Ct);

        Assert.Equal(HttpStatusCode.OK, served.StatusCode);
        PhotoServingTests.AssertImmutableCache(served);
        Assert.Equal($"\"{key}\"", served.Headers.ETag!.Tag);
        Assert.Equal(size, served.Content.Headers.ContentLength);
        Assert.Equal(size, (await served.Content.ReadAsByteArrayAsync(Ct)).Length);
        Assert.Equal("image/jpeg", served.Content.Headers.ContentType?.MediaType);
        Assert.Equal("nosniff", Assert.Single(served.Headers.GetValues("X-Content-Type-Options")));
        Assert.Equal("default-src 'none'; sandbox", Assert.Single(served.Headers.GetValues("Content-Security-Policy")));

        var request = new HttpRequestMessage(HttpMethod.Get, me.PhotoUrl);
        request.Headers.TryAddWithoutValidation("If-None-Match", $"\"{key}\"");
        var notModified = await host.CreateClient().SendAsync(request, Ct);
        Assert.Equal(HttpStatusCode.NotModified, notModified.StatusCode);
        Assert.Empty(await notModified.Content.ReadAsByteArrayAsync(Ct));
        Assert.Equal($"\"{key}\"", notModified.Headers.ETag!.Tag);
    }

    [Fact]
    public async Task Draft_and_its_thumbnail_are_stored_in_the_bucket_and_deleted_together()
    {
        var (host, client, bucket, name) = await S3HostAsync();
        await using var _ = host;
        using var __ = bucket;

        var response = await client.PostAsync("/api/v1/photos", PhotoContent(TestImages.SolidJpeg(1600, 1200)), Ct);

        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        var photo = (await response.Content.ReadFromJsonAsync<PhotoResponse>(Json, Ct))!;
        Assert.Equal(new[] { photo.Url, photo.ThumbnailUrl, photo.SmallThumbnailUrl! }.Select(u => u.Split('/')[^1]).Order().ToList(), await KeysAsync(bucket, name));
        Assert.False(Directory.Exists(host.PhotoPath), "nothing is written to the local disk");
        var thumbnail = await client.GetAsync(photo.ThumbnailUrl, Ct);
        Assert.Equal(HttpStatusCode.OK, thumbnail.StatusCode);
        Assert.Equal("image/jpeg", thumbnail.Content.Headers.ContentType?.MediaType);
        using (var bitmap = SkiaSharp.SKBitmap.Decode(await thumbnail.Content.ReadAsByteArrayAsync(Ct)))
        {
            Assert.Equal((640, 480), (bitmap.Width, bitmap.Height));
        }

        Assert.Equal(HttpStatusCode.NoContent, (await client.DeleteAsync($"/api/v1/photos/{photo.Id}", Ct)).StatusCode);

        Assert.Empty(await KeysAsync(bucket, name));
        Assert.Equal(HttpStatusCode.NotFound, (await client.GetAsync(photo.Url, Ct)).StatusCode);
    }

    [Fact]
    public async Task Cover_is_stored_in_the_bucket_and_its_deletion_removes_the_object()
    {
        var (host, client, bucket, name) = await S3HostAsync();
        await using var _ = host;
        using var __ = bucket;

        var me = (await (await client.PutAsync("/api/v1/me/cover", PhotoContent(TestImages.Jpeg()), Ct)).Content.ReadFromJsonAsync<MeResponse>(Json, Ct))!;

        Assert.Equal(new[] { me.CoverUrl!, me.CoverThumbnailUrl! }.Select(u => u.Split('/')[^1]).Order().ToList(), await KeysAsync(bucket, name));
        Assert.Equal(HttpStatusCode.NoContent, (await client.DeleteAsync("/api/v1/me/cover", Ct)).StatusCode);
        Assert.Empty(await KeysAsync(bucket, name));
    }

    [Fact]
    public async Task An_unknown_or_invalid_photo_name_is_404()
    {
        var options = await minio.CreateBucketAsync(Ct);
        await using var host = new UzuApiFactory(Fixture.ConnectionString, new Dictionary<string, string?>
        {
            ["Storage:Provider"] = "S3",
            ["Storage:S3:ServiceUrl"] = options.ServiceUrl,
            ["Storage:S3:Bucket"] = options.Bucket,
            ["Storage:S3:Region"] = options.Region,
            ["Storage:S3:AccessKeyId"] = options.AccessKeyId,
            ["Storage:S3:SecretAccessKey"] = options.SecretAccessKey,
        });
        var client = host.CreateClient();

        Assert.Equal(HttpStatusCode.NotFound, (await client.GetAsync($"/photos/{Guid.NewGuid():N}.jpg", Ct)).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await client.GetAsync("/photos/not-a-photo.jpg", Ct)).StatusCode);
    }
}
