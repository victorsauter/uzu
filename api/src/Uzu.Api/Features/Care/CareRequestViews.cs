using Uzu.Api.Features.Blocks;
using Uzu.Api.Features.Dogs;
using Uzu.Api.Features.Users;
using Uzu.Api.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;

namespace Uzu.Api.Features.Care;

/// <summary>Builds the request responses of one reader, in a fixed number of queries whatever the number of requests.</summary>
internal static class CareRequestViews
{
    /// <summary>The requests of <paramref name="query"/> (already filtered for the reader, ordered and limited) as summaries.</summary>
    public static async Task<List<CareRequestSummaryResponse>> SummariesAsync(IQueryable<CareRequest> query, CancellationToken cancellationToken)
    {
        var requests = await query.AsNoTracking()
            .Include(r => r.CreatedBy)
            .Include(r => r.Dogs).ThenInclude(d => d.Dog)
            .AsSplitQuery()
            .ToListAsync(cancellationToken);
        return requests.Select(Summary).ToList();
    }

    /// <summary>
    /// The requests of <paramref name="query"/> (already filtered for the reader with <see cref="CareRules.VisibleTo"/>,
    /// ordered and limited) as full responses for <paramref name="viewerId"/>.
    /// </summary>
    public static async Task<List<CareRequestResponse>> ResponsesAsync(
        UzuDbContext db, IQueryable<CareRequest> query, Guid viewerId, DateTimeOffset now, CancellationToken cancellationToken)
    {
        var requests = await query.AsNoTracking()
            .Include(r => r.CreatedBy)
            .Include(r => r.Target)
            .Include(r => r.Dogs).ThenInclude(d => d.Dog).ThenInclude(d => d.Members)
            .AsSplitQuery()
            .ToListAsync(cancellationToken);
        if (requests.Count == 0)
        {
            return [];
        }

        var ids = requests.Select(r => r.Id).ToList();
        var myApplications = await db.CareApplications.AsNoTracking()
            .Include(a => a.Carer)
            .Include(a => a.Conversation)
            .Where(a => a.CarerId == viewerId && ids.Contains(a.CareRequestId))
            .ToDictionaryAsync(a => a.CareRequestId, cancellationToken);
        var currentCares = (await db.Cares.AsNoTracking().Upcoming(now)
                .Where(c => ids.Contains(c.CareRequestId))
                .OrderBy(c => c.StartsAt).ThenBy(c => c.Id)
                .Select(c => new { c.Id, c.CareRequestId, c.CarerId })
                .ToListAsync(cancellationToken))
            .GroupBy(c => c.CareRequestId)
            .ToDictionary(g => g.Key, g => g.First());

        // Reviews (spec §4.12): the reader's own review, whether published or not (a removed one is hidden, like for
        // everyone), and the end of the window, shown to the creator and the carer once a care is completed. Eligibility
        // looks at the cares, never at the request's status.
        var myReviews = (await db.CareReviews.AsNoTracking()
                .Include(r => r.Author).Include(r => r.Subject)
                .Where(r => r.AuthorId == viewerId && r.RemovedAt == null && ids.Contains(r.CareRequestId))
                .ToListAsync(cancellationToken))
            .ToDictionary(r => r.CareRequestId);
        var lastCompleted = (await db.Cares.AsNoTracking()
                .Where(c => c.Status == CareStatus.Completed && ids.Contains(c.CareRequestId))
                .GroupBy(c => c.CareRequestId)
                .Select(g => new { CareRequestId = g.Key, EndsAt = g.Max(c => c.EndsAt) })
                .ToListAsync(cancellationToken))
            .ToDictionary(c => c.CareRequestId, c => c.EndsAt);
        var carerOf = (await db.Cares.AsNoTracking()
                .Where(c => c.CarerId == viewerId && ids.Contains(c.CareRequestId))
                .Select(c => c.CareRequestId)
                .Distinct()
                .ToListAsync(cancellationToken))
            .ToHashSet();

        return requests.Select(r =>
        {
            var manages = CareRules.Manages(r, viewerId);
            var care = currentCares.GetValueOrDefault(r.Id);
            var isParty = r.CreatedById == viewerId || carerOf.Contains(r.Id);
            return Response(
                r,
                target: manages || r.TargetUserId == viewerId ? r.Target : null,
                myApplication: myApplications.GetValueOrDefault(r.Id),
                currentCareId: care is not null && (manages || care.CarerId == viewerId) ? care.Id : null,
                myReview: myReviews.GetValueOrDefault(r.Id),
                reviewDeadline: isParty && lastCompleted.TryGetValue(r.Id, out var endsAt) ? CareReviews.DeadlineOf(endsAt) : null);
        }).ToList();
    }

    /// <summary>One request for one reader; null when it is invisible to them.</summary>
    public static async Task<CareRequestResponse?> ResponseAsync(UzuDbContext db, Guid id, Guid viewerId, DateTimeOffset now, CancellationToken cancellationToken) =>
        (await ResponsesAsync(db, db.CareRequests.VisibleTo(db, viewerId).Where(r => r.Id == id), viewerId, now, cancellationToken)).SingleOrDefault();

    public static CareRequestSummaryResponse Summary(CareRequest request) =>
        Summary(request, request.CreatedBy, request.Dogs.Select(d => d.Dog));

    /// <summary>A summary from its parts, for readers that load them in their own query (the feed).</summary>
    public static CareRequestSummaryResponse Summary(CareRequest request, User? creator, IEnumerable<Dog> dogs) => new(
        request.Id,
        creator is null ? null : UserSummaryResponse.From(creator),
        request.Kind,
        request.Place,
        request.StartsAt,
        request.EndsAt,
        request.RepeatWeekly,
        Dogs(dogs),
        request.IsPublished ? request.AreaLabel : null,
        request.Status);

    private static CareRequestResponse Response(
        CareRequest request,
        User? target,
        CareApplication? myApplication,
        Guid? currentCareId,
        CareReview? myReview,
        DateTimeOffset? reviewDeadline) => new(
        request.Id,
        request.CreatedBy is { } creator ? UserSummaryResponse.From(creator) : null,
        request.Kind,
        request.Place,
        request.StartsAt,
        request.EndsAt,
        request.RepeatWeekly,
        Dogs(request),
        request.IsPublished ? request.AreaLabel : null,
        request.Status,
        request.Note,
        request.RepeatUntil,
        request.SeriesStoppedAt is not null,
        request.IsPublished,
        target is null ? null : UserSummaryResponse.From(target),
        myApplication is null ? null : CareApplicationResponse.From(myApplication),
        currentCareId,
        myReview is null ? null : CareReviewResponse.From(myReview),
        reviewDeadline,
        request.CreatedAt);

    private static List<DogSummaryResponse> Dogs(CareRequest request) => Dogs(request.Dogs.Select(d => d.Dog));

    private static List<DogSummaryResponse> Dogs(IEnumerable<Dog> dogs) =>
        dogs.OrderBy(d => d.Name).ThenBy(d => d.Id).Select(DogSummaryResponse.From).ToList();

    /// <summary>The applications whose candidate is not hidden for <paramref name="viewerId"/> (block in either direction).</summary>
    internal static IQueryable<CareApplication> NotHiddenFor(this IQueryable<CareApplication> applications, UzuDbContext db, Guid viewerId) =>
        applications.WhereNotHidden(db, viewerId, a => a.CarerId);
}
