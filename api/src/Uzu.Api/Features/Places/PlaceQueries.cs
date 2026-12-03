using Uzu.Api.Features.Blocks;
using Uzu.Api.Features.Care;
using Uzu.Api.Features.Dogs;
using Uzu.Api.Features.Notifications;
using Uzu.Api.Features.Organizations;
using Uzu.Api.Features.Photos;
using Uzu.Api.Features.Users;
using Uzu.Api.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using NetTopologySuite.Geometries;

namespace Uzu.Api.Features.Places;

/// <summary>
/// What one map read is computed from. <see cref="Point"/> is the reader's point, never stored. <see cref="Size"/> is the
/// size of the reader's dog: it keeps the carers who accept it. <see cref="CareKinds"/> keeps the carers who offer one of
/// these kinds and the care requests of one of them. Both are null for no filter, and neither touches organisations.
/// </summary>
public sealed record PlaceQuery(
    Guid ViewerId,
    Point Point,
    double RadiusMeters,
    IReadOnlySet<PlaceKind> Kinds,
    int Limit,
    DateTimeOffset Now,
    DogSize? Size = null,
    IReadOnlySet<CareKind>? CareKinds = null);

/// <summary>
/// The pins of the unified map (V2 spec §4.14, ADR 0054, ADR 0047): one distance-ordered query per family, each limited to
/// <see cref="PlaceQuery.Limit"/>, merged in memory by distance (then kind, then id) and cut to the limit.
/// </summary>
/// <remarks>
/// <para>
/// <b>An individual is never an address.</b> A carer and a care request come from a stored grid cell centre
/// (<see cref="User.HomeArea"/>, <see cref="CareRequest.Area"/>) and leave with <c>approximate = true</c> and the radius of
/// that cell, so the app draws a circle that contains the true position. Only an organisation, whose point was entered by
/// its manager, has an exact point (<c>approximate = false</c>, no radius). No received position and no personal address
/// is read here.
/// </para>
/// <para>
/// <b>Who is left out</b>, every rule applied by the database: a carer must have an available profile that chose the map
/// (<c>showOnMap</c>), an area and an active account; a care request must be published, <c>Open</c>, not started, and
/// readable through <see cref="CareRules.VisibleTo"/> (never a removed one) from an active creator; neither is shown when
/// a block hides the person, in either direction (<see cref="BlockQueries.HiddenUserIds"/>, because the extension method
/// does not translate inside a nested subquery, and <see cref="BlockQueries"/> does not look at the suspension). A
/// carer is never the reader themselves (their own circle is not a place to go to); an organisation must be
/// <c>Approved</c> and have a point.
/// </para>
/// </remarks>
public static class PlaceQueries
{
    /// <summary>The pins of <paramref name="query"/>, nearest first (ties by kind, then id), at most <see cref="PlaceQuery.Limit"/>.</summary>
    public static async Task<List<PlaceResponse>> SearchAsync(
        UzuDbContext db, HomeAreaGrid grid, PlaceQuery query, CancellationToken cancellationToken)
    {
        var candidates = new List<Candidate>();
        if (query.Kinds.Contains(PlaceKind.Carer))
        {
            candidates.AddRange(await CarersAsync(db, grid, query, cancellationToken));
        }

        if (query.Kinds.Contains(PlaceKind.CareRequest))
        {
            candidates.AddRange(await CareRequestsAsync(db, grid, query, cancellationToken));
        }

        var organizationKinds = OrganizationKindsOf(query.Kinds);
        if (organizationKinds.Count > 0)
        {
            candidates.AddRange(await OrganizationsAsync(db, query, organizationKinds, cancellationToken));
        }

        var page = candidates
            .OrderBy(c => c.Distance).ThenBy(c => c.Place.Kind).ThenBy(c => c.Place.Id)
            .Take(query.Limit)
            .Select(c => c.Place)
            .ToList();
        return await WithPhotosAsync(db, page, cancellationToken);
    }

    /// <summary>A pin and its distance to the reader's point, in metres, only used to order the merge.</summary>
    private readonly record struct Candidate(double Distance, PlaceResponse Place);

    private static async Task<List<Candidate>> CarersAsync(
        UzuDbContext db, HomeAreaGrid grid, PlaceQuery query, CancellationToken cancellationToken)
    {
        var point = query.Point;
        var radius = query.RadiusMeters;
        var viewerId = query.ViewerId;
        var hidden = BlockQueries.HiddenUserIds(db, viewerId);
        var size = query.Size;
        var careKinds = query.CareKinds?.ToList();
        var rows = await db.CarerProfiles.AsNoTracking()
            .Where(p => size == null || p.AcceptedSizes.Contains(size.Value))
            .Where(p => careKinds == null || p.CareKinds.Any(k => careKinds.Contains(k)))
            .Where(p => p.IsAvailable
                && p.ShowOnMap
                && p.UserId != viewerId
                && p.User.Status == UserStatus.Active
                && p.User.HomeArea != null
                && p.User.HomeArea.IsWithinDistance(point, radius)
                && !hidden.Contains(p.UserId))
            .Select(p => new
            {
                p.UserId,
                p.User.DisplayName,
                p.User.HomeAreaLabel,
                Area = p.User.HomeArea!,
                Distance = p.User.HomeArea!.Distance(point),
            })
            .OrderBy(r => r.Distance).ThenBy(r => r.UserId)
            .Take(query.Limit)
            .ToListAsync(cancellationToken);
        return rows.Select(r => new Candidate(
            r.Distance,
            new PlaceResponse(
                PlaceKind.Carer, r.UserId, r.DisplayName, r.HomeAreaLabel, r.Area.Y, r.Area.X, true, grid.Snap(r.Area.Y, r.Area.X).RadiusMeters,
                null, r.UserId, null, null))).ToList();
    }

    private static async Task<List<Candidate>> CareRequestsAsync(
        UzuDbContext db, HomeAreaGrid grid, PlaceQuery query, CancellationToken cancellationToken)
    {
        var point = query.Point;
        var radius = query.RadiusMeters;
        var now = query.Now;
        var hidden = BlockQueries.HiddenUserIds(db, query.ViewerId);
        var careKinds = query.CareKinds?.ToList();
        var rows = await db.CareRequests.VisibleTo(db, query.ViewerId).AsNoTracking()
            .Where(r => careKinds == null || careKinds.Contains(r.Kind))
            .Where(r => r.IsPublished
                && r.Status == CareRequestStatus.Open
                && r.StartsAt > now
                && r.Area != null
                && r.Area.IsWithinDistance(point, radius)
                && r.CreatedById != null
                && r.CreatedBy!.Status == UserStatus.Active
                && !hidden.Contains(r.CreatedById.Value))
            .Select(r => new
            {
                r.Id,
                r.Kind,
                CreatorName = r.CreatedBy!.DisplayName,
                r.AreaLabel,
                Area = r.Area!,
                Distance = r.Area!.Distance(point),
            })
            .OrderBy(r => r.Distance).ThenBy(r => r.Id)
            .Take(query.Limit)
            .ToListAsync(cancellationToken);
        return rows.Select(r => new Candidate(
            r.Distance,
            new PlaceResponse(
                PlaceKind.CareRequest,
                r.Id,
                NotificationTexts.CareRequestPlaceTitle(r.Kind),
                string.IsNullOrEmpty(r.AreaLabel) ? r.CreatorName : $"{r.CreatorName} · {r.AreaLabel}",
                r.Area.Y,
                r.Area.X,
                true,
                grid.Snap(r.Area.Y, r.Area.X).RadiusMeters,
                null,
                null,
                null,
                r.Id))).ToList();
    }

    private static async Task<List<Candidate>> OrganizationsAsync(
        UzuDbContext db, PlaceQuery query, List<OrganizationKind> kinds, CancellationToken cancellationToken)
    {
        var point = query.Point;
        var radius = query.RadiusMeters;
        var rows = await db.Organizations.AsNoTracking()
            .Where(o => o.Status == OrganizationStatus.Approved
                && kinds.Contains(o.Kind)
                && o.Location != null
                && o.Location.IsWithinDistance(point, radius))
            .Select(o => new
            {
                o.Id,
                o.Name,
                o.Kind,
                o.City,
                o.AddressLabel,
                Location = o.Location!,
                Distance = o.Location!.Distance(point),
            })
            .OrderBy(o => o.Distance).ThenBy(o => o.Id)
            .Take(query.Limit)
            .ToListAsync(cancellationToken);
        return rows.Select(o => new Candidate(
            o.Distance,
            new PlaceResponse(
                PlaceKindOf(o.Kind), o.Id, o.Name, o.City ?? o.AddressLabel, o.Location.Y, o.Location.X, false, null,
                null, null, o.Id, null))).ToList();
    }

    /// <summary>The thumbnail of the first photo (page order) of each organisation of the page, none for the other kinds.</summary>
    private static async Task<List<PlaceResponse>> WithPhotosAsync(UzuDbContext db, List<PlaceResponse> page, CancellationToken cancellationToken)
    {
        var organizationIds = page.Where(p => p.OrganizationId is not null).Select(p => p.OrganizationId!.Value).ToList();
        if (organizationIds.Count == 0)
        {
            return page;
        }

        // At most ten photos per page of an organisation; a removed photo has left the page.
        var photos = (await db.Photos.AsNoTracking()
                .Where(p => p.OrganizationId != null && organizationIds.Contains(p.OrganizationId.Value) && p.RemovedAt == null)
                .OrderBy(p => p.Position).ThenBy(p => p.Id)
                .Select(p => new { OrganizationId = p.OrganizationId!.Value, p.ThumbnailFileName })
                .ToListAsync(cancellationToken))
            .GroupBy(p => p.OrganizationId)
            .ToDictionary(g => g.Key, g => PhotoUrls.Of(g.First().ThumbnailFileName));
        return page.Select(p => p.OrganizationId is { } id && photos.TryGetValue(id, out var url) ? p with { PhotoUrl = url } : p).ToList();
    }

    /// <summary>The kinds of organisation behind the requested kinds: <c>Club</c> covers clubs and educators.</summary>
    private static List<OrganizationKind> OrganizationKindsOf(IReadOnlySet<PlaceKind> kinds)
    {
        var result = new List<OrganizationKind>();
        if (kinds.Contains(PlaceKind.Club))
        {
            result.AddRange([OrganizationKind.Club, OrganizationKind.Educator]);
        }

        if (kinds.Contains(PlaceKind.Kennel))
        {
            result.Add(OrganizationKind.Kennel);
        }

        if (kinds.Contains(PlaceKind.Professional))
        {
            result.Add(OrganizationKind.OtherProfessional);
        }

        return result;
    }

    private static PlaceKind PlaceKindOf(OrganizationKind kind) => kind switch
    {
        OrganizationKind.Kennel => PlaceKind.Kennel,
        OrganizationKind.OtherProfessional => PlaceKind.Professional,
        _ => PlaceKind.Club,
    };
}
