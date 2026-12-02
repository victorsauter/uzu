using System.ComponentModel.DataAnnotations;
using System.Security.Claims;
using Uzu.Api.Common;
using Uzu.Api.Features.Walks;
using Uzu.Api.Infrastructure.Persistence;
using Microsoft.AspNetCore.Http.HttpResults;

namespace Uzu.Api.Features.Search;

/// <summary><c>GET /search</c> (V2 spec §4.17, ADR 0057): organisations and members by text, computed by <see cref="SearchQueries"/>.</summary>
public static class SearchEndpoints
{
    public const int MinQueryLength = 2;
    public const int MaxQueryLength = 50;
    public const int DefaultLimit = 10;
    public const int MaxLimit = 20;

    public static IEndpointRouteBuilder MapSearchEndpoints(this IEndpointRouteBuilder routes)
    {
        routes.MapGroup("").WithTags("Search")
            .MapGet("/search", GetSearch)
            .WithName("search")
            .WithSummary("Searches organisations (name or city, approved ones only, nearest first when lat and lng are sent, else by name) and members (display name or the name of a dog they own, friends first, then mutual friends). q: 2 to 50 characters once trimmed, matched without regard to case or accents, never as a pattern. lat and lng: both or neither, only used to order and measure organisations; never stored. limit: per section, 1 to 20 (10 by default). A member carries no position, area, distance or e-mail.")
            .ProducesValidationProblem();
        return routes;
    }

    private static async Task<Results<Ok<SearchResponse>, ProblemHttpResult>> GetSearch(
        ClaimsPrincipal principal,
        UzuDbContext db,
        CancellationToken cancellationToken,
        string? q = null,
        [Range(-90d, 90d)] double? lat = null,
        [Range(-180d, 180d)] double? lng = null,
        [Range(1, MaxLimit)] int limit = DefaultLimit)
    {
        var text = q?.Trim();
        if (text is null || text.Length < MinQueryLength || text.Length > MaxQueryLength)
        {
            return Problems.Validation(nameof(q), $"Send between {MinQueryLength} and {MaxQueryLength} characters.");
        }

        // Both or neither; the message never echoes the value (spec §1, §4.2).
        if ((lat is null) != (lng is null))
        {
            return Problems.Validation(lat is null ? nameof(lat) : nameof(lng), "Send both lat and lng, or neither.");
        }

        // The reader's point is used for this request only: never stored, never logged.
        var point = lat is { } latitude && lng is { } longitude ? Walk.CreatePoint(latitude, longitude) : null;
        return TypedResults.Ok(await SearchQueries.SearchAsync(db, principal.GetUserId(), text, point, limit, cancellationToken));
    }
}
