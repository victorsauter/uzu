using Uzu.Api.Features.Care;
using Uzu.Api.Features.Conversations;
using Uzu.Api.Features.Dogs;
using Uzu.Api.Features.Messages;
using Uzu.Api.Features.Reports;
using Uzu.Api.Features.Users;
using Uzu.Api.Features.Walks;
using Uzu.Api.Infrastructure.Persistence;
using static Uzu.Api.Features.Care.CareApplicationOrigin;
using static Uzu.Api.Features.Care.CareApplicationStatus;
using static Uzu.Api.Features.Care.CareRequestStatus;

namespace Uzu.Api.Features.DemoData;

/// <summary>
/// An application to a care request and its care conversation (spec §4.11, §4.13). <see cref="Lines"/> are the messages of the
/// conversation: speaker 0 is the creator of the request, 1 the candidate, the minutes counted from the creation of the application.
/// <see cref="UnreadBy"/> is 0 or 1 when that person has not read the end of the conversation.
/// </summary>
internal sealed record DemoCareApplication(
    string Carer,
    CareApplicationOrigin Origin,
    CareApplicationStatus Status,
    string Message,
    int DaysAgo,
    DemoLine[] Lines,
    int UnreadBy = -1);

/// <summary>A review after a care (spec §4.12): <see cref="ByOwner"/> true for the creator reviewing the carer, false for the opposite.</summary>
internal sealed record DemoCareReview(bool ByOwner, int Rating, string Text, int DaysAfterEnd);

/// <summary>
/// A demo care request, with its dates counted in local days from today (<see cref="StartDay"/> negative: past) and its local times.
/// <see cref="Care"/> is the status of the care it led to (the first occurrence, or all those of a weekly series). The demo covers
/// every state: open, published and targeted with a pending invitation, confirmed with an upcoming care, a care in progress,
/// completed cares with a journal, cancelled, a weekly series, expired, and one removed by an administrator.
/// </summary>
internal sealed record DemoCareRequest(
    string Key,
    string Creator,
    string[] Dogs,
    CareKind Kind,
    CarePlace Place,
    int StartDay,
    TimeOnly StartTime,
    int EndDay,
    TimeOnly EndTime,
    CareRequestStatus Status,
    int CreatedDaysAgo,
    string Note,
    bool Published = false,
    string? Target = null,
    bool Repeat = false,
    int RepeatWeeks = 0,
    DemoCareApplication[]? Applications = null,
    CareStatus? Care = null,
    string? CancelReason = null,
    DemoCareReview[]? Reviews = null,
    int? RemovedDaysAgo = null);

internal static class DemoCare
{
    public static readonly IReadOnlyList<DemoCareRequest> All =
    [
        // Open and published, with applications of every kind (pending, withdrawn).
        new("open-day", "julie-bernard", ["Câline"], CareKind.DayCare, CarePlace.CarerHome, 4, new(8, 30), 4, new(17, 30), Open, 2,
            "Je travaille toute la journée à Mulhouse. Câline a quatorze mois, elle est sociable et sait marcher en laisse ; elle a surtout besoin de sorties.",
            Published: true,
            Applications:
            [
                new("camille-aubry", Applied, Pending, "Bonjour Julie, je connais déjà Câline et je suis libre ce jour-là !", 1,
                    [new(1, 0, "Bonjour Julie, je connais déjà Câline et je suis libre ce jour-là !"), new(0, 25, "Super, merci Camille ! Tu peux passer la chercher vers 8 h 30 ?"), new(1, 32, "Parfait. J'ai un jardin clos où elle pourra jouer.")], UnreadBy: 0),
                new("pierre-obrecht", Applied, Pending, "Je suis à la retraite, j'ai un grand terrain et tout mon temps.", 1,
                    [new(1, 0, "Je suis à la retraite, j'ai un grand terrain et tout mon temps."), new(0, 50, "Merci Pierre, je regarde et je te dis très vite !")], UnreadBy: 1),
                new("dylan-pfister", Applied, Withdrawn, "Ça m'intéresse, je termine tôt ce jour-là.", 2,
                    [new(1, 0, "Ça m'intéresse, je termine tôt ce jour-là."), new(1, 200, "Finalement je ne suis pas libre, désolé !")], UnreadBy: 0),
            ]),

        // Targeted at one person (not published): a pending invitation.
        new("invited-oslo", "thomas-haas", ["Oslo"], CareKind.OneOffWalk, CarePlace.OwnerHome, 2, new(12, 0), 2, new(13, 0), Open, 1,
            "Je suis coincé en réunion à midi : une grande promenade dans la forêt derrière la maison lui ferait du bien.",
            Target: "theo-lang",
            Applications:
            [
                new("theo-lang", Invited, Pending, "", 1,
                    [new(0, 0, "Salut Théo ! Tu peux promener Oslo jeudi midi ? Je suis coincé en réunion."), new(1, 60, "Avec plaisir, je termine mes cours à 11 h 45.")], UnreadBy: 0),
            ]),

        // Confirmed, with a care to come, and a second candidate who was declined.
        new("confirmed-overnight", "marie-schmitt", ["Filou", "Praline"], CareKind.OvernightCare, CarePlace.CarerHome, 6, new(10, 0), 9, new(10, 0), Confirmed, 5,
            "Un week-end prolongé chez ma sœur, sans chiens. Ils ont l'habitude du jardin et de la vie à la maison.",
            Published: true, Care: CareStatus.Scheduled,
            Applications:
            [
                new("camille-aubry", Applied, Accepted, "Bonjour Marie, je peux garder Filou et Praline : mon jardin est clos.", 4,
                    [new(1, 0, "Bonjour Marie, je peux garder Filou et Praline : mon jardin est clos."), new(0, 30, "Génial Camille, merci ! Tu connais déjà Filou."), new(1, 34, "Oui, c'est mon pote. Je passe te voir avant pour la fiche de soins."), new(0, 120, "On se voit mardi alors ?"), new(1, 130, "Mardi à 18 h, parfait.")], UnreadBy: 0),
                new("sabine-kuntz", Applied, Declined, "Je suis libre du 6 au 9 également.", 4,
                    [new(1, 0, "Je suis libre du 6 au 9 également."), new(0, 300, "Merci Sabine, j'ai choisi une autre personne, désolée !")], UnreadBy: 1),
            ]),

        // A care in progress: it began yesterday evening, it ends tomorrow morning (always in progress today).
        new("in-progress", "celine-fischer", ["Biscotte"], CareKind.OvernightCare, CarePlace.CarerHome, -1, new(17, 0), 1, new(11, 0), Confirmed, 6,
            "Un déplacement professionnel de deux nuits. Biscotte mange matin et soir, et adore les promenades dans les champs.",
            Target: "pierre-obrecht", Care: CareStatus.Scheduled,
            Applications:
            [
                new("pierre-obrecht", Invited, Accepted, "", 5,
                    [new(0, 0, "Bonjour Pierre, merci d'accepter de garder Biscotte !"), new(1, 20, "Aucun souci, j'ai déjà prévu le panier dans le salon."), new(0, 25, "Elle mange matin et soir, tout est noté sur la fiche."), new(1, 31, "Reçu, ne t'inquiète pas.")]),
            ]),

        // Completed, with a journal and two reviews published.
        new("completed-journal", "leonie-muller", ["Gribouille"], CareKind.OvernightCare, CarePlace.CarerHome, -28, new(10, 0), -26, new(10, 0), Completed, 35,
            "Une semaine d'examens à corriger en famille : Gribouille ne supporte pas le bruit des enfants.",
            Published: true, Care: CareStatus.Completed,
            Applications:
            [
                new("melanie-roth", Applied, Accepted, "Bonjour Léonie, un teckel dans mon jardin clos, avec plaisir !", 33,
                    [new(1, 0, "Bonjour Léonie, un teckel dans mon jardin clos, avec plaisir !"), new(0, 45, "Merci Mélanie. Il n'aime pas trop les grands chiens, mais vous n'en avez pas, c'est parfait."), new(1, 50, "Seulement deux chats très calmes.")]),
            ],
            Reviews:
            [
                new(true, 5, "Mélanie a été formidable : des photos chaque jour, et Gribouille est rentré rayonnant. Je recommande sans hésiter !", 1),
                new(false, 5, "Gribouille est un chien adorable et Léonie très bien organisée : tout était prêt. Au plaisir de recommencer.", 2),
            ]),

        // Completed a few days ago: one review written, the other side's is awaited (double blind, spec §4.12).
        new("completed-waiting", "joseph-ehret", ["Bello"], CareKind.DayCare, CarePlace.OwnerHome, -6, new(8, 0), -6, new(18, 0), Completed, 12,
            "Une grosse journée dans les champs : quelqu'un de calme pour garder Bello à la ferme.",
            Target: "dylan-pfister", Care: CareStatus.Completed,
            Applications:
            [
                new("dylan-pfister", Invited, Accepted, "", 11,
                    [new(0, 0, "Salut Dylan, ça te dit de passer la journée à la ferme avec Bello ?"), new(1, 20, "Avec plaisir !")]),
            ],
            Reviews:
            [
                new(true, 4, "Dylan a bien pris soin de Bello pendant ma journée aux champs. Un peu en retard à l'arrivée, mais très gentil avec lui.", 1),
            ]),

        // Completed more than a month ago: reviews published in both directions.
        new("completed-old", "nathalie-durand", ["Pistache", "Fleur"], CareKind.DayCare, CarePlace.CarerHome, -40, new(8, 0), -40, new(18, 0), Completed, 48,
            "Deux petites boules de poils à garder une journée pendant ma formation.",
            Published: true, Care: CareStatus.Completed,
            Applications:
            [
                new("emilie-thiebaut", Applied, Accepted, "Bonjour Nathalie, deux petits chiens en journée, c'est exactement ce que je fais.", 46,
                    [new(1, 0, "Bonjour Nathalie, deux petits chiens en journée, c'est exactement ce que je fais."), new(0, 40, "Merci Émilie, je dépose à 8 h devant chez vous ?")]),
            ],
            Reviews:
            [
                new(true, 4, "Pistache et Fleur étaient ravies de leur journée, merci Émilie !", 2),
                new(false, 5, "Deux petits chiens très gentils et une propriétaire ponctuelle : parfait.", 3),
            ]),

        // Cancelled by the owner after the confirmation.
        new("cancelled", "odile-bilger", ["Pépère"], CareKind.OvernightCare, CarePlace.CarerHome, 11, new(9, 0), 14, new(9, 0), Cancelled, 9,
            "Quelques jours chez mes cousins : Pépère a besoin de ses médicaments matin et soir.",
            Published: true, Care: CareStatus.Cancelled,
            CancelReason: "Ma fille peut finalement s'en occuper : merci beaucoup et désolée du dérangement !",
            Applications:
            [
                new("melanie-roth", Applied, Accepted, "Bonjour Odile, je me charge de Pépère avec plaisir.", 8,
                    [new(1, 0, "Bonjour Odile, je me charge de Pépère avec plaisir."), new(0, 60, "Merci Mélanie, vous me rassurez.")]),
                new("pierre-obrecht", Applied, Declined, "Disponible toute la semaine.", 8,
                    [new(1, 0, "Disponible toute la semaine."), new(0, 120, "Merci Pierre, j'ai trouvé quelqu'un.")]),
            ]),

        // A weekly series: every week at noon, a carer comes for a walk.
        new("weekly-rocky", "mathis-weber", ["Rocky"], CareKind.OneOffWalk, CarePlace.OwnerHome, -20, new(12, 0), -20, new(13, 0), Confirmed, 25,
            "Mes cours se terminent tard : une promenade tous les midis, la même semaine après semaine, rassure Rocky.",
            Target: "louis-fournier", Repeat: true, RepeatWeeks: 8, Care: CareStatus.Scheduled,
            Applications:
            [
                new("louis-fournier", Invited, Accepted, "", 24,
                    [new(0, 0, "Bonjour Louis, accepteriez-vous de promener Rocky chaque semaine à midi ?"), new(1, 60, "Avec plaisir, c'est sur mon chemin."), new(0, 70, "Merci infiniment !")]),
            ]),

        // Expired: nobody accepted before the start.
        new("expired", "aurelie-hartmann", ["Pixel"], CareKind.DayCare, CarePlace.CarerHome, -4, new(9, 0), -4, new(18, 0), Expired, 12,
            "Une journée de garde pendant un remplacement exceptionnel au cabinet.",
            Published: true,
            Applications:
            [
                new("anais-bonnet", Applied, Pending, "Je suis disponible ce jour-là, avec ma fille de huit ans !", 8,
                    [new(1, 0, "Je suis disponible ce jour-là, avec ma fille de huit ans !"), new(0, 1500, "Merci Anaïs, je viens de voir votre message, j'ai trouvé une autre solution.")], UnreadBy: 1),
            ]),

        // Published, open and without candidate yet: it shows on the map and in the feed.
        new("open-pompon", "elsa-kauffmann", ["Pompon"], CareKind.DayCare, CarePlace.CarerHome, 9, new(8, 0), 9, new(17, 0), Open, 1,
            "Mon premier jour de reprise : je cherche quelqu'un de patient pour mon chiot de huit mois.",
            Published: true),
        new("open-trio", "maxime-leroy", ["Thor", "Loki", "Freya"], CareKind.OvernightCare, CarePlace.CarerHome, 20, new(10, 0), 23, new(10, 0), Open, 3,
            "Trois grands chiens très calmes et très câlins pour trois nuits, pendant mes vacances. Jardin clos indispensable.",
            Published: true),

        // Removed by an administrator after a report (spec §4.3): care stays free, and an open request that is removed is cancelled.
        new("removed-offer", "kevin-ritter", ["Tyson"], CareKind.DayCare, CarePlace.CarerHome, 5, new(9, 0), 5, new(18, 0), Cancelled, 4,
            "Cherche quelqu'un pour garder Tyson contre 50 € la journée, contact par WhatsApp uniquement au 06 99 00 12 34.",
            Published: true, RemovedDaysAgo: 2),
    ];
}

internal sealed partial class DemoDataBuilder
{
    /// <summary>The cares of each request, by demo key, in order.</summary>
    private readonly Dictionary<string, List<Care.Care>> _caresByRequest = [];

    /// <summary>The ids of the dogs of each care request.</summary>
    private readonly Dictionary<Guid, HashSet<Guid>> _careDogs = [];

    private DateTimeOffset LocalInstant(int day, TimeOnly time, int weeks = 0) =>
        WeeklyRecurrence.ToInstant(_today.AddDays(day + (7 * weeks)).ToDateTime(time), Zone);

    /// <summary>
    /// Care requests, applications and their conversations, cares, and reviews (spec §4.11, §4.12): built as the API builds
    /// them, so that a request is created by an owner of each of its dogs, a published one copies its creator's cell, an
    /// accepted application leads to a care, a series has one upcoming occurrence at most, and a review is published when both sides
    /// have written, or at the deadline.
    /// </summary>
    private void AddCare()
    {
        foreach (var spec in DemoCare.All)
        {
            AddCareRequest(spec);
        }
    }

    private void AddCareRequest(DemoCareRequest spec)
    {
        var creator = UserOf(spec.Creator);
        var dogs = spec.Dogs.Select(name => DogOf(spec.Creator, name)).ToList();
        if (dogs.Any(d => !_set.DogMembers.Any(m => m.DogId == d.Id && m.UserId == creator.Id && m.Role == DogMemberRole.Owner)))
        {
            throw new InvalidOperationException($"Demo care request '{spec.Key}' is created by someone who does not own each dog.");
        }

        if (spec.Published && creator.HomeArea is null)
        {
            throw new InvalidOperationException($"Demo care request '{spec.Key}' is published by someone without an area.");
        }

        var createdAt = _now.AddDays(-spec.CreatedDaysAgo).AddHours(-3);
        var request = new CareRequest
        {
            CreatedById = creator.Id,
            Kind = spec.Kind,
            Place = spec.Place,
            StartsAt = LocalInstant(spec.StartDay, spec.StartTime),
            EndsAt = LocalInstant(spec.EndDay, spec.EndTime),
            RepeatWeekly = spec.Repeat,
            RepeatUntil = spec.Repeat ? LocalInstant(spec.StartDay, spec.StartTime, spec.RepeatWeeks) : null,
            Note = spec.Note,
            TargetUserId = spec.Target is { } target ? UserOf(target).Id : null,
            IsPublished = spec.Published,
            Area = spec.Published ? Walk.CreatePoint(creator.HomeArea!.Y, creator.HomeArea.X) : null,
            AreaLabel = spec.Published ? creator.HomeAreaLabel : null,
            Status = spec.Status,
            RemovedAt = spec.RemovedDaysAgo is { } removed ? _now.AddDays(-removed) : null,
        };
        if (!spec.Published && request.TargetUserId is null)
        {
            throw new InvalidOperationException($"Demo care request '{spec.Key}' is neither targeted nor published.");
        }

        if (createdAt <= _set.CreatedAt[creator] || createdAt >= request.StartsAt && spec.Status is Open or Confirmed)
        {
            throw new InvalidOperationException($"Demo care request '{spec.Key}' is dated outside its life.");
        }

        Created(request, createdAt);
        _set.CareRequests.Add(request);
        _careDogs[request.Id] = [.. dogs.Select(d => d.Id)];
        foreach (var dog in dogs)
        {
            _set.CareRequestDogs.Add(new CareRequestDog { CareRequestId = request.Id, DogId = dog.Id });
        }

        // Applications, each with its care conversation.
        User? carer = null;
        DateTimeOffset acceptedAt = createdAt;
        foreach (var application in spec.Applications ?? [])
        {
            var candidate = UserOf(application.Carer);
            var applicationAt = _now.AddDays(-application.DaysAgo).AddHours(-1);
            if (applicationAt <= createdAt || candidate.Id == creator.Id)
            {
                throw new InvalidOperationException($"Demo application of '{application.Carer}' to '{spec.Key}' is dated before its request.");
            }

            var entity = new CareApplication
            {
                CareRequestId = request.Id,
                CarerId = candidate.Id,
                Origin = application.Origin,
                Message = application.Message,
                Status = application.Status,
            };
            Created(entity, applicationAt);
            _set.CareApplications.Add(entity);
            if (application.Status == Accepted)
            {
                carer = candidate;
                acceptedAt = applicationAt.AddHours(4);
            }

            var conversation = new Conversation { Kind = ConversationKind.Care, CareApplicationId = entity.Id };
            var messages = application.Lines
                .Select(line => (Message: new Message
                {
                    ConversationId = conversation.Id,
                    AuthorId = line.Speaker == 0 ? creator.Id : candidate.Id,
                    Text = line.Text,
                }, At: applicationAt.AddMinutes(line.Minutes)))
                .ToList();
            AddConversation(conversation, [creator, candidate], messages, application.UnreadBy, applicationAt);
            for (var i = 0; i < messages.Count; i++)
            {
                Register(ReportContentKind.Message, $"care:{spec.Key}:{application.Carer}:{i}", messages[i].Message.Id, messages[i].Message.AuthorId, messages[i].Message.Text);
            }
        }

        Register(ReportContentKind.CareRequest, spec.Key, request.Id, creator.Id, spec.Note);

        var cares = new List<Care.Care>();
        if (spec.Care is { } careStatus)
        {
            if (carer is null)
            {
                throw new InvalidOperationException($"Demo care request '{spec.Key}' has a care without an accepted application.");
            }

            cares = AddCares(spec, request, carer, creator, careStatus, acceptedAt);
        }

        _caresByRequest[spec.Key] = cares;
        AddCareReviews(spec, request, creator, carer, cares);
    }

    /// <summary>The care of a request, or the occurrences of a weekly series (one upcoming at most, created when the previous one started).</summary>
    private List<Care.Care> AddCares(DemoCareRequest spec, CareRequest request, User carer, User creator, CareStatus status, DateTimeOffset acceptedAt)
    {
        var cares = new List<Care.Care>();
        for (var week = 0; ; week++)
        {
            var startsAt = LocalInstant(spec.StartDay, spec.StartTime, week);
            var endsAt = LocalInstant(spec.EndDay, spec.EndTime, week);
            var occurrenceStatus = status == CareStatus.Scheduled && endsAt <= _now ? CareStatus.Completed : status;
            var care = new Care.Care
            {
                CareRequestId = request.Id,
                CarerId = carer.Id,
                StartsAt = startsAt,
                EndsAt = endsAt,
                Status = occurrenceStatus,
                CancelledById = status == CareStatus.Cancelled ? creator.Id : null,
                CancelReason = status == CareStatus.Cancelled ? spec.CancelReason : null,
                ReminderSentAt = startsAt <= _now.Add(CareJob.ReminderLead) && occurrenceStatus != CareStatus.Cancelled ? startsAt - CareJob.ReminderLead : null,
            };
            Created(care, week == 0 ? Min(acceptedAt, _now.AddMinutes(-5)) : cares[^1].StartsAt.AddMinutes(1));
            _set.Cares.Add(care);
            cares.Add(care);

            // A series goes on while an occurrence has started; the first one that has not is the only one to come.
            if (!spec.Repeat || startsAt > _now)
            {
                break;
            }
        }

        return cares;
    }

    /// <summary>
    /// Reviews of a request, one per author (spec §4.12): published together when both sides wrote, at the deadline (the end of the
    /// last completed care plus 14 days) when it has passed, and otherwise still private.
    /// </summary>
    private void AddCareReviews(DemoCareRequest spec, CareRequest request, User creator, User? carer, List<Care.Care> cares)
    {
        if (spec.Reviews is not { Length: > 0 } reviews)
        {
            return;
        }

        var lastEnd = cares.Where(c => c.Status == CareStatus.Completed).Max(c => c.EndsAt);
        var deadline = CareReviews.DeadlineOf(lastEnd);
        var written = reviews.Select(r => lastEnd.AddDays(r.DaysAfterEnd)).ToList();
        DateTimeOffset? publishedAt = reviews.Length == 2
            ? written.Max()
            : _now >= deadline ? deadline : null;
        for (var i = 0; i < reviews.Length; i++)
        {
            var spec2 = reviews[i];
            if (written[i] >= _now)
            {
                throw new InvalidOperationException($"Demo review of '{spec.Key}' is dated in the future.");
            }

            var review = new CareReview
            {
                CareRequestId = request.Id,
                AuthorId = spec2.ByOwner ? creator.Id : carer!.Id,
                SubjectUserId = spec2.ByOwner ? carer!.Id : creator.Id,
                Rating = spec2.Rating,
                Text = spec2.Text,
                PublishedAt = publishedAt,
            };
            Created(review, written[i]);
            _set.CareReviews.Add(review);
            Register(ReportContentKind.Review, $"{spec.Key}:{(spec2.ByOwner ? "owner" : "carer")}", review.Id, review.AuthorId, spec2.Text);
        }
    }
}
