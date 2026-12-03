using System.ComponentModel.DataAnnotations;
using System.Security.Claims;
using Uzu.Api.Common;
using Uzu.Api.Features.Dogs;
using Uzu.Api.Features.Users;
using Uzu.Api.Features.Walks;
using Uzu.Api.Infrastructure.Persistence;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.Extensions.Options;

namespace Uzu.Api.Features.Places;

/// <summary><c>GET /places</c> (V2 spec §4.14, ADR 0054): the pins of the unified map other than walks, computed by <see cref="PlaceQueries"/>.</summary>
public static class PlaceEndpoints
{
    public const double DefaultRadiusKm = 15;
    public const double MaxRadiusKm = 100;
    public const int DefaultLimit = 50;
    public const int MaxLimit = 200;

    public static IEndpointRouteBuilder MapPlaceEndpoints(this IEndpointRouteBuilder routes)
    {
        routes.MapGroup("").WithTags("Places")
            .MapGet("/places", GetPlaces)
            .WithName("getPlaces")
            .WithSummary("The pins of the map other than walks (available carers, kennels, other professionals, clubs and educators, open care requests), nearest first. The point is lat and lng when given (both or neither; never stored), otherwise the default point. A carer and a care request are the centre of a grid cell with approximate = true and radiusMeters (draw a circle, never an address pin); an organisation is an exact point. kinds: comma-separated or repeated values, all by default. size: the size of the reader's dog (Small, Medium, Large), keeps only the carers who accept it; organisations and care requests are not affected. careKinds: comma-separated or repeated care kinds (OneOffWalk, DayCare, OvernightCare), keeps only the carers who offer at least one of them and the care requests of one of them; organisations are not affected. Walks stay on GET /walks.")
            .ProducesValidationProblem();
        return routes;
    }

    private static async Task<Results<Ok<List<PlaceResponse>>, ProblemHttpResult>> GetPlaces(
        ClaimsPrincipal principal,
        UzuDbContext db,
        HomeAreaGrid grid,
        IOptions<MapOptions> mapOptions,
        TimeProvider timeProvider,
        CancellationToken cancellationToken,
        [Range(-90d, 90d)] double? lat = null,
        [Range(-180d, 180d)] double? lng = null,
        [Range(0d, MaxRadiusKm, MinimumIsExclusive = true)] double radiusKm = DefaultRadiusKm,
        string[]? kinds = null,
        DogSize? size = null,
        string[]? careKinds = null,
        [Range(1, MaxLimit)] int limit = DefaultLimit)
    {
        // Both or neither; the message never echoes the value (spec §1, §4.2).
        if ((lat is null) != (lng is null))
        {
            return Problems.Validation(lat is null ? nameof(lat) : nameof(lng), "Send both lat and lng, or neither.");
        }

        if (!TryParseKinds(kinds, out var wanted))
        {
            return Problems.Validation(nameof(kinds), "Unknown kind: use Carer, Kennel, Professional, Club or CareRequest.");
        }

        if (!TryParseCareKinds(careKinds, out var wantedCareKinds))
        {
            return Problems.Validation(nameof(careKinds), "Unknown care kind: use OneOffWalk, DayCare or OvernightCare.");
        }

        // The reader's point is used for this request only: never stored, never logged.
        var point = lat is { } latitude && lng is { } longitude
            ? Walk.CreatePoint(latitude, longitude)
            : Walk.CreatePoint(mapOptions.Value.DefaultLatitude, mapOptions.Value.DefaultLongitude);
        var query = new PlaceQuery(principal.GetUserId(), point, radiusKm * 1000, wanted, limit, timeProvider.GetUtcNow(), size, wantedCareKinds);
        return TypedResults.Ok(await PlaceQueries.SearchAsync(db, grid, query, cancellationToken));
    }

    /// <summary>
    /// The care kinds asked for, written like <c>kinds</c> (commas and/or repeated, ignoring case, names only). Null when none is
    /// given: no filter. False when a value is not a care kind.
    /// </summary>
    private static bool TryParseCareKinds(string[]? values, out IReadOnlySet<CareKind>? careKinds)
    {
        var result = new HashSet<CareKind>();
        foreach (var token in (values ?? []).SelectMany(v => v.Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries)))
        {
            if (!Enum.TryParse<CareKind>(token, ignoreCase: true, out var kind) || !Enum.IsDefined(kind) || char.IsDigit(token[0]))
            {
                careKinds = null;
                return false;
            }

            result.Add(kind);
        }

        careKinds = result.Count == 0 ? null : result;
        return true;
    }

    /// <summary>
    /// The kinds asked for: values separated by commas and/or repeated (<c>kinds=Carer,Kennel</c>, <c>kinds=Carer&amp;kinds=Kennel</c>),
    /// matched ignoring case; every kind when none is given. False when a value is not a kind.
    /// </summary>
    private static bool TryParseKinds(string[]? values, out IReadOnlySet<PlaceKind> kinds)
    {
        var result = new HashSet<PlaceKind>();
        foreach (var token in (values ?? []).SelectMany(v => v.Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries)))
        {
            // Enum.TryParse also accepts numbers: only names count.
            if (!Enum.TryParse<PlaceKind>(token, ignoreCase: true, out var kind) || !Enum.IsDefined(kind) || char.IsDigit(token[0]))
            {
                kinds = result;
                return false;
            }

            result.Add(kind);
        }

        kinds = result.Count == 0 ? Enum.GetValues<PlaceKind>().ToHashSet() : result;
        return true;
    }
}
