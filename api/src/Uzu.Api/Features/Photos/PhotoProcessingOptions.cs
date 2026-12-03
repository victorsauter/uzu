namespace Uzu.Api.Features.Photos;

/// <summary>
/// Limits of the photo cleaning (ADR 0032), read from the <c>Photos</c> configuration section;
/// every value has a default, nothing needs to be configured.
/// </summary>
public sealed class PhotoProcessingOptions
{
    public const string SectionName = "Photos";

    /// <summary>Largest decoded image accepted, in pixels (width × height). Protects against decompression bombs; bounds the memory of a PNG decoded in full (4 bytes per pixel).</summary>
    public long MaxPixels { get; set; } = 25_000_000;

    /// <summary>Longest side kept, in pixels: larger images are scaled down. The app shows photos far smaller than this.</summary>
    public int MaxSide { get; set; } = 2048;

    /// <summary>Quality of re-encoded JPEG images, 1 to 100.</summary>
    public int JpegQuality { get; set; } = 90;

    /// <summary>Quality of re-encoded WebP images, 1 to 100.</summary>
    public int WebpQuality { get; set; } = 85;

    /// <summary>Longest side of the thumbnail of a <see cref="Photo"/>, in pixels (ADR 0046). A smaller image is not enlarged.</summary>
    public int ThumbnailSide { get; set; } = 640;

    /// <summary>Age past which a draft (a photo with no attachment) is deleted, row and files, by <see cref="DraftPhotoPurgeJob"/>.</summary>
    public TimeSpan DraftLifetime { get; set; } = TimeSpan.FromHours(24);

    /// <summary>Pending drafts a human may hold; one more is refused with 409 <c>photo.draft_limit</c>.</summary>
    public int MaxDraftsPerUser { get; set; } = 20;

    /// <summary>
    /// Longest time the files of a photo removed by an administrator are kept (spec §4.3). Read by the purge of
    /// removed files (task 62); nothing uses it before.
    /// </summary>
    public TimeSpan RemovedRetention { get; set; } = TimeSpan.FromDays(90);
}

public static class PhotoProcessingOptionsExtensions
{
    /// <summary>
    /// Registers the options: bound from <c>Photos</c>, brought back into range (a value outside
    /// its range is clamped, never refused), and read at startup so that a value that cannot be
    /// read (<c>Photos:MaxSide=abc</c>) prevents the start instead of failing the first upload.
    /// </summary>
    public static IServiceCollection AddUzuPhotoProcessing(this IServiceCollection services)
    {
        services.AddOptions<PhotoProcessingOptions>()
            .BindConfiguration(PhotoProcessingOptions.SectionName)
            .PostConfigure(options =>
            {
                options.MaxPixels = Math.Max(1, options.MaxPixels);
                options.MaxSide = Math.Clamp(options.MaxSide, 16, 16384);
                options.JpegQuality = Math.Clamp(options.JpegQuality, 1, 100);
                options.WebpQuality = Math.Clamp(options.WebpQuality, 1, 100);
                options.ThumbnailSide = Math.Clamp(options.ThumbnailSide, 16, options.MaxSide);
                options.DraftLifetime = options.DraftLifetime < TimeSpan.FromMinutes(1) ? TimeSpan.FromMinutes(1) : options.DraftLifetime;
                options.MaxDraftsPerUser = Math.Max(1, options.MaxDraftsPerUser);
                options.RemovedRetention = options.RemovedRetention < TimeSpan.Zero ? TimeSpan.Zero : options.RemovedRetention;
            })
            .ValidateOnStart();
        return services;
    }
}
