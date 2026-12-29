using System.Text.Json.Serialization;
using Uzu.Api.Common;
using Uzu.Api.Features.Admin;
using Uzu.Api.Features.Auth;
using Uzu.Api.Features.DemoData;
using Uzu.Api.Features.Blocks;
using Uzu.Api.Features.Calendar;
using Uzu.Api.Features.Care;
using Uzu.Api.Features.Conversations;
using Uzu.Api.Features.Dogs;
using Uzu.Api.Features.Feed;
using Uzu.Api.Features.Friends;
using Uzu.Api.Features.Health;
using Uzu.Api.Features.Messages;
using Uzu.Api.Features.Notifications;
using Uzu.Api.Features.Organizations;
using Uzu.Api.Features.Photos;
using Uzu.Api.Features.Places;
using Uzu.Api.Features.Reports;
using Uzu.Api.Features.Search;
using Uzu.Api.Features.Souvenirs;
using Uzu.Api.Features.Users;
using Uzu.Api.Features.Walks;
using Uzu.Api.Infrastructure.Auth;
using Uzu.Api.Infrastructure.Caching;
using Uzu.Api.Infrastructure.Hosting;
using Uzu.Api.Infrastructure.Http;
using Uzu.Api.Infrastructure.Jobs;
using Uzu.Api.Infrastructure.Persistence;
using Uzu.Api.Infrastructure.Push;
using Uzu.Api.Infrastructure.Storage;
using Microsoft.Extensions.Options;

var builder = WebApplication.CreateBuilder(args);

// The hosting layer logs "Request starting ... GET /api/v1/calendar/{token}.ics" and wraps every request in a logging scope
// with RequestPath: both carry the secret of a calendar feed, in the path, and cannot be redacted. Turning the category off
// (None, not Warning: the scope is only created when the category is enabled) keeps the path out of every log line a
// provider can enrich with scopes, whatever the configuration says (ADR 0059). Errors are logged by the exception handler.
builder.Logging.AddFilter("Microsoft.AspNetCore.Hosting.Diagnostics", LogLevel.None);

builder.Services.ConfigureHttpJsonOptions(options =>
{
    // Web defaults (camelCase) + enums as strings (names only, never integers) + numbers as JSON numbers only.
    options.SerializerOptions.Converters.Add(new JsonStringEnumConverter(allowIntegerValues: false));
    options.SerializerOptions.NumberHandling = JsonNumberHandling.Strict;
    // No U+0000 in any string: PostgreSQL cannot store it.
    options.SerializerOptions.Converters.Add(new NoNulStringConverter());
});
builder.Services.AddUzuProblemDetails();
builder.Services.AddValidation();
builder.Services.AddUzuOpenApi();
builder.Services.AddSingleton(TimeProvider.System);

// Hardening (ADR 0031): deployment checks, proxy headers, HSTS, body size, rate limits.
builder.Services.AddUzuStartupChecks();
builder.Services.AddUzuHttpHardening();
builder.Services.AddUzuRateLimiting();
builder.Services.AddUzuRequestTiming();
// Warms up the hot queries and the connection pool in the background after the start (Startup:WarmUp, Demo and Production).
builder.Services.AddUzuStartupWarmUp();

builder.Services.AddUzuCaching();
builder.Services.AddUzuPersistence();
builder.Services.AddUzuAuth();
// The account check of every authenticated request reads the status from this cache (60 s, removed on every change).
builder.Services.AddSingleton<AccountStatusCache>();
builder.Services.AddUzuPhotoStorage();
builder.Services.AddUzuPhotoProcessing();
builder.Services.AddUzuHomeArea();
builder.Services.AddUzuFriends();
builder.Services.AddUzuFeed();
builder.Services.AddUzuCalendarFeed();

builder.Services.AddUzuPush();

// Feature services.
builder.Services.AddScoped<SessionService>();
builder.Services.AddScoped<IdentityHolds>();
builder.Services.AddScoped<AccountDeletion>();
builder.Services.AddScoped<AccountSuspension>();

// Demo data, development only (DemoData:Enabled, refused in Production, ADR 0027).
builder.Services.AddUzuDemoData();

// Reports tell the administration through an interface: a log line and a push to the administrators (ADR 0036).
builder.Services.AddScoped<IReportNotifier, AdminReportNotifier>();

// Reportable content (spec §4.3): one registration per kind of ReportContentKind.
builder.Services.AddSingleton<IReportableContent, MessageReportableContent>();
builder.Services.AddSingleton<IReportableContent, PhotoReportableContent>();
builder.Services.AddSingleton<IReportableContent, FriendRequestReportableContent>();
builder.Services.AddSingleton<IReportableContent, SouvenirReportableContent>();
builder.Services.AddSingleton<IReportableContent, CommentReportableContent>();
builder.Services.AddSingleton<IReportableContent, CareRequestReportableContent>();
builder.Services.AddSingleton<IReportableContent, CareReviewReportableContent>();
builder.Services.AddSingleton<ReportableContentRegistry>();

// Notifications: in-process queue read by a background dispatcher (ADR 0019).
builder.Services.AddSingleton<NotificationQueue>();
builder.Services.AddScoped<NotificationService>();
builder.Services.AddHostedService<NotificationDispatcher>();

// Scheduled jobs: plain services run by a periodic loop (BackgroundJobs:Enabled, BackgroundJobs:Interval).
builder.Services.AddScoped<WalkReminderJob>();
builder.Services.AddScoped<WalkSeriesJob>();
builder.Services.AddScoped<RefreshTokenPurgeJob>();
builder.Services.AddScoped<IdentityHoldPurgeJob>();
builder.Services.AddScoped<DraftPhotoPurgeJob>();
builder.Services.AddScoped<RemovedContentPurgeJob>();
builder.Services.AddScoped<CoverFileErasureJob>();
builder.Services.AddScoped<CareJob>();
builder.Services.AddScoped<PhotoVariantBackfillJob>();
builder.Services.AddSingleton<PhotoBackfillState>();
builder.Services.AddOptions<PhotoBackfillOptions>()
    .BindConfiguration(PhotoBackfillOptions.SectionName)
    .PostConfigure(o =>
    {
        o.PhotosPerRun = Math.Clamp(o.PhotosPerRun, 1, 1000);
        o.Pause = o.Pause < TimeSpan.Zero ? TimeSpan.Zero : o.Pause;
    })
    .ValidateOnStart();
builder.Services.AddOptions<BackgroundJobsOptions>().BindConfiguration(BackgroundJobsOptions.SectionName);
builder.Services.AddHostedService<BackgroundJobsService>();

var app = builder.Build();

app.UseUzuHttpHardening();
app.UseExceptionHandler();
// Server time per request (Diagnostics:RequestTiming): covers authentication, the account check and the endpoint.
app.UseUzuRequestTiming();
app.UseStatusCodePages();
app.UseUzuRequestBodyLimit();
app.UseAuthentication();
// After authentication (limits per user) and before the account lookup of AccountStatusMiddleware.
app.UseRateLimiter();
app.UseAuthorization();
app.UseMiddleware<AccountStatusMiddleware>();

if (app.Environment.IsDevelopment())
{
    // Live document at /openapi/v1.json; the committed api/openapi.json is generated at build time.
    app.MapOpenApi().AllowAnonymous();
}

// Enum query parameters take member names only, date ones an explicit offset, and none holds U+0000, like in bodies.
var api = app.MapGroup("/api/v1")
    .RequireNoNulQueryValues().RequireDefinedEnumQueryValues().RequireExplicitOffsetDateQueryValues();
api.MapHealthEndpoints();

// Development routes exist only where the environment allows them and their option is on (ADR 0031); everywhere
// else they are not declared and answer 404 like any unknown route, whatever the body or the caller.
// openapi.json is generated in Development, where both are on.
var devTools = app.Environment.AllowsDevTools();
var mapDevSignIn = BuildContext.IsOpenApiGeneration || devTools && app.Services.GetRequiredService<IOptions<AuthOptions>>().Value.AllowDevLogin;
var mapDemoData = BuildContext.IsOpenApiGeneration || devTools && app.Services.GetRequiredService<IOptions<DemoDataOptions>>().Value.Enabled;
api.MapAuthEndpoints(mapDevSignIn);
if (mapDemoData)
{
    api.MapDemoDataEndpoints();
}

// The calendar feed is read by calendar apps, which have no access token: the secret is in its address (ADR 0059).
api.MapCalendarFeedFile();

// Everything else requires a valid access token (fallback authorization policy).
var authenticated = api.MapGroup("").ProducesProblem(StatusCodes.Status401Unauthorized);
authenticated.MapUserEndpoints();
authenticated.MapHomeAreaEndpoints();
authenticated.MapCarerProfileEndpoints();
authenticated.MapDogEndpoints();
authenticated.MapDogInvitationEndpoints();
authenticated.MapPhotoEndpoints();
authenticated.MapWalkEndpoints();
authenticated.MapRegistrationEndpoints();
authenticated.MapMessageEndpoints();
authenticated.MapConversationEndpoints();
authenticated.MapNotificationEndpoints();
authenticated.MapOrganizationEndpoints();
authenticated.MapOrganizationChangeRequestEndpoints();
authenticated.MapMembershipEndpoints();
authenticated.MapBlockEndpoints();
authenticated.MapFriendEndpoints();
authenticated.MapSouvenirEndpoints();
authenticated.MapReactionEndpoints();
authenticated.MapCommentEndpoints();
authenticated.MapFeedEndpoints();
authenticated.MapPlaceEndpoints();
authenticated.MapSearchEndpoints();
authenticated.MapCareRequestEndpoints();
authenticated.MapCareApplicationEndpoints();
authenticated.MapCareEndpoints();
authenticated.MapCareReviewEndpoints();
authenticated.MapCalendarFeedEndpoints();
authenticated.MapReportEndpoints();
authenticated.MapAdminEndpoints();

app.MapPhotoFiles();

// Migrations at startup in Development and in the hosted Demo (ADR 0043: the free host has no pre-deploy step);
// elsewhere the migration bundle runs at each deployment (ADR 0038).
if ((app.Environment.IsDevelopment() || app.Environment.IsEnvironment(UzuEnvironments.Demo)) && !BuildContext.IsOpenApiGeneration)
{
    // Reads the deployment checks first (they otherwise run when the host starts, after this): an empty connection
    // string is then reported by name instead of as a null argument of the migration.
    _ = app.Services.GetRequiredService<IOptions<StartupChecksOptions>>().Value;
    await app.MigrateDatabaseAsync();
}

await app.RunAsync();
