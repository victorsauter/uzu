using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.RegularExpressions;
using Uzu.Api.Features.Auth;
using Uzu.Api.Infrastructure.Http;
using Uzu.Api.Infrastructure.Persistence;
using Uzu.Api.Tests.Infrastructure;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;

namespace Uzu.Api.Tests.Common;

/// <summary>
/// Server time per request (<c>Diagnostics:RequestTiming</c>): the <c>Server-Timing</c> header, the database command count,
/// the log line (route pattern only, never the raw path or the query string) and the switch.
/// </summary>
public sealed partial class RequestTimingTests(ApiFixture fixture) : ApiTestBase(fixture)
{
    private const string EfCommandCategory = "Microsoft.EntityFrameworkCore.Database.Command";

    [GeneratedRegex("""^app;dur=\d+\.\d, db;dur=\d+\.\d;desc="(?<queries>\d+) queries"$""")]
    private static partial Regex ServerTimingFormat();

    private (UzuApiFactory Factory, CapturingLoggerProvider Logs) Host(
        bool enabled = true, string environment = "Testing", params (string Key, string? Value)[] extra)
    {
        var logs = new CapturingLoggerProvider();
        var settings = new Dictionary<string, string?>
        {
            ["Diagnostics:RequestTiming:Enabled"] = enabled ? "true" : "false",
            // Every executed command is logged by EF Core: an independent count to compare with ours.
            [$"Logging:LogLevel:{EfCommandCategory}"] = "Information",
        };
        foreach (var (key, value) in extra)
        {
            settings[key] = value;
        }

        var factory = new UzuApiFactory(Fixture.ConnectionString, settings, environment, services =>
            services.AddLogging(logging => logging.AddProvider(logs)));
        return (factory, logs);
    }

    private static async Task<HttpClient> SignedInAsync(UzuApiFactory factory)
    {
        var response = await factory.CreateClient().PostAsJsonAsync("/api/v1/auth/dev", new { subject = "alice", displayName = "Alice" }, Ct);
        var session = (await response.Content.ReadFromJsonAsync<SessionResponse>(Json, Ct))!;
        var client = factory.CreateClient();
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", session.AccessToken);
        return client;
    }

    private static string ServerTiming(HttpResponseMessage response) =>
        Assert.Single(response.Headers.GetValues("Server-Timing"));

    private static int QueriesOf(string serverTiming) =>
        int.Parse(ServerTimingFormat().Match(serverTiming).Groups["queries"].Value, System.Globalization.CultureInfo.InvariantCulture);

    [Fact]
    public async Task A_request_that_queries_the_database_carries_both_metrics()
    {
        var (factory, _) = Host();
        await using var disposable = factory;
        var client = await SignedInAsync(factory);

        var response = await client.GetAsync("/api/v1/me", Ct);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var header = ServerTiming(response);
        Assert.Matches(ServerTimingFormat(), header);
        Assert.True(QueriesOf(header) >= 1);
        // The hardening headers are still there.
        Assert.Equal("nosniff", Assert.Single(response.Headers.GetValues("X-Content-Type-Options")));
    }

    [Fact]
    public async Task The_query_count_is_the_number_of_commands_executed_during_the_request()
    {
        var (factory, logs) = Host();
        await using var disposable = factory;
        var client = await SignedInAsync(factory);
        logs.Clear();

        var response = await client.GetAsync("/api/v1/me", Ct);

        var executed = logs.Entries.Count(e => e.Category == EfCommandCategory && e.EventId == 20101);
        Assert.True(executed >= 2, $"expected the account check and the endpoint to query, saw {executed} commands");
        Assert.Equal(executed, QueriesOf(ServerTiming(response)));
        var line = Assert.Single(logs.Entries, e => e.Category == typeof(RequestTimingMiddleware).FullName);
        Assert.Contains($"{executed} database commands", line.Message, StringComparison.Ordinal);
    }

    [Fact]
    public async Task A_request_without_any_database_command_reports_zero_queries()
    {
        var (factory, logs) = Host();
        await using var disposable = factory;
        var client = factory.CreateClient();
        logs.Clear();

        // No token: the request is refused before the account check, so no command is executed.
        var response = await client.GetAsync("/api/v1/me", Ct);

        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
        Assert.Equal(0, QueriesOf(ServerTiming(response)));
        Assert.Equal(0, logs.Entries.Count(e => e.Category == EfCommandCategory && e.EventId == 20101));
    }

    [Fact]
    public async Task The_log_line_has_the_route_pattern_and_never_the_raw_path_or_the_query_string()
    {
        var (factory, logs) = Host();
        await using var disposable = factory;
        var client = await SignedInAsync(factory);
        var dogId = Guid.NewGuid();
        logs.Clear();

        var matched = await client.GetAsync($"/api/v1/dogs/{dogId}?note=topsecret-query", Ct);
        var unknown = await client.GetAsync("/api/v1/no-such-route/topsecret-path?note=topsecret-query", Ct);

        Assert.Equal(HttpStatusCode.NotFound, matched.StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, unknown.StatusCode);
        var lines = logs.Entries.Where(e => e.Category == typeof(RequestTimingMiddleware).FullName).ToList();
        Assert.Equal(2, lines.Count);
        Assert.StartsWith("GET /api/v1/dogs/{id:guid} responded 404 in ", lines[0].Message, StringComparison.Ordinal);
        Assert.StartsWith("GET (unmatched) responded 404 in ", lines[1].Message, StringComparison.Ordinal);
        foreach (var entry in logs.Entries)
        {
            Assert.DoesNotContain(dogId.ToString(), entry.Text, StringComparison.OrdinalIgnoreCase);
            Assert.DoesNotContain("topsecret", entry.Text, StringComparison.Ordinal);
            Assert.DoesNotContain("no-such-route", entry.Text, StringComparison.Ordinal);
        }
    }

    [Fact]
    public async Task Nothing_is_emitted_when_the_option_is_off()
    {
        var (factory, logs) = Host(enabled: false);
        await using var disposable = factory;
        var client = await SignedInAsync(factory);
        logs.Clear();

        var response = await client.GetAsync("/api/v1/me", Ct);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.False(response.Headers.Contains("Server-Timing"));
        Assert.DoesNotContain(logs.Entries, e => e.Category == typeof(RequestTimingMiddleware).FullName);
    }

    [Fact]
    public async Task It_is_off_by_default_in_the_test_environment_like_in_production()
    {
        var response = await CreateClient().GetAsync("/api/v1/health", Ct);

        Assert.False(response.Headers.Contains("Server-Timing"));
    }

    [Theory]
    [InlineData("Development")]
    [InlineData("Demo")]
    public async Task It_is_on_by_default_in_development_and_in_the_hosted_demo(string environment)
    {
        await using var factory = new UzuApiFactory(Fixture.ConnectionString, environment: environment);

        var response = await factory.CreateClient().GetAsync("/api/v1/health", Ct);

        Assert.Matches(ServerTimingFormat(), ServerTiming(response));
    }

    [Fact]
    public async Task A_command_outside_a_request_does_not_fail_and_is_not_counted()
    {
        var (factory, logs) = Host();
        await using var disposable = factory;
        var client = await SignedInAsync(factory);

        // Like a hosted service or the startup migration: a scope of its own, no HTTP request.
        await using (var scope = factory.Services.CreateAsyncScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<UzuDbContext>();
            Assert.Equal(1, await db.Users.CountAsync(Ct));
            Assert.Equal(1, await db.Database.SqlQueryRaw<int>("SELECT 1 AS \"Value\"").SingleAsync(Ct));
        }

        logs.Clear();
        var response = await client.GetAsync("/api/v1/me", Ct);
        var executed = logs.Entries.Count(e => e.Category == EfCommandCategory && e.EventId == 20101);
        Assert.Equal(executed, QueriesOf(ServerTiming(response)));
    }

    private sealed record LogEntry(string Category, int EventId, string Message, string Text);

    /// <summary>Records every entry: category, event id, formatted message, structured values and scopes.</summary>
    private sealed class CapturingLoggerProvider : ILoggerProvider, ISupportExternalScope
    {
        private IExternalScopeProvider _scopes = new LoggerExternalScopeProvider();
        private readonly List<LogEntry> _entries = [];

        public IReadOnlyList<LogEntry> Entries
        {
            get
            {
                lock (_entries)
                {
                    return [.. _entries];
                }
            }
        }

        public void Clear()
        {
            lock (_entries)
            {
                _entries.Clear();
            }
        }

        public ILogger CreateLogger(string categoryName) => new CapturingLogger(this, categoryName);

        public void SetScopeProvider(IExternalScopeProvider scopeProvider) => _scopes = scopeProvider;

        public void Dispose()
        {
        }

        private sealed class CapturingLogger(CapturingLoggerProvider owner, string category) : ILogger
        {
            public IDisposable? BeginScope<TState>(TState state) where TState : notnull => owner._scopes.Push(state);

            public bool IsEnabled(LogLevel logLevel) => logLevel != LogLevel.None;

            public void Log<TState>(LogLevel logLevel, EventId eventId, TState state, Exception? exception, Func<TState, Exception?, string> formatter)
            {
                var message = formatter(state, exception);
                var parts = new List<string> { category, message };
                if (state is IEnumerable<KeyValuePair<string, object?>> values)
                {
                    parts.AddRange(values.Select(v => $"{v.Key}={v.Value}"));
                }

                owner._scopes.ForEachScope(
                    static (scope, list) =>
                    {
                        list.Add(scope?.ToString() ?? "");
                        if (scope is IEnumerable<KeyValuePair<string, object?>> pairs)
                        {
                            list.AddRange(pairs.Select(v => $"{v.Key}={v.Value}"));
                        }
                    },
                    parts);
                if (exception is not null)
                {
                    parts.Add(exception.ToString());
                }

                lock (owner._entries)
                {
                    owner._entries.Add(new LogEntry(category, eventId.Id, message, string.Join(" | ", parts)));
                }
            }
        }
    }
}
