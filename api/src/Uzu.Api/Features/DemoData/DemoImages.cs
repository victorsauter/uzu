using System.Collections.Concurrent;
using SkiaSharp;
using Uzu.Api.Features.Dogs;
using Uzu.Api.Features.Photos;
using Uzu.Api.Features.Users;
using Uzu.Api.Infrastructure.Storage;

namespace Uzu.Api.Features.DemoData;

/// <summary>
/// The pictures of the demo set that nobody downloads: souvenir photos, covers, the photos of organisation pages, and the avatar
/// of a person or the photo of a dog that was not downloaded (photos not requested, no free photo of the breed, mixed breed,
/// failed lookup or download: nobody is left without a picture). Each is a landscape drawn in code from its seed (sky, sun, two hills;
/// a silhouette for a person, a paw print for a dog), always the same for the same seed, so that the demo set works offline and
/// without any licence to respect. A souvenir about a dog whose breed photo was downloaded reuses that photo instead
/// (<see cref="DemoPhotoFetcher"/>). Souvenir and page photos and covers go through the same cleaning as an uploaded photo
/// (<see cref="PhotoProcessor"/>), so that files and thumbnails are those of real photos (ADR 0046); the avatars and dog photos are
/// stored as drawn (a JPEG written by the API itself, with no metadata and nothing to decode again).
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
    /// Produces and stores the picture of each image, then fills in the photo rows, the covers and the pictures of people and dogs.
    /// <paramref name="dogPhotos"/> holds the downloaded photo of the dogs that have one. Returns the names of the
    /// stored files, so that the caller can erase them if the generation fails.
    /// </summary>
    public static async Task<List<string>> ProduceAsync(
        IReadOnlyList<DemoImage> images,
        IReadOnlyDictionary<Dog, byte[]> dogPhotos,
        IPhotoStorage storage,
        PhotoProcessingOptions options,
        CancellationToken cancellationToken)
    {
        var stored = new ConcurrentBag<string>();
        try
        {
            var processor = new PhotoProcessor(options);

            // A dog's photo is cleaned once for all the souvenirs about that dog.
            var fromDogs = new ConcurrentDictionary<Dog, Lazy<Task<ProcessedPhoto?>>>();
            await Parallel.ForEachAsync(
                images,
                new ParallelOptions { MaxDegreeOfParallelism = ParallelStores, CancellationToken = cancellationToken },
                async (image, token) =>
                {
                    var processed = await ProcessAsync(image, dogPhotos, fromDogs, processor, token);
                    if (image.Cover is { } user)
                    {
                        user.CoverPhotoFileName = await StoreAsync(storage, processed.Content, processed.Format, stored, token);
                    }
                    else if (image.Target is { } photo)
                    {
                        photo.FileName = await StoreAsync(storage, processed.Content, processed.Format, stored, token);
                        photo.ThumbnailFileName = await StoreAsync(storage, processed.Thumbnail ?? processed.Content, processed.Format, stored, token);
                        photo.Width = processed.Width;
                        photo.Height = processed.Height;
                    }
                    else if (image.Picture is { } picture)
                    {
                        picture.Assign(await StoreAsync(storage, processed.Content, processed.Format, stored, token), downloaded: false);
                    }
                });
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

    /// <summary>
    /// A souvenir never shows the same picture twice: a photo that would reuse a dog photo already used by an earlier photo of the same
    /// souvenir (the same dog, or another dog of the same breed, which has the same downloaded photo) is drawn instead, as a landscape of its own.
    /// </summary>
    public static List<DemoImage> WithDistinctPicturesPerSouvenir(IReadOnlyList<DemoImage> images, IReadOnlyDictionary<Dog, byte[]> dogPhotos)
    {
        var used = new HashSet<(Guid Souvenir, string Hash)>();
        var result = new List<DemoImage>(images.Count);
        foreach (var image in images)
        {
            if (image.Source is { } dog && dogPhotos.TryGetValue(dog, out var bytes) && image.Target?.SouvenirId is { } souvenir
                && !used.Add((souvenir, Convert.ToHexString(System.Security.Cryptography.SHA256.HashData(bytes)))))
            {
                result.Add(image with { Source = null });
            }
            else
            {
                result.Add(image);
            }
        }

        return result;
    }

    private static async Task<ProcessedPhoto> ProcessAsync(
        DemoImage image,
        IReadOnlyDictionary<Dog, byte[]> dogPhotos,
        ConcurrentDictionary<Dog, Lazy<Task<ProcessedPhoto?>>> fromDogs,
        PhotoProcessor processor,
        CancellationToken cancellationToken)
    {
        // A dog's downloaded photo, when the souvenir is about that dog.
        if (image.Source is { } dog && dogPhotos.TryGetValue(dog, out var bytes))
        {
            var fromDog = await fromDogs.GetOrAdd(
                dog,
                _ => new Lazy<Task<ProcessedPhoto?>>(async () => (await processor.ProcessAsync(bytes, withThumbnail: true, cancellationToken)).Photo)).Value;
            if (fromDog is not null)
            {
                return fromDog;
            }
        }

        if (Processed.TryGetValue((image.Kind, image.Seed), out var cached))
        {
            return cached;
        }

        var rendered = Render(image.Kind, image.Seed);
        if (image.Kind is DemoImageKind.Avatar or DemoImageKind.DogPhoto)
        {
            var (width, height) = Size(image.Kind);
            return Processed.GetOrAdd((image.Kind, image.Seed), new ProcessedPhoto(rendered, PhotoFormat.Jpeg, width, height));
        }

        var (photo, _) = await processor.ProcessAsync(rendered, withThumbnail: image.Target is not null, cancellationToken);
        return Processed.GetOrAdd((image.Kind, image.Seed), photo ?? throw new InvalidOperationException($"The demo picture '{image.Seed}' is not accepted by the photo processor."));
    }

    private static async Task<string> StoreAsync(
        IPhotoStorage storage, byte[] content, PhotoFormat format, ConcurrentBag<string> stored, CancellationToken cancellationToken)
    {
        await using var stream = new MemoryStream(content, writable: false);
        var fileName = await storage.SaveAsync(stream, format.Extension, cancellationToken);
        stored.Add(fileName);
        return fileName;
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
