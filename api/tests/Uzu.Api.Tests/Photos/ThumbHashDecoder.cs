namespace Uzu.Api.Tests.Photos;

/// <summary>
/// The reference ThumbHash decoder (<c>thumbHashToRGBA</c>, <c>thumbHashToApproximateAspectRatio</c> and
/// <c>thumbHashToAverageRGBA</c> of https://github.com/evanw/thumbhash, MIT licence), ported for the tests: it reads a hash
/// the way a client (<c>expo-image</c>) does, so the tests check that what the API writes is a valid hash of its image.
/// </summary>
public static class ThumbHashDecoder
{
    public static (int Width, int Height, byte[] Rgba) ToRgba(byte[] hash)
    {
        var header24 = hash[0] | (hash[1] << 8) | (hash[2] << 16);
        var header16 = hash[3] | (hash[4] << 8);
        var lDc = (header24 & 63) / 63.0;
        var pDc = (((header24 >> 6) & 63) / 31.5) - 1;
        var qDc = (((header24 >> 12) & 63) / 31.5) - 1;
        var lScale = ((header24 >> 18) & 31) / 31.0;
        var hasAlpha = (header24 >> 23) != 0;
        var pScale = ((header16 >> 3) & 63) / 63.0;
        var qScale = ((header16 >> 9) & 63) / 63.0;
        var isLandscape = (header16 >> 15) != 0;
        var lx = Math.Max(3, isLandscape ? (hasAlpha ? 5 : 7) : header16 & 7);
        var ly = Math.Max(3, isLandscape ? header16 & 7 : (hasAlpha ? 5 : 7));
        var aDc = hasAlpha ? (hash[5] & 15) / 15.0 : 1;
        var aScale = (hash[5] >> 4) / 15.0;

        var acStart = hasAlpha ? 6 : 5;
        var acIndex = 0;
        List<double> DecodeChannel(int nx, int ny, double scale)
        {
            var ac = new List<double>();
            for (var cy = 0; cy < ny; cy++)
            {
                for (var cx = cy > 0 ? 0 : 1; cx * ny < nx * (ny - cy); cx++)
                {
                    ac.Add((((hash[acStart + (acIndex >> 1)] >> ((acIndex & 1) << 2)) & 15) / 7.5 - 1) * scale);
                    acIndex++;
                }
            }

            return ac;
        }

        var lAc = DecodeChannel(lx, ly, lScale);
        var pAc = DecodeChannel(3, 3, pScale * 1.25);
        var qAc = DecodeChannel(3, 3, qScale * 1.25);
        var aAc = hasAlpha ? DecodeChannel(5, 5, aScale) : [];

        var ratio = ApproximateAspectRatio(hash);
        var w = (int)Math.Floor((ratio > 1 ? 32 : 32 * ratio) + 0.5);
        var h = (int)Math.Floor((ratio > 1 ? 32 / ratio : 32) + 0.5);
        var rgba = new byte[w * h * 4];
        var fx = new double[Math.Max(lx, hasAlpha ? 5 : 3)];
        var fy = new double[Math.Max(ly, hasAlpha ? 5 : 3)];
        for (int y = 0, i = 0; y < h; y++)
        {
            for (var x = 0; x < w; x++, i += 4)
            {
                double l = lDc, p = pDc, q = qDc, a = aDc;
                for (var cx = 0; cx < fx.Length; cx++)
                {
                    fx[cx] = Math.Cos(Math.PI / w * (x + 0.5) * cx);
                }

                for (var cy = 0; cy < fy.Length; cy++)
                {
                    fy[cy] = Math.Cos(Math.PI / h * (y + 0.5) * cy);
                }

                for (int cy = 0, j = 0; cy < ly; cy++)
                {
                    for (var cx = cy > 0 ? 0 : 1; cx * ly < lx * (ly - cy); cx++, j++)
                    {
                        l += lAc[j] * fx[cx] * fy[cy] * 2;
                    }
                }

                for (int cy = 0, j = 0; cy < 3; cy++)
                {
                    for (var cx = cy > 0 ? 0 : 1; cx < 3 - cy; cx++, j++)
                    {
                        var f = fx[cx] * fy[cy] * 2;
                        p += pAc[j] * f;
                        q += qAc[j] * f;
                    }
                }

                if (hasAlpha)
                {
                    for (int cy = 0, j = 0; cy < 5; cy++)
                    {
                        for (var cx = cy > 0 ? 0 : 1; cx < 5 - cy; cx++, j++)
                        {
                            a += aAc[j] * fx[cx] * fy[cy] * 2;
                        }
                    }
                }

                var b = l - (2 / 3.0 * p);
                var r = ((3 * l) - b + q) / 2;
                var g = r - q;
                rgba[i] = ToByte(r);
                rgba[i + 1] = ToByte(g);
                rgba[i + 2] = ToByte(b);
                rgba[i + 3] = ToByte(a);
            }
        }

        return (w, h, rgba);
    }

    public static double ApproximateAspectRatio(byte[] hash)
    {
        var header = hash[3];
        var hasAlpha = (hash[2] & 0x80) != 0;
        var isLandscape = (hash[4] & 0x80) != 0;
        var lx = isLandscape ? (hasAlpha ? 5 : 7) : header & 7;
        var ly = isLandscape ? header & 7 : (hasAlpha ? 5 : 7);
        return (double)lx / ly;
    }

    /// <summary>The average colour stored in the hash, each channel from 0 to 1.</summary>
    public static (double R, double G, double B, double A) AverageRgba(byte[] hash)
    {
        var header = hash[0] | (hash[1] << 8) | (hash[2] << 16);
        var l = (header & 63) / 63.0;
        var p = (((header >> 6) & 63) / 31.5) - 1;
        var q = (((header >> 12) & 63) / 31.5) - 1;
        var hasAlpha = (header >> 23) != 0;
        var a = hasAlpha ? (hash[5] & 15) / 15.0 : 1;
        var b = l - (2 / 3.0 * p);
        var r = ((3 * l) - b + q) / 2;
        var g = r - q;
        return (Math.Clamp(r, 0, 1), Math.Clamp(g, 0, 1), Math.Clamp(b, 0, 1), a);
    }

    private static byte ToByte(double value) => (byte)Math.Max(0, 255 * Math.Min(1, value));
}
