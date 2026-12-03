using System.Collections.Concurrent;
using System.Net;
using Uzu.Api.Infrastructure.Hosting;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Microsoft.Extensions.Logging;

namespace Uzu.Api.Tests.Infrastructure;

/// <summary>
/// The warm-up after a start (<c>Startup:WarmUp</c>): runs once in the background after the application has started, never
/// fails the application, respects its option and its time budget, and stops at shutdown.
/// </summary>
public sealed class StartupWarmUpTests(ApiFixture fixture) : ApiTestBase(fixture)
{
    private static readonly TimeSpan Wait = TimeSpan.FromSeconds(30);

    private sealed record Entry(string Category, LogLevel Level, string Message);

    private sealed class RecordingLoggerProvider : ILoggerProvider
    {
        public ConcurrentQueue<Entry> Entries { get; } = new();

        public ILogger CreateLogger(string categoryName) => new RecordingLogger(this, categoryName);

        public void Dispose()
        {
        }

        private sealed class RecordingLogger(RecordingLoggerProvider owner, string category) : ILogger
        {
            public IDisposable? BeginScope<TState>(TState state) where TState : notnull => null;

            public bool IsEnabled(LogLevel logLevel) => true;

            public void Log<TState>(LogLevel logLevel, EventId eventId, TState state, Exception? exception, Func<TState, Exception?, string> formatter) =>
                owner.Entries.Enqueue(new Entry(category, logLevel, formatter(state, exception)));
        }
    }

    private UzuApiFactory Host(
        bool enabled, RecordingLoggerProvider logs, IEnumerable<WarmUpStep>? steps, string budget = "00:00:20") =>
        new(
            Fixture.ConnectionString,
            new Dictionary<string, string?>
            {
                ["Startup:WarmUp:Enabled"] = enabled ? "true" : "false",
                ["Startup:WarmUp:Budget"] = budget,
            },
            configureServices: services =>
            {
                services.AddLogging(logging => logging.AddProvider(logs));
                if (steps is not null)
                {
                    services.RemoveAll<WarmUpStep>();
                    foreach (var step in steps)
                    {
                        services.AddSingleton(step);
                    }
                }
            });

    private static Task RunningAsync(UzuApiFactory host)
    {
        // Starting the server fires ApplicationStarted; the service is a hosted service of the host.
        using var client = host.CreateClient();
        return host.Services.GetRequiredService<StartupWarmUpService>().ExecuteTask!;
    }

    private static IEnumerable<Entry> WarmUpLogs(RecordingLoggerProvider logs) =>
        logs.Entries.Where(e => e.Category == typeof(StartupWarmUpService).FullName);

    [Fact]
    public async Task It_is_off_unless_the_option_is_on()
    {
        var logs = new RecordingLoggerProvider();
        var ran = 0;
        await using var host = Host(false, logs, [new WarmUpStep("count", (_, _) =>
        {
            Interlocked.Increment(ref ran);
            return Task.CompletedTask;
        })]);

        await RunningAsync(host).WaitAsync(Wait, Ct);

        Assert.Equal(0, ran);
        Assert.Empty(WarmUpLogs(logs));
    }

    [Fact]
    public async Task It_is_off_by_default_in_the_test_environment()
    {
        var response = await CreateClient().GetAsync("/api/v1/health", Ct);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var options = Factory.Services.GetRequiredService<Microsoft.Extensions.Options.IOptions<StartupWarmUpOptions>>().Value;

        Assert.False(options.Enabled);
        Assert.Equal(TimeSpan.FromSeconds(20), options.Budget);
    }

    [Fact]
    public async Task Each_step_runs_once_in_order_with_its_own_scope_after_the_start()
    {
        var logs = new RecordingLoggerProvider();
        var order = new ConcurrentQueue<string>();
        var scopes = new ConcurrentQueue<IServiceProvider>();
        WarmUpStep Step(string name) => new(name, (services, _) =>
        {
            order.Enqueue(name);
            scopes.Enqueue(services);
            return Task.CompletedTask;
        });
        await using var host = Host(true, logs, [Step("first"), Step("second"), Step("third")]);

        await RunningAsync(host).WaitAsync(Wait, Ct);

        Assert.Equal(["first", "second", "third"], order);
        Assert.Equal(3, scopes.Distinct().Count());
        Assert.Contains(WarmUpLogs(logs), e => e.Message.StartsWith("Warm-up: 3 steps done, 0 failed", StringComparison.Ordinal));
        Assert.DoesNotContain(WarmUpLogs(logs), e => e.Level >= LogLevel.Warning);
    }

    [Fact]
    public async Task A_failing_step_is_logged_as_a_warning_and_the_next_steps_still_run()
    {
        var logs = new RecordingLoggerProvider();
        var ran = new ConcurrentQueue<string>();
        await using var host = Host(true, logs,
        [
            new WarmUpStep("broken", (_, _) => throw new InvalidOperationException("boom")),
            new WarmUpStep("slow failure", async (_, ct) =>
            {
                await Task.Delay(10, ct);
                throw new TimeoutException("late boom");
            }),
            new WarmUpStep("fine", (_, _) =>
            {
                ran.Enqueue("fine");
                return Task.CompletedTask;
            }),
        ]);

        await RunningAsync(host).WaitAsync(Wait, Ct);

        Assert.Equal(["fine"], ran);
        var warnings = WarmUpLogs(logs).Where(e => e.Level == LogLevel.Warning).ToList();
        Assert.Equal(2, warnings.Count);
        Assert.Contains(warnings, e => e.Message.Contains("broken", StringComparison.Ordinal));
        Assert.Contains(warnings, e => e.Message.Contains("slow failure", StringComparison.Ordinal));
        Assert.DoesNotContain(WarmUpLogs(logs), e => e.Level >= LogLevel.Error);
        // The application is up and serving.
        Assert.Equal(HttpStatusCode.OK, (await host.CreateClient().GetAsync("/api/v1/health", Ct)).StatusCode);
    }

    [Fact]
    public async Task The_whole_warm_up_is_cut_at_its_budget()
    {
        var logs = new RecordingLoggerProvider();
        var after = 0;
        await using var host = Host(true, logs,
        [
            new WarmUpStep("stuck", (_, ct) => Task.Delay(Timeout.Infinite, ct)),
            new WarmUpStep("after", (_, _) =>
            {
                Interlocked.Increment(ref after);
                return Task.CompletedTask;
            }),
        ], budget: "00:00:01");

        await RunningAsync(host).WaitAsync(Wait, Ct);

        // The stuck step was cancelled by the budget and is logged as a failure of its own; the rest is skipped.
        Assert.Equal(0, after);
        Assert.Contains(WarmUpLogs(logs), e => e.Level == LogLevel.Warning && e.Message.StartsWith("Warm-up: stopped after the budget", StringComparison.Ordinal));
        Assert.DoesNotContain(WarmUpLogs(logs), e => e.Level >= LogLevel.Error);
    }

    [Fact]
    public async Task It_does_not_delay_the_application_and_stops_at_shutdown()
    {
        var logs = new RecordingLoggerProvider();
        var started = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
        var cancelled = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
        var host = Host(true, logs,
        [
            new WarmUpStep("stuck", async (_, ct) =>
            {
                started.SetResult();
                try
                {
                    await Task.Delay(Timeout.Infinite, ct);
                }
                catch (OperationCanceledException)
                {
                    cancelled.SetResult();
                    throw;
                }
            }),
        ]);

        // The application answers while the warm-up is still running.
        using (var client = host.CreateClient())
        {
            Assert.Equal(HttpStatusCode.OK, (await client.GetAsync("/api/v1/health", Ct)).StatusCode);
        }

        await started.Task.WaitAsync(Wait, Ct);
        var service = host.Services.GetRequiredService<StartupWarmUpService>();
        Assert.False(service.ExecuteTask!.IsCompleted);

        await host.DisposeAsync();

        await cancelled.Task.WaitAsync(Wait, Ct);
        await service.ExecuteTask.WaitAsync(Wait, Ct);
        Assert.DoesNotContain(WarmUpLogs(logs), e => e.Level >= LogLevel.Warning);
    }

    [Fact]
    public async Task The_hot_queries_of_the_app_run_without_a_failure_against_a_real_database()
    {
        var logs = new RecordingLoggerProvider();
        await using var host = Host(true, logs, steps: null);

        await RunningAsync(host).WaitAsync(Wait, Ct);

        var lines = WarmUpLogs(logs).ToList();
        Assert.DoesNotContain(lines, e => e.Level >= LogLevel.Warning);
        foreach (var step in new[] { "account status", "me", "walk search", "feed", "places", "search", "inbox" })
        {
            Assert.Contains(lines, e => e.Message.StartsWith($"Warm-up: {step} done", StringComparison.Ordinal));
        }

        Assert.Contains(lines, e => e.Message.StartsWith("Warm-up: 7 steps done, 0 failed", StringComparison.Ordinal));
    }

    [Theory]
    [InlineData("Host=h;Database=d;Minimum Pool Size=4;Maximum Pool Size=10", 4)]
    [InlineData("Host=h;Database=d", 1)]
    [InlineData("", 1)]
    [InlineData(null, 1)]
    [InlineData("not a connection string", 1)]
    public void The_pool_is_opened_up_to_its_minimum_size_and_at_least_once(string? connectionString, int expected) =>
        Assert.Equal(expected, StartupWarmUpService.MinimumPoolSize(connectionString));
}
