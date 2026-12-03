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
/// <see cref="PlaceQuery.Limit"/>, merged in memory by distance (then kind, then id) and cut to the limit. The families come
/// in one database command (<c>UNION ALL</c>), with the thumbnail of each organisation.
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
        // Care requests first: the columns of a UNION take the type of its first query, and the care kind is stored as
        // text. Without care requests the column is null in every row.
        var families = new List<IQueryable<PlaceRow>>();
        if (query.Kinds.Contains(PlaceKind.CareRequest))
        {
            families.Add(CareRequests(db, query));
        }

        if (query.Kinds.Contains(PlaceKind.Carer))
        {
            families.Add(Carers(db, query));
        }

        var organizationKinds = OrganizationKindsOf(query.Kinds);
        if (organizationKinds.Count > 0)
        {
            families.Add(Organizations(db, query, organizationKinds));
        }

        if (families.Count == 0)
        {
            return [];
        }

        var rows = await families.Skip(1).Aggregate(families[0], (all, family) => all.Concat(family)).ToListAsync(cancellationToken);

        // The merge stays in memory: ties on the distance (pins sharing a cell centre) are ordered by kind, then by id as
        // .NET orders Guids, which is not PostgreSQL's order.
        return rows
            .Select(r => new Candidate(r.Distance, ToPlace(grid, r)))
            .OrderBy(c => c.Distance).ThenBy(c => c.Place.Kind).ThenBy(c => c.Place.Id)
            .Take(query.Limit)
            .Select(c => c.Place)
            .ToList();
    }

    /// <summary>A pin and its distance to the reader's point, in metres, only used to order the merge.</summary>
    private readonly record struct Candidate(double Distance, PlaceResponse Place);

    private static IQueryable<PlaceRow> Carers(UzuDbContext db, PlaceQuery query)
    {
        var point = query.Point;
        var radius = query.RadiusMeters;
        var viewerId = query.ViewerId;
        var hidden = BlockQueries.HiddenUserIds(db, viewerId);
        var size = query.Size;
        var careKinds = query.CareKinds?.ToList();
        return db.CarerProfiles
            .Where(p => size == null || p.AcceptedSizes.Contains(size.Value))
            .Where(p => careKinds == null || p.CareKinds.Any(k => careKinds.Contains(k)))
            .Where(p => p.IsAvailable
                && p.ShowOnMap
                && p.UserId != viewerId
                && p.User.Status == UserStatus.Active
                && p.User.HomeArea != null
                && p.User.HomeArea.IsWithinDistance(point, radius)
                && !hidden.Contains(p.UserId))
            .Select(p => new PlaceRow
            {
                Kind = CarerKind,
                Id = p.UserId,
                Distance = p.User.HomeArea!.Distance(point),
                Location = p.User.HomeArea!,
                Name = p.User.DisplayName,
                Label = p.User.HomeAreaLabel,
                AddressLabel = null,
                CareKind = null,
                Thumbnail = null,
                SmallThumbnail = null,
                Placeholder = null,
            })
            .OrderBy(r => r.Distance).ThenBy(r => r.Id)
            .Take(query.Limit);
    }

    private static IQueryable<PlaceRow> CareRequests(UzuDbContext db, PlaceQuery query)
    {
        var point = query.Point;
        var radius = query.RadiusMeters;
        var now = query.Now;
        var hidden = BlockQueries.HiddenUserIds(db, query.ViewerId);
        var careKinds = query.CareKinds?.ToList();
        return db.CareRequests.VisibleTo(db, query.ViewerId)
            .Where(r => careKinds == null || careKinds.Contains(r.Kind))
            .Where(r => r.IsPublished
                && r.Status == CareRequestStatus.Open
                && r.StartsAt > now
                && r.Area != null
                && r.Area.IsWithinDistance(point, radius)
                && r.CreatedById != null
                && r.CreatedBy!.Status == UserStatus.Active
                && !hidden.Contains(r.CreatedById.Value))
            .Select(r => new PlaceRow
            {
                Kind = CareRequestKind,
                Id = r.Id,
                Distance = r.Area!.Distance(point),
                Location = r.Area!,
                Name = r.CreatedBy!.DisplayName,
                Label = r.AreaLabel,
                AddressLabel = null,
                CareKind = r.Kind,
                Thumbnail = null,
                SmallThumbnail = null,
                Placeholder = null,
            })
            .OrderBy(r => r.Distance).ThenBy(r => r.Id)
            .Take(query.Limit);
    }

    private static IQueryable<PlaceRow> Organizations(UzuDbContext db, PlaceQuery query, List<OrganizationKind> kinds)
    {
        var point = query.Point;
        var radius = query.RadiusMeters;
        return db.Organizations
            .Where(o => o.Status == OrganizationStatus.Approved
                && kinds.Contains(o.Kind)
                && o.Location != null
                && o.Location.IsWithinDistance(point, radius))
            .Select(o => new PlaceRow
            {
                // Club also covers educators (see OrganizationKindsOf).
                Kind = o.Kind == OrganizationKind.Kennel ? KennelKind
                    : o.Kind == OrganizationKind.OtherProfessional ? ProfessionalKind
                    : ClubKind,
                Id = o.Id,
                Distance = o.Location!.Distance(point),
                Location = o.Location!,
                Name = o.Name,
                Label = o.City,
                AddressLabel = o.AddressLabel,
                CareKind = null,

                // The first photo of the page (at most ten); a removed photo has left the page.
                Thumbnail = db.Photos
                    .Where(p => p.OrganizationId == o.Id && p.RemovedAt == null)
                    .OrderBy(p => p.Position).ThenBy(p => p.Id)
                    .Select(p => p.ThumbnailFileName)
                    .FirstOrDefault(),
                SmallThumbnail = db.Photos
                    .Where(p => p.OrganizationId == o.Id && p.RemovedAt == null)
                    .OrderBy(p => p.Position).ThenBy(p => p.Id)
                    .Select(p => p.SmallThumbnailFileName)
                    .FirstOrDefault(),
                Placeholder = db.Photos
                    .Where(p => p.OrganizationId == o.Id && p.RemovedAt == null)
                    .OrderBy(p => p.Position).ThenBy(p => p.Id)
                    .Select(p => p.Placeholder)
                    .FirstOrDefault(),
            })
            .OrderBy(r => r.Distance).ThenBy(r => r.Id)
            .Take(query.Limit);
    }

    private static PlaceResponse ToPlace(HomeAreaGrid grid, PlaceRow r) => (PlaceKind)r.Kind switch
    {
        PlaceKind.Carer => new PlaceResponse(
            PlaceKind.Carer, r.Id, r.Name!, r.Label, r.Location.Y, r.Location.X, true, grid.Snap(r.Location.Y, r.Location.X).RadiusMeters,
            null, r.Id, null, null, null, null),
        PlaceKind.CareRequest => new PlaceResponse(
            PlaceKind.CareRequest,
            r.Id,
            NotificationTexts.CareRequestPlaceTitle(r.CareKind!.Value),
            string.IsNullOrEmpty(r.Label) ? r.Name : $"{r.Name} · {r.Label}",
            r.Location.Y,
            r.Location.X,
            true,
            grid.Snap(r.Location.Y, r.Location.X).RadiusMeters,
            null,
            null,
            null,
            r.Id,
            null,
            null),
        var kind => new PlaceResponse(
            kind, r.Id, r.Name!, r.Label ?? r.AddressLabel, r.Location.Y, r.Location.X, false, null,
            PhotoUrls.For(r.Thumbnail), null, r.Id, null, PhotoUrls.For(r.SmallThumbnail), r.Placeholder),
    };

    private const int CarerKind = (int)PlaceKind.Carer;
    private const int KennelKind = (int)PlaceKind.Kennel;
    private const int ProfessionalKind = (int)PlaceKind.Professional;
    private const int ClubKind = (int)PlaceKind.Club;
    private const int CareRequestKind = (int)PlaceKind.CareRequest;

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
}

/// <summary>
/// A pin candidate as the database returns it: one flat shape for the three families, so that they come in one
/// <c>UNION ALL</c>; the columns of the other families are null.
/// </summary>
internal sealed class PlaceRow
{
    /// <summary>The <see cref="PlaceKind"/> value of the pin.</summary>
    public int Kind { get; init; }

    public Guid Id { get; init; }

    /// <summary>Distance to the reader's point, in metres, only used to order the merge.</summary>
    public double Distance { get; init; }

    /// <summary>The cell centre of a carer or a care request, the point of an organisation.</summary>
    public required Point Location { get; init; }

    /// <summary>The carer's name, the name of a care request's creator, the name of an organisation.</summary>
    public string? Name { get; init; }

    /// <summary>The carer's commune, the commune copied on a care request, the city of an organisation.</summary>
    public string? Label { get; init; }

    public string? AddressLabel { get; init; }

    public CareKind? CareKind { get; init; }

    /// <summary>The thumbnail of the first photo of an organisation, if any.</summary>
    public string? Thumbnail { get; init; }

    /// <summary>The small thumbnail of that photo, if any.</summary>
    public string? SmallThumbnail { get; init; }

    /// <summary>The placeholder of that photo, if any.</summary>
    public string? Placeholder { get; init; }
}
