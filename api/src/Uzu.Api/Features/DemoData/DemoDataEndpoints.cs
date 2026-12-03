using Microsoft.AspNetCore.Http.HttpResults;
using Uzu.Api.Common;

namespace Uzu.Api.Features.DemoData;

/// <summary>
/// Demo data for development (ADR 0027), anonymous like <c>/auth/dev</c>. Mapped only when
/// <c>DemoData:Enabled</c> is true (and while generating openapi.json), which startup forbids in
/// Production: otherwise the routes do not exist and answer 404 like any unknown route (ADR 0031).
/// </summary>
public static class DemoDataEndpoints
{
    public static IEndpointRouteBuilder MapDemoDataEndpoints(this IEndpointRouteBuilder routes)
    {
        var group = routes.MapGroup("/dev/demo-data")
            .WithTags("DemoData")
            .AllowAnonymous()
            .ProducesProblem(StatusCodes.Status404NotFound);

        group.MapPost("", GenerateDemoData)
            .WithName("generateDemoData")
            .WithSummary(
                "Replace the demo data with a fresh data set (development only; 404 unless DemoData:Enabled). Photo downloads never make it fail. " +
                "It goes on to the end if the client leaves; 409 demo.generation_running while one runs.")
            .ProducesValidationProblem()
            .ProducesProblem(StatusCodes.Status409Conflict);

        group.MapGet("", GetDemoData)
            .WithName("getDemoData")
            .WithSummary("Whether demo data exists, its counts and the demo accounts to sign in as, the showcase ones first (development only).");

        group.MapDelete("", DeleteDemoData)
            .WithName("deleteDemoData")
            .WithSummary("Remove the demo accounts and everything that belongs to them, photo files included (development only).");

        group.MapGet("/photo-pack", GetDemoPhotoPack)
            .WithName("getDemoPhotoPack")
            .WithSummary("How many pictures of the demo manifest are in the configured photo pack, without generating anything (development only).")
            .ProducesProblem(StatusCodes.Status503ServiceUnavailable);

        return routes;
    }

    /// <summary>
    /// The generation is tied to the application, not to the request: with photos it takes minutes on a small server, far longer
    /// than the app waits (20 s), and a client that leaves must not undo it. The request, and with it the services of the
    /// generation, lasts until the generation ends. A shutdown stops it, like a failure: the previous data stays.
    /// </summary>
    private static async Task<Results<Ok<DemoDataGenerationResponse>, ProblemHttpResult, EmptyHttpResult>> GenerateDemoData(
        GenerateDemoDataRequest? request,
        DemoDataService demoData,
        DemoDataGenerationGate gate,
        IHostApplicationLifetime lifetime,
        ILoggerFactory loggers,
        HttpContext context)
    {
        if (!gate.TryEnter())
        {
            return Problems.Conflict(ErrorCodes.DemoGenerationRunning, "A generation of the demo data is already running.");
        }

        try
        {
            return TypedResults.Ok(await demoData.GenerateAsync(request?.Photos ?? true, lifetime.ApplicationStopping));
        }
        catch (Exception e) when (context.RequestAborted.IsCancellationRequested)
        {
            // Nobody is left to answer: the failure is said here, once.
            var level = lifetime.ApplicationStopping.IsCancellationRequested ? LogLevel.Warning : LogLevel.Error;
            loggers.CreateLogger(typeof(DemoDataEndpoints).FullName!).Log(level, e, "The generation of the demo data stopped after its client had left");
            return TypedResults.Empty;
        }
        finally
        {
            gate.Exit();
        }
    }

    private static async Task<Ok<DemoDataStatusResponse>> GetDemoData(
        DemoDataService demoData, CancellationToken cancellationToken)
    {
        return TypedResults.Ok(await demoData.GetStatusAsync(cancellationToken));
    }

    private static async Task<Results<Ok<DemoPhotoPackResponse>, ProblemHttpResult>> GetDemoPhotoPack(
        DemoPhotoPack pack, DemoPhotoManifest manifest, ILoggerFactory loggers, CancellationToken cancellationToken)
    {
        try
        {
            return TypedResults.Ok(await pack.CheckAsync(manifest, cancellationToken));
        }
        catch (Exception e) when (!cancellationToken.IsCancellationRequested)
        {
            // The route is anonymous: what the storage said stays in the log.
            loggers.CreateLogger(typeof(DemoDataEndpoints).FullName!).LogWarning(e, "The demo photo pack could not be checked");
            return Problems.Create(StatusCodes.Status503ServiceUnavailable, ErrorCodes.DemoPhotoPackUnavailable, "The photo pack could not be read.");
        }
    }

    private static async Task<NoContent> DeleteDemoData(
        DemoDataService demoData, CancellationToken cancellationToken)
    {
        await demoData.RemoveAsync(cancellationToken);
        return TypedResults.NoContent();
    }
}
