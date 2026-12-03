using Uzu.Api.Features.Dogs;
using Uzu.Api.Features.Users;

namespace Uzu.Api.Features.DemoData;

internal enum DemoSlotKind
{
    /// <summary>The picture of a dog: <c>dog:{ownerKey}/{dogName}</c>.</summary>
    Dog,

    /// <summary>The avatar of a person who has a real photo: <c>member:{key}</c>.</summary>
    Member,

    /// <summary>The cover of a profile: <c>cover:{key}</c>.</summary>
    Cover,

    /// <summary>A photo of a souvenir, neither removed nor erased: <c>souvenir:{key}:{position}</c>.</summary>
    Souvenir,

    /// <summary>A photo of an organisation's page: <c>page:{pageKey}:{position}</c>.</summary>
    Page,
}

/// <summary>
/// A place of the demo set that a curated picture may fill (ADR 0061), computed from the built set, with what is needed
/// to choose the picture: the scene to show, the breeds of the dogs concerned, who or what it is about and the text it
/// illustrates. <see cref="DaysAgo"/> is the age of a souvenir at generation, so that its season can fit.
/// </summary>
internal sealed record DemoSlot(
    string Id,
    DemoSlotKind Kind,
    string Scene,
    IReadOnlyList<string> Breeds,
    string Subject,
    string Text,
    int? DaysAgo = null)
{
    public const string DogScene = "dog-portrait";
    public const string MemberScene = "person-portrait";
    public const string CoverScene = "profile-cover";

    public static DemoSlot OfDog(string ownerKey, Dog dog) =>
        new($"dog:{ownerKey}/{dog.Name}", DemoSlotKind.Dog, DogScene, [dog.Breed!], dog.Name, dog.Description);

    public static DemoSlot OfMember(string key, User user) =>
        new($"member:{key}", DemoSlotKind.Member, MemberScene, [], user.DisplayName, user.Bio);

    public static DemoSlot OfCover(string key, User user, IEnumerable<string> breeds) =>
        new($"cover:{key}", DemoSlotKind.Cover, CoverScene, [.. breeds.Distinct()], user.DisplayName, user.Bio);
}
