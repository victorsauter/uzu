using Uzu.Api.Features.Friends;
using Uzu.Api.Features.Users;
using Uzu.Api.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;

namespace Uzu.Api.Features.Care;

/// <summary>
/// The ranked candidates of a request (V2 spec §4.11, ADR 0053 point 6), as its managers see them. Every criterion is
/// relative to the request's <b>creator</b>, whoever reads the list: friends of the creator first
/// (<see cref="FriendQueries"/>), then more friends in common with the creator, then more walks done together
/// (<see cref="UserStats"/>), then a higher average rating, then a shorter distance between areas (the request's copied
/// cell, otherwise the creator's area, and the candidate's area; without an area, last). Ties keep the order of the
/// applications.
/// </summary>
/// <remarks>
/// The rating is the average of the published reviews a candidate received (<see cref="RatingsAsync"/>), as the reader
/// may count them; a candidate without review ranks after those with one.
/// </remarks>
public static class CareCandidates
{
    /// <summary>One candidate with the criteria of the ranking.</summary>
    public sealed record RankedCandidate(
        CareApplication Application,
        bool IsFriend,
        int MutualFriendCount,
        int WalksTogether,
        ReviewSummaryResponse? Reviews,
        double? DistanceMeters)
    {
        /// <summary>Neither a friend of the creator nor someone who did a walk with them: « Proposer une balade d'abord ».</summary>
        public bool SuggestWalkFirst => !IsFriend && WalksTogether == 0;
    }

    /// <summary>Sorts candidates by the rules of the specification (see the class summary).</summary>
    public static IEnumerable<RankedCandidate> Rank(IEnumerable<RankedCandidate> candidates) =>
        candidates
            .OrderByDescending(c => c.IsFriend)
            .ThenByDescending(c => c.MutualFriendCount)
            .ThenByDescending(c => c.WalksTogether)
            .ThenBy(c => c.Reviews?.Average is null)
            .ThenByDescending(c => c.Reviews?.Average)
            .ThenBy(c => c.DistanceMeters is null)
            .ThenBy(c => c.DistanceMeters)
            .ThenBy(c => c.Application.CreatedAt)
            .ThenBy(c => c.Application.Id);

    /// <summary>
    /// The applications of <paramref name="request"/> (any status) whose candidate is not hidden for
    /// <paramref name="viewerId"/>, ranked.
    /// </summary>
    public static async Task<List<CandidateResponse>> ListAsync(
        UzuDbContext db, CareRequest request, Guid viewerId, DateTimeOffset now, CancellationToken cancellationToken)
    {
        var applications = await db.CareApplications.AsNoTracking()
            .Where(a => a.CareRequestId == request.Id)
            .NotHiddenFor(db, viewerId)
            .Include(a => a.Carer)
            .Include(a => a.Conversation)
            .ToListAsync(cancellationToken);
        if (applications.Count == 0)
        {
            return [];
        }

        var candidateIds = applications.Select(a => a.CarerId).ToList();
        var friends = new HashSet<Guid>();
        var mutual = new Dictionary<Guid, int>();
        var walks = new Dictionary<Guid, int>();
        if (request.CreatedById is { } creatorId)
        {
            var creatorFriends = FriendQueries.FriendIdsOf(db, creatorId);
            friends = (await creatorFriends.Where(id => candidateIds.Contains(id)).ToListAsync(cancellationToken)).ToHashSet();

            // Friends in common: edges from a candidate to one of the creator's friends.
            mutual = await FriendQueries.AcceptedEdges(db)
                .Where(e => candidateIds.Contains(e.UserId) && creatorFriends.Contains(e.FriendId))
                .GroupBy(e => e.UserId)
                .Select(g => new { UserId = g.Key, Count = g.Count() })
                .ToDictionaryAsync(g => g.UserId, g => g.Count, cancellationToken);

            // Walks done together: the creator's walk buddies among the candidates (the single definition of UserStats).
            walks = await UserStats.WalkBuddiesOf(db, creatorId, now)
                .Where(b => candidateIds.Contains(b.UserId))
                .ToDictionaryAsync(b => b.UserId, b => b.SharedWalks, cancellationToken);
        }

        var ratings = await RatingsAsync(db, candidateIds, viewerId, cancellationToken);
        var distances = await DistancesAsync(db, request, candidateIds, cancellationToken);

        return Rank(applications.Select(a => new RankedCandidate(
                a,
                friends.Contains(a.CarerId),
                mutual.GetValueOrDefault(a.CarerId),
                walks.GetValueOrDefault(a.CarerId),
                ratings.GetValueOrDefault(a.CarerId),
                distances.TryGetValue(a.CarerId, out var distance) ? distance : null)))
            .Select(c => new CandidateResponse(
                CareApplicationResponse.From(c.Application, showConversation: request.CreatedById == viewerId || c.Application.CarerId == viewerId),
                UserSummaryResponse.From(c.Application.Carer),
                c.IsFriend,
                c.MutualFriendCount,
                c.WalksTogether,
                c.SuggestWalkFirst,
                c.Reviews))
            .ToList();
    }

    /// <summary>
    /// The published reviews received by each candidate, as <paramref name="viewerId"/> may count them
    /// (<see cref="CareReviews.SummariesAsync"/>: not removed, author neither suspended nor hidden for the reader), in one
    /// query. A candidate without review is absent (<c>reviews</c> null).
    /// </summary>
    internal static Task<Dictionary<Guid, ReviewSummaryResponse>> RatingsAsync(
        UzuDbContext db, IReadOnlyCollection<Guid> candidateIds, Guid viewerId, CancellationToken cancellationToken) =>
        CareReviews.SummariesAsync(db, candidateIds, viewerId, cancellationToken);

    /// <summary>Distance in metres from the request's cell (or the creator's area) to each candidate's area; absent without one.</summary>
    private static async Task<Dictionary<Guid, double>> DistancesAsync(
        UzuDbContext db, CareRequest request, IReadOnlyCollection<Guid> candidateIds, CancellationToken cancellationToken)
    {
        var point = request.Area ?? (request.CreatedById is { } creatorId
            ? await db.Users.Where(u => u.Id == creatorId).Select(u => u.HomeArea).SingleOrDefaultAsync(cancellationToken)
            : null);
        if (point is null)
        {
            return [];
        }

        return await db.Users
            .Where(u => candidateIds.Contains(u.Id) && u.HomeArea != null)
            .Select(u => new { u.Id, Distance = u.HomeArea!.Distance(point) })
            .ToDictionaryAsync(u => u.Id, u => u.Distance, cancellationToken);
    }
}
