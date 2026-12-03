using System.Net;
using Amazon.Runtime;
using Amazon.S3;
using Amazon.S3.Model;
using Microsoft.Extensions.Options;
using Uzu.Api.Infrastructure.Storage;

namespace Uzu.Api.Features.DemoData;

/// <summary>A page of a listing of the bucket; <paramref name="Next"/> asks for the following one, null after the last.</summary>
public sealed record DemoPackPage(IReadOnlyList<string> Keys, string? Next);

/// <summary>
/// Reads the photo pack kept in the bucket of the S3 storage (ADR 0061). Separate from <see cref="IPhotoStorage"/>, whose
/// names (<see cref="PhotoFileNames"/>) rule out the keys of the pack: its objects are neither served by the photo API nor
/// deleted with the demo data. Nothing here writes or deletes.
/// </summary>
public interface IDemoPackBucket
{
    /// <summary>One page of the keys that start with <paramref name="prefix"/>.</summary>
    Task<DemoPackPage> ListAsync(string prefix, string? continuation, CancellationToken cancellationToken);

    /// <summary>The content of an object, read as it arrives; null when it does not exist.</summary>
    Task<Stream?> OpenReadAsync(string key, CancellationToken cancellationToken);
}

/// <summary>The pack in the bucket of <c>Storage:S3</c>, with its credentials. The client is only created when the pack is read.</summary>
public sealed class S3DemoPackBucket(IOptions<StorageOptions> options) : IDemoPackBucket, IDisposable
{
    // No retry inside the SDK: DemoPhotoPack retries, like the downloads, so that the attempts are not multiplied.
    private readonly Lazy<AmazonS3Client> _client = new(() => S3PhotoStorage.CreateClient(options.Value.S3, config => config.MaxErrorRetry = 0));

    /// <summary>Keys asked for in each page of a listing.</summary>
    internal int PageSize { get; init; } = 1000;

    public async Task<DemoPackPage> ListAsync(string prefix, string? continuation, CancellationToken cancellationToken)
    {
        var response = await _client.Value.ListObjectsV2Async(
            new ListObjectsV2Request { BucketName = options.Value.S3.Bucket, Prefix = prefix, ContinuationToken = continuation, MaxKeys = PageSize },
            cancellationToken);
        var next = response.IsTruncated == true && !string.IsNullOrEmpty(response.NextContinuationToken) ? response.NextContinuationToken : null;
        return new DemoPackPage([.. (response.S3Objects ?? []).Select(o => o.Key)], next);
    }

    public async Task<Stream?> OpenReadAsync(string key, CancellationToken cancellationToken)
    {
        try
        {
            // Not disposed here: disposing the stream releases the response.
            var response = await _client.Value.GetObjectAsync(options.Value.S3.Bucket, key, cancellationToken);
            return response.ResponseStream;
        }
        catch (AmazonS3Exception e) when (e.StatusCode == HttpStatusCode.NotFound || e.ErrorCode == "NoSuchKey")
        {
            return null;
        }
    }

    /// <summary>
    /// Whether trying again may succeed: no answer at all (network, timeout, connection cut), a throttled or overloaded storage
    /// (429, 408, 5xx, « SlowDown », « Too many connections ») — never a refusal such as wrong keys or a missing bucket.
    /// </summary>
    public static bool IsTransient(Exception exception) => exception switch
    {
        AmazonServiceException { StatusCode: not 0 } e => DemoPhotoFetcher.IsTransient(e.StatusCode)
            || e.ErrorCode is "SlowDown" or "RequestTimeout"
            || e.Message.Contains("too many connections", StringComparison.OrdinalIgnoreCase),
        AmazonServiceException or AmazonClientException or HttpRequestException or IOException or OperationCanceledException or TimeoutException => true,
        _ => false,
    };

    public void Dispose()
    {
        if (_client.IsValueCreated)
        {
            _client.Value.Dispose();
        }
    }
}
