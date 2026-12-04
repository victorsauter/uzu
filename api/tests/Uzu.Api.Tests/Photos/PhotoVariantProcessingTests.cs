using Uzu.Api.Features.Photos;
using Uzu.Api.Tests.Infrastructure;
using SkiaSharp;

namespace Uzu.Api.Tests.Photos;

/// <summary>
/// The small variant and the placeholder produced in the cleaning pass (<see cref="PhotoVariants"/>): sizes for each use,
/// never enlarged, WebP, transparency kept, EXIF orientation applied, weights under the targets on photo-like images, and a
/// valid, stable ThumbHash.
/// </summary>
public sealed class PhotoVariantProcessingTests
{
    private static readonly PhotoProcessor Processor = new(new PhotoProcessingOptions());

    private static CancellationToken Ct => TestContext.Current.CancellationToken;

    private static async Task<ProcessedPhoto> ProcessAsync(byte[] content, PhotoUse use)
    {
        var (photo, rejection) = await Processor.ProcessAsync(content, use, Ct);
        Assert.Null(rejection);
        return photo!;
    }

    private static SKCodec Codec(byte[] image) => SKCodec.Create(new SKMemoryStream(image));

    private static (int Width, int Height) SizeOf(byte[] image)
    {
        using var codec = Codec(image);
        return (codec.Info.Width, codec.Info.Height);
    }

    [Theory]
    [InlineData(1536, 2048, 256, 341)] // portrait: the short side is 256
    [InlineData(2048, 1536, 341, 256)] // landscape
    [InlineData(1024, 1024, 256, 256)]
    [InlineData(4000, 1000, 512, 128)] // panorama (cleaned to 2,048 × 512): long side capped at twice the box
    [InlineData(200, 150, 200, 150)] // small original: not enlarged
    public async Task Avatar_variant_covers_a_256_square(int width, int height, int variantWidth, int variantHeight)
    {
        var photo = await ProcessAsync(TestImages.SolidJpeg(width, height), PhotoUse.Avatar);

        Assert.Equal((variantWidth, variantHeight), SizeOf(photo.Variant!));
        Assert.Null(photo.Thumbnail);
    }

    [Theory]
    [InlineData(2048, 1536, 828, 621)] // covers 828 × 466: the width decides
    [InlineData(1536, 2048, 828, 1104)] // portrait cover
    [InlineData(4000, 1000, 1656, 414)] // panorama: the height decides, long side capped at 1,656
    [InlineData(640, 360, 640, 360)] // small original: not enlarged
    public async Task Cover_variant_covers_a_full_width_16_9_box(int width, int height, int variantWidth, int variantHeight)
    {
        var photo = await ProcessAsync(TestImages.SolidJpeg(width, height), PhotoUse.Cover);

        Assert.Equal((variantWidth, variantHeight), SizeOf(photo.Variant!));
    }

    [Theory]
    [InlineData(2048, 1536, 512, 384)]
    [InlineData(1536, 2048, 384, 512)]
    [InlineData(2048, 1152, 640, 360)] // 16:9: long side capped at the 640 px of the thumbnail
    [InlineData(300, 200, 300, 200)]
    public async Task Small_thumbnail_covers_a_384_square_next_to_the_640_thumbnail(int width, int height, int smallWidth, int smallHeight)
    {
        var photo = await ProcessAsync(TestImages.SolidJpeg(width, height), PhotoUse.Gallery);

        Assert.Equal((smallWidth, smallHeight), SizeOf(photo.Variant!));
        Assert.NotNull(photo.Thumbnail);
    }

    [Theory]
    [InlineData("jpeg")]
    [InlineData("png")]
    [InlineData("webp")]
    public async Task Variant_is_webp_whatever_the_original(string format)
    {
        var image = format switch
        {
            "jpeg" => TestImages.SolidJpeg(800, 600),
            "png" => TestImages.LargePng(800, 600),
            _ => TestImages.SolidWebP(800, 600),
        };

        var photo = await ProcessAsync(image, PhotoUse.Avatar);

        using var codec = Codec(photo.Variant!);
        Assert.Equal(SKEncodedImageFormat.Webp, codec.EncodedFormat);
        Assert.Equal(PhotoFormat.WebP, PhotoFormat.Detect(photo.Variant.AsSpan(0, PhotoFormat.HeaderLength)));
        Assert.False(TestImages.Contains(photo.Variant!, "Exif"));
    }

    [Fact]
    public async Task Transparency_survives_in_the_variant_and_the_placeholder()
    {
        var photo = await ProcessAsync(TestImages.HalfTransparentPng(600, 400), PhotoUse.Avatar);

        using var variant = SKBitmap.Decode(photo.Variant!);
        Assert.Equal(0, variant.GetPixel(variant.Width - 5, variant.Height / 2).Alpha);
        Assert.Equal(255, variant.GetPixel(5, variant.Height / 2).Alpha);
        var hash = Convert.FromBase64String(photo.Placeholder!);
        Assert.Equal(0x80, hash[2] & 0x80);
    }

    [Theory]
    [InlineData(6)] // rotated 90° clockwise: the 40 × 20 stored image is a 20 × 40 portrait
    [InlineData(3)] // upside down
    public async Task Variant_is_upright_as_the_cleaned_original(int orientation)
    {
        var photo = await ProcessAsync(TestImages.JpegWithMetadata(orientation, 400, 200), PhotoUse.Avatar);

        using var cleaned = SKBitmap.Decode(photo.Content);
        using var variant = SKBitmap.Decode(photo.Variant!);
        Assert.Equal(cleaned.Width > cleaned.Height, variant.Width > variant.Height);
        for (var row = 0; row < 2; row++)
        {
            for (var column = 0; column < 2; column++)
            {
                Assert.Equal(TestImages.Nearest(TestImages.QuadrantColor(cleaned, column, row)), TestImages.Nearest(TestImages.QuadrantColor(variant, column, row)));
            }
        }
    }

    /// <summary>
    /// Weights on a photo-like 2,048 px image (the measured pack of demo photos is in the README): the avatar variant under
    /// 30 KB, the cover variant and the small thumbnail under 80 KB, each far below the cleaned original.
    /// </summary>
    [Theory]
    [InlineData(2048, 1536)]
    [InlineData(1536, 2048)]
    public async Task Variants_stay_under_their_weight_targets(int width, int height)
    {
        var image = TestImages.PhotoLike(width, height);

        var avatar = await ProcessAsync(image, PhotoUse.Avatar);
        var cover = await ProcessAsync(image, PhotoUse.Cover);
        var gallery = await ProcessAsync(image, PhotoUse.Gallery);

        Assert.True(avatar.Variant!.Length <= 30 * 1024, $"avatar variant {avatar.Variant.Length} B, original {avatar.Content.Length} B");
        Assert.True(cover.Variant!.Length <= 80 * 1024, $"cover variant {cover.Variant.Length} B, original {cover.Content.Length} B");
        Assert.True(gallery.Variant!.Length <= 80 * 1024, $"small thumbnail {gallery.Variant.Length} B, thumbnail {gallery.Thumbnail!.Length} B");
        Assert.True(avatar.Variant.Length * 5 < avatar.Content.Length, "far lighter than the original");
        Assert.True(gallery.Variant.Length < gallery.Thumbnail!.Length, "lighter than the 640 px thumbnail");
    }

    [Fact]
    public async Task Placeholder_is_a_valid_stable_thumbhash_of_the_image()
    {
        var image = TestImages.JpegWithMetadata(1, 400, 200);

        var first = await ProcessAsync(image, PhotoUse.Gallery);
        var second = await ProcessAsync(image, PhotoUse.Gallery);

        Assert.Equal(first.Placeholder, second.Placeholder);
        var hash = Convert.FromBase64String(first.Placeholder!);
        Assert.InRange(hash.Length, 5, 25);
        Assert.True(first.Placeholder!.Length <= PhotoVariants.PlaceholderMaxLength);
        Assert.Equal(0, hash[2] & 0x80); // opaque
        Assert.Equal(7 / 4.0, ThumbHashDecoder.ApproximateAspectRatio(hash), 6); // 2:1 stored coarsely as 7 × round(3.5) = 7 × 4

        // The quadrants (red, green / blue, yellow) are found again in the decoded placeholder.
        var (w, h, rgba) = ThumbHashDecoder.ToRgba(hash);
        using var decoded = new SKBitmap(new SKImageInfo(w, h, SKColorType.Rgba8888, SKAlphaType.Unpremul));
        System.Runtime.InteropServices.Marshal.Copy(rgba, 0, decoded.GetPixels(), rgba.Length);
        var topLeft = decoded.GetPixel(w / 8, h / 8);
        var bottomRight = decoded.GetPixel(w - 1 - (w / 8), h - 1 - (h / 8));
        Assert.True(topLeft.Red > topLeft.Green && topLeft.Red > topLeft.Blue, $"top left is reddish: {topLeft}");
        Assert.True(bottomRight.Red > bottomRight.Blue && bottomRight.Green > bottomRight.Blue, $"bottom right is yellowish: {bottomRight}");
    }

    [Fact]
    public void Placeholder_of_a_bitmap_is_stable()
    {
        using var bitmap = SKBitmap.Decode(TestImages.PhotoLike(80, 60));

        Assert.NotNull(PhotoProcessor.Placeholder(bitmap));
        Assert.Equal(PhotoProcessor.Placeholder(bitmap), PhotoProcessor.Placeholder(bitmap));
    }

    [Fact]
    public void A_placeholder_that_cannot_be_computed_is_null_not_an_error()
    {
        using var empty = new SKBitmap();

        Assert.Null(PhotoProcessor.Placeholder(empty));
    }

    [Fact]
    public async Task Plain_processing_produces_neither_variant_nor_placeholder()
    {
        var photo = await ProcessAsync(TestImages.Jpeg(), PhotoUse.Plain);

        Assert.Null(photo.Variant);
        Assert.Null(photo.Placeholder);
    }

    [Fact]
    public async Task Derived_from_a_stored_photo_like_at_upload()
    {
        var uploaded = await ProcessAsync(TestImages.PhotoLike(2048, 1536), PhotoUse.Plain);

        var derived = await Processor.DeriveAsync(uploaded.Content, PhotoUse.Cover, Ct);

        Assert.Equal((828, 621), SizeOf(derived!.Variant!));
        Assert.NotNull(derived.Placeholder);
        Assert.Null(await Processor.DeriveAsync(TestImages.BrokenJpeg(), PhotoUse.Cover, Ct));
        Assert.Null(await Processor.DeriveAsync(TestImages.Text(), PhotoUse.Cover, Ct));
    }
}
