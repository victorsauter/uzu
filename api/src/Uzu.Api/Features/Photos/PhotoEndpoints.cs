using System.Security.Claims;
using Uzu.Api.Common;
using Uzu.Api.Features.Blocks;
using Uzu.Api.Features.Dogs;
using Uzu.Api.Features.Users;
using Uzu.Api.Infrastructure.Auth;
using Uzu.Api.Infrastructure.Persistence;
using Uzu.Api.Infrastructure.Storage;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;
using Microsoft.Net.Http.Headers;

namespace Uzu.Api.Features.Photos;

public static class PhotoEndpoints
{
    // Room for the 5 MB photo plus multipart overhead; Kestrel cuts larger bodies off with 413.
    private const long MaxRequestBytes = PhotoFormat.MaxSizeBytes + (1024 * 1024);

    /// <summary>Upload and deletion endpoints, under the versioned API group.</summary>
    public static IEndpointRouteBuilder MapPhotoEndpoints(this IEndpointRouteBuilder routes)
    {
        var uploads = routes.MapGroup("")
            .WithTags("Photos")
            .DisableAntiforgery()
            .WithMetadata(new RequestSizeLimitAttribute(MaxRequestBytes))
            .ProducesValidationProblem()
            .ProducesProblem(StatusCodes.Status403Forbidden)
            .ProducesProblem(StatusCodes.Status413PayloadTooLarge)
            .ProducesProblem(StatusCodes.Status415UnsupportedMediaType);

        uploads.MapPut("/me/photo", UploadMyPhoto)
            .WithName("uploadMyPhoto")
            .WithSummary("Upload or replace the signed-in user's photo (JPEG, PNG or WebP, 5 MB max, metadata removed).");

        uploads.MapPut("/me/cover", UploadMyCover)
            .WithName("uploadMyCover")
            .WithSummary("Upload or replace the signed-in user's cover photo (JPEG, PNG or WebP, 5 MB max, metadata removed).");

        uploads.MapPut("/dogs/{id:guid}/photo", UploadDogPhoto)
            .WithName("uploadDogPhoto")
            .WithSummary("Upload or replace a dog's photo (JPEG, PNG or WebP, 5 MB max, metadata removed); owners only.")
            .ProducesProblem(StatusCodes.Status404NotFound);

        uploads.MapPost("/photos", UploadDraftPhoto)
            .WithName("uploadDraftPhoto")
            .WithSummary("Upload a photo as a draft, with its thumbnail, to attach to a content later; unattached drafts are deleted after 24 hours.")
            .ProducesProblem(StatusCodes.Status409Conflict);

        var deletions = routes.MapGroup("")
            .WithTags("Photos")
            .ProducesProblem(StatusCodes.Status403Forbidden);

        deletions.MapDelete("/me/photo", DeleteMyPhoto)
            .WithName("deleteMyPhoto")
            .WithSummary("Delete the signed-in user's photo; does nothing when there is none.");

        deletions.MapDelete("/me/cover", DeleteMyCover)
            .WithName("deleteMyCover")
            .WithSummary("Delete the signed-in user's cover photo; does nothing when there is none.");

        deletions.MapDelete("/dogs/{id:guid}/photo", DeleteDogPhoto)
            .WithName("deleteDogPhoto")
            .WithSummary("Delete a dog's photo; owners only; does nothing when there is none.")
            .ProducesProblem(StatusCodes.Status404NotFound);

        deletions.MapDelete("/photos/{id:guid}", DeleteDraftPhoto)
            .WithName("deleteDraftPhoto")
            .WithSummary("Delete one of the signed-in user's drafts, files included.")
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

    private static Task<Results<Ok<MeResponse>, ProblemHttpResult>> UploadMyPhoto(
        IFormFile? file,
        ClaimsPrincipal principal,
        UzuDbContext db,
        IPhotoStorage storage,
        IOptions<AdminOptions> admin,
        IOptions<PhotoProcessingOptions> processing,
        HomeAreaGrid homeAreaGrid,
        CancellationToken cancellationToken) =>
        ReplaceUserFileAsync(file, UserFile.Avatar, principal, db, storage, admin.Value, processing.Value, homeAreaGrid, cancellationToken);

    private static Task<Results<Ok<MeResponse>, ProblemHttpResult>> UploadMyCover(
        IFormFile? file,
        ClaimsPrincipal principal,
        UzuDbContext db,
        IPhotoStorage storage,
        IOptions<AdminOptions> admin,
        IOptions<PhotoProcessingOptions> processing,
        HomeAreaGrid homeAreaGrid,
        CancellationToken cancellationToken) =>
        ReplaceUserFileAsync(file, UserFile.Cover, principal, db, storage, admin.Value, processing.Value, homeAreaGrid, cancellationToken);

    private static Task<Results<NoContent, ProblemHttpResult>> DeleteMyPhoto(
        ClaimsPrincipal principal, UzuDbContext db, IPhotoStorage storage, CancellationToken cancellationToken) =>
        ClearUserFileAsync(UserFile.Avatar, principal, db, storage, cancellationToken);

    private static Task<Results<NoContent, ProblemHttpResult>> DeleteMyCover(
        ClaimsPrincipal principal, UzuDbContext db, IPhotoStorage storage, CancellationToken cancellationToken) =>
        ClearUserFileAsync(UserFile.Cover, principal, db, storage, cancellationToken);

    private static async Task<Results<Ok<DogResponse>, ProblemHttpResult>> UploadDogPhoto(
        Guid id,
        IFormFile? file,
        ClaimsPrincipal principal,
        UzuDbContext db,
        IPhotoStorage storage,
        IOptions<PhotoProcessingOptions> processing,
        CancellationToken cancellationToken)
    {
        var userId = principal.GetUserId();
        var (dog, _, ownershipProblem) = await DogEndpoints.FindDogForAsync(db, id, userId, DogAccess.CanEdit, cancellationToken);
        if (dog is null)
        {
            return ownershipProblem!;
        }

        var (photo, problem) = await ProcessAsync(file, PhotoUse.Avatar, processing.Value, cancellationToken);
        if (photo is null)
        {
            return problem!;
        }

        // Swapped under the dog lock, as the avatar is under the account lock: of two uploads at the same time each erases
        // the files it replaced, and an upload racing the dog's deletion either commits first (its files go with the dog) or
        // finds no dog, or no right, and erases its own files. The variant follows its original everywhere.
        var stored = await StoreAllAsync(storage, photo, cancellationToken);
        List<string> previous;
        try
        {
            // The dog read above is forgotten, so that the row is read again under the lock rather than taken from the context.
            db.ChangeTracker.Clear();
            await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
            (dog, _, ownershipProblem) = await DogEndpoints.FindDogForAsync(db, id, userId, DogAccess.CanEdit, cancellationToken, forUpdate: true);
            if (dog is null)
            {
                await transaction.RollbackAsync(cancellationToken);
                await DeleteFilesAsync(storage, stored.Names, cancellationToken);
                return ownershipProblem!;
            }

            previous = [.. dog.PhotoFileNames()];
            dog.PhotoFileName = stored.FileName;
            dog.PhotoThumbnailFileName = stored.VariantFileName;
            dog.PhotoPlaceholder = photo.Placeholder;
            await db.SaveChangesAsync(cancellationToken);
            await transaction.CommitAsync(cancellationToken);
        }
        catch
        {
            await DeleteFilesAsync(storage, stored.Names, CancellationToken.None);
            throw;
        }

        await DeleteFilesAsync(storage, previous, cancellationToken);
        var hidden = await BlockQueries.HiddenUserIdSetAsync(db, userId, cancellationToken);
        return TypedResults.Ok(DogResponse.From(dog, hidden, userId));
    }

    /// <summary>
    /// Clears the dog's photo, then erases the file once the change is committed. Same right as changing it:
    /// <see cref="DogAccess.CanEdit"/> (primary owner or co-owner; V2 spec §4.9).
    /// </summary>
    private static async Task<Results<NoContent, ProblemHttpResult>> DeleteDogPhoto(
        Guid id, ClaimsPrincipal principal, UzuDbContext db, IPhotoStorage storage, CancellationToken cancellationToken)
    {
        List<string> previous;
        await using (var transaction = await db.Database.BeginTransactionAsync(cancellationToken))
        {
            var (dog, _, problem) = await DogEndpoints.FindDogForAsync(db, id, principal.GetUserId(), DogAccess.CanEdit, cancellationToken, forUpdate: true);
            if (dog is null)
            {
                return problem!;
            }

            previous = [.. dog.PhotoFileNames()];
            dog.PhotoFileName = null;
            dog.PhotoThumbnailFileName = null;
            dog.PhotoPlaceholder = null;
            await db.SaveChangesAsync(cancellationToken);
            await transaction.CommitAsync(cancellationToken);
        }

        await DeleteFilesAsync(storage, previous, cancellationToken);
        return TypedResults.NoContent();
    }

    /// <summary>
    /// Creates a draft (spec §4.1): the image is cleaned and its thumbnail produced in the same pass, both files are
    /// stored, then the row is written if the uploader holds fewer than <see cref="PhotoProcessingOptions.MaxDraftsPerUser"/>
    /// drafts. The count is checked before the (costly) processing, and again under the account lock so that
    /// simultaneous uploads cannot go past the limit; files stored for a refused draft are erased.
    /// </summary>
    private static async Task<Results<Created<PhotoResponse>, ProblemHttpResult>> UploadDraftPhoto(
        IFormFile? file,
        ClaimsPrincipal principal,
        UzuDbContext db,
        IPhotoStorage storage,
        IOptions<PhotoProcessingOptions> processing,
        CancellationToken cancellationToken)
    {
        var userId = principal.GetUserId();
        var settings = processing.Value;
        if (await CountDraftsAsync(db, userId, cancellationToken) >= settings.MaxDraftsPerUser)
        {
            return DraftLimit(settings);
        }

        var (processed, problem) = await ProcessAsync(file, PhotoUse.Gallery, settings, cancellationToken);
        if (processed is null)
        {
            return problem!;
        }

        var stored = await StoreAllAsync(storage, processed, cancellationToken);
        var photo = new Photo
        {
            UploaderId = userId,
            FileName = stored.FileName,
            ThumbnailFileName = stored.ThumbnailFileName!,
            SmallThumbnailFileName = stored.VariantFileName,
            Placeholder = processed.Placeholder,
            Width = processed.Width,
            Height = processed.Height,
        };
        ProblemHttpResult? refusal = null;
        try
        {
            await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
            if (!await LockUserAsync(db, userId, cancellationToken))
            {
                refusal = Problems.Unauthorized(ErrorCodes.Unauthenticated, "The account no longer exists.");
            }
            else if (await CountDraftsAsync(db, userId, cancellationToken) >= settings.MaxDraftsPerUser)
            {
                refusal = DraftLimit(settings);
            }
            else
            {
                db.Photos.Add(photo);
                await db.SaveChangesAsync(cancellationToken);
                await transaction.CommitAsync(cancellationToken);
            }
        }
        catch
        {
            await DeleteFilesAsync(storage, stored.Names, CancellationToken.None);
            throw;
        }

        if (refusal is not null)
        {
            await DeleteFilesAsync(storage, stored.Names, cancellationToken);
            return refusal;
        }

        return TypedResults.Created((string?)null, PhotoResponse.From(photo));
    }

    /// <summary>
    /// Deletes one of the caller's drafts, then its files after the commit. Someone else's draft, an attached
    /// photo or an unknown id: 404 <c>photo.not_found</c>, so that nothing tells them apart. The row is locked first:
    /// a purge or an attachment (task 44) running at the same time either finishes before or finds it gone.
    /// </summary>
    private static async Task<Results<NoContent, ProblemHttpResult>> DeleteDraftPhoto(
        Guid id, ClaimsPrincipal principal, UzuDbContext db, IPhotoStorage storage, CancellationToken cancellationToken)
    {
        var userId = principal.GetUserId();
        Photo? photo;
        await using (var transaction = await db.Database.BeginTransactionAsync(cancellationToken))
        {
            await db.Database.SqlQuery<Guid>($"SELECT id AS \"Value\" FROM photos WHERE id = {id} FOR UPDATE").ToListAsync(cancellationToken);
            photo = await db.Photos.Drafts().SingleOrDefaultAsync(p => p.Id == id && p.UploaderId == userId, cancellationToken);
            if (photo is null)
            {
                return Problems.NotFound(ErrorCodes.PhotoNotFound, "The photo does not exist.");
            }

            db.Photos.Remove(photo);
            await db.SaveChangesAsync(cancellationToken);
            await transaction.CommitAsync(cancellationToken);
        }

        await DeleteFilesAsync(storage, photo.FileNames(), cancellationToken);
        return TypedResults.NoContent();
    }

    /// <summary>
    /// <c>Cache-Control</c> of a photo: private (ADR 0046 point 8: no shared cache, no CDN yet), one year, immutable. A file name
    /// is never reused: every write of the storage (upload, replacement, thumbnail, demo data) goes through
    /// <see cref="IPhotoStorage.SaveAsync"/>, which creates a new random 128-bit name (<c>FileMode.CreateNew</c> on disk, a new
    /// key in a bucket), so the bytes behind a name never change. A photo that is replaced, deleted with its account or removed
    /// by moderation gets a new name or none: the old address answers 404 here, and a device that already holds it may keep it
    /// until its own cache is cleared.
    /// </summary>
    internal const string PhotoCacheControl = "private, max-age=31536000, immutable";

    private static async Task<IResult> GetPhoto(string fileName, IPhotoStorage storage, HttpContext context, CancellationToken cancellationToken)
    {
        if (!PhotoFileNames.IsValid(fileName))
        {
            return Problems.NotFound(ErrorCodes.PhotoNotFound, "The photo does not exist.");
        }

        // Strong validator derived from the name: the content behind a name never changes.
        var entityTag = new EntityTagHeaderValue($"\"{fileName}\"");

        // The file is looked up first: a removed photo stays 404, even for a device that still holds it. A device whose
        // copy is still current is answered 304 without a body (the object is opened and released unread: revalidating
        // is rare, since the cache lasts a year).
        var content = await storage.OpenReadAsync(fileName, cancellationToken);
        if (content is null)
        {
            return Problems.NotFound(ErrorCodes.PhotoNotFound, "The photo does not exist.");
        }

        SetPhotoHeaders(context.Response.Headers, entityTag);
        if (MatchesIfNoneMatch(context.Request.GetTypedHeaders().IfNoneMatch, entityTag))
        {
            await content.DisposeAsync();
            return TypedResults.StatusCode(StatusCodes.Status304NotModified);
        }

        return new PhotoFileResult(content, PhotoFormat.ContentTypeForFileName(fileName));
    }

    private static void SetPhotoHeaders(IHeaderDictionary headers, EntityTagHeaderValue entityTag)
    {
        headers.CacheControl = PhotoCacheControl;
        headers.ETag = entityTag.ToString();
        headers.XContentTypeOptions = "nosniff";
        headers.ContentSecurityPolicy = "default-src 'none'; sandbox";
    }

    /// <summary>Weak comparison (RFC 9110 section 13.1.2): the same opaque tag, weak or not; <c>*</c> is a header for writes.</summary>
    private static bool MatchesIfNoneMatch(IList<EntityTagHeaderValue> candidates, EntityTagHeaderValue current) =>
        candidates.Any(tag => !tag.Equals(EntityTagHeaderValue.Any) && tag.Compare(current, useStrongComparison: false));

    /// <summary>
    /// Copies the photo from the storage to the response without holding it in memory, with its length when known, and releases
    /// the storage connection when the copy ends, completes or fails (client gone).
    /// </summary>
    private sealed class PhotoFileResult(PhotoContent content, string contentType) : IResult
    {
        public async Task ExecuteAsync(HttpContext httpContext)
        {
            await using (content)
            {
                var response = httpContext.Response;
                response.ContentType = contentType;
                if (content.Length is { } length)
                {
                    response.ContentLength = length;
                }

                await content.Stream.CopyToAsync(response.Body, httpContext.RequestAborted);
            }
        }
    }

    /// <summary>
    /// The two images kept as file names on the account row (ADR 0046: no <see cref="Photo"/> row, no 640 px thumbnail), each
    /// with its small variant and its placeholder (<see cref="PhotoVariants"/>).
    /// </summary>
    private enum UserFile
    {
        Avatar,
        Cover,
    }

    /// <summary>The files of the image (original, then its variant when there is one).</summary>
    private static List<string> Get(User user, UserFile which) =>
        (which == UserFile.Avatar ? new[] { user.PhotoFileName, user.PhotoThumbnailFileName } : [user.CoverPhotoFileName, user.CoverThumbnailFileName])
            .OfType<string>()
            .ToList();

    private static void Set(User user, UserFile which, string? fileName, string? variantFileName, string? placeholder)
    {
        if (which == UserFile.Avatar)
        {
            user.PhotoFileName = fileName;
            user.PhotoThumbnailFileName = variantFileName;
            user.PhotoPlaceholder = placeholder;
        }
        else
        {
            user.CoverPhotoFileName = fileName;
            user.CoverThumbnailFileName = variantFileName;
            user.CoverPlaceholder = placeholder;
        }
    }

    /// <summary>
    /// Cleans and stores the new image and its variant, then swaps the file names under the account lock (so that a deletion
    /// or another upload at the same time cannot lose a file), and erases the previous files after the commit.
    /// </summary>
    private static async Task<Results<Ok<MeResponse>, ProblemHttpResult>> ReplaceUserFileAsync(
        IFormFile? file,
        UserFile which,
        ClaimsPrincipal principal,
        UzuDbContext db,
        IPhotoStorage storage,
        AdminOptions admin,
        PhotoProcessingOptions processing,
        HomeAreaGrid homeAreaGrid,
        CancellationToken cancellationToken)
    {
        var userId = principal.GetUserId();
        if (!await db.Users.AnyAsync(u => u.Id == userId, cancellationToken))
        {
            return Problems.Unauthorized(ErrorCodes.Unauthenticated, "The account no longer exists.");
        }

        var (photo, problem) = await ProcessAsync(file, which == UserFile.Avatar ? PhotoUse.Avatar : PhotoUse.Cover, processing, cancellationToken);
        if (photo is null)
        {
            return problem!;
        }

        var stored = await StoreAllAsync(storage, photo, cancellationToken);
        User? user;
        List<string> previous = [];
        try
        {
            await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
            user = await LockAndLoadUserAsync(db, userId, cancellationToken);
            if (user is not null)
            {
                previous = Get(user, which);
                Set(user, which, stored.FileName, stored.VariantFileName, photo.Placeholder);
                await db.SaveChangesAsync(cancellationToken);
                await transaction.CommitAsync(cancellationToken);
            }
        }
        catch
        {
            await DeleteFilesAsync(storage, stored.Names, CancellationToken.None);
            throw;
        }

        if (user is null)
        {
            await DeleteFilesAsync(storage, stored.Names, cancellationToken);
            return Problems.Unauthorized(ErrorCodes.Unauthenticated, "The account no longer exists.");
        }

        await DeleteFilesAsync(storage, previous, cancellationToken);
        return TypedResults.Ok(MeResponse.From(user, admin, homeAreaGrid));
    }

    /// <summary>Clears the avatar or the cover, then erases its files after the commit; nothing to clear is a success too.</summary>
    private static async Task<Results<NoContent, ProblemHttpResult>> ClearUserFileAsync(
        UserFile which, ClaimsPrincipal principal, UzuDbContext db, IPhotoStorage storage, CancellationToken cancellationToken)
    {
        List<string> previous;
        await using (var transaction = await db.Database.BeginTransactionAsync(cancellationToken))
        {
            var user = await LockAndLoadUserAsync(db, principal.GetUserId(), cancellationToken);
            if (user is null)
            {
                return Problems.Unauthorized(ErrorCodes.Unauthenticated, "The account no longer exists.");
            }

            previous = Get(user, which);
            if (previous.Count > 0)
            {
                Set(user, which, null, null, null);
                await db.SaveChangesAsync(cancellationToken);
            }

            await transaction.CommitAsync(cancellationToken);
        }

        await DeleteFilesAsync(storage, previous, cancellationToken);
        return TypedResults.NoContent();
    }

    /// <summary>Loads the account and locks its row until the transaction ends (the lock account deletion takes too).</summary>
    private static async Task<User?> LockAndLoadUserAsync(UzuDbContext db, Guid userId, CancellationToken cancellationToken) =>
        (await db.Users.FromSql($"SELECT * FROM users WHERE id = {userId} FOR UPDATE").ToListAsync(cancellationToken)).SingleOrDefault();

    /// <summary>Locks the account row until the transaction ends; false when the account no longer exists.</summary>
    private static async Task<bool> LockUserAsync(UzuDbContext db, Guid userId, CancellationToken cancellationToken) =>
        (await db.Database.SqlQuery<Guid>($"SELECT id AS \"Value\" FROM users WHERE id = {userId} FOR UPDATE").ToListAsync(cancellationToken)).Count == 1;

    private static Task<int> CountDraftsAsync(UzuDbContext db, Guid userId, CancellationToken cancellationToken) =>
        db.Photos.Drafts().CountAsync(p => p.UploaderId == userId, cancellationToken);

    private static ProblemHttpResult DraftLimit(PhotoProcessingOptions settings) =>
        Problems.Conflict(ErrorCodes.PhotoDraftLimit, $"A human cannot hold more than {settings.MaxDraftsPerUser} photo drafts.");

    /// <summary>
    /// Checks the size, then cleans the image (real format, decoding, dimensions, no metadata: ADR 0032) and produces in the
    /// same pass what its <paramref name="use"/> asks for (thumbnail of a draft, ADR 0046; variant and placeholder,
    /// <see cref="PhotoVariants"/>). Returns the cleaned photo or a problem.
    /// </summary>
    private static async Task<(ProcessedPhoto? Photo, ProblemHttpResult? Problem)> ProcessAsync(
        IFormFile? file, PhotoUse use, PhotoProcessingOptions processing, CancellationToken cancellationToken)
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

        var processor = new PhotoProcessor(processing);
        var (photo, rejection) = await processor.ProcessAsync(content, use, cancellationToken);
        if (photo is null)
        {
            return (null, rejection == PhotoRejection.TooManyPixels
                ? Problems.Create(StatusCodes.Status413PayloadTooLarge, ErrorCodes.PhotoTooLarge, "The photo has too many pixels.")
                : Problems.Create(
                    StatusCodes.Status415UnsupportedMediaType,
                    ErrorCodes.PhotoUnsupportedType,
                    "The photo must be a valid JPEG, PNG or WebP image."));
        }

        return (photo, null);
    }

    internal static async Task<string> StoreAsync(IPhotoStorage storage, byte[] content, PhotoFormat format, CancellationToken cancellationToken)
    {
        await using var stream = new MemoryStream(content, writable: false);
        return await storage.SaveAsync(stream, format.Extension, cancellationToken);
    }

    /// <summary>The files written for one upload: the original, the thumbnail of a draft, the variant when one was produced.</summary>
    private sealed record StoredFiles(string FileName, string? ThumbnailFileName, string? VariantFileName)
    {
        public IEnumerable<string> Names => new[] { FileName, ThumbnailFileName, VariantFileName }.OfType<string>();
    }

    /// <summary>Stores every file of a processed photo; when one write fails, the files already written are erased.</summary>
    private static async Task<StoredFiles> StoreAllAsync(IPhotoStorage storage, ProcessedPhoto photo, CancellationToken cancellationToken)
    {
        var fileName = await StoreAsync(storage, photo.Content, photo.Format, cancellationToken);
        string? thumbnailFileName = null;
        try
        {
            if (photo.Thumbnail is { } thumbnail)
            {
                thumbnailFileName = await StoreAsync(storage, thumbnail, photo.Format, cancellationToken);
            }

            var variantFileName = photo.Variant is { } variant ? await StoreAsync(storage, variant, PhotoVariants.Format, cancellationToken) : null;
            return new StoredFiles(fileName, thumbnailFileName, variantFileName);
        }
        catch
        {
            await DeleteFilesAsync(storage, [fileName, thumbnailFileName], CancellationToken.None);
            throw;
        }
    }

    /// <summary>Erases stored files; called only once the change that drops their reference is committed.</summary>
    internal static async Task DeleteFilesAsync(IPhotoStorage storage, IEnumerable<string?> fileNames, CancellationToken cancellationToken)
    {
        foreach (var fileName in fileNames.OfType<string>())
        {
            await storage.DeleteAsync(fileName, cancellationToken);
        }
    }
}
