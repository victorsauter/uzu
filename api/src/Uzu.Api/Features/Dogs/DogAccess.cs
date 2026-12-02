using Uzu.Api.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;

namespace Uzu.Api.Features.Dogs;

/// <summary>
/// The rights matrix of a dog (V2 spec §4.9, ADR 0050), one method per row: the single place that says who may do what
/// with a dog. First version (task 44): only <c>Owner</c> links exist, so every right below is "an owner of the dog".
/// Task 49 adds the primary owner, co-owners and regular carers and the other rows (<c>CanEdit</c>,
/// <c>CanRegisterAsync</c>, …); task 51 adds the one-off carer's window to <see cref="CanTagAsync"/>.
/// </summary>
public static class DogAccess
{
    /// <summary>
    /// "Publish souvenirs tagging the dog" (spec §4.7, §4.9): today an owner of the dog. Task 49 widens it to regular
    /// carers, task 51 to the one-off carer during the care and 24 h after (<paramref name="at"/> is that instant).
    /// </summary>
    public static Task<bool> CanTagAsync(UzuDbContext db, Guid dogId, Guid userId, DateTimeOffset at, CancellationToken cancellationToken) =>
        db.DogMembers.AnyAsync(m => m.DogId == dogId && m.UserId == userId && m.Role == DogMemberRole.Owner, cancellationToken);

    /// <summary>
    /// The dogs among <paramref name="dogIds"/> that <paramref name="userId"/> may tag at <paramref name="at"/>
    /// (same rule as <see cref="CanTagAsync"/>), in one query.
    /// </summary>
    public static async Task<IReadOnlySet<Guid>> TaggableAmongAsync(
        UzuDbContext db, IReadOnlyCollection<Guid> dogIds, Guid userId, DateTimeOffset at, CancellationToken cancellationToken) =>
        (await db.DogMembers
            .Where(m => dogIds.Contains(m.DogId) && m.UserId == userId && m.Role == DogMemberRole.Owner)
            .Select(m => m.DogId)
            .ToListAsync(cancellationToken))
        .ToHashSet();

    /// <summary>
    /// Removing the dog's tag from someone else's souvenir (spec §4.7): an owner of the dog (primary or co-owner once
    /// task 49 exists; a carer cannot). The souvenir's author may always remove a tag, whatever this says.
    /// </summary>
    public static Task<bool> CanRemoveTagAsync(UzuDbContext db, Guid dogId, Guid userId, CancellationToken cancellationToken) =>
        db.DogMembers.AnyAsync(m => m.DogId == dogId && m.UserId == userId && m.Role == DogMemberRole.Owner, cancellationToken);
}
