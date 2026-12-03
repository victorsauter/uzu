using Uzu.Api.Features.Blocks;
using Uzu.Api.Features.Dogs;
using Uzu.Api.Features.Friends;
using Uzu.Api.Features.Organizations;
using Uzu.Api.Features.Photos;
using Uzu.Api.Features.Users;
using Uzu.Api.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using NetTopologySuite.Geometries;

namespace Uzu.Api.Features.Search;

/// <summary>
/// The text search (V2 spec §4.17, ADR 0057): two database commands per call, whatever the page: the organisations
/// with the thumbnail of their first photo, then the members with their dogs.
/// </summary>
/// <remarks>
/// <para>
/// <b>Matching.</b> The text is contained in the name, ignoring case and accents: <c>unaccent(column) ILIKE unaccent(pattern)</c>,
/// with the user's text escaped (<see cref="LikePattern"/>) so that <c>%</c>, <c>_</c> and <c>\</c> are matched literally,
/// and passed as a parameter, never concatenated into SQL.
/// </para>
/// <para>
/// <b>Organisations</b> are those every member can see (<see cref="OrganizationQueries.VisibleToEveryone"/>), found by
/// name or city. <b>Members</b> are found by display name or by the name of a dog they <em>own</em> (primary owner or
/// co-owner, never a regular carer). Left out: the viewer, the people hidden for the viewer (a block in either direction,
/// <see cref="BlockQueries.HiddenUserIds"/>, so that the answer is the same as for a person who does not exist) and the
/// accounts that are not active. A member is never given with a position, an area, a distance or an e-mail.
/// </para>
/// </remarks>
public static class SearchQueries
{
    /// <summary>How many dogs are shown under a member.</summary>
    public const int MaxDogsShown = 3;

    public static async Task<SearchResponse> SearchAsync(
        UzuDbContext db, Guid viewerId, string text, Point? point, int limit, CancellationToken cancellationToken)
    {
        var pattern = LikePattern.Contains(text);
        var organizations = await OrganizationsAsync(db, pattern, point, limit, cancellationToken);
        var members = await MembersAsync(db, viewerId, pattern, limit, cancellationToken);
        return new SearchResponse(organizations, members);
    }

    private sealed record Row(
        Guid Id, string Name, OrganizationKind Kind, string? City, Point? Location, double? Distance, string? Thumbnail, string? SmallThumbnail, string? Placeholder);

    private static async Task<List<SearchOrganizationResponse>> OrganizationsAsync(
        UzuDbContext db, string pattern, Point? point, int limit, CancellationToken cancellationToken)
    {
        var matching = db.Organizations.AsNoTracking().VisibleToEveryone()
            .Where(o => EF.Functions.ILike(EF.Functions.Unaccent(o.Name), EF.Functions.Unaccent(pattern), LikePattern.Escape)
                || (o.City != null && EF.Functions.ILike(EF.Functions.Unaccent(o.City), EF.Functions.Unaccent(pattern), LikePattern.Escape)));

        // The exact public point of an organisation is shown; the reader's own point is only used for the distance. The
        // thumbnail is the first photo of the page (at most ten); a removed photo has left the page.
        var photos = db.Photos.Where(p => p.RemovedAt == null);
        var rows = point is null
            ? await matching
                .OrderBy(o => o.Name).ThenBy(o => o.Id)
                .Take(limit)
                .Select(o => new Row(
                    o.Id, o.Name, o.Kind, o.City, o.Location, null,
                    photos.Where(p => p.OrganizationId == o.Id).OrderBy(p => p.Position).ThenBy(p => p.Id).Select(p => p.ThumbnailFileName).FirstOrDefault(),
                    photos.Where(p => p.OrganizationId == o.Id).OrderBy(p => p.Position).ThenBy(p => p.Id).Select(p => p.SmallThumbnailFileName).FirstOrDefault(),
                    photos.Where(p => p.OrganizationId == o.Id).OrderBy(p => p.Position).ThenBy(p => p.Id).Select(p => p.Placeholder).FirstOrDefault()))
                .ToListAsync(cancellationToken)
            : await matching
                .OrderBy(o => o.Location == null ? 1 : 0).ThenBy(o => o.Location!.Distance(point)).ThenBy(o => o.Id)
                .Take(limit)
                .Select(o => new Row(
                    o.Id, o.Name, o.Kind, o.City, o.Location, o.Location == null ? null : o.Location.Distance(point),
                    photos.Where(p => p.OrganizationId == o.Id).OrderBy(p => p.Position).ThenBy(p => p.Id).Select(p => p.ThumbnailFileName).FirstOrDefault(),
                    photos.Where(p => p.OrganizationId == o.Id).OrderBy(p => p.Position).ThenBy(p => p.Id).Select(p => p.SmallThumbnailFileName).FirstOrDefault(),
                    photos.Where(p => p.OrganizationId == o.Id).OrderBy(p => p.Position).ThenBy(p => p.Id).Select(p => p.Placeholder).FirstOrDefault()))
                .ToListAsync(cancellationToken);

        return rows
            .Select(r => new SearchOrganizationResponse(
                r.Id, r.Name, r.Kind, r.City, PhotoUrls.For(r.Thumbnail), r.Location?.Y, r.Location?.X, r.Distance, PhotoUrls.For(r.SmallThumbnail), r.Placeholder))
            .ToList();
    }

    private static async Task<List<SearchMemberResponse>> MembersAsync(
        UzuDbContext db, Guid viewerId, string pattern, int limit, CancellationToken cancellationToken)
    {
        var hidden = BlockQueries.HiddenUserIds(db, viewerId);
        var myFriends = FriendQueries.FriendIdsOf(db, viewerId);

        // Friends in common with each person: edges from one of my friends to them (as in the friend suggestions).
        var mutualCounts = FriendQueries.AcceptedEdges(db)
            .Where(e => e.UserId != viewerId && myFriends.Contains(e.FriendId))
            .GroupBy(e => e.UserId)
            .Select(g => new { UserId = g.Key, Count = g.Count() });

        // One query for the page: the rules, the ranking and the limit are all applied by the database, and the dogs each
        // human owns (at most 20, so at most 20 x limit rows) come in the same command.
        var page = await db.Users.AsNoTracking()
            .Where(u => u.Id != viewerId
                && u.Status == UserStatus.Active
                && !hidden.Contains(u.Id)
                && (EF.Functions.ILike(EF.Functions.Unaccent(u.DisplayName), EF.Functions.Unaccent(pattern), LikePattern.Escape)
                    || u.DogLinks.Any(l => l.Role == DogMemberRole.Owner
                        && EF.Functions.ILike(EF.Functions.Unaccent(l.Dog.Name), EF.Functions.Unaccent(pattern), LikePattern.Escape))))
            .Select(u => new
            {
                User = u,
                IsFriend = myFriends.Contains(u.Id),
                Mutual = mutualCounts.Where(m => m.UserId == u.Id).Select(m => m.Count).FirstOrDefault(),
            })
            .OrderByDescending(u => u.IsFriend).ThenByDescending(u => u.Mutual).ThenBy(u => u.User.DisplayName).ThenBy(u => u.User.Id)
            .Take(limit)
            .Select(u => new
            {
                u.User.Id,
                u.User.DisplayName,
                u.User.PhotoFileName,
                u.User.PhotoThumbnailFileName,
                u.User.PhotoPlaceholder,
                u.IsFriend,
                u.Mutual,
                Dogs = u.User.DogLinks
                    .Where(m => m.Role == DogMemberRole.Owner)
                    .Select(m => new
                    {
                        m.DogId,
                        m.Dog.Name,
                        m.Dog.CreatedAt,
                        Matches = EF.Functions.ILike(EF.Functions.Unaccent(m.Dog.Name), EF.Functions.Unaccent(pattern), LikePattern.Escape),
                    })
                    .ToList(),
            })
            .ToListAsync(cancellationToken);

        // The database returns the page in its order; the dogs are ordered here (ties by id as .NET orders Guids).
        return page
            .Select(u => new SearchMemberResponse(
                u.Id,
                u.DisplayName,
                PhotoUrls.For(u.PhotoFileName),
                u.IsFriend,
                u.Mutual,
                u.Dogs.OrderByDescending(d => d.Matches).ThenBy(d => d.CreatedAt).ThenBy(d => d.DogId)
                    .Take(MaxDogsShown)
                    .Select(d => new SearchDogResponse(d.DogId, d.Name))
                    .ToList(),
                PhotoUrls.For(u.PhotoThumbnailFileName),
                u.PhotoPlaceholder))
            .ToList();
    }
}

/// <summary>Builds a <c>LIKE</c> pattern from a text typed by a person: what they typed is matched literally.</summary>
internal static class LikePattern
{
    /// <summary>The escape character of the patterns built here.</summary>
    public const string Escape = "\\";

    /// <summary><c>%text%</c> with <c>\</c>, <c>%</c> and <c>_</c> of the text escaped.</summary>
    public static string Contains(string text) =>
        "%" + text.Replace("\\", "\\\\", StringComparison.Ordinal).Replace("%", "\\%", StringComparison.Ordinal).Replace("_", "\\_", StringComparison.Ordinal) + "%";
}
