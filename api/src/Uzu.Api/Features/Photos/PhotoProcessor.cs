using SkiaSharp;

namespace Uzu.Api.Features.Photos;

/// <summary>Why a photo was not accepted.</summary>
public enum PhotoRejection
{
    /// <summary>Not a JPEG, PNG or WebP image, or the content cannot be decoded.</summary>
    UnsupportedFormat,

    /// <summary>The decoded image has more pixels than <see cref="PhotoProcessingOptions.MaxPixels"/>.</summary>
    TooManyPixels,
}

/// <summary>What a photo is for, which decides the images produced next to the cleaned original.</summary>
public enum PhotoUse
{
    /// <summary>The cleaned original only.</summary>
    Plain,

    /// <summary>
    /// A person's avatar or a dog's photo, shown small (20 to 112 pt): a small variant whose short side is
    /// <see cref="PhotoProcessingOptions.AvatarVariantSide"/>, and a placeholder.
    /// </summary>
    Avatar,

    /// <summary>A profile cover, shown full width in 16:9: a variant covering <see cref="PhotoProcessingOptions.CoverVariantWidth"/> × 9/16 of it, and a placeholder.</summary>
    Cover,

    /// <summary>
    /// A <see cref="Photo"/> row (souvenir, organisation page): the thumbnail (<see cref="PhotoProcessingOptions.ThumbnailSide"/>),
    /// a small thumbnail for grids (<see cref="PhotoProcessingOptions.SmallThumbnailSide"/>) and a placeholder.
    /// </summary>
    Gallery,
}

/// <summary>
/// A cleaned photo: the bytes to store, their real format and the dimensions of the cleaned image, plus what its
/// <see cref="PhotoUse"/> asks for: the thumbnail in the same format (<see cref="PhotoProcessingOptions.ThumbnailSide"/> on
/// the long side at most), the small variant (always <see cref="PhotoVariants.Format"/>) and the ThumbHash placeholder
/// (<see cref="PhotoVariants"/>). The variant and the placeholder are null when they could not be produced: that never
/// refuses the photo, the backfill (<see cref="PhotoVariantBackfillJob"/>) tries again later.
/// </summary>
public sealed record ProcessedPhoto(
    byte[] Content, PhotoFormat Format, int Width, int Height, byte[]? Thumbnail = null, byte[]? Variant = null, string? Placeholder = null);

/// <summary>What <see cref="PhotoProcessor.DeriveAsync"/> produces from a photo already stored: its small variant and its placeholder.</summary>
public sealed record DerivedPhoto(byte[]? Variant, string? Placeholder);

/// <summary>
/// Cleans every photo before it is stored (ADR 0032): the image is decoded then written again from
/// its pixels only, so no metadata survives (EXIF with the GPS position, XMP, IPTC, comments, original
/// colour profile) and nothing hidden behind a valid header either. The EXIF orientation is applied
/// to the pixels, the image is scaled down above <see cref="PhotoProcessingOptions.MaxSide"/>, and
/// an image with too many pixels or that does not decode is refused. The same pass produces, from the cleaned bitmap
/// (no second decoding, same one-at-a-time limit), the thumbnail of a <see cref="Photo"/> (ADR 0046), the small variant
/// of every photo and its ThumbHash placeholder (<see cref="PhotoUse"/>).
/// </summary>
public sealed class PhotoProcessor(PhotoProcessingOptions options)
{
    // Decoding holds a bitmap (4 bytes per pixel) in memory: one image at a time, so the peak per
    // upload is bounded and documented (ADR 0032). The backfill of older photos waits on it too.
    private static readonly SemaphoreSlim Gate = new(1, 1);

    public Task<(ProcessedPhoto? Photo, PhotoRejection? Rejection)> ProcessAsync(byte[] content, CancellationToken cancellationToken) =>
        ProcessAsync(content, PhotoUse.Plain, cancellationToken);

    /// <summary>Cleans the image and produces, in the same pass and from the same bitmap, what its <paramref name="use"/> asks for.</summary>
    public async Task<(ProcessedPhoto? Photo, PhotoRejection? Rejection)> ProcessAsync(byte[] content, PhotoUse use, CancellationToken cancellationToken)
    {
        var format = PhotoFormat.Detect(content.AsSpan(0, Math.Min(content.Length, PhotoFormat.HeaderLength)));
        if (format is null)
        {
            return (null, PhotoRejection.UnsupportedFormat);
        }

        await Gate.WaitAsync(cancellationToken);
        try
        {
            return await Task.Run(() => Process(content, format, use), cancellationToken);
        }
        finally
        {
            Gate.Release();
        }
    }

    /// <summary>
    /// The small variant and the placeholder of a photo already cleaned and stored (the backfill of older photos, the drawn
    /// demo pictures), for its <paramref name="use"/>: the stored image is decoded at the smallest size the codec offers that
    /// still covers the variant, under the same one-at-a-time limit as an upload. Null when it does not decode; a part that
    /// cannot be produced is null.
    /// </summary>
    public async Task<DerivedPhoto?> DeriveAsync(byte[] cleaned, PhotoUse use, CancellationToken cancellationToken)
    {
        var format = PhotoFormat.Detect(cleaned.AsSpan(0, Math.Min(cleaned.Length, PhotoFormat.HeaderLength)));
        if (format is null || use == PhotoUse.Plain)
        {
            return null;
        }

        await Gate.WaitAsync(cancellationToken);
        try
        {
            return await Task.Run(() => Derive(cleaned, use), cancellationToken);
        }
        finally
        {
            Gate.Release();
        }
    }

    private DerivedPhoto? Derive(byte[] cleaned, PhotoUse use)
    {
        try
        {
            using var stream = new SKMemoryStream(cleaned);
            using var codec = SKCodec.Create(stream, out var created);
            if (codec is null || created != SKCodecResult.Success || codec.Info.Width <= 0 || codec.Info.Height <= 0
                || (long)codec.Info.Width * codec.Info.Height > options.MaxPixels)
            {
                return null;
            }

            // Stored files are upright already (cleaned, no EXIF left), but an orientation would be applied all the same.
            var (width, height) = (codec.Info.Width, codec.Info.Height);
            var swapped = IsSwapped(codec.EncodedOrigin);
            var (variantWidth, variantHeight) = PhotoVariants.Size(swapped ? height : width, swapped ? width : height, use, options);
            var needed = Math.Max(Math.Max(variantWidth, variantHeight), ThumbHash.MaxSide);
            var (decodeWidth, decodeHeight) = DecodeSize(codec, width, height, needed);
            var info = new SKImageInfo(decodeWidth, decodeHeight, SKColorType.Rgba8888, SKAlphaType.Premul, SKColorSpace.CreateSrgb());
            using var decoded = new SKBitmap(info);
            if (codec.GetPixels(info, decoded.GetPixels()) != SKCodecResult.Success)
            {
                return null;
            }

            decoded.SetImmutable();
            using var upright = Transform(decoded, codec.EncodedOrigin, int.MaxValue);
            var image = upright ?? decoded;
            image.SetImmutable();

            // Decoded a little larger than needed (codec steps): the variant is sized from the stored image's own dimensions.
            var (variant, placeholder) = VariantAndPlaceholder(image, use, (variantWidth, variantHeight));
            return new DerivedPhoto(variant, placeholder);
        }
        catch (Exception e) when (e is not OutOfMemoryException)
        {
            return null;
        }
    }

    private (ProcessedPhoto? Photo, PhotoRejection? Rejection) Process(byte[] content, PhotoFormat format, PhotoUse use)
    {
        try
        {
            using var stream = new SKMemoryStream(content);
            using var codec = SKCodec.Create(stream, out var created);
            if (codec is null || created != SKCodecResult.Success || codec.EncodedFormat != SkiaFormat(format))
            {
                return (null, PhotoRejection.UnsupportedFormat);
            }

            var (width, height) = (codec.Info.Width, codec.Info.Height);
            if (width <= 0 || height <= 0)
            {
                return (null, PhotoRejection.UnsupportedFormat);
            }

            // Checked on the header, before any pixel is allocated.
            if ((long)width * height > options.MaxPixels)
            {
                return (null, PhotoRejection.TooManyPixels);
            }

            // Decoded at reduced size when the format allows it (JPEG and WebP), so that the full
            // resolution of a very large image is never allocated.
            var (decodeWidth, decodeHeight) = DecodeSize(codec, width, height, options.MaxSide);

            // sRGB: colours are converted from the embedded profile, which is then dropped.
            var info = new SKImageInfo(decodeWidth, decodeHeight, SKColorType.Rgba8888, SKAlphaType.Premul, SKColorSpace.CreateSrgb());
            using var decoded = new SKBitmap(info);
            if (codec.GetPixels(info, decoded.GetPixels()) != SKCodecResult.Success)
            {
                return (null, PhotoRejection.UnsupportedFormat);
            }

            // Immutable: drawing from it or encoding it does not copy the pixels.
            decoded.SetImmutable();

            // Only when the image must be turned or scaled is a second bitmap (at most MaxSide × MaxSide) allocated.
            using var transformed = Transform(decoded, codec.EncodedOrigin, options.MaxSide);
            var cleaned = transformed ?? decoded;
            using var encoded = Encode(cleaned, format);
            if (encoded is null)
            {
                return (null, PhotoRejection.UnsupportedFormat);
            }

            var bytes = encoded.ToArray();

            // Immutable, so that drawing the thumbnail and the variant from it shares its pixels instead of copying them.
            cleaned.SetImmutable();
            byte[]? thumbnail = null;
            if (use == PhotoUse.Gallery)
            {
                thumbnail = Thumbnail(cleaned, format, bytes);
                if (thumbnail is null)
                {
                    return (null, PhotoRejection.UnsupportedFormat);
                }
            }

            var (variant, placeholder) = use == PhotoUse.Plain
                ? (null, null)
                : VariantAndPlaceholder(cleaned, use, PhotoVariants.Size(cleaned.Width, cleaned.Height, use, options));
            return (new ProcessedPhoto(bytes, format, cleaned.Width, cleaned.Height, thumbnail, variant, placeholder), null);
        }
        catch (Exception e) when (e is not OutOfMemoryException)
        {
            // Native decoders signal broken files in many ways; whatever the way, the photo is refused.
            return (null, PhotoRejection.UnsupportedFormat);
        }
    }

    /// <summary>
    /// The small variant (<see cref="PhotoVariants.Format"/>, at <paramref name="size"/>, see <see cref="PhotoVariants.Size"/>)
    /// and the placeholder of an upright, cleaned image. Neither may refuse a photo: a failure of either gives null for that
    /// one. The extra bitmaps are the variant (usually far smaller than the image) and the image of the hash (100 px at most).
    /// </summary>
    private (byte[]? Variant, string? Placeholder) VariantAndPlaceholder(SKBitmap image, PhotoUse use, (int Width, int Height) size)
    {
        byte[]? variant;
        SKBitmap? resized = null;
        try
        {
            resized = size.Width == image.Width && size.Height == image.Height ? null : Resize(image, size.Width, size.Height, SKAlphaType.Premul);
            using var encoded = (resized ?? image).Encode(SKEncodedImageFormat.Webp, PhotoVariants.Quality(use, options));
            variant = encoded?.ToArray();
        }
        catch (Exception e) when (e is not OutOfMemoryException)
        {
            variant = null;
        }

        try
        {
            // From the variant when there is one: fewer pixels to draw from, the same result at 100 px.
            resized?.SetImmutable();
            return (variant, Placeholder(resized ?? image));
        }
        finally
        {
            resized?.Dispose();
        }
    }

    /// <summary>
    /// The ThumbHash of the image, in standard Base64 with its padding: drawn at most <see cref="ThumbHash.MaxSide"/> px on its
    /// long side, colours not premultiplied, as the encoder expects. Null when anything fails: a placeholder never refuses a photo.
    /// </summary>
    internal static string? Placeholder(SKBitmap image)
    {
        try
        {
            var scale = Math.Min(1.0, (double)ThumbHash.MaxSide / Math.Max(image.Width, image.Height));
            var w = Math.Clamp((int)Math.Round(image.Width * scale), 1, ThumbHash.MaxSide);
            var h = Math.Clamp((int)Math.Round(image.Height * scale), 1, ThumbHash.MaxSide);
            using var small = Resize(image, w, h, SKAlphaType.Unpremul);
            return Convert.ToBase64String(ThumbHash.Encode(w, h, small.GetPixelSpan()));
        }
        catch (Exception e) when (e is not OutOfMemoryException)
        {
            return null;
        }
    }

    /// <summary>The image drawn at <paramref name="width"/> × <paramref name="height"/>, RGBA in sRGB, with mipmaps for strong reductions.</summary>
    private static SKBitmap Resize(SKBitmap source, int width, int height, SKAlphaType alphaType)
    {
        var target = new SKBitmap(new SKImageInfo(width, height, SKColorType.Rgba8888, alphaType, SKColorSpace.CreateSrgb()));
        using var canvas = new SKCanvas(target);
        canvas.Clear(SKColors.Transparent);
        canvas.Scale((float)width / source.Width, (float)height / source.Height);
        using var image = SKImage.FromBitmap(source);
        canvas.DrawImage(image, 0, 0, new SKSamplingOptions(SKFilterMode.Linear, SKMipmapMode.Linear));
        return target;
    }

    private SKData? Encode(SKBitmap bitmap, PhotoFormat format) =>
        bitmap.Encode(SkiaFormat(format), format == PhotoFormat.WebP ? options.WebpQuality : options.JpegQuality);

    /// <summary>
    /// The thumbnail, drawn from the cleaned bitmap (so without metadata, upright, in sRGB) and encoded in the same
    /// format: at most <see cref="PhotoProcessingOptions.ThumbnailSide"/> on the long side, same proportions. An image
    /// that already fits is not enlarged: its thumbnail is the cleaned image itself (<paramref name="cleanedBytes"/>).
    /// The extra bitmap is at most ThumbnailSide × ThumbnailSide (1.6 MB at 640 px).
    /// </summary>
    private byte[]? Thumbnail(SKBitmap cleaned, PhotoFormat format, byte[] cleanedBytes)
    {
        var (w, h) = (cleaned.Width, cleaned.Height);
        var scale = (float)options.ThumbnailSide / Math.Max(w, h);
        if (scale >= 1f)
        {
            return cleanedBytes;
        }

        var targetWidth = Math.Max(1, (int)Math.Round(w * scale));
        var targetHeight = Math.Max(1, (int)Math.Round(h * scale));
        using var target = Resize(cleaned, targetWidth, targetHeight, SKAlphaType.Premul);
        using var encoded = Encode(target, format);
        return encoded?.ToArray();
    }

    private static SKEncodedImageFormat SkiaFormat(PhotoFormat format) =>
        format == PhotoFormat.Jpeg ? SKEncodedImageFormat.Jpeg
        : format == PhotoFormat.Png ? SKEncodedImageFormat.Png
        : SKEncodedImageFormat.Webp;

    /// <summary>
    /// Size to decode at: the full size, or, above <paramref name="maxSide"/>, the smallest size the codec produces
    /// natively (JPEG: 1/2, 1/4, 1/8 steps; WebP) whose longest side stays at least <paramref name="maxSide"/>.
    /// PNG cannot be decoded scaled and is decoded in full (hence the cap on pixels).
    /// </summary>
    private static (int Width, int Height) DecodeSize(SKCodec codec, int width, int height, int maxSide)
    {
        var longest = Math.Max(width, height);
        if (longest <= maxSide)
        {
            return (width, height);
        }

        // The codec rounds to the sizes it supports, possibly below the requested one (JPEG: 1/8 steps):
        // when that is too small, ask for the next multiple of 1/8.
        var desired = (float)maxSide / longest;
        foreach (var scale in new[] { desired, MathF.Ceiling(desired * 8) / 8 })
        {
            var scaled = codec.GetScaledDimensions(scale);
            if (Math.Max(scaled.Width, scaled.Height) >= maxSide && scaled.Width <= width && scaled.Height <= height)
            {
                return (scaled.Width, scaled.Height);
            }
        }

        return (width, height);
    }

    private static bool IsSwapped(SKEncodedOrigin origin) =>
        origin is SKEncodedOrigin.LeftTop or SKEncodedOrigin.RightTop or SKEncodedOrigin.RightBottom or SKEncodedOrigin.LeftBottom;

    /// <summary>
    /// Applies the EXIF orientation to the pixels and scales down to <paramref name="maxSide"/>.
    /// Returns null, with no copy, when the image needs neither.
    /// </summary>
    private static SKBitmap? Transform(SKBitmap source, SKEncodedOrigin origin, int maxSide)
    {
        var (w, h) = (source.Width, source.Height);
        var (orientedWidth, orientedHeight) = IsSwapped(origin) ? (h, w) : (w, h);
        var scale = Math.Min(1f, (float)maxSide / Math.Max(orientedWidth, orientedHeight));

        if (origin == SKEncodedOrigin.TopLeft && scale >= 1f)
        {
            return null;
        }

        var targetWidth = Math.Max(1, (int)Math.Round(orientedWidth * scale));
        var targetHeight = Math.Max(1, (int)Math.Round(orientedHeight * scale));
        var target = new SKBitmap(new SKImageInfo(targetWidth, targetHeight, SKColorType.Rgba8888, SKAlphaType.Premul, SKColorSpace.CreateSrgb()));
        using var canvas = new SKCanvas(target);
        canvas.Clear(SKColors.Transparent);
        canvas.Scale((float)targetWidth / orientedWidth, (float)targetHeight / orientedHeight);
        canvas.Concat(OriginMatrix(origin, w, h));
        using var sourceImage = SKImage.FromBitmap(source); // shares the immutable pixels
        canvas.DrawImage(sourceImage, 0, 0, new SKSamplingOptions(SKFilterMode.Linear, SKMipmapMode.Linear));
        return target;
    }

    /// <summary>Maps the stored pixels (w × h) to the upright image, per the EXIF orientation values 1 to 8.</summary>
    private static SKMatrix OriginMatrix(SKEncodedOrigin origin, int w, int h) => origin switch
    {
        SKEncodedOrigin.TopRight => Matrix(-1, 0, w, 0, 1, 0),
        SKEncodedOrigin.BottomRight => Matrix(-1, 0, w, 0, -1, h),
        SKEncodedOrigin.BottomLeft => Matrix(1, 0, 0, 0, -1, h),
        SKEncodedOrigin.LeftTop => Matrix(0, 1, 0, 1, 0, 0),
        SKEncodedOrigin.RightTop => Matrix(0, -1, h, 1, 0, 0),
        SKEncodedOrigin.RightBottom => Matrix(0, -1, h, -1, 0, w),
        SKEncodedOrigin.LeftBottom => Matrix(0, 1, 0, -1, 0, w),
        _ => SKMatrix.Identity,
    };

    // x' = a·x + b·y + tx ; y' = c·x + d·y + ty
    private static SKMatrix Matrix(float a, float b, float tx, float c, float d, float ty) =>
        new() { ScaleX = a, SkewX = b, TransX = tx, SkewY = c, ScaleY = d, TransY = ty, Persp0 = 0, Persp1 = 0, Persp2 = 1 };
}
