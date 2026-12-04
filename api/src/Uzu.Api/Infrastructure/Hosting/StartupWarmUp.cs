using System.Diagnostics;
using System.Security.Claims;
using Uzu.Api.Common;
using Uzu.Api.Features.Conversations;
using Uzu.Api.Features.Feed;
using Uzu.Api.Features.Places;
using Uzu.Api.Features.Search;
using Uzu.Api.Features.Users;
using Uzu.Api.Features.Walks;
using Uzu.Api.Infrastructure.Auth;
using Uzu.Api.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;
using Npgsql;

namespace Uzu.Api.Infrastructure.Hosting;

/// <summary>
/// The warm-up after a start (<c>Startup:WarmUp</c> section). On the free host the first call of each route is 2 to 10 times
/// slower than the next ones (EF Core compiles the query, the JIT compiles the code, the first database connection is
/// opened): the feed took 5.6 s on its first call. The warm-up pays that cost before the first user does.
/// </summary>
public sealed class StartupWarmUpOptions
{
    public const string SectionName = "Startup:WarmUp";

    /// <summary>
    /// Runs the warm-up in the background after the application has started. On in the hosted Demo and in Production,
    /// off elsewhere (Development restarts all the time, the tests start many hosts).
    /// </summary>
    public bool Enabled { get; set; }

    /// <summary>Longest time the whole warm-up may take; what is not done by then is skipped.</summary>
    public TimeSpan Budget { get; set; } = TimeSpan.FromSeconds(20);
}

/// <summary>One harmless run of a hot query, in a scope of its own (its own database context).</summary>
public sealed record WarmUpStep(string Name, Func<IServiceProvider, CancellationToken, Task> Run);

/// <summary>
/// Runs once, in the background, after the application has started (<see cref="IHostApplicationLifetime.ApplicationStarted"/>:
/// the port is already listening and readiness does not wait for it): opens the connections of the pool, then runs every
/// <see cref="WarmUpStep"/> one after the other. Never fails the application: an exception of a step is logged as a warning and
/// the next step runs; the whole warm-up is cut after <see cref="StartupWarmUpOptions.Budget"/> and at shutdown. Off unless
/// <c>Startup:WarmUp:Enabled</c> is true.
/// </summary>
public sealed partial class StartupWarmUpService(
    IOptions<StartupWarmUpOptions> options,
    IEnumerable<WarmUpStep> steps,
    IServiceScopeFactory scopeFactory,
    IConfiguration configuration,
    IHostApplicationLifetime lifetime,
    ILogger<StartupWarmUpService> logger) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        var settings = options.Value;
        if (!settings.Enabled || BuildContext.IsOpenApiGeneration)
        {
            return;
        }

        try
        {
            // After the start: the port is listening, so the warm-up never delays what Render waits for.
            await WaitAsync(lifetime.ApplicationStarted, stoppingToken);
            using var budget = CancellationTokenSource.CreateLinkedTokenSource(stoppingToken);
            budget.CancelAfter(settings.Budget);
            await RunAsync(budget.Token, stoppingToken);
        }
        catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
        {
            // Shutting down.
        }
        catch (Exception e)
        {
            // Nothing here may take the application down.
            LogFailed(e);
        }
    }

    private static async Task WaitAsync(CancellationToken started, CancellationToken stopping)
    {
        var tcs = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
        await using var onStarted = started.Register(() => tcs.TrySetResult());
        await using var onStopping = stopping.Register(() => tcs.TrySetCanceled(stopping));
        await tcs.Task;
    }

    private async Task RunAsync(CancellationToken budget, CancellationToken stopping)
    {
        var stopwatch = Stopwatch.StartNew();
        var done = 0;
        var failed = 0;

        await OpenConnectionsAsync(budget);
        foreach (var step in steps)
        {
            if (budget.IsCancellationRequested)
            {
                break;
            }

            var stepWatch = Stopwatch.StartNew();
            try
            {
                await using var scope = scopeFactory.CreateAsyncScope();
                await step.Run(scope.ServiceProvider, budget);
                done++;
                LogStep(step.Name, stepWatch.ElapsedMilliseconds);
            }
            catch (OperationCanceledException) when (stopping.IsCancellationRequested)
            {
                return;
            }
            catch (Exception e)
            {
                failed++;
                LogStepFailed(e, step.Name, stepWatch.ElapsedMilliseconds);
            }
        }

        if (budget.IsCancellationRequested)
        {
            LogBudgetExceeded(options.Value.Budget.TotalSeconds, done, failed);
        }
        else
        {
            LogDone(done, failed, stopwatch.ElapsedMilliseconds);
        }
    }

    /// <summary>
    /// Opens the connections the pool is meant to keep (<c>Minimum Pool Size</c> of the connection string, at least one) at
    /// the same time, then gives them back: the first requests find them open instead of waiting for the TLS and
    /// authentication round trips of a new connection.
    /// </summary>
    private async Task OpenConnectionsAsync(CancellationToken budget)
    {
        var scopes = new List<AsyncServiceScope>();
        try
        {
            var count = MinimumPoolSize(configuration.GetConnectionString(PersistenceSetup.ConnectionStringName));
            var opening = new List<Task>();
            for (var i = 0; i < count; i++)
            {
                var scope = scopeFactory.CreateAsyncScope();
                scopes.Add(scope);
                var db = scope.ServiceProvider.GetRequiredService<UzuDbContext>();
                opening.Add(db.Database.GetDbConnection().OpenAsync(budget));
            }

            await Task.WhenAll(opening);
            LogConnections(count);
        }
        catch (Exception e) when (e is not OperationCanceledException || !budget.IsCancellationRequested)
        {
            LogConnectionsFailed(e);
        }
        catch (OperationCanceledException)
        {
            // Budget used up: the steps are skipped by the caller.
        }
        finally
        {
            foreach (var scope in scopes)
            {
                await scope.DisposeAsync();
            }
        }
    }

    internal static int MinimumPoolSize(string? connectionString)
    {
        try
        {
            return Math.Max(1, new NpgsqlConnectionStringBuilder(connectionString).MinPoolSize);
        }
        catch (ArgumentException)
        {
            return 1;
        }
    }

    [LoggerMessage(Level = LogLevel.Information, Message = "Warm-up: {Count} database connections opened")]
    private partial void LogConnections(int count);

    [LoggerMessage(Level = LogLevel.Warning, Message = "Warm-up: the database connections could not be opened")]
    private partial void LogConnectionsFailed(Exception exception);

    [LoggerMessage(Level = LogLevel.Information, Message = "Warm-up: {Step} done in {ElapsedMs} ms")]
    private partial void LogStep(string step, long elapsedMs);

    [LoggerMessage(Level = LogLevel.Warning, Message = "Warm-up: {Step} failed after {ElapsedMs} ms, skipped")]
    private partial void LogStepFailed(Exception exception, string step, long elapsedMs);

    [LoggerMessage(Level = LogLevel.Warning, Message = "Warm-up: stopped after the budget of {BudgetSeconds} s, {Done} steps done, {Failed} failed")]
    private partial void LogBudgetExceeded(double budgetSeconds, int done, int failed);

    [LoggerMessage(Level = LogLevel.Information, Message = "Warm-up: {Done} steps done, {Failed} failed, in {ElapsedMs} ms")]
    private partial void LogDone(int done, int failed, long elapsedMs);

    [LoggerMessage(Level = LogLevel.Warning, Message = "Warm-up: stopped by an unexpected error")]
    private partial void LogFailed(Exception exception);
}

public static class StartupWarmUp
{
    public static IServiceCollection AddUzuStartupWarmUp(this IServiceCollection services)
    {
        services.AddOptions<StartupWarmUpOptions>()
            .BindConfiguration(StartupWarmUpOptions.SectionName)
            .Validate(o => o.Budget > TimeSpan.Zero, "Startup:WarmUp:Budget must be positive.");
        foreach (var step in HotQueries())
        {
            services.AddSingleton(step);
        }

        services.AddSingleton<StartupWarmUpService>();
        services.AddHostedService(provider => provider.GetRequiredService<StartupWarmUpService>());
        return services;
    }

    /// <summary>
    /// The hot read queries of the app, each run once for an account and a position that do not exist, so that EF Core
    /// compiles them: they find nothing, change nothing, and take the same code path as a real call. A viewer that does not
    /// exist is never written for (the conversations of a walk are created only for walks the viewer belongs to).
    /// </summary>
    private static IEnumerable<WarmUpStep> HotQueries()
    {
        yield return new("account status", (services, ct) =>
        {
            var db = services.GetRequiredService<UzuDbContext>();
            return AccountStatusCache.LoadAsync(db, Guid.NewGuid(), DateOnly.FromDateTime(DateTime.UtcNow), ct).AsTask();
        });
        yield return new("me", async (services, ct) =>
            await UserEndpoints.GetMe(
                Viewer(), services.GetRequiredService<UzuDbContext>(), services.GetRequiredService<IOptions<AdminOptions>>(),
                services.GetRequiredService<HomeAreaGrid>(), ct));
        yield return new("walk search", async (services, ct) =>
        {
            var map = services.GetRequiredService<IOptions<MapOptions>>().Value;
            await WalkEndpoints.SearchWalks(
                Viewer(), services.GetRequiredService<UzuDbContext>(), services.GetRequiredService<TimeProvider>(), ct,
                map.DefaultLatitude, map.DefaultLongitude);
        });
        yield return new("feed", async (services, ct) =>
        {
            var db = services.GetRequiredService<UzuDbContext>();
            var options = services.GetRequiredService<IOptions<FeedOptions>>().Value;
            var point = DefaultPoint(services);
            var now = services.GetRequiredService<TimeProvider>().GetUtcNow();
            foreach (var filter in Enum.GetValues<FeedFilter>())
            {
                await FeedQueries.PageAsync(db, new FeedQuery(Guid.NewGuid(), point, filter, null, 20, now), options, ct);
            }
        });
        yield return new("places", async (services, ct) =>
        {
            var query = new PlaceQuery(
                Guid.NewGuid(), DefaultPoint(services), 20_000, new HashSet<PlaceKind>(Enum.GetValues<PlaceKind>()), 50,
                services.GetRequiredService<TimeProvider>().GetUtcNow());
            await PlaceQueries.SearchAsync(
                services.GetRequiredService<UzuDbContext>(), services.GetRequiredService<HomeAreaGrid>(), query, ct);
        });
        yield return new("search", async (services, ct) =>
        {
            var db = services.GetRequiredService<UzuDbContext>();
            await SearchQueries.SearchAsync(db, Guid.NewGuid(), "ab", DefaultPoint(services), 20, ct);
            await SearchQueries.SearchAsync(db, Guid.NewGuid(), "ab", null, 20, ct);
        });
        yield return new("inbox", async (services, ct) =>
        {
            var db = services.GetRequiredService<UzuDbContext>();
            var time = services.GetRequiredService<TimeProvider>();
            await ConversationEndpoints.ListMyConversations(Viewer(), db, time, ct);
            await InboxQueries.UnreadCountsAsync(db, Guid.NewGuid(), time.GetUtcNow(), ct);
        });
    }

    private static NetTopologySuite.Geometries.Point DefaultPoint(IServiceProvider services)
    {
        var map = services.GetRequiredService<IOptions<MapOptions>>().Value;
        return Walk.CreatePoint(map.DefaultLatitude, map.DefaultLongitude);
    }

    /// <summary>A signed-in viewer (a <c>sub</c> claim) whose account does not exist.</summary>
    private static ClaimsPrincipal Viewer() =>
        new(new ClaimsIdentity([new Claim("sub", Guid.NewGuid().ToString())], "warm-up"));
}
