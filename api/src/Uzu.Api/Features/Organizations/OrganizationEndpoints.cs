using System.ComponentModel.DataAnnotations;
using System.Security.Claims;
using Uzu.Api.Common;
using Uzu.Api.Features.Admin;
using Uzu.Api.Features.Notifications;
using Uzu.Api.Features.Photos;
using Uzu.Api.Features.Walks;
using Uzu.Api.Infrastructure.Auth;
using Uzu.Api.Infrastructure.Persistence;
using Uzu.Api.Infrastructure.Storage;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;

namespace Uzu.Api.Features.Organizations;

public static class OrganizationEndpoints
{
    public const int QueryMaxLength = 80;

    public static IEndpointRouteBuilder MapOrganizationEndpoints(this IEndpointRouteBuilder routes)
    {
        var group = routes.MapGroup("").WithTags("Organizations");

        group.MapPost("/organizations", CreateOrganization)
            .WithName("createOrganization")
            .WithSummary("Ask for the creation of an organisation with its kind, optional exact point, address and contacts: Pending until an administrator approves it; the signed-in user becomes its owner.")
            .ProducesValidationProblem()
            .ProducesProblem(StatusCodes.Status403Forbidden)
            .ProducesProblem(StatusCodes.Status409Conflict);

        group.MapGet("/organizations", SearchOrganizations)
            .WithName("searchOrganizations")
            .WithSummary("Search approved organisations by name or city (case-insensitive), by name.")
            .ProducesValidationProblem();

        group.MapGet("/organizations/{id:guid}", GetOrganization)
            .WithName("getOrganization")
            .WithSummary("Get an organisation's showcase page: kind, point, address, contacts and photos, with its owner and educators, member count, upcoming walks and the signed-in user's membership. Not approved: members and administrators only.")
            .ProducesProblem(StatusCodes.Status404NotFound);

        group.MapPatch("/organizations/{id:guid}", UpdateOrganization)
            .WithName("updateOrganization")
            .WithSummary("Update an organisation and its showcase page (owner only). Once approved, its name and kind can no longer change here.")
            .ProducesValidationProblem()
            .ProducesProblem(StatusCodes.Status403Forbidden)
            .ProducesProblem(StatusCodes.Status404NotFound)
            .ProducesProblem(StatusCodes.Status409Conflict);

        group.MapPost("/organizations/{id:guid}/resubmit", ResubmitOrganization)
            .WithName("resubmitOrganization")
            .WithSummary("Ask for a new validation of an organisation that was refused or whose approval was withdrawn (owner only): it is Pending again, and counts toward the three that may wait.")
            .ProducesProblem(StatusCodes.Status401Unauthorized)
            .ProducesProblem(StatusCodes.Status403Forbidden)
            .ProducesProblem(StatusCodes.Status404NotFound)
            .ProducesProblem(StatusCodes.Status409Conflict);

        group.MapPost("/organizations/{id:guid}/photos", AddOrganizationPhoto)
            .WithName("addOrganizationPhoto")
            .WithSummary("Attach one of the signed-in user's photo drafts to the page (owner only, 10 photos at most, in order of addition).")
            .ProducesValidationProblem()
            .ProducesProblem(StatusCodes.Status401Unauthorized)
            .ProducesProblem(StatusCodes.Status403Forbidden)
            .ProducesProblem(StatusCodes.Status404NotFound)
            .ProducesProblem(StatusCodes.Status409Conflict);

        group.MapDelete("/organizations/{id:guid}/photos/{photoId:guid}", DeleteOrganizationPhoto)
            .WithName("deleteOrganizationPhoto")
            .WithSummary("Delete a photo of the page, files included (owner only).")
            .ProducesProblem(StatusCodes.Status403Forbidden)
            .ProducesProblem(StatusCodes.Status404NotFound)
            .ProducesProblem(StatusCodes.Status409Conflict);

        group.MapGet("/me/organizations", ListMyOrganizations)
            .WithName("listMyOrganizations")
            .WithSummary("List the signed-in user's memberships in any status, with their organisation (including those awaiting approval).")
            .ProducesValidationProblem();

        return routes;
    }

    private static async Task<Results<Created<OrganizationDetailResponse>, ProblemHttpResult>> CreateOrganization(
        CreateOrganizationRequest request,
        ClaimsPrincipal principal,
        UzuDbContext db,
        IOptions<AdminOptions> admin,
        NotificationQueue notifications,
        TimeProvider timeProvider,
        CancellationToken cancellationToken)
    {
        var userId = principal.GetUserId();
        if (CheckPoint(request.Latitude, request.Longitude) is { } invalidPoint)
        {
            return invalidPoint;
        }

        // The user row lock serialises concurrent requests of one user, so the limit holds.
        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
        await db.LockUserAsync(userId, RowLock.Update, cancellationToken);
        if (await db.CheckPendingLimitAsync(userId, cancellationToken) is { } tooMany)
        {
            return tooMany;
        }

        var organization = new Organization
        {
            Name = request.Name.Trim(),
            Description = request.Description?.Trim() ?? "",
            City = request.City.NullIfBlank(),
            Kind = request.Kind,
            Location = PointOf(request.Latitude, request.Longitude),
            AddressLabel = request.AddressLabel.NullIfBlank(),
            Phone = request.Phone.NullIfBlank(),
            Website = request.Website.NullIfBlank(),
            PublicEmail = request.PublicEmail.NullIfBlank(),
            CreatedById = userId,
        };
        var owner = new Membership
        {
            OrganizationId = organization.Id,
            UserId = userId,
            Role = MembershipRole.Owner,
            Status = MembershipStatus.Accepted,
        };
        db.Organizations.Add(organization);
        db.Memberships.Add(owner);
        await db.SaveChangesAsync(cancellationToken);
        await transaction.CommitAsync(cancellationToken);
        await NotifySubmittedAsync(db, notifications, admin.Value, organization.Id, userId, cancellationToken);

        var detail = await db.LoadDetailAsync(new OrganizationAccess(organization, owner), userId, timeProvider.GetUtcNow(), cancellationToken);
        return TypedResults.Created($"/api/v1/organizations/{organization.Id}", detail);
    }

    /// <summary>
    /// Sends a refused organisation, or one whose approval was withdrawn, to the administrators again (V2 spec §4.14). The
    /// earlier refusal and its reason stay until an approval; so do the lock of the name and kind and a waiting change
    /// request. Locks the account, for the limit of <c>Pending</c> organisations, then the organisation row.
    /// </summary>
    private static async Task<Results<Ok<OrganizationDetailResponse>, ProblemHttpResult>> ResubmitOrganization(
        Guid id,
        ClaimsPrincipal principal,
        UzuDbContext db,
        IOptions<AdminOptions> admin,
        NotificationQueue notifications,
        TimeProvider timeProvider,
        CancellationToken cancellationToken)
    {
        var userId = principal.GetUserId();
        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);

        // Not RowLock.Update: inserting rows that reference the account (KEY SHARE) stays possible. A creation takes Update, so
        // the two still wait for each other.
        if (!await db.LockUserAsync(userId, RowLock.NoKeyUpdate, cancellationToken))
        {
            return Problems.Unauthorized(ErrorCodes.Unauthenticated, "The account no longer exists.");
        }

        var (access, problem) = await db.LockManagedAsync(admin.Value, id, userId, cancellationToken);
        if (access is null)
        {
            return problem!;
        }

        var organization = access.Organization;
        if (organization.Status != OrganizationStatus.Rejected)
        {
            return Problems.Conflict(
                ErrorCodes.OrganizationNotRejected,
                "Only an organisation that was refused, or whose approval was withdrawn, can ask for a new validation.");
        }

        if (await db.CheckPendingLimitAsync(userId, cancellationToken) is { } tooMany)
        {
            return tooMany;
        }

        organization.Status = OrganizationStatus.Pending;
        organization.ResubmittedAt = timeProvider.GetUtcNowMicroseconds();
        await db.SaveChangesAsync(cancellationToken);
        await transaction.CommitAsync(cancellationToken);
        await NotifySubmittedAsync(db, notifications, admin.Value, id, userId, cancellationToken);
        return TypedResults.Ok(await db.LoadDetailAsync(access, userId, timeProvider.GetUtcNow(), cancellationToken));
    }

    /// <summary>Tells the administrators, except the author, that an organisation waits for them, once it is committed (V2 spec §4.15).</summary>
    private static async Task NotifySubmittedAsync(
        UzuDbContext db, NotificationQueue notifications, AdminOptions admin, Guid organizationId, Guid authorId, CancellationToken cancellationToken) =>
        notifications.Enqueue(new NotificationRequest(
            NotificationType.OrganizationSubmitted,
            NotificationSubject.ForOrganizationReview(organizationId),
            authorId,
            await db.AdminIdsAsync(admin, cancellationToken)));

    private static async Task<Ok<List<OrganizationSummaryResponse>>> SearchOrganizations(
        UzuDbContext db,
        CancellationToken cancellationToken,
        [StringLength(QueryMaxLength)] string? query = null,
        [Range(1, Paging.MaxLimit)] int limit = Paging.DefaultLimit)
    {
        // Only approved organisations are visible to other users (spec §4.6).
        var organizations = db.Organizations.AsNoTracking().Where(o => o.Status == OrganizationStatus.Approved);
        if (!string.IsNullOrWhiteSpace(query))
        {
            var pattern = $"%{EscapeLike(query.Trim())}%";
            organizations = organizations.Where(o =>
                EF.Functions.ILike(o.Name, pattern, @"\") || (o.City != null && EF.Functions.ILike(o.City, pattern, @"\")));
        }

        var results = await organizations
            .OrderBy(o => o.Name).ThenBy(o => o.Id)
            .Take(limit)
            .ToSummaries()
            .ToListAsync(cancellationToken);
        return TypedResults.Ok(results);
    }

    private static async Task<Results<Ok<OrganizationDetailResponse>, ProblemHttpResult>> GetOrganization(
        Guid id,
        ClaimsPrincipal principal,
        UzuDbContext db,
        IOptions<AdminOptions> admin,
        TimeProvider timeProvider,
        CancellationToken cancellationToken)
    {
        var userId = principal.GetUserId();
        var (access, problem) = await db.FindVisibleAsync(admin.Value, id, userId, cancellationToken);
        return access is null
            ? problem!
            : TypedResults.Ok(await db.LoadDetailAsync(access, userId, timeProvider.GetUtcNow(), cancellationToken));
    }

    /// <summary>
    /// Updates the page. The organisation row is locked before it is read, so that an approval running at the same time
    /// either ran first, and locks the name and kind, or reads what is written here (V2 spec §4.14, ADR 0078).
    /// </summary>
    private static async Task<Results<Ok<OrganizationDetailResponse>, ProblemHttpResult>> UpdateOrganization(
        Guid id,
        UpdateOrganizationRequest request,
        ClaimsPrincipal principal,
        UzuDbContext db,
        IOptions<AdminOptions> admin,
        TimeProvider timeProvider,
        CancellationToken cancellationToken)
    {
        var userId = principal.GetUserId();
        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
        var (access, problem) = await db.LockManagedAsync(admin.Value, id, userId, cancellationToken);
        if (access is null)
        {
            return problem!;
        }

        if (CheckPoint(request.Latitude, request.Longitude) is { } invalidPoint)
        {
            return invalidPoint;
        }

        // App versions already installed send the name and kind on every save: only different ones are refused.
        var organization = access.Organization;
        if (organization.IsNameAndKindLocked
            && !organization.HasNameAndKind(request.Name ?? organization.Name, request.Kind ?? organization.Kind))
        {
            return Problems.Conflict(
                ErrorCodes.OrganizationReviewRequired,
                "The name and kind of an organisation that has been approved cannot be changed directly.");
        }

        if (request.Name is not null)
        {
            organization.Name = request.Name.Trim();
        }

        if (request.Description is not null)
        {
            organization.Description = request.Description.Trim();
        }

        if (request.City is not null)
        {
            organization.City = request.City.NullIfBlank();
        }

        if (request.Kind is { } kind)
        {
            organization.Kind = kind;
        }

        if (PointOf(request.Latitude, request.Longitude) is { } location)
        {
            organization.Location = location;
        }

        if (request.AddressLabel is not null)
        {
            organization.AddressLabel = request.AddressLabel.NullIfBlank();
        }

        if (request.Phone is not null)
        {
            organization.Phone = request.Phone.NullIfBlank();
        }

        if (request.Website is not null)
        {
            organization.Website = request.Website.NullIfBlank();
        }

        if (request.PublicEmail is not null)
        {
            organization.PublicEmail = request.PublicEmail.NullIfBlank();
        }

        await db.SaveChangesAsync(cancellationToken);
        await transaction.CommitAsync(cancellationToken);
        return TypedResults.Ok(await db.LoadDetailAsync(access, userId, timeProvider.GetUtcNow(), cancellationToken));
    }

    /// <summary>
    /// Attaches a draft to the page (V2 spec §4.1, §4.14). Locks, always in this order, the account (so that an account
    /// deletion running at the same time either ran first or finds the photo attached, not a draft whose files it would
    /// erase), the organisation row (so that the limit and the position hold under concurrency) and the draft row, which
    /// is read again through <see cref="PhotoQueries.Drafts"/> (a purge, a deletion or another attachment cannot take it
    /// meanwhile). A draft of someone else, an attached photo or an unknown id: 404 <c>photo.not_found</c>.
    /// </summary>
    private static async Task<Results<Created<PhotoResponse>, ProblemHttpResult>> AddOrganizationPhoto(
        Guid id,
        AddOrganizationPhotoRequest request,
        ClaimsPrincipal principal,
        UzuDbContext db,
        IOptions<AdminOptions> admin,
        CancellationToken cancellationToken)
    {
        var userId = principal.GetUserId();
        Photo photo;
        await using (var transaction = await db.Database.BeginTransactionAsync(cancellationToken))
        {
            // Not RowLock.Update: inserting rows that reference the account (KEY SHARE) stays possible.
            if (!await db.LockUserAsync(userId, RowLock.NoKeyUpdate, cancellationToken))
            {
                return Problems.Unauthorized(ErrorCodes.Unauthenticated, "The account no longer exists.");
            }

            var (access, problem) = await db.LockManagedAsync(admin.Value, id, userId, cancellationToken);
            if (access is null)
            {
                return problem!;
            }

            await db.LockPhotoAsync(request.PhotoId, RowLock.Update, cancellationToken);
            var draft = await db.Photos.Drafts()
                .SingleOrDefaultAsync(p => p.Id == request.PhotoId && p.UploaderId == userId, cancellationToken);
            if (draft is null)
            {
                return Problems.PhotoNotFound();
            }

            // The page shows the photos an administrator did not remove; those count toward the limit.
            var attached = await db.Photos.Where(p => p.OrganizationId == id).Select(p => new { p.Position, p.RemovedAt }).ToListAsync(cancellationToken);
            if (attached.Count(p => p.RemovedAt is null) >= Organization.MaxPhotos)
            {
                return Problems.Conflict(
                    ErrorCodes.OrganizationPhotoLimit,
                    $"An organisation page holds at most {Organization.MaxPhotos} photos.");
            }

            draft.OrganizationId = id;
            draft.Position = attached.Count == 0 ? 0 : attached.Max(p => p.Position) + 1;
            await db.SaveChangesAsync(cancellationToken);
            await transaction.CommitAsync(cancellationToken);
            photo = draft;
        }

        return TypedResults.Created((string?)null, PhotoResponse.From(photo));
    }

    /// <summary>
    /// Deletes a photo of the page, then its two files after the commit (V2 spec §4.1). The organisation row is locked, so
    /// that it cannot race an attachment. A photo removed by an administrator cannot be targeted (404
    /// <c>photo.not_found</c>), like a photo of another page: its files are evidence until the reports are closed.
    /// </summary>
    private static async Task<Results<NoContent, ProblemHttpResult>> DeleteOrganizationPhoto(
        Guid id,
        Guid photoId,
        ClaimsPrincipal principal,
        UzuDbContext db,
        IPhotoStorage storage,
        IOptions<AdminOptions> admin,
        CancellationToken cancellationToken)
    {
        var userId = principal.GetUserId();
        Photo photo;
        await using (var transaction = await db.Database.BeginTransactionAsync(cancellationToken))
        {
            var (access, problem) = await db.LockManagedAsync(admin.Value, id, userId, cancellationToken);
            if (access is null)
            {
                return problem!;
            }

            // The photo row is locked before it is read, so that a variant the backfill commits meanwhile is erased too.
            await db.LockPhotoAsync(photoId, RowLock.Update, cancellationToken);
            var found = await db.Photos.SingleOrDefaultAsync(
                p => p.Id == photoId && p.OrganizationId == id && p.RemovedAt == null, cancellationToken);
            if (found is null)
            {
                return Problems.PhotoNotFound();
            }

            photo = found;
            db.Photos.Remove(photo);
            await db.SaveChangesAsync(cancellationToken);
            await transaction.CommitAsync(cancellationToken);
        }

        await PhotoFiles.DeleteFilesAsync(storage, photo.FileNames(), cancellationToken);
        return TypedResults.NoContent();
    }

    /// <summary>
    /// A point is given as both <c>latitude</c> and <c>longitude</c> or not at all. The message never carries the value
    /// (the range itself is checked by the request's attributes).
    /// </summary>
    private static ProblemHttpResult? CheckPoint(double? latitude, double? longitude) => (latitude, longitude) switch
    {
        (not null, null) => Problems.Validation("longitude", "The longitude is required with the latitude."),
        (null, not null) => Problems.Validation("latitude", "The latitude is required with the longitude."),
        _ => null,
    };

    private static NetTopologySuite.Geometries.Point? PointOf(double? latitude, double? longitude) =>
        latitude is { } lat && longitude is { } lng ? Walk.CreatePoint(lat, lng) : null;

    private static async Task<Ok<List<MyOrganizationResponse>>> ListMyOrganizations(
        ClaimsPrincipal principal,
        UzuDbContext db,
        CancellationToken cancellationToken,
        [Range(1, Paging.MaxLimit)] int limit = Paging.DefaultLimit)
    {
        var userId = principal.GetUserId();
        var results = await db.Memberships.AsNoTracking()
            .Where(m => m.UserId == userId)
            .OrderBy(m => m.Organization.Name).ThenByDescending(m => m.CreatedAt).ThenBy(m => m.Id)
            .Take(limit)
            .Select(m => new MyOrganizationResponse(
                new OrganizationSummaryResponse(
                    m.Organization.Id,
                    m.Organization.Name,
                    m.Organization.Description,
                    m.Organization.City,
                    m.Organization.Status,
                    m.Organization.Memberships.Count(x => x.Status == MembershipStatus.Accepted),
                    m.Organization.CreatedAt),
                new MyMembershipResponse(m.Id, m.Role, m.Status),
                // The rule of the page (FindVisibleAsync), which gives the date to everyone who can open it.
                m.Organization.Status == OrganizationStatus.Approved || m.Status == MembershipStatus.Accepted
                    ? m.Organization.ApprovedAt
                    : null))
            .ToListAsync(cancellationToken);
        return TypedResults.Ok(results);
    }

    /// <summary>Makes <c>%</c>, <c>_</c> and <c>\</c> match themselves in a LIKE pattern.</summary>
    private static string EscapeLike(string value) =>
        value.Replace(@"\", @"\\").Replace("%", @"\%").Replace("_", @"\_");
}
