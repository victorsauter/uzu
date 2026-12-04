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
        routes.MapGroup("").WithTags("Feed")
            .MapPost("/feed/visit", VisitFeed)
            .WithName("visitFeed")
            .WithSummary("Record a visit to the feed: answers the number of Souvenir and NewWalk cards that appeared in your feed (filter All, the reader's point as in GET /feed) since your previous visit, your own items left out, then sets the visit to now. Above Feed:NewCountCap (20), newCount is the cap and capped is true. The first visit answers 0. lat and lng: both or neither, never stored.")
            .ProducesValidationProblem()
            .ProducesProblem(StatusCodes.Status400BadRequest)
            .ProducesProblem(StatusCodes.Status403Forbidden);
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
    /// <c>POST /feed/visit</c> (feed greeting): counts against the previous visit, then moves it to now. The account row
    /// is locked (<c>FOR NO KEY UPDATE</c>, like the other writes on the account row) from the read of the previous visit
    /// to the commit, so two visits at once are serialised: the second counts from the first one's instant.
    /// </summary>
    private static async Task<Results<Ok<FeedVisitResponse>, ProblemHttpResult>> VisitFeed(
        FeedVisitRequest request,
        ClaimsPrincipal principal,
        UzuDbContext db,
        IOptions<FeedOptions> feedOptions,
        IOptions<MapOptions> mapOptions,
        TimeProvider timeProvider,
        CancellationToken cancellationToken)
    {
        // Both or neither, as GET /feed; the message never echoes the value (spec §1, §4.2).
        if ((request.Lat is null) != (request.Lng is null))
        {
            var missing = request.Lat is null ? "lat" : "lng";
            return Problems.Validation(missing, "Send both lat and lng, or neither.");
        }

        var viewerId = principal.GetUserId();
        var now = timeProvider.GetUtcNow();
        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
        var account = (await db.Users.FromSql($"SELECT * FROM users WHERE id = {viewerId} FOR NO KEY UPDATE")
                .AsNoTracking()
                .Select(u => new { u.FeedSeenAt, u.HomeArea })
                .ToListAsync(cancellationToken))
            .SingleOrDefault();
        if (account is null)
        {
            return Problems.Unauthorized(ErrorCodes.Unauthenticated, "The account no longer exists.");
        }

        var options = feedOptions.Value;
        var count = 0;
        if (account.FeedSeenAt is { } since)
        {
            var point = ReaderPoint(account.HomeArea, request.Lat, request.Lng, mapOptions.Value);
            count = await FeedQueries.NewCountAsync(db, viewerId, point, since, now, options, options.NewCountCap, cancellationToken);
        }

        await db.Users.Where(u => u.Id == viewerId)
            .ExecuteUpdateAsync(set => set.SetProperty(u => u.FeedSeenAt, now), cancellationToken);
        await transaction.CommitAsync(cancellationToken);
        var capped = count > options.NewCountCap;
        return TypedResults.Ok(new FeedVisitResponse(capped ? options.NewCountCap : count, capped));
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
        return ReaderPoint(area, lat, lng, map);
    }

    /// <summary>The reader's point from the received position, otherwise the reader's area, otherwise the default point.</summary>
    private static Point ReaderPoint(Point? area, double? lat, double? lng, MapOptions map)
    {
        if (lat is { } latitude && lng is { } longitude)
        {
            return Walk.CreatePoint(latitude, longitude);
        }

        return area is not null
            ? Walk.CreatePoint(area.Y, area.X)
            : Walk.CreatePoint(map.DefaultLatitude, map.DefaultLongitude);
    }
}
