using Uzu.Api.Features.Photos;
using Uzu.Api.Features.Users;
using Uzu.Api.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;

namespace Uzu.Api.Features.Dogs;

/// <summary>
/// A human linked to a dog, with their role (ADR 0042, 0050): « Propriétaire » or « Copropriétaire » for an
/// <c>Owner</c> depending on <c>isPrimary</c>, « Gardien régulier » for a <c>Carer</c>.
/// </summary>
public sealed record DogMemberResponse(UserSummaryResponse User, DogMemberRole Role, bool IsPrimary);

/// <summary>
/// A dog in a list or next to other content (a buddy, later a souvenir or a feed item): enough to show it, with the
/// legal category that drives the muzzle reminder of the app (V2 spec §3.3).
/// </summary>
/// <param name="PhotoThumbnailUrl">The small variant of the photo (WebP, short side 256 px; relative path); null without photo, or until produced for an older one.</param>
/// <param name="PhotoPlaceholder">ThumbHash of the photo, standard Base64 (<c>expo-image</c>: <c>placeholder={{ thumbhash }}</c>); null when there is none.</param>
public sealed record DogSummaryResponse(
    Guid Id, string Name, string? PhotoUrl, DogSize Size, DogLegalCategory LegalCategory, string? PhotoThumbnailUrl, string? PhotoPlaceholder)
{
    public static DogSummaryResponse From(Dog dog) => new(
        dog.Id, dog.Name, PhotoUrls.For(dog.PhotoFileName), dog.Size, dog.LegalCategory, PhotoUrls.For(dog.PhotoThumbnailFileName), dog.PhotoPlaceholder);
}

public sealed record DogResponse(
    Guid Id,
    IReadOnlyList<DogMemberResponse> Members,
    string Name,
    string? PhotoUrl,
    DogSize Size,
    DateOnly? BirthDate,
    string? Breed,
    Sociability Sociability,
    Reactivity Reactivity,
    LeashHabit LeashHabit,
    string Description,
    string? FavoriteToy,
    string? FavoriteTreat,
    string? FavoriteTerrain,
    DogLegalCategory LegalCategory,
    DateTimeOffset CreatedAt,
    DogMyRole? MyRole,
    string? PhotoThumbnailUrl,
    string? PhotoPlaceholder)
{
    /// <summary>
    /// The dog as <paramref name="viewerId"/> sees it: the humans they cannot see (<paramref name="hiddenUserIds"/>)
    /// disappear from <c>members</c> (V2 spec §4.4), and <c>myRole</c> is their level. Requires <see cref="Dog.Members"/>
    /// and their users to be loaded (<see cref="DogQueries.WithMembers"/>); the set comes from
    /// <c>BlockQueries.HiddenUserIdSetAsync</c>.
    /// </summary>
    public static DogResponse From(Dog dog, IReadOnlySet<Guid> hiddenUserIds, Guid viewerId) =>
        Build(dog, MembersOf(dog, hiddenUserIds), viewerId);

    /// <summary>
    /// The dog with every human, hidden or not. Only for what the specification exempts from hiding: the walk rule of
    /// V1 (participants stay visible, ADR 0048), the administration, and a dog the signed-in user has just created.
    /// Anywhere else, use <see cref="From(Dog, IReadOnlySet{Guid})"/>.
    /// </summary>
    internal static DogResponse FromAllMembers(Dog dog, Guid viewerId) => Build(dog, AllMembersOf(dog), viewerId);

    private static DogResponse Build(Dog dog, IReadOnlyList<DogMemberResponse> members, Guid viewerId) => new(
        dog.Id,
        members,
        dog.Name,
        PhotoUrls.For(dog.PhotoFileName),
        dog.Size,
        dog.BirthDate,
        dog.Breed,
        dog.Sociability,
        dog.Reactivity,
        dog.LeashHabit,
        dog.Description,
        dog.FavoriteToy,
        dog.FavoriteTreat,
        dog.FavoriteTerrain,
        dog.LegalCategory,
        dog.CreatedAt,
        DogAccess.RoleOf(DogAccess.LinkOf(dog, viewerId)),
        PhotoUrls.For(dog.PhotoThumbnailFileName),
        dog.PhotoPlaceholder);

    /// <summary>The humans linked to the dog that are not hidden, oldest link first. Requires <see cref="Dog.Members"/> and their users to be loaded.</summary>
    internal static IReadOnlyList<DogMemberResponse> MembersOf(Dog dog, IReadOnlySet<Guid> hiddenUserIds) =>
        ToResponses(dog.Members.Where(m => !hiddenUserIds.Contains(m.UserId)));

    /// <summary>Every human linked to the dog, hidden or not: see <see cref="FromAllMembers"/>.</summary>
    internal static IReadOnlyList<DogMemberResponse> AllMembersOf(Dog dog) => ToResponses(dog.Members);

    private static List<DogMemberResponse> ToResponses(IEnumerable<DogMember> members) =>
        members
            .OrderBy(m => m.CreatedAt).ThenBy(m => m.UserId)
            .Select(m => new DogMemberResponse(UserSummaryResponse.From(m.User), m.Role, m.IsPrimary))
            .ToList();
}

public static class DogQueries
{
    /// <summary>Display order of a user's dogs: oldest first.</summary>
    public static IQueryable<Dog> OrderForDisplay(this IQueryable<Dog> dogs) =>
        dogs.OrderBy(d => d.CreatedAt).ThenBy(d => d.Id);

    /// <summary>Loads the humans that <see cref="DogResponse.From"/> needs, in the same query (no N+1).</summary>
    public static IQueryable<Dog> WithMembers(this IQueryable<Dog> dogs) => dogs.Include(d => d.Members).ThenInclude(m => m.User);

    /// <summary>Dogs of which <paramref name="userId"/> is an owner, primary or co-owner (ADR 0042, 0050): not the dogs they look after.</summary>
    public static IQueryable<Dog> OwnedBy(this IQueryable<Dog> dogs, Guid userId) =>
        dogs.Where(d => d.Members.Any(m => m.UserId == userId && m.Role == DogMemberRole.Owner));

    /// <summary>
    /// Whether none of the dog's humans is visible to the viewer: the dog is then unknown to them (404
    /// <c>dog.not_found</c>, spec §4.4). Requires <see cref="Dog.Members"/> to be loaded.
    /// </summary>
    public static bool IsHidden(this Dog dog, IReadOnlySet<Guid> hiddenUserIds) =>
        dog.Members.Count > 0 && dog.Members.All(m => hiddenUserIds.Contains(m.UserId));

    /// <summary>Dogs <paramref name="userId"/> is linked to, whatever the role (<c>GET /me/dogs</c>, V2 spec §4.9).</summary>
    public static IQueryable<Dog> LinkedTo(this IQueryable<Dog> dogs, Guid userId) =>
        dogs.Where(d => d.Members.Any(m => m.UserId == userId));

    /// <summary>Whether <paramref name="userId"/> is an owner (primary or co-owner) of the dog.</summary>
    public static Task<bool> IsOwnerAsync(this UzuDbContext db, Guid dogId, Guid userId, CancellationToken cancellationToken) =>
        db.DogMembers.AnyAsync(m => m.DogId == dogId && m.UserId == userId && m.Role == DogMemberRole.Owner, cancellationToken);
}
