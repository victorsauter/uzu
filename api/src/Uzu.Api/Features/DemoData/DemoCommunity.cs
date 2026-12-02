using Uzu.Api.Features.Organizations;
using Uzu.Api.Features.Reports;

namespace Uzu.Api.Features.DemoData;

/// <summary>
/// A demo organisation. Its members are drawn from the owners (deterministically, see
/// <see cref="DemoDataBuilder"/>); <see cref="ExtraMembers"/> are other people with a <c>Member</c> role.
/// </summary>
internal sealed record DemoOrganization(
    string Key,
    string Name,
    string Description,
    string City,
    OrganizationStatus Status,
    string Owner,
    string[] Educators,
    int MemberCount,
    int PendingRequestCount,
    string[]? ExtraMembers = null,
    OrganizationKind Kind = OrganizationKind.Club);

/// <summary><see cref="Blocker"/> blocked <see cref="Blocked"/> (person keys).</summary>
internal sealed record DemoBlock(string Blocker, string Blocked, int DaysAgo);

/// <summary>A report for the administration. The dog is given as (owner key, dog name), the walk by its template key.</summary>
internal sealed record DemoReport(
    string Reporter,
    ReportType Type,
    ReportStatus Status,
    string Facts,
    int DaysAgo,
    string? TargetUser = null,
    (string Owner, string Name)? TargetDog = null,
    string? Walk = null,
    string? AdminNote = null);

/// <summary>
/// A report about a piece of content (V2 spec §4.3), by its kind and its demo key (<see cref="DemoDataBuilder"/> registers the
/// content: souvenir and care request keys, <c>souvenirKey:position</c> for a photo, <c>threadKey:index</c> for a message, and so on).
/// </summary>
internal sealed record DemoContentReport(
    string Reporter,
    ReportType Type,
    ReportStatus Status,
    string Facts,
    int DaysAgo,
    ReportContentKind Kind,
    string Key,
    string? AdminNote = null);

/// <summary>
/// A dog of <see cref="Owner"/> (person key, dog name) that <see cref="CoOwner"/> also owns (ADR 0042),
/// linked <see cref="DaysAgo"/> days ago, as if an invitation had been accepted.
/// </summary>
internal sealed record DemoSharedDog(string Owner, string Name, string CoOwner, int DaysAgo);

/// <summary>A regular carer (spec §4.9) of a dog of <see cref="Owner"/> (person key, dog name), linked <see cref="DaysAgo"/> days ago.</summary>
internal sealed record DemoCarerLink(string Owner, string Name, string Carer, int DaysAgo);

internal static class DemoCommunity
{
    /// <summary>
    /// Romain Gasser and Laura Petit share Oscar: Laura brings him to « Cani-balade au lever du
    /// soleil » (DemoWalks), so that Romain sees « Déjà inscrit par Laura » on that walk.
    /// </summary>
    public static readonly IReadOnlyList<DemoSharedDog> SharedDogs =
    [
        new("romain-gasser", "Oscar", "laura-petit", 90),

        // V2: couples and families who share a dog, so that « Mes chiens » shows co-owners (spec §4.9).
        new("monique-biehler", "Kiki", "louis-fournier", 150),
        new("emma-hug", "Gaïa", "quentin-strub", 40),
    ];

    /// <summary>
    /// Regular carers: neighbours or friends who look after a dog now and then. Camille Aubry (no dog) looks after Filou,
    /// so that the « Mes chiens » of Marie Schmitt shows the three levels of rights (primary owner, co-owner, carer).
    /// </summary>
    public static readonly IReadOnlyList<DemoCarerLink> CarerLinks =
    [
        new("marie-schmitt", "Filou", "camille-aubry", 60),
        new("odile-bilger", "Pépère", "pierre-obrecht", 90),
        new("julie-bernard", "Câline", "theo-lang", 30),
        new("joseph-ehret", "Hector", "leonie-muller", 120),
        new("thomas-haas", "Oslo", "melanie-roth", 20),
    ];

    public static readonly IReadOnlyList<DemoOrganization> Organizations =
    [
        new("club-sundgau", "Club canin du Sundgau",
            "Club d'éducation canine associatif. École du chiot, éducation de base et balades collectives encadrées par nos moniteurs bénévoles. Méthodes positives uniquement.",
            "Seppois-le-Haut", OrganizationStatus.Approved, "sandrine-gutzwiller", ["marc-hell", "pauline-dubois"], 18, 3, ["lucie-reinhard"], OrganizationKind.Club),
        new("educanine-largue", "Éducanine de la Largue",
            "Cabinet d'éducation et de comportement canin. Balades éducatives en petit groupe pour travailler le rappel, la marche en laisse et la rencontre avec d'autres chiens.",
            "Dannemarie", OrganizationStatus.Approved, "caroline-fuchs", ["jerome-kempf"], 10, 2, Kind: OrganizationKind.Educator),
        new("pattes-ill", "Les Pattes de l'Ill",
            "Éducateur canin indépendant : balades encadrées pour chiots et jeunes chiens, conseils personnalisés pour bien démarrer.",
            "Altkirch", OrganizationStatus.Approved, "hugo-lefebvre", [], 7, 1, Kind: OrganizationKind.Educator),
        new("cani-sentiers", "Cani'Sentiers du Jura alsacien",
            "Sorties de cani-rando à la demi-journée ou à la journée, entre Sundgau et Jura suisse. Chiens sportifs et marcheurs motivés bienvenus.",
            "Pfetterhouse", OrganizationStatus.Approved, "manon-wagner", ["antoine-riss", "delphine-ott"], 12, 2, Kind: OrganizationKind.OtherProfessional),
        new("o-chiens-sages", "Ô Chiens Sages",
            "Éducation positive à domicile et en petit groupe, dans tout le Sundgau.",
            "Hirsingue", OrganizationStatus.Pending, "lucie-reinhard", [], 0, 0, Kind: OrganizationKind.Educator),

        // V2 (spec §4.14): a kennel and a business around dogs, with a page and no members.
        new("pension-sundgau", "Pension du Sundgau",
            "Pension canine à la campagne : douze box spacieux avec parc extérieur, promenades quotidiennes en forêt et nouvelles par photo chaque jour. Vaccins à jour exigés.",
            "Ueberstrass", OrganizationStatus.Approved, "eugenie-walch", [], 0, 0, Kind: OrganizationKind.Kennel),
        new("poil-doux", "Toilettage Poil'Doux",
            "Salon de toilettage sur rendez-vous : bain, coupe, épilation et soins pour chiens de toutes tailles, dans une ambiance calme.",
            "Altkirch", OrganizationStatus.Approved, "stephanie-lorentz", [], 0, 0, Kind: OrganizationKind.OtherProfessional),
    ];

    /// <summary>Signed in as Thomas Haas, walks where Benoît Horny or Sébastien Stoecklin take part carry the « Participant bloqué » warning.</summary>
    public static readonly IReadOnlyList<DemoBlock> Blocks =
    [
        new("thomas-haas", "benoit-horny", 12),
        new("thomas-haas", "sebastien-stoecklin", 30),
        new("leonie-muller", "benoit-horny", 9),
    ];

    public static readonly IReadOnlyList<DemoReport> Reports =
    [
        new("thomas-haas", ReportType.HumanBehavior, ReportStatus.Reviewed,
            "Lors d'une balade au canal, ce monsieur m'a crié dessus parce que mon chien s'approchait du sien, avec des propos insultants devant des enfants.",
            13, TargetUser: "benoit-horny",
            AdminNote: "Les deux personnes ont été contactées ; rappel des règles de courtoisie envoyé."),
        new("brigitte-faure", ReportType.IncidentNoInjury, ReportStatus.Open,
            "Diesel a bousculé ma chienne à plusieurs reprises pendant le jeu. Aucune blessure, mais elle a eu très peur et le propriétaire ne l'a pas rappelé.",
            4, TargetDog: ("sebastien-stoecklin", "Diesel")),
        new("aurelie-hartmann", ReportType.BiteOrInjury, ReportStatus.Open,
            "Morsure superficielle à l'oreille de mon chien lors d'un croisement sur le chemin des étangs. Soins faits au cabinet, rien de grave mais je préfère le signaler.",
            2, TargetDog: ("kevin-ritter", "Tyson"), Walk: "past-reactive"),
        new("romain-gasser", ReportType.Altercation, ReportStatus.Closed,
            "Deux chiens se sont battus au départ de la balade. Ils ont été séparés rapidement, sans blessure, mais l'ambiance était tendue.",
            22, Walk: "past-bisel",
            AdminNote: "Incident clos après échange avec l'organisateur : chiens séparés au départ désormais."),
    ];

    /// <summary>
    /// V2 reports: one per kind of content that can be reported, the eight report types between them, the three states, content
    /// removed by an administrator, and one whose files were erased after the retention (spec §4.3).
    /// </summary>
    public static readonly IReadOnlyList<DemoContentReport> ContentReports =
    [
        new("julie-bernard", ReportType.Spam, ReportStatus.Open,
            "Ce commentaire sous mon souvenir n'a rien à voir avec les chiens : c'est de la publicité pour un site.",
            1, ReportContentKind.Comment, "welcome-julie:spam"),
        new("laura-petit", ReportType.InappropriateContent, ReportStatus.Reviewed,
            "Ce souvenir montre ma voisine et son chien sans son accord, avec un commentaire moqueur.",
            4, ReportContentKind.Souvenir, "removed-kevin",
            AdminNote: "Souvenir retiré, l'auteur a été prévenu. Un rappel des règles lui a été envoyé."),
        new("damien-heyer", ReportType.PrivacyViolation, ReportStatus.Closed,
            "Une personne qui ne voulait pas être photographiée apparaît sur ces photos de la ferme.",
            102, ReportContentKind.Souvenir, "purged-joseph",
            AdminNote: "Photos retirées à la demande de la personne concernée ; les fichiers ont été effacés à la fin de la durée de conservation."),
        new("nathalie-durand", ReportType.PrivacyViolation, ReportStatus.Open,
            "On reconnaît un promeneur au second plan, qui m'a dit ne pas vouloir apparaître sur Uzu.",
            1, ReportContentKind.Photo, "arthur-largue:2"),
        new("laura-petit", ReportType.Harassment, ReportStatus.Open,
            "Ce message est insultant : la personne me reproche d'être là alors que je n'ai rien fait.",
            8, ReportContentKind.Message, "mathis-laura:0"),
        new("laura-petit", ReportType.Spam, ReportStatus.Closed,
            "Cette demande propose de l'argent contre une garde et donne un numéro de téléphone : ce n'est pas l'esprit d'Uzu.",
            3, ReportContentKind.CareRequest, "removed-offer",
            AdminNote: "Demande retirée : sur Uzu, la garde reste gratuite. Rappel envoyé à l'auteur."),
        new("emilie-thiebaut", ReportType.InappropriateContent, ReportStatus.Reviewed,
            "Cet avis laisse entendre que j'ai été en retard, ce qui est faux : j'ai les messages.",
            12, ReportContentKind.Review, "completed-old:owner",
            AdminNote: "Avis conforme aux règles de modération, conservé. Les deux personnes ont été informées."),
        new("marie-schmitt", ReportType.InappropriateContent, ReportStatus.Open,
            "Une personne que je ne connais pas m'écrit sur un ton déplacé dans sa demande d'ami.",
            5, ReportContentKind.FriendRequest, "kevin-ritter>marie-schmitt"),
    ];
}

internal sealed partial class DemoDataBuilder
{
    /// <summary>
    /// The reports about content (spec §4.3): the reporter, the content's author as target, and the copy taken at report time,
    /// truncated like the API does.
    /// </summary>
    private void AddV2Reports()
    {
        foreach (var spec in DemoCommunity.ContentReports)
        {
            var (id, authorId, snapshot) = Reportable(spec.Kind, spec.Key);
            var report = new Report
            {
                ReporterId = UserOf(spec.Reporter).Id,
                TargetUserId = authorId,
                ContentKind = spec.Kind,
                ContentId = id,
                ContentSnapshot = ReportableContentRegistry.Truncate(snapshot),
                Type = spec.Type,
                Facts = spec.Facts,
                Status = spec.Status,
                AdminNote = spec.AdminNote,
            };
            Created(report, _now.AddDays(-spec.DaysAgo).AddHours(-2));
            _set.Reports.Add(report);
        }
    }
}
