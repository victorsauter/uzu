namespace Uzu.Api.Features.Users;

/// <summary>
/// Interests a human shows on their profile (V2 spec §2, §4.5): at most <see cref="User.MaxInterestTags"/>, without
/// duplicates. The list is fixed by the specification; the app holds the French labels.
/// </summary>
public enum InterestTag
{
    Hiking,
    Canicross,
    Training,
    Agility,
    Swimming,
    Nature,
    CityWalks,
    Puppies,
    SeniorDogs,
    Adoption,
    Photography,
    DogSports,
}
