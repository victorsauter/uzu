namespace Uzu.Api.Features.Photos;

/// <summary>
/// ThumbHash encoder: a very compact representation of an image (about 25 bytes) from which a client draws a blurred
/// placeholder while the photo loads. A port of the reference encoder <c>rgbaToThumbHash</c> of
/// https://github.com/evanw/thumbhash (Evan Wallace, MIT licence), kept bit for bit: same channels, same DCT, same
/// quantisation and the same rounding as JavaScript's <c>Math.round</c>, so that every decoder (the app's
/// <c>expo-image</c> included) reads it.
/// </summary>
public static class ThumbHash
{
    /// <summary>Largest side the encoder accepts, as in the reference: a larger image brings no detail to the hash.</summary>
    public const int MaxSide = 100;

    /// <summary>
    /// Encodes a <paramref name="width"/> × <paramref name="height"/> image (at most <see cref="MaxSide"/> on each side) given
    /// row by row as RGBA bytes, the colour <b>not</b> premultiplied by the alpha.
    /// </summary>
    public static byte[] Encode(int width, int height, ReadOnlySpan<byte> rgba)
    {
        if (width is < 1 or > MaxSide || height is < 1 or > MaxSide)
        {
            throw new ArgumentOutOfRangeException(nameof(width), $"{width}x{height} doesn't fit in {MaxSide}x{MaxSide}");
        }

        if (rgba.Length != width * height * 4)
        {
            throw new ArgumentException("The pixels must hold width × height × 4 bytes.", nameof(rgba));
        }

        var count = width * height;

        // The average colour, weighted by the alpha.
        double avgR = 0, avgG = 0, avgB = 0, avgA = 0;
        for (int i = 0, j = 0; i < count; i++, j += 4)
        {
            var alpha = rgba[j + 3] / 255.0;
            avgR += alpha / 255 * rgba[j];
            avgG += alpha / 255 * rgba[j + 1];
            avgB += alpha / 255 * rgba[j + 2];
            avgA += alpha;
        }

        if (avgA > 0)
        {
            avgR /= avgA;
            avgG /= avgA;
            avgB /= avgA;
        }

        var hasAlpha = avgA < count;
        var lLimit = hasAlpha ? 5 : 7; // fewer luminance bits when there is alpha
        var lx = Math.Max(1, Round(lLimit * width / (double)Math.Max(width, height)));
        var ly = Math.Max(1, Round(lLimit * height / (double)Math.Max(width, height)));
        var l = new double[count]; // luminance
        var p = new double[count]; // yellow - blue
        var q = new double[count]; // red - green
        var a = new double[count]; // alpha

        // RGBA to LPQA, composited atop the average colour.
        for (int i = 0, j = 0; i < count; i++, j += 4)
        {
            var alpha = rgba[j + 3] / 255.0;
            var r = (avgR * (1 - alpha)) + (alpha / 255 * rgba[j]);
            var g = (avgG * (1 - alpha)) + (alpha / 255 * rgba[j + 1]);
            var b = (avgB * (1 - alpha)) + (alpha / 255 * rgba[j + 2]);
            l[i] = (r + g + b) / 3;
            p[i] = ((r + g) / 2) - b;
            q[i] = r - g;
            a[i] = alpha;
        }

        var (lDc, lAc, lScale) = EncodeChannel(l, width, height, Math.Max(3, lx), Math.Max(3, ly));
        var (pDc, pAc, pScale) = EncodeChannel(p, width, height, 3, 3);
        var (qDc, qAc, qScale) = EncodeChannel(q, width, height, 3, 3);
        var (aDc, aAc, aScale) = hasAlpha ? EncodeChannel(a, width, height, 5, 5) : (0, [], 0);

        // The constants.
        var isLandscape = width > height;
        var header24 = Round(63 * lDc)
            | (Round(31.5 + (31.5 * pDc)) << 6)
            | (Round(31.5 + (31.5 * qDc)) << 12)
            | (Round(31 * lScale) << 18)
            | ((hasAlpha ? 1 : 0) << 23);
        var header16 = (isLandscape ? ly : lx)
            | (Round(63 * pScale) << 3)
            | (Round(63 * qScale) << 9)
            | ((isLandscape ? 1 : 0) << 15);
        var acStart = hasAlpha ? 6 : 5;
        var acCount = lAc.Length + pAc.Length + qAc.Length + aAc.Length;
        var hash = new byte[acStart + ((acCount + 1) / 2)];
        hash[0] = (byte)(header24 & 255);
        hash[1] = (byte)((header24 >> 8) & 255);
        hash[2] = (byte)(header24 >> 16);
        hash[3] = (byte)(header16 & 255);
        hash[4] = (byte)(header16 >> 8);
        if (hasAlpha)
        {
            hash[5] = (byte)(Round(15 * aDc) | (Round(15 * aScale) << 4));
        }

        // The varying factors, two per byte.
        var acIndex = 0;
        foreach (var ac in hasAlpha ? new[] { lAc, pAc, qAc, aAc } : [lAc, pAc, qAc])
        {
            foreach (var f in ac)
            {
                hash[acStart + (acIndex >> 1)] |= (byte)(Round(15 * f) << ((acIndex & 1) << 2));
                acIndex++;
            }
        }

        return hash;
    }

    /// <summary>The DCT of one channel: its constant term, its varying terms normalised to [0, 1], and their scale.</summary>
    private static (double Dc, double[] Ac, double Scale) EncodeChannel(double[] channel, int width, int height, int nx, int ny)
    {
        double dc = 0, scale = 0;
        var ac = new List<double>();
        var fx = new double[width];
        for (var cy = 0; cy < ny; cy++)
        {
            for (var cx = 0; cx * ny < nx * (ny - cy); cx++)
            {
                double f = 0;
                for (var x = 0; x < width; x++)
                {
                    fx[x] = Math.Cos(Math.PI / width * cx * (x + 0.5));
                }

                for (var y = 0; y < height; y++)
                {
                    var fy = Math.Cos(Math.PI / height * cy * (y + 0.5));
                    for (var x = 0; x < width; x++)
                    {
                        f += channel[x + (y * width)] * fx[x] * fy;
                    }
                }

                f /= width * height;
                if (cx > 0 || cy > 0)
                {
                    ac.Add(f);
                    scale = Math.Max(scale, Math.Abs(f));
                }
                else
                {
                    dc = f;
                }
            }
        }

        var normalised = ac.ToArray();
        if (scale > 0)
        {
            for (var i = 0; i < normalised.Length; i++)
            {
                normalised[i] = 0.5 + (0.5 / scale * normalised[i]);
            }
        }

        return (dc, normalised, scale);
    }

    /// <summary>JavaScript's <c>Math.round</c>: halves go up (C# rounds them to even by default).</summary>
    private static int Round(double value) => (int)Math.Floor(value + 0.5);
}
