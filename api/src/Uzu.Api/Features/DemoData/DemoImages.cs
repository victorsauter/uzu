using System.Collections.Concurrent;
using SkiaSharp;
using Uzu.Api.Features.Photos;
using Uzu.Api.Infrastructure.Storage;

namespace Uzu.Api.Features.DemoData;

/// <summary>
/// The pictures the API draws itself: every picture of the demo set that was not fetched (photos not requested, no entry in
/// the manifest, failed source: nobody is left without a picture). Each is a landscape drawn in code from its seed (sky, sun,
/// two hills; a silhouette for a person, a paw print for a dog), always the same for the same seed, so that the demo set works
/// offline and without any licence to respect. Souvenir and page photos and covers go through the same cleaning as an uploaded
/// photo (<see cref="PhotoProcessor"/>), so that files and thumbnails are those of real photos (ADR 0046); the avatars and dog
/// photos are stored as drawn (a JPEG written by the API itself, with no metadata and nothing to decode again).
/// </summary>
internal static class DemoImages
{
    private const int PhotoWidth = 960;
    private const int PhotoHeight = 640;
    private const int CoverWidth = 1200;
    private const int CoverHeight = 400;
    private const int AvatarSide = 320;
    private const int DogPhotoWidth = 480;
    private const int DogPhotoHeight = 360;

    /// <summary>Files stored at the same time (the cleaning itself runs one image at a time, <see cref="PhotoProcessor"/>).</summary>
    private const int ParallelStores = 6;

    private static readonly ConcurrentDictionary<(DemoImageKind Kind, string Seed), ProcessedPhoto> Processed = new();

    /// <summary>
    /// Draws and stores each picture. Returns the names of the stored files, so that the caller can erase them if the
    /// generation fails.
    /// </summary>
    public static async Task<List<string>> ProduceAsync(
        IReadOnlyList<DemoPicture> pictures,
        IPhotoStorage storage,
        PhotoProcessingOptions options,
        CancellationToken cancellationToken)
    {
        var stored = new ConcurrentBag<string>();
        try
        {
            var processor = new PhotoProcessor(options);
            await Parallel.ForEachAsync(
                pictures,
                new ParallelOptions { MaxDegreeOfParallelism = ParallelStores, CancellationToken = cancellationToken },
                async (picture, token) => await picture.StoreAsync(storage, await DrawAsync(picture, processor, token), stored, token));
        }
        catch
        {
            foreach (var file in stored)
            {
                await storage.DeleteAsync(file, CancellationToken.None);
            }

            throw;
        }

        return [.. stored];
    }

    private static async Task<ProcessedPhoto> DrawAsync(DemoPicture picture, PhotoProcessor processor, CancellationToken cancellationToken)
    {
        var key = (picture.Kind, picture.DrawSeed);
        if (Processed.TryGetValue(key, out var cached))
        {
            return cached;
        }

        var rendered = Render(picture.Kind, picture.DrawSeed);
        if (picture.Kind is DemoImageKind.Avatar or DemoImageKind.DogPhoto)
        {
            // Drawn by the API, so already clean: only the variant and the placeholder are derived from it.
            var (width, height) = Size(picture.Kind);
            var derived = await processor.DeriveAsync(rendered, picture.Use, cancellationToken);
            return Processed.GetOrAdd(key, new ProcessedPhoto(rendered, PhotoFormat.Jpeg, width, height, null, derived?.Variant, derived?.Placeholder));
        }

        var (photo, _) = await processor.ProcessAsync(rendered, picture.Use, cancellationToken);
        return Processed.GetOrAdd(key, photo ?? throw new InvalidOperationException($"The demo picture '{picture.DrawSeed}' is not accepted by the photo processor."));
    }

    private static (int Width, int Height) Size(DemoImageKind kind) => kind switch
    {
        DemoImageKind.Cover => (CoverWidth, CoverHeight),
        DemoImageKind.Avatar => (AvatarSide, AvatarSide),
        DemoImageKind.DogPhoto => (DogPhotoWidth, DogPhotoHeight),
        _ => (PhotoWidth, PhotoHeight),
    };

    /// <summary>A JPEG landscape that depends on the seed only (with a silhouette or a paw print for an avatar or a dog).</summary>
    internal static byte[] Render(DemoImageKind kind, string seed)
    {
        var (width, height) = Size(kind);
        var hash = Hash(seed);
        var hue = hash % 360;
        var random = new Random((int)(hash & 0x7fffffff));

        using var surface = SKSurface.Create(new SKImageInfo(width, height, SKColorType.Rgba8888, SKAlphaType.Opaque));
        var canvas = surface.Canvas;

        using (var sky = new SKPaint())
        {
            sky.Shader = SKShader.CreateLinearGradient(
                new SKPoint(0, 0),
                new SKPoint(0, height),
                [SKColor.FromHsl(hue, 55, 72), SKColor.FromHsl((hue + 35) % 360, 60, 90)],
                null,
                SKShaderTileMode.Clamp);
            canvas.DrawRect(0, 0, width, height, sky);
        }

        using (var sun = new SKPaint { IsAntialias = true, Color = SKColor.FromHsl((hue + 40) % 360, 90, 88) })
        {
            canvas.DrawCircle(width * (0.2f + (random.NextSingle() * 0.6f)), height * 0.28f, height * 0.11f, sun);
        }

        DrawHills(canvas, width, height, 0.62f, SKColor.FromHsl(95 + (hash % 40), 35, 52), random);
        DrawHills(canvas, width, height, 0.78f, SKColor.FromHsl(110 + (hash % 30), 40, 36), random);

        using var figure = new SKPaint { IsAntialias = true, Color = SKColor.FromHsl(hue, 35, 97) };
        if (kind == DemoImageKind.Avatar)
        {
            DrawPerson(canvas, width, height, figure);
        }
        else if (kind == DemoImageKind.DogPhoto)
        {
            DrawPaw(canvas, width, height, figure);
        }

        using var image = surface.Snapshot();
        using var data = image.Encode(SKEncodedImageFormat.Jpeg, 82);
        return data.ToArray();
    }

    /// <summary>A head and shoulders, centred.</summary>
    private static void DrawPerson(SKCanvas canvas, int width, int height, SKPaint paint)
    {
        canvas.DrawCircle(width * 0.5f, height * 0.4f, height * 0.17f, paint);
        canvas.DrawOval(width * 0.5f, height * 1.02f, width * 0.32f, height * 0.4f, paint);
    }

    /// <summary>A paw print: a large pad and four toes.</summary>
    private static void DrawPaw(SKCanvas canvas, int width, int height, SKPaint paint)
    {
        canvas.DrawOval(width * 0.5f, height * 0.64f, width * 0.17f, height * 0.15f, paint);
        foreach (var (x, y) in new (float X, float Y)[] { (0.27f, 0.5f), (0.4f, 0.37f), (0.6f, 0.37f), (0.73f, 0.5f) })
        {
            canvas.DrawOval(width * x, height * y, width * 0.06f, height * 0.09f, paint);
        }
    }

    private static void DrawHills(SKCanvas canvas, int width, int height, float baseline, SKColor color, Random random)
    {
        var phase = random.NextSingle() * MathF.PI * 2;
        var wavelength = 1.2f + random.NextSingle();
        using var paint = new SKPaint { Color = color };
        const int step = 4;
        for (var x = 0; x < width; x += step)
        {
            var top = (height * baseline) + (MathF.Sin(phase + (x / (float)width * wavelength * MathF.PI * 2)) * height * 0.06f);
            canvas.DrawRect(x, top, step, height - top, paint);
        }
    }

    /// <summary>FNV-1a, so that the same seed always gives the same picture, whatever the runtime.</summary>
    private static uint Hash(string seed)
    {
        var hash = 2166136261u;
        foreach (var c in seed)
        {
            hash = (hash ^ c) * 16777619u;
        }

        return hash;
    }
}
