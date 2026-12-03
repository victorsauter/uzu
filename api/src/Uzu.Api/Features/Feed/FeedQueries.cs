using Uzu.Api.Features.Blocks;
using Uzu.Api.Features.Care;
using Uzu.Api.Features.Dogs;
using Uzu.Api.Features.Friends;
using Uzu.Api.Features.Notifications;
using Uzu.Api.Features.Souvenirs;
using Uzu.Api.Features.Users;
using Uzu.Api.Features.Walks;
using Uzu.Api.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using NetTopologySuite.Geometries;

namespace Uzu.Api.Features.Feed;

/// <summary>What one feed page is computed from. <see cref="Point"/> is the reader's point, never stored.</summary>
public sealed record FeedQuery(Guid ViewerId, Point Point, FeedFilter Filter, FeedKey? Before, int Limit, DateTimeOffset Now);

/// <summary>
/// The feed, computed on read with no copy per reader (V2 spec §4.8, ADR 0051): a union of one keyset query per kind
/// of item, merged in memory into one stream ordered by (<c>occurredAt</c>, <c>kind</c>, <c>id</c>), newest first.
/// </summary>
/// <remarks>
/// <para>
/// Each source returns at most <c>limit + 1</c> keys after the cursor, in the stream order: the first <c>limit + 1</c>
/// keys of the merge are therefore exact, and the extra one tells whether a next page exists. Only the items of the
/// page are then loaded in full (souvenirs through <see cref="SouvenirEndpoints.LoadAsync"/>, with no N+1).
/// </para>
/// <para>Who sees what, every rule applied by the database:</para>
/// <list type="bullet">
/// <item><description>
/// <b>Souvenirs</b>: always through <see cref="SouvenirQueries.VisibleTo"/> (removed, suspended or hidden author,
/// audience) and <c>showInFeed</c>. A « Amis seulement » souvenir appears only when its author is a friend (or the
/// reader): it never reaches the feed of a buddy or a neighbour who only sees it as the human of a tagged dog.
/// </description></item>
/// <item><description>
/// <b>People behind the automatic cards</b>: a walk's organizer, or the human through whom a dog is "within the
/// radius", a buddy's or a friend's, must be active and not hidden for the reader (<see cref="BlockQueries.HiddenUserIds"/>,
/// since the extension method does not translate inside a nested subquery). A dog all of whose humans are hidden, or
/// whose only reachable human is suspended, therefore never appears. A care request card follows
/// <see cref="CareRules.VisibleTo"/> and requires an active creator not hidden for the reader.
/// </description></item>
/// <item><description>
/// <b>Positions</b>: a "new dog" card carries the commune of a human (<c>homeAreaLabel</c>), and a care request card
/// the creator's commune (<c>areaLabel</c>), never a point. Humans'
/// areas and souvenir areas are cell centres (ADR 0047): the radius test cannot reveal more than the cell.
/// </description></item>
/// </list>
/// </remarks>
public static class FeedQueries
{
    /// <summary>One page of the feed of <see cref="FeedQuery.ViewerId"/>.</summary>
    public static async Task<FeedPageResponse> PageAsync(UzuDbContext db, FeedQuery query, FeedOptions options, CancellationToken cancellationToken)
    {
        var radiusMeters = options.RadiusKm * 1000;
        var take = query.Limit + 1;
        var keys = new List<FeedKey>(await SouvenirKeysAsync(db, query, radiusMeters, take, cancellationToken));
        if (query.Filter != FeedFilter.Friends)
        {
            keys.AddRange(await NewWalkKeysAsync(db, query, radiusMeters, options.NewWalkDays, take, cancellationToken));
            keys.AddRange(await NewDogKeysAsync(db, query, radiusMeters, options.NewDogDays, take, cancellationToken));
            keys.AddRange(await BirthdayKeysAsync(db, query, radiusMeters, take, cancellationToken));
            keys.AddRange(await CareRequestKeysAsync(db, query, radiusMeters, take, cancellationToken));
        }

        keys.Sort();
        var page = keys.Take(query.Limit).ToList();
        var next = keys.Count > query.Limit ? FeedCursor.Encode(page[^1]) : null;
        return new FeedPageResponse(await LoadItemsAsync(db, query, radiusMeters, page, cancellationToken), next);
    }

    /// <summary>
    /// The birthdays celebrated on <paramref name="today"/> (Paris date): the same month and day, and, on 28 February of
    /// a non-leap year, the dogs born on 29 February.
    /// </summary>
    public static IReadOnlyList<(int Month, int Day)> BirthdaysOn(DateOnly today) =>
        today is { Month: 2, Day: 28 } && !DateTime.IsLeapYear(today.Year)
            ? [(2, 28), (2, 29)]
            : [(today.Month, today.Day)];

    /// <summary>Midnight, Paris time, of <paramref name="today"/>: the instant of its birthday cards.</summary>
    public static DateTimeOffset MidnightInParis(DateOnly today)
    {
        var local = today.ToDateTime(TimeOnly.MinValue);
        return new DateTimeOffset(local, ParisZone.GetUtcOffset(local)).ToUniversalTime();
    }

    private static readonly TimeZoneInfo ParisZone = TimeZoneInfo.FindSystemTimeZoneById(WalkSeries.DefaultTimeZone);

    /// <summary>
    /// The walk buddies of <paramref name="viewerId"/> (spec §4.5): the other people present on a walk done with them.
    /// Hidden people are removed by each source, deleted accounts are gone by construction.
    /// </summary>
    private static IQueryable<Guid> BuddyIds(UzuDbContext db, Guid viewerId, DateTimeOffset now)
    {
        var myWalks = UserStats.WalkIdsDoneBy(db, viewerId, now);
        return UserStats.PresencesOnWalksDone(db, now)
            .Where(p => p.UserId != viewerId && myWalks.Contains(p.WalkId))
            .Select(p => p.UserId);
    }

    private static async Task<List<FeedKey>> SouvenirKeysAsync(
        UzuDbContext db, FeedQuery query, double radiusMeters, int take, CancellationToken cancellationToken)
    {
        var viewerId = query.ViewerId;
        var point = query.Point;
        var friends = FriendQueries.FriendIdsOf(db, viewerId);
        var souvenirs = SouvenirQueries.VisibleTo(db, viewerId)
            .Where(s => s.ShowInFeed)
            .Where(s => s.Audience == SouvenirAudience.Members || s.AuthorId == viewerId || friends.Contains(s.AuthorId));
        switch (query.Filter)
        {
            case FeedFilter.Nearby:
                souvenirs = souvenirs.Where(s => s.Area != null && s.Area.IsWithinDistance(point, radiusMeters));
                break;
            case FeedFilter.Friends:
                souvenirs = souvenirs.Where(s => friends.Contains(s.AuthorId));
                break;
            default:
                var buddies = BuddyIds(db, viewerId, query.Now);
                souvenirs = souvenirs.Where(s => (s.Area != null && s.Area.IsWithinDistance(point, radiusMeters))
                    || friends.Contains(s.AuthorId)
                    || buddies.Contains(s.AuthorId));
                break;
        }

        if (query.Before is { } before)
        {
            souvenirs = Compare(FeedItemKind.Souvenir, before.Kind) switch
            {
                < 0 => souvenirs.Where(s => s.CreatedAt <= before.At),
                > 0 => souvenirs.Where(s => s.CreatedAt < before.At),
                _ => souvenirs.Where(s => EF.Functions.LessThan(ValueTuple.Create(s.CreatedAt, s.Id), ValueTuple.Create(before.At, before.Id))),
            };
        }

        var rows = await souvenirs
            .OrderByDescending(s => s.CreatedAt).ThenByDescending(s => s.Id)
            .Take(take)
            .Select(s => new { s.CreatedAt, s.Id })
            .ToListAsync(cancellationToken);
        return rows.Select(r => new FeedKey(r.CreatedAt, FeedItemKind.Souvenir, r.Id)).ToList();
    }

    /// <summary>
    /// Scheduled walks, created at most <paramref name="days"/> days ago, not started, within the radius, whose
    /// organizer is active and not hidden for the reader. <c>GET /walks</c> and the map keep the V1 rule instead.
    /// </summary>
    private static async Task<List<FeedKey>> NewWalkKeysAsync(
        UzuDbContext db, FeedQuery query, double radiusMeters, int days, int take, CancellationToken cancellationToken)
    {
        var now = query.Now;
        var point = query.Point;
        var since = now.AddDays(-days);
        var hidden = BlockQueries.HiddenUserIds(db, query.ViewerId);
        var walks = db.Walks.Where(w => w.Status == WalkStatus.Scheduled
            && w.StartsAt > now
            && w.CreatedAt >= since
            && w.Location.IsWithinDistance(point, radiusMeters)
            && w.OrganizerId != null
            && w.Organizer!.Status == UserStatus.Active
            && !hidden.Contains(w.OrganizerId.Value));
        if (query.Before is { } before)
        {
            walks = Compare(FeedItemKind.NewWalk, before.Kind) switch
            {
                < 0 => walks.Where(w => w.CreatedAt <= before.At),
                > 0 => walks.Where(w => w.CreatedAt < before.At),
                _ => walks.Where(w => EF.Functions.LessThan(ValueTuple.Create(w.CreatedAt, w.Id), ValueTuple.Create(before.At, before.Id))),
            };
        }

        var rows = await walks
            .OrderByDescending(w => w.CreatedAt).ThenByDescending(w => w.Id)
            .Take(take)
            .Select(w => new { w.CreatedAt, w.Id })
            .ToListAsync(cancellationToken);
        return rows.Select(r => new FeedKey(r.CreatedAt, FeedItemKind.NewWalk, r.Id)).ToList();
    }

    /// <summary>
    /// The links through which a dog is "within the radius" for the reader: humans whose area is within the radius,
    /// active and not hidden for the reader.
    /// </summary>
    private static IQueryable<DogMember> NearbyVisibleMembers(UzuDbContext db, FeedQuery query, double radiusMeters)
    {
        var point = query.Point;
        var hidden = BlockQueries.HiddenUserIds(db, query.ViewerId);
        return db.DogMembers.Where(m => m.User.Status == UserStatus.Active
            && m.User.HomeArea != null
            && m.User.HomeArea.IsWithinDistance(point, radiusMeters)
            && !hidden.Contains(m.UserId));
    }

    private static async Task<List<FeedKey>> NewDogKeysAsync(
        UzuDbContext db, FeedQuery query, double radiusMeters, int days, int take, CancellationToken cancellationToken)
    {
        var since = query.Now.AddDays(-days);
        var nearby = NearbyVisibleMembers(db, query, radiusMeters);
        var dogs = db.Dogs.Where(d => d.CreatedAt >= since && nearby.Any(m => m.DogId == d.Id));
        if (query.Before is { } before)
        {
            dogs = Compare(FeedItemKind.NewDog, before.Kind) switch
            {
                < 0 => dogs.Where(d => d.CreatedAt <= before.At),
                > 0 => dogs.Where(d => d.CreatedAt < before.At),
                _ => dogs.Where(d => EF.Functions.LessThan(ValueTuple.Create(d.CreatedAt, d.Id), ValueTuple.Create(before.At, before.Id))),
            };
        }

        var rows = await dogs
            .OrderByDescending(d => d.CreatedAt).ThenByDescending(d => d.Id)
            .Take(take)
            .Select(d => new { d.CreatedAt, d.Id })
            .ToListAsync(cancellationToken);
        return rows.Select(r => new FeedKey(r.CreatedAt, FeedItemKind.NewDog, r.Id)).ToList();
    }

    /// <summary>
    /// Dogs whose birthday is today, Paris time, reachable through an active human not hidden for the reader whose
    /// area is within the radius, or who is a walk buddy or a friend of the reader (with <c>Nearby</c>: within the
    /// radius only). Born before today: a dog born today has no birthday yet.
    /// </summary>
    private static async Task<List<FeedKey>> BirthdayKeysAsync(
        UzuDbContext db, FeedQuery query, double radiusMeters, int take, CancellationToken cancellationToken)
    {
        var today = ParisTime.DateOf(query.Now);
        var at = MidnightInParis(today);
        var dates = BirthdaysOn(today);
        var (month, day) = dates[0];
        var leapDay = dates.Count > 1;

        var dogs = db.Dogs.Where(d => d.BirthDate != null && d.BirthDate < today
            && ((d.BirthDate.Value.Month == month && d.BirthDate.Value.Day == day)
                || (leapDay && d.BirthDate.Value.Month == 2 && d.BirthDate.Value.Day == 29)));
        if (query.Before is { } before)
        {
            var comparison = at.CompareTo(before.At);
            if (comparison > 0 || (comparison == 0 && Compare(FeedItemKind.DogBirthday, before.Kind) > 0))
            {
                return [];
            }

            if (comparison == 0 && before.Kind == FeedItemKind.DogBirthday)
            {
                var beforeId = before.Id;
                dogs = dogs.Where(d => d.Id.CompareTo(beforeId) < 0);
            }
        }

        var point = query.Point;
        var viewerId = query.ViewerId;
        var hidden = BlockQueries.HiddenUserIds(db, viewerId);
        IQueryable<DogMember> reachable;
        if (query.Filter == FeedFilter.Nearby)
        {
            // « Autour de moi »: within the radius only, like its souvenirs (a distant friend is not included).
            reachable = NearbyVisibleMembers(db, query, radiusMeters);
        }
        else
        {
            var friends = FriendQueries.FriendIdsOf(db, viewerId);
            var buddies = BuddyIds(db, viewerId, query.Now);
            reachable = db.DogMembers.Where(m => m.User.Status == UserStatus.Active
                && !hidden.Contains(m.UserId)
                && ((m.User.HomeArea != null && m.User.HomeArea.IsWithinDistance(point, radiusMeters))
                    || friends.Contains(m.UserId)
                    || buddies.Contains(m.UserId)));
        }

        var ids = await dogs.Where(d => reachable.Any(m => m.DogId == d.Id))
            .OrderByDescending(d => d.Id)
            .Take(take)
            .Select(d => d.Id)
            .ToListAsync(cancellationToken);
        return ids.Select(id => new FeedKey(at, FeedItemKind.DogBirthday, id)).ToList();
    }

    /// <summary>
    /// Published care requests (spec §4.8, §4.11), <c>Open</c>, not started, whose cell is within the radius, whose
    /// creator is active and not hidden for the reader, read through <see cref="CareRules.VisibleTo"/>. The card shows
    /// the request summary, whose only place is the creator's commune.
    /// </summary>
    private static async Task<List<FeedKey>> CareRequestKeysAsync(
        UzuDbContext db, FeedQuery query, double radiusMeters, int take, CancellationToken cancellationToken)
    {
        var now = query.Now;
        var point = query.Point;
        var hidden = BlockQueries.HiddenUserIds(db, query.ViewerId);
        var requests = db.CareRequests.VisibleTo(db, query.ViewerId)
            .Where(r => r.IsPublished
                && r.Status == CareRequestStatus.Open
                && r.StartsAt > now
                && r.Area != null
                && r.Area.IsWithinDistance(point, radiusMeters)
                && r.CreatedById != null
                && r.CreatedBy!.Status == UserStatus.Active
                && !hidden.Contains(r.CreatedById.Value));
        if (query.Before is { } before)
        {
            requests = Compare(FeedItemKind.CareRequest, before.Kind) switch
            {
                < 0 => requests.Where(r => r.CreatedAt <= before.At),
                > 0 => requests.Where(r => r.CreatedAt < before.At),
                _ => requests.Where(r => EF.Functions.LessThan(ValueTuple.Create(r.CreatedAt, r.Id), ValueTuple.Create(before.At, before.Id))),
            };
        }

        var rows = await requests
            .OrderByDescending(r => r.CreatedAt).ThenByDescending(r => r.Id)
            .Take(take)
            .Select(r => new { r.CreatedAt, r.Id })
            .ToListAsync(cancellationToken);
        return rows.Select(r => new FeedKey(r.CreatedAt, FeedItemKind.CareRequest, r.Id)).ToList();
    }

    /// <summary>
    /// Loads the items of a page, in its order. An item that disappeared between the two steps (deleted meanwhile) is
    /// left out; the cursor still continues after the last key.
    /// </summary>
    private static async Task<List<FeedItemResponse>> LoadItemsAsync(
        UzuDbContext db, FeedQuery query, double radiusMeters, List<FeedKey> page, CancellationToken cancellationToken)
    {
        var viewerId = query.ViewerId;
        var point = query.Point;

        var souvenirIds = IdsOf(page, FeedItemKind.Souvenir);
        var souvenirs = souvenirIds.Count == 0
            ? new Dictionary<Guid, SouvenirResponse>()
            : (await SouvenirEndpoints.LoadAsync(
                db, viewerId, SouvenirQueries.VisibleTo(db, viewerId).Where(s => souvenirIds.Contains(s.Id)), cancellationToken))
                .ToDictionary(s => s.Id);

        var walkIds = IdsOf(page, FeedItemKind.NewWalk);
        var walks = walkIds.Count == 0
            ? new Dictionary<Guid, WalkSearchResult>()
            : (await db.Walks.AsNoTracking()
                .Where(w => walkIds.Contains(w.Id))
                .Select(w => new
                {
                    // Same projection as WalkQueries.ToRows, plus the distance (EF cannot compose on a projected record).
                    Row = new WalkRow(
                        w,
                        w.Organizer,
                        w.Registrations.Count(r => r.Status == RegistrationStatus.Accepted),
                        w.Series != null && w.Series.Active,
                        w.Organization != null ? w.Organization.Name : null,
                        db.Blocks.Any(b => b.BlockerId == viewerId
                            && (b.BlockedId == w.OrganizerId
                                || w.Registrations.Any(r => r.Status == RegistrationStatus.Accepted && r.UserId == b.BlockedId)))),
                    Distance = w.Location.Distance(point),
                })
                .ToListAsync(cancellationToken))
                .ToDictionary(r => r.Row.Walk.Id, r => WalkSearchResult.From(r.Row, r.Distance, LaterLotFields.For(r.Row)));

        var newDogIds = IdsOf(page, FeedItemKind.NewDog);
        var dogIds = newDogIds.Concat(IdsOf(page, FeedItemKind.DogBirthday)).Distinct().ToList();
        var dogs = dogIds.Count == 0
            ? new Dictionary<Guid, Dog>()
            : await db.Dogs.AsNoTracking().Where(d => dogIds.Contains(d.Id)).ToDictionaryAsync(d => d.Id, cancellationToken);

        // The commune of the nearest human through whom the dog is within the radius (then the oldest link): a label only.
        var labels = newDogIds.Count == 0
            ? new Dictionary<Guid, string?>()
            : (await NearbyVisibleMembers(db, query, radiusMeters)
                .Where(m => newDogIds.Contains(m.DogId))
                .Select(m => new { m.DogId, Label = m.User.HomeAreaLabel, Distance = m.User.HomeArea!.Distance(point), m.CreatedAt })
                .ToListAsync(cancellationToken))
                .GroupBy(m => m.DogId)
                .ToDictionary(g => g.Key, string? (g) => g.OrderBy(m => m.Distance).ThenBy(m => m.CreatedAt).First().Label);

        var careRequestIds = IdsOf(page, FeedItemKind.CareRequest);
        var careRequests = careRequestIds.Count == 0
            ? new Dictionary<Guid, CareRequestSummaryResponse>()
            : (await CareRequestViews.SummariesAsync(db.CareRequests.VisibleTo(db, viewerId).Where(r => careRequestIds.Contains(r.Id)), cancellationToken))
                .ToDictionary(r => r.Id);

        var items = new List<FeedItemResponse>(page.Count);
        foreach (var key in page)
        {
            var item = key.Kind switch
            {
                FeedItemKind.Souvenir when souvenirs.TryGetValue(key.Id, out var souvenir) =>
                    new FeedItemResponse(key.Kind, key.At, souvenir, null, null, null, null),
                FeedItemKind.NewWalk when walks.TryGetValue(key.Id, out var walk) =>
                    new FeedItemResponse(key.Kind, key.At, null, walk, null, null, null),
                FeedItemKind.NewDog when dogs.TryGetValue(key.Id, out var dog) && labels.TryGetValue(key.Id, out var label) =>
                    new FeedItemResponse(key.Kind, key.At, null, null, DogSummaryResponse.From(dog), label, null),
                FeedItemKind.DogBirthday when dogs.TryGetValue(key.Id, out var dog) =>
                    new FeedItemResponse(key.Kind, key.At, null, null, DogSummaryResponse.From(dog), null, null),
                FeedItemKind.CareRequest when careRequests.TryGetValue(key.Id, out var careRequest) =>
                    new FeedItemResponse(key.Kind, key.At, null, null, null, null, careRequest),
                _ => null,
            };
            if (item is not null)
            {
                items.Add(item);
            }
        }

        return items;
    }

    /// <summary>The order of two kinds by their value (negative: <paramref name="a"/> is lower).</summary>
    private static int Compare(FeedItemKind a, FeedItemKind b) => ((int)a).CompareTo((int)b);

    private static List<Guid> IdsOf(List<FeedKey> page, FeedItemKind kind) =>
        page.Where(k => k.Kind == kind).Select(k => k.Id).ToList();
}
