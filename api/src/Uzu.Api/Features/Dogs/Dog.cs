using Uzu.Api.Features.Users;
using Uzu.Api.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Uzu.Api.Features.Dogs;

public enum DogSize
{
    Small,
    Medium,
    Large,
}

public enum Sociability
{
    Easygoing,
    Selective,
    Reserved,
}

public enum Reactivity
{
    None,
    Mild,
    Strong,
}

public enum LeashHabit
{
    OnLeash,
    LongLine,
    OffLeash,
}

/// <summary>Legal category of a dangerous dog (V2 spec §3): categories 1 and 2 trigger the muzzle and leash reminder shown by the app.</summary>
public enum DogLegalCategory
{
    None,
    Category1,
    Category2,
}

/// <summary>
/// Role of a human towards a dog (V2 spec §2, §4.9, ADR 0050): an <see cref="Owner"/> link is the primary owner
/// (<see cref="DogMember.IsPrimary"/>) or a co-owner; a <see cref="Carer"/> link is a regular carer.
/// </summary>
public enum DogMemberRole
{
    Owner,
    Carer,
}

/// <summary>
/// The signed-in user's level on a dog (<c>DogResponse.myRole</c>, V2 spec §2): « Propriétaire », « Copropriétaire »,
/// « Gardien régulier ». Null when the user is not linked to the dog; a one-off carer has no link (task 51).
/// </summary>
public enum DogMyRole
{
    PrimaryOwner,
    CoOwner,
    Carer,
}

public sealed class Dog : IHasCreatedAt
{
    public const int NameMaxLength = 50;
    public const int BreedMaxLength = 80;
    public const int DescriptionMaxLength = 1000;

    /// <summary>Maximum length of each « Il adore » field (<see cref="FavoriteToy"/>, <see cref="FavoriteTreat"/>, <see cref="FavoriteTerrain"/>).</summary>
    public const int FavoriteMaxLength = 60;

    /// <summary>
    /// How many dogs one human may be linked to, shared dogs included (409 <c>dog.limit_reached</c>
    /// beyond; ADR 0037, 0042). Far above any real household; it bounds the public profile, which
    /// lists every dog of a user without paging.
    /// </summary>
    public const int MaxPerOwner = 20;

    /// <summary>
    /// How many dogs one human may be a regular carer of (409 <c>dog.carer_limit_reached</c> beyond; V2 spec §4.9,
    /// ADR 0050). <c>Carer</c> links do not count towards <see cref="MaxPerOwner"/>.
    /// </summary>
    public const int MaxCarerLinksPerUser = 30;

    public Guid Id { get; init; } = Guid.CreateVersion7();

    /// <summary>The humans linked to the dog (ADR 0042, 0050); exactly one primary owner while the dog exists.</summary>
    public List<DogMember> Members { get; } = [];

    public required string Name { get; set; }

    /// <summary>File name in <see cref="Infrastructure.Storage.IPhotoStorage"/>; exposed as <c>photoUrl</c>.</summary>
    public string? PhotoFileName { get; set; }

    /// <summary>Small variant of the photo (<see cref="Photos.PhotoVariants"/>); exposed as <c>photoThumbnailUrl</c>. Null until produced.</summary>
    public string? PhotoThumbnailFileName { get; set; }

    /// <summary>ThumbHash of the photo, Base64; exposed as <c>photoPlaceholder</c>.</summary>
    public string? PhotoPlaceholder { get; set; }

    /// <summary>The photo file and its variant, to erase after the commit that drops them.</summary>
    public IEnumerable<string> PhotoFileNames() => new[] { PhotoFileName, PhotoThumbnailFileName }.OfType<string>();

    public DogSize Size { get; set; }

    public DateOnly? BirthDate { get; set; }

    public string? Breed { get; set; }

    public Sociability Sociability { get; set; }

    public Reactivity Reactivity { get; set; }

    public LeashHabit LeashHabit { get; set; }

    public string Description { get; set; } = "";

    /// <summary>« Il adore » (V2 spec §4.9): the dog's favourite toy, null when not filled in.</summary>
    public string? FavoriteToy { get; set; }

    /// <summary>« Il adore »: the dog's favourite treat, null when not filled in.</summary>
    public string? FavoriteTreat { get; set; }

    /// <summary>« Il adore »: the dog's favourite terrain, null when not filled in.</summary>
    public string? FavoriteTerrain { get; set; }

    /// <summary>Legal category, set by an owner; <see cref="DogLegalCategory.None"/> by default.</summary>
    public DogLegalCategory LegalCategory { get; set; }

    public DateTimeOffset CreatedAt { get; set; }
}

internal sealed class DogConfiguration : IEntityTypeConfiguration<Dog>
{
    public void Configure(EntityTypeBuilder<Dog> builder)
    {
        builder.Property(d => d.Name).HasMaxLength(Dog.NameMaxLength);
        builder.Property(d => d.Breed).HasMaxLength(Dog.BreedMaxLength);
        builder.Property(d => d.Description).HasMaxLength(Dog.DescriptionMaxLength);
        builder.Property(d => d.PhotoFileName).HasMaxLength(64);
        builder.Property(d => d.PhotoThumbnailFileName).HasMaxLength(64);
        builder.Property(d => d.PhotoPlaceholder).HasMaxLength(Photos.PhotoVariants.PlaceholderMaxLength);
        builder.Property(d => d.FavoriteToy).HasMaxLength(Dog.FavoriteMaxLength);
        builder.Property(d => d.FavoriteTreat).HasMaxLength(Dog.FavoriteMaxLength);
        builder.Property(d => d.FavoriteTerrain).HasMaxLength(Dog.FavoriteMaxLength);

        // The "new dog" cards of the feed (task 46): dogs created in the last days, newest first.
        builder.HasIndex(d => d.CreatedAt);
    }
}
