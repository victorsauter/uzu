using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Amazon.Runtime;
using Amazon.S3;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Microsoft.Extensions.Options;
using SkiaSharp;
using Uzu.Api.Features.DemoData;
using Uzu.Api.Features.Photos;
using Uzu.Api.Features.Users;
using Uzu.Api.Infrastructure.Storage;
using Uzu.Api.Tests.Infrastructure;
using static Uzu.Api.Tests.DemoData.DemoPhotoTests;

namespace Uzu.Api.Tests.DemoData;

/// <summary>
/// The photo pack in the bucket of the S3 storage (ADR 0061), against a fake bucket (<see cref="FakeDemoPackBucket"/>); the
/// photos themselves are stored on disk. <see cref="DemoPhotoS3PackTests"/> does the same with a real S3 server.
/// </summary>
public sealed class DemoPhotoBucketPackTests(ApiFixture fixture) : DemoDataTestBase(fixture), IDisposable
{
    private const string Prefix = "demo-pack/";
    private const string PackUrl = Url + "/photo-pack";

    private readonly string _folder = Directory.CreateTempSubdirectory("uzu-demo-pack-").FullName;

    private readonly FakeDemoPackBucket _bucket = new();

    private static int PeopleCount => TablePeopleCount;

    public void Dispose() => Directory.Delete(_folder, recursive: true);

    [Fact]
    public async Task A_picture_comes_from_the_folder_then_the_bucket_then_its_address_then_the_fallback()
    {
        var dogs = DogSlots;
        var everywhere = Entry(dogs[0].Id);
        var inBucket = Entry(dogs[1].Id);
        var addressOnly = Entry(dogs[2].Id);
        var nowhere = Entry(dogs[3].Id, source: "pixabay");
        var member = Entry("member:marie-schmitt", source: "pixabay");
        var cover = Entry("cover:marie-schmitt", source: "pixabay");
        WriteFolder(everywhere, PictureOf("folder"));
        Put(everywhere, PictureOf("bucket-hidden"));
        Put(inBucket, PictureOf("bucket-dog"));
        Put(member, PictureOf("bucket-member"));
        Put(cover, TestImages.SolidWebP(1200, 400), ".webp");
        await using var host = await HostAsync([everywhere, inBucket, addressOnly, nowhere, member, cover]);

        var result = await host.GenerateAsync();

        Assert.Equal((PeopleCount - 1 + 5, 1), (result.PhotosStored, result.PhotosFailed));
        Assert.Equal(ColorFor("folder"), await ColorAsync(everywhere, host));
        Assert.Equal(ColorFor("bucket-dog"), await ColorAsync(inBucket, host));
        Assert.Equal(ColorFor("bucket-member"), await ColorAsync(member, host));
        Assert.Equal(ColorFor(addressOnly.Url!), await ColorAsync(addressOnly, host));
        Assert.EndsWith(".webp", await FileOfAsync(cover.Slot), StringComparison.Ordinal);
        Assert.Equal([addressOnly.Url!], host.Factory.DemoPhotos.Requests.Where(r => r.RequestUri!.Host == "upload.wikimedia.org").Select(r => r.RequestUri!.ToString()));

        // One listing, and only the objects it showed are read: a missing picture costs nothing.
        Assert.Equal([(Prefix, null)], _bucket.Listings);
        Assert.Equal(new[] { Key(inBucket), Key(member), Key(cover, ".webp") }.Order(), _bucket.Reads.Order());
    }

    [Fact]
    public async Task The_bucket_is_not_listed_when_the_folder_has_every_picture()
    {
        var dog = Entry(DogSlots[0].Id);
        WriteFolder(dog, PictureOf("folder"));
        await using var host = await HostAsync([dog]);

        await host.GenerateAsync();

        Assert.Empty(_bucket.Listings);
    }

    [Fact]
    public async Task An_object_gone_since_the_listing_leaves_the_address_without_a_second_try()
    {
        var dog = Entry(DogSlots[0].Id);
        Put(dog, PictureOf("bucket"));
        _bucket.Vanished.Add(Key(dog));
        await using var host = await HostAsync([dog]);

        var result = await host.GenerateAsync();

        Assert.Equal(0, result.PhotosFailed);
        Assert.Equal(ColorFor(dog.Url!), await ColorAsync(dog, host));
        Assert.Single(_bucket.Reads);
    }

    public static TheoryData<string> TransientFailures() => ["unavailable", "throttled", "too many connections", "network", "cut"];

    [Theory]
    [MemberData(nameof(TransientFailures))]
    public async Task A_passing_failure_of_the_storage_is_tried_again(string kind)
    {
        var dog = Entry(DogSlots[0].Id);
        Put(dog, PictureOf("bucket"));
        _bucket.ListingFailure = number => number <= 2 ? Failure(kind) : null;
        _bucket.ReadFailure = (_, number) => number <= 2 ? Failure(kind) : null;
        await using var host = await HostAsync([dog]);

        var result = await host.GenerateAsync();

        Assert.Equal(0, result.PhotosFailed);
        Assert.Equal(ColorFor("bucket"), await ColorAsync(dog, host));
        Assert.Equal((3, 3), (_bucket.Listings.Count, _bucket.Reads.Count));
    }

    [Fact]
    public async Task A_read_that_keeps_failing_is_given_up_and_the_generation_succeeds()
    {
        var dog = Entry(DogSlots[0].Id);
        var other = Entry(DogSlots[1].Id);
        Put(dog, PictureOf("bucket"));
        Put(other, PictureOf("bucket-other"));
        _bucket.ReadFailure = (key, _) => key == Key(dog) ? Failure("too many connections") : null;
        await using var host = await HostAsync([dog, other]);

        var result = await host.GenerateAsync();

        Assert.Equal(0, result.PhotosFailed);
        Assert.Equal(ColorFor(dog.Url!), await ColorAsync(dog, host));
        Assert.Equal(ColorFor("bucket-other"), await ColorAsync(other, host));
        Assert.Equal(new DemoPhotoOptions().DownloadAttempts, _bucket.Reads.Count(k => k == Key(dog)));
    }

    [Fact]
    public async Task A_refused_read_is_not_tried_again()
    {
        var dog = Entry(DogSlots[0].Id);
        var packOnly = Entry(DogSlots[1].Id, source: "pixabay");
        Put(dog, PictureOf("bucket"));
        Put(packOnly, PictureOf("bucket-other"));
        _bucket.ReadFailure = (_, _) => Failure("refused");
        await using var host = await HostAsync([dog, packOnly]);

        var result = await host.GenerateAsync();

        Assert.Equal((PeopleCount + 1, 1), (result.PhotosStored, result.PhotosFailed));
        Assert.Equal(ColorFor(dog.Url!), await ColorAsync(dog, host));
        Assert.Equal(new[] { Key(dog), Key(packOnly) }.Order(), _bucket.Reads.Order());
    }

    [Theory]
    [InlineData("refused", 1)]
    [InlineData("unavailable", 5)]
    public async Task A_bucket_that_cannot_be_listed_leaves_the_addresses(string kind, int listings)
    {
        var dog = Entry(DogSlots[0].Id);
        var other = Entry(DogSlots[1].Id);
        Put(dog, PictureOf("bucket"));
        _bucket.ListingFailure = _ => Failure(kind);
        await using var host = await HostAsync([dog, other]);

        var result = await host.GenerateAsync();

        Assert.Equal(0, result.PhotosFailed);
        Assert.Equal(ColorFor(dog.Url!), await ColorAsync(dog, host));
        Assert.Equal(listings, _bucket.Listings.Count);
        Assert.Empty(_bucket.Reads);
    }

    [Fact]
    public async Task An_unusable_object_leaves_the_next_name_the_address_or_the_fallback()
    {
        var dogs = DogSlots;
        var garbage = Entry(dogs[0].Id);
        var empty = Entry(dogs[1].Id);
        var endless = Entry(dogs[2].Id);
        var secondName = Entry(dogs[3].Id, source: "pixabay");
        Put(garbage, TestImages.Text(2048));
        Put(empty, []);
        Put(endless, PictureOf("endless"));
        Put(secondName, TestImages.Text(64), ".jpg");
        Put(secondName, PictureOf("second-name"), ".png");
        var stream = new EndlessStream();
        _bucket.Open = (key, content) => key == Key(endless) ? stream : new MemoryStream(content);
        await using var host = await HostAsync([garbage, empty, endless, secondName]);

        var result = await host.GenerateAsync();

        Assert.Equal(0, result.PhotosFailed);
        foreach (var entry in new[] { garbage, empty, endless })
        {
            Assert.Equal(ColorFor(entry.Url!), await ColorAsync(entry, host));
        }

        Assert.Equal(ColorFor("second-name"), await ColorAsync(secondName, host));
        // The size of a photo is checked while reading: an object is never read much beyond it, and not read again.
        Assert.InRange(stream.BytesRead, PhotoFormat.MaxSizeBytes + 1, PhotoFormat.MaxSizeBytes + 100_000);
        Assert.Single(_bucket.Reads, k => k == Key(endless));
    }

    [Fact]
    public async Task Pictures_from_the_bucket_are_cleaned_like_uploaded_ones()
    {
        var dog = Entry(DogSlots[0].Id, source: "pixabay");
        Put(dog, TestImages.JpegWithMetadata(orientation: 6, width: 400, height: 300), ".jpg");
        await using var host = await HostAsync([dog]);

        await host.GenerateAsync();

        var path = Path.Combine(host.Factory.PhotoPath, await FileOfAsync(dog.Slot));
        var bytes = await File.ReadAllBytesAsync(path, Ct);
        Assert.False(TestImages.Contains(bytes, TestImages.GpsMarker));
        Assert.False(TestImages.Contains(bytes, TestImages.CommentMarker));
        using var bitmap = SKBitmap.Decode(bytes);
        Assert.Equal((300, 400), (bitmap.Width, bitmap.Height));
    }

    [Fact]
    public async Task The_same_bytes_in_the_folder_and_the_bucket_are_placed_once()
    {
        var first = Entry(DogSlots[0].Id, source: "pixabay");
        var second = Entry(DogSlots[1].Id, source: "pixabay");
        WriteFolder(first, PictureOf("twice"));
        Put(second, PictureOf("twice"));
        await using var host = await HostAsync([first, second]);

        var result = await host.GenerateAsync();

        Assert.Equal((PeopleCount + 1, 1), (result.PhotosStored, result.PhotosFailed));
    }

    [Fact]
    public async Task A_listing_in_several_pages_is_followed_to_the_end_and_reads_are_bounded()
    {
        var entries = DogSlots.Take(11).Select(s => Entry(s.Id, source: "pixabay")).ToList();
        entries.ForEach(e => Put(e, PictureOf(e.Slot)));
        _bucket.PageSize = 3;
        _bucket.Delay = ct => Task.Delay(30, ct);
        await using var host = await HostAsync([.. entries]);

        var result = await host.GenerateAsync();

        Assert.Equal((PeopleCount + entries.Count, 0), (result.PhotosStored, result.PhotosFailed));
        Assert.Equal(4, _bucket.Listings.Count);
        Assert.InRange(_bucket.MostReadsAtOnce, 2, new DemoPhotoOptions().MaxParallelDownloads);
    }

    [Fact]
    public async Task A_storage_that_does_not_answer_runs_out_of_time_without_failing()
    {
        var dog = Entry(DogSlots[0].Id, source: "pixabay");
        Put(dog, PictureOf("bucket"));
        _bucket.Delay = ct => Task.Delay(Timeout.Infinite, ct);
        await using var host = await HostAsync([dog], new() { ["DemoData:Photos:TotalTimeout"] = "00:00:01" });

        var result = await host.GenerateAsync();

        Assert.True(result.PhotosFailed >= 1);
        Assert.True(File.Exists(Path.Combine(host.Factory.PhotoPath, await FileOfAsync(dog.Slot))), "drawn instead");
    }

    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public async Task Cancelling_the_request_stops_the_reading_of_the_pack_and_fails(bool whileListing)
    {
        var dog = Entry(DogSlots[0].Id, source: "pixabay");
        Put(dog, PictureOf("bucket"));
        using var cancellation = CancellationTokenSource.CreateLinkedTokenSource(Ct);
        var calls = 0;
        _bucket.Delay = async ct =>
        {
            if (Interlocked.Increment(ref calls) == (whileListing ? 1 : 2))
            {
                await cancellation.CancelAsync();
                await Task.Delay(Timeout.Infinite, ct);
            }
        };
        await using var host = await HostAsync([dog]);
        await using var scope = host.Factory.Services.CreateAsyncScope();
        var fetcher = scope.ServiceProvider.GetRequiredService<DemoPhotoFetcher>();
        // Only the picture of the pack: nothing else is being stored when the request is cancelled.
        var pictures = DemoDataBuilder.Build(DateTimeOffset.UtcNow, new HomeAreaGrid(2)).Pictures.Where(p => p.Slot?.Id == dog.Slot).ToList();

        await Assert.ThrowsAnyAsync<OperationCanceledException>(() => fetcher.FetchAsync(pictures, cancellation.Token));

        Assert.True(!Directory.Exists(host.Factory.PhotoPath) || Directory.GetFiles(host.Factory.PhotoPath).Length == 0);
        Assert.Empty(host.Factory.DemoPhotos.Requests);
    }

    [Fact]
    public async Task The_prefix_of_the_pack_can_be_changed()
    {
        var dog = Entry(DogSlots[0].Id, source: "pixabay");
        _bucket.Objects[$"other/place/{dog.Source}-{dog.SourceId}.png"] = PictureOf("elsewhere");
        Put(dog, PictureOf("usual-place"));
        await using var host = await HostAsync([dog], new() { ["DemoData:Photos:PackPrefix"] = "other/place/" });

        await host.GenerateAsync();

        Assert.Equal(ColorFor("elsewhere"), await ColorAsync(dog, host));
        Assert.Equal([("other/place/", null)], _bucket.Listings);
    }

    [Theory]
    [InlineData("S3", "")]
    [InlineData("Local", "demo-pack/")]
    public async Task Without_a_prefix_or_with_local_storage_the_bucket_is_never_asked(string provider, string prefix)
    {
        var dog = Entry(DogSlots[0].Id);
        Put(dog, PictureOf("bucket"));
        await using var host = await HostAsync([dog], new() { ["Storage:Provider"] = provider, ["DemoData:Photos:PackPrefix"] = prefix });

        await host.GenerateAsync();
        var pack = await host.CheckPackAsync();

        Assert.Equal(ColorFor(dog.Url!), await ColorAsync(dog, host));
        Assert.Equal(new DemoPhotoPackResponse(1, 0), pack);
        Assert.Empty(_bucket.Listings);
        Assert.Empty(_bucket.Reads);
    }

    [Fact]
    public async Task Without_photos_the_bucket_is_never_asked()
    {
        var dog = Entry(DogSlots[0].Id);
        Put(dog, PictureOf("bucket"));
        await using var host = await HostAsync([dog]);

        await host.GenerateAsync(photos: false);

        Assert.Empty(_bucket.Listings);
    }

    [Fact]
    public async Task The_check_of_the_pack_counts_the_entries_found_in_the_folder_or_the_bucket_without_reading_anything()
    {
        var dogs = DogSlots;
        var inBoth = Entry(dogs[0].Id);
        var inFolder = Entry(dogs[1].Id);
        var inBucket = Entry(dogs[2].Id, source: "pixabay");
        var addressOnly = Entry(dogs[3].Id);
        var otherName = Entry(dogs[4].Id, source: "pixabay");
        var broken = Entry(dogs[5].Id) with { SourceId = "../secret", Url = null };
        WriteFolder(inBoth, PictureOf("a"));
        WriteFolder(inFolder, PictureOf("b"));
        Put(inBoth, PictureOf("c"));
        Put(inBucket, PictureOf("d"), ".jpeg");
        Put(otherName, PictureOf("e"), ".gif");
        _bucket.Objects[$"elsewhere/{addressOnly.Source}-{addressOnly.SourceId}.png"] = PictureOf("f");
        _bucket.PageSize = 1;
        await using var host = await HostAsync([inBoth, inFolder, inBucket, addressOnly, otherName, broken]);

        var response = await host.Client.GetAsync(PackUrl, Ct);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        // Counts only: no name, no path, nothing of the configuration.
        var body = await response.Content.ReadFromJsonAsync<JsonElement>(Ct);
        Assert.Equal(["entries", "found"], body.EnumerateObject().Select(p => p.Name));
        Assert.Equal((6, 3), (body.GetProperty("entries").GetInt32(), body.GetProperty("found").GetInt32()));
        Assert.Equal(3, _bucket.Listings.Count);
        Assert.Empty(_bucket.Reads);
        Assert.Empty(host.Factory.DemoPhotos.Requests);
        Assert.False((await StatusAsync()).Exists);
    }

    [Fact]
    public async Task The_check_of_the_pack_tries_a_passing_failure_again()
    {
        var dog = Entry(DogSlots[0].Id);
        Put(dog, PictureOf("bucket"));
        _bucket.ListingFailure = number => number <= 2 ? Failure("too many connections") : null;
        await using var host = await HostAsync([dog]);

        Assert.Equal(new DemoPhotoPackResponse(1, 1), await host.CheckPackAsync());
        Assert.Equal(3, _bucket.Listings.Count);
    }

    [Theory]
    [InlineData("refused", 1)]
    [InlineData("unavailable", 5)]
    public async Task The_check_of_a_bucket_that_cannot_be_listed_says_nothing_of_the_storage(string kind, int listings)
    {
        _bucket.ListingFailure = _ => Failure(kind);
        await using var host = await HostAsync([Entry(DogSlots[0].Id)]);

        var response = await host.Client.GetAsync(PackUrl, Ct);

        var body = await response.Content.ReadAsStringAsync(Ct);
        await AssertProblemAsync(response, HttpStatusCode.ServiceUnavailable, "demo.photo_pack_unavailable");
        foreach (var detail in new[] { "storage.invalid", "secret", "Amazon", Prefix, _folder })
        {
            Assert.DoesNotContain(detail, body, StringComparison.OrdinalIgnoreCase);
        }

        Assert.Equal(listings, _bucket.Listings.Count);
    }

    [Theory]
    [InlineData("demo-pack/", true)]
    [InlineData("a/b.c_d-e/", true)]
    [InlineData("", true)]
    [InlineData("demo-pack", false)]
    [InlineData("/demo-pack/", false)]
    [InlineData("demo-pack//", false)]
    [InlineData("../", false)]
    [InlineData("a/../b/", false)]
    [InlineData(".hidden/", false)]
    [InlineData("with space/", false)]
    [InlineData("a\\b/", false)]
    [InlineData("demo-pack/\n", false)]
    [InlineData("   ", false)]
    public void The_prefix_is_made_of_plain_folder_names(string prefix, bool valid) => Assert.Equal(valid, DemoPhotoOptions.IsValidPackPrefix(prefix));

    [Fact]
    public async Task An_invalid_prefix_prevents_the_start()
    {
        await using var host = new UzuApiFactory(Fixture.ConnectionString, new Dictionary<string, string?> { ["DemoData:Photos:PackPrefix"] = "demo-pack" });

        var failure = Assert.Throws<OptionsValidationException>(() => host.CreateClient());

        Assert.Contains("DemoData:Photos:PackPrefix", failure.Message, StringComparison.Ordinal);
    }

    [Theory]
    [InlineData(HttpStatusCode.InternalServerError, "InternalError", "", true)]
    [InlineData(HttpStatusCode.ServiceUnavailable, "SlowDown", "", true)]
    [InlineData((HttpStatusCode)544, "DatabaseTimeout", "", true)]
    [InlineData(HttpStatusCode.TooManyRequests, "", "", true)]
    [InlineData(HttpStatusCode.RequestTimeout, "", "", true)]
    [InlineData(HttpStatusCode.BadRequest, "RequestTimeout", "", true)]
    [InlineData(HttpStatusCode.BadRequest, "", "Too many connections issued to the database", true)]
    [InlineData(HttpStatusCode.Forbidden, "AccessDenied", "Access Denied", false)]
    [InlineData(HttpStatusCode.NotFound, "NoSuchBucket", "", false)]
    [InlineData(HttpStatusCode.BadRequest, "InvalidRequest", "", false)]
    public void Only_a_passing_failure_of_the_storage_is_worth_another_try(HttpStatusCode status, string code, string message, bool transient) =>
        Assert.Equal(transient, S3DemoPackBucket.IsTransient(new AmazonS3Exception(message, ErrorType.Unknown, code, "request", status)));

    [Fact]
    public async Task A_storage_that_cannot_be_reached_is_a_passing_failure()
    {
        // Nothing listens on port 1.
        var options = Options.Create(new StorageOptions
        {
            Provider = PhotoStorageProvider.S3,
            S3 = new S3StorageOptions { ServiceUrl = "http://127.0.0.1:1", Bucket = "photos", Region = MinioFixture.Region, AccessKeyId = "a", SecretAccessKey = "b" },
        });
        using var bucket = new S3DemoPackBucket(options);

        var failure = await Assert.ThrowsAnyAsync<Exception>(() => bucket.ListAsync(Prefix, null, Ct));

        Assert.True(S3DemoPackBucket.IsTransient(failure), failure.GetType().FullName);
    }

    private static Exception Failure(string kind) => kind switch
    {
        "unavailable" => Storage(HttpStatusCode.ServiceUnavailable, "ServiceUnavailable", "secret storage.invalid is down"),
        "throttled" => Storage(HttpStatusCode.TooManyRequests, "SlowDown", "slow down"),
        "too many connections" => Storage(HttpStatusCode.BadRequest, "InternalError", "Too many connections issued to the database"),
        "network" => new HttpRequestException("secret storage.invalid cannot be reached"),
        "cut" => new IOException("the connection was cut"),
        "refused" => Storage(HttpStatusCode.Forbidden, "AccessDenied", "secret storage.invalid refuses"),
        _ => throw new ArgumentOutOfRangeException(nameof(kind), kind, null),
    };

    private static AmazonS3Exception Storage(HttpStatusCode status, string code, string message) => new(message, ErrorType.Unknown, code, "request", status);

    private static string Key(DemoPhotoEntry entry, string extension = ".png") => $"{Prefix}{entry.Source}-{entry.SourceId}{extension}";

    private void Put(DemoPhotoEntry entry, byte[] content, string extension = ".png") => _bucket.Objects[Key(entry, extension)] = content;

    private void WriteFolder(DemoPhotoEntry entry, byte[] content) => File.WriteAllBytes(Path.Combine(_folder, $"{entry.Source}-{entry.SourceId}.png"), content);

    private async Task<SKColor> ColorAsync(DemoPhotoEntry entry, Host host)
    {
        using var bitmap = SKBitmap.Decode(await File.ReadAllBytesAsync(Path.Combine(host.Factory.PhotoPath, await FileOfAsync(entry.Slot)), Ct));
        return bitmap.GetPixel(0, 0);
    }

    /// <summary>
    /// A host configured for the S3 storage whose pack bucket is the fake of the test (the photos are stored on disk), with the
    /// pack folder of the test and its own manifest.
    /// </summary>
    private async Task<Host> HostAsync(DemoPhotoEntry[] entries, Dictionary<string, string?>? overrides = null)
    {
        var signedIn = await SignInDevAsync("bob", "Bob");
        var settings = new Dictionary<string, string?>
        {
            ["Storage:Provider"] = "S3",
            ["Storage:S3:ServiceUrl"] = "http://storage.invalid",
            ["Storage:S3:Bucket"] = "photos",
            ["Storage:S3:Region"] = MinioFixture.Region,
            ["Storage:S3:AccessKeyId"] = "key",
            ["Storage:S3:SecretAccessKey"] = "secret",
            ["DemoData:Photos:PackDirectory"] = _folder,
        };
        foreach (var (key, value) in overrides ?? [])
        {
            settings[key] = value;
        }

        var factory = new UzuApiFactory(Fixture.ConnectionString, settings, configureServices: services =>
        {
            services.RemoveAll<IPhotoStorage>();
            services.AddSingleton<IPhotoStorage, LocalPhotoStorage>();
            services.RemoveAll<IDemoPackBucket>();
            services.AddSingleton<IDemoPackBucket>(_bucket);
        });
        factory.DemoPhotos.Manifest.AddRange(entries);
        factory.DemoPhotos.Respond = Sources();
        var client = factory.CreateClient();
        client.DefaultRequestHeaders.Authorization = new("Bearer", signedIn.AccessToken);
        return new Host(factory, client);
    }

    private sealed record Host(UzuApiFactory Factory, HttpClient Client) : IAsyncDisposable
    {
        public async Task<DemoDataGenerationResponse> GenerateAsync(bool photos = true)
        {
            var response = await Client.PostAsJsonAsync(Url, new { photos }, Ct);
            Assert.True(response.StatusCode == HttpStatusCode.OK, await response.Content.ReadAsStringAsync(Ct));
            return (await response.Content.ReadFromJsonAsync<DemoDataGenerationResponse>(Json, Ct))!;
        }

        public async Task<DemoPhotoPackResponse> CheckPackAsync() => (await Client.GetFromJsonAsync<DemoPhotoPackResponse>(PackUrl, Json, Ct))!;

        public ValueTask DisposeAsync() => Factory.DisposeAsync();
    }

    /// <summary>An object that never ends: only the size cap stops its reading.</summary>
    private sealed class EndlessStream : Stream
    {
        public long BytesRead { get; private set; }

        public override bool CanRead => true;

        public override bool CanSeek => false;

        public override bool CanWrite => false;

        public override long Length => throw new NotSupportedException();

        public override long Position { get => throw new NotSupportedException(); set => throw new NotSupportedException(); }

        public override void Flush()
        {
        }

        public override int Read(byte[] buffer, int offset, int count)
        {
            Array.Clear(buffer, offset, count);
            BytesRead += count;
            return count;
        }

        public override long Seek(long offset, SeekOrigin origin) => throw new NotSupportedException();

        public override void SetLength(long value) => throw new NotSupportedException();

        public override void Write(byte[] buffer, int offset, int count) => throw new NotSupportedException();
    }
}
