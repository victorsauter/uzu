using System.Security.Claims;
using Uzu.Api.Common;
using Uzu.Api.Features.Dogs;
using Uzu.Api.Features.Users;
using Uzu.Api.Infrastructure.Auth;
using Uzu.Api.Infrastructure.Persistence;
using Uzu.Api.Infrastructure.Storage;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.Options;

namespace Uzu.Api.Features.Photos;

public static class PhotoEndpoints
{
    // Room for the 5 MB photo plus multipart overhead; Kestrel cuts larger bodies off with 413.
    private const long MaxRequestBytes = PhotoFormat.MaxSizeBytes + (1024 * 1024);

    /// <summary>Upload endpoints, under the versioned API group.</summary>
    public static IEndpointRouteBuilder MapPhotoEndpoints(this IEndpointRouteBuilder routes)
    {
        var group = routes.MapGroup("")
            .WithTags("Photos")
            .DisableAntiforgery()
            .WithMetadata(new RequestSizeLimitAttribute(MaxRequestBytes))
            .ProducesValidationProblem()
            .ProducesProblem(StatusCodes.Status403Forbidden)
            .ProducesProblem(StatusCodes.Status413PayloadTooLarge)
            .ProducesProblem(StatusCodes.Status415UnsupportedMediaType);

        group.MapPut("/me/photo", UploadMyPhoto)
            .WithName("uploadMyPhoto")
            .WithSummary("Upload or replace the signed-in user's photo (JPEG, PNG or WebP, 5 MB max, metadata removed).");

        group.MapPut("/dogs/{id:guid}/photo", UploadDogPhoto)
            .WithName("uploadDogPhoto")
            .WithSummary("Upload or replace a dog's photo (JPEG, PNG or WebP, 5 MB max, metadata removed).")
            .ProducesProblem(StatusCodes.Status404NotFound);

        return routes;
    }

    /// <summary>
    /// Serves stored photos at <c>/photos/{fileName}</c>, outside the versioned API. Anonymous:
    /// file names are random and unguessable, which lets the app display them as plain image URLs.
    /// </summary>
    public static IEndpointRouteBuilder MapPhotoFiles(this IEndpointRouteBuilder routes)
    {
        routes.MapGet(PhotoUrls.RoutePrefix + "/{fileName}", GetPhoto)
            .AllowAnonymous()
            .ExcludeFromDescription();
        return routes;
    }

    private static async Task<Results<Ok<MeResponse>, ProblemHttpResult>> UploadMyPhoto(
        IFormFile? file,
        ClaimsPrincipal principal,
        UzuDbContext db,
        IPhotoStorage storage,
        IOptions<AdminOptions> admin,
        IOptions<PhotoProcessingOptions> processing,
        CancellationToken cancellationToken)
    {
        var user = await db.Users.FindAsync([principal.GetUserId()], cancellationToken);
        if (user is null)
        {
            return Problems.Unauthorized(ErrorCodes.Unauthenticated, "The account no longer exists.");
        }

        var (fileName, problem) = await SaveAsync(file, storage, processing, cancellationToken);
        if (fileName is null)
        {
            return problem!;
        }

        var previous = user.PhotoFileName;
        user.PhotoFileName = fileName;
        await db.SaveChangesAsync(cancellationToken);
        await DeletePreviousAsync(storage, previous, cancellationToken);
        return TypedResults.Ok(MeResponse.From(user, admin.Value));
    }

    private static async Task<Results<Ok<DogResponse>, ProblemHttpResult>> UploadDogPhoto(
        Guid id,
        IFormFile? file,
        ClaimsPrincipal principal,
        UzuDbContext db,
        IPhotoStorage storage,
        IOptions<PhotoProcessingOptions> processing,
        CancellationToken cancellationToken)
    {
        var (dog, ownershipProblem) = await DogEndpoints.FindOwnedDogAsync(db, id, principal, cancellationToken);
        if (dog is null)
        {
            return ownershipProblem!;
        }

        var (fileName, problem) = await SaveAsync(file, storage, processing, cancellationToken);
        if (fileName is null)
        {
            return problem!;
        }

        var previous = dog.PhotoFileName;
        dog.PhotoFileName = fileName;
        await db.SaveChangesAsync(cancellationToken);
        await DeletePreviousAsync(storage, previous, cancellationToken);
        return TypedResults.Ok(DogResponse.From(dog));
    }

    private static async Task<Results<FileStreamHttpResult, ProblemHttpResult>> GetPhoto(
        string fileName, IPhotoStorage storage, HttpContext context, CancellationToken cancellationToken)
    {
        var stream = await storage.OpenReadAsync(fileName, cancellationToken);
        if (stream is null)
        {
            return Problems.NotFound(ErrorCodes.PhotoNotFound, "The photo does not exist.");
        }

        // Private cache, one day: a deleted photo (account deleted, photo replaced) must not stay
        // served for long by a shared cache. A file name is never reused, so a short life costs little.
        var headers = context.Response.Headers;
        headers.CacheControl = "private, max-age=86400";
        headers.XContentTypeOptions = "nosniff";
        headers.ContentSecurityPolicy = "default-src 'none'; sandbox";
        return TypedResults.Stream(stream, PhotoFormat.ContentTypeForFileName(fileName));
    }

    /// <summary>
    /// Checks the size, then cleans the image (real format, decoding, dimensions, no metadata: ADR 0032)
    /// and stores the result. Returns the stored name or a problem.
    /// </summary>
    private static async Task<(string? FileName, ProblemHttpResult? Problem)> SaveAsync(
        IFormFile? file, IPhotoStorage storage, IOptions<PhotoProcessingOptions> processing, CancellationToken cancellationToken)
    {
        if (file is null || file.Length == 0)
        {
            return (null, Problems.Validation("file", "A photo file is required."));
        }

        if (file.Length > PhotoFormat.MaxSizeBytes)
        {
            return (null, Problems.Create(StatusCodes.Status413PayloadTooLarge, ErrorCodes.PhotoTooLarge, "The photo exceeds 5 MB."));
        }

        var content = new byte[file.Length];
        await using (var stream = file.OpenReadStream())
        {
            var read = await stream.ReadAtLeastAsync(content, content.Length, throwOnEndOfStream: false, cancellationToken);
            if (read != content.Length)
            {
                return (null, Problems.Validation("file", "A photo file is required."));
            }
        }

        var processor = new PhotoProcessor(processing.Value);
        var (photo, rejection) = await processor.ProcessAsync(content, cancellationToken);
        if (photo is null)
        {
            return (null, rejection == PhotoRejection.TooManyPixels
                ? Problems.Create(StatusCodes.Status413PayloadTooLarge, ErrorCodes.PhotoTooLarge, "The photo has too many pixels.")
                : Problems.Create(
                    StatusCodes.Status415UnsupportedMediaType,
                    ErrorCodes.PhotoUnsupportedType,
                    "The photo must be a valid JPEG, PNG or WebP image."));
        }

        await using var cleaned = new MemoryStream(photo.Content, writable: false);
        return (await storage.SaveAsync(cleaned, photo.Format.Extension, cancellationToken), null);
    }

    private static async Task DeletePreviousAsync(IPhotoStorage storage, string? previous, CancellationToken cancellationToken)
    {
        if (previous is not null)
        {
            await storage.DeleteAsync(previous, cancellationToken);
        }
    }
}
