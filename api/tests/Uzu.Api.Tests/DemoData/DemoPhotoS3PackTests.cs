using System.Net;
using System.Net.Http.Json;
using Amazon.S3;
using Amazon.S3.Model;
using Microsoft.Extensions.Options;
using SkiaSharp;
using Uzu.Api.Features.DemoData;
using Uzu.Api.Infrastructure.Storage;
using Uzu.Api.Tests.Infrastructure;
using static Uzu.Api.Tests.DemoData.DemoPhotoTests;

namespace Uzu.Api.Tests.DemoData;

/// <summary>The photo pack in a real S3-compatible bucket (MinIO), next to the photos, as on the hosted demo (ADR 0043, 0061).</summary>
public sealed class DemoPhotoS3PackTests(ApiFixture fixture, MinioFixture minio) : DemoDataTestBase(fixture), IClassFixture<MinioFixture>
{
    private const string Prefix = "demo-pack/";

    [Fact]
    public async Task A_generation_takes_its_pictures_from_the_pack_of_the_bucket_and_removal_leaves_the_pack()
    {
        var options = await minio.CreateBucketAsync(Ct);
        using var bucket = MinioFixture.CreateClient(options);
        var entries = new[]
        {
            Entry(DogSlots[0].Id, source: "pixabay"), Entry("member:marie-schmitt", source: "pixabay"), Entry("page:educanine-largue:0", source: "pixabay"),
            Entry("souvenir:julie-snow:0", source: "pixabay"), Entry("page:club-sundgau:0", source: "pixabay"),
        };
        var absent = Entry(DogSlots[1].Id, source: "pixabay");
        var packKeys = new List<string>();
        foreach (var entry in entries)
        {
            packKeys.Add($"{Prefix}{entry.Source}-{entry.SourceId}.png");
            await PutAsync(bucket, options, packKeys[^1], PictureOf(entry.Slot));
        }

        packKeys.Sort(StringComparer.Ordinal);
        var session = await SignInDevAsync("bob", "Bob");
        // No PackPrefix setting: the default is what the hosted demo gets.
        await using var host = new UzuApiFactory(Fixture.ConnectionString, new Dictionary<string, string?>
        {
            ["Storage:Provider"] = "S3",
            ["Storage:S3:ServiceUrl"] = options.ServiceUrl,
            ["Storage:S3:Bucket"] = options.Bucket,
            ["Storage:S3:Region"] = options.Region,
            ["Storage:S3:AccessKeyId"] = options.AccessKeyId,
            ["Storage:S3:SecretAccessKey"] = options.SecretAccessKey,
        });
        host.DemoPhotos.Manifest.AddRange([.. entries, absent]);
        host.DemoPhotos.Respond = Sources();
        var client = host.CreateClient();
        client.DefaultRequestHeaders.Authorization = new("Bearer", session.AccessToken);

        Assert.Equal(new DemoPhotoPackResponse(6, 5), await client.GetFromJsonAsync<DemoPhotoPackResponse>(Url + "/photo-pack", Json, Ct));
        Assert.Equal(packKeys, await KeysAsync(bucket, options));

        for (var generation = 0; generation < 2; generation++)
        {
            var response = await client.PostAsJsonAsync(Url, new { photos = true }, Ct);
            Assert.True(response.StatusCode == HttpStatusCode.OK, await response.Content.ReadAsStringAsync(Ct));
            var result = (await response.Content.ReadFromJsonAsync<DemoDataGenerationResponse>(Json, Ct))!;
            Assert.Equal((TablePeopleCount - 1 + entries.Length, 1), (result.PhotosStored, result.PhotosFailed));
            foreach (var entry in entries)
            {
                var file = await FileOfAsync(entry.Slot);
                var served = await client.GetAsync($"/photos/{file}", Ct);
                Assert.Equal(HttpStatusCode.OK, served.StatusCode);
                using var bitmap = SKBitmap.Decode(await served.Content.ReadAsByteArrayAsync(Ct));
                Assert.Equal(ColorFor(entry.Slot), bitmap.GetPixel(0, 0));
            }

            Assert.Equal(packKeys, (await KeysAsync(bucket, options)).Where(k => k.StartsWith(Prefix, StringComparison.Ordinal)));
        }

        // The photo API does not serve the pack, however the address is written.
        var name = packKeys[0][Prefix.Length..];
        foreach (var path in new[] { $"/photos/{name}", $"/photos/{Prefix}{name}", $"/photos/{Uri.EscapeDataString(Prefix + name)}" })
        {
            Assert.NotEqual(HttpStatusCode.OK, (await client.GetAsync(path, Ct)).StatusCode);
        }

        Assert.Equal(HttpStatusCode.NoContent, (await client.DeleteAsync(Url, Ct)).StatusCode);

        // Every photo of the demo data is gone; the pack is as it was.
        Assert.Equal(packKeys, await KeysAsync(bucket, options));
        Assert.False(Directory.Exists(host.PhotoPath), "nothing is written to the local disk");
    }

    [Fact]
    public async Task The_pack_bucket_lists_page_after_page_and_reads_only_what_exists()
    {
        var settings = await minio.CreateBucketAsync(Ct);
        using var client = MinioFixture.CreateClient(settings);
        foreach (var key in new[] { "demo-pack/a.png", "demo-pack/b.png", "demo-pack/c.png", "demo-pack/d.png", "demo-pack/e.png", "other.png" })
        {
            await PutAsync(client, settings, key, PictureOf(key));
        }

        using var bucket = new S3DemoPackBucket(Options.Create(new StorageOptions { Provider = PhotoStorageProvider.S3, S3 = settings })) { PageSize = 2 };
        var keys = new List<string>();
        var pages = 0;
        string? continuation = null;
        do
        {
            var page = await bucket.ListAsync(Prefix, continuation, Ct);
            keys.AddRange(page.Keys);
            continuation = page.Next;
            pages++;
        }
        while (continuation is not null);

        Assert.Equal(["demo-pack/a.png", "demo-pack/b.png", "demo-pack/c.png", "demo-pack/d.png", "demo-pack/e.png"], keys);
        Assert.Equal(3, pages);
        Assert.Empty((await bucket.ListAsync("nothing/", null, Ct)).Keys);
        await using (var content = await bucket.OpenReadAsync("demo-pack/c.png", Ct))
        {
            using var copy = new MemoryStream();
            await content!.CopyToAsync(copy, Ct);
            Assert.Equal(PictureOf("demo-pack/c.png"), copy.ToArray());
        }

        Assert.Null(await bucket.OpenReadAsync("demo-pack/missing.png", Ct));
    }

    [Fact]
    public async Task A_bucket_that_does_not_exist_is_a_lasting_failure()
    {
        var settings = minio.Options("does-not-exist");
        using var bucket = new S3DemoPackBucket(Options.Create(new StorageOptions { Provider = PhotoStorageProvider.S3, S3 = settings }));

        var failure = await Assert.ThrowsAnyAsync<AmazonS3Exception>(() => bucket.ListAsync(Prefix, null, Ct));

        Assert.False(S3DemoPackBucket.IsTransient(failure));
    }

    private static Task PutAsync(AmazonS3Client client, S3StorageOptions options, string key, byte[] content) =>
        client.PutObjectAsync(new PutObjectRequest { BucketName = options.Bucket, Key = key, InputStream = new MemoryStream(content) }, Ct);

    private static async Task<List<string>> KeysAsync(AmazonS3Client client, S3StorageOptions options) =>
        ((await client.ListObjectsV2Async(new ListObjectsV2Request { BucketName = options.Bucket }, Ct)).S3Objects ?? [])
            .Select(o => o.Key).Order(StringComparer.Ordinal).ToList();
}
