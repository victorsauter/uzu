using Uzu.Api.Features.Blocks;
using Uzu.Api.Features.Friends;
using Uzu.Api.Features.Photos;
using Uzu.Api.Features.Users;
using Uzu.Api.Infrastructure.Persistence;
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
}
