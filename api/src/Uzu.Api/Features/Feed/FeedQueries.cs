using Uzu.Api.Features.Blocks;
using Uzu.Api.Features.Care;
using Uzu.Api.Features.Dogs;
using Uzu.Api.Features.Friends;
using Uzu.Api.Features.Notifications;
using Uzu.Api.Features.Photos;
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
/// of item, merged into one stream ordered by (<c>occurredAt</c>, <c>kind</c>, <c>id</c>), newest first.
/// </summary>
/// <remarks>
/// <para>
/// Each source returns at most <c>limit + 1</c> keys after the cursor, in the stream order: the first <c>limit + 1</c>
/// keys of the merge are therefore exact, and the extra one tells whether a next page exists. A page is two database
/// commands whatever its content (the API and the database may be far apart, so round trips are what costs): the
/// sources are merged with <c>UNION ALL</c>, ordered and cut by the database, and each key of the page is joined to the
/// content of its item (one single-row subquery per kind, so the kinds never multiply each other's rows); then the lists
/// inside the items come in one more <c>UNION ALL</c>. The viewer's hidden people, friends and buddies are subqueries of
/// these commands, evaluated by the database on every request: nothing about visibility is kept between requests.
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
    /// <summary>
    /// One page of the feed of <see cref="FeedQuery.ViewerId"/>, in two database commands whatever its content: the keys
    /// of every source merged and cut to the page by the database, each joined to the content of its item; then the
    /// lists inside the items of the page (photos and dogs of souvenirs, dogs of care requests), when there are any.
    /// </summary>
    public static async Task<FeedPageResponse> PageAsync(UzuDbContext db, FeedQuery query, FeedOptions options, CancellationToken cancellationToken)
    {
        var radiusMeters = options.RadiusKm * 1000;
        var take = query.Limit + 1;
        var keys = SouvenirKeys(db, query, radiusMeters, take);
        if (query.Filter != FeedFilter.Friends)
        {
            keys = keys
                .Concat(NewWalkKeys(db, query, radiusMeters, options.NewWalkDays, take))
                .Concat(NewDogKeys(db, query, radiusMeters, options.NewDogDays, take))
                .Concat(CareRequestKeys(db, query, radiusMeters, take));
            if (BirthdayKeys(db, query, radiusMeters, take) is { } birthdays)
            {
                keys = keys.Concat(birthdays);
            }
        }

        // The stream order (FeedKey), applied by the database: newest first, then the highest kind, then the highest id.
        // The rows of the page are sorted again here by the same key, which agrees with PostgreSQL's order.
        var page = keys
            .OrderByDescending(k => k.At).ThenByDescending(k => k.Kind).ThenByDescending(k => k.Id)
            .Take(take);
        var rows = (await LoadItems(db, query, radiusMeters, page).ToListAsync(cancellationToken))
            .Select(r => (Key: new FeedKey(r.At, (FeedItemKind)r.Kind, r.Id), Row: r))
            .OrderBy(r => r.Key)
            .ToList();

        var onPage = rows.Take(query.Limit).ToList();
        var next = rows.Count > query.Limit ? FeedCursor.Encode(onPage[^1].Key) : null;
        var parts = await LoadPartsAsync(db, query.ViewerId, onPage.Select(r => r.Row).ToList(), cancellationToken);
        var items = onPage.Select(r => ToItem(r.Key, r.Row, parts)).OfType<FeedItemResponse>().ToList();
        return new FeedPageResponse(items, next);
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

    /// <summary>
    /// The number of feed cards of kinds <c>Souvenir</c> and <c>NewWalk</c> that appeared in the « Tout » feed of
    /// <paramref name="viewerId"/> after <paramref name="since"/> and up to <paramref name="now"/>, the reader's own
    /// items left out (the feed greeting, <c>POST /feed/visit</c>). The cards are the feed's own sources
    /// (<see cref="FeedSouvenirs"/>, <see cref="FeedNewWalks"/>), so every visibility rule of the feed applies. Counts at
    /// most <paramref name="cap"/> + 1 items, in one database command: above <paramref name="cap"/>, only "more" matters.
    /// </summary>
    public static Task<int> NewCountAsync(
        UzuDbContext db, Guid viewerId, Point point, DateTimeOffset since, DateTimeOffset now, FeedOptions options, int cap, CancellationToken cancellationToken)
    {
        var radiusMeters = options.RadiusKm * 1000;
        var query = new FeedQuery(viewerId, point, FeedFilter.All, null, cap, now);
        var souvenirs = FeedSouvenirs(db, query, radiusMeters)
            .Where(s => s.CreatedAt > since && s.CreatedAt <= now && s.AuthorId != viewerId)
            .Select(s => s.Id)
            .Take(cap + 1);
        var walks = FeedNewWalks(db, query, radiusMeters, options.NewWalkDays)
            .Where(w => w.CreatedAt > since && w.CreatedAt <= now && w.OrganizerId != viewerId)
            .Select(w => w.Id)
            .Take(cap + 1);
        return souvenirs.Concat(walks).CountAsync(cancellationToken);
    }

    /// <summary>
    /// The souvenirs of the feed for <see cref="FeedQuery.Filter"/>, before any cursor: visible to the reader
    /// (<see cref="SouvenirQueries.VisibleTo"/>), <c>showInFeed</c>, « Amis seulement » only from a friend or the reader,
    /// and the area, friend and buddy conditions of the filter.
    /// </summary>
    private static IQueryable<Souvenir> FeedSouvenirs(UzuDbContext db, FeedQuery query, double radiusMeters)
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

        return souvenirs;
    }

    private static IQueryable<FeedKeyRow> SouvenirKeys(UzuDbContext db, FeedQuery query, double radiusMeters, int take)
    {
        var souvenirs = FeedSouvenirs(db, query, radiusMeters);
        if (query.Before is { } before)
        {
            souvenirs = Compare(FeedItemKind.Souvenir, before.Kind) switch
            {
                < 0 => souvenirs.Where(s => s.CreatedAt <= before.At),
                > 0 => souvenirs.Where(s => s.CreatedAt < before.At),
                _ => souvenirs.Where(s => EF.Functions.LessThan(ValueTuple.Create(s.CreatedAt, s.Id), ValueTuple.Create(before.At, before.Id))),
            };
        }

        return souvenirs
            .OrderByDescending(s => s.CreatedAt).ThenByDescending(s => s.Id)
            .Take(take)
            .Select(s => new FeedKeyRow { At = s.CreatedAt, Kind = SouvenirKind, Id = s.Id });
    }

    /// <summary>
    /// Scheduled walks, created at most <paramref name="days"/> days ago, not started, within the radius, whose
    /// organizer is active and not hidden for the reader. <c>GET /walks</c> and the map keep the V1 rule instead.
    /// </summary>
    private static IQueryable<Walk> FeedNewWalks(UzuDbContext db, FeedQuery query, double radiusMeters, int days)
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
        return walks;
    }

    private static IQueryable<FeedKeyRow> NewWalkKeys(UzuDbContext db, FeedQuery query, double radiusMeters, int days, int take)
    {
        var walks = FeedNewWalks(db, query, radiusMeters, days);
        if (query.Before is { } before)
        {
            walks = Compare(FeedItemKind.NewWalk, before.Kind) switch
            {
                < 0 => walks.Where(w => w.CreatedAt <= before.At),
                > 0 => walks.Where(w => w.CreatedAt < before.At),
                _ => walks.Where(w => EF.Functions.LessThan(ValueTuple.Create(w.CreatedAt, w.Id), ValueTuple.Create(before.At, before.Id))),
            };
        }

        return walks
            .OrderByDescending(w => w.CreatedAt).ThenByDescending(w => w.Id)
            .Take(take)
            .Select(w => new FeedKeyRow { At = w.CreatedAt, Kind = NewWalkKind, Id = w.Id });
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

    private static IQueryable<FeedKeyRow> NewDogKeys(UzuDbContext db, FeedQuery query, double radiusMeters, int days, int take)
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

        return dogs
            .OrderByDescending(d => d.CreatedAt).ThenByDescending(d => d.Id)
            .Take(take)
            .Select(d => new FeedKeyRow { At = d.CreatedAt, Kind = NewDogKind, Id = d.Id });
    }

    /// <summary>
    /// Dogs whose birthday is today, Paris time, reachable through an active human not hidden for the reader whose
    /// area is within the radius, or who is a walk buddy or a friend of the reader (with <c>Nearby</c>: within the
    /// radius only). Born before today: a dog born today has no birthday yet. Null when the cursor is already past
    /// today's birthday cards.
    /// </summary>
    private static IQueryable<FeedKeyRow>? BirthdayKeys(UzuDbContext db, FeedQuery query, double radiusMeters, int take)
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
                return null;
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

        return dogs.Where(d => reachable.Any(m => m.DogId == d.Id))
            .OrderByDescending(d => d.Id)
            .Take(take)
            .Select(d => new FeedKeyRow { At = at, Kind = DogBirthdayKind, Id = d.Id });
    }

    /// <summary>
    /// Published care requests (spec §4.8, §4.11), <c>Open</c>, not started, whose cell is within the radius, whose
    /// creator is active and not hidden for the reader, read through <see cref="CareRules.VisibleTo"/>. The card shows
    /// the request summary, whose only place is the creator's commune.
    /// </summary>
    private static IQueryable<FeedKeyRow> CareRequestKeys(UzuDbContext db, FeedQuery query, double radiusMeters, int take)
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

        return requests
            .OrderByDescending(r => r.CreatedAt).ThenByDescending(r => r.Id)
            .Take(take)
            .Select(r => new FeedKeyRow { At = r.CreatedAt, Kind = CareRequestKind, Id = r.Id });
    }

    /// <summary>
    /// Joins each key of <paramref name="page"/> to the content of its item, in the same command: one single-row subquery
    /// per kind, matched on the kind and the id, so only the subquery of the item's kind returns a row and the kinds never
    /// multiply each other's rows. Souvenirs are read through <see cref="SouvenirQueries.VisibleTo"/> and care requests
    /// through <see cref="CareRules.VisibleTo"/> again, as their detail would be. The lists inside an item come from
    /// <see cref="LoadPartsAsync"/> (EF Core cannot nest a list under a row of a <c>UNION</c>).
    /// </summary>
    private static IQueryable<FeedItemRow> LoadItems(UzuDbContext db, FeedQuery query, double radiusMeters, IQueryable<FeedKeyRow> page)
    {
        var viewerId = query.ViewerId;
        var point = query.Point;

        // Subqueries kept in variables: EF Core cannot translate the method calls inside the lambda.
        var souvenirs = SouvenirQueries.VisibleTo(db, viewerId);
        var paws = SouvenirQueries.VisiblePaws(db, viewerId);
        var comments = SouvenirQueries.VisibleComments(db, viewerId);
        var nearby = NearbyVisibleMembers(db, query, radiusMeters);
        var careRequests = db.CareRequests.VisibleTo(db, viewerId);

        return page.Select(k => new FeedItemRow
        {
            At = k.At,
            Kind = k.Kind,
            Id = k.Id,
            Souvenir = souvenirs
                .Where(s => k.Kind == SouvenirKind && s.Id == k.Id)
                .Select(s => new FeedSouvenirRow
                {
                    Souvenir = s,
                    Author = s.Author,
                    Walk = s.Walk == null ? null : new SouvenirWalkResponse(s.Walk.Id, s.Walk.Title, s.Walk.StartsAt),
                    PawCount = paws.Count(r => r.SouvenirId == s.Id),
                    PawedByMe = db.SouvenirReactions.Any(r => r.UserId == viewerId && r.SouvenirId == s.Id),
                    CommentCount = comments.Count(c => c.SouvenirId == s.Id),
                })
                .FirstOrDefault(),
            Walk = db.Walks
                .Where(w => k.Kind == NewWalkKind && w.Id == k.Id)
                .Select(w => new FeedWalkRow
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
                .FirstOrDefault(),
            Dog = db.Dogs.FirstOrDefault(d => (k.Kind == NewDogKind || k.Kind == DogBirthdayKind) && d.Id == k.Id),

            // The commune of the nearest human through whom the dog is within the radius (then the oldest link): a label only.
            NewDogArea = nearby
                .Where(m => k.Kind == NewDogKind && m.DogId == k.Id)
                .OrderBy(m => m.User.HomeArea!.Distance(point)).ThenBy(m => m.CreatedAt)
                .Select(m => new FeedAreaRow { Label = m.User.HomeAreaLabel })
                .FirstOrDefault(),
            CareRequest = careRequests
                .Where(r => k.Kind == CareRequestKind && r.Id == k.Id)
                .Select(r => new FeedCareRequestRow { Request = r, Creator = r.CreatedBy })
                .FirstOrDefault(),
        });
    }

    /// <summary>
    /// The lists inside the items of a page, in one command: the photos of its souvenirs not removed, the tags of its
    /// souvenirs whose dog is not hidden for the reader (a dog all of whose humans are hidden, <see cref="DogQueries.IsHidden"/>),
    /// and the dogs of its care requests. No command when the page has neither souvenir nor care request.
    /// </summary>
    private static async Task<ILookup<(int Kind, Guid OwnerId), FeedPartRow>> LoadPartsAsync(
        UzuDbContext db, Guid viewerId, List<FeedItemRow> page, CancellationToken cancellationToken)
    {
        var souvenirIds = page.Where(r => r.Souvenir is not null).Select(r => r.Id).ToList();
        var careRequestIds = page.Where(r => r.CareRequest is not null).Select(r => r.Id).ToList();
        if (souvenirIds.Count == 0 && careRequestIds.Count == 0)
        {
            return Array.Empty<FeedPartRow>().ToLookup(p => (p.Kind, p.OwnerId));
        }

        var hidden = BlockQueries.HiddenUserIds(db, viewerId);
        var photos = db.Photos
            .Where(p => p.SouvenirId != null && souvenirIds.Contains(p.SouvenirId.Value) && p.RemovedAt == null)
            .Select(p => new FeedPartRow
            {
                Kind = PhotoPart,
                OwnerId = p.SouvenirId!.Value,
                Id = p.Id,
                TaggedAt = null,
                Position = p.Position,
                FileName = p.FileName,
                ThumbnailFileName = p.ThumbnailFileName,
                VariantFileName = p.SmallThumbnailFileName,
                Placeholder = p.Placeholder,
                Width = p.Width,
                Height = p.Height,
                Name = null,
                PhotoFileName = null,
                Size = null,
                LegalCategory = null,
            });
        var tags = db.SouvenirDogs
            .Where(d => souvenirIds.Contains(d.SouvenirId)
                && !(d.Dog.Members.Any() && d.Dog.Members.All(m => hidden.Contains(m.UserId))))
            .Select(d => new FeedPartRow
            {
                Kind = TagPart,
                OwnerId = d.SouvenirId,
                Id = d.DogId,
                TaggedAt = d.CreatedAt,
                Position = 0,
                FileName = null,
                ThumbnailFileName = null,
                VariantFileName = d.Dog.PhotoThumbnailFileName,
                Placeholder = d.Dog.PhotoPlaceholder,
                Width = 0,
                Height = 0,
                Name = d.Dog.Name,
                PhotoFileName = d.Dog.PhotoFileName,
                Size = d.Dog.Size,
                LegalCategory = d.Dog.LegalCategory,
            });
        var careDogs = db.CareRequestDogs
            .Where(d => careRequestIds.Contains(d.CareRequestId))
            .Select(d => new FeedPartRow
            {
                Kind = CareDogPart,
                OwnerId = d.CareRequestId,
                Id = d.DogId,
                TaggedAt = null,
                Position = 0,
                FileName = null,
                ThumbnailFileName = null,
                VariantFileName = d.Dog.PhotoThumbnailFileName,
                Placeholder = d.Dog.PhotoPlaceholder,
                Width = 0,
                Height = 0,
                Name = d.Dog.Name,
                PhotoFileName = d.Dog.PhotoFileName,
                Size = d.Dog.Size,
                LegalCategory = d.Dog.LegalCategory,
            });
        // Dogs first: the columns of a UNION take the type of its first query, and the enumerations are stored as text.
        return (await tags.Concat(careDogs).Concat(photos).ToListAsync(cancellationToken)).ToLookup(p => (p.Kind, p.OwnerId));
    }

    /// <summary>The item of one key, or null when its content is gone (or, for a new dog, no human puts it within the radius).</summary>
    private static FeedItemResponse? ToItem(FeedKey key, FeedItemRow row, ILookup<(int Kind, Guid OwnerId), FeedPartRow> parts) => key.Kind switch
    {
        FeedItemKind.Souvenir when row.Souvenir is { } s => new FeedItemResponse(
            key.Kind,
            key.At,
            SouvenirQueries.ToResponse(
                s.Souvenir,
                s.Author,
                s.Walk,
                parts[(PhotoPart, row.Id)].Select(p => p.ToPhoto()),
                parts[(TagPart, row.Id)].Select(p => (p.TaggedAt!.Value, p.ToDog())),
                s.PawCount,
                s.PawedByMe,
                s.CommentCount),
            null,
            null,
            null,
            null),
        FeedItemKind.NewWalk when row.Walk is { } w =>
            new FeedItemResponse(key.Kind, key.At, null, WalkSearchResult.From(w.Row, w.Distance, WalkContextFields.For(w.Row)), null, null, null),
        FeedItemKind.NewDog when row.Dog is { } dog && row.NewDogArea is { } area =>
            new FeedItemResponse(key.Kind, key.At, null, null, DogSummaryResponse.From(dog), area.Label, null),
        FeedItemKind.DogBirthday when row.Dog is { } dog =>
            new FeedItemResponse(key.Kind, key.At, null, null, DogSummaryResponse.From(dog), null, null),
        FeedItemKind.CareRequest when row.CareRequest is { } r => new FeedItemResponse(
            key.Kind,
            key.At,
            null,
            null,
            null,
            null,
            CareRequestViews.Summary(r.Request, r.Creator, parts[(CareDogPart, row.Id)].Select(p => p.ToDog()))),
        _ => null,
    };

    private const int PhotoPart = 0;
    private const int TagPart = 1;
    private const int CareDogPart = 2;

    private const int SouvenirKind = (int)FeedItemKind.Souvenir;
    private const int NewWalkKind = (int)FeedItemKind.NewWalk;
    private const int NewDogKind = (int)FeedItemKind.NewDog;
    private const int DogBirthdayKind = (int)FeedItemKind.DogBirthday;
    private const int CareRequestKind = (int)FeedItemKind.CareRequest;

    /// <summary>The order of two kinds by their value (negative: <paramref name="a"/> is lower).</summary>
    private static int Compare(FeedItemKind a, FeedItemKind b) => ((int)a).CompareTo((int)b);
}

/// <summary>One key of the stream, as a source returns it (the kind as its value, which orders the kinds).</summary>
internal sealed class FeedKeyRow
{
    public DateTimeOffset At { get; init; }

    public int Kind { get; init; }

    public Guid Id { get; init; }
}

/// <summary>A key of the page with the content of its item; only the content of its kind is set.</summary>
internal sealed class FeedItemRow
{
    public DateTimeOffset At { get; init; }

    public int Kind { get; init; }

    public Guid Id { get; init; }

    public FeedSouvenirRow? Souvenir { get; init; }

    public FeedWalkRow? Walk { get; init; }

    public Dog? Dog { get; init; }

    public FeedAreaRow? NewDogArea { get; init; }

    public FeedCareRequestRow? CareRequest { get; init; }
}

internal sealed class FeedSouvenirRow
{
    public required Souvenir Souvenir { get; init; }

    public required User Author { get; init; }

    public SouvenirWalkResponse? Walk { get; init; }

    public int PawCount { get; init; }

    public bool PawedByMe { get; init; }

    public int CommentCount { get; init; }
}

internal sealed class FeedWalkRow
{
    public required WalkRow Row { get; init; }

    public double Distance { get; init; }
}

/// <summary>The human through whom a new dog is within the radius: their commune only.</summary>
internal sealed class FeedAreaRow
{
    public string? Label { get; init; }
}

internal sealed class FeedCareRequestRow
{
    public required CareRequest Request { get; init; }

    public User? Creator { get; init; }
}

/// <summary>
/// One element of a list inside an item of the page: a photo of a souvenir, a tagged dog of a souvenir or a dog of a care
/// request. One flat shape for the three, so that they come in one <c>UNION ALL</c>; the columns of the other shapes are null.
/// </summary>
internal sealed class FeedPartRow
{
    public int Kind { get; init; }

    public Guid OwnerId { get; init; }

    public Guid Id { get; init; }

    public DateTimeOffset? TaggedAt { get; init; }

    public int Position { get; init; }

    public string? FileName { get; init; }

    public string? ThumbnailFileName { get; init; }

    /// <summary>The small variant: the small thumbnail of a photo, the variant of a dog's photo.</summary>
    public string? VariantFileName { get; init; }

    /// <summary>The ThumbHash placeholder of the photo, or of the dog's photo.</summary>
    public string? Placeholder { get; init; }

    public int Width { get; init; }

    public int Height { get; init; }

    public string? Name { get; init; }

    public string? PhotoFileName { get; init; }

    public DogSize? Size { get; init; }

    public DogLegalCategory? LegalCategory { get; init; }

    /// <summary>The photo, with the fields its response reads (<see cref="PhotoResponse.From"/>) and its position.</summary>
    public Photo ToPhoto() => new()
    {
        Id = Id,
        FileName = FileName!,
        ThumbnailFileName = ThumbnailFileName!,
        SmallThumbnailFileName = VariantFileName,
        Placeholder = Placeholder,
        Width = Width,
        Height = Height,
        Position = Position,
    };

    /// <summary>The dog, with the fields its summary reads (<see cref="DogSummaryResponse.From"/>).</summary>
    public Dog ToDog() => new()
    {
        Id = Id,
        Name = Name!,
        PhotoFileName = PhotoFileName,
        PhotoThumbnailFileName = VariantFileName,
        PhotoPlaceholder = Placeholder,
        Size = Size!.Value,
        LegalCategory = LegalCategory!.Value,
    };
}
