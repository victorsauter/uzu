using Uzu.Api.Features.Dogs;
using Uzu.Api.Features.Users;
using Uzu.Api.Features.Friends;
using Uzu.Api.Features.Photos;
using Uzu.Api.Features.Reports;
using Uzu.Api.Features.Souvenirs;
using Uzu.Api.Features.Walks;
using NetTopologySuite.Geometries;

namespace Uzu.Api.Features.DemoData;

/// <summary>A comment under a souvenir, written <see cref="MinutesAfter"/> minutes after the previous reaction.</summary>
internal sealed record DemoComment(string Author, string Text, int MinutesAfter = 40, string? Key = null);

/// <summary>
/// A demo souvenir. <see cref="Author"/> is a person key, empty for the organizer of <see cref="Walk"/>, or <c>@participant</c>
/// for the first human who took part in it with a dog. Linked to a walk (<see cref="Walk"/>: the key of the walk template), a souvenir is
/// published <see cref="HoursAfterWalk"/> hours after the walk and tags the dogs its author brought; otherwise
/// it is published <see cref="DaysAgo"/> days and <see cref="MinutesAgo"/> minutes ago. <see cref="Dogs"/> are
/// <c>ownerKey/DogName</c>; <see cref="Care"/> is the key of a care request (journal, <see cref="DemoCare"/>).
/// <see cref="Photos"/> declares one scene per photo (a short kebab-case name), precise enough to choose a picture from
/// (<see cref="DemoSlot"/>).
/// <see cref="Paws"/> and <see cref="Comments"/> come from people who can see it.
/// </summary>
internal sealed record DemoSouvenir(
    string Key,
    string Author,
    string Text,
    string[] Photos,
    SouvenirAudience Audience = SouvenirAudience.Members,
    string? Walk = null,
    string? Care = null,
    int DaysAgo = 0,
    int MinutesAgo = 0,
    int HoursAfterWalk = 3,
    string[]? Dogs = null,
    bool ShowInFeed = true,
    string[]? Paws = null,
    DemoComment[]? Comments = null,
    int? RemovedDaysAgo = null,
    int? PurgedDaysAgo = null);

/// <summary>
/// About forty souvenirs (spec §4.7): linked to past walks, free-standing (recent ones in autumn and winter, older ones from the
/// summer), in the journal of a care; both audiences;
/// with paws and comments; one hidden from the profile and the dog pages' feed (<c>showInFeed</c> false); one removed by an
/// administrator and one whose files have been erased (spec §4.3).
/// </summary>
internal static class DemoSouvenirs
{
    public static readonly IReadOnlyList<DemoSouvenir> All =
    [
        // Linked to a past walk.
        new("forest-marie", "", "Belle balade d'automne en forêt de Seppois : les chemins étaient dorés et tout le monde est rentré fatigué et heureux. Merci à tous ceux qui sont venus !", ["autumn-forest-path", "dog-autumn-forest", "group-walk-forest"],
            Walk: "past-forest", HoursAfterWalk: 4,
            Paws: ["leonie-muller", "julie-bernard", "celine-fischer", "thomas-haas", "odile-bilger", "veronique-kessler"],
            Comments: [new("leonie-muller", "Gribouille en rêve encore !"), new("julie-bernard", "Merci pour l'organisation, à la prochaine !"), new("thomas-haas", "Superbes photos.")]),
        new("forest-participant", "@participant", "Superbe sortie d'automne dans la forêt de Seppois, merci Marie pour la balade !", ["dog-autumn-leaves"],
            Walk: "past-forest", HoursAfterWalk: 6, Paws: ["marie-schmitt"]),
        new("ponds-leonie", "", "Le tour des étangs avec les hérons en bonus. Gribouille a râlé contre un labrador, mais seulement un peu.", ["pond-heron", "dog-pond-path"],
            SouvenirAudience.Friends, Walk: "past-ponds", HoursAfterWalk: 5,
            Paws: ["marie-schmitt", "odile-bilger", "joseph-ehret"],
            Comments: [new("marie-schmitt", "Je regrette de ne pas avoir pu venir !")]),
        new("welcome-julie", "", "Ma première balade organisée, avec Câline et de nouveaux copains ! Merci d'être venus.", ["group-walk-village", "young-golden-walk"],
            Walk: "past-welcome", HoursAfterWalk: 3,
            Paws: ["marie-schmitt", "leonie-muller", "celine-fischer", "camille-aubry", "marc-hell"],
            Comments: [new("marie-schmitt", "Bravo pour ta première organisation !"), new("camille-aubry", "Câline est trop mignonne."),
                new("dylan-pfister", "Gagnez des croquettes gratuites pour votre chien sur mon site, cliquez vite !", 120, "spam")]),
        new("mushrooms-christophe", "", "Une récolte… de bâtons, surtout. Mais quelques girolles quand même !", ["mushroom-basket", "dog-with-stick", "chanterelles"],
            Walk: "past-mushrooms", HoursAfterWalk: 8,
            Paws: ["gerard-koenig", "joseph-ehret", "damien-heyer"]),
        new("open-day-sandrine", "", "Journée portes ouvertes du club : plus de quarante chiens, des démonstrations d'obéissance et beaucoup de sourires.", ["dog-club-gathering", "agility-demo", "obedience-demo", "dogs-meadow-crowd"],
            Walk: "past-open-day", HoursAfterWalk: 6,
            Paws: ["marc-hell", "pauline-dubois", "manon-wagner", "marie-schmitt", "julie-bernard"],
            Comments: [new("marc-hell", "Merci à tous les bénévoles !")]),
        new("bisel-gerard", "", "Huit kilomètres, trois ruisseaux et un Tobby tout boueux.", ["muddy-dog", "dog-in-stream"],
            SouvenirAudience.Friends, Walk: "past-bisel", HoursAfterWalk: 4,
            Paws: ["louis-fournier", "monique-biehler", "odile-bilger"],
            Comments: [new("louis-fournier", "Il faudra me montrer le chemin des ruisseaux.")]),
        new("border-manon", "", "Cani-rando jusqu'à la frontière : douze kilomètres sans un nuage. Les chiens ont adoré, les jambes un peu moins.", ["canicross-trail", "hike-blue-sky", "dog-harness-closeup", "forest-trail", "dogs-resting-hike", "hill-panorama-dog"],
            Walk: "past-border", HoursAfterWalk: 7,
            Paws: ["antoine-riss", "delphine-ott", "isabelle-specklin", "marie-schmitt"]),
        new("canal-caroline", "", "Séance de rappel au bord du canal : les progrès sont déjà visibles !", ["dog-recall-canal", "canal-towpath"],
            Walk: "past-canal-training", HoursAfterWalk: 3, Paws: ["jerome-kempf"]),
        new("lunch-thomas", "", "Pause de midi à Pfetterhouse. Oslo a enfin compris le rappel (ou presque).", ["dog-recall-forest"],
            SouvenirAudience.Friends, Walk: "past-lunch", HoursAfterWalk: 2, ShowInFeed: false, Paws: ["florian-sutter"]),

        // Free-standing.
        new("julie-snow", "julie-bernard", "Câline découvre la première neige de la saison et elle n'en revient pas.", ["dog-snow", "puppy-snow-play"],
            DaysAgo: 2, Dogs: ["julie-bernard/Câline"],
            Paws: ["marie-schmitt", "leonie-muller", "camille-aubry", "celine-fischer"],
            Comments: [new("marie-schmitt", "Elle est magnifique !"), new("leonie-muller", "Les chiens et la neige, quel bonheur.")]),
        new("odile-pepere", "odile-bilger", "Pépère a fêté ses douze ans et demi. Un gâteau pour chiens et beaucoup de câlins.", ["birthday-dog", "senior-dog-cuddle"],
            SouvenirAudience.Friends, DaysAgo: 4, Dogs: ["odile-bilger/Pépère"],
            Paws: ["louis-fournier", "monique-biehler", "pierre-obrecht", "marie-schmitt"],
            Comments: [new("pierre-obrecht", "Longue vie à Pépère !")]),
        new("joseph-hector", "joseph-ehret", "Hector a décidé de prendre un bain… dans la mare, évidemment.", ["dog-bath-pond"],
            DaysAgo: 6, Dogs: ["joseph-ehret/Hector"], Paws: ["pierre-obrecht", "damien-heyer", "anais-bonnet"]),
        new("isabelle-canicross", "isabelle-specklin", "Sortie canicross avec Sky et Flocon : huit kilomètres dans les sous-bois.", ["canicross-undergrowth", "dogs-running-forest", "dog-panting-after-run"],
            DaysAgo: 3, Dogs: ["isabelle-specklin/Sky", "isabelle-specklin/Flocon"],
            Paws: ["manon-wagner", "florian-sutter", "marie-schmitt"],
            Comments: [new("florian-sutter", "On refait ça quand ?")]),
        new("camille-filou", "camille-aubry", "Une journée avec Filou : balle, balle, et encore balle.", ["dog-ball-play", "dog-catching-ball"],
            SouvenirAudience.Friends, DaysAgo: 8, Dogs: ["marie-schmitt/Filou"],
            Paws: ["marie-schmitt", "julie-bernard"],
            Comments: [new("marie-schmitt", "Merci Camille, il était ravi !")]),
        new("elsa-pompon", "elsa-kauffmann", "Pompon a huit mois ! La croissance, ça va vite.", ["puppy-at-home"],
            DaysAgo: 1, Dogs: ["elsa-kauffmann/Pompon"], Paws: ["aurelie-hartmann"]),
        new("agathe-hopper", "agathe-girard", "Hopper est arrivé il y a quelques jours : tout est une découverte, même les escaliers.", ["puppy-on-stairs", "puppy-exploring-indoors"],
            DaysAgo: 3, Dogs: ["agathe-girard/Hopper"], Paws: ["margaux-roux", "julie-bernard"]),
        new("maxime-trio", "maxime-leroy", "Thor, Loki et Freya : mes trois géants se reposent après la balade.", ["big-dogs-resting", "dogs-sleeping-together"],
            DaysAgo: 5, Dogs: ["maxime-leroy/Thor", "maxime-leroy/Loki", "maxime-leroy/Freya"], Paws: ["patrick-lambert"]),
        new("arthur-largue", "arthur-brand", "Lumière du soir sur la Largue avec Whisky et Ébène.", ["river-evening-light", "dog-riverbank", "dogs-sunset"],
            DaysAgo: 7, Dogs: ["arthur-brand/Whisky", "arthur-brand/Ébène"], Paws: ["marie-schmitt", "christophe-wolff"]),

        // Free-standing, by people who had not posted yet: recent ones in autumn and winter…
        new("veronique-leaves", "veronique-kessler", "Thermos vide, Lucky introuvable pendant dix minutes : il avait le nez sous les feuilles mortes.", ["dog-nose-in-leaves", "thermos-autumn-walk"],
            DaysAgo: 9, Dogs: ["veronique-kessler/Lucky"], Paws: ["marie-schmitt", "leonie-muller", "julie-bernard"],
            Comments: [new("leonie-muller", "Un beagle et des feuilles : tu l'as bien cherché.")]),
        new("theo-stick", "theo-lang", "Promenade avec Câline : elle porte son bâton, moi les sacs. Partage équitable.", ["dog-carrying-stick"],
            DaysAgo: 10, Dogs: ["julie-bernard/Câline"], Paws: ["julie-bernard", "camille-aubry"],
            Comments: [new("julie-bernard", "Elle t'a choisi comme porteur officiel !")]),
        new("aurelie-coat", "aurelie-hartmann", "Pixel a refusé son nouveau manteau d'hiver. Il estime que le sien suffit largement.", ["dog-winter-fluffy"],
            DaysAgo: 11, Dogs: ["aurelie-hartmann/Pixel"], Paws: ["elise-zimmermann", "thomas-haas"],
            Comments: [new("elise-zimmermann", "Ce regard en dit long.")]),
        new("louis-fog", "louis-fournier", "Tour des étangs dans la brume avec Médor : à son rythme, on a eu le temps de tout voir. Surtout la brume.", ["pond-fog", "slow-dog-walk"],
            DaysAgo: 12, Dogs: ["louis-fournier/Médor"], Paws: ["monique-biehler", "odile-bilger", "gerard-koenig"]),
        new("paul-river", "paul-jermann", "Balou a jugé l'eau de la Largue parfaite. La banquette arrière n'est pas de son avis.", ["dog-river-winter"],
            DaysAgo: 13, Dogs: ["paul-jermann/Balou"], Paws: ["joseph-ehret", "bernard-vonarb"],
            Comments: [new("bernard-vonarb", "Par ce froid ? Quel courage.")]),
        new("emma-frost", "emma-hug", "Première gelée sur les prés : Gaïa a cru que l'herbe lui faisait une blague.", ["dog-frosty-meadow", "frost-grass"],
            DaysAgo: 14, Dogs: ["emma-hug/Gaïa"], Paws: ["quentin-strub", "arthur-brand"]),
        new("stephanie-bath", "stephanie-lorentz", "Bain et brossage au salon : trois kilos de poils en moins et un client très fier de lui.", ["dog-bath-salon", "dog-after-brushing"],
            DaysAgo: 15, Paws: ["nathalie-durand", "jade-meyer"],
            Comments: [new("jade-meyer", "Nougat demande un rendez-vous.")]),
        new("eugenie-fireplace", "eugenie-walch", "Premier feu de cheminée à la pension : les pensionnaires ont voté à l'unanimité pour rester dedans.", ["dogs-by-fireplace"],
            DaysAgo: 16, Paws: ["pierre-obrecht", "melanie-roth", "odile-bilger"]),
        new("anais-leaf-pile", "anais-bonnet", "Vanille nous a aidées à ramasser les feuilles. Enfin, à les remettre partout.", ["dog-leaf-pile", "child-raking-leaves-dog"],
            DaysAgo: 18, Dogs: ["anais-bonnet/Vanille"], Paws: ["joseph-ehret", "christophe-wolff"]),
        new("claire-mud", "claire-wiederkehr", "Bärli a trouvé la seule flaque de boue entre la France et la Suisse.", ["dog-mud-puddle"],
            DaysAgo: 20, Dogs: ["claire-wiederkehr/Bärli"], Paws: ["margaux-roux"],
            Comments: [new("margaux-roux", "Un talent pareil, ça se cultive.")]),

        // … and older ones from the summer.
        new("mireille-shade", "mireille-bohrer", "Daisy et moi à l'ombre du tilleul. Programme chargé : ne rien faire.", ["dog-resting-tree-shade"],
            DaysAgo: 95, Dogs: ["mireille-bohrer/Daisy"], Paws: ["monique-biehler"]),
        new("yannick-field", "yannick-chevalier", "Entraînement des pompiers terminé : Ranger veut maintenant un casque à sa taille.", ["dog-summer-field"],
            DaysAgo: 102, Dogs: ["yannick-chevalier/Ranger"], Paws: ["leonie-muller", "veronique-kessler"]),
        new("romain-picnic", "romain-gasser", "Pique-nique en famille au bord de la rivière : Oscar a goûté à tout, Ficelle au reste.", ["family-picnic-dog", "dog-river-summer"],
            DaysAgo: 110, Dogs: ["romain-gasser/Oscar", "romain-gasser/Ficelle"], Paws: ["laura-petit", "celine-fischer"],
            Comments: [new("celine-fischer", "Et vous, vous avez mangé quoi ?")]),
        new("jean-marc-barbecue", "jean-marc-litzler", "Zorro à la retraite : il surveille désormais le barbecue avec un grand professionnalisme.", ["dog-barbecue-garden"],
            DaysAgo: 120, Dogs: ["jean-marc-litzler/Zorro"], Paws: ["marie-schmitt"]),
        new("jade-ice", "jade-meyer", "Glace pour tout le monde (sans chocolat, promis). Nougat a fini avec de la vanille jusqu'aux sourcils.", ["dog-ice-cream", "small-dogs-summer"],
            DaysAgo: 125, Dogs: ["jade-meyer/Nougat", "jade-meyer/Caramel"], Paws: ["ines-garnier", "nathalie-durand"]),
        new("frederic-heat", "frederic-moreau", "Canicule à Bisel : sortie à six heures du matin, sieste jusqu'au soir.", ["dogs-summer-sunrise", "dog-napping-summer"],
            DaysAgo: 135, Dogs: ["frederic-moreau/Ulysse", "frederic-moreau/Plume"], Paws: ["christophe-wolff"]),
        new("celine-pool", "celine-fischer", "Biscotte a découvert la piscine gonflable des enfants. La piscine n'a pas survécu.", ["dog-paddling-pool", "wet-dog-garden"],
            DaysAgo: 150, Dogs: ["celine-fischer/Biscotte"], Paws: ["marie-schmitt", "romain-gasser", "veronique-kessler"],
            Comments: [new("marie-schmitt", "Paix à son âme gonflable.")]),
        new("bernard-hay", "bernard-vonarb", "Les foins étaient bien rangés. Pirate s'est occupé de les déranger.", ["dog-hay-bales"],
            DaysAgo: 165, Dogs: ["bernard-vonarb/Pirate"], Paws: ["joseph-ehret", "damien-heyer"]),

        // Journal of a care (spec §4.11): the carer's and the owner's souvenirs.
        new("journal-gribouille-1", "melanie-roth", "Gribouille a pris ses marques en dix minutes : il surveille le jardin depuis la fenêtre.", ["dog-at-window", "dog-in-garden"],
            Care: "completed-journal", DaysAgo: 27, MinutesAgo: 0, Dogs: ["leonie-muller/Gribouille"], Paws: ["leonie-muller"],
            Comments: [new("leonie-muller", "Il fait son petit inspecteur, je le reconnais bien !")]),
        new("journal-gribouille-2", "melanie-roth", "Deuxième jour : grande balade dans les champs, et dodo sur le canapé (chut).", ["dog-sofa-nap"],
            SouvenirAudience.Friends, Care: "completed-journal", DaysAgo: 26, MinutesAgo: -300, Dogs: ["leonie-muller/Gribouille"], Paws: ["leonie-muller"]),
        new("journal-leonie", "leonie-muller", "Retrouvailles ! Merci Mélanie, Gribouille est revenu enchanté et complètement épuisé.", ["dog-reunion"],
            Care: "completed-journal", DaysAgo: 25, Dogs: ["leonie-muller/Gribouille"], Paws: ["melanie-roth"]),
        new("journal-biscotte", "pierre-obrecht", "Biscotte a découvert les poules du voisin. Elle n'est pas sûre d'aimer.", ["dog-and-chickens", "dog-in-field"],
            Care: "in-progress", MinutesAgo: 200, Dogs: ["celine-fischer/Biscotte"], Paws: ["celine-fischer"]),

        // Content removed by an administrator (spec §4.3): hidden from everyone, its reports kept (DemoCommunity.V2Reports).
        new("removed-kevin", "kevin-ritter", "Voilà la voisine qui laisse son chien divaguer, regardez-moi ça. Honteux.", ["dog-in-street"],
            DaysAgo: 6, RemovedDaysAgo: 3),

        // Removed more than ninety days ago: its files were erased by the purge, the text stays with the report.
        new("purged-joseph", "joseph-ehret", "Les chiens de la ferme avec un voisin qui ne voulait pas être pris en photo.", ["farm-dogs", "farmyard"],
            DaysAgo: 130, RemovedDaysAgo: 100, PurgedDaysAgo: 10),
    ];
}

internal sealed partial class DemoDataBuilder
{
    private readonly Dictionary<string, Souvenir> _souvenirs = [];

    /// <summary>The things a report can point to, by kind and demo key: id, author and the copy a report keeps.</summary>
    private readonly Dictionary<(ReportContentKind Kind, string Key), (Guid Id, Guid? AuthorId, string Snapshot)> _reportable = [];

    private readonly Dictionary<string, Friendship> _friendships = [];
    private readonly Dictionary<(string From, string To), Friendship> _friendRequests = [];

    private void Register(ReportContentKind kind, string key, Guid id, Guid? authorId, string snapshot) =>
        _reportable[(kind, key)] = (id, authorId, snapshot);

    private (Guid Id, Guid? AuthorId, string Snapshot) Reportable(ReportContentKind kind, string key) =>
        _reportable.TryGetValue((kind, key), out var found) ? found : throw new InvalidOperationException($"Unknown demo {kind} '{key}'.");

    /// <summary>
    /// Souvenirs, photos, tags, paws and comments (spec §4.7). Every souvenir follows the rules of one published through the
    /// API: its author attended the walk, can tag the dogs, and people who react can read it; its area is a cell centre.
    /// </summary>
    private void AddSouvenirs()
    {
        foreach (var spec in DemoSouvenirs.All)
        {
            AddSouvenir(spec);
        }
    }

    private void AddSouvenir(DemoSouvenir spec)
    {
        Walk? walk = null;
        List<(Guid UserId, Dog Dog)>? attended = null;
        if (spec.Walk is not null)
        {
            walk = _walksByKey.TryGetValue(spec.Walk, out var found) ? found : throw new InvalidOperationException($"Unknown demo walk '{spec.Walk}'.");
            attended = _acceptedByWalk[walk.Id];
        }

        var author = spec.Author switch
        {
            "" when walk is not null => _set.Users.Single(u => u.Id == walk.OrganizerId),
            "@participant" when walk is not null => _set.Users.Single(u => u.Id == attended!.First(a => a.UserId != walk.OrganizerId).UserId),
            _ => UserOf(spec.Author),
        };

        var dogs = spec.Dogs is { } named
            ? named.Select(n => DogOf(n[..n.IndexOf('/')], n[(n.IndexOf('/') + 1)..])).ToList()
            : attended?.Where(a => a.UserId == author.Id).Select(a => a.Dog).ToList() ?? [];

        Care.Care? care = null;
        if (spec.Care is not null)
        {
            care = _caresByRequest[spec.Care].First();
        }

        DateTimeOffset createdAt;
        if (walk is not null)
        {
            createdAt = Min(walk.StartsAt.AddMinutes(walk.DurationMinutes).AddHours(spec.HoursAfterWalk), _now.AddMinutes(-10));
        }
        else
        {
            createdAt = _now.AddDays(-spec.DaysAgo).AddMinutes(-spec.MinutesAgo);
        }

        if (care is not null && (createdAt < care.StartsAt || createdAt > _now))
        {
            throw new InvalidOperationException($"Demo souvenir '{spec.Key}' is dated outside its care.");
        }

        if (walk is not null && createdAt <= walk.StartsAt)
        {
            throw new InvalidOperationException($"Demo souvenir '{spec.Key}' is dated before its walk started.");
        }

        if (createdAt <= _set.CreatedAt[author])
        {
            throw new InvalidOperationException($"Demo souvenir '{spec.Key}' is dated before its author joined.");
        }

        // The tags: the author may tag the dogs they are linked to, or those of the care they take part in (spec §4.9).
        foreach (var dog in dogs)
        {
            var linked = _set.DogMembers.Any(m => m.DogId == dog.Id && m.UserId == author.Id);
            var inCare = care is not null && _careDogs[care.CareRequestId].Contains(dog.Id) && care.CarerId == author.Id
                && createdAt <= care.EndsAt.AddHours(24);
            if (!linked && !inCare)
            {
                throw new InvalidOperationException($"Demo souvenir '{spec.Key}' tags '{dog.Name}', which its author cannot tag.");
            }

            if (_set.CreatedAt[dog] >= createdAt)
            {
                throw new InvalidOperationException($"Demo souvenir '{spec.Key}' tags '{dog.Name}' before it existed.");
            }
        }

        Point? area = null;
        if (walk is not null)
        {
            var cell = _grid.Snap(walk.Location.Y, walk.Location.X);
            area = Walk.CreatePoint(cell.Latitude, cell.Longitude);
        }
        else if (author.HomeArea is { } home)
        {
            area = Walk.CreatePoint(home.Y, home.X);
        }

        var souvenir = new Souvenir
        {
            AuthorId = author.Id,
            Text = spec.Text,
            WalkId = walk?.Id,
            CareId = care?.Id,
            ShowInFeed = spec.ShowInFeed,
            Audience = spec.Audience,
            Area = area,
            RemovedAt = spec.RemovedDaysAgo is { } removed ? _now.AddDays(-removed) : null,
        };
        Created(souvenir, createdAt);
        _set.Souvenirs.Add(souvenir);
        _souvenirs.Add(spec.Key, souvenir);

        foreach (var dog in dogs)
        {
            var tag = new SouvenirDog { SouvenirId = souvenir.Id, DogId = dog.Id, TaggedById = author.Id };
            Created(tag, createdAt);
            _set.SouvenirDogs.Add(tag);
        }

        // Photos: each has its slot for a curated picture, unless the souvenir is removed.
        var breeds = dogs.Select(d => d.Breed!).Distinct().ToList();
        var about = dogs.Count == 0 ? author.DisplayName : $"{author.DisplayName} ({string.Join(", ", dogs.Select(d => d.Name))})";
        for (var position = 0; position < spec.Photos.Length; position++)
        {
            var photo = NewPhoto(author.Id, createdAt.AddMinutes(-(spec.Photos.Length - position) * 2), position, souvenirId: souvenir.Id);
            if (spec.PurgedDaysAgo is { } purged)
            {
                // Erased after the retention: the row stays (with the names kept by the report), the files are gone.
                photo.FileName = $"purged-{photo.Id:N}.jpg";
                photo.ThumbnailFileName = $"purged-{photo.Id:N}-thumb.jpg";
                photo.Width = 1200;
                photo.Height = 800;
                photo.PurgedAt = _now.AddDays(-purged);
            }
            else
            {
                var slot = spec.RemovedDaysAgo is null
                    ? new DemoSlot(
                        $"souvenir:{spec.Key}:{position}", DemoSlotKind.Souvenir, spec.Photos[position], breeds, about, spec.Text, (int)(_now - createdAt).TotalDays)
                    : null;
                _set.Pictures.Add(new DemoPicture(DemoImageKind.Souvenir, $"{spec.Key}-{position}", photo) { Slot = slot });
            }

            Register(ReportContentKind.Photo, $"{spec.Key}:{position}", photo.Id, author.Id, $"{photo.FileName}\n{photo.ThumbnailFileName}");
        }

        Register(ReportContentKind.Souvenir, spec.Key, souvenir.Id, author.Id, spec.Text);
        AddReactions(spec, souvenir, author, dogs, care, createdAt);
    }

    /// <summary>Paws and comments by people who can read the souvenir (spec §4.7), in order, after its publication and before now.</summary>
    private void AddReactions(DemoSouvenir spec, Souvenir souvenir, User author, List<Dog> dogs, Care.Care? care, DateTimeOffset createdAt)
    {
        var at = createdAt;
        DateTimeOffset NextAt(int minutes)
        {
            at = Min(at.AddMinutes(minutes), _now.AddMinutes(-1));
            return at;
        }

        foreach (var key in spec.Paws ?? [])
        {
            var user = UserOf(key);
            EnsureCanRead(spec, author, user, dogs, care);
            var paw = new SouvenirReaction { SouvenirId = souvenir.Id, UserId = user.Id };
            Created(paw, NextAt(25));
            _set.Reactions.Add(paw);
        }

        foreach (var comment in spec.Comments ?? [])
        {
            var user = UserOf(comment.Author);
            EnsureCanRead(spec, author, user, dogs, care);
            var entity = new Comment { SouvenirId = souvenir.Id, AuthorId = user.Id, Text = comment.Text };
            Created(entity, NextAt(comment.MinutesAfter));
            _set.Comments.Add(entity);
            Register(ReportContentKind.Comment, $"{spec.Key}:{comment.Key ?? (_set.Comments.Count(c => c.SouvenirId == souvenir.Id) - 1).ToString()}", entity.Id, user.Id, comment.Text);
        }
    }

    private void EnsureCanRead(DemoSouvenir spec, User author, User reader, List<Dog> dogs, Care.Care? care)
    {
        if (reader.Id == author.Id || spec.Audience == SouvenirAudience.Members)
        {
            return;
        }

        var allowed = AreFriends(author, reader)
            || dogs.Any(d => _set.DogMembers.Any(m => m.DogId == d.Id && m.UserId == reader.Id))
            || (care is not null && (care.CarerId == reader.Id || _careDogs[care.CareRequestId].Any(d => _set.DogMembers.Any(m => m.DogId == d && m.UserId == reader.Id))));
        if (!allowed)
        {
            throw new InvalidOperationException($"'{reader.DisplayName}' cannot read the 'Friends' souvenir '{spec.Key}'.");
        }
    }
}
