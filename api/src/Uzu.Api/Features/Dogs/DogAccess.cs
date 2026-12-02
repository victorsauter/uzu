using Uzu.Api.Common;
using Uzu.Api.Features.Walks;
using Uzu.Api.Infrastructure.Persistence;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.EntityFrameworkCore;

namespace Uzu.Api.Features.Dogs;

/// <summary>
/// The rights matrix of a dog (V2 spec §4.9, ADR 0050), one method per row: the single place that says who may do what
/// with a dog. Every endpoint that acts on a dog goes through it.
/// <list type="table">
/// <listheader><term>Row</term><description>Primary owner · co-owner · regular carer</description></listheader>
/// <item><term><see cref="CanEdit"/></term><description>yes · yes · no</description></item>
/// <item><term><see cref="CanRegisterAsync"/></term><description>yes · yes · yes</description></item>
/// <item><term><see cref="CanTagAsync"/></term><description>yes · yes · yes</description></item>
/// <item><term><see cref="CanCreateCareRequest"/></term><description>yes · yes · no</description></item>
/// <item><term><see cref="CanManageCarers"/></term><description>yes · yes · no</description></item>
/// <item><term><see cref="CanInviteOwner"/></term><description>yes · no · no</description></item>
/// <item><term><see cref="CanRemoveOwner"/></term><description>yes · no · no</description></item>
/// <item><term><see cref="CanDelete"/></term><description>yes · no · no</description></item>
/// <item><term><see cref="CanHandOverPrimary"/></term><description>yes · no · no</description></item>
/// </list>
/// The synchronous rows take the user's link to the dog (<see cref="LinkOf"/>, null when not linked), read after the
/// dog row is locked when the action writes. The rows a one-off carer also holds during a care (registering, tagging)
/// are asynchronous and take the instant that matters: task 51 adds "an accepted care covering this instant" to
/// <see cref="RegistrableAmongAsync"/> and <see cref="TaggableAmongAsync"/> without changing their callers.
/// A suspended primary owner keeps the role; their writes, reserved actions included, are refused by
/// <c>AccountStatusMiddleware</c> (<c>account.suspended</c>), so nothing here looks at the account status.
/// </summary>
public static class DogAccess
{
    /// <summary>The link of <paramref name="userId"/> to the dog; requires <see cref="Dog.Members"/> to be loaded.</summary>
    public static DogMember? LinkOf(Dog dog, Guid userId) => dog.Members.SingleOrDefault(m => m.UserId == userId);

    /// <summary>The level a link gives (<c>DogResponse.myRole</c>); null when not linked.</summary>
    public static DogMyRole? RoleOf(DogMember? link) => link switch
    {
        null => null,
        { Role: DogMemberRole.Carer } => DogMyRole.Carer,
        { IsPrimary: true } => DogMyRole.PrimaryOwner,
        _ => DogMyRole.CoOwner,
    };

    /// <summary>"Edit the dog's page and photos" (legal category and « Il adore » included): an owner.</summary>
    public static bool CanEdit(DogMember? link) => IsOwner(link);

    /// <summary>"Create a care or walk request": an owner. The care request endpoints (task 50) answer 403 <c>care.forbidden</c> otherwise.</summary>
    public static bool CanCreateCareRequest(DogMember? link) => IsOwner(link);

    /// <summary>"Invite or remove a carer" (and list or revoke carer invitations): an owner.</summary>
    public static bool CanManageCarers(DogMember? link) => IsOwner(link);

    /// <summary>"Invite a co-owner" (and revoke a co-owner invitation): the primary owner.</summary>
    public static bool CanInviteOwner(DogMember? link) => IsPrimary(link);

    /// <summary>"Remove a co-owner": the primary owner.</summary>
    public static bool CanRemoveOwner(DogMember? link) => IsPrimary(link);

    /// <summary>"Delete the dog": the primary owner, even if co-owners remain.</summary>
    public static bool CanDelete(DogMember? link) => IsPrimary(link);

    /// <summary>"Hand over the primary role": the primary owner.</summary>
    public static bool CanHandOverPrimary(DogMember? link) => IsPrimary(link);

    /// <summary>
    /// "Register the dog for walks" (V2 spec §4.10): any linked human (owner or regular carer). Task 51 adds the
    /// one-off carer of a <c>Scheduled</c> care during which <paramref name="walkStartsAt"/> falls.
    /// </summary>
    public static async Task<bool> CanRegisterAsync(UzuDbContext db, Guid dogId, Guid userId, DateTimeOffset walkStartsAt, CancellationToken cancellationToken) =>
        (await RegistrableAmongAsync(db, [dogId], userId, walkStartsAt, cancellationToken)).ContainsKey(dogId);

    /// <summary>
    /// The dogs among <paramref name="dogIds"/> that <paramref name="userId"/> may register for a walk starting at
    /// <paramref name="walkStartsAt"/> (rule of <see cref="CanRegisterAsync"/>), each with the capacity it would be
    /// brought in (<see cref="BroughtAs"/>), in one query. Called while the dogs are share-locked, so links cannot
    /// change before the registration is written.
    /// </summary>
    public static async Task<IReadOnlyDictionary<Guid, BroughtAs>> RegistrableAmongAsync(
        UzuDbContext db, IReadOnlyCollection<Guid> dogIds, Guid userId, DateTimeOffset walkStartsAt, CancellationToken cancellationToken) =>
        (await db.DogMembers.AsNoTracking()
            .Where(m => dogIds.Contains(m.DogId) && m.UserId == userId)
            .Select(m => new { m.DogId, m.Role })
            .ToListAsync(cancellationToken))
        .ToDictionary(m => m.DogId, m => m.Role == DogMemberRole.Owner ? BroughtAs.Owner : BroughtAs.RegularCarer);

    /// <summary>
    /// "Publish souvenirs tagging the dog" (V2 spec §4.7, §4.9): any linked human (owner or regular carer). Task 51 adds
    /// the one-off carer during the care and 24 h after (<paramref name="at"/> is that instant).
    /// </summary>
    public static async Task<bool> CanTagAsync(UzuDbContext db, Guid dogId, Guid userId, DateTimeOffset at, CancellationToken cancellationToken) =>
        (await TaggableAmongAsync(db, [dogId], userId, at, cancellationToken)).Contains(dogId);

    /// <summary>
    /// The dogs among <paramref name="dogIds"/> that <paramref name="userId"/> may tag at <paramref name="at"/>
    /// (same rule as <see cref="CanTagAsync"/>), in one query.
    /// </summary>
    public static async Task<IReadOnlySet<Guid>> TaggableAmongAsync(
        UzuDbContext db, IReadOnlyCollection<Guid> dogIds, Guid userId, DateTimeOffset at, CancellationToken cancellationToken) =>
        (await db.DogMembers
            .Where(m => dogIds.Contains(m.DogId) && m.UserId == userId)
            .Select(m => m.DogId)
            .ToListAsync(cancellationToken))
        .ToHashSet();

    /// <summary>
    /// Removing the dog's tag from someone else's souvenir (V2 spec §4.7): an owner of the dog (primary or co-owner; a
    /// carer cannot). The souvenir's author may always remove a tag, whatever this says.
    /// </summary>
    public static Task<bool> CanRemoveTagAsync(UzuDbContext db, Guid dogId, Guid userId, CancellationToken cancellationToken) =>
        db.IsOwnerAsync(dogId, userId, cancellationToken);

    /// <summary>
    /// The answer to a refused row (V2 spec §4.9): 403 <c>dog.not_primary_owner</c> for a co-owner (an owner is only
    /// ever refused a row reserved to the primary owner), 403 <c>dog.forbidden</c> for a carer or an unlinked person.
    /// </summary>
    public static ProblemHttpResult Refusal(DogMember? link) =>
        IsOwner(link)
            ? Problems.Forbidden(ErrorCodes.DogNotPrimaryOwner, "Only the primary owner of this dog can do this.")
            : Problems.Forbidden(ErrorCodes.DogForbidden, "Only an owner of this dog can do this.");

    private static bool IsOwner(DogMember? link) => link is { Role: DogMemberRole.Owner };

    private static bool IsPrimary(DogMember? link) => link is { Role: DogMemberRole.Owner, IsPrimary: true };
}
