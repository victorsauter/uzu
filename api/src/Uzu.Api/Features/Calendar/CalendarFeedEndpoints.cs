using System.Security.Claims;
using System.Text;
using Uzu.Api.Common;
using Uzu.Api.Features.Users;
using Uzu.Api.Infrastructure.Persistence;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;
using Microsoft.Net.Http.Headers;

namespace Uzu.Api.Features.Calendar;

/// <summary>Calendar feed settings (<c>Calendar</c> section). Nothing is required.</summary>
public sealed class CalendarOptions
{
    public const string SectionName = "Calendar";

    /// <summary>
    /// Public address of the API for the feed URL, for example <c>https://api.example.com</c> (no query, no fragment). When
    /// empty, the address is derived from the request: <c>https</c> and the <c>Host</c> header (checked by
    /// <c>AllowedHosts</c>), except for a local host, where the request's scheme is kept.
    /// </summary>
    public string? PublicBaseUrl { get; set; }
}

/// <summary>
/// The personal calendar feed (V2 spec §4.18, ADR 0059): a member turns it on, off or rotates its secret address, and
/// their phone's calendar app subscribes to <c>GET /calendar/{token}.ics</c>, which needs no access token.
/// </summary>
public static class CalendarFeedEndpoints
{
    public const string FeedRoute = "/calendar/{token}.ics";

    /// <summary>Endpoint name of the anonymous feed: the rate limiter and the log filter recognise it by this name.</summary>
    public const string FeedEndpointName = "getCalendarFeedFile";

    private const string NotFoundBody =
        """{"type":"https://tools.ietf.org/html/rfc9110#section-15.5.5","title":"Not Found","status":404,"code":"calendar_feed.not_found"}""";

    public static IServiceCollection AddUzuCalendarFeed(this IServiceCollection services)
    {
        services.AddOptions<CalendarOptions>().BindConfiguration(CalendarOptions.SectionName).ValidateOnStart();
        services.AddSingleton<IValidateOptions<CalendarOptions>, CalendarOptionsValidator>();
        services.AddSingleton<CalendarFeedTokens>();
        services.AddScoped<CalendarFeedBuilder>();
        return services;
    }

    /// <summary>The routes of the signed-in member's own feed settings.</summary>
    public static IEndpointRouteBuilder MapCalendarFeedEndpoints(this IEndpointRouteBuilder routes)
    {
        var group = routes.MapGroup("/calendar-feed").WithTags("Calendar");

        group.MapGet("", GetFeed)
            .WithName("getCalendarFeed")
            .WithSummary("The signed-in member's calendar feed: whether it is on and, when it is, its secret address (https and webcal), shown again without rotating it.");

        group.MapPost("", EnableFeed)
            .WithName("enableCalendarFeed")
            .WithSummary("Turn the calendar feed on. Idempotent: a feed that is already on is returned unchanged.");

        group.MapPost("/reset", ResetFeed)
            .WithName("resetCalendarFeed")
            .WithSummary("Replace the secret address of the calendar feed: the old one stops working at once. 409 calendar_feed.not_enabled when the feed is off.")
            .ProducesProblem(StatusCodes.Status409Conflict);

        group.MapDelete("", DisableFeed)
            .WithName("disableCalendarFeed")
            .WithSummary("Turn the calendar feed off: its address stops working at once. Idempotent.");

        return routes;
    }

    /// <summary>The anonymous feed read by calendar apps. Declared outside the authenticated group.</summary>
    public static IEndpointRouteBuilder MapCalendarFeedFile(this IEndpointRouteBuilder routes)
    {
        routes.MapGet(FeedRoute, GetFeedFile)
            .WithName(FeedEndpointName)
            .WithTags("Calendar")
            .WithSummary("The iCalendar feed of a member (text/calendar), at the secret address returned by GET /calendar-feed: their walks and cares. No access token. 304 on a matching If-None-Match; 404, always the same, for an unknown, rotated or disabled address, a malformed one, and a deleted or suspended account.")
            .Produces(StatusCodes.Status200OK, contentType: "text/calendar")
            .Produces(StatusCodes.Status304NotModified)
            .Produces(StatusCodes.Status404NotFound)
            .AllowAnonymous();
        return routes;
    }

    private static async Task<Ok<CalendarFeedResponse>> GetFeed(
        ClaimsPrincipal principal, UzuDbContext db, CalendarFeedTokens tokens, IOptions<CalendarOptions> options, HttpContext http, CancellationToken cancellationToken)
    {
        var userId = principal.GetUserId();
        return TypedResults.Ok(await ReadAsync(db, userId, tokens, options.Value, http, cancellationToken));
    }

    private static async Task<Ok<CalendarFeedResponse>> EnableFeed(
        ClaimsPrincipal principal, UzuDbContext db, CalendarFeedTokens tokens, IOptions<CalendarOptions> options, TimeProvider timeProvider, HttpContext http, CancellationToken cancellationToken)
    {
        var userId = principal.GetUserId();

        // One conditional statement: two requests at once enable the feed once, and the second returns the first's address.
        var now = timeProvider.GetUtcNow();
        var feedId = CalendarFeedTokens.NewFeedId();
        await db.Users.Where(u => u.Id == userId && u.CalendarFeedId == null)
            .ExecuteUpdateAsync(set => set
                .SetProperty(u => u.CalendarFeedId, feedId)
                .SetProperty(u => u.CalendarFeedCreatedAt, now), cancellationToken);
        return TypedResults.Ok(await ReadAsync(db, userId, tokens, options.Value, http, cancellationToken));
    }

    private static async Task<Results<Ok<CalendarFeedResponse>, ProblemHttpResult>> ResetFeed(
        ClaimsPrincipal principal, UzuDbContext db, CalendarFeedTokens tokens, IOptions<CalendarOptions> options, TimeProvider timeProvider, HttpContext http, CancellationToken cancellationToken)
    {
        var userId = principal.GetUserId();
        var now = timeProvider.GetUtcNow();
        var feedId = CalendarFeedTokens.NewFeedId();
        var changed = await db.Users.Where(u => u.Id == userId && u.CalendarFeedId != null)
            .ExecuteUpdateAsync(set => set
                .SetProperty(u => u.CalendarFeedId, feedId)
                .SetProperty(u => u.CalendarFeedCreatedAt, now), cancellationToken);
        return changed == 0
            ? Problems.Conflict(ErrorCodes.CalendarFeedNotEnabled, "The calendar feed is not enabled.")
            : TypedResults.Ok(await ReadAsync(db, userId, tokens, options.Value, http, cancellationToken));
    }

    private static async Task<NoContent> DisableFeed(ClaimsPrincipal principal, UzuDbContext db, CancellationToken cancellationToken)
    {
        var userId = principal.GetUserId();
        await db.Users.Where(u => u.Id == userId && u.CalendarFeedId != null)
            .ExecuteUpdateAsync(set => set
                .SetProperty(u => u.CalendarFeedId, (Guid?)null)
                .SetProperty(u => u.CalendarFeedCreatedAt, (DateTimeOffset?)null), cancellationToken);
        return TypedResults.NoContent();
    }

    private static async Task<IResult> GetFeedFile(
        string token,
        HttpContext http,
        UzuDbContext db,
        CalendarFeedTokens tokens,
        CalendarFeedBuilder builder,
        CancellationToken cancellationToken)
    {
        // Every refusal is the same response. The identifier is looked up whatever the MAC says (when the token has the right
        // shape), and the MAC is compared in constant time, so that the time taken tells nothing about which part was wrong.
        Guid? userId = null;
        var parsed = CalendarFeedTokens.TrySplit(token, out var feedId, out var mac);
        if (parsed)
        {
            userId = await db.Users
                .Where(u => u.CalendarFeedId == feedId && u.Status == UserStatus.Active)
                .Select(u => (Guid?)u.Id)
                .SingleOrDefaultAsync(cancellationToken);
        }

        var authentic = tokens.IsAuthentic(parsed ? feedId : Guid.Empty, parsed ? mac : new byte[16]);
        if (!parsed || userId is null || !authentic)
        {
            return NotFound();
        }

        var (body, etag) = await builder.BuildAsync(userId.Value, cancellationToken);
        var response = http.Response;
        response.Headers.CacheControl = "private, no-store";
        response.Headers["X-Robots-Tag"] = "noindex, nofollow";
        response.Headers["Referrer-Policy"] = "no-referrer";
        response.Headers.ContentDisposition = "inline; filename=\"uzu.ics\"";
        response.Headers.ETag = etag;

        if (MatchesIfNoneMatch(http.Request, etag))
        {
            return Results.StatusCode(StatusCodes.Status304NotModified);
        }

        return Results.Text(body, "text/calendar; charset=utf-8", new UTF8Encoding(false));
    }

    /// <summary>The same 404 for every refusal: same status, same headers, same body.</summary>
    private static IResult NotFound() =>
        Results.Text(NotFoundBody, "application/problem+json", new UTF8Encoding(false), StatusCodes.Status404NotFound);

    private static bool MatchesIfNoneMatch(HttpRequest request, string etag)
    {
        var header = request.GetTypedHeaders().IfNoneMatch;
        if (header.Count == 0)
        {
            return false;
        }

        var current = new EntityTagHeaderValue(etag);
        return header.Any(candidate => candidate.Equals(EntityTagHeaderValue.Any) || candidate.Compare(current, useStrongComparison: false));
    }

    private static async Task<CalendarFeedResponse> ReadAsync(
        UzuDbContext db, Guid userId, CalendarFeedTokens tokens, CalendarOptions options, HttpContext http, CancellationToken cancellationToken)
    {
        var feed = await db.Users.AsNoTracking().Where(u => u.Id == userId)
            .Select(u => new { u.CalendarFeedId, u.CalendarFeedCreatedAt })
            .SingleOrDefaultAsync(cancellationToken);
        if (feed?.CalendarFeedId is not { } feedId)
        {
            return new CalendarFeedResponse(false, null, null, null);
        }

        var url = $"{BaseAddress(options, http.Request)}/api/v1/calendar/{tokens.Create(feedId)}.ics";
        const string webcal = "webcal://";
        var schemeEnd = url.IndexOf("://", StringComparison.Ordinal) + 3;
        return new CalendarFeedResponse(true, url, webcal + url[schemeEnd..], feed.CalendarFeedCreatedAt);
    }

    /// <summary>
    /// Public origin of the API: the configured <see cref="CalendarOptions.PublicBaseUrl"/>, otherwise the request's host
    /// (after forwarded headers, <c>AllowedHosts</c> having checked it) with <c>https</c>, except on a local host
    /// (<c>localhost</c>, a loopback address, <c>*.localhost</c>) where the scheme of the request is kept.
    /// </summary>
    internal static string BaseAddress(CalendarOptions options, HttpRequest request)
    {
        if (!string.IsNullOrWhiteSpace(options.PublicBaseUrl))
        {
            return options.PublicBaseUrl.TrimEnd('/');
        }

        var host = request.Host;
        var name = host.Host;
        var local = name.Equals("localhost", StringComparison.OrdinalIgnoreCase)
            || name.EndsWith(".localhost", StringComparison.OrdinalIgnoreCase)
            || (System.Net.IPAddress.TryParse(name.Trim('[', ']'), out var address) && System.Net.IPAddress.IsLoopback(address));
        return $"{(local ? request.Scheme : "https")}://{host}{request.PathBase}";
    }

    private sealed class CalendarOptionsValidator : IValidateOptions<CalendarOptions>
    {
        public ValidateOptionsResult Validate(string? name, CalendarOptions options)
        {
            if (string.IsNullOrWhiteSpace(options.PublicBaseUrl))
            {
                return ValidateOptionsResult.Success;
            }

            return Uri.TryCreate(options.PublicBaseUrl, UriKind.Absolute, out var uri)
                && uri.Scheme is "http" or "https"
                && string.IsNullOrEmpty(uri.Query) && string.IsNullOrEmpty(uri.Fragment)
                    ? ValidateOptionsResult.Success
                    : ValidateOptionsResult.Fail("Calendar:PublicBaseUrl must be an absolute http or https address without query or fragment.");
        }
    }
}
