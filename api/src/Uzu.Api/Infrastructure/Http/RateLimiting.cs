using System.Globalization;
using System.Net;
using System.Net.Sockets;
using System.Threading.RateLimiting;
using Uzu.Api.Common;
using Uzu.Api.Features.Photos;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.Extensions.Options;

namespace Uzu.Api.Infrastructure.Http;

/// <summary>One fixed-window limit: <see cref="PermitLimit"/> requests per <see cref="Window"/>.</summary>
public sealed class RateLimit
{
    public int PermitLimit { get; set; }

    public TimeSpan Window { get; set; }
}

/// <summary>Request rate limits (<c>RateLimiting</c> section, ADR 0031). Counters are kept in memory, per instance.</summary>
public sealed class RateLimitingOptions
{
    public const string SectionName = "RateLimiting";

    public bool Enabled { get; set; } = true;

    /// <summary><c>/api/v1/auth/*</c>, per client IP address (IPv6: per /64): sign-in calls Apple and Google.</summary>
    public RateLimit Auth { get; set; } = new() { PermitLimit = 60, Window = TimeSpan.FromMinutes(1) };

    /// <summary>Every write (POST, PUT, PATCH, DELETE) outside <c>/auth</c>, per user (per IP address when anonymous).</summary>
    public RateLimit Writes { get; set; } = new() { PermitLimit = 60, Window = TimeSpan.FromMinutes(1) };

    /// <summary>
    /// Writes that notify other people or fill the disk, and routes that take a dog invitation token
    /// (<see cref="RateLimiting.SensitiveEndpoints"/>), per user, on top of <see cref="Writes"/>.
    /// </summary>
    public RateLimit SensitiveWrites { get; set; } = new() { PermitLimit = 30, Window = TimeSpan.FromMinutes(10) };

    /// <summary>
    /// The anonymous calendar feed (<c>GET /calendar/{token}.ics</c>, ADR 0059), per client address (IPv6: per /64). Calendar
    /// apps poll every few minutes to every few hours, from several devices of a household behind one address, so the
    /// limit is generous; it only has to make trying addresses at random pointless (the secret is 128 bits anyway).
    /// </summary>
    public RateLimit CalendarFeed { get; set; } = new() { PermitLimit = 300, Window = TimeSpan.FromMinutes(10) };

    // The three limits below only stop bulk copying and loops: a person using the app must never meet them, so each is
    // several times the busiest minute the mobile app can produce. Estimated from its code, not measured: review them if
    // the app starts to poll faster, to debounce less or to load more photos.

    /// <summary>
    /// Every GET of a signed-in user, <c>/health</c> and photo files excepted, search included. The busiest minute is about 150
    /// requests: about 15 at launch, 30 to 40 stops of a map being moved (walks and places, after a 400 ms pause),
    /// a dozen details opened at about 5 requests each, 4 polls of an open thread. Moving the map without a break
    /// would reach 300 at the very most (one pair of requests per 400 ms pause).
    /// </summary>
    public RateLimit Reads { get; set; } = new() { PermitLimit = 600, Window = TimeSpan.FromMinutes(1) };

    /// <summary>
    /// <c>GET /search</c>, per user, on top of <see cref="Reads"/>. The app searches as the person types, after a 300 ms
    /// pause: a slow typist sends one request per letter, so four or five names in a minute make about 40 requests.
    /// The pause itself caps one device at 200.
    /// </summary>
    public RateLimit Search { get; set; } = new() { PermitLimit = 180, Window = TimeSpan.FromMinutes(1) };

    /// <summary>
    /// Photo files (<c>/photos/{fileName}</c>), per client address (IPv6: per /64). They are requested without a token. A person
    /// scrolling a feed never seen before loads about 50 photos per page of 20 cards (140 if every card were a souvenir
    /// of six photos), so about 250 in a busy minute; each is then cached on the device for a year. The address is shared by a household, a club on one Wi-Fi, a mobile
    /// carrier, and by everyone when the proxy is not declared (hosted demo): room for about ten such people at once.
    /// </summary>
    public RateLimit Photos { get; set; } = new() { PermitLimit = 3000, Window = TimeSpan.FromMinutes(1) };

    /// <summary>Every limit with its configuration name: the one list the validation and the refusal go through.</summary>
    internal IReadOnlyList<(string Name, RateLimit Limit)> All() =>
    [
        (nameof(Auth), Auth),
        (nameof(Writes), Writes),
        (nameof(SensitiveWrites), SensitiveWrites),
        (nameof(CalendarFeed), CalendarFeed),
        (nameof(Reads), Reads),
        (nameof(Search), Search),
        (nameof(Photos), Photos),
    ];
}

public static class RateLimiting
{
    /// <summary>
    /// Endpoint names (operation ids) of the sensitive requests: registrations, messages, membership
    /// requests, friend requests and acceptances, reports, and what an organisation asks of the administrators or they answer
    /// (creation, new validation, change request) notify other people; photos fill the disk; devices are stored per user; dog invitations hand out a token, and the
    /// routes taking a token (reading included) are limited so that tokens cannot be tried in bulk (ADR 0042). Matched by
    /// name so that feature files stay free of rate limiting concerns.
    /// </summary>
    public static readonly IReadOnlySet<string> SensitiveEndpoints = new HashSet<string>(StringComparer.Ordinal)
    {
        "createRegistrations",
        "postMessage",
        "requestMembership",
        "createReport",
        "adminRemoveReportContent",
        "uploadMyPhoto",
        "uploadDogPhoto",
        "uploadDraftPhoto",
        "registerDevice",
        "createDogInvitation",
        "getDogInvitation",
        "acceptDogInvitation",
        "handOverDogPrimaryOwner",
        "sendFriendRequest",
        "acceptFriendRequest",
        "createSouvenir",
        "createComment",
        "pawSouvenir",
        "createCareRequest",
        "applyToCareRequest",
        "createCareReview",
        "startDirectConversation",
        "postConversationMessage",
        "addOrganizationPhoto",
        "createOrganization",
        "resubmitOrganization",
        "createOrganizationChangeRequest",
        "adminApproveOrganization",
        "adminRejectOrganization",
        "adminAcceptOrganizationChangeRequest",
        "adminDeclineOrganizationChangeRequest",
        "enableCalendarFeed",
        "resetCalendarFeed",
        "disableCalendarFeed",
    };

    /// <summary>Endpoint name of <c>GET /search</c>; a test checks that it exists, like the sensitive ones.</summary>
    internal const string SearchEndpointName = "search";

    /// <summary>Endpoint name of <c>GET /health</c>, never limited: the host polls it.</summary>
    internal const string HealthEndpointName = "getHealth";

    private const string AuthPathPrefix = "/api/v1/auth";

    public static IServiceCollection AddUzuRateLimiting(this IServiceCollection services)
    {
        services.AddOptions<RateLimitingOptions>().BindConfiguration(RateLimitingOptions.SectionName).ValidateOnStart();
        services.AddSingleton<IValidateOptions<RateLimitingOptions>, RateLimitingOptionsValidator>();
        services.AddRateLimiter(_ => { });
        services.AddOptions<RateLimiterOptions>().Configure<IOptions<RateLimitingOptions>>((limiter, rateLimitOptions) =>
        {
            var limits = rateLimitOptions.Value;
            limiter.RejectionStatusCode = StatusCodes.Status429TooManyRequests;
            limiter.OnRejected = (context, _) => RejectAsync(context, limits);
            if (!limits.Enabled)
            {
                return;
            }

            // A request needs a permit from every limiter that applies to it, asked in this order. The general limit on reads
            // comes last: a read refused by a stricter limit does not use it up.
            limiter.GlobalLimiter = PartitionedRateLimiter.CreateChained(
                PartitionedRateLimiter.Create<HttpContext, string>(context =>
                    IsAuth(context.Request) ? Fixed("auth:" + ClientAddress(context), limits.Auth) : NoLimit),
                PartitionedRateLimiter.Create<HttpContext, string>(context =>
                    IsWrite(context.Request) && !IsAuth(context.Request) ? Fixed("write:" + Caller(context), limits.Writes) : NoLimit),
                PartitionedRateLimiter.Create<HttpContext, string>(context =>
                    IsSensitive(context) ? Fixed("sensitive:" + Caller(context), limits.SensitiveWrites) : NoLimit),
                PartitionedRateLimiter.Create<HttpContext, string>(context =>
                    IsCalendarFeed(context) ? Fixed("calendar:" + ClientAddress(context), limits.CalendarFeed) : NoLimit),
                PartitionedRateLimiter.Create<HttpContext, string>(context =>
                    IsPhotoFile(context.Request) ? Fixed("photo:" + ClientAddress(context), limits.Photos) : NoLimit),
                PartitionedRateLimiter.Create<HttpContext, string>(context =>
                    IsNamed(context, SearchEndpointName) ? Fixed("search:" + Caller(context), limits.Search) : NoLimit),
                PartitionedRateLimiter.Create<HttpContext, string>(context =>
                    IsSignedInRead(context) ? Fixed("read:" + Caller(context), limits.Reads) : NoLimit));
        });
        return services;
    }

    private static readonly RateLimitPartition<string> NoLimit = RateLimitPartition.GetNoLimiter("none");

    private static RateLimitPartition<string> Fixed(string key, RateLimit limit) =>
        RateLimitPartition.GetFixedWindowLimiter(key, _ => new FixedWindowRateLimiterOptions
        {
            PermitLimit = limit.PermitLimit,
            Window = limit.Window,
            QueueLimit = 0,
            AutoReplenishment = true,
        });

    private static bool IsAuth(HttpRequest request) =>
        request.Path.StartsWithSegments(AuthPathPrefix, StringComparison.OrdinalIgnoreCase);

    private static bool IsWrite(HttpRequest request) =>
        HttpMethods.IsPost(request.Method) || HttpMethods.IsPut(request.Method)
        || HttpMethods.IsPatch(request.Method) || HttpMethods.IsDelete(request.Method);

    /// <summary>Listed in <see cref="SensitiveEndpoints"/>, whatever the method (a token lookup is a read).</summary>
    private static bool IsSensitive(HttpContext context) =>
        EndpointName(context) is { } name && SensitiveEndpoints.Contains(name);

    /// <summary>The anonymous calendar feed, recognised by its endpoint name like the sensitive requests.</summary>
    private static bool IsCalendarFeed(HttpContext context) =>
        IsNamed(context, Features.Calendar.CalendarFeedEndpoints.FeedEndpointName);

    /// <summary>A photo file, recognised by its path: the route is outside the API description and has no name.</summary>
    private static bool IsPhotoFile(HttpRequest request) =>
        request.Path.StartsWithSegments(PhotoUrls.RoutePrefix, StringComparison.OrdinalIgnoreCase);

    /// <summary>
    /// A GET with a valid access token. Without one, the few anonymous routes have their own limit or none
    /// (<c>/health</c>) and every other answers 401 without reading anything.
    /// </summary>
    private static bool IsSignedInRead(HttpContext context) =>
        HttpMethods.IsGet(context.Request.Method)
        && context.User.TryGetUserId() is not null
        && !IsPhotoFile(context.Request)
        && !IsNamed(context, HealthEndpointName);

    private static bool IsNamed(HttpContext context, string endpointName) => EndpointName(context) == endpointName;

    private static string? EndpointName(HttpContext context) =>
        context.GetEndpoint()?.Metadata.GetMetadata<IEndpointNameMetadata>()?.EndpointName;

    /// <summary>The signed-in user (authentication runs first), or the client address.</summary>
    private static string Caller(HttpContext context) =>
        context.User.TryGetUserId() is { } userId ? "user:" + userId.ToString("N") : "ip:" + ClientAddress(context);

    /// <summary>
    /// The client address, as restored by the forwarded headers middleware from trusted proxies only.
    /// IPv6 clients are grouped by /64, the block usually given to one subscriber.
    /// </summary>
    internal static string ClientAddress(HttpContext context)
    {
        var address = context.Connection.RemoteIpAddress;
        if (address is null)
        {
            return "unknown";
        }

        if (address.IsIPv4MappedToIPv6)
        {
            address = address.MapToIPv4();
        }

        if (address.AddressFamily == AddressFamily.InterNetworkV6)
        {
            var bytes = address.GetAddressBytes();
            Array.Clear(bytes, 8, 8);
            return new IPAddress(bytes) + "/64";
        }

        return address.ToString();
    }

    /// <summary>429 <c>rate_limit.exceeded</c> problem with a <c>Retry-After</c> header in seconds.</summary>
    private static async ValueTask RejectAsync(OnRejectedContext context, RateLimitingOptions limits)
    {
        var retryAfter = context.Lease.TryGetMetadata(MetadataName.RetryAfter, out var value) && value > TimeSpan.Zero
            ? value
            : limits.All().Max(l => l.Limit.Window);
        var seconds = Math.Max(1, (int)Math.Ceiling(retryAfter.TotalSeconds));
        var http = context.HttpContext;
        http.Response.Headers.RetryAfter = seconds.ToString(CultureInfo.InvariantCulture);
        await Problems.Create(
                StatusCodes.Status429TooManyRequests,
                ErrorCodes.RateLimitExceeded,
                "Too many requests.",
                $"Retry in {seconds} seconds.")
            .ExecuteAsync(http);
    }

    private sealed class RateLimitingOptionsValidator : IValidateOptions<RateLimitingOptions>
    {
        public ValidateOptionsResult Validate(string? name, RateLimitingOptions options)
        {
            var failures = options.All()
                .Where(l => l.Limit.PermitLimit < 1 || l.Limit.Window <= TimeSpan.Zero)
                .Select(l => $"RateLimiting:{l.Name} needs a PermitLimit of at least 1 and a positive Window.")
                .ToList();
            return failures.Count == 0 ? ValidateOptionsResult.Success : ValidateOptionsResult.Fail(failures);
        }
    }
}
