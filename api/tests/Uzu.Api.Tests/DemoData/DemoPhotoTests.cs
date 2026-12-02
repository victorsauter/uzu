using System.Collections.Concurrent;
using System.Diagnostics;
using System.Net;
using System.Net.Http.Json;
using System.Security.Cryptography;
using System.Text;
using Microsoft.AspNetCore.WebUtilities;
using Microsoft.EntityFrameworkCore;
using SkiaSharp;
using Uzu.Api.Features.DemoData;
using Uzu.Api.Features.Photos;
using Uzu.Api.Features.Users;
using Uzu.Api.Tests.Infrastructure;

namespace Uzu.Api.Tests.DemoData;

/// <summary>
/// Demo pictures against fake sources and a small manifest of the test: nothing leaves the machine. The fake sources serve a
/// picture of one colour per address, so that a stored file tells where it came from.
/// </summary>
public sealed class DemoPhotoTests(ApiFixture fixture) : DemoDataTestBase(fixture), IDisposable
{
    private const string Wikimedia = "upload.wikimedia.org";
    private const string DiceBear = "api.dicebear.com";

    private readonly string _pack = Directory.CreateTempSubdirectory("uzu-demo-pack-").FullName;

    private static IReadOnlyDictionary<string, DemoSlot> Slots { get; } =
        DemoDataBuilder.Build(DateTimeOffset.UtcNow, new HomeAreaGrid(2)).Slots.ToDictionary(s => s.Id);

    private static IReadOnlyList<DemoSlot> DogSlots => [.. Slots.Values.Where(s => s.Kind == DemoSlotKind.Dog).OrderBy(s => s.Id, StringComparer.Ordinal)];

    private static int PeopleCount => TablePeopleCount;

    private static int PhotoMembers => TablePeopleCount - DemoPeople.DrawnAvatars.Count;

    private ConcurrentQueue<HttpRequestMessage> Requests => Factory.DemoPhotos.Requests;

    public void Dispose()
    {
        foreach (var file in Directory.GetFiles(_pack))
        {
            if (!OperatingSystem.IsWindows())
            {
                File.SetUnixFileMode(file, UnixFileMode.UserRead | UnixFileMode.UserWrite);
            }
        }

        Directory.Delete(_pack, recursive: true);
    }

    [Fact]
    public async Task Without_a_manifest_every_person_gets_a_drawn_avatar_and_everything_else_is_drawn()
    {
        Factory.DemoPhotos.Respond = Sources();

        var result = await GenerateAsync(photos: true);

        Assert.True(result.PhotosRequested);
        Assert.Equal((PeopleCount, 0), (result.PhotosStored, result.PhotosFailed));
        Assert.Equal(TablePeopleCount + TableDogCount, result.Counts.Photos);
        Assert.All(Requests, r => Assert.Equal(DiceBear, r.RequestUri!.Host));
        var seeds = Requests.Select(Seed).ToList();
        Assert.Equal(PeopleCount, seeds.Distinct().Count());
        var chosenSeeds = DemoPeople.DrawnAvatars.Values.OfType<string>().ToHashSet(StringComparer.Ordinal);
        Assert.All(seeds, s => Assert.True(s.StartsWith("demo-", StringComparison.Ordinal) || chosenSeeds.Contains(s), s));
        await AssertEveryoneHasAPictureAsync();

        // Served like any uploaded photo: the avatar of Marie is a PNG.
        var marie = (await StatusAsync()).Accounts.Single(a => a.Subject == "demo-marie-schmitt");
        var photo = await CreateClient().GetAsync(marie.PhotoUrl, Ct);
        Assert.Equal(HttpStatusCode.OK, photo.StatusCode);
        Assert.Equal("image/png", photo.Content.Headers.ContentType?.MediaType);
    }

    [Fact]
    public async Task A_manifest_entry_fills_exactly_its_slot()
    {
        var multi = Slots.Values.First(s => s.Id == "souvenir:julie-snow:1");
        var entries = new[]
        {
            Entry("dog:marie-schmitt/Filou"), Entry("member:marie-schmitt"), Entry("cover:marie-schmitt"), Entry(multi.Id), Entry("page:poil-doux:1"),
        };
        Factory.DemoPhotos.Manifest.AddRange(entries);
        Factory.DemoPhotos.Respond = Sources();

        var result = await GenerateAsync(photos: true);

        // Five entries, and the drawn avatar of everyone but Marie, who has a photo.
        Assert.Equal((PeopleCount - 1 + entries.Length, 0), (result.PhotosStored, result.PhotosFailed));
        Assert.Equal(entries.Select(e => e.Url!).Order(), Requests.Where(r => r.RequestUri!.Host != DiceBear).Select(r => r.RequestUri!.ToString()).Order());
        Assert.DoesNotContain(Requests, r => r.RequestUri!.Host == DiceBear && Seed(r) == "demo-marie-schmitt");
        foreach (var entry in entries)
        {
            Assert.Equal(ColorFor(entry.Url!), await ColorAsync(await FileOfAsync(entry.Slot)));
        }

        // Nowhere else: no picture of the set shows twice.
        await AssertNoPictureIsUsedTwiceAsync();

        // A souvenir photo has its thumbnail too.
        var thumbnail = await WithDbAsync(db => db.Photos.Where(p => p.Souvenir!.Text == multi.Text && p.Position == 1).Select(p => p.ThumbnailFileName).SingleAsync(Ct));
        Assert.Equal(ColorFor(entries[3].Url!), await ColorAsync(thumbnail));
    }

    [Fact]
    public async Task The_file_of_the_photo_pack_comes_before_the_address()
    {
        var dog = Entry(DogSlots[0].Id);
        var member = Entry("member:marie-schmitt", source: "pixabay");
        var cover = Entry("cover:marie-schmitt");
        WritePack(dog, ".webp", TestImages.SolidWebP(80, 60));
        WritePack(member, ".png", PictureOf("pack-member"));
        WritePack(cover, ".jpeg", TestImages.SolidJpeg(1200, 400));
        await using var host = await HostAsync(dog, member, cover);

        var result = await host.GenerateAsync();

        Assert.Equal((PeopleCount - 1 + 3, 0), (result.PhotosStored, result.PhotosFailed));
        Assert.All(host.Factory.DemoPhotos.Requests, r => Assert.Equal(DiceBear, r.RequestUri!.Host));
        Assert.Equal(ColorFor("pack-member"), await ColorAsync(await FileOfAsync(member.Slot), host.Factory));
        Assert.EndsWith(".webp", await FileOfAsync(dog.Slot), StringComparison.Ordinal);
    }

    [Fact]
    public async Task A_missing_or_unreadable_pack_file_leaves_the_address_then_the_fallback()
    {
        var dogs = DogSlots;
        var missing = Entry(dogs[0].Id);
        var garbage = Entry(dogs[1].Id);
        var unreadable = Entry(dogs[2].Id);
        var tooLarge = Entry(dogs[3].Id, source: "pixabay");
        var absentDog = Entry(dogs[4].Id, source: "pixabay");
        var absentMember = Entry("member:marie-schmitt", source: "pixabay");
        WritePack(garbage, ".jpg", TestImages.Text(2048));
        WritePack(tooLarge, ".jpg", TestImages.Jpeg((int)PhotoFormat.MaxSizeBytes + 1));
        var expected = 3;
        if (!OperatingSystem.IsWindows() && !Environment.IsPrivilegedProcess)
        {
            WritePack(unreadable, ".jpg", PictureOf("unreadable"));
            File.SetUnixFileMode(Path.Combine(_pack, $"{unreadable.Source}-{unreadable.SourceId}.jpg"), UnixFileMode.None);
        }

        await using var host = await HostAsync(missing, garbage, unreadable, tooLarge, absentDog, absentMember);

        var result = await host.GenerateAsync();

        // The three entries with an address are downloaded; the two dogs without one are drawn; Marie gets her drawn avatar.
        Assert.Equal((PeopleCount + expected, 2), (result.PhotosStored, result.PhotosFailed));
        foreach (var entry in new[] { missing, garbage, unreadable })
        {
            Assert.Equal(ColorFor(entry.Url!), await ColorAsync(await FileOfAsync(entry.Slot), host.Factory));
        }

        Assert.Equal(ColorFor("demo-marie-schmitt"), await ColorAsync(await FileOfAsync(absentMember.Slot), host.Factory));
        await AssertEveryoneHasAPictureAsync(host.Factory);
    }

    [Fact]
    public async Task A_pack_folder_that_does_not_exist_leaves_the_addresses()
    {
        var dog = Entry(DogSlots[0].Id);
        await using var host = await HostWithAsync(new() { ["DemoData:Photos:PackDirectory"] = Path.Combine(_pack, "nowhere") }, dog);

        var result = await host.GenerateAsync();

        Assert.Equal((PeopleCount + 1, 0), (result.PhotosStored, result.PhotosFailed));
        Assert.Equal(ColorFor(dog.Url!), await ColorAsync(await FileOfAsync(dog.Slot), host.Factory));
    }

    [Fact]
    public async Task A_missing_invalid_or_redirected_picture_gives_the_fallback_without_failing()
    {
        var dogs = DogSlots;
        var notFound = Entry(dogs[0].Id);
        var invalid = Entry(dogs[1].Id);
        var redirected = Entry(dogs[2].Id);
        var huge = Entry(dogs[3].Id);
        var member = Entry("member:marie-schmitt");
        Factory.DemoPhotos.Manifest.AddRange([notFound, invalid, redirected, huge, member]);
        var sources = Sources();
        Factory.DemoPhotos.Respond = request => request.RequestUri!.ToString() switch
        {
            var url when url == notFound.Url || url == member.Url => new HttpResponseMessage(HttpStatusCode.NotFound),
            var url when url == invalid.Url => FakeDemoPhotoServer.Image(TestImages.Text(), "image/jpeg"),
            var url when url == redirected.Url => new HttpResponseMessage(HttpStatusCode.Found) { Headers = { Location = new Uri("https://example.org/a.jpg") } },
            var url when url == huge.Url => FakeDemoPhotoServer.Image(TestImages.Jpeg((int)PhotoFormat.MaxSizeBytes + 1), "image/jpeg"),
            _ => sources(request),
        };

        var result = await GenerateAsync(photos: true);

        Assert.Equal((PeopleCount, 4), (result.PhotosStored, result.PhotosFailed));
        Assert.Equal(ColorFor("demo-marie-schmitt"), await ColorAsync(await FileOfAsync(member.Slot)));
        Assert.All(new[] { notFound, invalid, redirected, huge }, e => Assert.Single(Requests, r => r.RequestUri!.ToString() == e.Url));
        await AssertEveryoneHasAPictureAsync();
        await AssertNoPictureIsUsedTwiceAsync();
    }

    [Fact]
    public async Task Network_errors_never_make_the_generation_fail()
    {
        Factory.DemoPhotos.Manifest.AddRange([Entry(DogSlots[0].Id), Entry("member:marie-schmitt")]);

        var result = await GenerateAsync(photos: true); // Every request fails like an unreachable network.

        Assert.Equal((0, PeopleCount + 1), (result.PhotosStored, result.PhotosFailed));
        Assert.Equal(TablePeopleCount + TableDogCount + await V2FileCountAsync(), StoredPhotoFiles().Length);
        await AssertEveryoneHasAPictureAsync();
    }

    [Theory]
    [InlineData(HttpStatusCode.InternalServerError)]
    [InlineData(HttpStatusCode.RequestTimeout)]
    [InlineData(null)]
    public async Task A_download_that_fails_is_tried_again_then_given_up(HttpStatusCode? status)
    {
        var dog = Entry(DogSlots[0].Id);
        Factory.DemoPhotos.Manifest.Add(dog);
        var sources = Sources();
        Factory.DemoPhotos.Respond = request => request.RequestUri!.Host != Wikimedia
            ? sources(request)
            : status is { } code ? new HttpResponseMessage(code) : throw new TaskCanceledException("The request timed out.");

        var result = await GenerateAsync(photos: true);

        Assert.Equal((PeopleCount, 1), (result.PhotosStored, result.PhotosFailed));
        Assert.Equal(new DemoPhotoOptions().DownloadAttempts, Requests.Count(r => r.RequestUri!.Host == Wikimedia));
        await AssertEveryoneHasAPictureAsync();
    }

    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public async Task A_throttled_download_waits_as_long_as_asked_and_succeeds(bool asDate)
    {
        var dog = Entry(DogSlots[0].Id);
        Factory.DemoPhotos.Manifest.Add(dog);
        var sources = Sources();
        var attempts = 0;
        var at = new ConcurrentQueue<TimeSpan>();
        var clock = Stopwatch.StartNew();
        Factory.DemoPhotos.Respond = request =>
        {
            if (request.RequestUri!.Host != Wikimedia)
            {
                return sources(request);
            }

            at.Enqueue(clock.Elapsed);
            if (Interlocked.Increment(ref attempts) > 1)
            {
                return sources(request);
            }

            var throttled = new HttpResponseMessage(HttpStatusCode.TooManyRequests);
            // Longer than a few retry delays: the header is what is waited for. A date has no fraction of a second.
            throttled.Headers.RetryAfter = asDate ? new(DateTimeOffset.UtcNow.AddSeconds(3)) : new(TimeSpan.FromSeconds(4));
            return throttled;
        };

        var result = await GenerateAsync(photos: true);

        Assert.Equal((PeopleCount + 1, 0), (result.PhotosStored, result.PhotosFailed));
        Assert.Equal(2, attempts);
        Assert.True(at.Last() - at.First() >= TimeSpan.FromSeconds(asDate ? 1.5 : 3.9), $"Waited {at.Last() - at.First()}.");
    }

    [Fact]
    public async Task A_retry_after_that_does_not_fit_in_the_time_left_is_not_waited_for()
    {
        var dog = Entry(DogSlots[0].Id);
        Factory.DemoPhotos.Manifest.Add(dog);
        var sources = Sources();
        Factory.DemoPhotos.Respond = request => request.RequestUri!.Host == Wikimedia
            ? new HttpResponseMessage(HttpStatusCode.TooManyRequests) { Headers = { RetryAfter = new(TimeSpan.FromHours(1)) } }
            : sources(request);
        var clock = Stopwatch.StartNew();

        var result = await GenerateAsync(photos: true);

        Assert.InRange(clock.Elapsed, TimeSpan.Zero, TimeSpan.FromSeconds(60));
        Assert.Equal((PeopleCount, 1), (result.PhotosStored, result.PhotosFailed));
        Assert.Single(Requests, r => r.RequestUri!.Host == Wikimedia);
        await AssertEveryoneHasAPictureAsync();
    }

    [Fact]
    public async Task A_slow_source_runs_out_of_time_and_the_rest_of_the_set_is_complete()
    {
        var entries = DogSlots.Select(s => Entry(s.Id)).ToList();
        var packed = entries[^1];
        WritePack(packed, ".png", PictureOf("from-the-pack"));
        await using var host = await HostWithAsync(new() { ["DemoData:Photos:TotalTimeout"] = "00:00:03" }, [.. entries]);
        host.Factory.DemoPhotos.Delay = (request, cancellationToken) =>
            request.RequestUri!.Host == Wikimedia ? Task.Delay(TimeSpan.FromMilliseconds(500), cancellationToken) : Task.CompletedTask;
        var clock = Stopwatch.StartNew();

        var result = await host.GenerateAsync();

        // Two at a time, half a second each: a dozen pictures fit in three seconds, far from the 95 dogs.
        Assert.InRange(clock.Elapsed, TimeSpan.Zero, TimeSpan.FromSeconds(60));
        Assert.InRange(result.PhotosFailed, entries.Count / 2, entries.Count - 1);
        Assert.Equal(PeopleCount + entries.Count, result.PhotosStored + result.PhotosFailed);
        // The pack does not depend on the time left.
        Assert.Equal(ColorFor("from-the-pack"), await ColorAsync(await FileOfAsync(packed.Slot), host.Factory));
        await AssertEveryoneHasAPictureAsync(host.Factory);
    }

    [Fact]
    public async Task Wikimedia_gets_two_downloads_at_a_time_and_every_other_host_four()
    {
        var dogs = DogSlots;
        Factory.DemoPhotos.Manifest.AddRange(dogs.Take(8).Select(s => Entry(s.Id)));
        Factory.DemoPhotos.Manifest.AddRange(dogs.Skip(8).Take(8).Select(s => Entry(s.Id, host: "thumb.wikimedia.org")));
        Factory.DemoPhotos.Manifest.AddRange(dogs.Skip(16).Take(16).Select(s => Entry(s.Id, host: "live.staticflickr.com", source: "openverse")));
        var inFlight = new ConcurrentDictionary<string, int>();
        var most = new ConcurrentDictionary<string, int>();
        static string Group(HttpRequestMessage r) => r.RequestUri!.Host.EndsWith(".wikimedia.org", StringComparison.Ordinal) ? "wikimedia" : r.RequestUri.Host;
        Factory.DemoPhotos.Delay = async (request, cancellationToken) =>
        {
            var now = inFlight.AddOrUpdate(Group(request), 1, (_, n) => n + 1);
            most.AddOrUpdate(Group(request), now, (_, n) => Math.Max(n, now));
            await Task.Delay(100, cancellationToken);
            inFlight.AddOrUpdate(Group(request), 0, (_, n) => n - 1);
        };
        Factory.DemoPhotos.Respond = Sources();

        var result = await GenerateAsync(photos: true);

        Assert.Equal(0, result.PhotosFailed);
        Assert.Equal(2, most["wikimedia"]);
        Assert.Equal(4, most["live.staticflickr.com"]);
        Assert.InRange(most[DiceBear], 1, 4);
    }

    [Fact]
    public async Task The_same_bytes_are_never_placed_twice()
    {
        var dogs = DogSlots;
        var first = Entry(dogs[0].Id);
        var second = Entry(dogs[1].Id);
        var member = Entry("member:marie-schmitt");
        var twin = Entry("member:julie-bernard");
        Factory.DemoPhotos.Manifest.AddRange([first, second, member, twin]);
        var sources = Sources();
        Factory.DemoPhotos.Respond = request => request.RequestUri!.ToString() switch
        {
            var url when url == first.Url || url == second.Url => FakeDemoPhotoServer.Image(PictureOf("same dog")),
            var url when url == member.Url || url == twin.Url => FakeDemoPhotoServer.Image(PictureOf("same face")),
            _ => sources(request),
        };

        var result = await GenerateAsync(photos: true);

        // One dog keeps the picture, the other is drawn; one member keeps it, the other gets their drawn avatar.
        Assert.Equal((PeopleCount + 1, 1), (result.PhotosStored, result.PhotosFailed));
        var dogColors = new[] { await ColorAsync(await FileOfAsync(first.Slot)), await ColorAsync(await FileOfAsync(second.Slot)) };
        Assert.Single(dogColors, c => c == ColorFor("same dog"));
        var faces = new[] { await ColorAsync(await FileOfAsync(member.Slot)), await ColorAsync(await FileOfAsync(twin.Slot)) };
        Assert.Single(faces, c => c == ColorFor("same face"));
        Assert.Single(faces, c => c == ColorFor("demo-marie-schmitt") || c == ColorFor("demo-julie-bernard"));
        await AssertNoPictureIsUsedTwiceAsync();
    }

    [Fact]
    public async Task A_source_that_always_answers_the_same_picture_places_it_once()
    {
        Factory.DemoPhotos.Respond = _ => FakeDemoPhotoServer.Image(PictureOf("one for all"));

        var result = await GenerateAsync(photos: true);

        Assert.Equal((1, PeopleCount - 1), (result.PhotosStored, result.PhotosFailed));
        await AssertEveryoneHasAPictureAsync();
        await AssertNoPictureIsUsedTwiceAsync();
    }

    [Theory]
    [InlineData(true)]
    [InlineData(false)]
    public async Task No_picture_of_the_set_is_used_twice(bool photos)
    {
        Factory.DemoPhotos.Respond = Sources();

        await GenerateAsync(photos);

        await AssertNoPictureIsUsedTwiceAsync();
    }

    [Fact]
    public async Task An_entry_that_breaks_the_rules_is_never_requested_nor_read()
    {
        var elsewhere = Entry(DogSlots[0].Id) with { Url = "https://example.org/dog.jpg" };
        var traversal = Entry(DogSlots[1].Id) with { SourceId = "../secret", Url = null };
        Factory.DemoPhotos.Manifest.AddRange([elsewhere, traversal]);
        Factory.DemoPhotos.Respond = Sources();

        var result = await GenerateAsync(photos: true);

        Assert.Equal((PeopleCount, 0), (result.PhotosStored, result.PhotosFailed));
        Assert.All(Requests, r => Assert.Equal(DiceBear, r.RequestUri!.Host));
    }

    [Fact]
    public async Task Requests_to_the_photo_sources_carry_no_user_data()
    {
        var entries = DogSlots.Take(3).Select(s => Entry(s.Id)).ToList();
        Factory.DemoPhotos.Manifest.AddRange(entries);
        Factory.DemoPhotos.Respond = Sources();

        await GenerateAsync(photos: true);

        Assert.Equal(PeopleCount + entries.Count, Requests.Count);
        Assert.All(Requests, r =>
        {
            Assert.Equal(HttpMethod.Get, r.Method);
            Assert.Equal("https", r.RequestUri!.Scheme);
            Assert.Null(r.Content);
            Assert.Equal(["User-Agent"], r.Headers.Select(h => h.Key));
            Assert.Equal("uzu-demo-data/1.0 (development seed data)", string.Join(" ", r.Headers.GetValues("User-Agent")));
        });

        // A curated picture is asked at its address and nothing more; an avatar is seeded with a fictional demo subject or
        // with one of the seeds written in the demo set, never with anything else.
        var chosenSeeds = DemoPeople.DrawnAvatars.Values.OfType<string>().ToHashSet(StringComparer.Ordinal);
        Assert.Equal(entries.Select(e => e.Url).Order(), Requests.Where(r => r.RequestUri!.Host != DiceBear).Select(r => r.RequestUri!.ToString()).Order());
        Assert.All(Requests.Where(r => r.RequestUri!.Host == DiceBear), r =>
        {
            Assert.Equal(["backgroundColor", "seed", "size"], QueryHelpers.ParseQuery(r.RequestUri!.Query).Keys.Order(StringComparer.Ordinal));
            Assert.True(Seed(r).StartsWith("demo-", StringComparison.Ordinal) || chosenSeeds.Contains(Seed(r)), Seed(r));
        });
    }

    [Fact]
    public async Task Fetched_pictures_are_cleaned_like_uploaded_ones()
    {
        var downloaded = Entry("dog:marie-schmitt/Filou");
        var packed = Entry("souvenir:julie-snow:0", source: "pixabay");
        WritePack(packed, ".jpg", TestImages.JpegWithMetadata(orientation: 6, width: 4000, height: 3000));
        var sources = Sources();
        await using var host = await HostAsync(downloaded, packed);
        host.Factory.DemoPhotos.Respond = request => request.RequestUri!.Host == Wikimedia
            ? FakeDemoPhotoServer.Image(TestImages.JpegWithMetadata(orientation: 6, width: 400, height: 300), "image/jpeg")
            : sources(request);

        var result = await host.GenerateAsync();

        Assert.Equal((PeopleCount + 2, 0), (result.PhotosStored, result.PhotosFailed));
        foreach (var file in Directory.GetFiles(host.Factory.PhotoPath))
        {
            var bytes = await File.ReadAllBytesAsync(file, Ct);
            Assert.False(TestImages.Contains(bytes, TestImages.GpsMarker), file);
            Assert.False(TestImages.Contains(bytes, TestImages.CommentMarker), file);
        }

        // Turned upright (portrait) and scaled down, with the thumbnail of a souvenir photo.
        using var dog = SKBitmap.Decode(Path.Combine(host.Factory.PhotoPath, await FileOfAsync(downloaded.Slot)));
        Assert.Equal((300, 400), (dog.Width, dog.Height));
        var photo = await WithDbAsync(db => db.Photos.AsNoTracking().SingleAsync(p => p.Souvenir!.Text == Slots[packed.Slot].Text && p.Position == 0, Ct));
        Assert.Equal((1536, 2048), (photo.Width, photo.Height));
        using var thumbnail = SKBitmap.Decode(Path.Combine(host.Factory.PhotoPath, photo.ThumbnailFileName));
        Assert.Equal((480, 640), (thumbnail.Width, thumbnail.Height));
    }

    [Fact]
    public async Task Without_photos_nothing_is_requested_nor_read_from_the_pack()
    {
        var dog = Entry(DogSlots[0].Id);
        WritePack(dog, ".png", PictureOf("from-the-pack"));
        await using var host = await HostAsync(dog);

        var result = await host.GenerateAsync(photos: false);

        Assert.Equal((false, 0, 0), (result.PhotosRequested, result.PhotosStored, result.PhotosFailed));
        Assert.Empty(host.Factory.DemoPhotos.Requests);
        Assert.NotEqual(ColorFor("from-the-pack"), await ColorAsync(await FileOfAsync(dog.Slot), host.Factory));
    }

    [Fact]
    public async Task Removal_and_regeneration_delete_the_photo_files_of_demo_accounts()
    {
        Factory.DemoPhotos.Manifest.Add(Entry(DogSlots[0].Id));
        Factory.DemoPhotos.Respond = Sources();
        await GenerateAsync(photos: true);
        var first = StoredPhotoFiles();
        Assert.NotEmpty(first);

        await GenerateAsync(photos: true);
        var second = StoredPhotoFiles();
        Assert.Equal(first.Length, second.Length);
        Assert.Empty(first.Intersect(second));

        await RemoveAsync();
        Assert.Empty(StoredPhotoFiles());
    }

    [Fact]
    public async Task Removal_erases_every_file_of_the_set_fetched_or_drawn_and_nothing_else()
    {
        var (owner, _) = await SignedInAsync("dev-user-1", "Camille Test");
        using var content = new MultipartFormDataContent { { new ByteArrayContent(TestImages.Jpeg()), "file", "me.jpg" } };
        Assert.Equal(HttpStatusCode.OK, (await owner.PutAsync("/api/v1/me/photo", content, Ct)).StatusCode);
        var othersFile = await WithDbAsync(db => db.Users.Select(u => u.PhotoFileName!).SingleAsync(Ct));

        // Fetched pictures of every kind, and some that failed and are drawn.
        var entries = new[]
        {
            Entry(DogSlots[0].Id), Entry(DogSlots[1].Id), Entry("member:marie-schmitt"), Entry("cover:marie-schmitt"),
            Entry("souvenir:julie-snow:0"), Entry("page:club-sundgau:0"),
        };
        Factory.DemoPhotos.Manifest.AddRange(entries);
        var sources = Sources();
        Factory.DemoPhotos.Respond = request => request.RequestUri!.ToString() == entries[1].Url
            ? new HttpResponseMessage(HttpStatusCode.NotFound)
            : sources(request);
        var result = await GenerateAsync(photos: true);
        Assert.Equal(1, result.PhotosFailed);

        // Before: the files of the set are exactly the ones its rows name (nothing shared, nothing orphaned) plus the other account's.
        var named = await WithDbAsync(async db => (await db.Users.Where(u => u.PhotoFileName != null).Select(u => u.PhotoFileName!).ToListAsync(Ct))
            .Concat(await db.Users.Where(u => u.CoverPhotoFileName != null).Select(u => u.CoverPhotoFileName!).ToListAsync(Ct))
            .Concat(await db.Dogs.Where(d => d.PhotoFileName != null).Select(d => d.PhotoFileName!).ToListAsync(Ct))
            .Concat((await db.Photos.Where(p => p.PurgedAt == null).Select(p => new { p.FileName, p.ThumbnailFileName }).ToListAsync(Ct)).SelectMany(p => new[] { p.FileName, p.ThumbnailFileName }))
            .ToList());
        var onDisk = StoredPhotoFiles().Select(f => Path.GetFileName(f)).Order().ToList();
        Assert.Equal(named.Append(othersFile).Distinct().Order().ToList(), onDisk);

        await RemoveAsync();

        // After: only the other account's photo is left, and still served.
        Assert.Equal([othersFile], StoredPhotoFiles().Select(f => Path.GetFileName(f)).ToList());
        Assert.Equal(HttpStatusCode.OK, (await CreateClient().GetAsync(PhotoUrls.Of(othersFile), Ct)).StatusCode);
    }

    [Fact]
    public void The_defaults_leave_time_for_the_whole_set_and_no_pack()
    {
        var options = new DemoPhotoOptions();

        Assert.Equal((TimeSpan.FromSeconds(180), 4, ""), (options.TotalTimeout, options.MaxParallelDownloads, options.PackDirectory));
        Assert.Equal(2, DemoPhotoFetcher.ParallelWikimediaDownloads);
    }

    /// <summary>An entry of the test manifest for a slot of the set, with an address of its own.</summary>
    private static DemoPhotoEntry Entry(string slotId, string source = "wikimedia", string host = Wikimedia)
    {
        var slot = Slots[slotId];
        var id = Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(slotId)))[..16];
        return new DemoPhotoEntry(
            slotId, source, id, source == "pixabay" ? null : $"https://{host}/test/{id}.png", $"https://example.org/{id}", "Someone",
            source == "pixabay" ? "Pixabay" : "CC0", slot.Kind == DemoSlotKind.Dog ? slot.Breeds[0] : null, slot.Scene);
    }

    /// <summary>Every address serves its own picture, DiceBear one per seed.</summary>
    private static Func<HttpRequestMessage, HttpResponseMessage> Sources() => request =>
        FakeDemoPhotoServer.Image(PictureOf(request.RequestUri!.Host == DiceBear ? Seed(request) : request.RequestUri.ToString()));

    private static string Seed(HttpRequestMessage request) => QueryHelpers.ParseQuery(request.RequestUri!.Query)["seed"].ToString();

    private static SKColor ColorFor(string key)
    {
        var hash = SHA256.HashData(Encoding.UTF8.GetBytes(key));
        return new SKColor(hash[0], hash[1], hash[2]);
    }

    /// <summary>A PNG of one colour, which tells the key apart and survives the cleaning exactly (lossless).</summary>
    private static byte[] PictureOf(string key)
    {
        using var bitmap = new SKBitmap(64, 64);
        bitmap.Erase(ColorFor(key));
        using var data = bitmap.Encode(SKEncodedImageFormat.Png, 100);
        return data.ToArray();
    }

    private async Task<SKColor> ColorAsync(string file, UzuApiFactory? factory = null)
    {
        using var bitmap = SKBitmap.Decode(await File.ReadAllBytesAsync(Path.Combine((factory ?? Factory).PhotoPath, file), Ct));
        return bitmap.GetPixel(0, 0);
    }

    private void WritePack(DemoPhotoEntry entry, string extension, byte[] content) =>
        File.WriteAllBytes(Path.Combine(_pack, $"{entry.Source}-{entry.SourceId}{extension}"), content);

    /// <summary>The stored file of a slot, found in the database.</summary>
    private Task<string> FileOfAsync(string slotId) => WithDbAsync(async db =>
    {
        var slot = Slots[slotId];
        var key = slotId[(slotId.IndexOf(':') + 1)..];
        switch (slot.Kind)
        {
            case DemoSlotKind.Dog:
                var (owner, name) = (key[..key.IndexOf('/')], key[(key.IndexOf('/') + 1)..]);
                return await db.Dogs.Where(d => d.Name == name && d.Members.Any(m => m.IsPrimary && m.User.ProviderSubject == "demo-" + owner))
                    .Select(d => d.PhotoFileName!).SingleAsync(Ct);
            case DemoSlotKind.Member:
                return await db.Users.Where(u => u.ProviderSubject == "demo-" + key).Select(u => u.PhotoFileName!).SingleAsync(Ct);
            case DemoSlotKind.Cover:
                return await db.Users.Where(u => u.ProviderSubject == "demo-" + key).Select(u => u.CoverPhotoFileName!).SingleAsync(Ct);
            default:
                var position = int.Parse(key[(key.IndexOf(':') + 1)..], System.Globalization.CultureInfo.InvariantCulture);
                var photos = slot.Kind == DemoSlotKind.Souvenir
                    ? db.Photos.Where(p => p.Souvenir!.Text == slot.Text)
                    : db.Photos.Where(p => p.Organization!.Name == slot.Subject);
                return await photos.Where(p => p.Position == position).Select(p => p.FileName).SingleAsync(Ct);
        }
    });

    /// <summary>Every person and every dog has a stored picture, and no two rows share a file.</summary>
    private async Task AssertEveryoneHasAPictureAsync(UzuApiFactory? factory = null)
    {
        var files = await WithDbAsync(async db => (await db.Users.Where(u => u.ProviderSubject.StartsWith("demo-")).Select(u => u.PhotoFileName).ToListAsync(Ct))
            .Concat(await db.Dogs.Select(d => d.PhotoFileName).ToListAsync(Ct))
            .ToList());
        Assert.Equal(TablePeopleCount + TableDogCount, files.Count);
        Assert.All(files, f => Assert.True(f is not null && File.Exists(Path.Combine((factory ?? Factory).PhotoPath, f)), f));
        Assert.Equal(files.Count, files.Distinct().Count());
    }

    /// <summary>The files of every picture of the set (avatars, dogs, covers, photos of souvenirs and pages) all differ.</summary>
    private async Task AssertNoPictureIsUsedTwiceAsync()
    {
        var files = await WithDbAsync(async db => (await db.Users.Where(u => u.ProviderSubject.StartsWith("demo-")).Select(u => u.PhotoFileName!).ToListAsync(Ct))
            .Concat(await db.Users.Where(u => u.CoverPhotoFileName != null).Select(u => u.CoverPhotoFileName!).ToListAsync(Ct))
            .Concat(await db.Dogs.Select(d => d.PhotoFileName!).ToListAsync(Ct))
            .Concat(await db.Photos.Where(p => p.PurgedAt == null).Select(p => p.FileName).ToListAsync(Ct))
            .ToList());
        var hashes = new List<string>(files.Count);
        foreach (var file in files)
        {
            hashes.Add(Convert.ToHexString(SHA256.HashData(await File.ReadAllBytesAsync(Path.Combine(Factory.PhotoPath, file), Ct))));
        }

        Assert.Equal(files.Count, hashes.Distinct().Count());
    }

    private Task<Host> HostAsync(params DemoPhotoEntry[] entries) => HostWithAsync([], entries);

    /// <summary>A host of its own, with the photo pack of the test (unless <paramref name="settings"/> says otherwise) and its own manifest.</summary>
    private async Task<Host> HostWithAsync(Dictionary<string, string?> settings, params DemoPhotoEntry[] entries)
    {
        var signedIn = await SignInDevAsync("bob", "Bob");
        settings.TryAdd("DemoData:Photos:PackDirectory", _pack);
        var factory = new UzuApiFactory(Fixture.ConnectionString, settings);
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

        public ValueTask DisposeAsync() => Factory.DisposeAsync();
    }
}
