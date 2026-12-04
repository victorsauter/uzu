using System.Data.Common;
using System.Diagnostics;
using System.Globalization;
using Microsoft.EntityFrameworkCore.Diagnostics;
using Microsoft.Extensions.Options;

namespace Uzu.Api.Infrastructure.Http;

/// <summary>
/// Server time per request (<c>Diagnostics:RequestTiming</c> section). When enabled, every response carries a
/// <c>Server-Timing</c> header and every request ends with one log line. Off in Production (see <c>appsettings.json</c>),
/// on in Development and in the hosted Demo.
/// </summary>
public sealed class RequestTimingOptions
{
    public const string SectionName = "Diagnostics:RequestTiming";

    public bool Enabled { get; set; }
}

/// <summary>
/// What one request spent in the database: the number of commands and the time EF Core measured for them. Kept on the
/// request (<see cref="HttpContext.Features"/>) by <see cref="RequestTimingMiddleware"/>; commands run in parallel on the
/// same request are added up with atomic operations.
/// </summary>
public sealed class RequestTimingMetrics
{
    private int _commands;
    private long _ticks;

    public int Commands => Volatile.Read(ref _commands);

    public TimeSpan DatabaseTime => TimeSpan.FromTicks(Volatile.Read(ref _ticks));

    public void Add(TimeSpan duration)
    {
        Interlocked.Increment(ref _commands);
        Interlocked.Add(ref _ticks, duration.Ticks);
    }
}

/// <summary>
/// Counts every database command of the current HTTP request (reader, scalar, non-query, sync and async, failed ones
/// included) into its <see cref="RequestTimingMetrics"/>. Shared by all contexts (singleton): the request is found through
/// <see cref="IHttpContextAccessor"/>, so a command outside a request (hosted services, migrations at startup) finds none
/// and does nothing, and so does every command when the timing is off, since the middleware is then not installed.
/// For a query, the duration is the one of the command execution (up to the first row), not of reading the rows.
/// <para>
/// Work done for a request outside its execution context (a cache loader, which owns its own scope and context) can count
/// into the request's metrics through <see cref="CountInto"/>: the metrics are a plain counter, safe to add to after the
/// request has ended, and nothing else of the request is handed over.
/// </para>
/// </summary>
public sealed class RequestTimingInterceptor(IHttpContextAccessor accessor) : DbCommandInterceptor
{
    private static readonly AsyncLocal<RequestTimingMetrics?> Ambient = new();

    /// <summary>
    /// Counts the commands of the current execution flow into <paramref name="metrics"/> until the result is disposed, when
    /// the flow has no request of its own. Does nothing when <paramref name="metrics"/> is null (timing off).
    /// </summary>
    public static IDisposable CountInto(RequestTimingMetrics? metrics)
    {
        var previous = Ambient.Value;
        Ambient.Value = metrics;
        return new Restore(previous);
    }

    private sealed class Restore(RequestTimingMetrics? previous) : IDisposable
    {
        public void Dispose() => Ambient.Value = previous;
    }

    private void Record(TimeSpan duration) =>
        (accessor.HttpContext?.Features.Get<RequestTimingMetrics>() ?? Ambient.Value)?.Add(duration);

    public override DbDataReader ReaderExecuted(DbCommand command, CommandExecutedEventData eventData, DbDataReader result)
    {
        Record(eventData.Duration);
        return result;
    }

    public override ValueTask<DbDataReader> ReaderExecutedAsync(
        DbCommand command, CommandExecutedEventData eventData, DbDataReader result, CancellationToken cancellationToken = default)
    {
        Record(eventData.Duration);
        return ValueTask.FromResult(result);
    }

    public override int NonQueryExecuted(DbCommand command, CommandExecutedEventData eventData, int result)
    {
        Record(eventData.Duration);
        return result;
    }

    public override ValueTask<int> NonQueryExecutedAsync(
        DbCommand command, CommandExecutedEventData eventData, int result, CancellationToken cancellationToken = default)
    {
        Record(eventData.Duration);
        return ValueTask.FromResult(result);
    }

    public override object? ScalarExecuted(DbCommand command, CommandExecutedEventData eventData, object? result)
    {
        Record(eventData.Duration);
        return result;
    }

    public override ValueTask<object?> ScalarExecutedAsync(
        DbCommand command, CommandExecutedEventData eventData, object? result, CancellationToken cancellationToken = default)
    {
        Record(eventData.Duration);
        return ValueTask.FromResult(result);
    }

    public override void CommandFailed(DbCommand command, CommandErrorEventData eventData) => Record(eventData.Duration);

    public override Task CommandFailedAsync(DbCommand command, CommandErrorEventData eventData, CancellationToken cancellationToken = default)
    {
        Record(eventData.Duration);
        return Task.CompletedTask;
    }
}

/// <summary>
/// Measures the request from this point of the pipeline to the end of its processing. Adds
/// <c>Server-Timing: app;dur=…, db;dur=…;desc="n queries"</c> when the response starts, and logs one line when the request
/// ends: method, route pattern, status, durations. The raw path and the query string are never logged: the route pattern of
/// the matched endpoint (<c>/api/v1/walks/{id:guid}</c>) is, because a calendar feed address carries a secret (ADR 0059) and
/// the hosting request logs, which would show it, are turned off.
/// </summary>
public sealed partial class RequestTimingMiddleware(RequestDelegate next, ILogger<RequestTimingMiddleware> logger)
{
    /// <summary>Route pattern logged when no endpoint matched the request (unknown route, 404, 405).</summary>
    public const string UnmatchedRoute = "(unmatched)";

    public async Task InvokeAsync(HttpContext context)
    {
        var started = Stopwatch.GetTimestamp();
        var metrics = new RequestTimingMetrics();
        context.Features.Set(metrics);
        context.Response.OnStarting(static state =>
        {
            var (response, metrics, started) = ((HttpResponse, RequestTimingMetrics, long))state;
            response.Headers["Server-Timing"] = string.Create(
                CultureInfo.InvariantCulture,
                $"app;dur={Stopwatch.GetElapsedTime(started).TotalMilliseconds:F1}, db;dur={metrics.DatabaseTime.TotalMilliseconds:F1};desc=\"{metrics.Commands} queries\"");
            return Task.CompletedTask;
        }, (context.Response, metrics, started));

        var failed = false;
        try
        {
            await next(context);
        }
        catch
        {
            // The exception handler is outside this middleware: an exception that reaches here is answered 500 there.
            failed = true;
            throw;
        }
        finally
        {
            var route = (context.GetEndpoint() as RouteEndpoint)?.RoutePattern.RawText ?? UnmatchedRoute;
            LogRequest(
                context.Request.Method,
                route,
                failed ? StatusCodes.Status500InternalServerError : context.Response.StatusCode,
                Stopwatch.GetElapsedTime(started).TotalMilliseconds,
                metrics.Commands,
                metrics.DatabaseTime.TotalMilliseconds);
        }
    }

    [LoggerMessage(
        EventId = 1,
        Level = LogLevel.Information,
        Message = "{Method} {Route} responded {StatusCode} in {ElapsedMs:F1} ms, {DbCommands} database commands in {DbMs:F1} ms")]
    private partial void LogRequest(string method, string route, int statusCode, double elapsedMs, int dbCommands, double dbMs);
}

public static class RequestTiming
{
    public static IServiceCollection AddUzuRequestTiming(this IServiceCollection services)
    {
        services.AddOptions<RequestTimingOptions>().BindConfiguration(RequestTimingOptions.SectionName);
        services.AddHttpContextAccessor();
        services.AddSingleton<RequestTimingInterceptor>();
        return services;
    }

    /// <summary>
    /// Installs the middleware when <c>Diagnostics:RequestTiming:Enabled</c> is true; otherwise nothing is added to the
    /// pipeline and the database interceptor finds no request to record into. Meant right after the exception handler, so
    /// that it covers authentication, the account check and the endpoint, and sees the matched endpoint of a failed request.
    /// </summary>
    public static WebApplication UseUzuRequestTiming(this WebApplication app)
    {
        if (app.Services.GetRequiredService<IOptions<RequestTimingOptions>>().Value.Enabled)
        {
            app.UseMiddleware<RequestTimingMiddleware>();
        }

        return app;
    }
}
