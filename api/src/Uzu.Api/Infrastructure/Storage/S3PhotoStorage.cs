using System.Net;
using Amazon.Runtime;
using Amazon.S3;
using Amazon.S3.Model;
using Uzu.Api.Features.Photos;

namespace Uzu.Api.Infrastructure.Storage;

/// <summary>
/// Stores photos as objects in a bucket of an S3-compatible service (Supabase Storage, MinIO...), ADR 0043.
/// Object keys are the same random file names as on disk; the bucket stays private, the API relays the bytes.
/// A download is streamed from the storage to the client, never buffered: the response of the storage service is held open
/// until the content is disposed.
/// </summary>
public sealed partial class S3PhotoStorage(IAmazonS3 client, string bucket, ILogger<S3PhotoStorage> logger) : IPhotoStorage, IDisposable
{
    /// <summary>
    /// The client for an S3-compatible service: custom endpoint, path-style addressing (the bucket is in the path, not
    /// in the host name), signing region from the configuration, and checksums only where the protocol requires them.
    /// Since AWSSDK.S3 4.x the SDK adds a checksum to uploads and validates downloads by default, which many
    /// S3-compatible services do not support; <c>WHEN_REQUIRED</c> restores the behaviour of earlier versions.
    /// </summary>
    public static AmazonS3Client CreateClient(S3StorageOptions options, Action<AmazonS3Config>? configure = null)
    {
        var config = new AmazonS3Config
        {
            ServiceURL = options.ServiceUrl,
            ForcePathStyle = true,
            AuthenticationRegion = options.Region,
            RequestChecksumCalculation = RequestChecksumCalculation.WHEN_REQUIRED,
            ResponseChecksumValidation = ResponseChecksumValidation.WHEN_REQUIRED,
        };
        configure?.Invoke(config);
        return new AmazonS3Client(new BasicAWSCredentials(options.AccessKeyId, options.SecretAccessKey), config);
    }

    public async Task<string> SaveAsync(Stream content, string extension, CancellationToken cancellationToken)
    {
        var fileName = PhotoFileNames.New(extension);
        var body = content;
        if (!content.CanSeek)
        {
            // The SDK needs the length, and may rewind the stream on a retry.
            body = new MemoryStream();
            await content.CopyToAsync(body, cancellationToken);
            body.Position = 0;
        }

        try
        {
            await client.PutObjectAsync(
                new PutObjectRequest
                {
                    BucketName = bucket,
                    Key = fileName,
                    InputStream = body,
                    ContentType = PhotoFormat.ContentTypeForFileName(fileName),
                    AutoCloseStream = false,
                },
                cancellationToken);
        }
        finally
        {
            if (!ReferenceEquals(body, content))
            {
                await body.DisposeAsync();
            }
        }

        return fileName;
    }

    public async Task<PhotoContent?> OpenReadAsync(string fileName, CancellationToken cancellationToken)
    {
        if (!PhotoFileNames.IsValid(fileName))
        {
            return null;
        }

        try
        {
            // Streamed: the response stays open until the content is disposed, which is when the caller has sent the
            // last byte (or the client went away).
            var response = await client.GetObjectAsync(bucket, fileName, cancellationToken);
            long? length = response.ContentLength >= 0 ? response.ContentLength : null;
            return new PhotoContent(new ResponseOwningStream(response), length);
        }
        catch (AmazonS3Exception e) when (e.StatusCode == HttpStatusCode.NotFound || e.ErrorCode == "NoSuchKey")
        {
            return null;
        }
    }

    /// <summary>The body of an object, which releases the response (and its connection) when it is disposed.</summary>
    private sealed class ResponseOwningStream(GetObjectResponse response) : Stream
    {
        private readonly Stream _body = response.ResponseStream;

        public override bool CanRead => true;

        public override bool CanSeek => false;

        public override bool CanWrite => false;

        public override long Length => throw new NotSupportedException();

        public override long Position
        {
            get => throw new NotSupportedException();
            set => throw new NotSupportedException();
        }

        public override int Read(byte[] buffer, int offset, int count) => _body.Read(buffer, offset, count);

        public override int Read(Span<byte> buffer) => _body.Read(buffer);

        public override Task<int> ReadAsync(byte[] buffer, int offset, int count, CancellationToken cancellationToken) =>
            _body.ReadAsync(buffer, offset, count, cancellationToken);

        public override ValueTask<int> ReadAsync(Memory<byte> buffer, CancellationToken cancellationToken = default) =>
            _body.ReadAsync(buffer, cancellationToken);

        public override void Flush()
        {
        }

        public override long Seek(long offset, SeekOrigin origin) => throw new NotSupportedException();

        public override void SetLength(long value) => throw new NotSupportedException();

        public override void Write(byte[] buffer, int offset, int count) => throw new NotSupportedException();

        protected override void Dispose(bool disposing)
        {
            if (disposing)
            {
                response.Dispose();
            }

            base.Dispose(disposing);
        }
    }

    public async Task DeleteAsync(string fileName, CancellationToken cancellationToken)
    {
        if (!PhotoFileNames.IsValid(fileName))
        {
            return;
        }

        try
        {
            // S3 answers success for a key that does not exist: deleting twice is harmless.
            await client.DeleteObjectAsync(bucket, fileName, cancellationToken);
        }
        catch (Exception e)
        {
            // The caller already committed its change: an object left behind must not fail the request.
            LogDeleteFailed(e, fileName);
        }
    }

    public void Dispose() => client.Dispose();

    [LoggerMessage(Level = LogLevel.Warning, Message = "Photo object {FileName} could not be deleted and stays in the bucket")]
    private partial void LogDeleteFailed(Exception exception, string fileName);
}
