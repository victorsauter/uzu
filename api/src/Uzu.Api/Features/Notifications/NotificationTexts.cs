using Uzu.Api.Features.Organizations;
using Uzu.Api.Features.Reports;
using Uzu.Api.Features.Users;

namespace Uzu.Api.Features.Notifications;

/// <summary>Preference that governs a notification type (spec §3, §4.4, third column).</summary>
public enum NotificationCategory
{
    Registrations,
    WalkChanges,
    Messages,
    Reminders,

    /// <summary>Friends, paws, comments and dog tags (V2 spec §4.15).</summary>
    Social,

    /// <summary>Care: registrations by a carer, care requests and cares (V2 spec §4.15); the care reminder follows <see cref="Reminders"/>.</summary>
    Care,

    /// <summary>Changes to the person's rights on a dog (new primary owner, dog deleted; V2 spec §4.15): not a user preference, always sent.</summary>
    DogRights,

    /// <summary>
    /// Notifications of the administration (to administrators, or what they decided about a content or an organisation); not a
    /// user preference, always sent.
    /// </summary>
    Administration,
}

/// <summary>What the texts of a notification can use.</summary>
/// <param name="ActorName">Display name of who performed the action, or a neutral word if unknown.</param>
/// <param name="Change">See <see cref="NotificationRequest.Change"/>.</param>
/// <param name="ApprovalWithdrawn">See <see cref="NotificationRequest.ApprovalWithdrawn"/>.</param>
internal sealed record NotificationTextContext(
    NotificationSubject Subject, string ActorName, string? Detail, OrganizationChange? Change = null, bool ApprovalWithdrawn = false)
{
    public string When => Subject.StartsAt is { } startsAt ? ParisTime.DayAndTime(startsAt) : "";

    public string Time => Subject.StartsAt is { } startsAt ? ParisTime.TimeOfDay(startsAt) : "";
}

internal sealed record NotificationText(string Title, string Body);

/// <summary>
/// Every notification type with its preference and its French texts, in one place (shown to
/// users, so in French; see CLAUDE.md). Adding a type is one line here.
/// </summary>
internal static class NotificationTexts
{
    private const int MessageExcerptLength = 120;

    private static readonly Dictionary<NotificationType, (NotificationCategory Category, Func<NotificationTextContext, NotificationText> Text)> Catalog = new()
    {
        [NotificationType.RegistrationCreated] = (NotificationCategory.Registrations, c => new("Nouvelle inscription", $"{c.ActorName} participera à « {c.Subject.Name} ».")),
        [NotificationType.RegistrationRequested] = (NotificationCategory.Registrations, c => new("Nouvelle demande", $"{c.ActorName} demande à participer à « {c.Subject.Name} ».")),
        [NotificationType.RegistrationAccepted] = (NotificationCategory.Registrations, c => new("Inscription acceptée", $"Ta participation à « {c.Subject.Name} » est confirmée.")),
        [NotificationType.RegistrationDeclined] = (NotificationCategory.Registrations, c => new("Inscription refusée", $"Ton inscription à « {c.Subject.Name} » n'a pas été retenue.")),
        [NotificationType.RegistrationCancelledByOwner] = (NotificationCategory.Registrations, c => new("Inscription annulée", $"{c.ActorName} a annulé l'inscription de {c.Detail ?? "ton chien"} à « {c.Subject.Name} ».")),
        [NotificationType.WalkUpdated] = (NotificationCategory.WalkChanges, c => new("Balade modifiée", $"« {c.Subject.Name} » a changé : prévue le {c.When}.")),
        [NotificationType.WalkCancelled] = (NotificationCategory.WalkChanges, c => new("Balade annulée", $"« {c.Subject.Name} », prévue le {c.When}, est annulée.")),
        [NotificationType.MessagePosted] = (NotificationCategory.Messages, c => new(c.Subject.Name, $"{c.ActorName} : {Excerpt(c.Detail)}")),
        [NotificationType.WalkReminder] = (NotificationCategory.Reminders, c => new("Balade bientôt", $"« {c.Subject.Name} » commence à {c.Time}.")),
        [NotificationType.SeriesWalkCreated] = (NotificationCategory.WalkChanges, c => new("Nouvelle date", $"« {c.Subject.Name} » revient le {c.When}. Inscris-toi à nouveau pour y participer.")),
        [NotificationType.MembershipRequested] = (NotificationCategory.Registrations, c => new("Nouvelle demande d'adhésion", $"{c.ActorName} demande à rejoindre « {c.Subject.Name} ».")),
        [NotificationType.MembershipAccepted] = (NotificationCategory.Registrations, c => new("Adhésion acceptée", $"Tu fais maintenant partie de « {c.Subject.Name} ».")),
        // Always sent, like the other answers of an administrator (V2 spec §4.15).
        [NotificationType.OrganizationApproved] = (NotificationCategory.Administration, c => new("Organisation validée", $"« {c.Subject.Name} » est validée : tu peux y proposer des balades.")),
        // Shown on the lock screen: the category only, never the facts nor who is involved.
        [NotificationType.ReportCreated] = (NotificationCategory.Administration, c => new("Nouveau signalement", $"Un signalement « {c.Subject.Name} » attend d'être examiné.")),
        // The administrator's reason, never the reporter (V2 spec §4.3); its final full stop is the text's.
        [NotificationType.ContentRemoved] = (NotificationCategory.Administration, c => new("Contenu retiré", $"Un de tes contenus a été retiré : {(c.Detail ?? "").Trim().TrimEnd('.')}.")),
        [NotificationType.FriendRequest] = (NotificationCategory.Social, c => new("Nouvelle demande d'ami", $"{c.ActorName} veut devenir ton ami.")),
        [NotificationType.FriendAccepted] = (NotificationCategory.Social, c => new("Demande acceptée", $"{c.ActorName} et toi êtes amis.")),
        [NotificationType.SouvenirPawed] = (NotificationCategory.Social, c => new("Nouvelle patte", PawedBody(c))),
        [NotificationType.SouvenirCommented] = (NotificationCategory.Social, c => new("Nouveau commentaire", $"{c.ActorName} : {Excerpt(c.Detail)}")),
        [NotificationType.DogTagged] = (NotificationCategory.Social, c => new("Nouveau souvenir", $"{c.ActorName} a identifié {c.Detail ?? "ton chien"} dans un souvenir.")),
        [NotificationType.DogRegisteredByCarer] = (NotificationCategory.Care, c => new("Inscription par un gardien", $"{c.ActorName} a inscrit {c.Detail ?? "ton chien"} à « {c.Subject.Name} ».")),
        [NotificationType.DogPrimaryChanged] = (NotificationCategory.DogRights, c => new($"Tu es propriétaire de {c.Subject.Name}", $"Tu es maintenant le propriétaire principal de {c.Subject.Name}.")),
        [NotificationType.DogDeleted] = (NotificationCategory.DogRights, c => new("Chien supprimé", $"{c.ActorName} a supprimé la fiche de {c.Subject.Name}.")),
        // Care (V2 spec §4.15): the subject's name is the lower-case kind (« promenade »…), capitalised at the start of a sentence.
        [NotificationType.CareInvited] = (NotificationCategory.Care, c => new("Demande de garde", $"{c.ActorName} te demande : {c.Subject.Name}, le {c.When}.")),
        [NotificationType.CareApplication] = (NotificationCategory.Care, c => new("Nouvelle candidature", $"{c.ActorName} se propose pour {c.Subject.Name}, le {c.When}.")),
        [NotificationType.CareAccepted] = (NotificationCategory.Care, c => new("Garde confirmée", $"{Capitalize(c.Subject.Name)} le {c.When} : c'est confirmé avec {c.ActorName}.")),
        [NotificationType.CareDeclined] = (NotificationCategory.Care, c => new("Demande non retenue", c.Detail == CareDeclinedToCreator
            ? $"{c.ActorName} ne peut pas assurer {c.Subject.Name} le {c.When}."
            : $"{Capitalize(c.Subject.Name)} le {c.When} ne se fera pas avec toi.")),
        [NotificationType.CareRequestCancelled] = (NotificationCategory.Care, c => new("Demande annulée", $"{Capitalize(c.Subject.Name)} le {c.When} est annulé.")),
        [NotificationType.CareCancelled] = (NotificationCategory.Care, c => new("Garde annulée", $"{c.ActorName} a annulé {c.Subject.Name} le {c.When}.")),
        // A reminder, like the walk reminder: it follows the « reminders » preference (V2 spec §4.15).
        [NotificationType.CareStarting] = (NotificationCategory.Reminders, c => new("Garde bientôt", $"{Capitalize(c.Subject.Name)} commence à {c.Time}.")),
        [NotificationType.CareCompleted] = (NotificationCategory.Care, c => new("Garde terminée", $"{Capitalize(c.Subject.Name)} est terminé. Tu peux laisser un avis pendant 14 jours.")),
        [NotificationType.ReviewPublished] = (NotificationCategory.Care, c => new("Nouvel avis", "Un avis sur toi vient d'être publié.")),
        // Organisations (V2 spec §4.14, §4.15). To the administrators: only that something waits, never a name.
        [NotificationType.OrganizationSubmitted] = (NotificationCategory.Administration, c => new("Nouvelle organisation", "Une organisation attend ta validation.")),
        [NotificationType.OrganizationChangeRequested] = (NotificationCategory.Administration, c => new("Changement demandé", "Une organisation demande à changer de nom ou de type.")),
        // To the owner: the reason is the administrator's, sent as is.
        [NotificationType.OrganizationChangeAccepted] = (NotificationCategory.Administration, c => new("Changement accepté", ChangeAcceptedBody(c))),
        [NotificationType.OrganizationChangeDeclined] = (NotificationCategory.Administration, c => new("Changement refusé", $"{ChangeDeclinedBody(c)} Motif : {c.Detail}")),
        [NotificationType.OrganizationRejected] = (NotificationCategory.Administration, c => c.ApprovalWithdrawn
            ? new("Validation retirée", $"« {c.Subject.Name} » n'est plus validée. Motif : {c.Detail}")
            : new("Organisation refusée", $"« {c.Subject.Name} » n'est pas validée. Motif : {c.Detail}")),
    };

    /// <summary>French labels of the organisation kinds (V2 spec §2).</summary>
    private static readonly Dictionary<OrganizationKind, string> OrganizationKindLabels = new()
    {
        [OrganizationKind.Club] = "Club",
        [OrganizationKind.Educator] = "Éducateur",
        [OrganizationKind.Kennel] = "Pension",
        [OrganizationKind.OtherProfessional] = "Autre professionnel",
    };

    /// <summary>Lower-case French labels of the care kinds, the <c>{type}</c> of the care texts (V2 spec §4.15).</summary>
    private static readonly Dictionary<CareKind, string> CareKindLabels = new()
    {
        [CareKind.OneOffWalk] = "promenade",
        [CareKind.DayCare] = "garde à la journée",
        [CareKind.OvernightCare] = "garde avec nuits",
    };

    /// <summary>Detail of a <c>care_declined</c> sent to the creator (the target declined); the candidate's text otherwise.</summary>
    public const string CareDeclinedToCreator = "creator";

    public static string CareKindLabel(CareKind kind) => CareKindLabels[kind];

    /// <summary>
    /// Name shown for the other person of a direct or care conversation once their account is deleted (conversation titles
    /// of V2 spec §4.13 and the <c>message_posted</c> title).
    /// </summary>
    public const string FormerMember = "Ancien membre";

    /// <summary>Title of a care conversation, e.g. « Promenade avec Julie » (V2 spec §4.13).</summary>
    public static string CareConversationTitle(CareKind kind, string otherName) => $"{Capitalize(CareKindLabel(kind))} avec {otherName}";

    /// <summary>Title of a care request on the map, e.g. « Promenade » (V2 spec §4.14).</summary>
    public static string CareRequestPlaceTitle(CareKind kind) => Capitalize(CareKindLabel(kind));

    /// <summary>French labels of the report categories (spec §2).</summary>
    private static readonly Dictionary<ReportType, string> ReportTypeLabels = new()
    {
        [ReportType.IncidentNoInjury] = "Incident sans blessure",
        [ReportType.Altercation] = "Altercation",
        [ReportType.BiteOrInjury] = "Morsure ou blessure",
        [ReportType.HumanBehavior] = "Comportement d'un humain",
        [ReportType.InappropriateContent] = "Contenu inapproprié",
        [ReportType.Spam] = "Spam",
        [ReportType.Harassment] = "Harcèlement",
        [ReportType.PrivacyViolation] = "Atteinte à la vie privée",
    };

    public static string ReportTypeLabel(ReportType type) => ReportTypeLabels.GetValueOrDefault(type, "Autre");

    /// <summary>Shown when the actor's account no longer exists.</summary>
    public const string UnknownActor = "Quelqu'un";

    public static NotificationCategory CategoryOf(NotificationType type) => Catalog[type].Category;

    public static NotificationText For(NotificationType type, NotificationTextContext context) => Catalog[type].Text(context);

    /// <summary>Types without texts; empty unless a type was added without its line (checked by a test).</summary>
    public static IEnumerable<NotificationType> Missing => Enum.GetValues<NotificationType>().Where(t => !Catalog.ContainsKey(t));

    /// <summary>« {nom} a mis une patte… », or « {nom} et {n} autres ont mis une patte… » (the detail is {n}).</summary>
    private static string PawedBody(NotificationTextContext c) =>
        int.TryParse(c.Detail, out var others) && others > 0
            ? $"{c.ActorName} et {others} {(others == 1 ? "autre" : "autres")} ont mis une patte à ton souvenir."
            : $"{c.ActorName} a mis une patte à ton souvenir.";

    /// <summary>The change that applies now: a name, a kind or both.</summary>
    private static string ChangeAcceptedBody(NotificationTextContext c) => c.Change switch
    {
        { ChangesName: true, ChangesKind: true } both =>
            $"« {both.PreviousName} » s'appelle maintenant « {both.RequestedName} ». Son type est maintenant « {OrganizationKindLabels[both.RequestedKind]} ».",
        { ChangesKind: true } kind => $"Le type de « {kind.PreviousName} » est maintenant « {OrganizationKindLabels[kind.RequestedKind]} ».",
        { } name => $"« {name.PreviousName} » s'appelle maintenant « {name.RequestedName} ».",
        null => throw new ArgumentException("The change is required.", nameof(c)),
    };

    /// <summary>What the organisation keeps: its name, its kind or both.</summary>
    private static string ChangeDeclinedBody(NotificationTextContext c) => c.Change switch
    {
        { ChangesName: true, ChangesKind: true } => $"« {c.Subject.Name} » garde son nom et son type.",
        { ChangesKind: true } => $"« {c.Subject.Name} » garde son type.",
        { } => $"« {c.Subject.Name} » garde son nom.",
        null => throw new ArgumentException("The change is required.", nameof(c)),
    };

    private static string Capitalize(string text) => text.Length == 0 ? text : string.Concat(char.ToUpperInvariant(text[0]).ToString(), text.AsSpan(1));

    private static string Excerpt(string? text)
    {
        var value = (text ?? "").ReplaceLineEndings(" ").Trim();
        return value.Length <= MessageExcerptLength ? value : string.Concat(value.AsSpan(0, MessageExcerptLength - 1).TrimEnd(), "…");
    }
}

/// <summary>
/// Dates as shown in notifications, in the pilot's time zone (spec §7), e.g. « jeudi 26 novembre à 10:00 »; also the
/// calendar dates of profiles.
/// </summary>
internal static class ParisTime
{
    private static readonly string[] Days = ["dimanche", "lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi"];

    private static readonly string[] Months =
        ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];

    private static readonly TimeZoneInfo Zone = TimeZoneInfo.FindSystemTimeZoneById(Walks.WalkSeries.DefaultTimeZone);

    // Built by hand: the API runs with invariant globalization (no French culture data).
    public static string DayAndTime(DateTimeOffset value)
    {
        var local = TimeZoneInfo.ConvertTime(value, Zone);
        return $"{Days[(int)local.DayOfWeek]} {local.Day} {Months[local.Month - 1]} à {TimeOfDay(value)}";
    }

    /// <summary>The calendar date of <paramref name="value"/> in Paris (« membre depuis », last activity).</summary>
    public static DateOnly DateOf(DateTimeOffset value) => DateOnly.FromDateTime(TimeZoneInfo.ConvertTime(value, Zone).DateTime);

    public static string TimeOfDay(DateTimeOffset value)
    {
        var local = TimeZoneInfo.ConvertTime(value, Zone);
        return $"{local.Hour:00}:{local.Minute:00}";
    }
}
