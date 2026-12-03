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
            D("Nala", "Labrador", 70, Easygoing, None, OffLeash, "N'a jamais croisé une flaque sans s'y allonger.")),
        P("Joseph", "Ehret", "Agriculteur à Largitzen. Mes chiens connaissent les champs mieux que moi.",
            D("Bello", "Berger allemand", 84, Easygoing, None, OffLeash, "Inspecte les champs chaque matin, avec le sérieux d'un contrôleur."),
            D("Hector", "Bouvier bernois", 60, Easygoing, None, LongLine, "Un nounours de 50 kilos."),
            D("Lili", "Jack Russell terrier", 108, Selective, Mild, OnLeash, "Chasse tout ce qui bouge : à tenir en laisse près des bois.")),
        P("Julie", "Bernard", "Nouvelle arrivée à Seppois-le-Bas, je cherche des copains de balade pour Câline.",
            D("Câline", "Golden retriever", 14, Easygoing, None, LongLine, "Quatorze mois, câline comme son nom l'indique.")),
        P("Mathis", "Weber", "Étudiant à Mulhouse, de retour au village le week-end.",
            D("Rocky", "Staffordshire bull terrier", 52, Selective, Mild, OnLeash, "Très gentil avec les gens, préfère les chiens calmes.")),
        P("Odile", "Bilger", "Bénévole au refuge, j'adopte de préférence les chiens âgés.",
            D("Pépère", "Croisé berger", 150, Easygoing, None, OnLeash, "Douze ans et demi, marche doucement mais sûrement."),
            D("Mirabelle", "Croisé griffon", 96, Reserved, None, OnLeash, "Adoptée au refuge, un peu timide au début.")),
        P("Nicolas", "Martin", "Deux huskies et des mollets d'acier. Ne me demandez pas qui promène qui.",
            D("Kaïko", "Husky sibérien", 40, Easygoing, Mild, OnLeash, "Fugueur : jamais sans laisse !"),
            D("Yuki", "Croisé husky", 30, Easygoing, None, OnLeash, "Chante quand elle a faim, c'est-à-dire souvent.")),
        P("Céline", "Fischer", "Maman de deux enfants et d'un corgi, balades le mercredi après-midi.",
            D("Biscotte", "Welsh corgi pembroke", 34, Easygoing, None, OffLeash, "Courtes pattes, grandes opinions.")),
        P("Christophe", "Wolff", "Chasseur de champignons à l'automne, randonneur toute l'année.",
            D("Taïga", "Braque allemand", 58, Easygoing, None, OffLeash, "Rapporte tout, y compris ce qu'on ne lui a pas lancé."),
            D("Sirius", "Braque de Weimar", 30, Easygoing, Mild, LongLine, "Suit son maître jusque dans la salle de bain.")),
        P("Véronique", "Kessler", "Pas de balade sans thermos de café.",
            D("Lucky", "Beagle", 64, Easygoing, None, LongLine, "Le nez collé au sol, il faut parfois l'attendre."),
            D("Pistou", "Croisé jack russell", 60, Easygoing, Mild, OnLeash, "Petit modèle, grosses batteries.")),
        P("Frédéric", "Moreau", "Installé à Bisel depuis peu, originaire de Nantes.",
            D("Ulysse", "Épagneul breton", 44, Easygoing, None, OffLeash, "Fait trois fois la distance de la balade, comme son nom l'y oblige."),
            D("Plume", "Épagneul breton", 18, Easygoing, None, LongLine, "Jeune chienne curieuse de tout.")),
        P("Isabelle", "Specklin", "Passionnée de cani-rando, je cours aussi le dimanche matin.",
            D("Sky", "Berger blanc suisse", 50, Easygoing, None, OffLeash, "Tire d'abord, réfléchit ensuite. Parfaite en canicross."),
            D("Flocon", "Samoyède", 36, Easygoing, None, LongLine, "Une boule de poils qui adore le froid.")),
        P("Jean-Marc", "Litzler", "Ancien gendarme ; mon chien aussi est à la retraite.",
            D("Zorro", "Berger belge malinois", 132, Selective, Mild, OnLeash, "Ancien chien de travail, calme mais attentif.")),
        P("Nathalie", "Durand", "Je promène Pistache avant le travail, souvent vers 7 h.",
            D("Pistache", "Bichon frisé", 54, Easygoing, None, OnLeash, "Une boule blanche qui tient à le rester, au moins jusqu'au premier chemin."),
            D("Fleur", "Caniche nain", 80, Easygoing, None, OnLeash, "Très élégante, marche autour des flaques.")),
        P("Sébastien", "Stoecklin", "Deux chiens débordants d'énergie : mon canapé s'en souvient.",
            D("Diesel", "Boxer", 48, Easygoing, Mild, LongLine, "Joueur et un peu brusque avec les petits."),
            D("Moka", "Croisé labrador", 24, Easygoing, None, OffLeash, "Pense que chaque passant est venu pour lui.")),
        P("Aurélie", "Hartmann", "Vétérinaire à Dannemarie, mais en balade je suis juste la maîtresse de Pixel.",
            D("Pixel", "Berger des Shetland", 66, Easygoing, None, OffLeash, "Surveille que personne ne s'éloigne du groupe.")),
        P("Florian", "Sutter", "Coureur à pied, je cherche des balades sportives.",
            D("Flash", "Whippet", 38, Easygoing, None, OffLeash, "Très rapide, très câlin."),
            D("Tornade", "Croisé berger australien", 20, Easygoing, Mild, LongLine, "Porte très bien son prénom.")),
        P("Élise", "Zimmermann", "Je travaille la socialisation de Mochi, petit à petit.",
            D("Mochi", "Shiba inu", 22, Reserved, Mild, OnLeash, "Indépendant, n'aime pas trop qu'on le touche.")),
        P("Maxime", "Leroy", "Trois géants à la maison : j'achète les croquettes au quintal.",
            D("Thor", "Dogue allemand", 42, Easygoing, None, OnLeash, "Un géant très doux."),
            D("Loki", "Rhodesian ridgeback", 36, Selective, None, LongLine, "Vole les chaussettes, nie les faits."),
            D("Freya", "Leonberg", 28, Easygoing, None, LongLine, "La plus jeune des trois géants, et la plus convaincue d'être un chien de poche.")),
        P("Chloé", "Baumann", "Étudiante vétérinaire, en stage dans le coin pour l'hiver.",
            D("Pruneau", "Carlin", 60, Easygoing, None, OnLeash, "Ronfle en marchant, c'est normal.")),
        P("Romain", "Gasser", "On fait la balade du dimanche en famille, avec les enfants.",
            D("Oscar", "Labrador", 96, Easygoing, None, OffLeash, "Un estomac sur quatre pattes, très gentil avec les enfants."),
            D("Ficelle", "Jack Russell terrier", 26, Easygoing, Mild, OnLeash, "Passe partout, surtout sous les clôtures.")),
        P("Laura", "Petit", "Deux chihuahuas, et parfois Oscar le labrador que je partage avec Romain. Le grand écart au quotidien.",
            D("Lola", "Chihuahua", 72, Reserved, Mild, OnLeash, "Préfère les petits chiens, a peur des grands."),
            D("Tic", "Chihuahua", 40, Selective, Mild, OnLeash, "Petit gabarit, grosse voix. Il faut lui laisser le temps.")),
        P("Kévin", "Ritter", "Mécanicien à Hirsingue. Balades le soir et le samedi.",
            D("Tyson", "Cane corso", 46, Selective, Strong, OnLeash, "Réactif avec les mâles : je garde mes distances, merci de votre compréhension.")),
        P("Emma", "Hug", "Je découvre la région avec Gaïa.",
            D("Gaïa", "Kooikerhondje", 32, Easygoing, None, LongLine, "Curieuse de tout, revient quand elle a fini son enquête.")),
        P("Louis", "Fournier", "Retraité, je marche chaque matin autour des étangs.",
            D("Médor", "Basset hound", 100, Easygoing, None, OnLeash, "Lent mais endurant."),
            D("Choupette", "Yorkshire terrier", 118, Selective, None, OnLeash, "Aboie sur les camions et en sort toujours victorieuse.")),
        P("Jade", "Meyer", "Deux peluches vivantes qui se prennent pour des loups.",
            D("Nougat", "Spitz nain", 30, Easygoing, Mild, OnLeash, "On le prend pour une peluche, il le prend très mal."),
            D("Caramel", "Caniche nain", 52, Easygoing, None, OnLeash, "Sait faire le beau et le fait à la moindre odeur de gâteau.")),
        P("Arthur", "Brand", "Photographe amateur : j'emporte souvent mon appareil en balade.",
            D("Whisky", "Setter irlandais", 54, Easygoing, None, OffLeash, "Une crinière rousse et aucune notion de la ligne droite."),
            D("Ébène", "Croisé labrador", 90, Easygoing, None, OffLeash, "Pose pour les photos, à condition qu'il y ait une récompense.")),
        P("Inès", "Garnier", "Luna et moi, on aime les balades courtes et les longues siestes.",
            D("Luna", "Bichon maltais", 40, Easygoing, None, OnLeash, "Préfère les bras quand l'herbe est mouillée.")),
        P("Paul", "Jermann", "Je promène aussi le chien de ma voisine le jeudi.",
            D("Balou", "Terre-neuve", 62, Easygoing, None, LongLine, "Adore l'eau : prévoir une serviette."),
            D("Cookie", "Cocker anglais", 44, Easygoing, None, OffLeash, "Les oreilles dans la gamelle et le nez dans les buissons.")),
        P("Margaux", "Roux", "Convaincue par l'éducation positive.",
            D("Simba", "Hovawart", 34, Easygoing, None, LongLine, "Grand, posé, et persuadé de veiller sur tout le monde."),
            D("Indy", "Schnauzer nain", 58, Selective, Mild, OnLeash, "Une barbe très sérieuse pour un caractère bien trempé.")),
        P("Benoît", "Horny", "Tank et moi, on avance à notre rythme.",
            D("Tank", "Bull terrier", 50, Selective, Mild, OnLeash, "Avance droit devant. Préfère choisir ses fréquentations.")),
        P("Claire", "Wiederkehr", "Je viens de Suisse pour marcher côté français, c'est à deux pas.",
            D("Bärli", "Grand bouvier suisse", 46, Easygoing, None, LongLine, "Un gros ours suisse qui s'assied sur les pieds de ses amis."),
            D("Fée", "Papillon", 70, Easygoing, None, OnLeash, "Des oreilles pour deux et des pattes de fée.")),
        P("Patrick", "Lambert", "Deux grands noirs et feu : l'un impressionne, l'autre réclame des câlins.",
            D("Duke", "Dobermann", 60, Selective, Mild, OnLeash, "Impressionnant mais sage."),
            D("Nina", "Croisé dobermann", 26, Easygoing, None, LongLine, "Colle à tout le monde pour réclamer des câlins.")),
        P("Monique", "Biehler", "Septuagénaire en pleine forme, je préfère les balades courtes et plates.",
            D("Kiki", "West Highland white terrier", 110, Easygoing, None, OnLeash, "Doyen très digne, sauf devant un morceau de fromage.")),
        P("Gérard", "Koenig", "Marcheur du Club vosgien, j'ai rejoint Uzu pour Tobby.",
            D("Tobby", "Springer anglais", 76, Easygoing, None, OffLeash, "Si c'est mouillé ou boueux, Tobby y est déjà."),
            D("Saucisse", "Teckel", 168, Easygoing, None, OnLeash, "Quatorze ans, finit parfois la balade dans les bras.")),
        P("Brigitte", "Faure", "On progresse pas à pas avec Roxy : merci de nous laisser un peu d'espace.",
            D("Roxy", "Croisé staff", 64, Selective, Strong, OnLeash, "Réactive avec les chiens inconnus, on y travaille. Balades en petit groupe seulement.")),
        P("Bernard", "Vonarb", "Je vis à Ueberstrass, au bord de la Largue.",
            D("Pacha", "Montagne des Pyrénées", 80, Reserved, None, OnLeash, "Surveille la Largue depuis sa sieste, d'un œil seulement."),
            D("Pirate", "Croisé fox", 36, Easygoing, Mild, OffLeash, "Un œil sur la balle, l'autre sur votre goûter.")),
        P("Mireille", "Bohrer", "Ma chienne et moi aimons les balades calmes, sans courir.",
            D("Daisy", "Lhassa apso", 90, Reserved, None, OnLeash, "Observe longtemps avant de dire bonjour.")),
        P("Yannick", "Chevalier", "Pompier volontaire à Seppois.",
            D("Ranger", "Berger allemand", 30, Easygoing, None, LongLine, "Jeune berger appliqué, toujours volontaire."),
            D("Volt", "Basenji", 26, Reserved, Mild, LongLine, "N'aboie pas, mais n'en pense pas moins.")),
        P("Sophie", "Rousseau", "Fripouille fait les bêtises, Pilou fait l'innocent. Moi, je fais le ménage.",
            D("Fripouille", "Fox-terrier", 48, Easygoing, Mild, OnLeash, "Creuse d'abord, s'excuse ensuite."),
            D("Pilou", "Croisé caniche", 38, Easygoing, None, OnLeash, "Frisé, discret, et jamais loin du lieu du crime.")),
        P("Alexandre", "Moritz", "Je cherche des balades le samedi matin.",
            D("Ziggy", "Schnauzer moyen", 40, Easygoing, None, LongLine, "Moustaches impeccables, énergie inépuisable."),
            D("Ouzo", "Croisé border collie", 70, Easygoing, None, OffLeash, "Rassemble le groupe, même quand personne ne le demande.")),
        P("Agathe", "Girard", "En reconversion pour devenir éducatrice canine.",
            D("Iris", "Bouledogue français", 28, Easygoing, None, OnLeash, "Ronfle, éternue, et recommence."),
            D("Hopper", "Croisé terrier", 7, Easygoing, Mild, LongLine, "Chiot adopté il y a peu : tout est nouveau pour lui."),
            D("Suki", "Shih tzu", 98, Easygoing, None, OnLeash, "Reine du coussin, accepte les offrandes.")),
        P("Quentin", "Strub", "Nouveau maître d'un labrador qui ne connaît pas encore le mot « stop ».",
            D("Maverick", "Labrador", 20, Easygoing, None, OffLeash, "Jeune fou qui saute partout.")),
        P("Anaïs", "Bonnet", "Je promène Vanille avec ma fille de huit ans.",
            D("Vanille", "Golden retriever", 56, Easygoing, None, OffLeash, "Douce avec les enfants, redoutable avec les tartines.")),
        P("Damien", "Heyer", "Balades tôt le matin, avant la traite.",
            D("Bandit", "Croisé beauceron", 74, Selective, Mild, LongLine, "Une tête de voyou, un cœur d'agneau."),
            D("Gamine", "Border collie", 98, Easygoing, None, OffLeash, "Huit ans passés et toujours la première à la balle.")),
        P("Valérie", "Perrin", "Adepte des chiens calmes, des chemins plats et des pauses sur les bancs.",
            D("Lune", "Croisé épagneul", 110, Reserved, None, OnLeash, "Adoptée à sept ans, très calme."),
            D("Cachou", "Cavalier King Charles", 84, Easygoing, None, OnLeash, "Câlin professionnel, disponible à toute heure.")),
        P("Stéphane", "Schaffhauser", "Je vis à Réchésy, à la frontière du Territoire de Belfort.",
            D("Elvis", "Beagle", 66, Easygoing, None, LongLine, "Chante à la moindre sirène."),
            D("Ringo", "Croisé beagle", 54, Easygoing, None, LongLine, "Tient le rythme et suit surtout son nez.")),
        P("Elsa", "Kauffmann", "Je débute avec mon premier chien, tous les conseils sont bienvenus !",
            D("Pompon", "Bichon frisé", 8, Easygoing, None, OnLeash, "Chiot de huit mois qui découvre le monde.")),
        P("Lukas", "Walter", "Deux grands chiens, une règle : on garde ses distances et tout se passe bien.",
            D("Kaiser", "Rottweiler", 56, Selective, Strong, OnLeash, "Ne supporte pas d'être approché de face par un chien inconnu."),
            D("Ronja", "Croisé hovawart", 44, Easygoing, None, LongLine, "Grande, douce, et toujours entre son maître et la boue.")),
    ];

    public static readonly IReadOnlyList<DemoPerson> Educators =
    [
        P("Sandrine", "Gutzwiller", "Éducatrice canine diplômée, présidente du Club canin du Sundgau. Méthodes positives, cours collectifs le samedi matin.",
            D("Java", "Border collie", 62, Easygoing, None, OffLeash, "Chienne de démonstration du club.")),
        P("Marc", "Hell", "Moniteur au Club canin du Sundgau depuis quinze ans, j'accompagne surtout les chiens réactifs.",
            D("Gaston", "Berger allemand", 90, Easygoing, None, OffLeash, "Chien régulateur du club : il en a vu d'autres.")),
        P("Caroline", "Fuchs", "Éducatrice et comportementaliste à Dannemarie. Séances individuelles et balades éducatives en petit groupe.",
            D("Opale", "Berger blanc suisse", 70, Easygoing, None, OffLeash, "Montre l'exemple aux élèves, puis réclame son salaire en friandises.")),
        P("Hugo", "Lefebvre", "Éducateur canin indépendant à Altkirch : balades encadrées pour chiots et jeunes chiens, conseils sur mesure."),
        P("Pauline", "Dubois", "Monitrice au Club canin du Sundgau, je m'occupe de l'école du chiot.",
            D("Twix", "Jack Russell terrier", 50, Easygoing, None, OffLeash, "Toujours par deux : une bêtise et son encouragement."),
            D("Pétale", "Cavalier King Charles", 40, Easygoing, None, OnLeash, "Assistante de l'école du chiot, spécialiste des mamours.")),
        P("Manon", "Wagner", "Guide de cani-rando, fondatrice de Cani'Sentiers. Sorties entre Sundgau et Jura suisse toute l'année.",
            D("Yoda", "Husky sibérien", 66, Easygoing, None, OnLeash, "Petit sage, grand tireur."),
            D("Kenai", "Croisé malamute", 48, Easygoing, None, LongLine, "Dort dans la neige et trouve la maison trop chauffée.")),
        P("Antoine", "Riss", "Accompagnateur en montagne et éducateur canin, j'encadre les sorties longues de Cani'Sentiers.",
            D("Scout", "Border collie", 54, Easygoing, None, OffLeash, "Connaît le chemin mieux que la carte.")),
        P("Lucie", "Reinhard", "Éducatrice canine en cours d'installation à Hirsingue, spécialisée en éducation positive.",
            D("Noisette", "Croisé épagneul", 36, Easygoing, None, LongLine, "Le nez au ras du sol, la queue en hélicoptère.")),
        P("Jérôme", "Kempf", "Éducateur chez Éducanine de la Largue, passionné de pistage.",
            D("Tango", "Braque allemand", 44, Easygoing, None, OffLeash, "Suit une piste en dansant d'un bord à l'autre du chemin.")),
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
        P("Lucas", "Brunner", "Pas de chien à moi, mais déjà trois balles oubliées dans mes poches."),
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

    /// <summary>The 40 people with a cover photo (spec §4.5).</summary>
    public static readonly IReadOnlySet<string> Covers = new HashSet<string>
    {
        "marie-schmitt", "leonie-muller", "joseph-ehret", "julie-bernard", "christophe-wolff", "isabelle-specklin", "arthur-brand",
        "gerard-koenig", "manon-wagner", "sandrine-gutzwiller", "camille-aubry", "pierre-obrecht", "melanie-roth", "caroline-fuchs",
        "thomas-haas", "odile-bilger", "nicolas-martin", "celine-fischer", "veronique-kessler", "frederic-moreau", "nathalie-durand",
        "aurelie-hartmann", "florian-sutter", "maxime-leroy", "romain-gasser", "laura-petit", "emma-hug", "louis-fournier",
        "paul-jermann", "margaux-roux", "claire-wiederkehr", "monique-biehler", "bernard-vonarb", "agathe-girard", "anais-bonnet",
        "damien-heyer", "marc-hell", "pauline-dubois", "antoine-riss", "eugenie-walch",
    };

    /// <summary>
    /// The 22 people whose avatar is a drawing (DiceBear « Notionists », ADR 0061), as on a real network where not everyone
    /// shows their face; the other 50 expect a real photo. The value replaces the seed of the drawing (null: the demo subject),
    /// chosen by eye so that the drawing suits the person. A person who plays a bad role (reported, blocked, suspended, author of removed
    /// content or of spam) must be here: a real face is never attached to such a character.
    /// </summary>
    public static readonly IReadOnlyDictionary<string, string?> DrawnAvatars = new Dictionary<string, string?>
    {
        // Mandatory: they play a bad role.
        ["arthur-brand"] = "uzu-22", ["benoit-horny"] = "uzu-31", ["dylan-pfister"] = "uzu-17", ["joseph-ehret"] = "uzu-33",
        ["kevin-ritter"] = "uzu-49", ["mathis-weber"] = "uzu-29", ["nathalie-durand"] = "uzu-12", ["sebastien-stoecklin"] = "uzu-43",

        // The others who prefer a drawing.
        ["bernard-vonarb"] = "uzu-52", ["brigitte-faure"] = "uzu-44", ["damien-heyer"] = "uzu-47", ["ines-garnier"] = "uzu-21",
        ["jade-meyer"] = "uzu-18", ["laura-petit"] = "uzu-25", ["lucas-brunner"] = "uzu-67", ["lukas-walter"] = "uzu-68",
        ["maxime-leroy"] = "uzu-35", ["nicolas-martin"] = "uzu-56", ["patrick-lambert"] = "uzu-40", ["quentin-strub"] = "uzu-30",
        ["sophie-rousseau"] = "uzu-19", ["valerie-perrin"] = "uzu-51",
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
