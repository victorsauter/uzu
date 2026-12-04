using System.Collections.Concurrent;
using Uzu.Api.Features.Dogs;
using Uzu.Api.Features.Photos;
using Uzu.Api.Features.Users;
using Uzu.Api.Infrastructure.Storage;

namespace Uzu.Api.Features.DemoData;

/// <summary>What a picture of the demo set is for; a drawn one looks like what it stands for.</summary>
internal enum DemoImageKind
{
    /// <summary>A snapshot of a walk or a care (souvenir photo, 3:2).</summary>
    Souvenir,

    /// <summary>The cover of a profile (wide).</summary>
    Cover,

    /// <summary>A photo of an organisation's page (3:2).</summary>
    Showcase,

    /// <summary>The avatar of a person (drawn: square, a silhouette on a landscape).</summary>
    Avatar,

    /// <summary>The picture of a dog (drawn: 4:3, a paw print on a landscape).</summary>
    DogPhoto,
}

/// <summary>
/// A picture to produce and store: the avatar or the cover of a <see cref="User"/>, the picture of a <see cref="Dog"/>, or
/// the files of a <see cref="Photo"/> row (<see cref="Target"/>). It is fetched when it has a source (<see cref="DemoPhotoFetcher"/>:
/// the manifest entry of its <see cref="Slot"/>, or the drawn avatar of <see cref="AvatarSeed"/>), and drawn from
/// <see cref="DrawSeed"/> otherwise (<see cref="DemoImages"/>).
/// </summary>
internal sealed class DemoPicture(DemoImageKind kind, string drawSeed, object target)
{
    public DemoImageKind Kind { get; } = kind;

    public string DrawSeed { get; } = drawSeed;

    public object Target { get; } = target;

    /// <summary>Where a curated picture may take the place of the fallback; null when none may (drawn avatar, removed souvenir).</summary>
    public DemoSlot? Slot { get; init; }

    /// <summary>The seed of the DiceBear drawing of a person; null for everything else.</summary>
    public string? AvatarSeed { get; init; }

    /// <summary>Whether the picture has been produced and stored.</summary>
    public bool IsStored { get; private set; }

    /// <summary>What the stored picture is for, which decides the files produced next to it (<see cref="PhotoUse"/>).</summary>
    public PhotoUse Use => Target switch
    {
        Photo => PhotoUse.Gallery,
        User when Kind == DemoImageKind.Cover => PhotoUse.Cover,
        _ => PhotoUse.Avatar,
    };

    /// <summary>
    /// Stores the files of the picture (the thumbnail too for a <see cref="Photo"/>, and the small variant when there is one),
    /// names them and the placeholder on <see cref="Target"/> and
    /// adds them to <paramref name="stored"/>. A failure leaves no file behind and the target untouched. A cancellation is
    /// honoured between two files, never in the middle of one: a write cut short would leave a file whose name nobody knows.
    /// </summary>
    public async Task StoreAsync(IPhotoStorage storage, ProcessedPhoto picture, ConcurrentBag<string> stored, CancellationToken cancellationToken)
    {
        var files = new List<string>(3);
        string? variant = null;
        try
        {
            await SaveAsync(picture.Content, picture.Format);
            if (Target is Photo)
            {
                await SaveAsync(picture.Thumbnail ?? picture.Content, picture.Format);
            }

            if (picture.Variant is { } bytes)
            {
                await SaveAsync(bytes, PhotoVariants.Format);
                variant = files[^1];
            }
        }
        catch
        {
            foreach (var file in files)
            {
                await storage.DeleteAsync(file, CancellationToken.None);
            }

            throw;
        }

        switch (Target)
        {
            case Photo photo:
                (photo.FileName, photo.ThumbnailFileName, photo.SmallThumbnailFileName) = (files[0], files[1], variant);
                (photo.Width, photo.Height) = (picture.Width, picture.Height);
                photo.Placeholder = picture.Placeholder;
                break;
            case Dog dog:
                (dog.PhotoFileName, dog.PhotoThumbnailFileName, dog.PhotoPlaceholder) = (files[0], variant, picture.Placeholder);
                break;
            case User user when Kind == DemoImageKind.Cover:
                (user.CoverPhotoFileName, user.CoverThumbnailFileName, user.CoverPlaceholder) = (files[0], variant, picture.Placeholder);
                break;
            case User user:
                (user.PhotoFileName, user.PhotoThumbnailFileName, user.PhotoPlaceholder) = (files[0], variant, picture.Placeholder);
                break;
        }

        files.ForEach(stored.Add);
        IsStored = true;

        async Task SaveAsync(byte[] content, PhotoFormat format)
        {
            cancellationToken.ThrowIfCancellationRequested();
            await using var stream = new MemoryStream(content, writable: false);
            files.Add(await storage.SaveAsync(stream, format.Extension, CancellationToken.None));
        }
    }
}
