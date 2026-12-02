using Uzu.Api.Features.Dogs;
using Uzu.Api.Features.Users;
using static Uzu.Api.Features.Dogs.LeashHabit;
using static Uzu.Api.Features.Dogs.Reactivity;
using static Uzu.Api.Features.Dogs.Sociability;

namespace Uzu.Api.Features.DemoData;

/// <summary>A fictional person of the demo community. <see cref="Key"/> gives the dev sign-in subject (<c>demo-marie-schmitt</c>).</summary>
internal sealed record DemoPerson(string FirstName, string LastName, string Bio, IReadOnlyList<DemoDog> Dogs)
{
    public string DisplayName => $"{FirstName} {LastName}";

    public string Key => DemoText.Slug(DisplayName);
}

/// <summary>A fictional dog. Its size comes from its breed (<see cref="DemoBreeds"/>), its birth date from <see cref="AgeMonths"/>.</summary>
internal sealed record DemoDog(
    string Name, string Breed, int AgeMonths, Sociability Sociability, Reactivity Reactivity, LeashHabit LeashHabit, string Description = "");

/// <summary>A commune of the Sundgau, at its town hall: the position a demo person would have shared, before the grid turns it into a cell centre.</summary>
internal sealed record DemoCommune(string Label, double Latitude, double Longitude);

/// <summary>The « Je peux garder des chiens » block of a demo person (V2 spec §3.2); the area comes from <see cref="DemoPeople.Areas"/>.</summary>
internal sealed record DemoCarer(
    bool IsAvailable,
    bool ShowOnMap,
    CareKind[] Kinds,
    CarePlace[] Places,
    DogSize[] Sizes,
    Housing? Housing,
    bool Garden,
    string OtherAnimals,
    DayOfWeek[] Days,
    string Note);

/// <summary>
/// What the V2 dog profile adds to a demo dog (spec §4.9): the « Il adore » fields, the legal category, a recent
/// creation (feed card « Nouveau chien », so that the dog is kept out of the past walks) and a birthday that
/// falls <see cref="BirthdayInDays"/> days from today (0: today, card « Anniversaire »).
/// </summary>
internal sealed record DemoDogExtras(
    string? Toy = null,
    string? Treat = null,
    string? Terrain = null,
    DogLegalCategory Category = DogLegalCategory.None,
    int? CreatedDaysAgo = null,
    int? BirthdayInDays = null);

/// <summary>
/// The 50 owners and 10 dog educators of the demo data set, living in and around Seppois-le-Haut
/// (Sundgau, Haut-Rhin). All names are fictional; any resemblance is coincidental.
/// </summary>
internal static class DemoPeople
{
    public static readonly IReadOnlyList<DemoPerson> Owners =
    [
        P("Marie", "Schmitt", "Infirmière à Altkirch, je marche tous les soirs vers la forêt avec mes deux loulous. Toujours partante pour une balade tranquille.",
            D("Filou", "Border collie", 46, Easygoing, None, OffLeash, "Ne vit que pour la balle, mais revient au premier coup de sifflet."),
            D("Praline", "Cavalier King Charles", 30, Easygoing, None, OnLeash, "Douce et un peu gourmande.")),
        P("Thomas", "Haas", "Développeur en télétravail à Pfetterhouse : j'ai besoin de sortir à midi !",
            D("Oslo", "Berger australien", 26, Easygoing, Mild, LongLine, "Jeune et plein d'énergie, encore en apprentissage du rappel.")),
        P("Léonie", "Muller", "Institutrice à la retraite, je connais tous les chemins du Sundgau.",
            D("Gribouille", "Teckel", 122, Selective, Mild, OnLeash, "Râleur avec les grands chiens, adorable avec les humains."),
            D("Nala", "Labrador", 70, Easygoing, None, OffLeash)),
        P("Joseph", "Ehret", "Agriculteur à Largitzen. Mes chiens connaissent les champs mieux que moi.",
            D("Bello", "Berger allemand", 84, Easygoing, None, OffLeash),
            D("Hector", "Bouvier bernois", 60, Easygoing, None, LongLine, "Un nounours de 50 kilos."),
            D("Lili", "Jack Russell terrier", 108, Selective, Mild, OnLeash, "Chasse tout ce qui bouge : à tenir en laisse près des bois.")),
        P("Julie", "Bernard", "Nouvelle arrivée à Seppois-le-Bas, je cherche des copains de balade pour Câline.",
            D("Câline", "Golden retriever", 14, Easygoing, None, LongLine, "Quatorze mois, câline comme son nom l'indique.")),
        P("Mathis", "Weber", "Étudiant à Mulhouse, de retour au village le week-end.",
            D("Rocky", "Staffordshire bull terrier", 52, Selective, Mild, OnLeash, "Très gentil avec les gens, préfère les chiens calmes.")),
        P("Odile", "Bilger", "Bénévole au refuge, j'adopte de préférence les chiens âgés.",
            D("Pépère", "Croisé berger", 150, Easygoing, None, OnLeash, "Douze ans et demi, marche doucement mais sûrement."),
            D("Mirabelle", "Croisé griffon", 96, Reserved, None, OnLeash, "Adoptée au refuge, un peu timide au début.")),
        P("Nicolas", "Martin", "",
            D("Kaïko", "Husky sibérien", 40, Easygoing, Mild, OnLeash, "Fugueur : jamais sans laisse !"),
            D("Yuki", "Croisé husky", 30, Easygoing, None, OnLeash)),
        P("Céline", "Fischer", "Maman de deux enfants et d'un corgi, balades le mercredi après-midi.",
            D("Biscotte", "Welsh corgi pembroke", 34, Easygoing, None, OffLeash)),
        P("Christophe", "Wolff", "Chasseur de champignons à l'automne, randonneur toute l'année.",
            D("Taïga", "Braque allemand", 58, Easygoing, None, OffLeash),
            D("Sirius", "Braque de Weimar", 30, Easygoing, Mild, LongLine)),
        P("Véronique", "Kessler", "Pas de balade sans thermos de café.",
            D("Lucky", "Beagle", 64, Easygoing, None, LongLine, "Le nez collé au sol, il faut parfois l'attendre."),
            D("Pistou", "Croisé jack russell", 60, Easygoing, Mild, OnLeash)),
        P("Frédéric", "Moreau", "Installé à Bisel depuis peu, originaire de Nantes.",
            D("Ulysse", "Épagneul breton", 44, Easygoing, None, OffLeash),
            D("Plume", "Épagneul breton", 18, Easygoing, None, LongLine, "Jeune chienne curieuse de tout.")),
        P("Isabelle", "Specklin", "Passionnée de cani-rando, je cours aussi le dimanche matin.",
            D("Sky", "Berger blanc suisse", 50, Easygoing, None, OffLeash),
            D("Flocon", "Samoyède", 36, Easygoing, None, LongLine, "Une boule de poils qui adore le froid.")),
        P("Jean-Marc", "Litzler", "Ancien gendarme ; mon chien aussi est à la retraite.",
            D("Zorro", "Berger belge malinois", 132, Selective, Mild, OnLeash, "Ancien chien de travail, calme mais attentif.")),
        P("Nathalie", "Durand", "Je promène Pistache avant le travail, souvent vers 7 h.",
            D("Pistache", "Bichon frisé", 54, Easygoing, None, OnLeash),
            D("Fleur", "Caniche nain", 80, Easygoing, None, OnLeash)),
        P("Sébastien", "Stoecklin", "",
            D("Diesel", "Boxer", 48, Easygoing, Mild, LongLine, "Joueur et un peu brusque avec les petits."),
            D("Moka", "Croisé labrador", 24, Easygoing, None, OffLeash)),
        P("Aurélie", "Hartmann", "Vétérinaire à Dannemarie, mais en balade je suis juste la maîtresse de Pixel.",
            D("Pixel", "Berger des Shetland", 66, Easygoing, None, OffLeash)),
        P("Florian", "Sutter", "Coureur à pied, je cherche des balades sportives.",
            D("Flash", "Whippet", 38, Easygoing, None, OffLeash, "Très rapide, très câlin."),
            D("Tornade", "Croisé berger australien", 20, Easygoing, Mild, LongLine)),
        P("Élise", "Zimmermann", "Je travaille la socialisation de Mochi, petit à petit.",
            D("Mochi", "Shiba inu", 22, Reserved, Mild, OnLeash, "Indépendant, n'aime pas trop qu'on le touche.")),
        P("Maxime", "Leroy", "",
            D("Thor", "Dogue allemand", 42, Easygoing, None, OnLeash, "Un géant très doux."),
            D("Loki", "Rhodesian ridgeback", 36, Selective, None, LongLine),
            D("Freya", "Leonberg", 28, Easygoing, None, LongLine)),
        P("Chloé", "Baumann", "Étudiante vétérinaire, en stage dans le coin pour l'hiver.",
            D("Pruneau", "Carlin", 60, Easygoing, None, OnLeash, "Ronfle en marchant, c'est normal.")),
        P("Romain", "Gasser", "On fait la balade du dimanche en famille, avec les enfants.",
            D("Oscar", "Labrador", 96, Easygoing, None, OffLeash),
            D("Ficelle", "Jack Russell terrier", 26, Easygoing, Mild, OnLeash)),
        P("Laura", "Petit", "",
            D("Lola", "Chihuahua", 72, Reserved, Mild, OnLeash, "Préfère les petits chiens, a peur des grands."),
            D("Tic", "Chihuahua", 40, Selective, Mild, OnLeash)),
        P("Kévin", "Ritter", "Mécanicien à Hirsingue. Balades le soir et le samedi.",
            D("Tyson", "Cane corso", 46, Selective, Strong, OnLeash, "Réactif avec les mâles : je garde mes distances, merci de votre compréhension.")),
        P("Emma", "Hug", "Je découvre la région avec Gaïa.",
            D("Gaïa", "Kooikerhondje", 32, Easygoing, None, LongLine)),
        P("Louis", "Fournier", "Retraité, je marche chaque matin autour des étangs.",
            D("Médor", "Basset hound", 100, Easygoing, None, OnLeash, "Lent mais endurant."),
            D("Choupette", "Yorkshire terrier", 118, Selective, None, OnLeash)),
        P("Jade", "Meyer", "",
            D("Nougat", "Spitz nain", 30, Easygoing, Mild, OnLeash),
            D("Caramel", "Caniche nain", 52, Easygoing, None, OnLeash)),
        P("Arthur", "Brand", "Photographe amateur : j'emporte souvent mon appareil en balade.",
            D("Whisky", "Setter irlandais", 54, Easygoing, None, OffLeash),
            D("Ébène", "Croisé labrador", 90, Easygoing, None, OffLeash)),
        P("Inès", "Garnier", "",
            D("Luna", "Bichon maltais", 40, Easygoing, None, OnLeash)),
        P("Paul", "Jermann", "Je promène aussi le chien de ma voisine le jeudi.",
            D("Balou", "Terre-neuve", 62, Easygoing, None, LongLine, "Adore l'eau : prévoir une serviette."),
            D("Cookie", "Cocker anglais", 44, Easygoing, None, OffLeash)),
        P("Margaux", "Roux", "Convaincue par l'éducation positive.",
            D("Simba", "Hovawart", 34, Easygoing, None, LongLine),
            D("Indy", "Schnauzer nain", 58, Selective, Mild, OnLeash)),
        P("Benoît", "Horny", "",
            D("Tank", "Bull terrier", 50, Selective, Mild, OnLeash)),
        P("Claire", "Wiederkehr", "Je viens de Suisse pour marcher côté français, c'est à deux pas.",
            D("Bärli", "Grand bouvier suisse", 46, Easygoing, None, LongLine),
            D("Fée", "Papillon", 70, Easygoing, None, OnLeash)),
        P("Patrick", "Lambert", "",
            D("Duke", "Dobermann", 60, Selective, Mild, OnLeash, "Impressionnant mais sage."),
            D("Nina", "Croisé dobermann", 26, Easygoing, None, LongLine)),
        P("Monique", "Biehler", "Septuagénaire en pleine forme, je préfère les balades courtes et plates.",
            D("Kiki", "West Highland white terrier", 110, Easygoing, None, OnLeash)),
        P("Gérard", "Koenig", "Marcheur du Club vosgien, j'ai rejoint Uzu pour Tobby.",
            D("Tobby", "Springer anglais", 76, Easygoing, None, OffLeash),
            D("Saucisse", "Teckel", 168, Easygoing, None, OnLeash, "Quatorze ans, finit parfois la balade dans les bras.")),
        P("Brigitte", "Faure", "",
            D("Roxy", "Croisé staff", 64, Selective, Strong, OnLeash, "Réactive avec les chiens inconnus, on y travaille. Balades en petit groupe seulement.")),
        P("Bernard", "Vonarb", "Je vis à Ueberstrass, au bord de la Largue.",
            D("Pacha", "Montagne des Pyrénées", 80, Reserved, None, OnLeash),
            D("Pirate", "Croisé fox", 36, Easygoing, Mild, OffLeash)),
        P("Mireille", "Bohrer", "Ma chienne et moi aimons les balades calmes, sans courir.",
            D("Daisy", "Lhassa apso", 90, Reserved, None, OnLeash)),
        P("Yannick", "Chevalier", "Pompier volontaire à Seppois.",
            D("Ranger", "Berger allemand", 30, Easygoing, None, LongLine),
            D("Volt", "Basenji", 26, Reserved, Mild, LongLine)),
        P("Sophie", "Rousseau", "",
            D("Fripouille", "Fox-terrier", 48, Easygoing, Mild, OnLeash),
            D("Pilou", "Croisé caniche", 38, Easygoing, None, OnLeash)),
        P("Alexandre", "Moritz", "Je cherche des balades le samedi matin.",
            D("Ziggy", "Schnauzer moyen", 40, Easygoing, None, LongLine),
            D("Ouzo", "Croisé border collie", 70, Easygoing, None, OffLeash)),
        P("Agathe", "Girard", "En reconversion pour devenir éducatrice canine.",
            D("Iris", "Bouledogue français", 28, Easygoing, None, OnLeash),
            D("Hopper", "Croisé terrier", 7, Easygoing, Mild, LongLine, "Chiot adopté il y a peu : tout est nouveau pour lui."),
            D("Suki", "Shih tzu", 98, Easygoing, None, OnLeash)),
        P("Quentin", "Strub", "",
            D("Maverick", "Labrador", 20, Easygoing, None, OffLeash, "Jeune fou qui saute partout.")),
        P("Anaïs", "Bonnet", "Je promène Vanille avec ma fille de huit ans.",
            D("Vanille", "Golden retriever", 56, Easygoing, None, OffLeash)),
        P("Damien", "Heyer", "Balades tôt le matin, avant la traite.",
            D("Bandit", "Croisé beauceron", 74, Selective, Mild, LongLine),
            D("Gamine", "Border collie", 98, Easygoing, None, OffLeash)),
        P("Valérie", "Perrin", "",
            D("Lune", "Croisé épagneul", 110, Reserved, None, OnLeash, "Adoptée à sept ans, très calme."),
            D("Cachou", "Cavalier King Charles", 84, Easygoing, None, OnLeash)),
        P("Stéphane", "Schaffhauser", "Je vis à Réchésy, à la frontière du Territoire de Belfort.",
            D("Elvis", "Beagle", 66, Easygoing, None, LongLine),
            D("Ringo", "Croisé beagle", 54, Easygoing, None, LongLine)),
        P("Elsa", "Kauffmann", "Je débute avec mon premier chien, tous les conseils sont bienvenus !",
            D("Pompon", "Bichon frisé", 8, Easygoing, None, OnLeash, "Chiot de huit mois qui découvre le monde.")),
        P("Lukas", "Walter", "",
            D("Kaiser", "Rottweiler", 56, Selective, Strong, OnLeash, "Ne supporte pas d'être approché de face par un chien inconnu."),
            D("Ronja", "Croisé hovawart", 44, Easygoing, None, LongLine)),
    ];

    public static readonly IReadOnlyList<DemoPerson> Educators =
    [
        P("Sandrine", "Gutzwiller", "Éducatrice canine diplômée, présidente du Club canin du Sundgau. Méthodes positives, cours collectifs le samedi matin.",
            D("Java", "Border collie", 62, Easygoing, None, OffLeash, "Chienne de démonstration du club.")),
        P("Marc", "Hell", "Moniteur au Club canin du Sundgau depuis quinze ans, j'accompagne surtout les chiens réactifs.",
            D("Gaston", "Berger allemand", 90, Easygoing, None, OffLeash)),
        P("Caroline", "Fuchs", "Éducatrice et comportementaliste à Dannemarie. Séances individuelles et balades éducatives en petit groupe.",
            D("Opale", "Berger blanc suisse", 70, Easygoing, None, OffLeash)),
        P("Hugo", "Lefebvre", "Éducateur canin indépendant à Altkirch : balades encadrées pour chiots et jeunes chiens, conseils sur mesure."),
        P("Pauline", "Dubois", "Monitrice au Club canin du Sundgau, je m'occupe de l'école du chiot.",
            D("Twix", "Jack Russell terrier", 50, Easygoing, None, OffLeash),
            D("Pétale", "Cavalier King Charles", 40, Easygoing, None, OnLeash)),
        P("Manon", "Wagner", "Guide de cani-rando, fondatrice de Cani'Sentiers. Sorties entre Sundgau et Jura suisse toute l'année.",
            D("Yoda", "Husky sibérien", 66, Easygoing, None, OnLeash),
            D("Kenai", "Croisé malamute", 48, Easygoing, None, LongLine)),
        P("Antoine", "Riss", "Accompagnateur en montagne et éducateur canin, j'encadre les sorties longues de Cani'Sentiers.",
            D("Scout", "Border collie", 54, Easygoing, None, OffLeash)),
        P("Lucie", "Reinhard", "Éducatrice canine en cours d'installation à Hirsingue, spécialisée en éducation positive.",
            D("Noisette", "Croisé épagneul", 36, Easygoing, None, LongLine)),
        P("Jérôme", "Kempf", "Éducateur chez Éducanine de la Largue, passionné de pistage.",
            D("Tango", "Braque allemand", 44, Easygoing, None, OffLeash)),
        P("Delphine", "Ott", "Éducatrice canine et monitrice de canicross chez Cani'Sentiers."),
    ];

    /// <summary>
    /// Members without a dog (spec §4.5): people who come to look after dogs, to walk, to discover, or who run a business
    /// around dogs (the owners of the pension and of the grooming salon, see <see cref="DemoProfessionals"/>).
    /// </summary>
    public static readonly IReadOnlyList<DemoPerson> Members =
    [
        P("Camille", "Aubry", "Je n'ai pas de chien, mais je suis fan de balades. Je garde volontiers les chiens de mes amis, surtout le week-end."),
        P("Théo", "Lang", "Étudiant en biologie à Mulhouse, j'ai grandi avec des chiens et ils me manquent. Disponible les week-ends."),
        P("Mélanie", "Roth", "Maison avec jardin clos à Bisel, deux chats très tolérants. J'accueille volontiers un chien pour quelques nuits."),
        P("Pierre", "Obrecht", "Retraité de l'agriculture à Largitzen. Beaucoup de temps, un grand jardin, et les chiens m'adorent."),
        P("Émilie", "Thiébaut", "Assistante maternelle à Dannemarie. Je garde surtout en journée, quand mon planning le permet."),
        P("Hélène", "Grosjean", "Je suis indisponible pour l'instant, mais je reste là pour les balades du dimanche."),
        P("Anna", "Schneider", "Nouvelle dans le coin, je découvre les chemins du Sundgau en attendant d'adopter."),
        P("Lucas", "Brunner", ""),
        P("Eugénie", "Walch", "Je dirige la Pension du Sundgau à Ueberstrass : des box spacieux, des promenades quotidiennes, des chiens heureux."),
        P("Stéphanie", "Lorentz", "Toiletteuse à Altkirch depuis dix ans, salon sur rendez-vous, chiens de toutes tailles."),
        P("Sabine", "Kuntz", "Cavalière et amie des chiens à Réchésy, je cherche à rendre service autour de moi."),
        P("Dylan", "Pfister", "Apprenti paysagiste à Seppois, je peux garder un chien en journée."),
    ];

    /// <summary>Communes where the demo people live, by key (<see cref="Areas"/>).</summary>
    public static readonly IReadOnlyDictionary<string, DemoCommune> Communes = new Dictionary<string, DemoCommune>
    {
        ["seppois-haut"] = new("Seppois-le-Haut", 47.5339, 7.1844),
        ["seppois-bas"] = new("Seppois-le-Bas", 47.5358, 7.1748),
        ["pfetterhouse"] = new("Pfetterhouse", 47.5095, 7.1680),
        ["ueberstrass"] = new("Ueberstrass", 47.5468, 7.1562),
        ["rechesy"] = new("Réchésy", 47.5122, 7.1148),
        ["largitzen"] = new("Largitzen", 47.5638, 7.1902),
        ["bisel"] = new("Bisel", 47.5372, 7.2196),
        ["dannemarie"] = new("Dannemarie", 47.6288, 7.1281),
        ["altkirch"] = new("Altkirch", 47.6178, 7.2398),
        ["hirsingue"] = new("Hirsingue", 47.5927, 7.2532),
        ["ferrette"] = new("Ferrette", 47.4949, 7.3098),
    };

    /// <summary>
    /// Where each person lives (person key → commune key). Whoever is missing has no area: the profile without area
    /// stays valid (spec §4.2) and never shows on the map.
    /// </summary>
    public static readonly IReadOnlyDictionary<string, string> Areas = new Dictionary<string, string>
    {
        ["marie-schmitt"] = "altkirch", ["thomas-haas"] = "pfetterhouse", ["leonie-muller"] = "seppois-haut", ["joseph-ehret"] = "largitzen",
        ["julie-bernard"] = "seppois-bas", ["mathis-weber"] = "seppois-haut", ["odile-bilger"] = "altkirch", ["celine-fischer"] = "hirsingue",
        ["christophe-wolff"] = "bisel", ["veronique-kessler"] = "seppois-haut", ["frederic-moreau"] = "bisel", ["isabelle-specklin"] = "pfetterhouse",
        ["jean-marc-litzler"] = "altkirch", ["nathalie-durand"] = "seppois-haut", ["aurelie-hartmann"] = "dannemarie", ["florian-sutter"] = "rechesy",
        ["elise-zimmermann"] = "dannemarie", ["maxime-leroy"] = "hirsingue", ["chloe-baumann"] = "altkirch", ["romain-gasser"] = "seppois-bas",
        ["laura-petit"] = "seppois-bas", ["kevin-ritter"] = "hirsingue", ["emma-hug"] = "ferrette", ["louis-fournier"] = "seppois-haut",
        ["jade-meyer"] = "ueberstrass", ["arthur-brand"] = "ferrette", ["paul-jermann"] = "ueberstrass", ["gerard-koenig"] = "seppois-haut",
        ["bernard-vonarb"] = "ueberstrass", ["yannick-chevalier"] = "seppois-haut", ["stephane-schaffhauser"] = "rechesy", ["monique-biehler"] = "seppois-haut",
        ["agathe-girard"] = "altkirch", ["elsa-kauffmann"] = "pfetterhouse", ["anais-bonnet"] = "largitzen", ["damien-heyer"] = "largitzen",
        ["lukas-walter"] = "rechesy", ["margaux-roux"] = "altkirch", ["claire-wiederkehr"] = "rechesy", ["brigitte-faure"] = "seppois-haut",
        ["sandrine-gutzwiller"] = "seppois-haut", ["marc-hell"] = "seppois-bas", ["caroline-fuchs"] = "dannemarie", ["hugo-lefebvre"] = "altkirch",
        ["pauline-dubois"] = "seppois-haut", ["manon-wagner"] = "pfetterhouse", ["antoine-riss"] = "pfetterhouse", ["lucie-reinhard"] = "hirsingue",
        ["jerome-kempf"] = "dannemarie", ["delphine-ott"] = "pfetterhouse",
        ["camille-aubry"] = "seppois-haut", ["theo-lang"] = "altkirch", ["melanie-roth"] = "bisel", ["pierre-obrecht"] = "largitzen",
        ["emilie-thiebaut"] = "dannemarie", ["helene-grosjean"] = "hirsingue", ["anna-schneider"] = "seppois-bas", ["eugenie-walch"] = "ueberstrass",
        ["stephanie-lorentz"] = "altkirch", ["sabine-kuntz"] = "rechesy", ["dylan-pfister"] = "seppois-haut",
    };

    /// <summary>Interests (person key → tags, in the order chosen); at most 8, no duplicate (spec §4.5).</summary>
    public static readonly IReadOnlyDictionary<string, InterestTag[]> Interests = new Dictionary<string, InterestTag[]>
    {
        ["marie-schmitt"] = [InterestTag.CityWalks, InterestTag.Nature, InterestTag.Photography],
        ["thomas-haas"] = [InterestTag.Training, InterestTag.Nature],
        ["leonie-muller"] = [InterestTag.Hiking, InterestTag.SeniorDogs, InterestTag.Nature, InterestTag.Swimming],
        ["joseph-ehret"] = [InterestTag.Nature, InterestTag.Hiking],
        ["julie-bernard"] = [InterestTag.Puppies, InterestTag.Training, InterestTag.CityWalks],
        ["odile-bilger"] = [InterestTag.Adoption, InterestTag.SeniorDogs],
        ["celine-fischer"] = [InterestTag.CityWalks, InterestTag.Swimming],
        ["christophe-wolff"] = [InterestTag.Hiking, InterestTag.Nature, InterestTag.Photography],
        ["isabelle-specklin"] = [InterestTag.Canicross, InterestTag.DogSports, InterestTag.Hiking],
        ["nathalie-durand"] = [InterestTag.CityWalks],
        ["aurelie-hartmann"] = [InterestTag.Training, InterestTag.Adoption, InterestTag.Puppies],
        ["florian-sutter"] = [InterestTag.Canicross, InterestTag.DogSports],
        ["elise-zimmermann"] = [InterestTag.Training],
        ["emma-hug"] = [InterestTag.Hiking, InterestTag.Agility],
        ["louis-fournier"] = [InterestTag.SeniorDogs, InterestTag.Nature],
        ["arthur-brand"] = [InterestTag.Photography, InterestTag.Nature, InterestTag.Hiking],
        ["paul-jermann"] = [InterestTag.Swimming, InterestTag.Nature],
        ["gerard-koenig"] = [InterestTag.Hiking, InterestTag.Nature, InterestTag.SeniorDogs],
        ["monique-biehler"] = [InterestTag.CityWalks, InterestTag.SeniorDogs],
        ["agathe-girard"] = [InterestTag.Training, InterestTag.Puppies, InterestTag.Agility],
        ["elsa-kauffmann"] = [InterestTag.Puppies],
        ["margaux-roux"] = [InterestTag.Training, InterestTag.Puppies],
        ["sandrine-gutzwiller"] = [InterestTag.Training, InterestTag.Agility, InterestTag.Puppies, InterestTag.DogSports],
        ["marc-hell"] = [InterestTag.Training],
        ["caroline-fuchs"] = [InterestTag.Training, InterestTag.Adoption],
        ["hugo-lefebvre"] = [InterestTag.Puppies, InterestTag.Training, InterestTag.CityWalks],
        ["manon-wagner"] = [InterestTag.Canicross, InterestTag.Hiking, InterestTag.DogSports, InterestTag.Nature],
        ["antoine-riss"] = [InterestTag.Hiking, InterestTag.Nature],
        ["delphine-ott"] = [InterestTag.Canicross, InterestTag.DogSports],
        ["camille-aubry"] = [InterestTag.Hiking, InterestTag.Photography, InterestTag.Adoption],
        ["theo-lang"] = [InterestTag.Swimming, InterestTag.Nature, InterestTag.DogSports],
        ["melanie-roth"] = [InterestTag.SeniorDogs, InterestTag.Nature],
        ["pierre-obrecht"] = [InterestTag.Nature, InterestTag.Hiking, InterestTag.SeniorDogs],
        ["anna-schneider"] = [InterestTag.Adoption, InterestTag.CityWalks],
        ["sabine-kuntz"] = [InterestTag.Nature, InterestTag.Hiking],
    };

    /// <summary>People with a cover photo (generated landscape, spec §4.5).</summary>
    public static readonly IReadOnlySet<string> Covers = new HashSet<string>
    {
        "marie-schmitt", "leonie-muller", "joseph-ehret", "julie-bernard", "christophe-wolff", "isabelle-specklin", "arthur-brand",
        "gerard-koenig", "manon-wagner", "sandrine-gutzwiller", "camille-aubry", "pierre-obrecht", "melanie-roth", "caroline-fuchs",
    };

    /// <summary>People who hide their last activity (<c>showLastActive</c> false).</summary>
    public static readonly IReadOnlySet<string> HiddenActivity = new HashSet<string> { "kevin-ritter", "brigitte-faure", "lukas-walter" };

    private static readonly CareKind[] AllKinds = [CareKind.OneOffWalk, CareKind.DayCare, CareKind.OvernightCare];
    private static readonly DogSize[] EverySize = [DogSize.Small, DogSize.Medium, DogSize.Large];
    private static readonly DayOfWeek[] Weekend = [DayOfWeek.Saturday, DayOfWeek.Sunday];
    private static readonly DayOfWeek[] Weekdays = [DayOfWeek.Monday, DayOfWeek.Tuesday, DayOfWeek.Wednesday, DayOfWeek.Thursday, DayOfWeek.Friday];

    /// <summary>Carer profiles (person key → profile), varied on purpose: housing, sizes, days, kinds, shown on the map or not, or unavailable.</summary>
    public static readonly IReadOnlyDictionary<string, DemoCarer> Carers = new Dictionary<string, DemoCarer>
    {
        ["camille-aubry"] = new(true, true, AllKinds, [CarePlace.CarerHome, CarePlace.OwnerHome], EverySize, Housing.House, true, "", [DayOfWeek.Friday, DayOfWeek.Saturday, DayOfWeek.Sunday],
            "Je peux venir chez toi ou accueillir ton chien dans mon jardin clos. Les chiens un peu timides ne me font pas peur."),
        ["theo-lang"] = new(true, true, [CareKind.OneOffWalk, CareKind.DayCare], [CarePlace.OwnerHome], [DogSize.Small, DogSize.Medium], Housing.Apartment, false, "", Weekend,
            "Étudiant : je suis libre le week-end et pendant les vacances."),
        ["melanie-roth"] = new(true, true, [CareKind.DayCare, CareKind.OvernightCare], [CarePlace.CarerHome], [DogSize.Small, DogSize.Medium], Housing.House, true, "Deux chats", [],
            "Maison avec jardin clos, et deux chats habitués aux chiens calmes."),
        ["pierre-obrecht"] = new(true, true, AllKinds, [CarePlace.CarerHome, CarePlace.OwnerHome], EverySize, Housing.House, true, "Quelques poules", Weekdays,
            "Toujours là ! Grand jardin, longues balades dans les champs chaque jour."),
        ["emilie-thiebaut"] = new(true, false, [CareKind.DayCare], [CarePlace.CarerHome], [DogSize.Small], Housing.Apartment, false, "Un lapin", [DayOfWeek.Wednesday, DayOfWeek.Thursday],
            "Petits chiens uniquement, en journée."),
        ["helene-grosjean"] = new(false, false, [CareKind.OneOffWalk], [], [DogSize.Medium], Housing.Apartment, false, "", [],
            "Pas disponible pour le moment."),
        ["sabine-kuntz"] = new(true, true, [CareKind.OvernightCare, CareKind.DayCare], [CarePlace.CarerHome], [DogSize.Medium, DogSize.Large], Housing.House, true, "Un cheval", [],
            "Grand terrain, chiens sportifs bienvenus."),
        ["dylan-pfister"] = new(true, false, [CareKind.OneOffWalk, CareKind.DayCare], [CarePlace.OwnerHome], [DogSize.Medium, DogSize.Large], Housing.Other, false, "", [DayOfWeek.Monday, DayOfWeek.Tuesday],
            "Je termine tôt les lundis et mardis."),
        ["leonie-muller"] = new(true, true, [CareKind.DayCare, CareKind.OneOffWalk], [CarePlace.CarerHome, CarePlace.OwnerHome], [DogSize.Small, DogSize.Medium], Housing.House, true, "", Weekdays,
            "Retraitée et disponible la semaine, avec mes deux chiens pour faire la compagnie."),
        ["odile-bilger"] = new(true, true, [CareKind.DayCare, CareKind.OvernightCare], [CarePlace.CarerHome], [DogSize.Small, DogSize.Medium], Housing.House, true, "Deux chiens âgés", [],
            "Je prends surtout les chiens âgés ou fragiles, que j'accompagne à leur rythme."),
        ["louis-fournier"] = new(true, true, [CareKind.OneOffWalk, CareKind.DayCare], [CarePlace.OwnerHome], EverySize, Housing.Apartment, false, "", [DayOfWeek.Monday, DayOfWeek.Tuesday, DayOfWeek.Thursday],
            "Marcheur du matin : je promène ton chien avec les miens autour des étangs."),
        ["agathe-girard"] = new(true, false, [CareKind.OneOffWalk], [CarePlace.OwnerHome], EverySize, Housing.Apartment, false, "", [DayOfWeek.Wednesday],
            "En formation d'éducatrice canine : je sais gérer les chiens difficiles."),
        ["anais-bonnet"] = new(true, true, [CareKind.DayCare], [CarePlace.CarerHome], [DogSize.Small, DogSize.Medium, DogSize.Large], Housing.House, true, "Un chat", [DayOfWeek.Saturday],
            "Les samedis, avec ma fille de huit ans qui adore les chiens."),
        ["gerard-koenig"] = new(true, true, [CareKind.OvernightCare], [CarePlace.CarerHome, CarePlace.OwnerHome], [DogSize.Medium, DogSize.Large], Housing.House, true, "", [],
            "Je garde depuis des années les chiens de mes voisins."),
    };

    /// <summary>
    /// What the V2 dog profile adds, per dog ((owner key, dog name) → extras): « Il adore », legal categories 1 and 2 (the
    /// rottweiler and the pit-bull type), recent dogs for the « Nouveau chien » cards and birthdays for the « Anniversaire » cards.
    /// </summary>
    public static readonly IReadOnlyDictionary<(string Owner, string Name), DemoDogExtras> DogExtras = new Dictionary<(string, string), DemoDogExtras>
    {
        [("marie-schmitt", "Filou")] = new("Sa balle jaune", "Les rondelles de saucisson", "Les sous-bois"),
        [("marie-schmitt", "Praline")] = new("Un vieux doudou", "Les petits biscuits au fromage", "Le canapé"),
        [("thomas-haas", "Oslo")] = new("Le frisbee", "Le jambon", "Les prés", BirthdayInDays: 3),
        [("leonie-muller", "Gribouille")] = new("Une pomme de pin", "Les os à mâcher", "Les chemins plats"),
        [("leonie-muller", "Nala")] = new("N'importe quel bâton", null, "L'eau des étangs"),
        [("joseph-ehret", "Bello")] = new("Le ballon de foot", "Le fromage", "Les champs"),
        [("joseph-ehret", "Hector")] = new(null, "Les carottes", "La neige"),
        [("julie-bernard", "Câline")] = new("Sa girafe en peluche", "Les petits morceaux de poulet", "Le bord de la Largue"),
        [("mathis-weber", "Rocky")] = new("La corde", null, "Les chemins calmes"),
        [("odile-bilger", "Pépère")] = new(null, "Les gâteaux pour chiens", "Le coin du feu"),
        [("celine-fischer", "Biscotte")] = new("Le ballon rouge", "Les croquettes au saumon", "Les prés", BirthdayInDays: 0),
        [("christophe-wolff", "Taïga")] = new("Le dummy", "Le foie séché", "Les forêts"),
        [("veronique-kessler", "Lucky")] = new(null, "Tout, vraiment tout", "Les sentiers boueux", BirthdayInDays: 6),
        [("frederic-moreau", "Plume")] = new("Les feuilles mortes", null, "Les champs"),
        [("isabelle-specklin", "Sky")] = new("Le harnais de canicross", "Les friandises à la viande", "Les sentiers de montagne"),
        [("isabelle-specklin", "Flocon")] = new(null, "La glace pilée", "La neige"),
        [("florian-sutter", "Flash")] = new("Le leurre", null, "Les pistes forestières"),
        [("elise-zimmermann", "Mochi")] = new("Les peluches silencieuses", "Les croquettes de canard", "Le jardin"),
        [("maxime-leroy", "Thor")] = new("Le gros nounours", "Les os de bœuf", "La pelouse"),
        [("romain-gasser", "Oscar")] = new("La balle de tennis", "Les restes du dimanche", "La rivière"),
        [("kevin-ritter", "Tyson")] = new(null, "Les friandises dures", "Les chemins déserts"),
        [("emma-hug", "Gaïa")] = new("Le frisbee", "Les petits morceaux de fromage", "Les ruisseaux"),
        [("louis-fournier", "Médor")] = new("Un os en plastique", "Le pain sec", "Le bord des étangs"),
        [("arthur-brand", "Whisky")] = new("La corde à nœuds", "Les gâteaux au beurre de cacahuète", "Les rivières"),
        [("paul-jermann", "Balou")] = new("Le ballon flottant", "Les croquettes", "L'eau, partout où il y en a"),
        [("lukas-walter", "Kaiser")] = new("Le kong", null, "Les chemins déserts", DogLegalCategory.Category2),
        [("brigitte-faure", "Roxy")] = new(null, "Les petits cubes de fromage", "La forêt le matin", DogLegalCategory.Category1),
        [("gerard-koenig", "Tobby")] = new("Le canard en caoutchouc", "Les biscuits au miel", "Les forêts de feuillus"),
        [("gerard-koenig", "Saucisse")] = new(null, "La pâtée au poulet", "Le coussin du salon"),
        [("agathe-girard", "Hopper")] = new("Les chaussettes", "Les petites croquettes de chiot", "Le jardin", CreatedDaysAgo: 5),
        [("elsa-kauffmann", "Pompon")] = new("Le mouton en peluche", "Les friandises de dressage", "Le canapé", CreatedDaysAgo: 9),
        [("quentin-strub", "Maverick")] = new("Un ballon de rugby", "Le fromage", "La rivière", CreatedDaysAgo: 12),
        [("sandrine-gutzwiller", "Java")] = new("La balle à clochette", "Les bouchées de foie", "Le terrain du club"),
        [("manon-wagner", "Yoda")] = new("La corde de traction", null, "La neige et les sentiers"),
    };

    private static DemoPerson P(string firstName, string lastName, string bio, params DemoDog[] dogs) => new(firstName, lastName, bio, dogs);

    private static DemoDog D(
        string name, string breed, int ageMonths, Sociability sociability, Reactivity reactivity, LeashHabit leashHabit, string description = "") =>
        new(name, breed, ageMonths, sociability, reactivity, leashHabit, description);
}
