namespace Uzu.Api.Features.Photos;

/// <summary>
/// A <see cref="Photo"/>: <c>url</c> is the cleaned original, <c>thumbnailUrl</c> its thumbnail (640 px on the long
/// side at most), both paths relative to the API origin (<c>/photos/…</c>); <c>width</c> and <c>height</c> are those
/// of the original.
/// </summary>
public sealed record PhotoResponse(Guid Id, string Url, string ThumbnailUrl, int Width, int Height)
{
    public static PhotoResponse From(Photo photo) => new(
        photo.Id,
        PhotoUrls.Of(photo.FileName),
        PhotoUrls.Of(photo.ThumbnailFileName),
        photo.Width,
        photo.Height);
}
