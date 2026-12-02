using System.Collections.Concurrent;
using SkiaSharp;
using Uzu.Api.Features.Photos;
using Uzu.Api.Features.Users;
using Uzu.Api.Infrastructure.Storage;

namespace Uzu.Api.Features.DemoData;

/// <summary>
/// The pictures of the V2 demo set that nobody downloads: souvenir photos, covers and the photos of organisation pages. Each is a
/// landscape drawn in code from its seed (sky, sun, two hills), always the same for the same seed, so that the demo set works
/// offline and without any licence to respect. A souvenir about a dog whose breed photo was downloaded reuses that photo instead
/// (the existing demo photo mechanism, <see cref="DemoPhotoFetcher"/>). Every picture goes through the same cleaning as an
/// uploaded photo (<see cref="PhotoProcessor"/>), so that files and thumbnails are those of real photos (ADR 0046).
/// </summary>
internal static class DemoImages
{
    private const int PhotoWidth = 960;
    private const int PhotoHeight = 640;
    private const int CoverWidth = 1200;
    private const int CoverHeight = 400;

    private static readonly ConcurrentDictionary<(DemoImageKind Kind, string Seed), ProcessedPhoto> Processed = new();

    /// <summary>
    /// Produces and stores the picture of each image, then fills in the photo rows and the covers. Returns the names of the
    /// stored files, so that the caller can erase them if the generation fails.
    /// </summary>
    public static async Task<List<string>> ProduceAsync(
        IReadOnlyList<DemoImage> images, IPhotoStorage storage, PhotoProcessingOptions options, CancellationToken cancellationToken)
    {
        var stored = new List<string>();
        try
        {
            var processor = new PhotoProcessor(options);
            foreach (var image in images)
            {
                var processed = await ProcessAsync(image, storage, processor, cancellationToken);
                if (image.Cover is { } user)
                {
                    user.CoverPhotoFileName = await StoreAsync(storage, processed.Content, processed.Format, stored, cancellationToken);
                }
                else if (image.Target is { } photo)
                {
                    photo.FileName = await StoreAsync(storage, processed.Content, processed.Format, stored, cancellationToken);
                    photo.ThumbnailFileName = await StoreAsync(storage, processed.Thumbnail ?? processed.Content, processed.Format, stored, cancellationToken);
                    photo.Width = processed.Width;
                    photo.Height = processed.Height;
                }
            }
        }
        catch
        {
            foreach (var file in stored)
            {
                await storage.DeleteAsync(file, CancellationToken.None);
            }

            throw;
        }

        return stored;
    }

    private static async Task<ProcessedPhoto> ProcessAsync(DemoImage image, IPhotoStorage storage, PhotoProcessor processor, CancellationToken cancellationToken)
    {
        var withThumbnail = image.Target is not null;

        // A dog's downloaded photo, when the souvenir is about that dog.
        if (image.Source?.PhotoFileName is { } sourceFile && await ReadAsync(storage, sourceFile, cancellationToken) is { } bytes
            && (await processor.ProcessAsync(bytes, withThumbnail, cancellationToken)).Photo is { } fromDog)
        {
            return fromDog;
        }

        if (Processed.TryGetValue((image.Kind, image.Seed), out var cached))
        {
            return cached;
        }

        var (photo, _) = await processor.ProcessAsync(Render(image.Kind, image.Seed), withThumbnail, cancellationToken);
        return Processed.GetOrAdd((image.Kind, image.Seed), photo ?? throw new InvalidOperationException($"The demo picture '{image.Seed}' is not accepted by the photo processor."));
    }

    private static async Task<byte[]?> ReadAsync(IPhotoStorage storage, string fileName, CancellationToken cancellationToken)
    {
        await using var stream = await storage.OpenReadAsync(fileName, cancellationToken);
        if (stream is null)
        {
            return null;
        }

        using var buffer = new MemoryStream();
        await stream.CopyToAsync(buffer, cancellationToken);
        return buffer.ToArray();
    }

    private static async Task<string> StoreAsync(
        IPhotoStorage storage, byte[] content, PhotoFormat format, List<string> stored, CancellationToken cancellationToken)
    {
        await using var stream = new MemoryStream(content, writable: false);
        var fileName = await storage.SaveAsync(stream, format.Extension, cancellationToken);
        stored.Add(fileName);
        return fileName;
    }

    /// <summary>A JPEG landscape that depends on the seed only.</summary>
    internal static byte[] Render(DemoImageKind kind, string seed)
    {
        var (width, height) = kind == DemoImageKind.Cover ? (CoverWidth, CoverHeight) : (PhotoWidth, PhotoHeight);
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

        using var image = surface.Snapshot();
        using var data = image.Encode(SKEncodedImageFormat.Jpeg, 82);
        return data.ToArray();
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
