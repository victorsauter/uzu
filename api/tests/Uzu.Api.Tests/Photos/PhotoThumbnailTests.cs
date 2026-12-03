using System.Net;
using Uzu.Api.Tests.Infrastructure;
using SkiaSharp;

namespace Uzu.Api.Tests.Photos;

/// <summary>
/// Spec V2 §4.1, ADR 0046: the thumbnail of a draft is produced in the cleaning pass: at most 640 px on the long side,
/// same proportions, same format as the cleaned original, no metadata, never enlarged.
/// </summary>
public sealed class PhotoThumbnailTests(ApiFixture fixture) : ApiTestBase(fixture)
{
    private async Task<byte[]> DownloadAsync(string url)
    {
        var response = await CreateClient().GetAsync(url, Ct);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        return await response.Content.ReadAsByteArrayAsync(Ct);
    }

    private static (int Width, int Height) Size(byte[] image)
    {
        using var bitmap = SKBitmap.Decode(image);
        return (bitmap.Width, bitmap.Height);
    }

    [Theory]
    [InlineData(1600, 1200, 640, 480)]
    [InlineData(900, 1600, 360, 640)]
    [InlineData(4000, 3000, 640, 480)] // the original is first reduced to 2,048 × 1,536
    [InlineData(1000, 333, 640, 213)]
    public async Task Thumbnail_fits_side_and_keeps_ratio(int width, int height, int thumbWidth, int thumbHeight)
    {
        var (client, _) = await SignedInAsync();

        var photo = await PhotoDraftTests.UploadDraftAsync(client, TestImages.SolidJpeg(width, height));

        var original = Size(await DownloadAsync(photo.Url));
        var thumbnail = Size(await DownloadAsync(photo.ThumbnailUrl));
        Assert.Equal((photo.Width, photo.Height), original);
        Assert.Equal((thumbWidth, thumbHeight), thumbnail);
        Assert.Equal(640, Math.Max(thumbnail.Width, thumbnail.Height));
        Assert.Equal((double)original.Width / original.Height, (double)thumbnail.Width / thumbnail.Height, 0.01);
    }

    [Theory]
    [InlineData("jpeg", ".jpg", "image/jpeg")]
    [InlineData("png", ".png", "image/png")]
    [InlineData("webp", ".webp", "image/webp")]
    public async Task Thumbnail_keeps_original_format(string format, string extension, string contentType)
    {
        var (client, _) = await SignedInAsync();
        var image = format switch
        {
            "jpeg" => TestImages.SolidJpeg(1280, 960),
            "png" => TestImages.LargePng(1280, 960),
            _ => TestImages.SolidWebP(1280, 960),
        };

        var photo = await PhotoDraftTests.UploadDraftAsync(client, image);

        Assert.EndsWith(extension, photo.Url, StringComparison.Ordinal);
        Assert.EndsWith(extension, photo.ThumbnailUrl, StringComparison.Ordinal);
        var served = await CreateClient().GetAsync(photo.ThumbnailUrl, Ct);
        Assert.Equal(contentType, served.Content.Headers.ContentType?.MediaType);
        using var codec = SKCodec.Create(new SKMemoryStream(await served.Content.ReadAsByteArrayAsync(Ct)));
        var expected = format switch
        {
            "jpeg" => SKEncodedImageFormat.Jpeg,
            "png" => SKEncodedImageFormat.Png,
            _ => SKEncodedImageFormat.Webp,
        };
        Assert.Equal(expected, codec.EncodedFormat);
        Assert.Equal((640, 480), (codec.Info.Width, codec.Info.Height));
    }

    [Theory]
    [InlineData(64, 64)]
    [InlineData(640, 400)]
    [InlineData(300, 500)]
    public async Task Small_image_is_not_enlarged(int width, int height)
    {
        var (client, _) = await SignedInAsync();

        var photo = await PhotoDraftTests.UploadDraftAsync(client, TestImages.SolidJpeg(width, height));

        Assert.Equal((width, height), (photo.Width, photo.Height));
        Assert.Equal((width, height), Size(await DownloadAsync(photo.ThumbnailUrl)));
        Assert.Equal((width, height), Size(await DownloadAsync(photo.Url)));
    }

    [Theory]
    [InlineData(40, 20)]
    [InlineData(1600, 800)]
    public async Task Thumbnail_has_no_metadata(int width, int height)
    {
        var (client, _) = await SignedInAsync();
        var original = TestImages.JpegWithMetadata(orientation: 6, width, height);
        Assert.True(TestImages.Contains(original, TestImages.GpsMarker));

        var photo = await PhotoDraftTests.UploadDraftAsync(client, original);

        foreach (var url in new[] { photo.Url, photo.ThumbnailUrl })
        {
            var served = await DownloadAsync(url);
            foreach (var marker in new[] { TestImages.GpsMarker, TestImages.XmpMarker, TestImages.IptcMarker, TestImages.CommentMarker, "GPS" })
            {
                Assert.False(TestImages.Contains(served, marker), $"{marker} in {url}");
            }

            Assert.Empty(TestImages.JpegMarkers(served).Intersect(new byte[] { 0xE1, 0xED, 0xFE }));
            using var codec = SKCodec.Create(new SKMemoryStream(served));
            Assert.Equal(SKEncodedOrigin.TopLeft, codec.EncodedOrigin);
        }

        // Orientation 6 turns the image: the thumbnail is upright too, with the turned proportions.
        var thumbnail = Size(await DownloadAsync(photo.ThumbnailUrl));
        Assert.True(thumbnail.Height > thumbnail.Width);
        Assert.Equal((height, width), (photo.Width, photo.Height));
    }
}
