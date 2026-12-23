using Uzu.Api.Features.Blocks;
using Uzu.Api.Features.Dogs;
using Uzu.Api.Infrastructure.Persistence;

namespace Uzu.Api.Features.Care;

/// <summary>
/// The single answer to "can this viewer see this care?" (V2 spec §4.11): the path of the care endpoints and of the
/// calendar feed.
/// </summary>
/// <remarks>
/// A care is seen by its carer, its request's creator (while they own every dog of it) and the humans, whatever their role,
/// of its request's dogs, unless the request was removed by an administrator or the care's counterpart is hidden for them
/// (block). Anyone else gets 404 <c>care.not_found</c>.
/// </remarks>
internal static class CareQueries
{
    /// <summary>
    /// The cares <paramref name="viewerId"/> may see (see the remarks of the class), except those whose counterpart is
    /// hidden for them (<see cref="BlockQueries"/>, either direction): the request's creator for its carer, the carer for
    /// everyone else. Such a care answers 404 like an unknown one and is absent from lists (review: a block ends the care
    /// relationship, <see cref="CareRules.EndCareBetweenAsync"/>).
    /// </summary>
    public static IQueryable<Care> VisibleTo(this IQueryable<Care> cares, UzuDbContext db, Guid viewerId)
    {
        var hidden = BlockQueries.HiddenUserIds(db, viewerId);
        return cares.Where(c => c.CareRequest.RemovedAt == null
            && (c.CarerId == viewerId
                ? c.CareRequest.CreatedById == null || !hidden.Contains(c.CareRequest.CreatedById.Value)
                : c.CarerId == null || !hidden.Contains(c.CarerId.Value))
            && (c.CarerId == viewerId
                || (c.CareRequest.CreatedById == viewerId
                    && c.CareRequest.Dogs.All(d => d.Dog.Members.Any(m => m.UserId == viewerId && m.Role == DogMemberRole.Owner)))
                || c.CareRequest.Dogs.Any(d => d.Dog.Members.Any(m => m.UserId == viewerId))));
    }
}
