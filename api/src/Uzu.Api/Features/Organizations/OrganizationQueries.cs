using Uzu.Api.Common;
using Uzu.Api.Features.Admin;
using Uzu.Api.Features.Photos;
using Uzu.Api.Features.Walks;
using Uzu.Api.Infrastructure.Auth;
using Uzu.Api.Infrastructure.Persistence;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.EntityFrameworkCore;

namespace Uzu.Api.Features.Organizations;

/// <summary>An organisation as seen by one user, with that user's membership.</summary>
/// <param name="Mine">The user's pending or accepted membership, else their latest declined request.</param>
internal sealed record OrganizationAccess(Organization Organization, Membership? Mine)
{
    public bool IsMember => Mine is { Status: MembershipStatus.Accepted };

    public bool IsManager => Mine is { IsManager: true };

    public bool IsOwner => Mine is { Status: MembershipStatus.Accepted, Role: MembershipRole.Owner };
}

internal static class OrganizationQueries
{
    /// <summary>How many upcoming walks the organisation page shows.</summary>
    public const int UpcomingWalksShown = 20;

    /// <summary>
    /// Loads an organisation (tracked) for <paramref name="userId"/>, applying spec §4.6: an
    /// <c>Approved</c> organisation is visible to everyone, the others only to their accepted
    /// members and to administrators; anyone else gets 404 <c>organization.not_found</c>, as if it
    /// did not exist.
    /// </summary>
    public static async Task<(OrganizationAccess? Access, ProblemHttpResult? Problem)> FindVisibleAsync(
        this UzuDbContext db, AdminOptions admin, Guid id, Guid userId, CancellationToken cancellationToken)
    {
        var organization = await db.Organizations.SingleOrDefaultAsync(o => o.Id == id, cancellationToken);
        if (organization is null)
        {
            return (null, NotFound());
        }

        var mine = await db.Memberships
            .Where(m => m.OrganizationId == id && m.UserId == userId)
            .OrderBy(m => m.Status == MembershipStatus.Declined).ThenByDescending(m => m.CreatedAt).ThenByDescending(m => m.Id)
            .FirstOrDefaultAsync(cancellationToken);
        var access = new OrganizationAccess(organization, mine);
        if (organization.Status == OrganizationStatus.Approved || access.IsMember || await db.IsAdminAsync(admin, userId, cancellationToken))
        {
            return (access, null);
        }

        return (null, NotFound());
    }

    /// <summary>
    /// Locks the organisation row (inside the caller's transaction), then loads it for <paramref name="userId"/> and
    /// checks that it is theirs: visible (404 otherwise) and they are its owner (403 <c>organization.forbidden</c>).
    /// </summary>
    public static async Task<(OrganizationAccess? Access, ProblemHttpResult? Problem)> LockOwnedAsync(
        this UzuDbContext db, AdminOptions admin, Guid id, Guid userId, CancellationToken cancellationToken)
    {
        await db.LockOrganizationAsync(id, RowLock.Update, cancellationToken);
        var (access, problem) = await db.FindVisibleAsync(admin, id, userId, cancellationToken);
        if (access is null)
        {
            return (null, problem);
        }

        return access.IsOwner ? (access, null) : (null, Forbidden("Only the owner can modify this organisation."));
    }

    /// <summary><see cref="LockOwnedAsync"/>, for a write that needs the page open: not <c>Closed</c> (409 <c>organization.closed</c>).</summary>
    public static async Task<(OrganizationAccess? Access, ProblemHttpResult? Problem)> LockManagedAsync(
        this UzuDbContext db, AdminOptions admin, Guid id, Guid userId, CancellationToken cancellationToken)
    {
        var (access, problem) = await db.LockOwnedAsync(admin, id, userId, cancellationToken);
        return access is { Organization.Status: OrganizationStatus.Closed } ? (null, Closed()) : (access, problem);
    }

    /// <summary>
    /// Cancels the waiting request of each of these organisations that is <c>Closed</c> (V2 spec §4.14, ADR 0078), without
    /// a notification. Every path that closes organisations calls it right after, in the same transaction: the rows it has
    /// just closed are locked, so no request can be filed meanwhile.
    /// </summary>
    public static Task<int> CancelRequestsOfClosedAsync(
        this UzuDbContext db, IQueryable<Organization> organizations, CancellationToken cancellationToken) =>
        db.OrganizationChangeRequests
            .Where(r => r.Status == OrganizationChangeRequestStatus.Pending
                && organizations.Any(o => o.Id == r.OrganizationId && o.Status == OrganizationStatus.Closed))
            .ExecuteUpdateAsync(s => s.SetProperty(r => r.Status, OrganizationChangeRequestStatus.Cancelled), cancellationToken);

    /// <summary>
    /// The organisations every member can see, whoever they are: the <c>Approved</c> ones (spec §4.6, the same rule as
    /// <see cref="FindVisibleAsync"/> for a reader who is neither a member nor an administrator). A pending, rejected or
    /// closed organisation is not listed.
    /// </summary>
    public static IQueryable<Organization> VisibleToEveryone(this IQueryable<Organization> organizations) =>
        organizations.Where(o => o.Status == OrganizationStatus.Approved);

    /// <summary>Organisations as list items, with their number of accepted members, in one SQL query.</summary>
    public static IQueryable<OrganizationSummaryResponse> ToSummaries(this IQueryable<Organization> organizations) =>
        organizations.Select(o => new OrganizationSummaryResponse(
            o.Id,
            o.Name,
            o.Description,
            o.City,
            o.Status,
            o.Memberships.Count(m => m.Status == MembershipStatus.Accepted),
            o.CreatedAt));

    /// <summary>Builds the organisation page as seen by <paramref name="viewerId"/>.</summary>
    public static async Task<OrganizationDetailResponse> LoadDetailAsync(
        this UzuDbContext db, OrganizationAccess access, Guid viewerId, DateTimeOffset now, CancellationToken cancellationToken)
    {
        var organization = access.Organization;
        var memberCount = await db.Memberships.CountAsync(
            m => m.OrganizationId == organization.Id && m.Status == MembershipStatus.Accepted, cancellationToken);

        var educators = await db.Memberships.AsNoTracking()
            .Where(m => m.OrganizationId == organization.Id
                && m.Status == MembershipStatus.Accepted
                && (m.Role == MembershipRole.Owner || m.Role == MembershipRole.Educator))
            .OrderBy(m => m.Role == MembershipRole.Owner ? 0 : 1).ThenBy(m => m.User.DisplayName).ThenBy(m => m.Id)
            .Include(m => m.User)
            .ToListAsync(cancellationToken);

        var walks = await db.Walks.AsNoTracking()
            .Where(w => w.OrganizationId == organization.Id && w.Status == WalkStatus.Scheduled && w.StartsAt > now)
            .OrderBy(w => w.StartsAt).ThenBy(w => w.Id)
            .Take(UpcomingWalksShown)
            .ToRows(db, viewerId)
            .ToListAsync(cancellationToken);

        // Not the photos an administrator removed: they leave the page at once (V2 spec §4.3).
        var photos = await db.Photos.AsNoTracking()
            .Where(p => p.OrganizationId == organization.Id && p.RemovedAt == null)
            .OrderBy(p => p.Position).ThenBy(p => p.Id)
            .ToListAsync(cancellationToken);

        return new OrganizationDetailResponse(
            organization.Id,
            organization.Name,
            organization.Description,
            organization.City,
            organization.Status,
            organization.CreatedAt,
            memberCount,
            educators.Select(m => new OrganizationEducatorResponse(Users.UserSummaryResponse.From(m.User), m.Role)).ToList(),
            access.Mine is null ? null : MyMembershipResponse.From(access.Mine),
            walks.Select(r => WalkListItemResponse.From(r, WalkContextFields.For(r))).ToList(),
            organization.Kind,
            organization.Location?.Y,
            organization.Location?.X,
            organization.AddressLabel,
            organization.Phone,
            organization.Website,
            organization.PublicEmail,
            photos.Select(PhotoResponse.From).ToList(),
            await db.LoadShownChangeRequestAsync(access, cancellationToken));
    }

    /// <summary>
    /// The change request this reader sees on the page (V2 spec §4.14): the waiting one, for the owner and the educators.
    /// Null for anyone else, an administrator included, who reads the requests through <c>/admin</c>.
    /// </summary>
    private static async Task<OrganizationChangeRequestResponse?> LoadShownChangeRequestAsync(
        this UzuDbContext db, OrganizationAccess access, CancellationToken cancellationToken)
    {
        if (!access.IsManager)
        {
            return null;
        }

        var waiting = await db.OrganizationChangeRequests.AsNoTracking().SingleOrDefaultAsync(
            r => r.OrganizationId == access.Organization.Id && r.Status == OrganizationChangeRequestStatus.Pending, cancellationToken);
        return waiting is null ? null : OrganizationChangeRequestResponse.From(waiting);
    }

    /// <summary>Accepted owners and educators: told about join requests.</summary>
    public static Task<List<Guid>> ManagerIdsAsync(this UzuDbContext db, Guid organizationId, CancellationToken cancellationToken) =>
        db.Memberships
            .Where(m => m.OrganizationId == organizationId
                && m.Status == MembershipStatus.Accepted
                && (m.Role == MembershipRole.Owner || m.Role == MembershipRole.Educator))
            .Select(m => m.UserId)
            .ToListAsync(cancellationToken);

    /// <summary>Accepted owners: told when the organisation is approved.</summary>
    public static Task<List<Guid>> OwnerIdsAsync(this UzuDbContext db, Guid organizationId, CancellationToken cancellationToken) =>
        db.Memberships
            .Where(m => m.OrganizationId == organizationId && m.Status == MembershipStatus.Accepted && m.Role == MembershipRole.Owner)
            .Select(m => m.UserId)
            .ToListAsync(cancellationToken);

    public static ProblemHttpResult NotFound() =>
        Problems.NotFound(ErrorCodes.OrganizationNotFound, "The organisation does not exist.");

    public static ProblemHttpResult Forbidden(string title) =>
        Problems.Forbidden(ErrorCodes.OrganizationForbidden, title);

    public static ProblemHttpResult Closed() =>
        Problems.Conflict(ErrorCodes.OrganizationClosed, "The organisation is closed.");
}
