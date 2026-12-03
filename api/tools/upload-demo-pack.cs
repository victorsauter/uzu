// Uploads the pictures of the demo manifest, from a local photo pack, to the bucket the API reads them from (ADR 0061).
//
//   cd api
//   dotnet run tools/upload-demo-pack.cs -- <folder of the photo pack>
//
// The bucket comes from the environment variables of the API: Storage__S3__ServiceUrl, Storage__S3__Bucket ("photos" if
// unset), Storage__S3__Region, Storage__S3__AccessKeyId, Storage__S3__SecretAccessKey; DemoData__Photos__PackPrefix if the
// API has its own. No secret and no address of the storage is ever printed. Objects already there with the same size are
// left as they are. Exit code: 0 when the bucket has every picture of the manifest, 1 when one is missing or failed, 2
// when nothing could be tried.
#:project ../src/Uzu.Api/Uzu.Api.csproj
#:property PublishAot=false

using System.Collections.Concurrent;
using Amazon.Runtime;
using Amazon.S3;
using Amazon.S3.Model;
using Uzu.Api.Features.DemoData;
using Uzu.Api.Features.Photos;
using Uzu.Api.Infrastructure.Storage;

const int ParallelUploads = 4;
const int Attempts = 5;

if (args.Length != 1 || !Directory.Exists(args[0]))
{
    return Refuse("Usage: dotnet run tools/upload-demo-pack.cs -- <folder of the photo pack> (an existing folder).");
}

var folder = Path.GetFullPath(args[0]);
var settings = new S3StorageOptions
{
    ServiceUrl = Variable("Storage__S3__ServiceUrl"),
    Bucket = Variable("Storage__S3__Bucket") ?? "photos",
    Region = Variable("Storage__S3__Region"),
    AccessKeyId = Variable("Storage__S3__AccessKeyId"),
    SecretAccessKey = Variable("Storage__S3__SecretAccessKey"),
};
var unset = new[] { "ServiceUrl", "Region", "AccessKeyId", "SecretAccessKey" }.Where(k => Variable($"Storage__S3__{k}") is null).ToList();
if (unset.Count > 0)
{
    return Refuse($"Set these environment variables first: {string.Join(", ", unset.Select(k => $"Storage__S3__{k}"))}.");
}

if (!Uri.TryCreate(settings.ServiceUrl, UriKind.Absolute, out var address) || address.Scheme is not ("http" or "https"))
{
    return Refuse("Storage__S3__ServiceUrl must be an absolute http or https URL.");
}

var prefix = Environment.GetEnvironmentVariable("DemoData__Photos__PackPrefix") ?? DemoPhotoOptions.DefaultPackPrefix;
if (prefix.Length == 0 || !DemoPhotoOptions.IsValidPackPrefix(prefix))
{
    return Refuse("DemoData__Photos__PackPrefix must be folder names each followed by '/' (or be unset).");
}

try
{
    // The files the manifest names, and the pictures the folder lacks.
    var files = new SortedDictionary<string, long>(StringComparer.Ordinal);
    var missing = new List<string>();
    foreach (var entry in DemoPhotoManifest.LoadEmbedded().UsableEntries.DistinctBy(e => (e.Source, e.SourceId)))
    {
        var present = DemoPhotoPack.FileNamesOf(entry).Where(name => File.Exists(Path.Combine(folder, name))).ToList();
        if (present.Count == 0)
        {
            missing.Add($"{entry.Source}-{entry.SourceId}");
        }

        foreach (var name in present)
        {
            files[name] = new FileInfo(Path.Combine(folder, name)).Length;
        }
    }

    using var client = S3PhotoStorage.CreateClient(settings, config =>
    {
        // Retries are counted here.
        config.MaxErrorRetry = 0;
        config.Timeout = TimeSpan.FromSeconds(60);
    });

    var remote = new Dictionary<string, long>(StringComparer.Ordinal);
    try
    {
        var request = new ListObjectsV2Request { BucketName = settings.Bucket, Prefix = prefix };
        ListObjectsV2Response page;
        do
        {
            page = await RetryAsync(() => client.ListObjectsV2Async(request));
            foreach (var found in page.S3Objects ?? [])
            {
                remote[found.Key] = found.Size ?? -1;
            }

            request.ContinuationToken = page.NextContinuationToken;
        }
        while (page.IsTruncated == true && !string.IsNullOrEmpty(page.NextContinuationToken));
    }
    catch (Exception e)
    {
        return Refuse($"The bucket could not be listed ({Reason(e)}).");
    }

    var uploaded = 0;
    var skipped = 0;
    var failed = new ConcurrentBag<string>();
    await Parallel.ForEachAsync(files, new ParallelOptions { MaxDegreeOfParallelism = ParallelUploads }, async (file, _) =>
    {
        var (name, size) = file;
        if (remote.TryGetValue(prefix + name, out var there) && there == size)
        {
            Interlocked.Increment(ref skipped);
            return;
        }

        try
        {
            await RetryAsync(async () =>
            {
                // Opened again for each attempt: an upload closes its stream.
                await using var content = File.OpenRead(Path.Combine(folder, name));
                return await client.PutObjectAsync(new PutObjectRequest
                {
                    BucketName = settings.Bucket,
                    Key = prefix + name,
                    InputStream = content,
                    ContentType = PhotoFormat.ContentTypeForFileName(name.Replace(".jpeg", ".jpg", StringComparison.Ordinal)),
                });
            });
            Interlocked.Increment(ref uploaded);
        }
        catch (Exception e)
        {
            failed.Add($"{name} ({Reason(e)})");
        }
    });

    foreach (var picture in missing.Order(StringComparer.Ordinal))
    {
        Console.WriteLine($"missing locally: {picture}");
    }

    foreach (var failure in failed.Order(StringComparer.Ordinal))
    {
        Console.WriteLine($"failed: {failure}");
    }

    Console.WriteLine($"uploaded: {uploaded}, skipped (already there): {skipped}, missing locally: {missing.Count}, failed: {failed.Count}");
    return missing.Count == 0 && failed.IsEmpty ? 0 : 1;
}
catch (Exception e)
{
    // Never the message: it may name the storage.
    return Refuse($"The upload stopped ({Reason(e)}).");
}

static string? Variable(string name) => Environment.GetEnvironmentVariable(name) is { } value && !string.IsNullOrWhiteSpace(value) ? value : null;

static int Refuse(string message)
{
    Console.Error.WriteLine(message);
    return 2;
}

// The kind of failure, without its message.
static string Reason(Exception e) => e is AmazonServiceException { StatusCode: not 0 } s ? $"HTTP {(int)s.StatusCode} {s.ErrorCode}".TrimEnd() : e.GetType().Name;

static async Task<T> RetryAsync<T>(Func<Task<T>> call)
{
    for (var attempt = 1; ; attempt++)
    {
        try
        {
            return await call();
        }
        catch (Exception e) when (attempt < Attempts && S3DemoPackBucket.IsTransient(e))
        {
            await Task.Delay(TimeSpan.FromSeconds(attempt));
        }
    }
}
