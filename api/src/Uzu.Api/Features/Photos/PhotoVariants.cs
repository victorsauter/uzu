namespace Uzu.Api.Features.Photos;

/// <summary>
/// The small variant stored next to each photo, and its blurred placeholder. The avatar, the cover and a dog's photo have
/// a variant (<c>photoThumbnailUrl</c>, <c>coverThumbnailUrl</c>); a <see cref="Photo"/> row has a small thumbnail for grids
/// (<c>smallThumbnailUrl</c>) next to its 640 px thumbnail. Every photo has a ThumbHash placeholder (<c>photoPlaceholder</c>,
/// <c>coverPlaceholder</c>, <c>placeholder</c>): Base64 of the hash bytes, to pass as <c>placeholder={{ thumbhash }}</c> to
/// <c>expo-image</c>.
/// </summary>
/// <remarks>
/// <para>
/// A variant is a lossy WebP whatever the format of the original: about a third lighter than a JPEG of the same quality,
/// with transparency for a PNG, and displayed by <c>expo-image</c> on iOS and Android. It keeps the proportions of the
/// cleaned original and is never enlarged: it is the smallest size that covers its box (so that a <c>cover</c> crop on the
/// device stays sharp), its long side capped.
/// </para>
/// <para>
/// A variant column is null for a photo uploaded before variants existed, until the backfill
/// (<see cref="PhotoVariantBackfillJob"/>) produces it. When the backfill cannot (the original is missing or does not decode),
/// it writes the original's own file name instead, so that the photo is not tried again: a variant name may then be the
/// original's (or, for a <see cref="Photo"/>, its thumbnail's), and deleting both names is harmless.
/// </para>
/// </remarks>
public static class PhotoVariants
{
    /// <summary>Format of every variant.</summary>
    public static readonly PhotoFormat Format = PhotoFormat.WebP;

    /// <summary>Longest a stored placeholder is: a ThumbHash is 25 bytes at most, 36 characters in Base64.</summary>
    public const int PlaceholderMaxLength = 64;

    /// <summary>
    /// Size of the variant of a <paramref name="width"/> × <paramref name="height"/> cleaned image: the smallest that covers
    /// the box of its <paramref name="use"/> (avatar: a square of <see cref="PhotoProcessingOptions.AvatarVariantSide"/>; cover:
    /// <see cref="PhotoProcessingOptions.CoverVariantWidth"/> wide in 16:9; small thumbnail: a square of
    /// <see cref="PhotoProcessingOptions.SmallThumbnailSide"/>), long side capped (twice the box for an avatar and a cover,
    /// <see cref="PhotoProcessingOptions.ThumbnailSide"/> for a small thumbnail), never larger than the image.
    /// </summary>
    public static (int Width, int Height) Size(int width, int height, PhotoUse use, PhotoProcessingOptions options)
    {
        var (boxWidth, boxHeight, maxLong) = use switch
        {
            PhotoUse.Avatar => (options.AvatarVariantSide, options.AvatarVariantSide, options.AvatarVariantSide * 2),
            PhotoUse.Cover => (options.CoverVariantWidth, (int)Math.Round(options.CoverVariantWidth * 9 / 16.0), options.CoverVariantWidth * 2),
            PhotoUse.Gallery => (options.SmallThumbnailSide, options.SmallThumbnailSide, options.ThumbnailSide),
            _ => (width, height, Math.Max(width, height)),
        };
        var scale = Math.Min(1.0, Math.Max((double)boxWidth / width, (double)boxHeight / height));
        scale = Math.Min(scale, (double)maxLong / Math.Max(width, height));
        return (Math.Max(1, (int)Math.Round(width * scale)), Math.Max(1, (int)Math.Round(height * scale)));
    }

    /// <summary>WebP quality of the variant of a <paramref name="use"/>.</summary>
    public static int Quality(PhotoUse use, PhotoProcessingOptions options) => use switch
    {
        PhotoUse.Avatar => options.AvatarVariantQuality,
        PhotoUse.Cover => options.CoverVariantQuality,
        _ => options.SmallThumbnailQuality,
    };
}
