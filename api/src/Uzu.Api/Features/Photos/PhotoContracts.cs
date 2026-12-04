namespace Uzu.Api.Features.Photos;

/// <summary>
/// A <see cref="Photo"/>: <c>url</c> is the cleaned original, <c>thumbnailUrl</c> its thumbnail (640 px on the long
/// side at most), both paths relative to the API origin (<c>/photos/…</c>); <c>width</c> and <c>height</c> are those
/// of the original.
/// </summary>
/// <param name="SmallThumbnailUrl">
/// A smaller thumbnail for grids (WebP, short side 384 px, long side 640 px at most; <see cref="PhotoVariants"/>), relative
/// path; null for a photo uploaded before it existed, until it is produced.
/// </param>
/// <param name="Placeholder">
/// ThumbHash of the photo in standard Base64, to show blurred while it loads (<c>expo-image</c>:
/// <c>placeholder={{ thumbhash: placeholder }}</c>); null when there is none yet.
/// </param>
public sealed record PhotoResponse(Guid Id, string Url, string ThumbnailUrl, int Width, int Height, string? SmallThumbnailUrl, string? Placeholder)
{
    public static PhotoResponse From(Photo photo) => new(
        photo.Id,
        PhotoUrls.Of(photo.FileName),
        PhotoUrls.Of(photo.ThumbnailFileName),
        photo.Width,
        photo.Height,
        PhotoUrls.For(photo.SmallThumbnailFileName),
        photo.Placeholder);
}
