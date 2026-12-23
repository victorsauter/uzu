using Uzu.Api.Infrastructure.Storage;

namespace Uzu.Api.Features.Photos;

/// <summary>
/// The files behind the photos, in the storage: used by the photo, souvenir and organisation endpoints and by the variant
/// backfill. The rows that name the files are the callers' business.
/// </summary>
internal static class PhotoFiles
{
    /// <summary>Stores the bytes of an image as a new file and returns its name.</summary>
    public static async Task<string> StoreAsync(IPhotoStorage storage, byte[] content, PhotoFormat format, CancellationToken cancellationToken)
    {
        await using var stream = new MemoryStream(content, writable: false);
        return await storage.SaveAsync(stream, format.Extension, cancellationToken);
    }

    /// <summary>Erases stored files; called only once the change that drops their reference is committed.</summary>
    public static async Task DeleteFilesAsync(IPhotoStorage storage, IEnumerable<string?> fileNames, CancellationToken cancellationToken)
    {
        foreach (var fileName in fileNames.OfType<string>())
        {
            await storage.DeleteAsync(fileName, cancellationToken);
        }
    }
}
