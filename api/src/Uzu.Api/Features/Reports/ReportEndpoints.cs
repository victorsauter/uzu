using System.ComponentModel.DataAnnotations;
using System.Security.Claims;
using Uzu.Api.Common;
using Uzu.Api.Features.Walks;
using Uzu.Api.Infrastructure.Persistence;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.EntityFrameworkCore;

namespace Uzu.Api.Features.Reports;

/// <summary>
/// A report: at least one of <c>targetUserId</c>, <c>targetDogId</c> and <c>walkId</c> (V1), or a piece of content,
/// <c>contentKind</c> with <c>contentId</c> (V2 spec §4.3). The two forms cannot be combined.
/// </summary>
public sealed record CreateReportRequest
{
    public required ReportType Type { get; init; }

    /// <summary>What happened: 10 to 4000 characters once leading and trailing white space is removed.</summary>
    [Required]
    [TrimmedLength(Report.FactsMinLength, Report.FactsMaxLength)]
    public required string Facts { get; init; }

    /// <summary>The person reported; not yourself.</summary>
    public Guid? TargetUserId { get; init; }

    public Guid? TargetDogId { get; init; }

    public Guid? WalkId { get; init; }

    /// <summary>The kind of the reported content; requires <c>contentId</c>, excludes the other targets.</summary>
    public ReportContentKind? ContentKind { get; init; }

    /// <summary>The reported content, which you must be able to read; not your own.</summary>
    public Guid? ContentId { get; init; }
}

/// <summary>Acknowledges a report. Its content is never readable again outside administration.</summary>
public sealed record ReportReceiptResponse(Guid Id, DateTimeOffset CreatedAt);

public static partial class ReportEndpoints
{
    public static IEndpointRouteBuilder MapReportEndpoints(this IEndpointRouteBuilder routes)
    {
        var group = routes.MapGroup("").WithTags("Reports");

        group.MapPost("/reports", CreateReport)
            .WithName("createReport")
            .WithSummary("Report a person, a dog, a walk, or a piece of content you can read, to the administrators. Only administrators can read reports.")
            .ProducesValidationProblem()
            .ProducesProblem(StatusCodes.Status403Forbidden)
            .ProducesProblem(StatusCodes.Status404NotFound)
            .ProducesProblem(StatusCodes.Status409Conflict);

        return routes;
    }

    private static async Task<Results<Created<ReportReceiptResponse>, ProblemHttpResult>> CreateReport(
        CreateReportRequest request,
        ClaimsPrincipal principal,
        UzuDbContext db,
        ReportableContentRegistry registry,
        IReportNotifier notifier,
        ILoggerFactory loggerFactory,
        CancellationToken cancellationToken)
    {
        var userId = principal.GetUserId();
        var hasV1Target = request.TargetUserId is not null || request.TargetDogId is not null || request.WalkId is not null;
        var hasContent = request.ContentKind is not null || request.ContentId is not null;
        if (hasContent && hasV1Target)
        {
            return Problems.Validation("content", "Give either contentKind and contentId, or targetUserId, targetDogId and walkId, not both.");
        }

        Report report;
        if (hasContent)
        {
            if (request.ContentKind is not { } kind || request.ContentId is not { } contentId)
            {
                return Problems.Validation("content", "Give both contentKind and contentId.");
            }

            // Serialized per reporter: two identical reports sent at once cannot both pass the duplicate rule.
            await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
            await db.Database.SqlQuery<Guid>($"SELECT id AS \"Value\" FROM users WHERE id = {userId} FOR UPDATE").ToListAsync(cancellationToken);
            var (created, problem) = await NewContentReportAsync(db, registry, userId, kind, contentId, request, cancellationToken);
            if (created is null)
            {
                return problem!;
            }

            report = created;
            db.Reports.Add(report);
            await db.SaveChangesAsync(cancellationToken);
            await transaction.CommitAsync(cancellationToken);
        }
        else
        {
            var (created, problem) = await NewTargetReportAsync(db, userId, request, cancellationToken);
            if (created is null)
            {
                return problem!;
            }

            report = created;
            db.Reports.Add(report);
            await db.SaveChangesAsync(cancellationToken);
        }

        // The report is saved: telling the administration must not fail the request.
        try
        {
            await notifier.ReportCreatedAsync(report, cancellationToken);
        }
        catch (Exception e) when (e is not OperationCanceledException)
        {
            LogNotifyFailed(loggerFactory.CreateLogger(typeof(ReportEndpoints)), e, report.Id);
        }

        return TypedResults.Created((string?)null, new ReportReceiptResponse(report.Id, report.CreatedAt));
    }

    /// <summary>A V1 report about a person, a dog or a walk (V1 spec §4.7).</summary>
    private static async Task<(Report? Report, ProblemHttpResult? Problem)> NewTargetReportAsync(
        UzuDbContext db, Guid userId, CreateReportRequest request, CancellationToken cancellationToken)
    {
        if (request.TargetUserId is null && request.TargetDogId is null && request.WalkId is null)
        {
            return (null, Problems.Validation("target", "Give at least one of targetUserId, targetDogId and walkId, or contentKind and contentId."));
        }

        if (request.TargetUserId == userId)
        {
            return (null, Problems.BadRequest(ErrorCodes.ReportSelf, "You cannot report yourself."));
        }

        if (request.TargetUserId is { } targetUserId && !await db.Users.AnyAsync(u => u.Id == targetUserId, cancellationToken))
        {
            return (null, Problems.NotFound(ErrorCodes.UserNotFound, "The user does not exist."));
        }

        if (request.TargetDogId is { } targetDogId && !await db.Dogs.AnyAsync(d => d.Id == targetDogId, cancellationToken))
        {
            return (null, Problems.NotFound(ErrorCodes.DogNotFound, "The dog does not exist."));
        }

        if (request.WalkId is { } walkId && !await db.Walks.AnyAsync(w => w.Id == walkId, cancellationToken))
        {
            return (null, WalkEndpoints.WalkNotFound());
        }

        return (new Report
        {
            ReporterId = userId,
            TargetUserId = request.TargetUserId,
            TargetDogId = request.TargetDogId,
            WalkId = request.WalkId,
            Type = request.Type,
            Facts = request.Facts.Trim(),
        }, null);
    }

    /// <summary>
    /// A report about content (V2 spec §4.3): readable by the reporter (404 with the kind's code otherwise, an
    /// unregistered kind included), not their own (409 <c>report.self</c>), and not already reported by them
    /// in an open report (409 <c>report.duplicate</c>). The author becomes the target; the copy is taken now.
    /// </summary>
    private static async Task<(Report? Report, ProblemHttpResult? Problem)> NewContentReportAsync(
        UzuDbContext db,
        ReportableContentRegistry registry,
        Guid userId,
        ReportContentKind kind,
        Guid contentId,
        CreateReportRequest request,
        CancellationToken cancellationToken)
    {
        var notFound = Problems.NotFound(ReportableContentRegistry.NotFoundCode(kind), "The content does not exist.");
        if (registry.Find(kind) is not { } content || !await content.CanReadAsync(db, contentId, userId, cancellationToken))
        {
            return (null, notFound);
        }

        var item = (await content.FindAsync(db, [contentId], cancellationToken)).GetValueOrDefault(contentId);
        if (item is null)
        {
            return (null, notFound);
        }

        if (item.AuthorId == userId)
        {
            return (null, Problems.Conflict(ErrorCodes.ReportSelf, "You cannot report your own content."));
        }

        var alreadyOpen = await db.Reports.AnyAsync(
            r => r.ReporterId == userId && r.ContentKind == kind && r.ContentId == contentId && r.Status != ReportStatus.Closed,
            cancellationToken);
        if (alreadyOpen)
        {
            return (null, Problems.Conflict(ErrorCodes.ReportDuplicate, "You already reported this content; it is being reviewed."));
        }

        return (new Report
        {
            ReporterId = userId,
            TargetUserId = item.AuthorId,
            ContentKind = kind,
            ContentId = contentId,
            ContentSnapshot = ReportableContentRegistry.Truncate(item.Snapshot),
            Type = request.Type,
            Facts = request.Facts.Trim(),
        }, null);
    }

    [LoggerMessage(Level = LogLevel.Error, Message = "Telling the administration about report {ReportId} failed")]
    private static partial void LogNotifyFailed(ILogger logger, Exception exception, Guid reportId);
}
