using System.ComponentModel.DataAnnotations;
using System.Text.Json.Serialization;
using Uzu.Api.Common;

namespace Uzu.Api.Features.Dogs;

public sealed record CreateDogRequest
{
    [Required]
    [StringLength(Dog.NameMaxLength, MinimumLength = 1)]
    public required string Name { get; init; }

    public required DogSize Size { get; init; }

    [NotInFuture]
    public DateOnly? BirthDate { get; init; }

    [StringLength(Dog.BreedMaxLength)]
    public string? Breed { get; init; }

    public required Sociability Sociability { get; init; }

    public required Reactivity Reactivity { get; init; }

    public required LeashHabit LeashHabit { get; init; }

    [StringLength(Dog.DescriptionMaxLength)]
    public string? Description { get; init; }
}

/// <summary>
/// Partial update of a dog: an omitted property is left unchanged. A null value also
/// leaves required properties unchanged, but clears the optional <c>birthDate</c>, <c>breed</c> and « Il adore »
/// fields (<c>favoriteToy</c>, <c>favoriteTreat</c>, <c>favoriteTerrain</c>).
/// </summary>
public sealed record UpdateDogRequest
{
    private readonly DateOnly? _birthDate;
    private readonly string? _breed;
    private readonly string? _favoriteToy;
    private readonly string? _favoriteTreat;
    private readonly string? _favoriteTerrain;

    [NotBlank]
    [StringLength(Dog.NameMaxLength, MinimumLength = 1)]
    public string? Name { get; init; }

    public DogSize? Size { get; init; }

    /// <summary>Null clears the birth date.</summary>
    [NotInFuture]
    public DateOnly? BirthDate
    {
        get => _birthDate;
        init
        {
            _birthDate = value;
            BirthDateSpecified = true;
        }
    }

    /// <summary>Null clears the breed.</summary>
    [StringLength(Dog.BreedMaxLength)]
    public string? Breed
    {
        get => _breed;
        init
        {
            _breed = value;
            BreedSpecified = true;
        }
    }

    public Sociability? Sociability { get; init; }

    public Reactivity? Reactivity { get; init; }

    public LeashHabit? LeashHabit { get; init; }

    /// <summary>Send an empty string to clear the description.</summary>
    [StringLength(Dog.DescriptionMaxLength)]
    public string? Description { get; init; }

    /// <summary>« Il adore »: null (or blank) clears the favourite toy.</summary>
    [StringLength(Dog.FavoriteMaxLength)]
    public string? FavoriteToy
    {
        get => _favoriteToy;
        init
        {
            _favoriteToy = value;
            FavoriteToySpecified = true;
        }
    }

    /// <summary>« Il adore »: null (or blank) clears the favourite treat.</summary>
    [StringLength(Dog.FavoriteMaxLength)]
    public string? FavoriteTreat
    {
        get => _favoriteTreat;
        init
        {
            _favoriteTreat = value;
            FavoriteTreatSpecified = true;
        }
    }

    /// <summary>« Il adore »: null (or blank) clears the favourite terrain.</summary>
    [StringLength(Dog.FavoriteMaxLength)]
    public string? FavoriteTerrain
    {
        get => _favoriteTerrain;
        init
        {
            _favoriteTerrain = value;
            FavoriteTerrainSpecified = true;
        }
    }

    /// <summary>Legal category (reserved to an owner of the dog); null leaves it unchanged.</summary>
    public DogLegalCategory? LegalCategory { get; init; }

    [JsonIgnore]
    public bool BirthDateSpecified { get; private init; }

    [JsonIgnore]
    public bool BreedSpecified { get; private init; }

    [JsonIgnore]
    public bool FavoriteToySpecified { get; private init; }

    [JsonIgnore]
    public bool FavoriteTreatSpecified { get; private init; }

    [JsonIgnore]
    public bool FavoriteTerrainSpecified { get; private init; }
}

/// <summary>Hands the primary role over to one of the dog's co-owners (V2 spec §4.9).</summary>
public sealed record HandOverPrimaryOwnerRequest
{
    /// <summary>The co-owner who becomes the primary owner.</summary>
    public required Guid UserId { get; init; }
}
