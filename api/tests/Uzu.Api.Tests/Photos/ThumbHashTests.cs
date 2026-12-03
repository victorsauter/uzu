using Uzu.Api.Features.Photos;

namespace Uzu.Api.Tests.Photos;

/// <summary>
/// The ThumbHash encoder (<see cref="ThumbHash"/>), a port of the reference encoder: exact header bytes worked out by hand
/// from the published algorithm, its rounding (JavaScript's, halves up), the hash lengths of each layout, and round trips
/// through the reference decoder (<see cref="ThumbHashDecoder"/>).
/// </summary>
public sealed class ThumbHashTests
{
    private static byte[] Solid(int width, int height, byte r, byte g, byte b, byte a = 255)
    {
        var rgba = new byte[width * height * 4];
        for (var i = 0; i < rgba.Length; i += 4)
        {
            (rgba[i], rgba[i + 1], rgba[i + 2], rgba[i + 3]) = (r, g, b, a);
        }

        return rgba;
    }

    [Fact]
    public void Opaque_white_has_the_header_worked_out_from_the_algorithm()
    {
        var hash = ThumbHash.Encode(4, 4, Solid(4, 4, 255, 255, 255));

        // L = 1 → 63; P = Q = 0 → round(31.5) = 32 (halves up); no variation; no alpha. Square: lx = 7, not landscape.
        // header24 = 63 | 32 << 6 | 32 << 12 = 0x02083F; header16 = 7.
        Assert.Equal(new byte[] { 0x3F, 0x08, 0x02, 0x07, 0x00 }, hash[..5]);

        // 27 luminance factors (7 × 7 triangle) + 5 + 5 colour factors = 37, two per byte: 19 bytes after the 5 of the header.
        Assert.Equal(24, hash.Length);
    }

    [Fact]
    public void Opaque_red_has_the_header_worked_out_from_the_algorithm()
    {
        var hash = ThumbHash.Encode(8, 8, Solid(8, 8, 255, 0, 0));

        // L = 1/3 → 21; P = (r + g) / 2 - b = 0.5 → round(47.25) = 47; Q = r - g = 1 → 63.
        // header24 = 21 | 47 << 6 | 63 << 12 = 0x03FBD5.
        Assert.Equal(new byte[] { 0xD5, 0xFB, 0x03, 0x07, 0x00 }, hash[..5]);
        var (r, g, b, a) = ThumbHashDecoder.AverageRgba(hash);
        Assert.Equal((1.0, 0.0, 0.0, 1.0), (Math.Round(r, 1), Math.Round(g, 1), Math.Round(b, 1), a));
    }

    [Fact]
    public void Halves_round_up_like_javascript()
    {
        // 28 × 10: ly = round(7 × 10 / 28) = round(2.5) = 3 in JavaScript (2 with .NET's default rounding to even).
        var hash = ThumbHash.Encode(28, 10, Solid(28, 10, 10, 120, 200));

        Assert.Equal(0x80, hash[4] & 0x80); // landscape
        Assert.Equal(3, hash[3] & 7);
        Assert.Equal(7.0 / 3, ThumbHashDecoder.ApproximateAspectRatio(hash), 3);
    }

    [Fact]
    public void Transparency_is_flagged_and_uses_the_alpha_layout()
    {
        var hash = ThumbHash.Encode(10, 10, Solid(10, 10, 0, 0, 0, 0));

        Assert.Equal(0x80, hash[2] & 0x80);

        // With alpha: 5 × 5 luminance (14 factors) + 5 + 5 + 14 alpha factors = 38 → 19 bytes after a header of 6.
        Assert.Equal(25, hash.Length);
        Assert.Equal(0.0, ThumbHashDecoder.AverageRgba(hash).A);
    }

    [Fact]
    public void Decoding_gives_back_the_layout_of_the_image()
    {
        // Left half red, right half blue, on a portrait 30 × 60.
        var rgba = new byte[30 * 60 * 4];
        for (var y = 0; y < 60; y++)
        {
            for (var x = 0; x < 30; x++)
            {
                var i = ((y * 30) + x) * 4;
                (rgba[i], rgba[i + 1], rgba[i + 2], rgba[i + 3]) = x < 15 ? ((byte)220, (byte)30, (byte)30, (byte)255) : ((byte)30, (byte)30, (byte)220, (byte)255);
            }
        }

        var hash = ThumbHash.Encode(30, 60, rgba);
        var (w, h, decoded) = ThumbHashDecoder.ToRgba(hash);

        Assert.True(h > w, "portrait");
        Assert.Equal(4.0 / 7, ThumbHashDecoder.ApproximateAspectRatio(hash), 6); // lx = round(3.5) = 4, ly = 7: coarse by design
        var left = Pixel(decoded, w, w / 6, h / 2);
        var right = Pixel(decoded, w, w - 1 - (w / 6), h / 2);
        Assert.True(left.R > left.B + 60, $"left is red: {left}");
        Assert.True(right.B > right.R + 60, $"right is blue: {right}");
        Assert.True(left.A == 255 && right.A == 255);
    }

    [Fact]
    public void Same_pixels_same_hash()
    {
        var rgba = new byte[40 * 30 * 4];
        new Random(7).NextBytes(rgba);

        Assert.Equal(ThumbHash.Encode(40, 30, rgba), ThumbHash.Encode(40, 30, rgba));
    }

    [Fact]
    public void Sizes_outside_the_limits_are_refused()
    {
        Assert.Throws<ArgumentOutOfRangeException>(() => ThumbHash.Encode(101, 10, new byte[101 * 10 * 4]));
        Assert.Throws<ArgumentOutOfRangeException>(() => ThumbHash.Encode(0, 10, []));
        Assert.Throws<ArgumentException>(() => ThumbHash.Encode(2, 2, new byte[3]));
    }

    private static (byte R, byte G, byte B, byte A) Pixel(byte[] rgba, int width, int x, int y)
    {
        var i = ((y * width) + x) * 4;
        return (rgba[i], rgba[i + 1], rgba[i + 2], rgba[i + 3]);
    }
}
