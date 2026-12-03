using System.Collections.Concurrent;
using System.Diagnostics;
using System.Net;
using System.Security.Cryptography;
using Uzu.Api.Features.Photos;
using Uzu.Api.Infrastructure.Storage;
using Microsoft.Extensions.Options;

namespace Uzu.Api.Features.DemoData;

/// <param name="StoredFiles">Names of the files saved in <see cref="IPhotoStorage"/>, to delete if the generation fails.</param>
/// <param name="Stored">Pictures fetched and stored.</param>
/// <param name="Failed">Pictures that had a source and got nothing from it (they are drawn instead).</param>
internal sealed record DemoPhotoResult(IReadOnlyList<string> StoredFiles, int Stored, int Failed);

/// <summary>
/// Fetches the demo pictures at generation time (ADR 0061). For a slot of the curated manifest (<see cref="DemoPhotoManifest"/>):
/// the file of the local photo pack (<c>DemoData:Photos:PackDirectory</c>), otherwise the object of the pack in the bucket
/// (<c>DemoData:Photos:PackPrefix</c>, S3 storage only, see <see cref="DemoPhotoPack"/>), otherwise the address of the entry.
/// For a person without a picture from there: the illustrated avatar of DiceBear's « Notionists » style (CC0 1.0).
/// <para>
/// Requests carry no user data. Each picture, from a pack or downloaded, goes through the checks and the cleaning of uploaded
/// photos (size, real format, decoding and re-encoding without metadata, ADR 0032) before being stored, and the same bytes are
/// never placed twice. Any failure only leaves that picture without a source: <see cref="DemoImages"/> draws it instead, so
/// that nobody is left without a picture.
/// </para>
/// </summary>
public sealed partial class DemoPhotoFetcher(
    IHttpClientFactory httpClientFactory,
    DemoPhotoManifest manifest,
    DemoPhotoPack pack,
    IPhotoStorage storage,
    IOptions<PhotoProcessingOptions> processing,
    IOptions<DemoDataOptions> options,
    ILogger<DemoPhotoFetcher> logger)
{
    public const string HttpClientName = "DemoPhotos";

    internal const string AvatarUrl = "https://api.dicebear.com/9.x/notionists/png";

    /// <summary>Downloads in progress at the same time from the Wikimedia image servers, which throttle bursts.</summary>
    internal const int ParallelWikimediaDownloads = 2;

    private const string AvatarHost = "api.dicebear.com";

    /// <summary>Files stored at the same time: a remote storage takes a few hundred milliseconds per file.</summary>
    private const int ParallelSaves = 6;

    /// <summary>What the pictures of one generation share.</summary>
    private sealed class Run(DemoPhotoOptions settings, string? packDirectory, CancellationToken budget, CancellationToken cancellationToken) : IDisposable
    {
        private readonly Stopwatch _elapsed = Stopwatch.StartNew();
        private readonly ConcurrentDictionary<string, SemaphoreSlim> _hosts = new();
        private readonly ConcurrentDictionary<string, bool> _placed = new();

        public DemoPhotoOptions Settings { get; } = settings;

        public string? PackDirectory { get; } = packDirectory;

        /// <summary>The pack in the bucket, listed when a picture first needs it; null without one.</summary>
        public Lazy<Task<BucketPack>>? Bucket { get; init; }

        /// <summary>Cancelled when the total time is used up or the request is cancelled.</summary>
        public CancellationToken Budget { get; } = budget;

        /// <summary>The request's own token: cancelling it fails the generation, unlike the budget running out.</summary>
        public CancellationToken Cancellation { get; } = cancellationToken;

        public TimeSpan Elapsed => _elapsed.Elapsed;

        public TimeSpan Remaining => Settings.TotalTimeout - _elapsed.Elapsed;

        public ConcurrentBag<string> Stored { get; } = [];

        /// <summary>Entries of the manifest that gave no picture.</summary>
        public int UnusedEntries;

        /// <summary>Files of the pack being read and cleaned: bounds the memory they take.</summary>
        public SemaphoreSlim PackReads { get; } = new(Math.Max(1, settings.MaxParallelDownloads));

        /// <summary>Objects of the pack being read from the bucket and cleaned.</summary>
        public SemaphoreSlim BucketReads { get; } = new(Math.Max(1, settings.MaxParallelDownloads));

        /// <summary>Files being stored.</summary>
        public SemaphoreSlim Saves { get; } = new(ParallelSaves);

        /// <summary>Spaces the avatar requests: DiceBear answers 429 above 10 PNG avatars per second.</summary>
        public SemaphoreSlim AvatarGate { get; } = new(1, 1);

        public Stopwatch LastAvatar { get; } = Stopwatch.StartNew();

        public bool FirstAvatar { get; set; } = true;

        /// <summary>The downloads in progress from a host (the Wikimedia servers count as one): each has its own places, so that none starves the others.</summary>
        public SemaphoreSlim PlacesFor(Uri url)
        {
            var wikimedia = url.Host.EndsWith(".wikimedia.org", StringComparison.Ordinal);
            var places = Math.Max(1, Settings.MaxParallelDownloads);
            return _hosts.GetOrAdd(
                wikimedia ? "wikimedia.org" : url.Host,
                _ => new SemaphoreSlim(wikimedia ? Math.Min(ParallelWikimediaDownloads, places) : places));
        }

        /// <summary>Whether these bytes have not been placed yet in this generation; they are from now on.</summary>
        public bool Claim(byte[] content) => _placed.TryAdd(Convert.ToHexString(SHA256.HashData(content)), true);

        public void Dispose()
        {
            foreach (var places in _hosts.Values)
            {
                places.Dispose();
            }

            PackReads.Dispose();
            BucketReads.Dispose();
            Saves.Dispose();
            AvatarGate.Dispose();
        }
    }

    /// <summary>The objects found under the prefix of the bucket pack.</summary>
    private sealed record BucketPack(string Prefix, IReadOnlySet<string> Keys);

    /// <summary>An object read from the bucket; its content is null when it exceeds the size of a photo.</summary>
    private sealed record PackObject(MemoryStream? Content);

    /// <summary>Whether this picture has somewhere to come from: an entry of the manifest for its slot, or a drawn avatar.</summary>
    internal bool HasSource(DemoPicture picture) => picture.AvatarSeed is not null || EntryOf(picture) is not null;

    /// <summary>Fetches and stores the pictures that have a source; the others are left to be drawn.</summary>
    internal async Task<DemoPhotoResult> FetchAsync(IReadOnlyList<DemoPicture> pictures, CancellationToken cancellationToken)
    {
        var settings = options.Value.Photos;
        using var budget = CancellationTokenSource.CreateLinkedTokenSource(cancellationToken);
        budget.CancelAfter(settings.TotalTimeout);
        using var run = new Run(settings, pack.FindDirectory(), budget.Token, cancellationToken)
        {
            Bucket = pack.BucketPrefix is { } prefix ? new(() => ListBucketPackAsync(prefix, budget.Token, cancellationToken)) : null,
        };
        var sourced = pictures.Where(HasSource).ToList();

        try
        {
            await Task.WhenAll(sourced.Select(p => FetchPictureAsync(p, run)));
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

        var stored = sourced.Count(p => p.IsStored);
        if (run.UnusedEntries > 0)
        {
            LogEntriesUnused(run.UnusedEntries);
        }

        LogFetched(stored, sourced.Count - stored, (long)run.Elapsed.TotalMilliseconds);
        return new DemoPhotoResult([.. run.Stored], stored, sourced.Count - stored);
    }

    internal static Uri AvatarUri(string seed) =>
        new($"{AvatarUrl}?seed={Uri.EscapeDataString(seed)}&size=256&backgroundColor=b6e3f4,c0aede,d1d4f9,ffd5dc,ffdfbf");

    private DemoPhotoEntry? EntryOf(DemoPicture picture) => picture.Slot is { } slot ? manifest.Find(slot.Id) : null;

    /// <summary>The entry of the slot (pack folder, bucket pack, then address), then the drawn avatar of a person; nothing when all of them fail.</summary>
    private async Task FetchPictureAsync(DemoPicture picture, Run run)
    {
        var withThumbnail = picture.Target is Photo;
        ProcessedPhoto? fetched = null;
        if (EntryOf(picture) is { } entry)
        {
            fetched = await ReadPackAsync(entry, withThumbnail, run) ?? await ReadBucketPackAsync(entry, withThumbnail, run);
            if (fetched is null && entry.Url is { } url)
            {
                fetched = await DownloadAsync(new Uri(url), withThumbnail, run);
            }

            fetched = Unplaced(fetched, entry.Slot, run);
            if (fetched is null)
            {
                Interlocked.Increment(ref run.UnusedEntries);
            }
        }

        if (fetched is null && picture.AvatarSeed is { } seed)
        {
            fetched = Unplaced(await DownloadAsync(AvatarUri(seed), withThumbnail, run), seed, run);
        }

        if (fetched is not null)
        {
            await StoreAsync(picture, fetched, run);
        }
    }

    private ProcessedPhoto? Unplaced(ProcessedPhoto? photo, string wanted, Run run)
    {
        if (photo is null || run.Claim(photo.Content))
        {
            return photo;
        }

        LogDuplicate(wanted);
        return null;
    }

    /// <summary>The cleaned picture of the file <c>{source}-{sourceId}</c> of the pack; null without a usable one.</summary>
    private async Task<ProcessedPhoto?> ReadPackAsync(DemoPhotoEntry entry, bool withThumbnail, Run run)
    {
        if (run.PackDirectory is not { } directory)
        {
            return null;
        }

        await run.PackReads.WaitAsync(run.Cancellation);
        try
        {
            foreach (var name in DemoPhotoPack.FileNamesOf(entry))
            {
                var path = Path.Combine(directory, name);
                try
                {
                    if (!File.Exists(path))
                    {
                        continue;
                    }

                    await using var file = File.OpenRead(path);
                    var (photo, problem) = await CleanAsync(file, withThumbnail, run.Cancellation, run.Cancellation);
                    if (photo is not null)
                    {
                        return photo;
                    }

                    LogPackFileSkipped(path, problem!);
                }
                catch (Exception e) when (e is IOException or UnauthorizedAccessException)
                {
                    LogPackFileSkipped(path, e.GetType().Name);
                }
            }

            return null;
        }
        finally
        {
            run.PackReads.Release();
        }
    }

    /// <summary>Lists the pack of the bucket; when that keeps failing, this generation does without it.</summary>
    private async Task<BucketPack> ListBucketPackAsync(string prefix, CancellationToken budget, CancellationToken cancellationToken)
    {
        try
        {
            return new BucketPack(prefix, await pack.ListBucketAsync(prefix, budget));
        }
        catch (Exception e) when (e is not OutOfMemoryException && !cancellationToken.IsCancellationRequested)
        {
            LogBucketPackNotListed(e);
            return new BucketPack(prefix, new HashSet<string>());
        }
    }

    /// <summary>
    /// The cleaned picture of the object <c>{prefix}{source}-{sourceId}</c> of the bucket; null without a usable one. Only objects
    /// of the listing are asked for, so a missing picture costs nothing. Reading counts against the time of the downloads.
    /// </summary>
    private async Task<ProcessedPhoto?> ReadBucketPackAsync(DemoPhotoEntry entry, bool withThumbnail, Run run)
    {
        if (run.Bucket is null)
        {
            return null;
        }

        var listed = await run.Bucket.Value;
        foreach (var key in DemoPhotoPack.FileNamesOf(entry).Select(name => listed.Prefix + name).Where(listed.Keys.Contains))
        {
            try
            {
                await run.BucketReads.WaitAsync(run.Budget);
                try
                {
                    var found = await pack.RetryAsync(
                        async attempt =>
                        {
                            await using var source = await pack.Bucket.OpenReadAsync(key, attempt);
                            return source is null ? null : new PackObject(await ReadAtMostAsync(source, PhotoFormat.MaxSizeBytes, attempt));
                        },
                        run.Budget);
                    if (found is null)
                    {
                        // Removed since the listing.
                        continue;
                    }

                    var (photo, problem) = await CleanAsync(found.Content, withThumbnail, run.Cancellation);
                    if (photo is not null)
                    {
                        return photo;
                    }

                    LogPackObjectSkipped(key, problem!);
                }
                finally
                {
                    run.BucketReads.Release();
                }
            }
            catch (OperationCanceledException) when (run.Budget.IsCancellationRequested && !run.Cancellation.IsCancellationRequested)
            {
                // Out of time: said once for all the pictures left, not for each of them.
                return null;
            }
            catch (Exception e) when (e is not OutOfMemoryException && !run.Cancellation.IsCancellationRequested)
            {
                LogPackObjectSkipped(key, e.GetType().Name);
            }
        }

        return null;
    }

    /// <summary>Downloads, checks and cleans one picture; null when anything goes wrong or the time is used up.</summary>
    private async Task<ProcessedPhoto?> DownloadAsync(Uri url, bool withThumbnail, Run run)
    {
        try
        {
            var places = run.PlacesFor(url);
            await places.WaitAsync(run.Budget);
            try
            {
                if (url.Host == AvatarHost)
                {
                    await WaitForAvatarTurnAsync(run);
                }

                using var response = await SendWithRetryAsync(url, run);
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

                await using var source = await response.Content.ReadAsStreamAsync(run.Budget);
                var (photo, problem) = await CleanAsync(source, withThumbnail, run.Budget, run.Cancellation);
                if (photo is null)
                {
                    LogDownloadFailed(url, problem!);
                }

                return photo;
            }
            finally
            {
                places.Release();
            }
        }
        catch (Exception e) when (e is not OutOfMemoryException && !run.Cancellation.IsCancellationRequested)
        {
            LogDownloadFailed(url, e.GetType().Name);
            return null;
        }
    }

    /// <summary>The same checks and cleaning as an uploaded photo: 5 MB at most, a real JPEG, PNG or WebP image, decoded and re-encoded.</summary>
    private async Task<(ProcessedPhoto? Photo, string? Problem)> CleanAsync(
        Stream source, bool withThumbnail, CancellationToken reading, CancellationToken cancellationToken) =>
        await CleanAsync(await ReadAtMostAsync(source, PhotoFormat.MaxSizeBytes, reading), withThumbnail, cancellationToken);

    /// <param name="content">What <see cref="ReadAtMostAsync"/> read.</param>
    private async Task<(ProcessedPhoto? Photo, string? Problem)> CleanAsync(MemoryStream? content, bool withThumbnail, CancellationToken cancellationToken)
    {
        if (content is null || content.Length == 0)
        {
            return (null, "empty or too large");
        }

        var (photo, rejection) = await new PhotoProcessor(processing.Value).ProcessAsync(content.ToArray(), withThumbnail, cancellationToken);
        return (photo, photo is null ? $"not a supported image ({rejection})" : null);
    }

    /// <summary>Stores a fetched picture; a failure leaves it without one (it is drawn instead).</summary>
    private async Task StoreAsync(DemoPicture picture, ProcessedPhoto photo, Run run)
    {
        try
        {
            await run.Saves.WaitAsync(run.Cancellation);
            try
            {
                await picture.StoreAsync(storage, photo, run.Stored, run.Cancellation);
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
    /// Sends a request, up to <see cref="DemoPhotoOptions.DownloadAttempts"/> times when the network fails, a request times out
    /// or the server answers 429, 408 or 5xx; the wait grows with each attempt. A <c>Retry-After</c> header is honoured as long as
    /// it fits in the time left (otherwise the answer is returned as is: trying sooner would only be refused again). The last
    /// answer is returned as is, the last failure thrown; nothing is retried once the time is used up.
    /// </summary>
    private async Task<HttpResponseMessage> SendWithRetryAsync(Uri url, Run run)
    {
        var attempts = run.Settings.DownloadAttempts;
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

                var asked = RetryAfterOf(response);
                if (asked is { } wait)
                {
                    var fits = wait < run.Remaining;
                    LogThrottled(url, (int)response.StatusCode, wait.TotalSeconds, fits);
                    if (!fits)
                    {
                        return response;
                    }
                }

                delay = asked ?? run.Settings.RetryDelay * attempt;
                response.Dispose();
            }
            catch (Exception e) when ((e is HttpRequestException or OperationCanceledException) && !run.Budget.IsCancellationRequested && attempt < attempts)
            {
                delay = run.Settings.RetryDelay * attempt;
            }

            await Task.Delay(delay, run.Budget);
        }
    }

    /// <summary>The wait the server asks for, given as a duration or as a date.</summary>
    private static TimeSpan? RetryAfterOf(HttpResponseMessage response)
    {
        var header = response.Headers.RetryAfter;
        var wait = header?.Delta ?? header?.Date - DateTimeOffset.UtcNow;
        return wait < TimeSpan.Zero ? TimeSpan.Zero : wait;
    }

    internal static bool IsTransient(HttpStatusCode status) =>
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

    [LoggerMessage(Level = LogLevel.Information, Message = "Demo photos: {Stored} fetched and stored, {Failed} to draw instead, in {ElapsedMilliseconds} ms")]
    private partial void LogFetched(int stored, int failed, long elapsedMilliseconds);

    [LoggerMessage(Level = LogLevel.Warning, Message = "{Count} pictures of the demo manifest could not be used (neither from the photo pack nor from their address)")]
    private partial void LogEntriesUnused(int count);

    [LoggerMessage(Level = LogLevel.Warning, Message = "Demo photo pack file skipped ({Reason}): {File}")]
    private partial void LogPackFileSkipped(string file, string reason);

    [LoggerMessage(Level = LogLevel.Warning, Message = "The demo photo pack of the bucket could not be listed; this generation does without it")]
    private partial void LogBucketPackNotListed(Exception exception);

    [LoggerMessage(Level = LogLevel.Warning, Message = "Demo photo pack object skipped ({Reason}): {Key}")]
    private partial void LogPackObjectSkipped(string key, string reason);

    [LoggerMessage(Level = LogLevel.Warning, Message = "Demo photo of {Wanted} is the same picture as one already placed; it is not used")]
    private partial void LogDuplicate(string wanted);

    [LoggerMessage(Level = LogLevel.Information, Message = "A demo photo source throttled a request ({Status}, Retry-After {Seconds} s, waited: {Waited}): {Url}")]
    private partial void LogThrottled(Uri url, int status, double seconds, bool waited);

    [LoggerMessage(Level = LogLevel.Debug, Message = "Demo photo skipped ({Reason}): {Url}")]
    private partial void LogDownloadFailed(Uri url, string reason);

    [LoggerMessage(Level = LogLevel.Warning, Message = "Demo photo could not be stored; a drawn picture takes its place")]
    private partial void LogStoreFailed(Exception exception);
}
