using System.ComponentModel.DataAnnotations;
using System.Security.Claims;
using Uzu.Api.Common;
using Uzu.Api.Features.Blocks;
using Uzu.Api.Features.Dogs;
using Uzu.Api.Features.Notifications;
using Uzu.Api.Features.Photos;
using Uzu.Api.Features.Users;
using Uzu.Api.Features.Walks;
using Uzu.Api.Infrastructure.Persistence;
using Uzu.Api.Infrastructure.Storage;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.EntityFrameworkCore;
using NetTopologySuite.Geometries;

namespace Uzu.Api.Features.Souvenirs;

/// <summary>
/// Souvenirs and the galleries derived from them (V2 spec §4.1, §4.7, ADR 0046, ADR 0051). Every read goes through
/// <see cref="SouvenirQueries.VisibleTo"/>: an invisible souvenir answers 404 <c>souvenir.not_found</c> and is absent
/// from every list.
/// </summary>
public static class SouvenirEndpoints
{
    public const int DefaultListLimit = 50;
    public const int MaxListLimit = 100;

    private const string UserSouvenirsList = "user-souvenirs";
    private const string DogSouvenirsList = "dog-souvenirs";
    private const string UserGalleryList = "user-photos";
    private const string DogGalleryList = "dog-photos";

    public static IEndpointRouteBuilder MapSouvenirEndpoints(this IEndpointRouteBuilder routes)
    {
        var group = routes.MapGroup("").WithTags("Souvenirs");

        group.MapPost("/souvenirs", CreateSouvenir)
            .WithName("createSouvenir")
            .WithSummary("Publish a souvenir: 1 to 6 of your photo drafts (in display order), an optional text of at most 1,000 characters, up to 10 dogs you may tag (as their owner or regular carer), an optional walk you attended or care you are a party to (its journal; not both), the audience (Members by default) and showInFeed (true by default).")
            .ProducesValidationProblem()
            .ProducesProblem(StatusCodes.Status403Forbidden)
            .ProducesProblem(StatusCodes.Status404NotFound)
            .ProducesProblem(StatusCodes.Status409Conflict);

        group.MapGet("/souvenirs/{id:guid}", GetSouvenir)
            .WithName("getSouvenir")
            .WithSummary("Read a souvenir (with pawCount, pawedByMe and commentCount); 404 souvenir.not_found when it does not exist or is not visible to you.")
            .ProducesProblem(StatusCodes.Status404NotFound);

        group.MapPatch("/souvenirs/{id:guid}", UpdateSouvenir)
            .WithName("updateSouvenir")
            .WithSummary("Edit your souvenir's text, showInFeed or audience; omitted properties are left unchanged, the audience applies at once.")
            .ProducesValidationProblem()
            .ProducesProblem(StatusCodes.Status403Forbidden)
            .ProducesProblem(StatusCodes.Status404NotFound);

        group.MapDelete("/souvenirs/{id:guid}", DeleteSouvenir)
            .WithName("deleteSouvenir")
            .WithSummary("Delete your souvenir with its photos (files erased at once) and tags.")
            .ProducesProblem(StatusCodes.Status403Forbidden)
            .ProducesProblem(StatusCodes.Status404NotFound);

        group.MapDelete("/souvenirs/{id:guid}/photos/{photoId:guid}", DeleteSouvenirPhoto)
            .WithName("deleteSouvenirPhoto")
            .WithSummary("Remove a photo from your souvenir (file erased at once); the last photo cannot be removed (409 souvenir.last_photo).")
            .ProducesProblem(StatusCodes.Status403Forbidden)
            .ProducesProblem(StatusCodes.Status404NotFound)
            .ProducesProblem(StatusCodes.Status409Conflict);

        group.MapDelete("/souvenirs/{id:guid}/dogs/{dogId:guid}", DeleteSouvenirDog)
            .WithName("deleteSouvenirDog")
            .WithSummary("Remove a dog's tag from a souvenir: the souvenir's author or an owner (primary or co-owner) of the dog; not a carer.")
            .ProducesProblem(StatusCodes.Status403Forbidden)
            .ProducesProblem(StatusCodes.Status404NotFound);

        group.MapGet("/users/{id:guid}/souvenirs", ListUserSouvenirs)
            .WithName("listUserSouvenirs")
            .WithSummary("A person's souvenirs visible to you, newest first (opaque cursor: send 'next' back as 'before').")
            .ProducesProblem(StatusCodes.Status400BadRequest)
            .ProducesProblem(StatusCodes.Status404NotFound);

        group.MapGet("/dogs/{id:guid}/souvenirs", ListDogSouvenirs)
            .WithName("listDogSouvenirs")
            .WithSummary("The souvenirs visible to you that tag this dog, newest first (opaque cursor: send 'next' back as 'before').")
            .ProducesProblem(StatusCodes.Status400BadRequest)
            .ProducesProblem(StatusCodes.Status404NotFound);

        group.MapGet("/users/{id:guid}/photos", ListUserGallery)
            .WithName("listUserGallery")
            .WithSummary("A person's gallery: the photos of their souvenirs visible to you, newest souvenir first (opaque cursor).")
            .ProducesProblem(StatusCodes.Status400BadRequest)
            .ProducesProblem(StatusCodes.Status404NotFound);

        group.MapGet("/dogs/{id:guid}/photos", ListDogGallery)
            .WithName("listDogGallery")
            .WithSummary("A dog's gallery: the photos of the souvenirs visible to you that tag it, newest souvenir first (opaque cursor).")
            .ProducesProblem(StatusCodes.Status400BadRequest)
            .ProducesProblem(StatusCodes.Status404NotFound);

        return routes;
    }

    /// <summary>
    /// Spec §4.7. In one transaction: the account row is locked first (lock order: account, then the rest; account
    /// deletion takes it too), then the photo rows (<c>FOR UPDATE</c>, by id), which are read again as drafts of the
    /// author under the lock: a purge or a draft deletion running at the same time either finished before (the photo
    /// is gone: 404) or waits and finds it attached.
    /// </summary>
    private static async Task<Results<Created<SouvenirResponse>, ProblemHttpResult>> CreateSouvenir(
        CreateSouvenirRequest request,
        ClaimsPrincipal principal,
        UzuDbContext db,
        HomeAreaGrid grid,
        NotificationQueue notifications,
        TimeProvider timeProvider,
        CancellationToken cancellationToken)
    {
        var userId = principal.GetUserId();
        var now = timeProvider.GetUtcNow();
        var photoIds = request.PhotoIds;
        var dogIds = request.DogIds ?? [];
        Souvenir souvenir;

        // A walk or a care, not both (spec §4.7).
        if (request.WalkId is not null && request.CareId is not null)
        {
            return Problems.Validation("careId", "A souvenir is linked to a walk or to a care, not both.");
        }

        await using (var transaction = await db.Database.BeginTransactionAsync(cancellationToken))
        {
            // FOR NO KEY UPDATE: inserting rows that reference the account (KEY SHARE) stays possible.
            var author = (await db.Users.FromSql($"SELECT * FROM users WHERE id = {userId} FOR NO KEY UPDATE").ToListAsync(cancellationToken))
                .SingleOrDefault();
            if (author is null)
            {
                return Problems.Unauthorized(ErrorCodes.Unauthenticated, "The account no longer exists.");
            }

            var lockedIds = photoIds.Order().ToArray();
            await db.Database
                .SqlQuery<Guid>($"SELECT id AS \"Value\" FROM photos WHERE id = ANY({lockedIds}) ORDER BY id FOR UPDATE")
                .ToListAsync(cancellationToken);
            var photos = await db.Photos.Drafts()
                .Where(p => photoIds.Contains(p.Id) && p.UploaderId == userId)
                .ToListAsync(cancellationToken);
            if (photos.Count != photoIds.Count)
            {
                return PhotoNotFound();
            }

            if (dogIds.Count > 0)
            {
                // A dog all of whose humans are hidden is unknown to the author (spec §4.4), like a missing one.
                var hidden = await BlockQueries.HiddenUserIdSetAsync(db, userId, cancellationToken);
                var dogs = await db.Dogs.AsNoTracking().Include(d => d.Members)
                    .Where(d => dogIds.Contains(d.Id))
                    .ToListAsync(cancellationToken);
                if (dogs.Count != dogIds.Count || dogs.Any(d => d.IsHidden(hidden)))
                {
                    return DogEndpoints.DogNotFound();
                }

                var taggable = await DogAccess.TaggableAmongAsync(db, dogIds, userId, now, cancellationToken);
                if (!dogIds.All(taggable.Contains))
                {
                    return Problems.Forbidden(ErrorCodes.DogForbidden, "You may only tag dogs you are allowed to tag.");
                }
            }

            // Area (spec §4.7): the cell of the linked walk's meeting point, otherwise the author's area (already a
            // cell centre), otherwise none. Never a precise position.
            Point? area = author.HomeArea is { } home ? Walk.CreatePoint(home.Y, home.X) : null;
            if (request.WalkId is { } walkId)
            {
                // "Attended": organizer or accepted human of a walk that has started and is not cancelled (spec §4.5).
                var attended = await UserStats.WalkIdsDoneBy(db, userId, now).AnyAsync(id => id == walkId, cancellationToken);
                if (!attended)
                {
                    return Problems.Conflict(ErrorCodes.SouvenirWalkNotAttended, "You can only link a walk you attended and that has started.");
                }

                var location = await db.Walks.Where(w => w.Id == walkId).Select(w => w.Location).SingleAsync(cancellationToken);
                var cell = grid.Snap(location.Y, location.X);
                area = Walk.CreatePoint(cell.Latitude, cell.Longitude);
            }

            // A linked care (its journal): the author is its carer or an owner (primary or co-owner) of one of its dogs,
            // whatever its status (spec §4.7, §4.11). The souvenir keeps the author's area.
            if (request.CareId is { } careId)
            {
                var care = await db.Cares.AsNoTracking()
                    .Where(c => c.Id == careId)
                    .Select(c => new
                    {
                        c.CarerId,
                        IsOwner = c.CareRequest.Dogs.Any(d => d.Dog.Members.Any(m => m.UserId == userId && m.Role == DogMemberRole.Owner)),
                    })
                    .SingleOrDefaultAsync(cancellationToken);
                if (care is null)
                {
                    return Problems.NotFound(ErrorCodes.CareNotFound, "The care does not exist.");
                }

                if (care.CarerId != userId && !care.IsOwner)
                {
                    return Problems.Forbidden(ErrorCodes.CareForbidden, "Only the carer or an owner of one of its dogs can add to a care's journal.");
                }
            }

            souvenir = new Souvenir
            {
                AuthorId = userId,
                Text = request.Text?.Trim() ?? "",
                WalkId = request.WalkId,
                CareId = request.CareId,
                ShowInFeed = request.ShowInFeed,
                Audience = request.Audience,
                Area = area,
            };
            db.Souvenirs.Add(souvenir);
            foreach (var photo in photos)
            {
                photo.SouvenirId = souvenir.Id;
                photo.Position = photoIds.IndexOf(photo.Id);
            }

            foreach (var dogId in dogIds)
            {
                db.SouvenirDogs.Add(new SouvenirDog { SouvenirId = souvenir.Id, DogId = dogId, TaggedById = userId });
            }

            await db.SaveChangesAsync(cancellationToken);
            await transaction.CommitAsync(cancellationToken);
        }

        // dog_tagged (spec §4.15): after the commit, to the humans of the tagged dogs.
        await SouvenirSocial.NotifyTaggedAsync(db, notifications, souvenir.Id, userId, dogIds, cancellationToken);

        var response = await LoadOneAsync(db, userId, souvenir.Id, cancellationToken);
        return TypedResults.Created($"/api/v1/souvenirs/{souvenir.Id}", response!);
    }

    private static async Task<Results<Ok<SouvenirResponse>, ProblemHttpResult>> GetSouvenir(
        Guid id, ClaimsPrincipal principal, UzuDbContext db, CancellationToken cancellationToken)
    {
        var response = await LoadOneAsync(db, principal.GetUserId(), id, cancellationToken);
        return response is null ? SouvenirNotFound() : TypedResults.Ok(response);
    }

    /// <summary>The author only (403 <c>souvenir.forbidden</c>); a souvenir the caller cannot see is 404 first.</summary>
    private static async Task<Results<Ok<SouvenirResponse>, ProblemHttpResult>> UpdateSouvenir(
        Guid id,
        UpdateSouvenirRequest request,
        ClaimsPrincipal principal,
        UzuDbContext db,
        TimeProvider timeProvider,
        CancellationToken cancellationToken)
    {
        var userId = principal.GetUserId();
        var souvenir = await SouvenirQueries.VisibleTo(db, userId).SingleOrDefaultAsync(s => s.Id == id, cancellationToken);
        if (souvenir is null)
        {
            return SouvenirNotFound();
        }

        if (souvenir.AuthorId != userId)
        {
            return Forbidden();
        }

        if (request.Text is { } text && text.Trim() != souvenir.Text)
        {
            souvenir.Text = text.Trim();
            souvenir.EditedAt = WalkEndpoints.TruncateToMicroseconds(timeProvider.GetUtcNow());
        }

        if (request.ShowInFeed is { } showInFeed)
        {
            souvenir.ShowInFeed = showInFeed;
        }

        if (request.Audience is { } audience)
        {
            souvenir.Audience = audience;
        }

        await db.SaveChangesAsync(cancellationToken);
        return TypedResults.Ok((await LoadOneAsync(db, userId, id, cancellationToken))!);
    }

    /// <summary>
    /// Deletes the souvenir, its photos, tags, paws and comments by cascade, then erases the files
    /// after the commit: content deleted by its author is erased at once, and a report on it keeps only its copy
    /// (spec §4.3). The souvenir row is locked first, so a photo removal running at the same time cannot outlive it.
    /// </summary>
    private static async Task<Results<NoContent, ProblemHttpResult>> DeleteSouvenir(
        Guid id, ClaimsPrincipal principal, UzuDbContext db, IPhotoStorage storage, CancellationToken cancellationToken)
    {
        var userId = principal.GetUserId();
        List<string> files;
        await using (var transaction = await db.Database.BeginTransactionAsync(cancellationToken))
        {
            var problem = await LockOwnSouvenirAsync(db, id, userId, cancellationToken);
            if (problem is not null)
            {
                return problem;
            }

            files = await PhotoFilesAsync(db.Photos.Where(p => p.SouvenirId == id), cancellationToken);
            await db.Souvenirs.Where(s => s.Id == id).ExecuteDeleteAsync(cancellationToken);
            await transaction.CommitAsync(cancellationToken);
        }

        await PhotoEndpoints.DeleteFilesAsync(storage, files, cancellationToken);
        return TypedResults.NoContent();
    }

    /// <summary>
    /// Removes one photo (row, then files after the commit). The souvenir row is locked so that two removals at the same
    /// time cannot both pass the "last photo" check. A photo removed by an administrator does not count and cannot be
    /// targeted (404 <c>photo.not_found</c>), like a photo of another souvenir.
    /// </summary>
    private static async Task<Results<NoContent, ProblemHttpResult>> DeleteSouvenirPhoto(
        Guid id, Guid photoId, ClaimsPrincipal principal, UzuDbContext db, IPhotoStorage storage, CancellationToken cancellationToken)
    {
        var userId = principal.GetUserId();
        Photo? photo;
        await using (var transaction = await db.Database.BeginTransactionAsync(cancellationToken))
        {
            var problem = await LockOwnSouvenirAsync(db, id, userId, cancellationToken);
            if (problem is not null)
            {
                return problem;
            }

            var photos = await db.Photos.Where(p => p.SouvenirId == id && p.RemovedAt == null).ToListAsync(cancellationToken);
            photo = photos.SingleOrDefault(p => p.Id == photoId);
            if (photo is null)
            {
                return PhotoNotFound();
            }

            if (photos.Count <= Souvenir.MinPhotos)
            {
                return Problems.Conflict(ErrorCodes.SouvenirLastPhoto, "A souvenir keeps at least one photo: delete the souvenir instead.");
            }

            db.Photos.Remove(photo);
            await db.SaveChangesAsync(cancellationToken);
            await transaction.CommitAsync(cancellationToken);
        }

        await PhotoEndpoints.DeleteFilesAsync(storage, [photo.FileName, photo.ThumbnailFileName], cancellationToken);
        return TypedResults.NoContent();
    }

    /// <summary>
    /// Removes a tag (spec §4.7): the souvenir's author, or an owner of the dog (<see cref="DogAccess.CanRemoveTagAsync"/>);
    /// anyone else gets 403 <c>souvenir.forbidden</c>. A dog that is not tagged in it: 404 <c>dog.not_found</c>.
    /// </summary>
    private static async Task<Results<NoContent, ProblemHttpResult>> DeleteSouvenirDog(
        Guid id, Guid dogId, ClaimsPrincipal principal, UzuDbContext db, CancellationToken cancellationToken)
    {
        var userId = principal.GetUserId();
        var authorId = await SouvenirQueries.VisibleTo(db, userId)
            .Where(s => s.Id == id)
            .Select(s => (Guid?)s.AuthorId)
            .SingleOrDefaultAsync(cancellationToken);
        if (authorId is null)
        {
            return SouvenirNotFound();
        }

        var tags = db.SouvenirDogs.Where(d => d.SouvenirId == id && d.DogId == dogId);
        if (!await tags.AnyAsync(cancellationToken))
        {
            return DogEndpoints.DogNotFound();
        }

        if (authorId != userId && !await DogAccess.CanRemoveTagAsync(db, dogId, userId, cancellationToken))
        {
            return Forbidden();
        }

        await tags.ExecuteDeleteAsync(cancellationToken);
        return TypedResults.NoContent();
    }

    private static async Task<Results<Ok<SouvenirPageResponse>, ProblemHttpResult>> ListUserSouvenirs(
        Guid id,
        ClaimsPrincipal principal,
        UzuDbContext db,
        CancellationToken cancellationToken,
        string? before = null,
        [Range(1, MaxListLimit)] int limit = DefaultListLimit)
    {
        var viewerId = principal.GetUserId();
        if (!await UserIsVisibleAsync(db, id, viewerId, cancellationToken))
        {
            return UserNotFound();
        }

        var souvenirs = SouvenirQueries.VisibleTo(db, viewerId).Where(s => s.AuthorId == id);
        return await SouvenirPageAsync(db, viewerId, souvenirs, UserSouvenirsList, before, limit, cancellationToken);
    }

    private static async Task<Results<Ok<SouvenirPageResponse>, ProblemHttpResult>> ListDogSouvenirs(
        Guid id,
        ClaimsPrincipal principal,
        UzuDbContext db,
        CancellationToken cancellationToken,
        string? before = null,
        [Range(1, MaxListLimit)] int limit = DefaultListLimit)
    {
        var viewerId = principal.GetUserId();
        if (!await DogIsVisibleAsync(db, id, viewerId, cancellationToken))
        {
            return DogEndpoints.DogNotFound();
        }

        var souvenirs = SouvenirQueries.VisibleTo(db, viewerId).Where(s => s.Dogs.Any(d => d.DogId == id));
        return await SouvenirPageAsync(db, viewerId, souvenirs, DogSouvenirsList, before, limit, cancellationToken);
    }

    private static async Task<Results<Ok<GalleryPageResponse>, ProblemHttpResult>> ListUserGallery(
        Guid id,
        ClaimsPrincipal principal,
        UzuDbContext db,
        CancellationToken cancellationToken,
        string? before = null,
        [Range(1, MaxListLimit)] int limit = DefaultListLimit)
    {
        var viewerId = principal.GetUserId();
        if (!await UserIsVisibleAsync(db, id, viewerId, cancellationToken))
        {
            return UserNotFound();
        }

        var photos = SouvenirQueries.VisiblePhotos(db, viewerId).Where(p => p.Souvenir!.AuthorId == id);
        return await GalleryPageAsync(photos, UserGalleryList, before, limit, cancellationToken);
    }

    private static async Task<Results<Ok<GalleryPageResponse>, ProblemHttpResult>> ListDogGallery(
        Guid id,
        ClaimsPrincipal principal,
        UzuDbContext db,
        CancellationToken cancellationToken,
        string? before = null,
        [Range(1, MaxListLimit)] int limit = DefaultListLimit)
    {
        var viewerId = principal.GetUserId();
        if (!await DogIsVisibleAsync(db, id, viewerId, cancellationToken))
        {
            return DogEndpoints.DogNotFound();
        }

        var photos = SouvenirQueries.VisiblePhotos(db, viewerId).Where(p => p.Souvenir!.Dogs.Any(d => d.DogId == id));
        return await GalleryPageAsync(photos, DogGalleryList, before, limit, cancellationToken);
    }

    /// <summary>One page of souvenirs, newest first, keyed on (<c>createdAt</c>, <c>id</c>).</summary>
    internal static async Task<Results<Ok<SouvenirPageResponse>, ProblemHttpResult>> SouvenirPageAsync(
        UzuDbContext db,
        Guid viewerId,
        IQueryable<Souvenir> souvenirs,
        string list,
        string? before,
        int limit,
        CancellationToken cancellationToken)
    {
        if (before is not null)
        {
            if (!PageCursor.TryDecode(before, list, out var cursor))
            {
                return PageCursor.Invalid();
            }

            souvenirs = souvenirs.Where(s => EF.Functions.LessThan(
                ValueTuple.Create(s.CreatedAt, s.Id), ValueTuple.Create(cursor.At, cursor.Id)));
        }

        var page = await LoadAsync(
            db,
            viewerId,
            souvenirs.OrderByDescending(s => s.CreatedAt).ThenByDescending(s => s.Id).Take(limit + 1),
            cancellationToken);
        var items = page.Take(limit).ToList();
        var next = page.Count > limit ? PageCursor.Encode(list, new CursorPosition(items[^1].CreatedAt, items[^1].Id)) : null;
        return TypedResults.Ok(new SouvenirPageResponse(items, next));
    }

    /// <summary>
    /// One page of a derived gallery: newest souvenir first, then each souvenir's photos in their order, keyed on
    /// (souvenir <c>createdAt</c>, souvenir id, photo position).
    /// </summary>
    private static async Task<Results<Ok<GalleryPageResponse>, ProblemHttpResult>> GalleryPageAsync(
        IQueryable<Photo> photos, string list, string? before, int limit, CancellationToken cancellationToken)
    {
        if (before is not null)
        {
            if (!PageCursor.TryDecode(before, list, out var cursor, out var position))
            {
                return PageCursor.Invalid();
            }

            photos = photos.Where(p =>
                EF.Functions.LessThan(ValueTuple.Create(p.Souvenir!.CreatedAt, p.SouvenirId!.Value), ValueTuple.Create(cursor.At, cursor.Id))
                || (p.Souvenir!.CreatedAt == cursor.At && p.SouvenirId == cursor.Id && p.Position > position));
        }

        var page = await photos.AsNoTracking()
            .OrderByDescending(p => p.Souvenir!.CreatedAt).ThenByDescending(p => p.SouvenirId).ThenBy(p => p.Position)
            .Take(limit + 1)
            .Select(p => new { Photo = p, SouvenirId = p.SouvenirId!.Value, SouvenirCreatedAt = p.Souvenir!.CreatedAt })
            .ToListAsync(cancellationToken);
        var items = page.Take(limit).ToList();
        var next = page.Count > limit
            ? PageCursor.Encode(list, new CursorPosition(items[^1].SouvenirCreatedAt, items[^1].SouvenirId), items[^1].Photo.Position)
            : null;
        return TypedResults.Ok(new GalleryPageResponse(
            items.Select(p => new GalleryPhotoResponse(PhotoResponse.From(p.Photo), p.SouvenirId)).ToList(),
            next));
    }

    /// <summary>The souvenir as <paramref name="viewerId"/> sees it, or null when it is not visible to them.</summary>
    internal static async Task<SouvenirResponse?> LoadOneAsync(UzuDbContext db, Guid viewerId, Guid id, CancellationToken cancellationToken) =>
        (await LoadAsync(db, viewerId, SouvenirQueries.VisibleTo(db, viewerId).Where(s => s.Id == id), cancellationToken)).SingleOrDefault();

    /// <summary>
    /// Builds the responses of souvenirs already filtered by <see cref="SouvenirQueries.VisibleTo"/> (and ordered), in
    /// their order: a few queries whatever the number of souvenirs (split query, no N+1).
    /// </summary>
    internal static async Task<List<SouvenirResponse>> LoadAsync(
        UzuDbContext db, Guid viewerId, IQueryable<Souvenir> souvenirs, CancellationToken cancellationToken)
    {
        var rows = await souvenirs.AsNoTracking()
            .Include(s => s.Author)
            .Include(s => s.Walk)
            .Include(s => s.Photos.Where(p => p.RemovedAt == null).OrderBy(p => p.Position))
            .Include(s => s.Dogs).ThenInclude(d => d.Dog).ThenInclude(d => d.Members)
            .AsSplitQuery()
            .ToListAsync(cancellationToken);
        if (rows.Count == 0)
        {
            return [];
        }

        // Paws and comments as the viewer sees them (hidden and suspended people, removed comments excluded): three
        // grouped queries whatever the number of souvenirs.
        var ids = rows.Select(s => s.Id).ToList();
        var pawCounts = await SouvenirQueries.VisiblePaws(db, viewerId)
            .Where(r => ids.Contains(r.SouvenirId))
            .GroupBy(r => r.SouvenirId)
            .Select(g => new { SouvenirId = g.Key, Count = g.Count() })
            .ToDictionaryAsync(x => x.SouvenirId, x => x.Count, cancellationToken);
        var pawed = (await db.SouvenirReactions
            .Where(r => r.UserId == viewerId && ids.Contains(r.SouvenirId))
            .Select(r => r.SouvenirId)
            .ToListAsync(cancellationToken)).ToHashSet();
        var commentCounts = await SouvenirQueries.VisibleComments(db, viewerId)
            .Where(c => ids.Contains(c.SouvenirId))
            .GroupBy(c => c.SouvenirId)
            .Select(g => new { SouvenirId = g.Key, Count = g.Count() })
            .ToDictionaryAsync(x => x.SouvenirId, x => x.Count, cancellationToken);

        var hidden = await BlockQueries.HiddenUserIdSetAsync(db, viewerId, cancellationToken);
        return rows.Select(s => ToResponse(
            s, hidden, pawCounts.GetValueOrDefault(s.Id), pawed.Contains(s.Id), commentCounts.GetValueOrDefault(s.Id))).ToList();
    }

    private static SouvenirResponse ToResponse(
        Souvenir souvenir, IReadOnlySet<Guid> hidden, int pawCount, bool pawedByMe, int commentCount) => ToResponse(
        souvenir,
        souvenir.Author,
        souvenir.Walk is { } walk ? new SouvenirWalkResponse(walk.Id, walk.Title, walk.StartsAt) : null,
        souvenir.Photos,
        souvenir.Dogs.Where(d => !d.Dog.IsHidden(hidden)).Select(d => (d.CreatedAt, d.Dog)),
        pawCount,
        pawedByMe,
        commentCount);

    /// <summary>
    /// Builds a response from its parts, for readers that load them in their own query (the feed): the photos not
    /// removed, and the tags whose dog is not hidden for the reader (<see cref="DogQueries.IsHidden"/>), with
    /// the instant of the tag. The order of photos and dogs is applied here, the same for every reader of souvenirs.
    /// </summary>
    internal static SouvenirResponse ToResponse(
        Souvenir souvenir,
        User author,
        SouvenirWalkResponse? walk,
        IEnumerable<Photo> photos,
        IEnumerable<(DateTimeOffset TaggedAt, Dog Dog)> visibleTags,
        int pawCount,
        bool pawedByMe,
        int commentCount) => new(
        souvenir.Id,
        UserSummaryResponse.From(author),
        souvenir.Text,
        photos.OrderBy(p => p.Position).Select(PhotoResponse.From).ToList(),
        visibleTags
            .OrderBy(t => t.TaggedAt).ThenBy(t => t.Dog.Name, StringComparer.Ordinal).ThenBy(t => t.Dog.Id)
            .Select(t => DogSummaryResponse.From(t.Dog))
            .ToList(),
        walk,
        souvenir.CareId,
        souvenir.CreatedAt,
        souvenir.EditedAt,
        souvenir.ShowInFeed,
        souvenir.Audience,
        pawCount,
        pawedByMe,
        commentCount);

    /// <summary>
    /// Locks the souvenir row (<c>FOR UPDATE</c>), then checks it is visible to the caller (404) and theirs (403).
    /// </summary>
    private static async Task<ProblemHttpResult?> LockOwnSouvenirAsync(UzuDbContext db, Guid id, Guid userId, CancellationToken cancellationToken)
    {
        await db.Database.SqlQuery<Guid>($"SELECT id AS \"Value\" FROM souvenirs WHERE id = {id} FOR UPDATE").ToListAsync(cancellationToken);
        var authorId = await SouvenirQueries.VisibleTo(db, userId)
            .Where(s => s.Id == id)
            .Select(s => (Guid?)s.AuthorId)
            .SingleOrDefaultAsync(cancellationToken);
        if (authorId is null)
        {
            return SouvenirNotFound();
        }

        return authorId == userId ? null : Forbidden();
    }

    /// <summary>The original and thumbnail file names of these photos.</summary>
    internal static async Task<List<string>> PhotoFilesAsync(IQueryable<Photo> photos, CancellationToken cancellationToken) =>
        (await photos.Select(p => new { p.FileName, p.ThumbnailFileName }).ToListAsync(cancellationToken))
            .SelectMany(p => new[] { p.FileName, p.ThumbnailFileName })
            .ToList();

    /// <summary>Same answer as the profile: unknown, deleted or hidden person (a suspended one exists, with no visible souvenir).</summary>
    private static Task<bool> UserIsVisibleAsync(UzuDbContext db, Guid id, Guid viewerId, CancellationToken cancellationToken) =>
        db.Users.WhereNotHidden(db, viewerId, u => u.Id).AnyAsync(u => u.Id == id, cancellationToken);

    /// <summary>Same answer as <c>GET /dogs/{id}</c>: unknown dog, or one all of whose humans are hidden.</summary>
    private static async Task<bool> DogIsVisibleAsync(UzuDbContext db, Guid id, Guid viewerId, CancellationToken cancellationToken)
    {
        var dog = await db.Dogs.AsNoTracking().Include(d => d.Members).SingleOrDefaultAsync(d => d.Id == id, cancellationToken);
        return dog is not null && !dog.IsHidden(await BlockQueries.HiddenUserIdSetAsync(db, viewerId, cancellationToken));
    }

    internal static ProblemHttpResult SouvenirNotFound() => Problems.NotFound(ErrorCodes.SouvenirNotFound, "The souvenir does not exist.");

    private static ProblemHttpResult PhotoNotFound() => Problems.NotFound(ErrorCodes.PhotoNotFound, "The photo does not exist.");

    private static ProblemHttpResult UserNotFound() => Problems.NotFound(ErrorCodes.UserNotFound, "The user does not exist.");

    private static ProblemHttpResult Forbidden() =>
        Problems.Forbidden(ErrorCodes.SouvenirForbidden, "Only the author of this souvenir can do this.");
}
