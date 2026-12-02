using System.ComponentModel.DataAnnotations;
using System.Security.Claims;
using Uzu.Api.Common;
using Uzu.Api.Features.Users;
using Uzu.Api.Features.Walks;
using Uzu.Api.Infrastructure.Persistence;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;
using NetTopologySuite.Geometries;

namespace Uzu.Api.Features.Feed;

/// <summary><c>GET /feed</c> (V2 spec §4.8, ADR 0051): the news feed, computed on read by <see cref="FeedQueries"/>.</summary>
public static class FeedEndpoints
{
    public const int DefaultLimit = 20;
    public const int MaxLimit = 50;

    public static IEndpointRouteBuilder MapFeedEndpoints(this IEndpointRouteBuilder routes)
    {
        routes.MapGroup("").WithTags("Feed")
            .MapGet("/feed", GetFeed)
            .WithName("getFeed")
            .WithSummary("The news feed, newest first (opaque cursor: send 'next' back as 'before'). The reader's point is lat and lng when given (both or neither; never stored), otherwise the centre of your area, otherwise the default point. Filter All (default), Nearby or Friends; automatic cards only with All and Nearby.")
            .ProducesValidationProblem()
            .ProducesProblem(StatusCodes.Status400BadRequest);
        return routes;
    }

    private static async Task<Results<Ok<FeedPageResponse>, ProblemHttpResult>> GetFeed(
        ClaimsPrincipal principal,
        UzuDbContext db,
        IOptions<FeedOptions> feedOptions,
        IOptions<MapOptions> mapOptions,
        TimeProvider timeProvider,
        CancellationToken cancellationToken,
        [Range(-90d, 90d)] double? lat = null,
        [Range(-180d, 180d)] double? lng = null,
        FeedFilter filter = FeedFilter.All,
        string? before = null,
        [Range(1, MaxLimit)] int limit = DefaultLimit)
    {
        // Both or neither; the message never echoes the value (spec §1, §4.2).
        if ((lat is null) != (lng is null))
        {
            var missing = lat is null ? nameof(lat) : nameof(lng);
            return Problems.Validation(missing, "Send both lat and lng, or neither.");
        }

        FeedKey? cursor = null;
        if (before is not null)
        {
            if (!FeedCursor.TryDecode(before, out var key))
            {
                return PageCursor.Invalid();
            }

            cursor = key;
        }

        var viewerId = principal.GetUserId();
        var point = await ReaderPointAsync(db, viewerId, lat, lng, mapOptions.Value, cancellationToken);
        var query = new FeedQuery(viewerId, point, filter, cursor, limit, timeProvider.GetUtcNow());
        return TypedResults.Ok(await FeedQueries.PageAsync(db, query, feedOptions.Value, cancellationToken));
    }

    /// <summary>
    /// The reader's point (spec §4.8): the received position, used for this request only; otherwise the centre of the
    /// reader's area (already a cell centre); otherwise <c>Map:DefaultLatitude</c>, <c>Map:DefaultLongitude</c>.
    /// </summary>
    private static async Task<Point> ReaderPointAsync(
        UzuDbContext db, Guid viewerId, double? lat, double? lng, MapOptions map, CancellationToken cancellationToken)
    {
        if (lat is { } latitude && lng is { } longitude)
        {
            return Walk.CreatePoint(latitude, longitude);
        }

        var area = await db.Users.AsNoTracking()
            .Where(u => u.Id == viewerId)
            .Select(u => u.HomeArea)
            .SingleOrDefaultAsync(cancellationToken);
        return area is not null
            ? Walk.CreatePoint(area.Y, area.X)
            : Walk.CreatePoint(map.DefaultLatitude, map.DefaultLongitude);
    }
}
