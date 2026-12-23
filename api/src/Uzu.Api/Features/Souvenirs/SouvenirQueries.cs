using Uzu.Api.Common;
using Uzu.Api.Features.Blocks;
using Uzu.Api.Features.Dogs;
using Uzu.Api.Features.Friends;
using Uzu.Api.Features.Photos;
using Uzu.Api.Features.Users;
using Uzu.Api.Infrastructure.Persistence;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.EntityFrameworkCore;

namespace Uzu.Api.Features.Souvenirs;

/// <summary>
/// The single answer to "can this viewer read this souvenir?" (V2 spec §4.7, ADR 0051): the mandatory path of every
/// read of a souvenir, of its photos, and of what hangs off it (paws and comments, task 45; feed, task 46; care
/// journal, task 51). Composable queries, evaluated by the database with the rest, like <see cref="BlockQueries"/> and
/// <see cref="FriendQueries"/>, which they use.
/// </summary>
/// <remarks>
/// <para>A souvenir is visible to a viewer when all of this holds:</para>
/// <list type="number">
/// <item><description>it is not removed by an administrator;</description></item>
/// <item><description>its author's account is active (a suspended author's souvenirs are hidden, and come back on reinstatement);</description></item>
/// <item><description>its author is not hidden for the viewer (a block in either direction);</description></item>
/// <item><description>
/// its audience allows it: <c>Members</c>, anyone; <c>Friends</c>, the author, their friends (<see cref="FriendQueries"/>)
/// and the humans, whatever their role, of the tagged dogs (they are told by <c>dog_tagged</c>, task 45); for a souvenir
/// linked to a care (its journal, task 51), also the care's carer and the humans, whatever their role, of the care's dogs.
/// </description></item>
/// </list>
/// <para>
/// An invisible souvenir is answered as a missing one: 404 <c>souvenir.not_found</c> on direct access, absent from every
/// list, gallery, feed and journal. Never filter souvenirs another way, and never read <c>db.Souvenirs</c> for a member
/// without going through <see cref="VisibleTo"/>.
/// </para>
/// </remarks>
public static class SouvenirQueries
{
    /// <summary>
    /// The souvenirs <paramref name="viewerId"/> may read. Compose it: <c>VisibleTo(db, me).Where(s => s.Id == id)</c>
    /// for a lookup, <c>.Where(s => s.AuthorId == userId)</c> for a profile, and so on.
    /// </summary>
    public static IQueryable<Souvenir> VisibleTo(UzuDbContext db, Guid viewerId)
    {
        // Subqueries kept in variables: EF Core cannot translate the method calls inside the lambda.
        var friends = FriendQueries.FriendIdsOf(db, viewerId);
        var myDogs = db.DogMembers.Where(m => m.UserId == viewerId).Select(m => m.DogId);
        var myCares = db.Cares
            .Where(c => c.CarerId == viewerId || c.CareRequest.Dogs.Any(d => myDogs.Contains(d.DogId)))
            .Select(c => c.Id);
        return db.Souvenirs
            .Where(s => s.RemovedAt == null && s.Author.Status == UserStatus.Active)
            .WhereNotHidden(db, viewerId, s => s.AuthorId)
            .Where(s => s.Audience == SouvenirAudience.Members
                || s.AuthorId == viewerId
                || friends.Contains(s.AuthorId)
                || s.Dogs.Any(d => myDogs.Contains(d.DogId))
                || (s.CareId != null && myCares.Contains(s.CareId.Value)));
    }

    /// <summary>Whether <paramref name="viewerId"/> may read the souvenir <paramref name="souvenirId"/> right now.</summary>
    public static Task<bool> CanReadAsync(UzuDbContext db, Guid souvenirId, Guid viewerId, CancellationToken cancellationToken = default) =>
        VisibleTo(db, viewerId).AnyAsync(s => s.Id == souvenirId, cancellationToken);

    /// <summary>
    /// The paws <paramref name="viewerId"/> may see (spec §4.7, §4.16, §4.4): those of active accounts (a suspended
    /// person's paw is kept but excluded) who are not hidden for the viewer. The source of <c>GET /souvenirs/{id}/paws</c>
    /// and of <c>pawCount</c>. It filters the paws only: compose it with a souvenir the viewer may read
    /// (<see cref="VisibleTo"/>, <see cref="CanReadAsync"/>).
    /// </summary>
    public static IQueryable<SouvenirReaction> VisiblePaws(UzuDbContext db, Guid viewerId) =>
        db.SouvenirReactions
            .Where(r => r.User.Status == UserStatus.Active)
            .WhereNotHidden(db, viewerId, r => r.UserId);

    /// <summary>
    /// The comments <paramref name="viewerId"/> may see (spec §4.7, §4.16, §4.4): not removed by an administrator, and
    /// either without author (deleted account) or by an active author who is not hidden for the viewer. The source of
    /// <c>GET /souvenirs/{id}/comments</c> and of <c>commentCount</c>. It filters the comments only: compose it with a
    /// souvenir the viewer may read (<see cref="VisibleTo"/>, <see cref="CanReadAsync"/>).
    /// </summary>
    public static IQueryable<Comment> VisibleComments(UzuDbContext db, Guid viewerId) =>
        db.Comments
            .Where(c => c.RemovedAt == null && (c.AuthorId == null || c.Author!.Status == UserStatus.Active))
            .WhereNotHidden(db, viewerId, c => c.AuthorId);

    /// <summary>
    /// The photos <paramref name="viewerId"/> may see: those of the souvenirs visible to them, not removed by an
    /// administrator. The source of the derived galleries (spec §4.1) and of photo reports.
    /// </summary>
    public static IQueryable<Photo> VisiblePhotos(UzuDbContext db, Guid viewerId)
    {
        var visible = VisibleTo(db, viewerId);
        return db.Photos.Where(p => p.RemovedAt == null && p.SouvenirId != null && visible.Any(s => s.Id == p.SouvenirId));
    }

    /// <summary>One page of souvenirs, newest first, keyed on (<c>createdAt</c>, <c>id</c>).</summary>
    internal static async Task<Results<Ok<SouvenirPageResponse>, ProblemHttpResult>> SouvenirPageAsync(
        UzuDbContext db,
        Guid viewerId,
        IQueryable<Souvenir> souvenirs,
        string list,
        string? before,
        int limit,
        CancellationToken cancellationToken)
    {
        if (before is not null)
        {
            if (!PageCursor.TryDecode(before, list, out var cursor))
            {
                return PageCursor.Invalid();
            }

            souvenirs = souvenirs.Where(s => EF.Functions.LessThan(
                ValueTuple.Create(s.CreatedAt, s.Id), ValueTuple.Create(cursor.At, cursor.Id)));
        }

        var page = await LoadAsync(
            db,
            viewerId,
            souvenirs.OrderByDescending(s => s.CreatedAt).ThenByDescending(s => s.Id).Take(limit + 1),
            cancellationToken);
        var items = page.Take(limit).ToList();
        var next = page.Count > limit ? PageCursor.Encode(list, new CursorPosition(items[^1].CreatedAt, items[^1].Id)) : null;
        return TypedResults.Ok(new SouvenirPageResponse(items, next));
    }

    /// <summary>The souvenir as <paramref name="viewerId"/> sees it, or null when it is not visible to them.</summary>
    internal static async Task<SouvenirResponse?> LoadOneAsync(UzuDbContext db, Guid viewerId, Guid id, CancellationToken cancellationToken) =>
        (await LoadAsync(db, viewerId, VisibleTo(db, viewerId).Where(s => s.Id == id), cancellationToken)).SingleOrDefault();

    /// <summary>
    /// Builds the responses of souvenirs already filtered by <see cref="VisibleTo"/> (and ordered), in
    /// their order: a few queries whatever the number of souvenirs (split query, no N+1).
    /// </summary>
    internal static async Task<List<SouvenirResponse>> LoadAsync(
        UzuDbContext db, Guid viewerId, IQueryable<Souvenir> souvenirs, CancellationToken cancellationToken)
    {
        var rows = await souvenirs.AsNoTracking()
            .Include(s => s.Author)
            .Include(s => s.Walk)
            .Include(s => s.Photos.Where(p => p.RemovedAt == null).OrderBy(p => p.Position))
            .Include(s => s.Dogs).ThenInclude(d => d.Dog).ThenInclude(d => d.Members)
            .AsSplitQuery()
            .ToListAsync(cancellationToken);
        if (rows.Count == 0)
        {
            return [];
        }

        // Paws and comments as the viewer sees them (hidden and suspended people, removed comments excluded): three
        // grouped queries whatever the number of souvenirs.
        var ids = rows.Select(s => s.Id).ToList();
        var pawCounts = await VisiblePaws(db, viewerId)
            .Where(r => ids.Contains(r.SouvenirId))
            .GroupBy(r => r.SouvenirId)
            .Select(g => new { SouvenirId = g.Key, Count = g.Count() })
            .ToDictionaryAsync(x => x.SouvenirId, x => x.Count, cancellationToken);
        var pawed = (await db.SouvenirReactions
            .Where(r => r.UserId == viewerId && ids.Contains(r.SouvenirId))
            .Select(r => r.SouvenirId)
            .ToListAsync(cancellationToken)).ToHashSet();
        var commentCounts = await VisibleComments(db, viewerId)
            .Where(c => ids.Contains(c.SouvenirId))
            .GroupBy(c => c.SouvenirId)
            .Select(g => new { SouvenirId = g.Key, Count = g.Count() })
            .ToDictionaryAsync(x => x.SouvenirId, x => x.Count, cancellationToken);

        var hidden = await BlockQueries.HiddenUserIdSetAsync(db, viewerId, cancellationToken);
        return rows.Select(s => ToResponse(
            s, hidden, pawCounts.GetValueOrDefault(s.Id), pawed.Contains(s.Id), commentCounts.GetValueOrDefault(s.Id))).ToList();
    }

    private static SouvenirResponse ToResponse(
        Souvenir souvenir, IReadOnlySet<Guid> hidden, int pawCount, bool pawedByMe, int commentCount) => ToResponse(
        souvenir,
        souvenir.Author,
        souvenir.Walk is { } walk ? new SouvenirWalkResponse(walk.Id, walk.Title, walk.StartsAt) : null,
        souvenir.Photos,
        souvenir.Dogs.Where(d => !d.Dog.IsHidden(hidden)).Select(d => (d.CreatedAt, d.Dog)),
        pawCount,
        pawedByMe,
        commentCount);

    /// <summary>
    /// Builds a response from its parts, for readers that load them in their own query (the feed): the photos not
    /// removed, and the tags whose dog is not hidden for the reader (<see cref="DogQueries.IsHidden"/>), with
    /// the instant of the tag. The order of photos and dogs is applied here, the same for every reader of souvenirs.
    /// </summary>
    internal static SouvenirResponse ToResponse(
        Souvenir souvenir,
        User author,
        SouvenirWalkResponse? walk,
        IEnumerable<Photo> photos,
        IEnumerable<(DateTimeOffset TaggedAt, Dog Dog)> visibleTags,
        int pawCount,
        bool pawedByMe,
        int commentCount) => new(
        souvenir.Id,
        UserSummaryResponse.From(author),
        souvenir.Text,
        photos.OrderBy(p => p.Position).Select(PhotoResponse.From).ToList(),
        visibleTags
            .OrderBy(t => t.TaggedAt).ThenBy(t => t.Dog.Name, StringComparer.Ordinal).ThenBy(t => t.Dog.Id)
            .Select(t => DogSummaryResponse.From(t.Dog))
            .ToList(),
        walk,
        souvenir.CareId,
        souvenir.CreatedAt,
        souvenir.EditedAt,
        souvenir.ShowInFeed,
        souvenir.Audience,
        pawCount,
        pawedByMe,
        commentCount);
}
