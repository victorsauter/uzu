using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Uzu.Api.Features.DemoData;
using Uzu.Api.Tests.Infrastructure;
using Microsoft.AspNetCore.WebUtilities;
using Microsoft.EntityFrameworkCore;

namespace Uzu.Api.Tests.DemoData;

/// <summary>Demo photos against fake photo sources: nothing leaves the machine.</summary>
public sealed class DemoPhotoTests(ApiFixture fixture) : DemoDataTestBase(fixture)
{
    /// <summary>The breed whose photo the fake Commons describes as non-free: it must be skipped.</summary>
    private const string NonFreeTitle = "Pug";

    /// <summary>The breed article of each demo dog, null for a mixed breed (nothing to download), in the order of the tables.</summary>
    private static List<string?> DogTitles { get; } = DemoPeople.Owners.Concat(DemoPeople.Educators)
        .SelectMany(p => p.Dogs)
        .Select(d => DemoBreeds.ByName[d.Breed].WikipediaTitle)
        .ToList();

    /// <summary>Downloads tried for people: one avatar each.</summary>
    private static int PeopleDownloads => TablePeopleCount;

    /// <summary>Downloads tried for dogs: the dogs of a breed that has an article (a breed shared by several dogs is downloaded once).</summary>
    private static int DogDownloads => DogTitles.Count(t => t is not null);

    private static int NonFreeDogs => DogTitles.Count(t => t == NonFreeTitle);

    /// <summary>The batches of breeds looked up, as the generator forms them: the most shared breeds first, <see cref="DemoPhotoOptions.LookupBatchSize"/> per batch (10 in this host).</summary>
    private static string[][] Batches { get; } = DogTitles.OfType<string>().GroupBy(t => t).OrderByDescending(g => g.Count()).ThenBy(g => g.Key, StringComparer.Ordinal).Select(g => g.Key).Chunk(10).ToArray();

    private static int RequestsTo(IEnumerable<HttpRequestMessage> requests, string host) => requests.Count(r => r.RequestUri!.Host == host);

    /// <summary>Every person and every dog has a stored picture, and no two rows share a file.</summary>
    private async Task AssertEveryoneHasAPictureAsync()
    {
        var files = await WithDbAsync(async db => (await db.Users.Select(u => u.PhotoFileName).ToListAsync(Ct))
            .Concat(await db.Dogs.Select(d => d.PhotoFileName).ToListAsync(Ct))
            .ToList());
        Assert.Equal(TablePeopleCount + TableDogCount, files.Count);
        Assert.All(files, f => Assert.True(f is not null && File.Exists(Path.Combine(Factory.PhotoPath, f)), f));
        Assert.Equal(files.Count, files.Distinct().Count());
    }

    [Fact]
    public async Task Photos_are_fetched_checked_and_stored_for_every_person_and_dog()
    {
        Factory.DemoPhotos.Respond = PhotoSources();

        var result = await GenerateAsync(photos: true);

        // Every download succeeds but the breed whose photo is not free (and the mixed breeds have none): drawn pictures take their place.
        Assert.True(result.PhotosRequested);
        Assert.Equal(PeopleDownloads + DogDownloads - NonFreeDogs, result.PhotosStored);
        Assert.Equal(NonFreeDogs, result.PhotosFailed);
        Assert.Equal(TablePeopleCount + TableDogCount, result.Counts.Photos);
        Assert.Equal(TablePeopleCount + TableDogCount + await V2FileCountAsync(), StoredPhotoFiles().Length);
        await AssertEveryoneHasAPictureAsync();

        // Served like any uploaded photo: the downloaded avatar of Marie is a PNG, the drawn picture of Pruneau (a Pug) a JPEG.
        var marie = (await StatusAsync()).Accounts.Single(a => a.Subject == "demo-marie-schmitt");
        var photo = await CreateClient().GetAsync(marie.PhotoUrl, Ct);
        Assert.Equal(HttpStatusCode.OK, photo.StatusCode);
        Assert.Equal("image/png", photo.Content.Headers.ContentType?.MediaType);
        var pruneau = await WithDbAsync(db => db.Dogs.Where(d => d.Name == "Pruneau").Select(d => d.PhotoFileName!).SingleAsync(Ct));
        Assert.EndsWith(".jpg", pruneau, StringComparison.Ordinal);
    }

    [Fact]
    public async Task A_failed_breed_lookup_gives_the_dogs_a_drawn_picture_and_nobody_is_left_without_one()
    {
        var sources = PhotoSources();
        Factory.DemoPhotos.Respond = request => request.RequestUri!.Host == "en.wikipedia.org"
            ? new HttpResponseMessage(HttpStatusCode.TooManyRequests)
            : sources(request);

        var result = await GenerateAsync(photos: true);

        // The avatars are downloaded, every lookup failed after its three attempts, and the dogs are drawn.
        Assert.Equal(PeopleDownloads, result.PhotosStored);
        Assert.Equal(DogDownloads, result.PhotosFailed);
        Assert.Equal(TablePeopleCount + TableDogCount, result.Counts.Photos);
        Assert.Equal(Batches.Length * 3, RequestsTo(Factory.DemoPhotos.Requests, "en.wikipedia.org"));
        Assert.Equal(0, RequestsTo(Factory.DemoPhotos.Requests, "upload.wikimedia.org"));
        Assert.Equal(TablePeopleCount + TableDogCount + await V2FileCountAsync(), StoredPhotoFiles().Length);
        await AssertEveryoneHasAPictureAsync();
    }

    [Fact]
    public async Task A_lookup_that_fails_once_is_tried_again()
    {
        var sources = PhotoSources();
        var attempts = new System.Collections.Concurrent.ConcurrentDictionary<string, int>();
        Factory.DemoPhotos.Respond = request =>
        {
            if (request.RequestUri!.Host is "en.wikipedia.org" or "commons.wikimedia.org" && attempts.AddOrUpdate(request.RequestUri.ToString(), 1, (_, n) => n + 1) == 1)
            {
                // The first request of each lookup: a cold connection (timeout), a server error.
                return request.RequestUri.Host == "en.wikipedia.org"
                    ? throw new TaskCanceledException("The request timed out.")
                    : new HttpResponseMessage(HttpStatusCode.ServiceUnavailable);
            }

            return sources(request);
        };

        var result = await GenerateAsync(photos: true);

        Assert.Equal(PeopleDownloads + DogDownloads - NonFreeDogs, result.PhotosStored);
        Assert.Equal(NonFreeDogs, result.PhotosFailed);
        Assert.All(attempts.Values, n => Assert.Equal(2, n));
        await AssertEveryoneHasAPictureAsync();
    }

    [Fact]
    public async Task A_download_that_times_out_is_tried_again_then_drawn_instead()
    {
        var sources = PhotoSources();
        Factory.DemoPhotos.Respond = request => request.RequestUri!.Host == "upload.wikimedia.org"
            ? throw new TaskCanceledException("The request timed out.")
            : sources(request);

        var result = await GenerateAsync(photos: true);

        var freeBreeds = DogTitles.OfType<string>().Where(t => t != NonFreeTitle).Distinct().Count();
        Assert.Equal(PeopleDownloads, result.PhotosStored);
        Assert.Equal(DogDownloads, result.PhotosFailed);
        Assert.Equal(freeBreeds * new DemoPhotoOptions().DownloadAttempts, RequestsTo(Factory.DemoPhotos.Requests, "upload.wikimedia.org"));
        await AssertEveryoneHasAPictureAsync();
    }

    [Fact]
    public async Task Downloads_that_do_not_fit_in_the_total_time_are_drawn_instead()
    {
        var signedIn = await SignInDevAsync("bob", "Bob");
        await using var factory = new UzuApiFactory(Fixture.ConnectionString, new Dictionary<string, string?> { ["DemoData:Photos:TotalTimeout"] = "00:00:01" });
        var sources = PhotoSources();
        factory.DemoPhotos.Respond = request =>
        {
            if (request.RequestUri!.Host == "upload.wikimedia.org")
            {
                Thread.Sleep(300); // A slow source: only a few breed photos arrive within the second.
            }

            return sources(request);
        };
        var client = factory.CreateClient();
        client.DefaultRequestHeaders.Authorization = new("Bearer", signedIn.AccessToken);

        var started = DateTimeOffset.UtcNow;
        var response = await client.PostAsJsonAsync(Url, new { photos = true }, Ct);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var result = (await response.Content.ReadFromJsonAsync<DemoDataGenerationResponse>(Json, Ct))!;
        Assert.InRange(DateTimeOffset.UtcNow - started, TimeSpan.Zero, TimeSpan.FromSeconds(30));
        Assert.True(result.PhotosStored >= PeopleDownloads); // The avatars are quick.
        Assert.True(result.PhotosFailed > DogDownloads / 2);
        Assert.Equal(PeopleDownloads + DogDownloads, result.PhotosStored + result.PhotosFailed);
        Assert.Equal(TablePeopleCount + TableDogCount, result.Counts.Photos);
        await WithDbAsync(async db =>
        {
            Assert.Equal(0, await db.Users.CountAsync(u => u.ProviderSubject.StartsWith("demo-") && u.PhotoFileName == null, Ct));
            Assert.Equal(0, await db.Dogs.CountAsync(d => d.PhotoFileName == null, Ct));
        });
    }

    [Fact]
    public async Task A_batch_that_cannot_be_looked_up_only_costs_its_own_dogs_their_download()
    {
        Assert.True(Batches.Length > 2);
        var lost = Batches[1];
        var sources = PhotoSources();
        Factory.DemoPhotos.Respond = request => request.RequestUri!.Host == "en.wikipedia.org"
            && QueryHelpers.ParseQuery(request.RequestUri.Query)["titles"].ToString().Split('|').Intersect(lost).Any()
            ? new HttpResponseMessage(HttpStatusCode.InternalServerError)
            : sources(request);

        var result = await GenerateAsync(photos: true);

        var lostDogs = DogTitles.Count(t => t is not null && lost.Contains(t));
        var nonFreeInLostBatch = lost.Contains(NonFreeTitle) ? NonFreeDogs : 0;
        Assert.Equal(PeopleDownloads + DogDownloads - NonFreeDogs - lostDogs + nonFreeInLostBatch, result.PhotosStored);
        Assert.Equal(NonFreeDogs + lostDogs - nonFreeInLostBatch, result.PhotosFailed);
        await AssertEveryoneHasAPictureAsync();
    }

    [Fact]
    public async Task A_breed_shared_by_several_dogs_is_downloaded_once_and_stored_for_each_dog()
    {
        Factory.DemoPhotos.Respond = PhotoSources();

        var result = await GenerateAsync(photos: true);

        // One download per breed photo, whatever the number of dogs of that breed.
        var downloads = Factory.DemoPhotos.Requests.Where(r => r.RequestUri!.Host == "upload.wikimedia.org").Select(r => r.RequestUri!.ToString()).ToList();
        var freeBreeds = DogTitles.OfType<string>().Where(t => t != NonFreeTitle).Distinct().Count();
        Assert.True(freeBreeds < DogDownloads - NonFreeDogs, "The demo set has breeds shared by several dogs.");
        Assert.Equal(freeBreeds, downloads.Count);
        Assert.Equal(downloads.Count, downloads.Distinct().Count());

        // Each dog stores its own file (removal deletes files row by row), with the same content as the other dogs of the breed.
        Assert.Equal(PeopleDownloads + DogDownloads - NonFreeDogs, result.PhotosStored);
        var dogs = await WithDbAsync(db => db.Dogs.Where(d => d.Breed == "Labrador").Select(d => d.PhotoFileName!).ToListAsync(Ct));
        Assert.True(dogs.Count > 1);
        Assert.Equal(dogs.Count, dogs.Distinct().Count());
        var contents = new List<byte[]>();
        foreach (var file in dogs)
        {
            contents.Add(await File.ReadAllBytesAsync(Path.Combine(Factory.PhotoPath, file), Ct));
        }

        Assert.All(contents, c => Assert.Equal(contents[0], c));
        await AssertEveryoneHasAPictureAsync();
    }

    [Fact]
    public async Task Breed_photos_are_requested_as_thumbnails_never_as_originals()
    {
        Factory.DemoPhotos.Respond = PhotoSources();

        await GenerateAsync(photos: true);

        var lookups = Factory.DemoPhotos.Requests.Where(r => r.RequestUri!.Host == "en.wikipedia.org").ToList();
        Assert.NotEmpty(lookups);
        Assert.All(lookups, r => Assert.Equal("500", QueryHelpers.ParseQuery(r.RequestUri!.Query)["pithumbsize"].ToString()));
        var downloads = Factory.DemoPhotos.Requests.Where(r => r.RequestUri!.Host == "upload.wikimedia.org").ToList();
        Assert.NotEmpty(downloads);
        Assert.All(downloads, r => Assert.Contains("/thumb/", r.RequestUri!.AbsolutePath, StringComparison.Ordinal));
    }

    [Fact]
    public async Task Breed_lookups_go_one_at_a_time_because_wikimedia_limits_anonymous_api_clients()
    {
        var sources = PhotoSources();
        var inFlight = 0;
        var maxInFlight = 0;
        Factory.DemoPhotos.Respond = request =>
        {
            if (request.RequestUri!.Host is not ("en.wikipedia.org" or "commons.wikimedia.org"))
            {
                return sources(request);
            }

            var now = Interlocked.Increment(ref inFlight);
            Interlocked.Exchange(ref maxInFlight, Math.Max(Volatile.Read(ref maxInFlight), now));
            Thread.Sleep(30);
            Interlocked.Decrement(ref inFlight);
            return sources(request);
        };

        var result = await GenerateAsync(photos: true);

        Assert.Equal(1, maxInFlight);
        Assert.Equal(PeopleDownloads + DogDownloads - NonFreeDogs, result.PhotosStored);
    }

    [Fact]
    public void The_default_set_needs_few_lookup_requests_to_stay_under_the_rate_limit()
    {
        // About 10 API requests a minute are allowed to an anonymous client: the whole set must fit in well under that.
        var batches = DogTitles.OfType<string>().Distinct().Chunk(new DemoPhotoOptions().LookupBatchSize).Count();
        Assert.True(batches * 2 <= 4, $"{batches} batches");
        Assert.True(new DemoPhotoOptions().TotalTimeout >= TimeSpan.FromSeconds(60));
    }

    [Fact]
    public async Task A_lookup_throttled_with_a_short_retry_after_waits_and_succeeds()
    {
        var sources = PhotoSources();
        var attempts = new System.Collections.Concurrent.ConcurrentDictionary<string, int>();
        Factory.DemoPhotos.Respond = request =>
        {
            if (request.RequestUri!.Host is "en.wikipedia.org" or "commons.wikimedia.org"
                && attempts.AddOrUpdate(request.RequestUri.ToString(), 1, (_, n) => n + 1) == 1)
            {
                return new HttpResponseMessage(HttpStatusCode.TooManyRequests) { Headers = { RetryAfter = new(TimeSpan.FromMilliseconds(10)) } };
            }

            return sources(request);
        };

        var result = await GenerateAsync(photos: true);

        Assert.Equal(PeopleDownloads + DogDownloads - NonFreeDogs, result.PhotosStored);
        Assert.Equal(NonFreeDogs, result.PhotosFailed);
        Assert.All(attempts.Values, n => Assert.Equal(2, n));
    }

    [Fact]
    public async Task A_lookup_throttled_for_longer_than_the_limit_is_not_retried_and_the_dogs_are_drawn()
    {
        var sources = PhotoSources();
        Factory.DemoPhotos.Respond = request => request.RequestUri!.Host == "en.wikipedia.org"
            ? new HttpResponseMessage(HttpStatusCode.TooManyRequests) { Headers = { RetryAfter = new(TimeSpan.FromHours(1)) } }
            : sources(request);
        var started = DateTimeOffset.UtcNow;

        var result = await GenerateAsync(photos: true);

        Assert.InRange(DateTimeOffset.UtcNow - started, TimeSpan.Zero, TimeSpan.FromSeconds(30));
        Assert.Equal(Batches.Length, RequestsTo(Factory.DemoPhotos.Requests, "en.wikipedia.org"));
        Assert.Equal(PeopleDownloads, result.PhotosStored);
        Assert.Equal(DogDownloads, result.PhotosFailed);
        await AssertEveryoneHasAPictureAsync();
    }

    [Fact]
    public async Task The_breeds_with_the_most_dogs_are_looked_up_first_so_that_a_budget_cut_costs_the_fewest_pictures()
    {
        Factory.DemoPhotos.Respond = PhotoSources();

        await GenerateAsync(photos: true);

        var mostShared = DogTitles.OfType<string>().GroupBy(t => t).OrderByDescending(g => g.Count()).First().Key;
        var first = Factory.DemoPhotos.Requests.First(r => r.RequestUri!.Host == "en.wikipedia.org");
        Assert.Equal(mostShared, QueryHelpers.ParseQuery(first.RequestUri!.Query)["titles"].ToString().Split('|')[0]);
    }

    [Fact]
    public async Task A_second_generation_reuses_the_lookups_of_the_first_instead_of_asking_wikimedia_again()
    {
        var signedIn = await SignInDevAsync("bob", "Bob");
        await using var factory = new UzuApiFactory(Fixture.ConnectionString, new Dictionary<string, string?> { ["DemoData:Photos:LookupCacheLifetime"] = "01:00:00" });
        factory.DemoPhotos.Respond = PhotoSources();
        var client = factory.CreateClient();
        client.DefaultRequestHeaders.Authorization = new("Bearer", signedIn.AccessToken);

        Assert.Equal(HttpStatusCode.OK, (await client.PostAsJsonAsync(Url, new { photos = true }, Ct)).StatusCode);
        var lookups = RequestsTo(factory.DemoPhotos.Requests, "en.wikipedia.org") + RequestsTo(factory.DemoPhotos.Requests, "commons.wikimedia.org");
        Assert.Equal(Batches.Length * 2, lookups);

        var response = await client.PostAsJsonAsync(Url, new { photos = true }, Ct);
        var result = (await response.Content.ReadFromJsonAsync<DemoDataGenerationResponse>(Json, Ct))!;

        // No new lookup request, and every photo is still downloaded (a non-free breed is remembered as such).
        Assert.Equal(lookups, RequestsTo(factory.DemoPhotos.Requests, "en.wikipedia.org") + RequestsTo(factory.DemoPhotos.Requests, "commons.wikimedia.org"));
        Assert.Equal(PeopleDownloads + DogDownloads - NonFreeDogs, result.PhotosStored);
        Assert.Equal(NonFreeDogs, result.PhotosFailed);
    }

    [Fact]
    public async Task Requests_to_the_photo_sources_carry_no_user_data()
    {
        Factory.DemoPhotos.Respond = PhotoSources();

        await GenerateAsync(photos: true);

        var requests = Factory.DemoPhotos.Requests.ToList();
        Assert.All(requests, r =>
        {
            Assert.Equal(HttpMethod.Get, r.Method);
            Assert.Equal("https", r.RequestUri!.Scheme);
            Assert.Null(r.Headers.Authorization);
            Assert.False(r.Headers.Contains("Cookie"));
            Assert.Equal("uzu-demo-data/1.0 (development seed data)", string.Join(" ", r.Headers.GetValues("User-Agent")));
            Assert.Contains(r.RequestUri.Host, new[] { "api.dicebear.com", "en.wikipedia.org", "commons.wikimedia.org", "upload.wikimedia.org" });
        });

        // Avatars are seeded with the fictional demo subject only; each batch of breeds takes two lookup requests.
        var avatars = requests.Where(r => r.RequestUri!.Host == "api.dicebear.com").ToList();
        Assert.Equal(PeopleDownloads, avatars.Count);
        Assert.All(avatars, r => Assert.StartsWith("demo-", QueryHelpers.ParseQuery(r.RequestUri!.Query)["seed"].ToString(), StringComparison.Ordinal));
        Assert.Equal(Batches.Length, RequestsTo(requests, "en.wikipedia.org"));
        Assert.Equal(Batches.Length, RequestsTo(requests, "commons.wikimedia.org"));
    }

    [Fact]
    public async Task Network_errors_and_invalid_images_never_make_the_generation_fail()
    {
        var sources = PhotoSources();
        var count = 0;
        Factory.DemoPhotos.Respond = request =>
        {
            var n = Interlocked.Increment(ref count);
            return request.RequestUri!.Host switch
            {
                "en.wikipedia.org" or "commons.wikimedia.org" => sources(request),
                _ when n % 3 == 0 => throw new HttpRequestException("Connection reset"),
                _ when n % 3 == 1 => FakeDemoPhotoServer.Image(TestImages.Text(), "image/png"),
                _ => sources(request),
            };
        };

        var result = await GenerateAsync(photos: true);

        // Whatever fails, a downloaded picture or a drawn one: nobody is left without.
        Assert.True(result.PhotosStored > 0);
        Assert.True(result.PhotosFailed > 0);
        Assert.Equal(PeopleDownloads + DogDownloads, result.PhotosStored + result.PhotosFailed);
        Assert.Equal(TablePeopleCount + TableDogCount + await V2FileCountAsync(), StoredPhotoFiles().Length);
        Assert.Equal(TablePeopleCount, result.Counts.Owners + result.Counts.Educators);
        await AssertEveryoneHasAPictureAsync();
    }

    [Fact]
    public async Task Downloaded_photos_are_cleaned_like_uploaded_ones()
    {
        var sources = PhotoSources();
        Factory.DemoPhotos.Respond = request => request.RequestUri!.Host == "api.dicebear.com"
            ? FakeDemoPhotoServer.Image(TestImages.JpegWithMetadata(orientation: 6, width: 4000, height: 3000), "image/jpeg")
            : sources(request);

        var result = await GenerateAsync(photos: true);

        Assert.True(result.PhotosStored > 0);
        var files = StoredPhotoFiles();
        Assert.NotEmpty(files);
        foreach (var file in files)
        {
            var bytes = await File.ReadAllBytesAsync(file, Ct);
            Assert.False(TestImages.Contains(bytes, TestImages.GpsMarker), file);
            Assert.False(TestImages.Contains(bytes, TestImages.CommentMarker), file);
        }

        // The 4000 × 3000 avatars were turned upright (portrait) and scaled down.
        var marie = (await StatusAsync()).Accounts.Single(a => a.Subject == "demo-marie-schmitt");
        using var avatar = SkiaSharp.SKBitmap.Decode(await (await CreateClient().GetAsync(marie.PhotoUrl, Ct)).Content.ReadAsByteArrayAsync(Ct));
        Assert.Equal((1536, 2048), (avatar.Width, avatar.Height));
    }

    [Fact]
    public async Task An_unreachable_wikipedia_only_skips_the_dog_photos()
    {
        var sources = PhotoSources();
        Factory.DemoPhotos.Respond = request => request.RequestUri!.Host == "en.wikipedia.org"
            ? new HttpResponseMessage(HttpStatusCode.TooManyRequests)
            : sources(request);

        var result = await GenerateAsync(photos: true);

        Assert.Equal(PeopleDownloads, result.PhotosStored);
        Assert.Equal(DogDownloads, result.PhotosFailed);
        await AssertEveryoneHasAPictureAsync();
    }

    [Fact]
    public async Task A_throttled_download_is_tried_again()
    {
        var sources = PhotoSources();
        var throttled = new System.Collections.Concurrent.ConcurrentDictionary<string, int>();
        Factory.DemoPhotos.Respond = request =>
        {
            var url = request.RequestUri!.ToString();
            if (request.RequestUri.Host == "upload.wikimedia.org" && throttled.AddOrUpdate(url, 1, (_, n) => n + 1) == 1)
            {
                return new HttpResponseMessage(HttpStatusCode.TooManyRequests) { Headers = { RetryAfter = new(TimeSpan.Zero) } };
            }

            return sources(request);
        };

        var result = await GenerateAsync(photos: true);

        Assert.Equal(PeopleDownloads + DogDownloads - NonFreeDogs, result.PhotosStored);
        Assert.All(throttled.Values, n => Assert.Equal(2, n));
    }

    [Fact]
    public async Task Removal_and_regeneration_delete_the_photo_files_of_demo_accounts()
    {
        Factory.DemoPhotos.Respond = PhotoSources();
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
    public async Task Removal_keeps_the_photos_of_other_accounts()
    {
        var (owner, _) = await SignedInAsync("dev-user-1", "Camille Test");
        using var content = new MultipartFormDataContent { { new ByteArrayContent(TestImages.Jpeg()), "file", "me.jpg" } };
        Assert.Equal(HttpStatusCode.OK, (await owner.PutAsync("/api/v1/me/photo", content, Ct)).StatusCode);
        Factory.DemoPhotos.Respond = PhotoSources();
        await GenerateAsync(photos: true);

        await RemoveAsync();

        var file = Assert.Single(StoredPhotoFiles());
        Assert.Equal(await WithDbAsync(db => db.Users.Select(u => u.PhotoFileName).SingleAsync(Ct)), Path.GetFileName(file));
    }

    [Fact]
    public async Task Removal_erases_every_file_of_the_set_downloaded_copied_or_drawn_and_nothing_else()
    {
        var (owner, _) = await SignedInAsync("dev-user-1", "Camille Test");
        using var content = new MultipartFormDataContent { { new ByteArrayContent(TestImages.Jpeg()), "file", "me.jpg" } };
        Assert.Equal(HttpStatusCode.OK, (await owner.PutAsync("/api/v1/me/photo", content, Ct)).StatusCode);
        var othersFile = await WithDbAsync(db => db.Users.Select(u => u.PhotoFileName!).SingleAsync(Ct));

        // Downloaded avatars and breed photos (a copy per dog), the drawn pictures of a failed batch and of a non-free photo.
        var sources = PhotoSources();
        var lost = Batches[0];
        Factory.DemoPhotos.Respond = request => request.RequestUri!.Host == "commons.wikimedia.org"
            && QueryHelpers.ParseQuery(request.RequestUri.Query)["titles"].ToString().Split('|').Any(t => lost.Any(l => t.Contains(FileName(l), StringComparison.Ordinal)))
            ? new HttpResponseMessage(HttpStatusCode.BadGateway)
            : sources(request);
        var result = await GenerateAsync(photos: true);
        Assert.True(result.PhotosStored > 0);
        Assert.True(result.PhotosFailed > NonFreeDogs);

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
        Assert.Equal(HttpStatusCode.OK, (await CreateClient().GetAsync(Uzu.Api.Features.Photos.PhotoUrls.Of(othersFile), Ct)).StatusCode);
    }

    [Theory]
    [InlineData("CC BY-SA 4.0", true)]
    [InlineData("CC BY 2.0", true)]
    [InlineData("CC0", true)]
    [InlineData("Public domain", true)]
    [InlineData("Copyrighted free use", true)]
    [InlineData("CC BY-NC 2.0", false)]
    [InlineData("CC BY-ND 3.0", false)]
    [InlineData("Fair use", false)]
    [InlineData("", false)]
    public void Only_free_licences_are_accepted(string licence, bool free) =>
        Assert.Equal(free, DemoPhotoFetcher.IsFreeLicence(licence));

    /// <summary>
    /// Fake DiceBear (PNG avatars), Wikipedia (a Commons thumbnail per article), Commons (a free
    /// licence, except for <see cref="NonFreeTitle"/>) and Commons thumbnails (JPEG photos).
    /// </summary>
    private static Func<HttpRequestMessage, HttpResponseMessage> PhotoSources() => request =>
    {
        var uri = request.RequestUri!;
        var query = QueryHelpers.ParseQuery(uri.Query);
        switch (uri.Host)
        {
            case "api.dicebear.com":
                return FakeDemoPhotoServer.Image(TestImages.Png());
            case "en.wikipedia.org":
                var pages = query["titles"].ToString().Split('|').Select(title => new
                {
                    title,
                    pageimage = FileName(title),
                    thumbnail = new { source = $"https://upload.wikimedia.org/wikipedia/commons/thumb/a/ab/{FileName(title)}/500px-{FileName(title)}" },
                });
                return FakeDemoPhotoServer.Json(JsonSerializer.Serialize(new { batchcomplete = true, query = new { pages } }));
            case "commons.wikimedia.org":
                var files = query["titles"].ToString().Split('|').Select(title => new
                {
                    title = title.Replace('_', ' '),
                    imageinfo = new[]
                    {
                        new { extmetadata = new { LicenseShortName = new { value = title.Contains(FileName(NonFreeTitle), StringComparison.Ordinal) ? "Fair use" : "CC BY-SA 4.0" } } },
                    },
                });
                return FakeDemoPhotoServer.Json(JsonSerializer.Serialize(new { batchcomplete = true, query = new { pages = files } }));
            case "upload.wikimedia.org":
                return FakeDemoPhotoServer.Image(TestImages.Jpeg(4096), "image/jpeg");
            default:
                return new HttpResponseMessage(HttpStatusCode.NotFound);
        }
    };

    private static string FileName(string title) => title.Replace(' ', '_').Replace("(", "", StringComparison.Ordinal).Replace(")", "", StringComparison.Ordinal) + ".jpg";
}
