namespace Uzu.Api.Infrastructure.Storage;

/// <summary>
/// Stores photo files under opaque, random file names. The implementation is chosen at
/// startup (local disk for now, see ADR 0010); callers only keep the returned file name.
/// </summary>
public interface IPhotoStorage
{
    /// <summary>Saves the content under a new random name ending with <paramref name="extension"/> (e.g. ".jpg").</summary>
    Task<string> SaveAsync(Stream content, string extension, CancellationToken cancellationToken);

    /// <summary>
    /// Opens a stored file for reading, or returns null when it does not exist. The content is streamed from the storage, never
    /// loaded in memory first: the caller owns it and must dispose it (which also releases the storage connection).
    /// </summary>
    Task<PhotoContent?> OpenReadAsync(string fileName, CancellationToken cancellationToken);

    /// <summary>
    /// Deletes a stored file; does nothing when it does not exist. Never throws because the file could not be
    /// removed (rights, disk): callers delete after committing their change, so a failure is logged as a warning
    /// and the file stays behind rather than failing the request.
    /// </summary>
    Task DeleteAsync(string fileName, CancellationToken cancellationToken);
}

/// <summary>
/// A stored photo being read: its bytes as a forward-only stream and, when the storage knows it, their number. Disposing it
/// disposes the stream and whatever is behind it (the response of the storage service, for a bucket).
/// </summary>
public sealed class PhotoContent(Stream stream, long? length) : IAsyncDisposable, IDisposable
{
    public Stream Stream { get; } = stream;

    /// <summary>Size in bytes, or null when the storage did not tell.</summary>
    public long? Length { get; } = length;

    public void Dispose() => Stream.Dispose();

    public ValueTask DisposeAsync() => Stream.DisposeAsync();
}
