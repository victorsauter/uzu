namespace Uzu.Api.Features.Photos;

public static class PhotoUrls
{
    public const string RoutePrefix = "/photos";

    /// <summary>
    /// Public, origin-relative URL of a stored photo (e.g. <c>/photos/3f...e1.jpg</c>), or null without a file.
    /// The mobile app prefixes it with the API origin. Same for the avatar, the cover, a dog's photo and the
    /// original and thumbnail of a <see cref="Photo"/>, whatever the storage (disk or S3, ADR 0046).
    /// </summary>
    public static string? For(string? fileName) => fileName is null ? null : Of(fileName);

    /// <summary>Same as <see cref="For"/>, for a file name that is always set.</summary>
    public static string Of(string fileName) => $"{RoutePrefix}/{fileName}";
}
