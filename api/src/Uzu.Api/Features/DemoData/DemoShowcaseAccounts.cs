namespace Uzu.Api.Features.DemoData;

/// <summary>A demo person worth signing in as to show the app, with the French tag the app prints next to the name.</summary>
internal sealed record DemoShowcaseAccount(string Key, string Tag);

/// <summary>
/// The demo accounts that show the most of the app, in the order the account list starts with. Only derived from the
/// subject when the list is read, nothing is stored. Each tag is a promise about the generated set (<c>DemoShowcaseAccountTests</c>).
/// </summary>
internal static class DemoShowcaseAccounts
{
    public static readonly IReadOnlyList<DemoShowcaseAccount> All =
    [
        new("marie-schmitt", "Démo complète : discussions, amis, garde"),
        new("julie-bernard", "Nouvelle venue : balades et souvenirs"),
        new("leonie-muller", "Garde confiée, avec son journal"),
        new("camille-aubry", "Gardienne sans chien"),
        new("manon-wagner", "Pro : cani-rando et photos"),
    ];

    /// <summary>The place of a demo account in <see cref="All"/>; <see cref="int.MaxValue"/> for every other account.</summary>
    public static int RankOf(string subject)
    {
        for (var rank = 0; rank < All.Count; rank++)
        {
            if (subject == DemoDataBuilder.SubjectPrefix + All[rank].Key)
            {
                return rank;
            }
        }

        return int.MaxValue;
    }

    /// <summary>The tag of a demo account; null outside <see cref="All"/>.</summary>
    public static string? TagOf(string subject)
    {
        var rank = RankOf(subject);
        return rank < All.Count ? All[rank].Tag : null;
    }
}
