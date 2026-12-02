using System.Collections.Concurrent;
using System.Diagnostics;
using System.Net;
using System.Text.Json;
using Uzu.Api.Features.Photos;
using Uzu.Api.Infrastructure.Storage;
using Microsoft.Extensions.Options;

namespace Uzu.Api.Features.DemoData;

/// <summary>An image of Commons: file name, address of its 500 px thumbnail, type, size of the original and licence.</summary>
internal sealed record CommonsImage(string File, Uri Url, string Mime, int Width, int Height, string Licence);

/// <param name="StoredFiles">Names of the files saved in <see cref="IPhotoStorage"/>, to delete if the generation fails.</param>
/// <param name="Failed">Pictures that were not downloaded (and are drawn instead).</param>
internal sealed record DemoPhotoResult(IReadOnlyList<string> StoredFiles, int Failed);

/// <summary>
/// Downloads the demo photos at generation time (ADR 0027), from sources that need no account
/// or key and allow this use:
/// <list type="bullet">
/// <item>people: illustrated avatars of DiceBear's « Notionists » style (CC0 1.0), seeded with the demo subject;</item>
/// <item>dogs: the lead photo of the breed's English Wikipedia article, kept only when hosted on
/// Wikimedia Commons under a free licence (CC0, public domain, CC BY, CC BY-SA, « copyrighted free use »).</item>
/// </list>
/// Requests carry no user data. Each image goes through the checks and the cleaning of uploaded photos (size,
/// real format, decoding and re-encoding without metadata, ADR 0032) before being stored. Any failure only leaves that picture
/// without a download: <see cref="DemoImages"/> draws it instead, so that nobody is left without a picture.
/// <para>
/// Breeds are looked up in batches, one request at a time (Wikimedia limits anonymous API clients to about 10 requests a minute), each request retried; a breed shared by several dogs is downloaded and cleaned once, then stored
/// once per dog (each row keeps its own file: removal deletes the files row by row).
/// </para>
/// </summary>
public sealed partial class DemoPhotoFetcher(
    IHttpClientFactory httpClientFactory,
    DemoBreedPhotoCache breedCache,
    IPhotoStorage storage,
    IOptions<PhotoProcessingOptions> processing,
    IOptions<DemoDataOptions> options,
    ILogger<DemoPhotoFetcher> logger)
{
    public const string HttpClientName = "DemoPhotos";

    internal const string AvatarUrl = "https://api.dicebear.com/9.x/notionists/png";
    internal const string WikipediaApiUrl = "https://en.wikipedia.org/w/api.php";
    internal const string CommonsApiUrl = "https://commons.wikimedia.org/w/api.php";

    private const int ThumbnailWidth = 500;

    /// <summary>
    /// Breed lookups in progress at the same time: one. Wikimedia asks for API requests in series, and an anonymous client with a generic
    /// user agent is limited to about 10 API requests a minute (measured: then 429 with a <c>Retry-After</c> of 20 to 50 s).
    /// </summary>
    private const int ParallelLookups = 1;

    /// <summary>Longest <c>Retry-After</c> honoured for an image download (a lookup request waits as long as <see cref="DemoPhotoOptions.MaxRetryAfter"/>).</summary>
    private static readonly TimeSpan MaxDownloadRetryAfter = TimeSpan.FromSeconds(3);

    /// <summary>Files stored at the same time: a remote storage takes a few hundred milliseconds per file.</summary>
    private const int ParallelSaves = 6;

    /// <summary>Commons category whose files are photos of mixed-breed dogs (about 680 files).</summary>
    private const string MixedBreedCategory = "Category:Mixed-breed dogs";

    private const string MixedBreedSeed = "uzu-demo-mixed-breeds:";

    /// <summary>Properties asked for each image of an <c>imageinfo</c> request: address, size, type and licence.</summary>
    private const string ImageInfoProperties = "url%7Csize%7Cmime%7Cextmetadata";

    /// <summary>Smallest side and longest side, in pixels, of an image taken for a photo (the 500 px thumbnails are never enlarged).</summary>
    private const int MinPhotoSide = 300;
    private const int MinPhotoLongSide = 400;

    private static readonly string[] PhotoMimeTypes = ["image/jpeg", "image/png", "image/webp"];
    private static readonly string[] GenericWords = ["dog", "dogs", "breed", "the", "and"];

    /// <summary>File names that announce something other than a plain photo of a dog.</summary>
    private const string NotADogWords = @"\b(cat|cats|kitten|kittens|map|maps|diagram|chart|logo|icon|drawing|painting|illustration|poster|stamp|flag|coat of arms|skeleton|x-ray|xray)\b";

    private static readonly string[] CommonsHosts = ["upload.wikimedia.org", "thumb.wikimedia.org"];
    private static readonly string[] FreeLicences = ["CC0", "CC BY", "CC-BY", "Public domain", "PD", "Copyrighted free use", "GFDL", "Attribution"];

    /// <summary>What the downloads of one generation share.</summary>
    private sealed class Run(DemoPhotoOptions settings, CancellationToken budget, CancellationToken cancellationToken) : IDisposable
    {
        public DemoPhotoOptions Settings { get; } = settings;

        /// <summary>Cancelled when the total time is used up or the request is cancelled.</summary>
        public CancellationToken Budget { get; } = budget;

        /// <summary>The request's own token: cancelling it fails the generation, unlike the budget running out.</summary>
        public CancellationToken Cancellation { get; } = cancellationToken;

        public ConcurrentBag<string> Stored { get; } = [];

        /// <summary>
        /// Downloads in progress from DiceBear, and from Wikimedia: each source has its own places, so that neither starves the other
        /// (the avatars are spaced out, and wait for their turn while holding a place).
        /// </summary>
        public SemaphoreSlim AvatarDownloads { get; } = new(Math.Max(1, settings.MaxParallelDownloads));

        public SemaphoreSlim BreedDownloads { get; } = new(Math.Max(1, settings.MaxParallelDownloads));

        /// <summary>Files being stored.</summary>
        public SemaphoreSlim Saves { get; } = new(ParallelSaves);

        /// <summary>Spaces the avatar requests: DiceBear answers 429 above 10 PNG avatars per second.</summary>
        public SemaphoreSlim AvatarGate { get; } = new(1, 1);

        public Stopwatch LastAvatar { get; } = Stopwatch.StartNew();

        public bool FirstAvatar { get; set; } = true;

        /// <summary>API lookup requests sent so far (each logical request once, its retries not counted).</summary>
        public int LookupRequests;

        /// <summary>Whether an optional lookup (fallback image, crossbreed photos) still fits in <see cref="DemoPhotoOptions.MaxLookupRequests"/>.</summary>
        public bool CanLookUpMore => Volatile.Read(ref LookupRequests) < Settings.MaxLookupRequests;

        public void Dispose()
        {
            AvatarDownloads.Dispose();
            BreedDownloads.Dispose();
            Saves.Dispose();
            AvatarGate.Dispose();
        }
    }

    internal async Task<DemoPhotoResult> FetchAsync(IReadOnlyList<DemoPhoto> photos, CancellationToken cancellationToken)
    {
        var stopwatch = Stopwatch.StartNew();
        using var budget = CancellationTokenSource.CreateLinkedTokenSource(cancellationToken);
        budget.CancelAfter(options.Value.Photos.TotalTimeout);
        using var run = new Run(options.Value.Photos, budget.Token, cancellationToken);

        try
        {
            // The avatars and the breeds are independent: the avatars download while the breeds are looked up.
            var people = photos.Where(p => p.AvatarSeed is not null).ToList();
            var dogs = photos.Where(p => p.WikipediaTitle is not null).ToList();
            var mixed = photos.Where(p => p.Mixed).ToList();
            await Task.WhenAll(
                Task.WhenAll(people.Select(p => FetchAvatarAsync(p, run))),
                FetchBreedsAsync(dogs, mixed, run));
        }
        catch
        {
            // The request was cancelled: nothing is saved by this generation.
            foreach (var file in run.Stored)
            {
                await storage.DeleteAsync(file, CancellationToken.None);
            }

            throw;
        }

        // Every person and every dog is a download that was tried (a mixed breed included): what is not downloaded is drawn.
        var failed = photos.Count(p => !p.Downloaded);
        LogFetched(run.Stored.Count, failed, stopwatch.ElapsedMilliseconds);
        return new DemoPhotoResult([.. run.Stored], failed);
    }

    private async Task FetchAvatarAsync(DemoPhoto photo, Run run)
    {
        var processed = await DownloadAsync(AvatarUri(photo.AvatarSeed!), run, spaced: true);
        if (processed is not null)
        {
            await StoreAsync(photo, processed, run);
        }
    }

    /// <summary>
    /// Looks the breeds up by batches, then downloads each breed photo once and stores it for every dog of the breed. A batch whose
    /// lookup fails (after its retries) leaves its dogs without a download; the other batches are not affected.
    /// </summary>
    private async Task FetchBreedsAsync(IReadOnlyList<DemoPhoto> dogs, IReadOnlyList<DemoPhoto> mixed, Run run)
    {
        // The breeds with the most dogs come first, so that a budget running out costs the fewest pictures.
        var byTitle = dogs.GroupBy(p => p.WikipediaTitle!).OrderByDescending(g => g.Count()).ThenBy(g => g.Key, StringComparer.Ordinal)
            .ToDictionary(g => g.Key, g => g.ToList());
        var unresolved = new List<string>();
        await Parallel.ForEachAsync(
            byTitle.Keys.Chunk(Math.Max(1, run.Settings.LookupBatchSize)),
            new ParallelOptions { MaxDegreeOfParallelism = ParallelLookups, CancellationToken = run.Cancellation },
            async (titles, _) =>
            {
                var (images, withoutImage) = await FindBreedImagesAsync(titles, run);
                unresolved.AddRange(withoutImage);
                await Task.WhenAll(images.Select(image => FetchBreedAsync(image.Value, byTitle[image.Key], run)));
            });

        // The mixed breeds come before the fallbacks: they are more dogs (19 of 95 in the set) than a breed or two.
        if (mixed.Count > 0 && run.CanLookUpMore)
        {
            var images = await FindMixedBreedImagesAsync(run);
            var assigned = DistributeMixedBreeds(mixed.Count, images);
            var groups = assigned.Length == 0
                ? []
                : mixed.Select((dog, i) => (dog, url: assigned[i])).GroupBy(x => x.url, x => x.dog).ToList();
            await Task.WhenAll(groups.Select(g => FetchBreedAsync(g.Key, [.. g], run)));
        }

        // A breed whose lead photo is missing or not free gets another free image of the same breed, as far as the request budget allows
        // (the most shared breeds first).
        foreach (var title in unresolved.OrderByDescending(t => byTitle[t].Count).ThenBy(t => t, StringComparer.Ordinal))
        {
            if (!run.CanLookUpMore)
            {
                break; // Not remembered either: the next generation tries again.
            }

            var url = await FindFallbackImageAsync(title, run);
            if (url is not null)
            {
                await FetchBreedAsync(url, byTitle[title], run);
            }
        }
    }

    private async Task FetchBreedAsync(Uri url, List<DemoPhoto> dogs, Run run)
    {
        var processed = await DownloadAsync(url, run, spaced: false);
        if (processed is not null)
        {
            await Task.WhenAll(dogs.Select(dog => StoreAsync(dog, processed, run)));
        }
    }

    /// <summary>Stores a cleaned image for a row; a failure leaves the row without a download (it is drawn instead).</summary>
    private async Task StoreAsync(DemoPhoto photo, ProcessedPhoto processed, Run run)
    {
        try
        {
            await run.Saves.WaitAsync(run.Cancellation);
            try
            {
                await using var cleaned = new MemoryStream(processed.Content, writable: false);
                var fileName = await storage.SaveAsync(cleaned, processed.Format.Extension, run.Cancellation);
                run.Stored.Add(fileName);
                photo.Assign(fileName, downloaded: true, processed.Content);
            }
            finally
            {
                run.Saves.Release();
            }
        }
        catch (Exception e) when (!run.Cancellation.IsCancellationRequested)
        {
            LogStoreFailed(e);
        }
    }

    internal static Uri AvatarUri(string seed) =>
        new($"{AvatarUrl}?seed={Uri.EscapeDataString(seed)}&size=256&backgroundColor=b6e3f4,c0aede,d1d4f9,ffd5dc,ffdfbf");

    /// <summary>Downloads, checks and cleans one image; null when anything goes wrong.</summary>
    private async Task<ProcessedPhoto?> DownloadAsync(Uri url, Run run, bool spaced)
    {
        try
        {
            var places = spaced ? run.AvatarDownloads : run.BreedDownloads;
            await places.WaitAsync(run.Budget);
            try
            {
                if (spaced)
                {
                    await WaitForAvatarTurnAsync(run);
                }

                using var response = await SendWithRetryAsync(url, run.Settings.DownloadAttempts, MaxDownloadRetryAfter, run);
                if (!response.IsSuccessStatusCode)
                {
                    LogDownloadFailed(url, $"HTTP {(int)response.StatusCode}");
                    return null;
                }

                if (response.Content.Headers.ContentLength > PhotoFormat.MaxSizeBytes)
                {
                    LogDownloadFailed(url, "too large");
                    return null;
                }

                // Same checks and cleaning as an uploaded photo: 5 MB at most, a real JPEG, PNG or WebP image, decoded and re-encoded.
                await using var source = await response.Content.ReadAsStreamAsync(run.Budget);
                var content = await ReadAtMostAsync(source, PhotoFormat.MaxSizeBytes, run.Budget);
                if (content is null || content.Length == 0)
                {
                    LogDownloadFailed(url, "empty or too large");
                    return null;
                }

                var (photo, rejection) = await new PhotoProcessor(processing.Value)
                    .ProcessAsync(content.ToArray(), run.Cancellation);
                if (photo is null)
                {
                    LogDownloadFailed(url, $"not a supported image ({rejection})");
                }

                return photo;
            }
            finally
            {
                places.Release();
            }
        }
        catch (Exception e) when ((e is HttpRequestException or OperationCanceledException or IOException) && !run.Cancellation.IsCancellationRequested)
        {
            LogDownloadFailed(url, e.GetType().Name);
            return null;
        }
    }

    /// <summary>Waits for this avatar's turn: two avatar requests never start less than <see cref="DemoPhotoOptions.AvatarInterval"/> apart.</summary>
    private static async Task WaitForAvatarTurnAsync(Run run)
    {
        await run.AvatarGate.WaitAsync(run.Budget);
        try
        {
            var wait = run.Settings.AvatarInterval - run.LastAvatar.Elapsed;
            if (!run.FirstAvatar && wait > TimeSpan.Zero)
            {
                await Task.Delay(wait, run.Budget);
            }

            run.FirstAvatar = false;
            run.LastAvatar.Restart();
        }
        finally
        {
            run.AvatarGate.Release();
        }
    }

    /// <summary>
    /// Breed article title → URL of its lead photo, for the photos hosted on Commons under a free
    /// licence. Two requests (Wikipedia, then Commons), each retried, for a batch of titles; empty when the APIs cannot be reached,
    /// so that the dogs of this batch alone are drawn instead. The titles whose lookup worked but gave no usable lead photo (none, not on
    /// Commons, not free) come back as <c>WithoutImage</c>: they get a fallback image (see <see cref="FindFallbackImageAsync"/>).
    /// </summary>
    private async Task<(Dictionary<string, Uri> Images, List<string> WithoutImage)> FindBreedImagesAsync(string[] titles, Run run)
    {
        var images = new Dictionary<string, Uri>();
        var withoutImage = new List<string>();
        var lifetime = run.Settings.LookupCacheLifetime;

        // What an earlier generation of this process already looked up costs no request (a title with no free photo is remembered too).
        var unknown = new List<string>();
        foreach (var title in titles)
        {
            if (lifetime > TimeSpan.Zero && breedCache.TryGet(title, lifetime, out var known))
            {
                if (known is not null)
                {
                    images[title] = known;
                }
            }
            else
            {
                unknown.Add(title);
            }
        }

        if (unknown.Count == 0)
        {
            return (images, withoutImage);
        }

        try
        {
            var leads = await FindLeadImagesAsync([.. unknown], run);
            var licences = await FindLicencesAsync(leads.Values.Select(l => l.File).Distinct().ToList(), run);
            foreach (var title in unknown)
            {
                if (leads.TryGetValue(title, out var lead)
                    && licences.TryGetValue(NormalizeFileName(lead.File), out var licence) && IsFreeLicence(licence))
                {
                    images[title] = lead.Url;

                    // Only a lookup that succeeded is remembered: a failure is tried again by the next generation.
                    if (lifetime > TimeSpan.Zero)
                    {
                        breedCache.Set(title, lead.Url);
                    }
                }
                else
                {
                    // Remembered once the fallback has been tried (or found nothing), not before.
                    withoutImage.Add(title);
                }
            }
        }
        catch (Exception e) when ((e is HttpRequestException or OperationCanceledException or JsonException or KeyNotFoundException or InvalidOperationException)
            && !run.Cancellation.IsCancellationRequested)
        {
            LogLookupFailed(unknown.Count, e.GetType().Name);
        }

        return (images, withoutImage);
    }

    /// <summary>
    /// Another free photo of a breed whose lead photo is missing or not free: the images of its Wikipedia article hosted on Commons, with their
    /// licence, in one request (<c>generator=images</c> with <c>prop=imageinfo</c>). Null when none fits, or when the request fails (the dogs
    /// are drawn); the answer is remembered, unlike a failure.
    /// </summary>
    private async Task<Uri?> FindFallbackImageAsync(string title, Run run)
    {
        var lifetime = run.Settings.LookupCacheLifetime;
        try
        {
            var query = $"{WikipediaApiUrl}?action=query&format=json&formatversion=2&redirects=1&generator=images&gimlimit=50"
                + $"&titles={Uri.EscapeDataString(title)}&prop=imageinfo&iiprop={ImageInfoProperties}&iiurlwidth={ThumbnailWidth}&iiextmetadatafilter=LicenseShortName";
            using var document = await GetJsonAsync(new Uri(query), run);
            var images = document.RootElement.TryGetProperty("query", out var root) ? ReadImages(root) : [];
            var keywords = KeywordsOf(title);
            var best = images
                .Where(IsFreePhoto)
                .OrderByDescending(i => keywords.Any(k => i.File.Contains(k, StringComparison.OrdinalIgnoreCase)))
                .ThenByDescending(i => i.Width >= i.Height)
                .ThenBy(i => i.File, StringComparer.Ordinal)
                .FirstOrDefault();
            var url = best?.Url;
            if (lifetime > TimeSpan.Zero)
            {
                breedCache.Set(title, url);
            }

            return url;
        }
        catch (Exception e) when ((e is HttpRequestException or OperationCanceledException or JsonException or KeyNotFoundException or InvalidOperationException)
            && !run.Cancellation.IsCancellationRequested)
        {
            LogLookupFailed(1, e.GetType().Name);
            return null;
        }
    }

    /// <summary>
    /// Free photos of mixed-breed dogs: the first files (by name) of the Commons category <see cref="MixedBreedCategory"/>, with their licence
    /// and thumbnail address, in one request (<c>generator=categorymembers</c> with <c>prop=imageinfo</c>). Only plain photos are kept
    /// (<see cref="IsFreePhoto"/>). Empty when the request fails (the dogs are drawn); the answer is remembered, a failure is not.
    /// </summary>
    private async Task<IReadOnlyList<Uri>> FindMixedBreedImagesAsync(Run run)
    {
        var lifetime = run.Settings.LookupCacheLifetime;
        if (lifetime > TimeSpan.Zero && breedCache.TryGetMixed(lifetime, out var known))
        {
            return known;
        }

        try
        {
            var query = $"{CommonsApiUrl}?action=query&format=json&formatversion=2&generator=categorymembers"
                + $"&gcmtitle={Uri.EscapeDataString(MixedBreedCategory)}&gcmtype=file&gcmlimit=50&prop=imageinfo&iiprop={ImageInfoProperties}"
                + $"&iiurlwidth={ThumbnailWidth}&iiextmetadatafilter=LicenseShortName";
            using var document = await GetJsonAsync(new Uri(query), run);
            IReadOnlyList<Uri> urls = document.RootElement.TryGetProperty("query", out var root)
                ? [.. ReadImages(root).Where(IsFreePhoto).Select(i => i.Url).Distinct()]
                : [];
            if (lifetime > TimeSpan.Zero)
            {
                breedCache.SetMixed(urls);
            }

            return urls;
        }
        catch (Exception e) when ((e is HttpRequestException or OperationCanceledException or JsonException or KeyNotFoundException or InvalidOperationException)
            && !run.Cancellation.IsCancellationRequested)
        {
            LogLookupFailed(1, e.GetType().Name);
            return [];
        }
    }

    /// <summary>
    /// The image of each mixed-breed dog (by position among those dogs): the images are put in an order that depends only on their address and
    /// a fixed seed, then given out in turn, so that as few dogs as possible share one (none while there are enough images) and the same
    /// dogs get the same images at each generation. Empty when there is no image.
    /// </summary>
    internal static Uri[] DistributeMixedBreeds(int dogs, IReadOnlyList<Uri> images)
    {
        if (images.Count == 0)
        {
            return [];
        }

        var order = images
            .OrderBy(u => System.Security.Cryptography.SHA256.HashData(System.Text.Encoding.UTF8.GetBytes(MixedBreedSeed + u.AbsolutePath)), ByteOrder.Instance)
            .ThenBy(u => u.AbsolutePath, StringComparer.Ordinal)
            .ToArray();
        return [.. Enumerable.Range(0, dogs).Select(i => order[i % order.Length])];
    }

    private sealed class ByteOrder : IComparer<byte[]>
    {
        public static readonly ByteOrder Instance = new();

        public int Compare(byte[]? x, byte[]? y) => x.AsSpan().SequenceCompareTo(y);
    }

    /// <summary>The words of a breed article title that a photo's file name is likely to contain (« Pomeranian dog » → pomeranian).</summary>
    private static string[] KeywordsOf(string title) =>
        [.. System.Text.RegularExpressions.Regex.Replace(title, @"\(.*?\)", " ")
            .Split([' ', '-', '\''], StringSplitOptions.RemoveEmptyEntries)
            .Where(w => w.Length >= 3 && !GenericWords.Contains(w, StringComparer.OrdinalIgnoreCase))];

    /// <summary>
    /// The files of an <c>imageinfo</c> answer that are hosted on Commons (the only host accepted) with the thumbnail address,
    /// type, size and licence Commons states.
    /// </summary>
    private static List<CommonsImage> ReadImages(JsonElement query)
    {
        var images = new List<CommonsImage>();
        if (!query.TryGetProperty("pages", out var pages))
        {
            return images;
        }

        foreach (var page in pages.EnumerateArray())
        {
            if (!page.TryGetProperty("imageinfo", out var info) || info.GetArrayLength() == 0)
            {
                continue;
            }

            var first = info[0];
            var address = first.TryGetProperty("thumburl", out var thumb) ? thumb.GetString() : first.TryGetProperty("url", out var original) ? original.GetString() : null;
            if (!Uri.TryCreate(address, UriKind.Absolute, out var url) || !IsCommonsAddress(url)
                || !first.TryGetProperty("mime", out var mime)
                || !first.TryGetProperty("width", out var width) || !first.TryGetProperty("height", out var height)
                || !first.TryGetProperty("extmetadata", out var metadata) || !metadata.TryGetProperty("LicenseShortName", out var licence))
            {
                continue;
            }

            var title = page.GetProperty("title").GetString()!;
            images.Add(new CommonsImage(
                NormalizeFileName(title.StartsWith("File:", StringComparison.Ordinal) ? title["File:".Length..] : title),
                url,
                mime.GetString() ?? "",
                width.GetInt32(),
                height.GetInt32(),
                licence.GetProperty("value").GetString() ?? ""));
        }

        return images;
    }

    private static bool IsCommonsAddress(Uri url) =>
        url.Scheme == Uri.UriSchemeHttps
        && CommonsHosts.Contains(url.Host)
        && url.AbsolutePath.StartsWith("/wikipedia/commons/", StringComparison.Ordinal);

    /// <summary>
    /// A plain photo under a free licence: a JPEG, PNG or WebP (no SVG, PDF, TIFF…) that is not tiny, whose name does not announce a drawing,
    /// a map, a diagram or another animal.
    /// </summary>
    internal static bool IsFreePhoto(CommonsImage image) =>
        PhotoMimeTypes.Contains(image.Mime, StringComparer.OrdinalIgnoreCase)
        && Math.Min(image.Width, image.Height) >= MinPhotoSide
        && Math.Max(image.Width, image.Height) >= MinPhotoLongSide
        && IsFreeLicence(image.Licence)
        && !System.Text.RegularExpressions.Regex.IsMatch(image.File, NotADogWords, System.Text.RegularExpressions.RegexOptions.IgnoreCase);

    /// <summary>Requested title → (file name, thumbnail URL) of the article's lead image, following normalisation and redirects.</summary>
    private async Task<Dictionary<string, (string File, Uri Url)>> FindLeadImagesAsync(string[] titles, Run run)
    {
        var query = $"{WikipediaApiUrl}?action=query&format=json&formatversion=2&redirects=1&prop=pageimages&piprop=thumbnail%7Cname"
            + $"&pithumbsize={ThumbnailWidth}&titles={Uri.EscapeDataString(string.Join('|', titles))}";
        using var document = await GetJsonAsync(new Uri(query), run);
        var root = document.RootElement.GetProperty("query");

        var renamed = new Dictionary<string, string>();
        foreach (var section in new[] { "normalized", "redirects" })
        {
            if (root.TryGetProperty(section, out var renames))
            {
                foreach (var rename in renames.EnumerateArray())
                {
                    renamed[rename.GetProperty("from").GetString()!] = rename.GetProperty("to").GetString()!;
                }
            }
        }

        var pages = new Dictionary<string, (string File, Uri Url)>();
        foreach (var page in root.GetProperty("pages").EnumerateArray())
        {
            if (page.TryGetProperty("pageimage", out var file)
                && page.TryGetProperty("thumbnail", out var thumbnail)
                && Uri.TryCreate(thumbnail.GetProperty("source").GetString(), UriKind.Absolute, out var url)
                && url.Scheme == Uri.UriSchemeHttps
                && CommonsHosts.Contains(url.Host)
                && url.AbsolutePath.StartsWith("/wikipedia/commons/", StringComparison.Ordinal))
            {
                pages[page.GetProperty("title").GetString()!] = (file.GetString()!, url);
            }
        }

        var result = new Dictionary<string, (string File, Uri Url)>();
        foreach (var title in titles)
        {
            var final = title;
            for (var hops = 0; hops < 3 && renamed.TryGetValue(final, out var next); hops++)
            {
                final = next;
            }

            if (pages.TryGetValue(final, out var image))
            {
                result[title] = image;
            }
        }

        return result;
    }

    /// <summary>Normalised file name → licence short name, as Commons states it.</summary>
    private async Task<Dictionary<string, string>> FindLicencesAsync(IReadOnlyList<string> files, Run run)
    {
        var licences = new Dictionary<string, string>();
        if (files.Count == 0)
        {
            return licences;
        }

        var titles = string.Join('|', files.Select(f => "File:" + f));
        var query = $"{CommonsApiUrl}?action=query&format=json&formatversion=2&prop=imageinfo&iiprop=extmetadata"
            + $"&iiextmetadatafilter=LicenseShortName&titles={Uri.EscapeDataString(titles)}";
        using var document = await GetJsonAsync(new Uri(query), run);
        foreach (var page in document.RootElement.GetProperty("query").GetProperty("pages").EnumerateArray())
        {
            if (page.TryGetProperty("imageinfo", out var info)
                && info.GetArrayLength() > 0
                && info[0].TryGetProperty("extmetadata", out var metadata)
                && metadata.TryGetProperty("LicenseShortName", out var licence))
            {
                var title = page.GetProperty("title").GetString()!;
                licences[NormalizeFileName(title["File:".Length..])] = licence.GetProperty("value").GetString() ?? "";
            }
        }

        return licences;
    }

    private async Task<JsonDocument> GetJsonAsync(Uri url, Run run)
    {
        Interlocked.Increment(ref run.LookupRequests);
        using var response = await SendWithRetryAsync(url, run.Settings.LookupAttempts, run.Settings.MaxRetryAfter, run);
        response.EnsureSuccessStatusCode();
        await using var stream = await response.Content.ReadAsStreamAsync(run.Budget);
        return await JsonDocument.ParseAsync(stream, cancellationToken: run.Budget);
    }

    /// <summary>
    /// Sends a request, up to <paramref name="attempts"/> times when the network fails, a request times out or the server answers
    /// 429, 408 or 5xx (cold instance, slow first connection, throttling); the wait grows with each attempt, and a <c>Retry-After</c>
    /// header is honoured up to <paramref name="maxRetryAfter"/> (a longer one is not waited for: the answer is returned as is, since
    /// trying again sooner would only be refused again). The last answer is returned as is, the last failure thrown; nothing is
    /// retried once the budget is spent.
    /// </summary>
    private async Task<HttpResponseMessage> SendWithRetryAsync(Uri url, int attempts, TimeSpan maxRetryAfter, Run run)
    {
        for (var attempt = 1; ; attempt++)
        {
            TimeSpan delay;
            try
            {
                var response = await SendAsync(url, run.Budget);
                if (attempt >= attempts || !IsTransient(response.StatusCode))
                {
                    return response;
                }

                var retryAfter = response.Headers.RetryAfter?.Delta;
                if (retryAfter > maxRetryAfter)
                {
                    LogThrottled(url, (int)response.StatusCode, retryAfter.Value.TotalSeconds, waited: false);
                    return response;
                }

                delay = retryAfter ?? run.Settings.RetryDelay * attempt;
                if (retryAfter is not null)
                {
                    LogThrottled(url, (int)response.StatusCode, retryAfter.Value.TotalSeconds, waited: true);
                }

                response.Dispose();
            }
            catch (Exception e) when ((e is HttpRequestException or OperationCanceledException) && !run.Budget.IsCancellationRequested && attempt < attempts)
            {
                delay = run.Settings.RetryDelay * attempt;
            }

            await Task.Delay(delay < maxRetryAfter ? delay : maxRetryAfter, run.Budget);
        }
    }

    private static bool IsTransient(HttpStatusCode status) =>
        status is HttpStatusCode.TooManyRequests or HttpStatusCode.RequestTimeout || (int)status >= 500;

    private async Task<HttpResponseMessage> SendAsync(Uri url, CancellationToken cancellationToken)
    {
        // The bare request: a generic user agent, no cookie, nothing about the people.
        using var request = new HttpRequestMessage(HttpMethod.Get, url);
        request.Headers.TryAddWithoutValidation("User-Agent", options.Value.Photos.UserAgent);
        return await httpClientFactory.CreateClient(HttpClientName)
            .SendAsync(request, HttpCompletionOption.ResponseHeadersRead, cancellationToken);
    }

    /// <summary>The whole content, or null as soon as it exceeds <paramref name="maxBytes"/> (a missing or wrong Content-Length is not trusted).</summary>
    private static async Task<MemoryStream?> ReadAtMostAsync(Stream source, long maxBytes, CancellationToken cancellationToken)
    {
        var content = new MemoryStream();
        var buffer = new byte[81920];
        int read;
        while ((read = await source.ReadAsync(buffer, cancellationToken)) > 0)
        {
            if (content.Length + read > maxBytes)
            {
                return null;
            }

            content.Write(buffer, 0, read);
        }

        return content;
    }

    private static string NormalizeFileName(string file) => file.Replace('_', ' ');

    internal static bool IsFreeLicence(string licence)
    {
        var value = licence.Trim();
        return FreeLicences.Any(l => value.StartsWith(l, StringComparison.OrdinalIgnoreCase))
            && !value.Contains("NC", StringComparison.Ordinal)
            && !value.Contains("ND", StringComparison.Ordinal);
    }

    [LoggerMessage(Level = LogLevel.Information, Message = "Demo photos: {Stored} downloaded and stored, {Failed} to draw instead, in {ElapsedMilliseconds} ms")]
    private partial void LogFetched(int stored, int failed, long elapsedMilliseconds);

    [LoggerMessage(Level = LogLevel.Information, Message = "Wikimedia throttled a request ({Status}, Retry-After {Seconds} s, waited: {Waited}): {Url}")]
    private partial void LogThrottled(Uri url, int status, double seconds, bool waited);

    [LoggerMessage(Level = LogLevel.Debug, Message = "Demo photo skipped ({Reason}): {Url}")]
    private partial void LogDownloadFailed(Uri url, string reason);

    [LoggerMessage(Level = LogLevel.Warning, Message = "Breed photos unavailable for {Breeds} breeds: the lookup failed ({Reason}); their dogs get a drawn picture")]
    private partial void LogLookupFailed(int breeds, string reason);

    [LoggerMessage(Level = LogLevel.Warning, Message = "Demo photo could not be stored; a drawn picture takes its place")]
    private partial void LogStoreFailed(Exception exception);
}

/// <summary>
/// What the breed lookups found, kept for the life of the process: the API of Wikimedia lets an anonymous client make about 10 requests
/// a minute, so a second generation within the hour reuses the first one's lookups instead of asking again. A breed whose photo is not free
/// (or that has none) is remembered too, as a null URL.
/// </summary>
public sealed class DemoBreedPhotoCache
{
    private readonly ConcurrentDictionary<string, (Uri? Url, DateTimeOffset At)> _entries = new();

    internal bool TryGet(string title, TimeSpan lifetime, out Uri? url)
    {
        if (_entries.TryGetValue(title, out var entry) && DateTimeOffset.UtcNow - entry.At < lifetime)
        {
            url = entry.Url;
            return true;
        }

        url = null;
        return false;
    }

    internal void Set(string title, Uri? url) => _entries[title] = (url, DateTimeOffset.UtcNow);

    private (IReadOnlyList<Uri> Urls, DateTimeOffset At)? _mixed;

    /// <summary>The photos found for the mixed breeds (an empty list is an answer too).</summary>
    internal bool TryGetMixed(TimeSpan lifetime, out IReadOnlyList<Uri> urls)
    {
        var entry = _mixed;
        if (entry is { } known && DateTimeOffset.UtcNow - known.At < lifetime)
        {
            urls = known.Urls;
            return true;
        }

        urls = [];
        return false;
    }

    internal void SetMixed(IReadOnlyList<Uri> urls) => _mixed = (urls, DateTimeOffset.UtcNow);
}
