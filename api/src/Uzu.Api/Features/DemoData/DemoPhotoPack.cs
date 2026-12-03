using Microsoft.Extensions.Options;
using Uzu.Api.Infrastructure.Storage;

namespace Uzu.Api.Features.DemoData;

/// <summary>
/// The photo pack of the demo data (ADR 0061): files named <c>{source}-{sourceId}</c> after the entries of the manifest, in a
/// local folder (<c>DemoData:Photos:PackDirectory</c>) and, with the S3 storage, in its bucket under
/// <c>DemoData:Photos:PackPrefix</c>. This says where they are; <see cref="DemoPhotoFetcher"/> reads them.
/// </summary>
public sealed partial class DemoPhotoPack(
    IDemoPackBucket bucket,
    IOptions<DemoDataOptions> options,
    IOptions<StorageOptions> storage,
    IHostEnvironment environment,
    ILogger<DemoPhotoPack> logger)
{
    private static readonly string[] Extensions = [".jpg", ".jpeg", ".png", ".webp"];

    internal IDemoPackBucket Bucket => bucket;

    /// <summary>The prefix of the pack in the bucket; null without one (local storage, or an empty prefix).</summary>
    internal string? BucketPrefix =>
        storage.Value.Provider == PhotoStorageProvider.S3 && options.Value.Photos.PackPrefix is { Length: > 0 } prefix ? prefix : null;

    /// <summary>The names the picture of an entry may have in the pack, the preferred one first.</summary>
    public static IEnumerable<string> FileNamesOf(DemoPhotoEntry entry) => Extensions.Select(extension => $"{entry.Source}-{entry.SourceId}{extension}");

    /// <summary>The folder of the pack, relative to the application folder if not absolute; null without one.</summary>
    internal string? FindDirectory()
    {
        var configured = options.Value.Photos.PackDirectory;
        if (string.IsNullOrWhiteSpace(configured))
        {
            return null;
        }

        var directory = Path.GetFullPath(configured, environment.ContentRootPath);
        if (!Directory.Exists(directory))
        {
            LogNoPack(directory);
        }

        return directory;
    }

    /// <summary>The keys of every object of the pack in the bucket, page after page; throws when the storage keeps failing.</summary>
    internal async Task<IReadOnlySet<string>> ListBucketAsync(string prefix, CancellationToken cancellationToken)
    {
        var keys = new HashSet<string>(StringComparer.Ordinal);
        string? continuation = null;
        do
        {
            var page = await RetryAsync(attempt => bucket.ListAsync(prefix, continuation, attempt), cancellationToken);
            keys.UnionWith(page.Keys);
            continuation = page.Next;
        }
        while (continuation is not null);

        return keys;
    }

    /// <summary>
    /// Runs a read of the bucket, up to <see cref="DemoPhotoOptions.DownloadAttempts"/> times when it fails for a passing reason
    /// (<see cref="S3DemoPackBucket.IsTransient"/>), each attempt within <see cref="DemoPhotoOptions.Timeout"/> and the wait growing
    /// with each one, like the downloads. The last failure is thrown.
    /// </summary>
    internal async Task<T> RetryAsync<T>(Func<CancellationToken, Task<T>> read, CancellationToken cancellationToken)
    {
        var settings = options.Value.Photos;
        for (var attempt = 1; ; attempt++)
        {
            using var timeout = CancellationTokenSource.CreateLinkedTokenSource(cancellationToken);
            timeout.CancelAfter(settings.Timeout);
            try
            {
                return await read(timeout.Token);
            }
            catch (Exception e) when (attempt < settings.DownloadAttempts && !cancellationToken.IsCancellationRequested && S3DemoPackBucket.IsTransient(e))
            {
                await Task.Delay(settings.RetryDelay * attempt, cancellationToken);
            }
        }
    }

    /// <summary>
    /// How many pictures of the manifest the pack holds, from the folder and a listing of the bucket: nothing is downloaded nor
    /// checked. Throws when the bucket cannot be listed.
    /// </summary>
    internal async Task<DemoPhotoPackResponse> CheckAsync(DemoPhotoManifest manifest, CancellationToken cancellationToken)
    {
        var directory = FindDirectory();
        var prefix = BucketPrefix;
        var keys = prefix is null ? null : await ListBucketAsync(prefix, cancellationToken);
        var found = manifest.UsableEntries.Count(entry => FileNamesOf(entry).Any(name =>
            (directory is not null && File.Exists(Path.Combine(directory, name))) || keys?.Contains(prefix + name) == true));
        return new DemoPhotoPackResponse(manifest.Entries.Count, found);
    }

    [LoggerMessage(Level = LogLevel.Warning, Message = "The demo photo pack folder does not exist: {Directory}")]
    private partial void LogNoPack(string directory);
}
