using System.ComponentModel.DataAnnotations;
using System.Security.Claims;
using Uzu.Api.Common;
using Uzu.Api.Features.Blocks;
using Uzu.Api.Features.Notifications;
using Uzu.Api.Features.Walks;
using Uzu.Api.Infrastructure.Persistence;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.EntityFrameworkCore;

namespace Uzu.Api.Features.Care;

/// <summary>
/// Reviews after a care (V2 spec §4.12, ADR 0053): write one, list the published reviews a person received. A review is
/// double blind: it stays its author's alone (<c>myReview</c> of the request) until both parties have written, or until
/// the window closes (<see cref="CareJob.PublishDueReviewsAsync"/>); see <see cref="CareReview"/> and <see cref="CareReviews"/>.
/// </summary>
/// <remarks>
/// Writing locks, in the order of <see cref="CareRules"/>, the accounts involved (the review references the author and
/// the reviewed person) and then the request, and reads everything again under the lock: two reviews of the same request
/// at the same time cannot both miss the other, so the publication happens exactly once, and a duplicate is refused
/// whatever the timing.
/// </remarks>
public static class CareReviewEndpoints
{
    public const int DefaultListLimit = 50;
    public const int MaxListLimit = 100;

    public static IEndpointRouteBuilder MapCareReviewEndpoints(this IEndpointRouteBuilder routes)
    {
        var group = routes.MapGroup("").WithTags("Care");

        group.MapPost("/care-requests/{id:guid}/reviews", CreateReview)
            .WithName("createCareReview")
            .WithSummary("Review the other party of a care request once one of its cares is completed, until 14 days after the end of the last completed care: the creator reviews the carer and the carer the creator. Rating 1 to 5, text 10 to 500 characters, one review per author and per request. The review stays private (the author sees it as myReview) until both parties have written or the window closes; the reviewed person is then told (review_published).")
            .ProducesValidationProblem()
            .ProducesProblem(StatusCodes.Status403Forbidden)
            .ProducesProblem(StatusCodes.Status404NotFound)
            .ProducesProblem(StatusCodes.Status409Conflict);

        group.MapGet("/users/{id:guid}/reviews", ListReviews)
            .WithName("listUserReviews")
            .WithSummary("The published reviews a person received, newest published first (opaque cursor: send 'next' back as 'before'). Removed reviews and those whose author is suspended or hidden for the reader are left out. A hidden or unknown person answers 404 user.not_found.")
            .ProducesProblem(StatusCodes.Status400BadRequest)
            .ProducesProblem(StatusCodes.Status404NotFound);

        return routes;
    }

    private static string ListName(Guid userId) => $"reviews:{userId:N}";

    /// <summary>What decides who may review a request: its creator, its carer and its completed cares.</summary>
    private sealed record Parties(Guid? CreatorId, IReadOnlyList<Guid> CarerIds, Guid? CompletedCarerId, DateTimeOffset? LastCompletedEndsAt)
    {
        public bool IsCreator(Guid userId) => CreatorId == userId;

        public bool IsCarer(Guid userId) => CarerIds.Contains(userId);

        public bool IsParty(Guid userId) => IsCreator(userId) || IsCarer(userId);

        /// <summary>The accounts a review references: to lock before the request.</summary>
        public IEnumerable<Guid> Accounts(Guid userId) => CarerIds.Concat(CreatorId is { } creator ? [creator] : []).Append(userId);
    }

    /// <summary>
    /// The creator and the carers of a request that is not removed, with its latest completed care; null when it does not
    /// exist or was removed. Eligibility looks at the cares, not at the request's status: a series cancelled later keeps
    /// its completed cares and their reviews.
    /// </summary>
    private static async Task<Parties?> ReadPartiesAsync(UzuDbContext db, Guid requestId, CancellationToken cancellationToken)
    {
        var request = await db.CareRequests.AsNoTracking()
            .Where(r => r.Id == requestId && r.RemovedAt == null)
            .Select(r => new { r.CreatedById })
            .SingleOrDefaultAsync(cancellationToken);
        if (request is null)
        {
            return null;
        }

        var cares = await db.Cares.AsNoTracking()
            .Where(c => c.CareRequestId == requestId)
            .Select(c => new { c.CarerId, c.Status, c.EndsAt })
            .ToListAsync(cancellationToken);
        var latestCompleted = cares.Where(c => c.Status == CareStatus.Completed).OrderByDescending(c => c.EndsAt).FirstOrDefault();
        return new Parties(
            request.CreatedById,
            cares.Select(c => c.CarerId).OfType<Guid>().Distinct().ToList(),
            latestCompleted?.CarerId,
            latestCompleted?.EndsAt);
    }

    private static ProblemHttpResult NotFound() => Problems.NotFound(ErrorCodes.CareNotFound, "The care request does not exist.");

    private static ProblemHttpResult UserNotFound() => Problems.NotFound(ErrorCodes.UserNotFound, "The user does not exist.");

    private static async Task<Results<Created<CareReviewResponse>, ProblemHttpResult>> CreateReview(
        Guid id,
        CreateCareReviewRequest request,
        ClaimsPrincipal principal,
        UzuDbContext db,
        NotificationQueue notifications,
        TimeProvider timeProvider,
        CancellationToken cancellationToken)
    {
        var userId = principal.GetUserId();
        var now = WalkEndpoints.TruncateToMicroseconds(timeProvider.GetUtcNow());

        // Without lock first: who the parties are, to know which accounts to lock. Someone who is neither creator nor
        // carer gets 403 when they can see the request, 404 when they cannot.
        var known = await ReadPartiesAsync(db, id, cancellationToken);
        if (known is null)
        {
            return NotFound();
        }

        if (!known.IsParty(userId))
        {
            return await db.CareRequests.VisibleTo(db, userId).AnyAsync(r => r.Id == id, cancellationToken)
                ? Problems.Forbidden(ErrorCodes.ReviewForbidden, "Only the creator and the carer of a request can review it.")
                : NotFound();
        }

        Guid subjectId;
        List<Guid> published;
        CareReview review;
        await using (var transaction = await db.Database.BeginTransactionAsync(cancellationToken))
        {
            await CareRules.LockAccountsForKeyShareAsync(db, known.Accounts(userId), cancellationToken);
            await CareRules.LockRequestsAsync(db, [id], cancellationToken);

            // Everything is decided again under the lock.
            var parties = await ReadPartiesAsync(db, id, cancellationToken);
            if (parties is null || !parties.IsParty(userId))
            {
                return NotFound();
            }

            if (parties.LastCompletedEndsAt is not { } lastEndsAt)
            {
                return Problems.Conflict(ErrorCodes.ReviewNotOpen, "No care of this request is completed yet.");
            }

            // The creator reviews the carer, the carer reviews the creator. A deleted account, or a person hidden by a block,
            // answers like an unknown one (spec §4.4, §4.12).
            var subject = parties.IsCreator(userId) ? parties.CompletedCarerId : parties.CreatorId;
            if (subject is not { } subjectUserId
                || !await db.Users.AnyAsync(u => u.Id == subjectUserId, cancellationToken)
                || await BlockQueries.IsBlockedEitherWayAsync(db, userId, subjectUserId, cancellationToken))
            {
                return UserNotFound();
            }

            if (now > CareReviews.DeadlineOf(lastEndsAt))
            {
                return Problems.Conflict(ErrorCodes.ReviewWindowClosed, "The window to review this care is closed.");
            }

            if (await db.CareReviews.AnyAsync(r => r.CareRequestId == id && r.AuthorId == userId, cancellationToken))
            {
                return Problems.Conflict(ErrorCodes.ReviewDuplicate, "You have already reviewed this request.");
            }

            subjectId = subjectUserId;
            review = new CareReview
            {
                CareRequestId = id,
                AuthorId = userId,
                SubjectUserId = subjectId,
                Rating = request.Rating,
                Text = request.Text.Trim(),
            };
            db.CareReviews.Add(review);
            await db.SaveChangesAsync(cancellationToken);

            // The other party's review about me exists (their author may have deleted their account since): both have
            // written, so every pending review of the request is published now, once (conditional update).
            published = [];
            if (await db.CareReviews.AnyAsync(r => r.CareRequestId == id && r.SubjectUserId == userId, cancellationToken))
            {
                published = await db.Database.SqlQuery<Guid>(
                        $"""
                        UPDATE care_reviews SET published_at = {now}
                        WHERE care_request_id = {id} AND published_at IS NULL AND removed_at IS NULL
                        RETURNING id AS "Value"
                        """)
                    .ToListAsync(cancellationToken);
            }

            await transaction.CommitAsync(cancellationToken);
        }

        await CareReviews.NotifyPublishedAsync(db, notifications, published, cancellationToken);

        var created = await db.CareReviews.AsNoTracking()
            .Include(r => r.Author)
            .Include(r => r.Subject)
            .SingleAsync(r => r.Id == review.Id, cancellationToken);
        return TypedResults.Created($"/api/v1/users/{subjectId}/reviews", CareReviewResponse.From(created));
    }

    private static async Task<Results<Ok<CareReviewPageResponse>, ProblemHttpResult>> ListReviews(
        Guid id,
        ClaimsPrincipal principal,
        UzuDbContext db,
        CancellationToken cancellationToken,
        string? before = null,
        [Range(1, MaxListLimit)] int limit = DefaultListLimit)
    {
        // One answer for an unknown, a deleted and a hidden person (spec §4.4). A suspended person stays visible, as in V1.
        var viewerId = principal.GetUserId();
        if (!await db.Users.AsNoTracking().WhereNotHidden(db, viewerId, u => u.Id).AnyAsync(u => u.Id == id, cancellationToken))
        {
            return UserNotFound();
        }

        var list = ListName(id);
        var reviews = CareReviews.VisibleTo(db, viewerId).Where(r => r.SubjectUserId == id);
        if (before is not null)
        {
            if (!PageCursor.TryDecode(before, list, out var cursor))
            {
                return PageCursor.Invalid();
            }

            reviews = reviews.Where(r => EF.Functions.LessThan(
                ValueTuple.Create(r.PublishedAt!.Value, r.Id), ValueTuple.Create(cursor.At, cursor.Id)));
        }

        var page = await reviews.AsNoTracking()
            .Include(r => r.Author)
            .Include(r => r.Subject)
            .OrderByDescending(r => r.PublishedAt).ThenByDescending(r => r.Id)
            .Take(limit + 1)
            .ToListAsync(cancellationToken);
        var items = page.Take(limit).ToList();
        var next = page.Count > limit ? PageCursor.Encode(list, new CursorPosition(items[^1].PublishedAt!.Value, items[^1].Id)) : null;
        return TypedResults.Ok(new CareReviewPageResponse(items.Select(CareReviewResponse.From).ToList(), next));
    }
}
