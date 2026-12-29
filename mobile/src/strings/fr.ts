import type { EnumName, EnumValue } from '@/api/enums';

import { legalFr } from './legal';

/**
 * Every user-facing text of the app, in French.
 * Add new texts here, grouped by screen or feature; never hard-code them in components.
 * Placeholders use `{name}` and are filled with `format()`.
 */
export const fr = {
  app: {
    name: 'Uzu',
    tagline: 'Des balades tranquilles entre chiens, près de chez toi.',
  },
  common: {
    retry: 'Réessayer',
    loading: 'Chargement…',
    cancel: 'Annuler',
    /** The way out of a confirmation about something one has (a walk, a friend, an invitation). */
    keep: 'Garder',
    save: 'Enregistrer',
    required: 'Ce champ est obligatoire.',
    /** Right of the label line of an optional field (charter 4.10). */
    optional: 'Facultatif',
    delete: 'Supprimer',
    back: 'Retour',
    /** Close icon at the left of a form header on Android (charter 5.2). */
    close: 'Fermer',
    openSettings: 'Ouvrir les réglages',
    fieldInvalid: 'Valeur invalide : vérifie ce champ.',
    tooLong: 'Maximum {max} caractères.',
    /** Pill opening a menu of choices: what is chosen, then the current choice. */
    menuPillA11y: '{label}, {value}',
    menuPillHint: 'Ouvre la liste des choix.',
    /** A list of names (`joinNames`): « Léa, Hugo et Sam », « Léa, Hugo et 2 autres ». */
    listAnd: '{names} et {last}',
    listOthers: '{count} autre|{count} autres',
  },
  auth: {
    signInWithApple: 'Continuer avec Apple',
    signInWithGoogle: 'Continuer avec Google',
    devLoginSection: 'Connexion de test',
    devLoginHint: 'Réservée au développement : crée une session sur un compte de test.',
    devLoginButton: 'Se connecter avec un compte de test',
    devIdentifier: 'Identifiant de test',
    devDisplayName: 'Nom affiché',
    devEmail: 'E-mail',
    devEmailHint:
      'Utile seulement pour tester « Administration » : indique l’adresse d’un administrateur de l’API.',
    devDefaultIdentifier: 'dev-user-1',
    devDefaultDisplayName: 'Camille Test',
    signOut: 'Se déconnecter',
    sessionExpired: 'Ta session a expiré. Reconnecte-toi.',
    accountSuspended:
      'Ton compte a été suspendu par l’équipe Uzu : tu ne peux plus te connecter pour l’instant.',
    noMethodTitle: 'Aucune méthode de connexion disponible',
    noMethodMessage:
      'La connexion Apple et Google demande une version de développement de l’application.',
    providerFailed: 'La connexion a échoué. Réessaie.',
    legalIntro: 'En continuant, tu acceptes les ',
    legalTerms: 'conditions d’utilisation',
    legalAnd: ' et la ',
    legalPrivacy: 'politique de confidentialité',
    legalEnd: '.',
    accountDeleted: 'Ton compte a été supprimé. À bientôt peut-être !',
  },
  /** Demo build signed with a free Apple ID: it stops opening when its profile expires. */
  signingExpiry: {
    bannerMessage: 'L’application expire {when}. Pense à la réinstaller depuis ton Mac.',
    dismiss: 'Masquer',
    signInLine: 'Application utilisable jusqu’au {when}.',
    reminderTitle: 'Uzu expire demain',
    reminderBody: 'L’application expire {when}. Pense à la réinstaller depuis ton Mac.',
  },
  /** Development only (`EXPO_PUBLIC_DEV_LOGIN`): demo data on the sign-in screen. */
  demoData: {
    title: 'Données de démonstration',
    hint: 'Réservées au développement : une communauté fictive autour de Seppois-le-Haut, avec 72 comptes, des amis, des souvenirs, des demandes de garde, des discussions et des professionnels. Pour tout voir, connecte-toi comme Marie Schmitt.',
    disabled:
      'Les données de démonstration sont désactivées sur cette API (DemoData:Enabled vaut false).',
    none: 'Aucune donnée de démonstration pour l’instant.',
    present:
      '{owners} propriétaires, {educators} éducateurs, {dogs} chiens, {walks} balades dont {upcoming} à venir, {messages} messages et {photos} photos.',
    photos: 'Télécharger des photos',
    photosHint: 'Une photo différente par image. Certains membres gardent un avatar dessiné.',
    generate: 'Générer les données de démonstration',
    generating: 'Génération en cours… Avec les photos, cela peut prendre quelques minutes.',
    replaceHint:
      'Générer à nouveau remplace les données de démonstration. Ton compte de test n’est pas touché.',
    generated: 'C’est prêt : {accounts} comptes, {walks} balades et {photos} photos.',
    photosFailed:
      '{count} photo n’a pas pu être téléchargée.|{count} photos n’ont pas pu être téléchargées.',
    delete: 'Supprimer les données de démonstration',
    deleteConfirmTitle: 'Supprimer les données de démonstration ?',
    deleteConfirmMessage:
      'Les comptes de démonstration et tout ce qui leur appartient seront supprimés : chiens, balades, amis, souvenirs et photos, demandes de garde, discussions, pages de professionnels. Ton compte de test n’est pas touché.',
    deleted: 'Données de démonstration supprimées.',
    signInAs: 'Se connecter comme…',
    accountCount: '{count} compte de démonstration|{count} comptes de démonstration',
    search: 'Rechercher un compte',
    searchPlaceholder: 'Nom, chien ou organisation',
    noMatch: 'Aucun compte ne correspond à cette recherche.',
    educator: 'Éducateur',
    noDog: 'Sans chien',
    signInAsA11y: 'Se connecter comme {name}',
    signInAsTaggedA11y: 'Se connecter comme {name}, {tag}',
  },
  tabs: {
    /** The first tab (file `index`): the map of everything (ADR 0054, 0055). */
    discover: 'Carte',
    feed: 'Fil',
    /** The fourth tab (file `inbox`): walk discussions, private and care conversations (ADR 0055). */
    inbox: 'Discussions',
    /** Read with the tab's badge. */
    inboxUnreadA11y: 'Discussions, {count} message non lu|Discussions, {count} messages non lus',
    profile: 'Profil',
    /** Said after a tab's name: where it sits in the bar (« Carte, 1 sur 4 »). */
    position: '{label}, {index} sur {count}',
    /** Name of the tab bar for screen readers. */
    listA11y: 'Onglets',
  },
  discover: {
    title: 'Carte',
    mapLabel: 'Carte des balades et des lieux proches',
    searching: 'Recherche…',
    locationDenied:
      'Position non disponible : la carte affiche une zone par défaut. Déplace-la pour chercher ailleurs.',
    period: 'Période',
    periodToday: 'Aujourd’hui',
    periodWeek: '7 jours',
    periodAll: 'Toutes les dates',
    sizeAll: 'Tous les gabarits',
    emptyTitle: 'Aucune balade dans cette zone',
    emptyMessage:
      'Déplace la carte ou dézoome pour chercher ailleurs : la liste suit la zone visible. Tu peux aussi organiser ta propre balade.',
    emptyAction: 'Proposer une balade',
    resultCount: '{count} balade|{count} balades',
    /** After the number, in the count line of the map's panel (the number is drawn apart, big). */
    resultCountLabel: 'balade à flairer autour de toi|balades à flairer autour de toi',
    /** Caption of the map's panel when the area holds no walk. */
    noWalkCount: 'Aucune balade',
    /** The search stopped at its maximum: the list is partial. */
    zoneCountPartial: '{count} balades affichées : zoome pour affiner',
    resultCountPartial: '{count} balades affichées : choisis une distance plus courte pour affiner',
    /** The refresh failed (server unreachable) while earlier walks are still shown. */
    staleNotice: 'Impossible d’actualiser : ces balades datent de {time}.',
    radius: 'Distance',
    radiusOption: '{km} km',
    listLocationDenied:
      'Position non disponible : la liste montre les balades autour d’un point par défaut. Ouvre la carte pour chercher ailleurs.',
    listEmptyTitle: 'Aucune balade à cette distance',
    listEmptyMessage: 'Choisis une distance plus grande, ou organise ta propre balade.',
    showMap: 'Carte',
    showMapA11y: 'Afficher la carte des balades',
    showList: 'Liste',
    showListA11y: 'Revenir à la liste des balades',
    mapEmpty: 'Aucune balade dans cette zone. Dézoome ou déplace la carte.',
    mapHint: 'Touche un repère pour voir la balade.',
    closeWalkA11y: 'Fermer la balade sélectionnée',
    panelShowList: 'Voir la liste',
    panelExpand: 'Agrandir la liste',
    panelShowMap: 'Voir la carte',
    panelA11yHint: 'Change la hauteur du panneau des balades.',
    locate: 'Recentrer sur ma position',
  },
  /** The « + » menu: what a person can create (walk, care request, souvenir). */
  /** The round « + » at the right of the tab bar and its « Créer » sheet (ADR 0058, 0068). */
  create: {
    title: 'Créer',
    walk: 'Proposer une balade',
    walkSubtitle: 'Date, lieu, chiens bienvenus',
    care: 'Demander une garde',
    careSubtitle: 'Promenade, journée ou nuit',
    souvenir: 'Publier un souvenir',
    souvenirSubtitle: 'Photos et quelques mots',
    dog: 'Ajouter un chien',
    dogSubtitle: 'Sa fiche et ses photos',
    organization: 'Créer une organisation',
    organizationSubtitle: 'Pension, éducateur, club…',
  },
  /** The « Filtres » pill and sheet of the « Carte » tab: one section per kind that has filters. */
  filters: {
    pill: 'Filtres',
    /** The pill when filters differ from their default: « Filtres, 2 actifs ». */
    pillActiveA11y: 'Filtres, {count} actif|Filtres, {count} actifs',
    pillHint: 'Ouvre la liste des filtres.',
    title: 'Filtres',
    reset: 'Réinitialiser',
    /** General section: applies to several kinds. */
    dogTitle: 'Mon chien',
    dogHint: 'S’applique aux balades et aux gardiens.',
    sizeLabel: 'Gabarit de mon chien',
    walksTitle: 'Balades',
    walksHiddenNote:
      'Les balades sont masquées pour le moment : allume « Balades » pour voir l’effet de ce filtre.',
    /** Section « Gardes »: the kind of care, for carers and care requests. */
    careTitle: 'Gardes',
    careHint: 'S’applique aux gardiens et aux demandes de garde.',
    careKindLabel: 'Type de garde',
    scopeHint: 'Un filtre ne s’applique qu’à son type. Les autres repères restent affichés.',
    showResults: 'Voir {count} résultat|Voir {count} résultats',
    showResultsPending: 'Voir les résultats',
  },
  /** The map of everything on the first tab: chips, markers and their card (spec V2 §4.14, ADR 0054). */
  map: {
    yourPosition: 'Ta position',
    filtersA11y: 'Ce que la carte montre',
    all: 'Tout',
    walks: 'Balades',
    carers: 'Gardiens',
    business: 'Pensions et pros',
    clubs: 'Clubs et éducateurs',
    requests: 'Demandes',
    /** What a marker is, on its card. */
    kindWalk: 'Balade',
    kindCarer: 'Membre disponible pour garder',
    kindKennel: 'Pension',
    kindProfessional: 'Professionnel',
    kindClub: 'Club ou éducateur',
    kindCareRequest: 'Demande de garde',
    /** The short names of a kind, in the kicker of the first result and under a compact row's title. */
    kindCarerShort: 'Gardien',
    kindClubShort: 'Club',
    kindCareRequestShort: 'Demande',
    openWalk: 'Voir la balade',
    openProfile: 'Voir son profil',
    openShowcase: 'Voir la page',
    openRequest: 'Voir la demande',
    approximate: 'Zone approximative, l’adresse reste privée.',
    distanceApprox: 'à environ {distance}',
    selected: 'Sélectionné sur la carte',
    closeA11y: 'Fermer la fiche sélectionnée',
    resultCount: '{count} résultat|{count} résultats',
    /** After the number, in the count line of the map's panel (the number is drawn apart, big). */
    resultCountLabel: 'résultat à flairer autour de toi|résultats à flairer autour de toi',
    /** Caption of the map's panel when the area holds nothing. */
    noResultCount: 'Aucun résultat',
    emptyTitle: 'Rien dans cette zone',
    emptyMessage: 'Déplace la carte, dézoome ou choisis « Tout » pour voir plus de choses.',
    listEmptyTitle: 'Rien à cette distance',
    listEmptyMessage: 'Choisis une distance plus grande, ou « Tout » pour voir plus de choses.',
    mapEmpty: 'Rien dans cette zone. Dézoome, déplace la carte ou choisis « Tout ».',
    mapHint: 'Touche un repère pour voir ce que c’est.',
    loading: 'Recherche…',
    /** `GET /places` failed: walks stay usable. */
    placesError: 'Les gardiens, pros, clubs et demandes n’ont pas pu être chargés.',
  },
  /** The search field of the map's panel and the full-screen search (spec V2 §4.17, ADR 0054). */
  search: {
    placeholder: 'Rechercher sur Uzu',
    fieldHint: 'Cherche un professionnel, une personne, un lieu ou une catégorie.',
    inputLabel: 'Rechercher sur Uzu',
    clear: 'Effacer la recherche',
    cancel: 'Annuler',
    cancelHint: 'Efface le texte et ferme la recherche.',
    categories: 'Catégories',
    categoryHint: 'Ferme la recherche et affiche seulement cette catégorie.',
    categoryKennels: 'Pensions',
    categoryEducators: 'Éducateurs',
    categoryClubs: 'Clubs',
    categoryCarers: 'Gardiens',
    categoryWalks: 'Balades',
    professionals: 'Professionnels',
    people: 'Personnes',
    places: 'Lieux',
    friend: 'Ami',
    mutualFriends: '{count} ami en commun|{count} amis en commun',
    withDogs: 'avec {dogs}',
    placeHint: 'Ferme la recherche et centre la carte sur ce lieu.',
    noResultsTitle: 'Aucun résultat pour « {query} »',
    noResultsMessage:
      'Vérifie l’orthographe, ou essaie le nom d’une ville, d’un chien ou d’une pension.',
    loading: 'Recherche en cours',
  },
  /** Setting « Affichage des balades » of the profile. */
  discoverLayout: {
    title: 'Affichage des balades',
    panel: 'Carte et panneau',
    list: 'Liste',
  },
  /** The « Balades » segment of the Agenda tab. */
  myWalks: {
    role: 'Rôle',
    when: 'Période',
    organized: 'Organisées',
    joined: 'Inscrit',
    upcoming: 'À venir',
    past: 'Passées',
    emptyOrganizedTitle: 'Aucune balade organisée',
    emptyOrganizedMessage: 'Propose une balade : les autres pourront y inscrire leur chien.',
    emptyJoinedTitle: 'Aucune inscription',
    emptyJoinedMessage:
      'Trouve une balade près de chez toi et inscris-y un chien : le tien, ou celui que tu gardes.',
    emptyPastTitle: 'Aucune balade passée',
    emptyPastMessage: 'Tes balades terminées apparaîtront ici.',
    findWalk: 'Trouver une balade',
    createWalk: 'Proposer une balade',
  },
  /** « Agenda » tab: my walks, my cares and my open requests, in one dated list (task 54). */
  agenda: {
    title: 'Agenda',
    /** The calendar button at the top right of the tabs, opening the Agenda. */
    buttonA11y: 'Agenda',
    /** Read when a walk or a care starts within the next 24 hours (the button's dot). */
    soonA11y: 'Agenda, une sortie dans les prochaines 24 heures',
    segment: 'Afficher',
    all: 'Tout',
    walks: 'Balades',
    cares: 'Gardes',
    careRole: 'Rôle dans la garde',
    askCare: 'Demander une garde',
    emptyAllTitle: 'Rien de prévu pour l’instant',
    emptyAllMessage:
      'Tes balades, tes gardes et tes demandes en cours apparaîtront ici, jour par jour.',
    emptyPastTitle: 'Rien dans le passé',
    emptyPastMessage: 'Tes balades et tes gardes terminées apparaîtront ici.',
    emptyOwnerTitle: 'Aucune demande de garde',
    emptyOwnerMessage:
      'Besoin d’un coup de main pour ton chien ? Demande à un ami, ou publie ta demande dans le fil.',
    /** « Mes demandes » for a member who has no dog to entrust: nothing to ask, nothing to suggest. */
    emptyOwnerNoDogMessage:
      'Les demandes de garde pour tes chiens apparaîtront ici. Tu n’as pas de chien à confier pour l’instant.',
    emptyCarerTitle: 'Aucune garde prévue',
    emptyCarerMessage:
      'Quand quelqu’un te demande un coup de main, ou que tu proposes ton aide, tu le retrouves ici.',
    seeFeed: 'Voir le fil',
    partialError: 'Une partie de ton agenda n’a pas pu être chargée.',
    /** Row opening the « Calendrier » screen, and its status line once the feed is on. */
    addToCalendar: 'Ajouter à mon calendrier',
    calendarSynced: 'Synchronisé avec ton calendrier',
  },
  /** Calendar subscription: the personal feed of the Agenda (ADR 0059, spec V2 §4.18). */
  calendarSync: {
    title: 'Calendrier',
    intro:
      'Retrouve dans le calendrier de ton téléphone les balades que tu organises ou que tu as rejointes, et tes gardes.',
    points: [
      'Ton calendrier se met à jour tout seul, en général dans l’heure : c’est lui qui décide du rythme.',
      'Une balade annulée disparaît toute seule du calendrier.',
      'Chaque événement a un rappel une heure avant et un lien pour revenir dans Uzu.',
    ],
    /** Main action on iOS: hands the `webcal://` address to the system. */
    subscribeApple: 'S’abonner dans Calendrier',
    subscribeAppleHint: 'Active la synchronisation, puis ouvre Calendrier pour confirmer.',
    /** Main action on Android, second action on iOS. */
    addGoogle: 'Ajouter à Google Agenda',
    addGoogleHint: 'Active la synchronisation, puis ouvre Google Agenda dans ton navigateur.',
    share: 'Partager le lien',
    shareHint: 'Active la synchronisation, puis ouvre le menu de partage avec ton lien personnel.',
    privacyTitle: 'Ce lien est personnel',
    privacyNote:
      'Quiconque a ce lien peut lire ton agenda. Ne le partage qu’avec des personnes de confiance, et réinitialise-le à tout moment si tu as un doute.',
    enabledSince: 'Synchronisation activée le {date}.',
    reset: 'Réinitialiser le lien',
    resetHint: 'Remplace ton lien par un nouveau et arrête l’ancien.',
    resetConfirmTitle: 'Réinitialiser le lien ?',
    resetConfirmMessage:
      'Les calendriers déjà abonnés ne se mettront plus à jour : tu devras t’abonner de nouveau avec le nouveau lien.',
    resetConfirm: 'Réinitialiser',
    stop: 'Arrêter la synchronisation',
    stopHint: 'Arrête le lien : ton agenda n’est plus envoyé aux calendriers abonnés.',
    stopConfirmTitle: 'Arrêter la synchronisation ?',
    stopConfirmMessage:
      'Tes événements disparaîtront du calendrier à sa prochaine mise à jour. Tu pourras aussi supprimer l’abonnement dans l’application Calendrier.',
    stopConfirm: 'Arrêter',
    openFailed:
      'Impossible d’ouvrir ton calendrier. Utilise « Partager le lien » pour l’envoyer vers l’application de ton choix.',
    shareFailed: 'Impossible d’ouvrir le partage. Réessaie dans un instant.',
  },
  /** Care requests, applications and cares (spec V2 §4.11, ADR 0053). */
  care: {
    // Disclaimer, accepted once and remembered on the device (spec V2 §4.11).
    disclaimerTitle: 'Avant de commencer',
    disclaimer:
      'Uzu met en relation des membres qui s’entraident pour garder leurs chiens, gratuitement. Uzu ne vérifie pas les personnes et ne garantit pas les gardes : prends le temps de faire connaissance, de préférence en balade, avant de confier ton chien ou de garder celui de quelqu’un. Une adresse ne se donne que dans la discussion avec la personne, une fois la garde confirmée.',
    disclaimerAccept: 'J’ai compris',
    /** Header of a care until its kind is read. */
    detailTitle: 'Garde',
    notFoundTitle: 'Garde introuvable',
    requestNotFoundTitle: 'Demande introuvable',
    // Form « Un coup de main pour… »
    newTitle: 'Demande de garde',
    formTitle: 'Un coup de main pour {names}',
    formTitleNoDog: 'Un coup de main pour ton chien',
    dogs: 'Pour quel chien ?',
    dogsHint: 'Jusqu’à 5 chiens dont tu es propriétaire ou copropriétaire.',
    dogsRequired: 'Choisis au moins un chien.',
    dogsTooMany: 'Choisis 5 chiens au maximum.',
    noOwnedDogTitle: 'Aucun chien à confier',
    noOwnedDogMessage:
      'Seuls le propriétaire et les copropriétaires d’un chien peuvent demander une garde pour lui.',
    kindTitle: 'De quoi as-tu besoin ?',
    kindWalkHint: 'Une sortie d’une heure environ',
    kindDayHint: 'Quelques heures, sans nuit',
    kindNightsHint: 'Un week-end, des vacances',
    whenTitle: 'Quand',
    startsAt: 'Début',
    endsAt: 'Fin',
    pickDate: 'Choisir le jour',
    pickTime: 'Choisir l’heure',
    pickEndDate: 'Choisir le jour de fin',
    pickEndTime: 'Choisir l’heure de fin',
    duration: 'Durée',
    walkDurationHint: '3 h au maximum.',
    dayDurationHint: '14 h au maximum, le même jour.',
    nightsCount: '{count} nuit|{count} nuits',
    nightsHint: 'De 1 à 30 nuits.',
    /** « Tous les jeudis »: `{day}` is the lower-case day of the start. */
    repeat: 'Tous les {day}s',
    repeatHint: 'La même demande revient chaque semaine, au même horaire.',
    repeatUntil: 'Jusqu’au',
    repeatUntilPick: 'Choisir une date de fin',
    repeatUntilClear: 'Sans date de fin',
    whereTitle: 'Où',
    placeWalk: 'Départ de chez moi',
    placeOwnerHome: 'Chez moi',
    placeCarerHome: 'Chez la personne',
    placeWalkOnly: 'Une promenade part toujours de chez toi.',
    addressNote:
      'Ton adresse n’apparaît jamais dans la demande : tu la donneras à la personne dans la discussion, une fois la garde confirmée.',
    whoTitle: 'À qui',
    whoHint: 'Une personne parmi tes amis et tes compagnons de balade, et/ou tout le fil.',
    nobody: 'Personne en particulier',
    whoEmpty:
      'Tu n’as pas encore d’amis ni de compagnons de balade : publie ta demande dans le fil.',
    sharedWalks: '{count} balade ensemble|{count} balades ensemble',
    friend: 'Ami',
    publish: 'Publier dans le fil',
    publishHint:
      'Les membres autour de {area} la verront dans le fil et sur la carte, avec ta commune et un repère placé au hasard dans ta zone, jamais ton adresse.',
    publishNeedsArea:
      'Pour publier ta demande, indique d’abord où tu habites, à peu près : les autres verront ta commune et un repère placé au hasard dans ta zone, jamais ton adresse.',
    openHomeArea: 'Ma zone',
    audienceRequired: 'Choisis une personne, ou publie ta demande dans le fil.',
    note: 'Un mot',
    noteHint: 'Ses habitudes, ce qu’il faut savoir, ce que tu attends.',
    send: 'Envoyer la demande',
    sendNeedsKind: 'Choisis d’abord de quoi tu as besoin.',
    noteSection: 'Pour finir',
    // Period errors (the API stays the judge: care.invalid_period).
    startInPast: 'Choisis un début dans le futur.',
    startTooFar: 'Une garde se demande au plus 6 mois à l’avance.',
    endBeforeStart: 'La fin doit être après le début.',
    walkTooLong: 'Une promenade dure 3 h au maximum.',
    daySameDate: 'Une garde à la journée se termine le jour même.',
    dayTooLong: 'Une garde à la journée dure 14 h au maximum.',
    nightsRange: 'Une garde avec nuits dure de 1 à 30 nuits.',
    repeatTooLong: 'Une demande répétée chaque semaine dure moins de 7 jours.',
    repeatUntilBeforeStart: 'La date de fin de la répétition doit être après le début.',
    // Request screen
    period: '{start} → {end}',
    periodSameDay: '{day}, {start} → {end}',
    repeatsWeekly: 'Chaque semaine',
    repeatsWeeklyUntil: 'Chaque semaine, jusqu’au {date}',
    seriesStopped: 'Répétition arrêtée',
    areaLabel: 'Vers {area}',
    by: 'Demandé par {name}',
    byMe: 'Ta demande',
    targetLine: 'Demandé à {name}',
    /** Fact cells of a request or a care. */
    factPlace: 'Lieu',
    factArea: 'Zone',
    factRepeat: 'Répétition',
    /** Accessible names of the « … » menu of a request and of a care. */
    requestActionsA11y: 'Actions pour cette demande',
    careActionsA11y: 'Actions pour cette garde',
    published: 'Publiée dans le fil',
    noteTitle: 'Son mot',
    dogsTitle: 'Les chiens',
    deletedUser: 'Compte supprimé',
    // Creator's view: candidates
    candidatesTitle: 'Candidats',
    candidatesEmpty: 'Personne ne s’est encore proposé. Tu seras prévenu à chaque candidature.',
    walksTogether: '{count} balade ensemble|{count} balades ensemble',
    walksTogetherNone: 'Pas encore de balade ensemble',
    garden: 'Jardin clos',
    otherAnimals: 'Autres animaux : {animals}',
    walkFirst: 'Faites d’abord connaissance en balade.',
    proposeWalk: 'Proposer une balade',
    accept: 'Confirmer avec {name}',
    acceptTitle: 'Confirmer la garde avec {name} ?',
    acceptMessage: '{name} sera prévenu, et les autres candidatures seront refusées.',
    decline: 'Refuser',
    declineTitle: 'Refuser la candidature de {name} ?',
    declineMessage: '{name} sera prévenu.',
    invitedWaiting: 'Invitation envoyée, en attente de sa réponse',
    applicationStatus: '{origin} · {status}',
    cancelRequest: 'Annuler la demande',
    cancelRequestTitle: 'Annuler cette demande ?',
    cancelRequestMessage:
      'Les candidats, et la personne qui devait garder {names}, seront prévenus.',
    keep: 'Ne pas annuler',
    stopSeries: 'Arrêter la répétition',
    stopSeriesTitle: 'Arrêter la répétition ?',
    stopSeriesMessage: 'La prochaine garde prévue reste en place ; aucune autre ne sera créée.',
    stopSeriesConfirm: 'Arrêter la répétition',
    seeCare: 'Voir la garde',
    seeRequest: 'Voir la demande',
    // Someone else's view: apply, withdraw, answer an invitation
    helpMessage: 'Un message',
    helpMessageHint: 'Présente-toi en quelques mots.',
    help: 'Proposer mon aide',
    myApplication: 'Ta candidature : {status}',
    myInvitation: '{name} te demande ce coup de main.',
    acceptInvitation: 'Accepter',
    acceptInvitationTitle: 'Accepter cette garde ?',
    acceptInvitationMessage: '{name} sera prévenu : la garde sera confirmée.',
    declineInvitation: 'Refuser',
    declineInvitationTitle: 'Refuser cette demande ?',
    withdraw: 'Retirer ma candidature',
    withdrawTitle: 'Retirer ta candidature ?',
    withdrawMessage: 'Tu ne pourras pas te proposer de nouveau pour cette demande.',
    withdrawConfirm: 'Retirer',
    notOpen: 'Cette demande n’attend plus de réponse.',
    addressLater:
      'L’adresse n’apparaît jamais ici : elle s’échange dans la discussion, une fois la garde confirmée.',
    // Care screen
    statusUpcoming: 'À venir',
    statusOngoing: 'En cours',
    carerLine: 'Gardé par {name}',
    carerMe: 'C’est toi qui gardes',
    ownerLine: 'Demandé par {name}',
    cancelledBy: 'Annulée par {name}',
    cancelReason: 'Motif : {reason}',
    cancelCare: 'Annuler la garde',
    cancelReasonLabel: 'Un mot pour expliquer',
    cancelConfirm: 'Confirmer l’annulation',
    cancelCareMessage: '{name} sera prévenu.',
    cancelCareMessageOthers: 'Les autres humains de la garde seront prévenus.',
    // Agenda and feed cards
    cardTitle: '{kind} · {names}',
    withCarer: 'Avec {name}',
    forOwner: 'Pour {name}',
    openRequest: 'Demande en cours',
    applicationSent: 'Candidature envoyée',
    invitedCard: 'On te demande un coup de main',
    feedKicker: 'Demande de garde',
    feedTitleWalk: '{name} cherche une promenade',
    feedTitleCare: '{name} cherche une garde',
    feedWalksTogether:
      'Vous avez fait {count} balade ensemble|Vous avez fait {count} balades ensemble',
    // Dog page
    inCareAt: 'En garde chez {name} jusqu’au {date}',
    inCareWithMe: 'Tu gardes {dog} jusqu’au {date}',
    askCare: 'Demander une garde',
  },
  /** Care journal (spec V2 §4.11): the souvenirs linked to a care, as the news the carer gives. */
  careJournal: {
    title: 'Carnet de garde',
    add: 'Ajouter une nouvelle',
    addA11y: 'Ajouter une nouvelle au carnet de garde',
    emptyCarer: 'Donne des nouvelles de {dogs} : une photo et quelques mots suffisent.',
    emptyOwner: 'Pas encore de nouvelles. {name} pourra en publier pendant la garde.',
    emptyOwnerNoName: 'Pas encore de nouvelles. Le gardien pourra en publier pendant la garde.',
    seeAll: 'Voir tout le carnet',
    loadMore: 'Voir plus de nouvelles',
    loadFailed: 'Le carnet de garde n’a pas pu être chargé.',
    /** Composer opened from a care. */
    composerTitle: 'Nouvelle de garde',
    composerNote:
      'Cette nouvelle rejoint le carnet de la garde : le gardien et les humains des chiens la voient, quelle que soit la visibilité choisie ci-dessous.',
    careLoading: 'Chargement de la garde…',
    careFailed:
      'La garde n’a pas pu être chargée : les chiens ne sont pas présélectionnés, choisis-les toi-même.',
  },
  /** Reviews after a care (spec V2 §4.12): double blind, published when both wrote or at the deadline. */
  review: {
    listTitle: 'Avis',
    // Prompt, on the request and the care
    promptTitle: 'Laisse un avis',
    promptMessage: 'Comment s’est passée la garde avec {name} ? Ton avis aide les autres membres.',
    promptMessageNoName: 'Comment s’est passée la garde ? Ton avis aide les autres membres.',
    promptDeadline: 'Tu as jusqu’au {date} pour le laisser.',
    leave: 'Laisser un avis',
    myReviewTitle: 'Ton avis',
    /** The review is written, the other person has not written theirs yet. */
    pending: 'Ton avis sera publié quand {name} aura donné le sien, ou le {date}.',
    published: 'Ton avis est publié.',
    // Form
    formTitle: 'Ton avis sur {name}',
    formTitleNoName: 'Ton avis sur cette garde',
    ratingLabel: 'Ta note',
    ratingHint: 'De 1 à 5 pattes.',
    /** Accessible name of one value of the rating. */
    ratingOption: '{value} sur 5',
    ratingRequired: 'Choisis une note de 1 à 5.',
    textLabel: 'Ton avis',
    textHint: 'Reste factuel et bienveillant.',
    textLength: 'Entre {min} et {max} caractères.',
    explanation:
      'Ton avis sera publié quand vous aurez tous les deux écrit le vôtre, ou le {date} au plus tard. Avant, personne ne voit l’avis de l’autre.',
    submit: 'Publier mon avis',
    doneTitle: 'Merci pour ton avis',
    done: 'Terminer',
    // When no review can be left
    unavailableTitle: 'Pas d’avis possible',
    unavailableNotOpen:
      'Tu pourras laisser un avis dès qu’une garde de cette demande sera terminée.',
    unavailableDone: 'Tu as déjà laissé ton avis sur cette demande.',
    unavailableClosed: 'Le délai de 14 jours est dépassé : tu ne peux plus laisser d’avis.',
    // List and figure
    /** « 12 avis » (the singular is used for 0 and 1). */
    count: '{count} avis|{count} avis',
    summaryA11y: '{count} avis, moyenne {average} sur 5',
    figureOpenA11y: 'Voir les avis sur {name}',
    aboutPerson: 'Avis sur {name}',
    aboutMe: 'Avis sur toi',
    emptyTitle: 'Aucun avis pour l’instant',
    emptyMine: 'Les avis laissés après tes gardes apparaîtront ici.',
    emptyOther: 'Les avis laissés après ses gardes apparaîtront ici.',
    loadMore: 'Voir plus d’avis',
    notFoundTitle: 'Ces avis ne sont pas disponibles',
    // Row
    deletedAuthor: 'Compte supprimé',
    authorA11y: 'Voir le profil de {name}',
    ratingA11y: 'Note : {value} sur 5',
    report: 'Signaler',
    reportA11y: 'Signaler l’avis de {name}',
    /** `{name}` of a report whose author deleted their account. */
    reportDeletedAuthor: 'un compte supprimé',
  },
  walk: {
    detailTitle: 'Balade',
    /** Title of the walk screens when the walk does not exist (404). */
    notFoundTitle: 'Balade introuvable',
    newTitle: 'Nouvelle balade',
    editTitle: 'Modifier la balade',
    when: '{day} à {time}',
    duration: 'Durée',
    places: '{taken}/{max} chiens',
    /** Sticker of the walk selected on the map (the fawn block). */
    placesLeft: '{count} place restante|{count} places restantes',
    /** The places left of a walk in a compact row, said short and drawn in the fawn. */
    placesCount: '{count} place|{count} places',
    placesA11y: '{count} chien inscrit sur {max}|{count} chiens inscrits sur {max}',
    full: 'Complet',
    approval: 'Sur approbation',
    professional: 'Pro',
    blockedParticipant: 'Participant bloqué',
    blockedParticipantA11y: 'Une personne que tu as bloquée participe à cette balade',
    blockedWarning: 'Tu as bloqué une personne qui organise cette balade ou qui y participe.',
    /** Banner of the walk page when an accepted dog is of category 1 or 2. */
    legalBanner:
      'Un chien de catégorie 1 ou 2 participe à cette balade : laisse et muselière obligatoires pour lui.',
    /** Under the dogs I may register, when one of the chosen dogs is of category 1 or 2. */
    legalRegisterReminder: 'Pour un chien de catégorie 1 ou 2 : laisse et muselière obligatoires.',
    cancelled: 'Annulée',
    selected: 'Sélectionnée sur la carte',
    pending: 'En attente',
    registered: 'Inscrit',
    sizes: 'Gabarits admis',
    /** Label of the cell of the facts grid (the form keeps « Gabarits admis »). */
    factSizes: 'Gabarits',
    leash: 'Laisse',
    /** Value of the « Laisse » cell of the facts: the label already says « Laisse ». */
    leashFact: { LeashRequired: 'Obligatoire', OffLeashAllowed: 'Facultative' },
    access: 'Accès',
    rules: 'Règles',
    noRules: 'Pas de règle particulière.',
    description: 'Description',
    noDescription: 'Pas de description.',
    meetingPoint: 'Point de rendez-vous',
    /** Button of the « Rendez-vous » block: opens the device's maps app. */
    directions: 'Itinéraire',
    meetingPointKicker: 'Rendez-vous',
    openInMapsFailed: 'Impossible d’ouvrir une application de cartes sur cet appareil.',
    /** Round buttons floating over the map of the walk. */
    backA11y: 'Retour',
    moreA11y: 'Plus d’actions',
    organizer: 'Organisée par',
    organizerA11y: 'Voir le profil de {name}',
    organizerDeleted: 'Compte supprimé',
    organizationOf: 'Organisation',
    organizationA11y: 'Voir la page de l’organisation {name}',
    participants: 'Participants',
    noParticipants: 'Aucun chien inscrit pour l’instant.',
    /** A member row: « Toi » in place of my name. */
    you: 'Toi',
    participantActionsA11y: 'Actions pour {dog}',
    /** A member row, the person first (mock-ups « Balade, inscrit »): « avec Filou · Moyen ». */
    withDog: 'avec {dog} · {size}',
    withDogNoSize: 'avec {dog}',
    memberA11y: '{name}, avec {dog}, {size}',
    memberInCareA11y: '{name}, avec {dog}, {size}, en garde',
    viewName: 'Voir {name}',
    removeFromWalk: 'Retirer de la balade',
    cancelledBanner: 'Cette balade est annulée.',
    pastBanner: 'Cette balade est terminée.',
    startedBanner: 'Cette balade a commencé : les inscriptions sont closes.',
    distance: 'à {distance}',
    // Registration
    registerIdle: 'Inscrire',
    registerOne: 'Inscrire {name}',
    registerButton: 'Inscrire {count} chien|Inscrire {count} chiens',
    registerPick: 'Choisis au moins un chien',
    /** Reason of the disabled button when none of my dogs can be registered (already in, or size not allowed). */
    registerNone: 'Tes chiens sont déjà inscrits ou ne peuvent pas venir.',
    sizeNotAllowed: 'Gabarit non admis ({size})',
    alreadyRegistered: 'Déjà inscrit',
    alreadyPending: 'Demande en attente',
    /** My dog, registered by another of its owners. */
    alreadyRegisteredBy: 'Déjà inscrit par {name}',
    alreadyPendingBy: 'Demande envoyée par {name}',
    /** No dog I may register (a member without a dog, or whose carer link or care does not cover this walk). */
    noDogTitle: 'Tu n’as pas de chien à inscrire',
    noDogMessage:
      'On vient à une balade avec un chien dont on est propriétaire ou gardien régulier, ou qu’on garde pendant une garde. Un propriétaire peut t’inviter comme gardien régulier ou te confier son chien : tu pourras alors l’inscrire ici.',
    addDog: 'Ajouter mon chien',
    openCarerProfile: 'Je peux garder des chiens',
    fullHint: 'La balade est complète : il n’y a plus de place.',
    /** At rest under a registration: the happy mascot and the date (charter 6.2). */
    registeredLine: 'Tu y es ! On se retrouve {day} à {time}.',
    registeredApproval: 'Demande envoyée : en attente de validation par l’organisateur.',
    /** The tonal button of the docked bar once I have a registration (#81): its menu cancels. */
    editRegistration: 'Modifier mon inscription',
    /** An option of that menu: short, so that it holds on one line of the menu. */
    cancelRegistrationOf: 'Désinscrire {name}',
    cancelRegistration: 'Annuler l’inscription',
    cancelRegistrationTitle: 'Annuler l’inscription de {name} ?',
    cancelRegistrationMessage: 'Sa place sera libérée.',
    /** Cancelling a registration another owner of my dog made: they are told. */
    cancelRegistrationOfOtherMessage: 'Sa place sera libérée. {name} sera prévenu.',
    deletedDog: 'Chien supprimé',
    membersOnlyTitle: 'Balade réservée aux membres',
    membersOnlyMessage:
      'Seuls les membres de son organisation peuvent y inscrire leur chien. Demande à la rejoindre pour pouvoir t’inscrire.',
    membersOnlyAction: 'Voir l’organisation',
    /** Organizer accepting a request whose author has left the organisation of a members-only walk. */
    acceptNotMember:
      'Cette personne ne fait plus partie de l’organisation : sa demande ne peut pas être acceptée.',
    organizeFor: 'Organiser pour',
    organizeForHint: 'Une balade d’organisation est marquée « Pro » et réservée à ses membres.',
    organizeForMe: 'Moi',
    // Organizer
    pendingCount: '{count} demande à valider|{count} demandes à valider',
    acceptA11y: 'Accepter {dog} de {owner}',
    declineA11y: 'Refuser {dog} de {owner}',
    remove: 'Retirer',
    removeTitle: 'Retirer {dog} de la balade ?',
    removeMessage: '{owner} verra son inscription refusée.',
    editWalk: 'Modifier la balade',
    cancelWalk: 'Annuler la balade',
    cancelWalkTitle: 'Annuler cette balade ?',
    cancelWalkMessage:
      'Les personnes inscrites la verront comme annulée. Cette action est définitive.',
    cancelWalkConfirm: 'Annuler la balade',
    notOrganizer: 'Seul l’organisateur peut modifier cette balade.',
    notEditable: 'Cette balade ne peut plus être modifiée : elle est annulée ou a commencé.',
    // Form
    title: 'Titre',
    titleHint: 'Par exemple : Tour du lac tranquille.',
    descriptionHint: 'Le parcours, le rythme, ce qu’il faut savoir',
    /** Sticker and empty title of the preview block of the walk form. */
    previewKicker: 'Aperçu',
    previewTitleEmpty: 'Ta balade',
    sectionWalk: 'La balade',
    sectionDogs: 'Chiens et règles',
    startsAt: 'Date et heure',
    pickDate: 'Choisir la date',
    pickTime: 'Choisir l’heure',
    pickDuration: 'Choisir la durée',
    startsAtPast: 'La balade doit commencer dans le futur.',
    startsAtTooFar: 'La balade ne peut pas commencer dans plus d’un an.',
    meetingPointHint: 'Touche la carte ou fais glisser le repère pour placer le rendez-vous.',
    meetingPointMap: 'Carte du point de rendez-vous',
    /** The small map of the form: it opens the full map where the pin is placed. */
    meetingPointPreview: 'Carte du point de rendez-vous, touche pour déplacer le repère',
    /** Button that closes the full map where the pin was placed. */
    meetingPointDone: 'Terminer',
    meetingPointRequired:
      'Place le repère sur le point de rendez-vous : touche la carte ou fais glisser le repère.',
    meetingPointNoLocation:
      'Position non disponible : la carte affiche une zone par défaut, ce n’est pas ton rendez-vous. Place le repère à la main avant de créer la balade.',
    locationLabel: 'Repère du rendez-vous',
    locationLabelHint: 'Par exemple : devant l’entrée du parc, côté fontaine.',
    maxDogs: 'Nombre maximum de chiens',
    rulesHint: 'Règles supplémentaires',
    sizesRequired: 'Choisis au moins un gabarit.',
    stepperDecrease: 'Diminuer {label}',
    stepperIncrease: 'Augmenter {label}',
    durationRange: 'Entre {min} et {max}.',
    countRange: 'Entre {min} et {max}.',
    titleLength: 'Entre {min} et {max} caractères.',
    create: 'Créer la balade',
    // Weekly series
    weekly: 'Chaque semaine',
    repeatWeekly: 'Répéter chaque semaine',
    repeatWeeklyHint:
      'Une nouvelle balade est créée chaque semaine, à la même heure. Les personnes doivent s’inscrire à nouveau à chaque fois.',
    stopSeries: 'Arrêter la répétition',
    stopSeriesTitle: 'Arrêter la répétition ?',
    stopSeriesMessage:
      'Cette balade reste prévue, mais aucune nouvelle balade ne sera créée chaque semaine.',
    stopSeriesConfirm: 'Arrêter la répétition',
  },
  thread: {
    /** « Discussion de la balade », not « Fil »: the Fil tab is something else (ADR 0055). */
    title: 'Discussion de la balade',
    open: 'Ouvrir la discussion',
    entryHint: 'Échange avec l’organisateur et les personnes inscrites.',
    hiddenReason:
      'La discussion est réservée à l’organisateur et aux personnes dont le chien est accepté.',
    emptyTitle: 'Aucun message pour l’instant',
    emptyMessage: 'Lance la discussion : dis bonjour ou précise un détail pour la balade.',
    loadOlder: 'Voir les messages précédents',
    deletedAccount: 'Compte supprimé',
    authorA11y: 'Voir le profil de {name}',
    placeholder: 'Écrire un message…',
    composerLabel: 'Message',
    send: 'Envoyer',
    counter: '{count}/{max}',
    sending: 'Envoi…',
    failed: 'Message non envoyé',
    retry: 'Réessayer',
    discard: 'Supprimer',
    readOnly: 'Cette balade est annulée : la discussion est en lecture seule.',
    mine: 'Toi',
    sentAt: 'à {time}',
    /** Placeholders of a message taken out of the thread (the API sends neither its text nor its author). */
    removed: 'Message retiré',
    hidden: 'Message masqué',
    /** Long press on someone else's message. */
    messageActionsTitle: 'Message de {name}',
  },
  /** The Discussions tab (spec V2 §4.13, ADR 0052). */
  inbox: {
    title: 'Discussions',
    filtersA11y: 'Filtrer les discussions',
    emptyAllTitle: 'Aucune discussion pour l’instant',
    emptyAllMessage:
      'Les discussions de tes balades, tes discussions privées et celles de tes gardes apparaîtront ici.',
    emptyWalksTitle: 'Aucune discussion de balade',
    emptyWalksMessage:
      'Inscris un chien à une balade, le tien ou celui que tu gardes : sa discussion apparaîtra ici.',
    emptyDirectTitle: 'Aucune discussion privée',
    emptyDirectMessage: 'Écris à un ami ou à un compagnon de balade depuis son profil.',
    emptyCareTitle: 'Aucune discussion de garde',
    emptyCareMessage:
      'Chaque demande de garde ouvre une discussion avec la personne qui se propose.',
    findWalk: 'Trouver une balade',
    loadMoreFailed: 'La suite des discussions n’a pas pu être chargée.',
    /** Under the title, when the lists are read: how many conversations hold unread messages. */
    captionNone: 'Rien de nouveau à renifler.',
    /** The number of conversations with unread messages in words, 2 to 10 (then digits). */
    captionCounts: {
      2: 'Deux',
      3: 'Trois',
      4: 'Quatre',
      5: 'Cinq',
      6: 'Six',
      7: 'Sept',
      8: 'Huit',
      9: 'Neuf',
      10: 'Dix',
    } as Record<number, string>,
    caption: 'Une discussion à renifler.|{count} discussions à renifler.',
    /** Last message of a row: « Hugo : on se gare où ? » (the author's first name). */
    lastMessage: '{name} : {text}',
    /** The last message of a row is mine. */
    lastMessageOwn: 'Toi : {text}',
    /** The block at the top of the tab: the next walk I am in, and the way into its discussion. */
    nextWalk: 'Ta prochaine balade',
    nextWalkOpen: 'Ouvrir la discussion',
    nextWalkA11y: 'Ta prochaine balade, {title}, {when}',
    /** The last message was removed or hidden: the API sends neither its text nor its author. */
    lastMessageUnavailable: 'Message indisponible',
    noMessage: 'Pas encore de message',
    unread: '{count} message non lu|{count} messages non lus',
    /** Friend requests received, under the list. */
    requestsTitle: 'Demandes d’ami',
  },
  /** A private or care conversation, opened from the Discussions tab. */
  conversation: {
    title: 'Discussion',
    notFoundTitle: 'Discussion introuvable',
    emptyTitle: 'Aucun message pour l’instant',
    emptyMessage: 'Écris le premier message.',
    /** Spec V2 §4.13: shown instead of the composer once sending is closed. */
    closed: 'Tu n’es plus en contact avec cette personne : ajoute-la en ami pour lui réécrire.',
    seeCareRequest: 'Voir la demande de garde',
    /** « Écrire » on a profile, and the first message when no conversation exists yet. */
    write: 'Écrire',
    writeA11y: 'Écrire à {name}',
    firstMessageLabel: 'Ton message',
    firstMessagePlaceholder: 'Dis bonjour, ou propose une balade.',
    send: 'Envoyer',
    cancel: 'Annuler',
    /** On a care request: opens the conversation with the other person. */
    discuss: 'Discuter',
    discussA11y: 'Discuter avec {name}',
  },
  notifications: {
    title: 'Notifications',
    open: 'Notifications',
    registrations: 'Inscriptions',
    registrationsHint: 'Nouvelles demandes, inscriptions acceptées ou refusées.',
    walkChanges: 'Changements de balade',
    walkChangesHint: 'Balade modifiée ou annulée, nouvelle date d’une balade hebdomadaire.',
    messages: 'Messages',
    messagesHint:
      'Nouveaux messages dans tes discussions : balades, discussions privées et gardes.',
    reminders: 'Rappels',
    remindersHint: 'Un rappel deux heures avant le début d’une balade ou d’une garde.',
    care: 'Gardes',
    careHint:
      'Demandes de garde, candidatures, gardes confirmées, annulées ou terminées, avis publiés, et chien inscrit à une balade par un gardien.',
    social: 'Vie sociale',
    socialHint:
      'Demandes d’ami reçues ou acceptées, pattes et commentaires sur tes souvenirs, chiens identifiés.',
    saveFailed: 'Le réglage n’a pas pu être enregistré. Réessaie.',
    systemTitle: 'Autorisation du téléphone',
    systemGranted: 'Les notifications sont autorisées sur ce téléphone.',
    systemDenied:
      'Les notifications sont refusées sur ce téléphone. Autorise-les dans les réglages pour être prévenu.',
    systemUndetermined: 'Tu n’as pas encore choisi d’autoriser les notifications sur ce téléphone.',
    systemUnavailable:
      'Les notifications ne sont pas disponibles dans cette version de l’application.',
    enable: 'Activer les notifications',
    openSettings: 'Ouvrir les réglages',
    allow: 'Activer',
    later: 'Plus tard',
    channelName: 'Balades, gardes et messages',
  },
  profile: {
    /** Title of a public profile when the person does not exist (404). */
    notFoundTitle: 'Ce profil n’est pas disponible',
    later: 'Plus tard',
    noBio: 'Pas encore de présentation.',
    editButton: 'Modifier mon profil',
    editTitle: 'Modifier mon profil',
    welcome: 'Bienvenue sur Uzu ! Dis-nous comment t’appeler et présente-toi en quelques mots.',
    displayName: 'Nom affiché',
    bio: 'Présentation',
    bioHint: 'Quelques mots sur toi et tes balades.',
    myDogs: 'Mes chiens',
    publicTitle: 'Profil',
    dogsOf: 'Les chiens de {name}',
    noDogsPublic: 'Aucun chien pour l’instant.',
    photoSaveFailed:
      'Ton profil est enregistré, mais la photo n’a pas pu être envoyée. Choisis-la de nouveau.',
    photoSection: 'Photo de profil',
    /** « Membre depuis novembre 2026 ». */
    memberSince: 'Membre depuis {date}',
    activeRecently: 'Actif récemment',
    /** Figures of a profile: the singular is used for 0 and 1 (French). */
    walksDone: 'balade faite|balades faites',
    walkBuddies: 'compagnon de balade|compagnons de balade',
    /** Sections and rows of my own profile (charter 6.4). */
    activityTitle: 'Mon activité',
    activityWalks: 'Balades faites',
    activityBuddies: 'Compagnons de balade',
    activityReviews: 'Avis reçus',
    /** The « … » button of another member's profile: « Actions pour Paul ». */
    actionsA11y: 'Actions pour {name}',
    about: 'À propos',
    interests: 'Centres d’intérêt',
    interestsHint: 'Choisis-en {max} au maximum.',
    interestsMax: 'Tu peux choisir {max} centres d’intérêt au maximum.',
    showLastActive: 'Montrer quand je suis actif',
    showLastActiveHint:
      'Les autres membres voient « Actif récemment » si tu t’es connecté ces 7 derniers jours, jamais la date exacte.',
    /** Row of the own profile that opens the carer screen. */
    carerEntry: 'Je peux garder des chiens',
  },
  /**
   * The welcome of a new member, after the profile step (task 63). Nothing is imposed: a member
   * without a dog is first-class, and every step can be skipped and found again in the Profil tab.
   */
  welcome: {
    title: 'Bienvenue',
    intro:
      'Comment comptes-tu profiter d’Uzu ? Rien n’est obligatoire, tu pourras tout changer plus tard.',
    question: 'Choisis ce qui te ressemble',
    haveDog: 'J’ai un chien',
    haveDogHint: 'Présente-le pour l’inscrire à des balades.',
    canCare: 'Je peux garder des chiens',
    canCareHint: 'Dis comment tu peux donner un coup de main, puis choisis ta zone.',
    both: 'Les deux',
    bothHint: 'J’ai un chien, et je peux aussi en garder d’autres.',
    discover: 'Je découvre',
    discoverHint: 'Je regarde d’abord la carte et les balades près de chez moi.',
    findLater:
      'Tu retrouveras tout dans l’onglet Profil : ton chien, ce que tu proposes et ta zone.',
    /** Shown on « Je peux garder des chiens » when it comes from the welcome. */
    carerStep:
      'Dis ce que tu proposes. À l’étape suivante, tu pourras choisir ta zone, pour que les personnes près de chez toi te trouvent. Tu peux aussi passer cette étape.',
    /** Shown on « Ma zone » when it comes from the welcome. */
    areaStep:
      'Dernière étape : ta zone, facultative. Elle sert à te montrer ce qui se passe près de chez toi ; sur ton profil, les autres membres ne voient que ta commune.',
    skip: 'Plus tard',
  },
  friends: {
    title: 'Mes amis',
    /** Title of the friend list of another member. */
    titleOf: 'Amis de {name}',
    /** The same, until the name is read. */
    titleOther: 'Amis',
    /** Row of the own profile that opens the screen. */
    entry: 'Mes amis',
    entryRequests: '{count} demande reçue|{count} demandes reçues',
    entryRequestsMore: 'Plus de {count} demandes reçues',
    entryFriends: '{count} ami|{count} amis',
    entryNone: 'Pas encore d’amis',
    /** Figure of a profile, singular for 0 and 1. */
    figure: 'ami|amis',
    figureOpenA11y: 'Voir les amis de {name}',
    receivedTitle: 'Demandes reçues',
    suggestionsTitle: 'Suggestions',
    friendsCount: 'Tes amis ({count})',
    sentTitle: 'Demandes envoyées',
    /** In place of a section that could not be read, with « Réessayer ». */
    receivedFailed: 'Les demandes d’ami reçues n’ont pas pu être chargées.',
    suggestionsFailed: 'Les suggestions n’ont pas pu être chargées.',
    sentFailed: 'Les demandes envoyées n’ont pas pu être chargées.',
    noFriends: 'Tu n’as pas encore d’amis. Les personnes rencontrées en balade apparaîtront ici.',
    noFriendsOf: 'Aucun ami à afficher.',
    more: 'Voir plus',
    add: 'Ajouter',
    addA11y: 'Ajouter {name} en ami',
    accept: 'Accepter',
    acceptA11y: 'Accepter la demande de {name}',
    ignore: 'Ignorer',
    ignoreA11y: 'Ignorer la demande de {name}',
    report: 'Signaler',
    reportA11y: 'Signaler la demande d’ami de {name}',
    cancel: 'Annuler',
    cancelA11y: 'Annuler la demande envoyée à {name}',
    /** Friend button of a profile. */
    messageLabel: 'Un petit mot',
    messageHint: '300 caractères au maximum.',
    messagePlaceholder: 'Dis-lui qui tu es, ou où vous vous êtes croisés.',
    messageCounter: '{count}/{max}',
    send: 'Envoyer la demande',
    cancelEdit: 'Annuler',
    sentHint: 'Touche pour annuler ta demande.',
    receivedCaption: '{name} te propose d’être amis.',
    friendHint: 'Touche pour retirer cette personne de tes amis.',
    removeTitle: 'Retirer {name} de tes amis ?',
    removeMessage: 'Vous ne serez plus amis. Cette personne ne sera pas prévenue.',
    remove: 'Retirer',
    /** Social proof block of a profile, and the reason of a suggestion. */
    proofTitle: 'Ce qui vous relie',
    mutualFriends: '{count} ami en commun|{count} amis en commun',
    mutualFriendsWith: 'Avec {names}',
    walksTogether: '{count} balade ensemble|{count} balades ensemble',
    walkedWith: '{friend} a marché avec {name}',
    walkedWithOthers:
      'et {count} autre ami a aussi marché avec {name}|et {count} autres amis ont aussi marché avec {name}',
    noLink: 'Vous n’avez pas encore marché ensemble.',
    proposeWalk: 'Propose-lui une balade pour faire connaissance.',
  },
  carer: {
    title: 'Je peux garder des chiens',
    /** Block of a public profile. */
    blockTitle: 'Garde',
    intro:
      'Dis aux autres membres si tu peux garder leur chien. Ce bloc apparaît sur ton profil tant que tu es disponible.',
    available: 'Je peux garder des chiens',
    availableHint: 'Désactivé, ton profil ne montre pas ce bloc.',
    availableOnHint: 'Activé, ton profil montre ce bloc aux autres membres.',
    sectionCare: 'Ce que je propose',
    sectionHome: 'Chez moi',
    sectionWhen: 'Mes disponibilités',
    sectionVisibility: 'Visibilité',
    kinds: 'Type de garde',
    places: 'Lieu de la garde',
    sizes: 'Gabarits de chiens acceptés',
    housing: 'Logement',
    garden: 'J’ai un jardin clos',
    otherAnimals: 'Autres animaux à la maison',
    days: 'Jours habituels',
    note: 'Un mot pour les propriétaires',
    noteHint: 'Ton expérience, tes habitudes, ce que tu proposes.',
    showOnMap: 'Me montrer sur la carte',
    showOnMapHint:
      'Les autres membres voient un repère placé au hasard dans une zone d’environ {radius} autour de chez toi, jamais ton adresse.',
    showOnMapNeedsArea: 'Pour apparaître sur la carte, indique d’abord où tu habites, à peu près.',
    openHomeArea: 'Ma zone',
    kindsRequired: 'Choisis au moins un type de garde.',
    sizesRequired: 'Choisis au moins un gabarit de chien.',
    save: 'Enregistrer',
    remove: 'Supprimer ce bloc',
    removeConfirmTitle: 'Supprimer ce bloc ?',
    removeConfirmMessage:
      'Ton profil ne montrera plus que tu peux garder des chiens. Tu pourras le remplir de nouveau quand tu veux.',
    removeConfirm: 'Supprimer',
    /** Labels of the facts on a public profile. */
    factKinds: 'Garde proposée',
    factPlaces: 'Lieu',
    factSizes: 'Chiens acceptés',
    factHousing: 'Logement',
    factGarden: 'Jardin clos',
    factGardenYes: 'Oui',
    factOtherAnimals: 'Autres animaux',
    factDays: 'Jours habituels',
  },
  photo: {
    fromLibrary: 'Choisir dans la photothèque',
    takePhoto: 'Prendre une photo',
    cameraDenied:
      'L’accès à l’appareil photo est refusé. Autorise-le dans les réglages du téléphone.',
    pickFailed: 'Impossible de récupérer cette photo. Essaie-en une autre.',
    remove: 'Supprimer la photo',
    removeConfirmTitle: 'Supprimer cette photo ?',
    removeConfirmMessage: 'Elle sera définitivement supprimée.',
    /** Destructive button of every deletion confirmation of a photo. */
    removeConfirm: 'Supprimer',
    /** Grid and full-screen viewer of a set of photos. */
    gridLabel: 'Photos',
    openPhoto: 'Voir la photo {index} sur {total}',
    viewerLabel: 'Photo en plein écran',
    viewerCounter: 'Photo {index} sur {total}',
    viewerClose: 'Fermer',
    viewerDelete: 'Supprimer',
    viewerReport: 'Signaler',
  },
  feed: {
    filtersA11y: 'Filtrer le fil',
    nearby: 'Autour de moi',
    friends: 'Mes amis',
    /** « Nouvelle balade près de toi » card. */
    newWalk: 'Nouvelle balade près de toi',
    placesLeft: '{count} place restante|{count} places restantes',
    openWalk: 'Voir la balade',
    openWalkA11y: 'Voir la balade {title}',
    /** « Nouveau chien » card. */
    newDog: '{name} vient d’arriver dans le coin',
    openDog: 'Voir sa fiche',
    openDogA11y: 'Voir la fiche de {name}',
    /** Birthday card: with the age when the dog's page gives its birth date, without otherwise. */
    birthday: 'C’est l’anniversaire de {name} aujourd’hui',
    birthdayAge: '{name} a {age} aujourd’hui',
    /** Empty feed (« Tout » and « Autour de moi »): invites to take part. */
    emptyTitle: 'Le fil est encore calme',
    emptyMessage:
      'Publie un souvenir de balade, ou trouve une balade près de toi pour le faire vivre.',
    emptyPublish: 'Publier un souvenir',
    emptyFindWalk: 'Trouver une balade',
    /** Empty « Mes amis » filter. */
    friendsEmptyTitle: 'Tes amis n’ont rien publié',
    friendsEmptyMessage: 'Quand tes amis partageront un souvenir, tu le verras ici.',
    friendsEmptyAction: 'Voir mes amis',
    /** The next page failed to load. */
    loadMoreFailed: 'La suite du fil n’a pas pu être chargée.',
    /** Greeting row (charter 6.1): « Bonjour Marie »; without a known first name, « Bonjour ». */
    greeting: 'Bonjour',
    greetingNamed: 'Bonjour {name}',
    /**
     * Caption under the greeting (spec V2 §4.8), built by `newCountCaption`: nothing new is
     * `states.upToDate`. The words for 2 to 9 are capitalised, they start the sentence.
     */
    newOne: 'Une nouvelle à renifler.',
    newMany: '{count} nouvelles à renifler.',
    newCapped: 'Plus de {count} nouvelles à renifler.',
    newWords: ['Deux', 'Trois', 'Quatre', 'Cinq', 'Six', 'Sept', 'Huit', 'Neuf'],
  },
  souvenir: {
    /** Entry points: my profile, a dog, a walk I attended. */
    add: '+ Souvenir',
    addA11y: 'Ajouter un souvenir',
    shareFromWalk: 'Partager un souvenir',
    shareFromWalkHint: 'Tu y étais : raconte la balade en photos.',
    /** Sections of a profile and of a dog page. */
    sectionTitle: 'Souvenirs',
    galleryTitle: 'Photos',
    emptyMine: 'Tu n’as pas encore de souvenir. Ajoute ta première balade en photos.',
    emptyOther: 'Aucun souvenir pour l’instant.',
    emptyDog: 'Aucun souvenir de ce chien pour l’instant.',
    loadMore: 'Voir plus de souvenirs',
    loadMorePhotos: 'Voir plus de photos',
    loadFailed: 'Les souvenirs n’ont pas pu être chargés.',
    openPhoto: 'Ouvrir le souvenir de cette photo',
    /** Detail screen. */
    detailTitle: 'Souvenir',
    unavailableTitle: 'Ce souvenir n’est plus disponible',
    unavailableMessage:
      'Il a été supprimé, ou tu ne peux plus le voir. Il n’y a rien d’autre à faire.',
    /** Card. */
    authorA11y: 'Voir le profil de {name}',
    editedMark: 'modifié',
    friendsOnly: 'Amis seulement',
    onWalk: 'Balade : {title}',
    openWalkA11y: 'Ouvrir la balade {title}',
    /** Paw and comments. */
    pawA11y: 'Mettre une patte, {count}',
    pawedA11y: 'Retirer ta patte, {count}',
    pawCount: '{count} patte|{count} pattes',
    pawsTitle: 'Pattes',
    pawsEmpty: 'Personne n’a encore mis de patte.',
    showPaws: 'Voir qui a mis une patte',
    hidePaws: 'Masquer les pattes',
    pawsFailed: 'La liste des pattes n’a pas pu être chargée.',
    commentCount: '{count} commentaire|{count} commentaires',
    commentsTitle: 'Commentaires',
    openComments: 'Voir les commentaires',
    commentsEmpty: 'Aucun commentaire. Sois le premier à réagir.',
    loadOlderComments: 'Voir les commentaires précédents',
    commentsFailed: 'Les commentaires n’ont pas pu être chargés.',
    commentPlaceholder: 'Écrire un commentaire…',
    commentLabel: 'Commentaire',
    commentSend: 'Publier',
    commentCounter: '{count}/{max}',
    commentDeletedAccount: 'Compte supprimé',
    commentDelete: 'Supprimer',
    commentDeleteTitle: 'Supprimer ce commentaire ?',
    commentDeleteMessage: 'Il sera définitivement supprimé.',
    commentReport: 'Signaler',
    /** « … » menu of a comment (« Signaler », « Supprimer »). */
    commentActionsA11y: 'Actions pour le commentaire de {name}',
    /** « … » menu of the souvenir screen (« Modifier », « Supprimer » for the author, « Signaler » otherwise). */
    actionsA11y: 'Actions pour le souvenir de {name}',
    /** Composer. */
    newTitle: 'Nouveau souvenir',
    photosTitle: 'Photos',
    photosHint: 'De 1 à {max} photos. La première ouvre le souvenir.',
    /** Under the photos hint of the composer: other people on a photo (image rights, spec V2 scope). */
    photosPeopleNotice:
      'Avant de publier, vérifie que les personnes visibles sur tes photos, enfants compris, sont d’accord. Tu peux retirer ton souvenir à tout moment.',
    addPhotos: 'Ajouter des photos',
    addMorePhotos: 'Ajouter d’autres photos',
    photosFull: 'Tu as atteint le maximum de {max} photos.',
    photoUploading: 'Envoi en cours…',
    photoUploadingCount: 'Envoi des photos : {done} sur {total}',
    photoFailed: 'Cette photo n’a pas pu être envoyée.',
    photoRetry: 'Réessayer',
    photoRemoveA11y: 'Retirer la photo {index}',
    photoPreviewA11y: 'Photo {index} sur {total}',
    pickFailed: 'Impossible de récupérer ces photos. Réessaie.',
    textLabel: 'Texte',
    textPlaceholder: 'Raconte la balade en quelques mots.',
    /** Sections of the composer. */
    sectionSouvenir: 'Le souvenir',
    dogsTitle: 'Chiens sur les photos',
    dogsHint: 'Leurs humains sont prévenus.',
    dogsNone:
      'Tu n’as pas de chien à identifier : le souvenir sera publié sans chien. Les chiens que tu gardes apparaîtront ici.',
    dogsMax: 'Tu peux identifier {max} chiens au plus.',
    dogsGroup: 'Chiens identifiés',
    walkTitle: 'Balade',
    walkHint: 'Lie le souvenir à une balade où tu étais.',
    walkNone: 'Aucune balade',
    walkLoading: 'Chargement de tes balades…',
    walkFailed: 'Tes balades n’ont pas pu être chargées.',
    walkNoneYet: 'Tu n’as pas encore de balade passée.',
    audienceTitle: 'Qui peut le voir ?',
    audienceGroup: 'Visibilité',
    audienceMembersHint: 'Tous les membres d’Uzu peuvent voir ce souvenir.',
    audienceFriendsHint:
      'Seuls tes amis et les humains des chiens identifiés peuvent voir ce souvenir.',
    showInFeed: 'Afficher dans le fil',
    showInFeedHint:
      'Désactivé, le souvenir reste sur ton profil et sur la fiche des chiens, mais pas dans le fil.',
    publish: 'Publier',
    publishNeedsPhoto: 'Ajoute au moins une photo pour publier.',
    publishWaitUploads: 'Attends la fin de l’envoi des photos.',
    publishFixPhotos: 'Retire ou renvoie les photos en erreur.',
    /** Detail screen: author's actions. */
    edit: 'Modifier le souvenir',
    editTitle: 'Modifier',
    save: 'Enregistrer',
    delete: 'Supprimer le souvenir',
    deleteConfirmTitle: 'Supprimer ce souvenir ?',
    deleteConfirmMessage:
      'Ses photos, ses pattes et ses commentaires seront définitivement supprimés.',
    deleteFailed: 'Le souvenir n’a pas pu être supprimé. Réessaie.',
    report: 'Signaler',
    dogsOfSouvenir: 'Chiens identifiés',
    untag: 'Retirer',
    untagA11y: 'Retirer {name} de ce souvenir',
    untagConfirmTitle: 'Retirer {name} de ce souvenir ?',
    untagConfirmMessage: 'Le souvenir reste publié, sans l’identification de ce chien.',
  },
  dog: {
    /** Title of the dog screens when the dog does not exist (404). */
    notFoundTitle: 'Chien introuvable',
    limitTitle: 'Maximum de chiens atteint',
    /** « Mes chiens » when I have none: nothing is missing, a dog can be added whenever. */
    myDogsEmptyTitle: 'Pas de chien pour l’instant',
    myDogsEmptyMessage:
      'Présente ton chien quand tu veux pour l’inscrire à des balades. Sans chien, tu peux garder ceux des autres et publier des souvenirs.',
    /** Shown on the new-dog screen right after the welcome choice « J'ai un chien ». */
    welcome:
      'Présente ton chien pour pouvoir l’inscrire à des balades. Tu peux aussi le faire plus tard, depuis ton profil.',
    add: 'Ajouter un chien',
    addTitle: 'Nouveau chien',
    /** « … » menu of the page of a dog. */
    edit: 'Modifier le chien',
    editTitle: 'Modifier le chien',
    detailTitle: 'Chien',
    name: 'Nom',
    size: 'Gabarit',
    sociability: 'Sociabilité',
    reactivity: 'Réactivité',
    leashHabit: 'Habitude de laisse',
    birthDate: 'Date de naissance',
    age: 'Âge',
    birthDatePick: 'Choisir la date',
    birthDateClear: 'Effacer la date',
    breed: 'Race',
    breedPlaceholder: 'Par exemple : border collie.',
    description: 'Description',
    descriptionPlaceholder: 'Caractère, habitudes, ce qu’il faut savoir.',
    /** Sections of the dog form (« Il adore » reuses its title below). */
    sectionIdentity: 'Identité',
    characterTitle: 'Son caractère',
    sectionLegal: 'Réglementation',
    noBreed: 'Race non renseignée',
    noDescription: 'Pas de description.',
    noBirthDate: 'Âge inconnu',
    birthDateFuture: 'La date de naissance ne peut pas être dans le futur.',
    ageYears: '{count} an|{count} ans',
    ageMonths: '{count} mois',
    ageNewborn: 'Moins d’un mois',
    /** Header line of the dog screen: « avec Camille et toi ». `{names}` comes from `humansPhrase`. */
    withHumans: 'avec {names}',
    /** Line of a dog's card on a human's profile: « aussi avec Camille ». */
    alsoWithHumans: 'aussi avec {names}',
    /** Myself, inside a sentence (« avec Camille et toi »), then as a line title. */
    youInline: 'toi',
    you: 'Toi',
    descriptionTitle: 'Description',
    humansTitle: 'Ses humains',
    humansOf: 'Humains de {name} : {names}',
    humansScrollHint: 'Aller à la liste de ses humains',
    memberA11y: '{name}, {role}',
    /** Last line of « Ses humains » for those who may invite: opens the invitation sheet. */
    addHuman: 'Ajouter un humain',
    addHumanA11y: 'Ajouter un humain à {name}',
    pendingInvitation: 'Invitation en attente',
    pendingInvitationDetail: '{role} · expire le {date}',
    /** Name of the « … » menu of the dog page (« Ne plus m’occuper de… », « Supprimer »). */
    actionsA11y: 'Plus d’actions pour {name}',
    /** « Garde en cours »: the pill of the one-off carer of a care in progress (not one of the dog's humans). */
    roleOneOffCarer: 'Garde en cours',
    /** « … » menu of a human of the dog. */
    memberActionsA11y: 'Actions pour {name}',
    removeMember: 'Retirer',
    removeMemberTitle: 'Retirer {name} ?',
    removeCoOwnerMessage:
      '{name} ne sera plus copropriétaire de {dog} : {name} ne pourra plus le modifier, l’inscrire à des balades ni inviter personne. Ses inscriptions déjà faites restent en place.',
    removeCarerMessage:
      '{name} ne sera plus gardien régulier de {dog} : {name} ne pourra plus l’inscrire à des balades ni l’identifier dans un souvenir. Ses inscriptions déjà faites restent en place.',
    handOver: 'Transmettre le rôle de propriétaire à {name}',
    handOverTitle: 'Transmettre le rôle de propriétaire à {name} ?',
    handOverMessage:
      '{name} deviendra le propriétaire de {dog} : {name} pourra le supprimer, inviter des copropriétaires et transmettre le rôle à son tour. Toi, tu deviendras copropriétaire : tu pourras toujours modifier {dog}, mais tu ne pourras plus le supprimer, ni inviter ou retirer un copropriétaire.',
    handOverAction: 'Transmettre',
    cancelInvitation: 'Annuler l’invitation',
    cancelInvitationTitle: 'Annuler cette invitation ?',
    cancelInvitationMessage: 'Le lien partagé ne fonctionnera plus.',
    /** Button for a human who is not the dog's only owner (carers included); the dog stays with the others. */
    leave: 'Ne plus m’occuper de {name}',
    leaveConfirmTitle: 'Ne plus t’occuper de {name} ?',
    /** Co-owner leaving: they lose every right. */
    leaveConfirmMessage:
      '{name} restera avec {others}. Tu ne pourras plus le modifier ni l’inscrire, et tes demandes de garde ouvertes pour lui seront annulées.',
    /** Primary owner leaving (co-owners remain): the role goes to the oldest co-owner. */
    leavePrimaryConfirmMessage:
      '{name} restera avec {others}. Le rôle de propriétaire passera au copropriétaire le plus ancien, qui sera prévenu. Tu ne pourras plus modifier {name} ni l’inscrire.',
    /** Regular carer leaving. */
    leaveCarerConfirmMessage:
      '{name} restera avec {others}. Tu ne pourras plus l’inscrire à des balades ni l’identifier dans un souvenir.',
    leaveConfirmAction: 'Ne plus m’en occuper',
    summary: '{size} · {sociability}',
    deleteConfirmTitle: 'Supprimer {name} ?',
    deleteConfirmMessage: 'Ses inscriptions à venir seront annulées. Cette action est définitive.',
    updatedPhotoFailed:
      'Les modifications sont enregistrées, mais la photo n’a pas pu être envoyée.',
    photoRetry: 'Renvoyer la photo',
    photoLater: 'Plus tard',
    createdPhotoFailed:
      'Le chien est enregistré, mais la photo n’a pas pu être envoyée. Ajoute-la depuis sa fiche.',
    /** The dog is created, then its « Il adore » and category are sent in a second request. */
    createdDetailsFailed:
      'Le chien est enregistré, mais ce qu’il adore et sa catégorie n’ont pas pu l’être. Ajoute-les en modifiant sa fiche.',
    /** « Il adore » card of the dog page, and the matching form fields. */
    favoritesTitle: 'Il adore',
    favoriteToy: 'Jouet préféré',
    favoriteTreat: 'Friandise préférée',
    favoriteTerrain: 'Terrain préféré',
    favoriteToyPlaceholder: 'Par exemple : une balle.',
    favoriteTreatPlaceholder: 'Par exemple : un morceau de fromage.',
    favoriteTerrainPlaceholder: 'Par exemple : les chemins en forêt.',
    /** Legal category (dangerous dogs): form field, badge and reminder. */
    legalCategory: 'Catégorie légale',
    legalCategoryHint:
      'Pour un chien de catégorie 1 ou 2, un rappel s’affiche sur sa fiche et sur les balades.',
    legalReminder: 'Laisse et muselière obligatoires',
    /** Badge of a category 1 or 2 dog: « Catégorie 1 · muselière ». */
    legalBadge: '{category} · muselière',
    /** Walk buddies: other dogs met on walks. */
    buddiesTitle: 'Ses copains de balade',
    buddyWalks: '{count} balade|{count} balades',
    buddyA11y: '{name}, {walks}',
    /** Birthday highlight: today, tomorrow, within the week. `{age}` is « 4 ans ». */
    birthdayToday: 'C’est son anniversaire aujourd’hui !',
    birthdayTomorrow: 'Son anniversaire, c’est demain !',
    birthdaySoon: 'Son anniversaire est dans {count} jours',
    birthdayTurnsToday: 'Il a maintenant {age}.',
    birthdayTurnsSoon: 'Il aura {age}.',
  },
  /** Inviting a human to a dog (sheet) and accepting such an invitation (ADR 0042). */
  dogInvitation: {
    sheetTitle: 'Ajouter un humain à {name}',
    roleTitle: 'Son rôle',
    roleCoOwner: 'Copropriétaire',
    roleCoOwnerHint:
      'Modifie {name}, l’inscrit à des balades et invite des gardiens, mais ne peut pas le supprimer.',
    roleCarer: 'Gardien régulier',
    roleCarerHint:
      'Inscrit {name} à des balades et publie des souvenirs avec lui, mais ne peut pas modifier sa fiche.',
    roleEducator: 'Éducateur',
    roleEducatorHint: 'Affiché sur son profil, sans droits.',
    soon: 'Bientôt',
    share: 'Partager le lien d’invitation',
    help: 'La personne doit accepter. Le lien expire après 7 jours et ne sert qu’une fois.',
    /** Text handed to the system share sheet; `{link}` is `uzu://invitation/{token}`. */
    shareMessage: 'Rejoins {name} sur Uzu : {link}',
    // Acceptance screen
    screenTitle: 'Invitation',
    invitedBy: '{inviter} t’invite à rejoindre {name}',
    invitedByUnknown: 'Tu es invité à rejoindre {name}',
    roleOffered: 'Rôle proposé : {role}',
    expiresOn: 'Valable jusqu’au {date}',
    humansOf: 'Humains de {name} : {names}',
    accept: 'Accepter',
    later: 'Plus tard',
    notFoundTitle: 'Invitation introuvable',
    notFoundMessage:
      'Ce lien ne correspond à aucune invitation : elle a peut-être été annulée. Demande un nouveau lien à la personne qui t’a invité.',
    usedTitle: 'Invitation déjà utilisée',
    usedMessage: 'Ce lien a déjà servi. Demande un nouveau lien à la personne qui t’a invité.',
    expiredTitle: 'Invitation expirée',
    expiredMessage:
      'Ce lien a expiré (il est valable 7 jours). Demande un nouveau lien à la personne qui t’a invité.',
    alreadyMemberTitle: 'Tu t’occupes déjà de {name}',
    alreadyMemberMessage:
      'Tu fais déjà partie des humains de {name} : rien à accepter. Pour changer de rôle, quitte d’abord {name}, puis accepte une nouvelle invitation.',
    seeDog: 'Voir {name}',
    limitTitle: 'Maximum de chiens atteint',
    carerLimitTitle: 'Maximum de chiens gardés atteint',
  },
  dates: {
    today: 'Aujourd’hui',
    tomorrow: 'Demain',
    yesterday: 'Hier',
    minutes: '{minutes} min',
    hours: '{hours} h',
    hoursMinutes: '{hours} h {minutes}',
    /** « lundi 7 décembre à 11 h 15 ». */
    dayAtTime: '{day} à {time}',
    /** « jeudi 10 déc. · 18:30 » (the next walk of the Discussions tab). */
    dayDotTime: '{day} · {time}',
    /** Age of a souvenir or a comment. */
    justNow: 'À l’instant',
    minutesAgo: 'Il y a {minutes} min',
    hoursAgo: 'Il y a {hours} h',
    daysAgo: 'Il y a {days} jours',
  },
  states: {
    errorTitle: 'Oups, un problème est survenu',
    /** Title of an error that is a 404 when the screen gives no more precise one. */
    missingTitle: 'Introuvable',
    /** Last-resort screen (render error caught by the root error boundary). */
    crashTitle: 'Oups, Uzu a rencontré un problème',
    crashMessage:
      'Quelque chose s’est mal passé. Tu peux réessayer ; si le problème revient, ferme puis rouvre l’application.',
    notFoundTitle: 'Page introuvable',
    notFoundMessage: 'Ce lien ne mène à aucune page de l’application.',
    notFoundHome: 'Retour à l’accueil',
    /** End of a list or a feed (charter 5.3). */
    upToDate: 'Tu es à jour.',
  },
  /** Dog selector (charter 4.12): what a screen reader reads for each avatar toggle. */
  dogSelector: {
    withDetail: '{name}, {detail}',
    selected: '{label}, choisi',
    unavailable: '{label}, {reason}',
    /** A dog already registered on the walk, drawn chosen in the bar. */
    registered: '{label}, inscrit',
  },
  /** Slots summary of a walk (charter 4.13): read as one count, the slots are decorative. */
  slotsSummary: {
    countOfMax: '{count} chien sur {max}|{count} chiens sur {max}',
    count: '{count} chien|{count} chiens',
  },
  /** Toast (charter 4.16). */
  toast: {
    /** An action a toast may hold; after a friend request, it is `conversation.write`. */
    undo: 'Annuler',
    /** After the action succeeded (charter 7): short, past tense, no exclamation. */
    souvenirPublished: 'Souvenir publié',
    friendAccepted: 'Demande d’ami acceptée',
    reviewSent: 'Avis envoyé',
  },
  permissions: {
    // iOS and Android permission texts live in app.config.ts; this one is shown
    // in-app before asking for notification permission (lot 3).
    notifications:
      'Active les notifications pour être prévenu des inscriptions, des changements de balade, des gardes, des messages et des rappels.',
  },
  organization: {
    /** Title of the organisation screens when it does not exist (404). */
    notFoundTitle: 'Organisation introuvable',
    findTitle: 'Trouver une organisation',
    find: 'Trouver une organisation',
    createTitle: 'Créer une organisation',
    create: 'Créer une organisation',
    detailTitle: 'Organisation',
    editTitle: 'Modifier l’organisation',
    edit: 'Modifier l’organisation',
    mine: 'Mes organisations',
    mineEmpty: 'Tu ne fais pas encore partie d’une organisation.',
    searchLabel: 'Nom ou ville',
    searchHint: 'Club canin, éducateur, ville…',
    searchEmptyTitle: 'Aucune organisation trouvée',
    searchEmptyMessage:
      'Essaie un autre nom ou une autre ville. Seules les organisations validées par l’équipe Uzu apparaissent ici.',
    memberCount: '{count} membre|{count} membres',
    name: 'Nom',
    nameHint: 'Entre 3 et 80 caractères.',
    nameLength: 'Entre {min} et {max} caractères.',
    description: 'Description',
    descriptionPlaceholder: 'Qui tu es, ce que tu proposes.',
    city: 'Ville',
    cityPlaceholder: 'Par exemple : Colmar.',
    /** Sections of the organisation form (the contact one is `contactTitle`). */
    sectionPage: 'La page',
    sectionPlace: 'Emplacement',
    kind: 'Type d’organisation',
    kindHint: 'Choisis ce qui te décrit le mieux : c’est ce que verront les visiteurs.',
    addressLabel: 'Adresse affichée',
    addressLabelHint: 'Ce que verront les visiteurs.',
    addressLabelPlaceholder: 'Par exemple : 12 rue des Prés, 68000 Colmar.',
    pointLabel: 'Emplacement sur la carte',
    pointHint:
      'Touche la carte ou déplace le repère. Contrairement à la zone d’une personne, l’emplacement d’un professionnel est exact et public : place le repère sur ton établissement.',
    pointHintSaved:
      'Touche la carte ou déplace le repère. L’emplacement est exact et public ; une fois enregistré, tu peux le déplacer mais pas le retirer.',
    pointAdd: 'Indiquer l’emplacement sur la carte',
    pointAddHint:
      'L’emplacement d’un professionnel est exact et public (il apparaît sur la carte), contrairement à la zone approximative d’une personne.',
    pointRemove: 'Ne pas indiquer d’emplacement',
    pointMapA11y: 'Carte pour placer l’emplacement exact de l’organisation',
    contactTitle: 'Contact',
    contactFormHint: 'Ces coordonnées sont publiques, visibles par tous.',
    phone: 'Téléphone',
    phoneHint: 'Un bouton « Appeler » s’affichera sur la page.',
    phoneInvalid: 'Numéro non valide : 6 à 15 chiffres, avec un + au début si besoin.',
    website: 'Site web',
    websiteHint: 'Une adresse qui commence par https://',
    websiteInvalid: 'L’adresse doit commencer par https://',
    publicEmail: 'E-mail public',
    publicEmailHint: 'Visible de tous : ce n’est pas l’e-mail de ton compte.',
    publicEmailInvalid: 'Adresse e-mail non valide.',
    createExplanation:
      'L’équipe Uzu valide chaque organisation avant qu’elle devienne visible des autres membres. Tant qu’elle n’est pas validée, tu es la seule personne à la voir et elle ne peut pas proposer de balades. Tu es prévenu dès qu’elle l’est.',
    createSubmit: 'Envoyer la demande',
    /** Without a title. A refusal, a withdrawn approval and a page sent again are in `answer`. */
    statusBanner: {
      Pending:
        'En attente de validation : l’équipe Uzu examine ta demande. Pour l’instant, seuls ses membres la voient et elle ne peut pas encore proposer de balades.',
      Closed: 'Cette organisation est fermée.',
    },
    pendingBadge: 'En attente de validation',
    requestBadge: 'Demande envoyée',
    educators: 'Responsable et éducateurs',
    educatorA11y: 'Voir le profil de {name}, {role}',
    upcomingWalks: 'Prochaines balades',
    noUpcomingWalks: 'Aucune balade prévue pour l’instant.',
    noDescription: 'Pas de description.',
    /**
     * Changing the name or the kind of an approved organisation (mock-ups O1 to O3). The reasons of
     * the two disabled buttons are the messages of the API's refusals (`errors`, `organization_change.*`).
     */
    change: {
      /** The button of the edit form, and the title of the screen it opens. */
      ask: 'Demander un changement',
      locked:
        'Ton organisation est validée : l’équipe Uzu vérifie tout changement de nom ou de type.',
      /** The same while the organisation, approved once, no longer is. */
      lockedNotApproved: 'L’équipe Uzu vérifie tout changement de nom ou de type.',
      explanation: 'Le nom et le type actuels restent affichés jusqu’à la réponse de l’équipe Uzu.',
      section: 'Ce que tu veux changer',
      newName: 'Nouveau nom',
      newKind: 'Nouveau type',
      today: 'Aujourd’hui : {value}',
      send: 'Envoyer la demande',
      waitingTitle: 'Changement en attente',
      waitingName: 'Nouveau nom : {name}',
      waitingKind: 'Nouveau type : {kind}',
      /** `{when}`: « hier à 18:42 ». By what is asked: a name, a kind, or both. */
      sent: {
        name: 'Demande envoyée {when}. Le nom actuel reste affiché jusqu’à la réponse de l’équipe Uzu.',
        kind: 'Demande envoyée {when}. Le type actuel reste affiché jusqu’à la réponse de l’équipe Uzu.',
        both: 'Demande envoyée {when}. Le nom et le type actuels restent affichés jusqu’à la réponse de l’équipe Uzu.',
      },
      cancel: 'Annuler la demande',
      cancelTitle: 'Annuler cette demande ?',
      cancelMessage: {
        name: 'Le nom reste « {name} ». Tu pourras envoyer une autre demande.',
        kind: 'Le type reste « {kind} ». Tu pourras envoyer une autre demande.',
        both: 'Le nom reste « {name} » et le type reste « {kind} ». Tu pourras envoyer une autre demande.',
      },
      cancelKeep: 'Ne pas annuler',
    },
    /**
     * The answer of the Uzu team, on the page (mock-ups O4 and O5). `…ForMembers`: for the educators
     * and the members, who read the state without the reason.
     */
    answer: {
      /** A reason is shown as the administrator typed it. */
      reason: 'Motif : {reason}',
      declinedTitle: 'Changement refusé',
      declinedName: 'Nom demandé : {name}',
      declinedKind: 'Type demandé : {kind}',
      askAnotherChange: 'Faire une autre demande',
      refusedTitle: 'Organisation refusée',
      refusedForMembers:
        'Seuls les membres voient la page, et elle ne peut pas proposer de balades.',
      withdrawnTitle: 'Validation retirée',
      withdrawnForMembers:
        'Seuls les membres voient la page, et personne ne peut s’inscrire à ses balades.',
      /** Refused before the reasons were recorded. */
      noReason: 'Aucun motif n’a été enregistré.',
      fix: 'Corrige ta page dans « Modifier l’organisation », puis demande une nouvelle validation.',
      withdrawnEffects:
        'D’ici là, seuls tes membres voient la page et personne ne peut s’inscrire. Tes balades déjà prévues restent visibles, celles de chaque semaine s’arrêtent.',
      resubmit: 'Demander une nouvelle validation',
      sentAgainTitle: 'En attente de validation',
      sentAgain:
        'L’équipe Uzu examine de nouveau ta page. Pour l’instant, seuls ses membres la voient et elle ne peut pas encore proposer de balades.',
      sentAgainForMembers:
        'L’équipe Uzu examine de nouveau la page. Pour l’instant, seuls ses membres la voient et elle ne peut pas encore proposer de balades.',
      /** In the « … » menu, when the banner first explains the state of the organisation. */
      cancelChange: 'Annuler la demande de changement',
    },
    // Showcase page
    addressTitle: 'Adresse',
    addressMapA11y: 'Carte : emplacement de {name}',
    openInMaps: 'Itinéraire',
    openInMapsAndroid: 'Itinéraire',
    openInMapsFailed: 'Impossible d’ouvrir une application de cartes sur cet appareil.',
    call: 'Appeler',
    callA11y: 'Appeler le {phone}',
    openWebsite: 'Voir le site web',
    openWebsiteA11y: 'Ouvrir le site web {website}',
    writeEmail: 'Écrire un e-mail',
    writeEmailA11y: 'Écrire un e-mail à {email}',
    contactOpenFailed: 'Impossible d’ouvrir cette action sur cet appareil.',
    // Photos in the form
    photosTitle: 'Photos',
    photosHint: '{max} photos au maximum. Elles sont montrées en tête de la page, dans cet ordre.',
    photosCreateHint:
      'Elles seront ajoutées à la page dès que la demande sera envoyée, et visibles des autres une fois l’organisation validée.',
    photosAdd: 'Ajouter des photos',
    photosAddMore: 'Ajouter d’autres photos',
    photosFull: 'Tu as atteint le maximum de {max} photos.',
    photosPickFailed: 'Impossible de récupérer ces photos. Réessaie.',
    photoUploading: 'Envoi en cours…',
    photosUploadingCount: 'Envoi des photos : {done} sur {total}',
    photoFailed: 'Cette photo n’a pas pu être envoyée.',
    photoRetry: 'Réessayer',
    photoRemoveA11y: 'Retirer la photo {index}',
    photoPreviewA11y: 'Photo {index} sur {total}',
    photosWait: 'Attends la fin de l’envoi des photos.',
    photosFix: 'Réessaie ou retire les photos qui n’ont pas pu être envoyées.',
    photosAttachFailed:
      'L’organisation est créée, mais certaines photos n’ont pas pu être ajoutées. Ajoute-les depuis « Modifier l’organisation ».',
    // My membership
    join: 'Demander à rejoindre',
    requested: 'Demande envoyée',
    requestedHint: 'Le responsable ou un éducateur va examiner ta demande.',
    withdraw: 'Retirer ma demande',
    withdrawTitle: 'Retirer ta demande ?',
    withdrawMessage: 'Tu pourras la refaire plus tard.',
    declinedHint: 'Ta dernière demande n’a pas été retenue. Tu peux la refaire.',
    joined: 'Tu fais partie de cette organisation.',
    leave: 'Quitter',
    leaveTitle: 'Quitter {name} ?',
    leaveMessage:
      'Tu ne pourras plus inscrire ton chien à ses balades réservées aux membres. Tu pourras redemander à rejoindre plus tard.',
    leaveConfirm: 'Quitter',
    keep: 'Rester',
    /** The « … » menu of the page: « Modifier l’organisation », « Quitter », « Retirer ma demande ». */
    actionsA11y: 'Plus d’actions pour {name}',
    // Members screen
    openMembers: 'Membres',
    membersTitle: 'Membres',
    requests: 'Demandes en attente',
    noRequests: 'Aucune demande en attente.',
    /** A list reached the page limit of the API (100): the screen cannot show the rest. */
    requestsPartial:
      'Les {count} demandes les plus anciennes sont affichées. Réponds-y pour voir les suivantes.',
    members: 'Membres',
    noMembers: 'Aucun membre pour l’instant.',
    membersPartial: 'Seuls {count} membres sont affichés : la liste est partielle.',
    accept: 'Accepter',
    decline: 'Refuser',
    acceptA11y: 'Accepter {name}',
    declineA11y: 'Refuser {name}',
    remove: 'Retirer',
    memberActionsA11y: 'Actions pour {name}',
    removeTitle: 'Retirer {name} ?',
    removeMessage: 'Cette personne ne fera plus partie de l’organisation.',
    promote: 'Nommer éducateur',
    demote: 'Retirer le rôle d’éducateur',
    membersForbidden: 'Seuls le responsable et les éducateurs voient la liste des membres.',
  },
  block: {
    action: 'Bloquer',
    confirmTitle: 'Bloquer {name} ?',
    confirmMessage:
      '{name} et toi ne vous verrez plus : profil, souvenirs, commentaires, avis, discussions et présence sur la carte disparaissent des deux côtés. Si vous êtes amis, l’amitié prend fin. Une garde prévue ou en cours avec cette personne est annulée : elle est prévenue de l’annulation, pas du blocage. Elle ne pourra plus inscrire de chien à tes balades, et tu seras prévenu quand elle participe à une balade. Elle n’est pas prévenue du blocage. Tu peux la débloquer à tout moment, mais l’amitié et les gardes annulées ne reviennent pas.',
    confirm: 'Bloquer',
    unblock: 'Débloquer',
    unblockA11y: 'Débloquer {name}',
    blockedNote: 'Tu as bloqué cette personne.',
    listTitle: 'Personnes bloquées',
    listIntro:
      'Ces personnes ne voient plus ton profil ni tes contenus, et tu ne vois plus les leurs. Elles ne sont pas prévenues.',
    emptyTitle: 'Aucune personne bloquée',
    emptyMessage: 'Pour bloquer quelqu’un, ouvre son profil et choisis « Bloquer ».',
  },
  report: {
    action: 'Signaler',
    title: 'Signaler',
    subjectUser: 'Tu signales la personne : {name}',
    subjectDog: 'Tu signales le chien : {name}',
    subjectWalk: 'Tu signales la balade : {name}',
    subjectMessage: 'Tu signales un message de {name}',
    subjectSouvenir: 'Tu signales un souvenir de {name}',
    subjectPhoto: 'Tu signales une photo de {name}',
    subjectComment: 'Tu signales un commentaire de {name}',
    subjectReview: 'Tu signales un avis laissé par {name}',
    subjectCareRequest: 'Tu signales une demande de garde de {name}',
    subjectFriendRequest: 'Tu signales une demande d’ami de {name}',
    explanation:
      'Ton signalement est privé : il n’est lu que par l’équipe Uzu, par une personne et jamais par un programme. La personne signalée ne saura jamais que c’est toi. Il ne déclenche aucune sanction automatique ; un contenu peut toutefois être retiré tout de suite, et son auteur est alors prévenu avec le motif.',
    type: 'Type de signalement',
    typeRequired: 'Choisis le type de signalement.',
    facts: 'Les faits',
    factsHint:
      'Décris ce que tu as observé : quand, où, ce qui s’est passé, qui était là. Reste factuel.',
    factsHintContent:
      'Explique pourquoi ce contenu pose problème. Reste factuel : le texte du contenu est conservé avec ton signalement.',
    factsLength: 'Entre {min} et {max} caractères.',
    submit: 'Envoyer le signalement',
    sentTitle: 'Signalement envoyé',
    sentMessage:
      'Merci. L’équipe Uzu va lire ton signalement. Il reste privé et aucune sanction n’est décidée automatiquement.',
    done: 'Terminer',
  },
  /** The reports, reserved to administrators (spec V2 §4.3, ADR 0049). */
  admin: {
    entry: 'Signalements',
    entryOpen: '{count} signalement ouvert|{count} signalements ouverts',
    entryOpenAtLeast: '{count} signalements ouverts ou plus',
    entryNone: 'Aucun signalement ouvert',
    /** « 3 à valider · 2 changements demandés »: the two lists of « À traiter », joined by ` · `. */
    entryToApprove: '{count} à valider',
    entryToApproveAtLeast: '{count} à valider ou plus',
    entryChanges: '{count} changement demandé|{count} changements demandés',
    entryChangesAtLeast: '{count} changements demandés ou plus',
    entryNothingToHandle: 'Rien à traiter',
    listTitle: 'Signalements',
    detailTitle: 'Signalement',
    forbiddenTitle: 'Réservé à l’équipe Uzu',
    statusFilter: 'Statut des signalements',
    listIntro: 'Les signalements les plus anciens sont en haut.',
    listCapped: 'Seuls les {count} premiers signalements sont affichés.',
    emptyTitle: 'Aucun signalement',
    emptyMessage: 'Il n’y a rien dans cette liste pour le moment.',
    rowA11y: '{type}, {subject}, {status}',
    subjectContent: '{kind} de {name}',
    subjectContentNoAuthor: '{kind}',
    subjectPerson: 'Personne : {name}',
    subjectDog: 'Chien : {name}',
    subjectWalk: 'Balade : {title}',
    subjectUnknown: 'Cible supprimée',
    removedBadge: 'Contenu retiré',
    notFoundTitle: 'Signalement introuvable',
    reportedByUnknown: 'Auteur du signalement supprimé',
    factsTitle: 'Ce qu’a écrit la personne qui signale',
    contentTitle: 'Contenu signalé',
    stateVisible: 'Visible',
    stateRemoved: 'Retiré le {date}',
    stateDeleted: 'Contenu supprimé',
    statePurged: 'Fichiers effacés',
    snapshotTitle: 'Au moment du signalement',
    currentTitle: 'Aujourd’hui',
    noText: 'Aucun texte.',
    messagePrivacy:
      'Tu lis ce message parce qu’il a été signalé. Le reste de la discussion reste privé : il n’est pas accessible ici.',
    peopleTitle: 'Personnes concernées',
    roleReporter: 'A signalé',
    roleAuthor: 'Auteur du contenu',
    roleReported: 'Personne signalée',
    roleDogMember: '{role} de {dog}',
    openProfile: 'Ouvrir le profil de {name}',
    noteTitle: 'Note de l’équipe',
    actionsTitle: 'Actions',
    statusTitle: 'Statut du signalement',
    markReviewed: 'Marquer comme examiné',
    close: 'Clore le signalement',
    reopen: 'Rouvrir le signalement',
    closeConfirmTitle: 'Clore ce signalement ?',
    closeConfirmMessage:
      'Quand tous les signalements sur ce contenu sont clos, ses fichiers sont effacés : tu ne pourras plus le rétablir.',
    closeConfirm: 'Clore',
    removeTitle: 'Retirer le contenu',
    removeReason: 'Motif',
    removeReasonHint:
      'Ce motif est envoyé à l’auteur. Il ne saura jamais qui a signalé son contenu.',
    removeReasonLength: 'Entre {min} et {max} caractères.',
    removeButton: 'Retirer le contenu',
    removeConfirmTitle: 'Retirer ce contenu ?',
    removeConfirmMessage:
      'Le contenu disparaît tout de suite pour tout le monde. Son auteur est prévenu et reçoit ton motif ; il ne saura pas qui a signalé. Tu pourras le rétablir tant que ses fichiers ne sont pas effacés.',
    removeConfirm: 'Retirer',
    restoreTitle: 'Rétablir le contenu',
    restoreButton: 'Rétablir le contenu',
    purgedNote:
      'Les fichiers de ce contenu sont effacés : il ne peut plus être rétabli. Seule la copie du texte reste ici.',
    accountTitle: 'Compte de {name}',
    accountActive: 'Compte actif.',
    accountSuspended: 'Compte suspendu.',
    suspendButton: 'Suspendre le compte',
    unsuspendButton: 'Rétablir le compte',
    suspendConfirmTitle: 'Suspendre le compte de {name} ?',
    suspendConfirmMessage:
      'Cette personne ne pourra plus rien modifier, sauf supprimer son compte. Ses sessions sont fermées, ses balades à venir sont annulées (les inscrits sont prévenus) et ses séries s’arrêtent. Tu pourras rétablir le compte, mais ce qui a été annulé ne revient pas.',
    suspendConfirm: 'Suspendre',
    unsuspendConfirmTitle: 'Rétablir le compte de {name} ?',
    unsuspendConfirmMessage:
      'Le compte pourra de nouveau être utilisé. Les balades annulées, les séries arrêtées et les appareils retirés ne reviennent pas.',
    unsuspendConfirm: 'Rétablir',
  },
  /** Administration of the organisations, reserved to administrators (spec V2 §4.14, mock-ups A1 to A7). */
  adminOrganizations: {
    /** The section of the Profile tab, and its second row (the first one is `admin.entry`). */
    sectionTitle: 'Administration',
    entry: 'Organisations',
    // The list
    listTitle: 'Organisations',
    filterLabel: 'État des organisations',
    filters: {
      Pending: 'À traiter',
      All: 'Toutes',
      Approved: 'Validées',
      Rejected: 'Refusées',
    },
    filterA11y: '{filter}, {count}',
    oldestFirst: 'Les demandes les plus anciennes sont en haut.',
    latestFirst: 'Ce qui a bougé en dernier est en haut.',
    toApprove: 'À valider',
    changes: 'Changements demandés',
    /** The figure of a section whose list came back full. */
    atLeast: '{count} ou plus',
    cappedToApprove: 'Seules les {count} premières organisations à valider sont affichées.',
    cappedChanges: 'Seuls les {count} premiers changements demandés sont affichés.',
    capped: 'Seules les {count} premières organisations sont affichées.',
    empty: {
      Pending: {
        title: 'Rien à traiter',
        message: 'Les nouvelles organisations et les demandes de changement apparaîtront ici.',
      },
      All: {
        title: 'Aucune organisation',
        message: 'Les organisations créées par les membres apparaîtront ici.',
      },
      Approved: {
        title: 'Aucune organisation validée',
        message: 'Les organisations validées apparaîtront ici.',
      },
      Rejected: {
        title: 'Aucune organisation refusée',
        message:
          'Les organisations refusées et celles dont la validation a été retirée apparaîtront ici.',
      },
    },
    // States
    withdrawnBadge: 'Validation retirée',
    changeBadge: 'Changement demandé',
    sentAgainBadge: 'Renvoyée après un refus',
    sentAgainAfterWithdrawalBadge: 'Renvoyée après un retrait',
    /**
     * What happened to an organisation, and when. `{when}` is a fragment of `since`: « il y a 2 jours »,
     * « hier à 19:05 », « le 9 décembre », « à une date inconnue ».
     */
    events: {
      Submitted: 'Envoyée {when}',
      Resubmitted: 'Renvoyée {when}',
      ChangeRequested: 'Demande envoyée {when}',
      Rejected: 'Refusée {when}',
      ApprovalWithdrawn: 'Retirée {when}',
      Approved: 'Validée {when}',
      Closed: 'Fermée {when}',
    },
    since: {
      now: 'à l’instant',
      minutes: 'il y a {count} minute|il y a {count} minutes',
      hours: 'il y a {count} heure|il y a {count} heures',
      yesterday: 'hier',
      yesterdayAt: 'hier à {time}',
      days: 'il y a {count} jour|il y a {count} jours',
      thisMorning: 'ce matin',
      date: 'le {date}',
      unknown: 'à une date inconnue',
    },
    // One organisation
    detailTitle: 'Organisation',
    newTitle: 'Nouvelle organisation',
    createdBy: 'Créée par',
    owner: 'Responsable',
    approvedOn: 'Organisation validée {when}',
    refusedTitle: 'Refusée {when}',
    withdrawnTitle: 'Validation retirée {when}',
    reason: 'Motif : {reason}',
    noReason: 'Aucun motif n’a été enregistré.',
    closed: 'Cette organisation est fermée : il n’y a plus rien à décider.',
    missingTitle: 'Ce qui manque sur la page',
    /** Joined by commas into one sentence: « Aucune photo, aucune adresse, aucun contact. ». */
    missing: {
      photo: 'aucune photo',
      description: 'aucune description',
      city: 'aucune ville',
      address: 'aucune adresse',
      point: 'aucun emplacement sur la carte',
      contact: 'aucun contact',
    },
    refuse: 'Refuser',
    approve: 'Valider',
    approveAgain: 'Valider à nouveau',
    approvedToast: 'Organisation validée',
    /** What is no longer as the administrator read it, by what changed. */
    changedMeanwhile: {
      name: 'Le nom a changé depuis que tu as ouvert cette page. Relis-la avant de décider.',
      kind: 'Le type a changé depuis que tu as ouvert cette page. Relis-la avant de décider.',
      both: 'Le nom et le type ont changé depuis que tu as ouvert cette page. Relis-la avant de décider.',
    },
    openPublicPage: 'Voir la page publique',
    withdraw: 'Retirer la validation',
    // One change request
    changeTitle: 'Demande de changement',
    changeSent: 'Demande envoyée {when}',
    whatChanges: 'Ce qui change',
    currentName: 'Nom actuel',
    formerName: 'Ancien nom',
    requestedName: 'Nom demandé',
    sameName: 'Nom (ne change pas)',
    currentKind: 'Type actuel',
    formerKind: 'Ancien type',
    requestedKind: 'Type demandé',
    sameKind: 'Type (ne change pas)',
    requestedBy: 'Demandé par',
    openOrganization: 'Voir la page de l’organisation',
    earlierRequests: 'Demandes précédentes',
    noEarlierRequest: 'Aucune demande précédente.',
    earlier: {
      name: 'Nom demandé le {date}',
      kind: 'Type demandé le {date}',
      both: 'Nom et type demandés le {date}',
    },
    /** The same once accepted: what the request replaced. */
    earlierAccepted: {
      name: 'Nom demandé le {date}, à la place de « {name} »',
      kind: 'Type demandé le {date}, à la place de « {kind} »',
      both: 'Nom et type demandés le {date}, à la place de « {name} » et « {kind} »',
    },
    accept: 'Accepter',
    acceptedToast: 'Changement accepté',
    /** Why a request no longer waits, when someone else answered it. */
    notWaiting: {
      justWithdrawn: 'Cette demande n’attend plus ta réponse : le responsable vient de l’annuler.',
      Withdrawn: 'Cette demande n’attend plus ta réponse : le responsable l’a annulée.',
      Accepted: 'Cette demande n’attend plus ta réponse : un autre administrateur l’a acceptée.',
      Declined: 'Cette demande n’attend plus ta réponse : un autre administrateur l’a refusée.',
      Cancelled: 'Cette demande n’attend plus ta réponse : l’organisation a fermé.',
    },
    /** `organization.changed_since_review` on a request: reading it again would not make it acceptable. */
    changeOutdated:
      'Le nom ou le type a changé depuis cette demande. Tu ne peux plus l’accepter, seulement la refuser.',
    // Refusing, withdrawing
    refuseTitle: 'Refuser l’organisation',
    refuseExplanation:
      'Le responsable reçoit une notification avec ton motif, et le retrouve sur la page. Il pourra la corriger et demander une nouvelle validation.',
    refusedSection: 'L’organisation',
    refusedName: 'Nom',
    refusedKind: 'Type',
    notToRefuse: 'Cette organisation n’attend plus ta réponse.',
    declineTitle: 'Refuser le changement',
    declineExplanation:
      'Le responsable reçoit une notification avec ton motif, et le retrouve sur la page. Les autres membres ne le voient pas.',
    declinedSection: 'Le changement demandé',
    why: 'Pourquoi ?',
    reasonLabel: 'Motif',
    reasonHint: 'Entre {min} et {max} caractères.',
    reasonLength: 'Écris un motif de {min} à {max} caractères.',
    refusePlaceholder: 'Par exemple : ajoute une adresse et un téléphone.',
    declinePlaceholder: 'Par exemple : complète la description, puis refais la demande.',
    sendRefusal: 'Envoyer le refus',
    withdrawEffectsTitle: 'Ce qui va se passer',
    withdrawEffects: [
      'La page disparaît pour tout le monde, sauf ses membres et l’équipe Uzu.',
      'Personne ne peut plus s’inscrire à ses balades.',
      'Ses balades déjà prévues restent visibles sous son nom, avec leurs inscrits, tant que l’organisateur ne les annule pas.',
      'Ses balades de chaque semaine s’arrêtent. Une nouvelle validation ne relance pas celles déjà arrêtées.',
      'Le responsable reçoit ton motif et peut demander une nouvelle validation.',
    ],
    withdrawReasonHint: 'Entre {min} et {max} caractères. Seul le responsable le lit.',
    withdrawPlaceholder: 'Par exemple : les photos montrent un autre club.',
    notToWithdraw: 'Cette organisation n’est plus validée.',
    withdrawConfirmTitle: 'Retirer cette validation ?',
    withdrawConfirmMessage:
      'La page de « {name} » disparaît tout de suite pour les visiteurs. Tu pourras la valider à nouveau.',
    withdrawConfirm: 'Retirer',
    openProfile: 'Ouvrir le profil de {name}',
    deletedAccount: 'Compte supprimé',
  },
  homeArea: {
    entry: 'Ma zone',
    title: 'Ma zone',
    intro:
      'Indique où tu habites, à peu près, pour trouver des balades et des personnes près de chez toi. C’est facultatif.',
    privacyTitle: 'Ce qui est enregistré, ce qui est montré',
    privacy: [
      'Ce qui est enregistré : ta commune et un point arrondi par le serveur au centre d’une zone d’environ 2 km. Ton point exact n’est jamais conservé.',
      'Ce que voient les autres : ta commune, sur ton profil. Un repère placé au hasard dans ta zone n’apparaît sur la carte que si tu choisis d’y apparaître comme gardien, ou si tu publies une demande de garde. Jamais ton adresse.',
      'Ta position n’est envoyée que lorsque tu enregistres ta zone. Tu peux la supprimer à tout moment : tu disparais alors de la carte.',
    ],
    pointLabel: 'Où habites-tu ?',
    pointHint:
      'Touche la carte ou déplace le repère. Seule une zone arrondie sera enregistrée, pas ce point.',
    mapA11y: 'Carte pour choisir ma zone',
    pointRequired: 'Place le repère sur la carte.',
    locationDenied:
      'La localisation n’est pas disponible : place le repère à la main sur la carte, elle reste utilisable.',
    label: 'Commune',
    labelHint: 'Proposée d’après la carte. Tu peux la modifier.',
    labelSuggesting: 'Recherche de la commune…',
    labelUnavailable: 'La commune n’a pas pu être proposée : saisis-la toi-même.',
    labelLength: 'Entre {min} et {max} caractères.',
    save: 'Enregistrer ma zone',
    savedTitle: 'Ta zone',
    savedLabel: 'Les autres membres voient : {label}',
    savedMapA11y: 'Carte de ma zone, cercle d’environ {radius}',
    circleNote:
      'Le cercle est la zone enregistrée, d’un rayon d’environ {radius}. Ta position exacte n’est pas conservée.',
    edit: 'Modifier ma zone',
    remove: 'Supprimer ma zone',
    removeConfirmTitle: 'Supprimer ta zone ?',
    removeConfirmMessage:
      'Ta commune ne sera plus affichée, tu ne seras plus montré sur la carte et l’application n’utilisera plus ta zone. Tes demandes de garde déjà publiées gardent leur zone. Tu pourras en choisir une autre quand tu veux.',
    removeConfirm: 'Supprimer',
  },
  settings: {
    title: 'Réglages',
    blocked: 'Personnes bloquées',
    terms: 'Conditions d’utilisation',
    privacy: 'Politique de confidentialité',
    deleteAccount: 'Supprimer mon compte',
    suspendedTitle: 'Compte suspendu',
    suspendedMessage:
      'Ton compte est suspendu : tu peux consulter l’application et supprimer ton compte, mais les autres actions (s’inscrire, organiser, écrire, modifier) sont désactivées. Si tu penses à une erreur, contacte l’équipe Uzu.',
  },
  deleteAccount: {
    title: 'Supprimer mon compte',
    intro: 'Cette action est définitive. Voici ce qui se passe quand tu supprimes ton compte :',
    consequences: [
      'Tes balades à venir sont annulées et les personnes inscrites sont prévenues.',
      'Tes souvenirs, leurs photos et leurs pattes sont supprimés. Ta photo de profil, ta zone, ton profil de gardien et tes centres d’intérêt aussi.',
      'Tes amitiés et tes demandes d’ami sont supprimées, des deux côtés.',
      'Tes demandes de garde sont annulées, ainsi que tes candidatures et les gardes que tu devais assurer : les personnes concernées sont prévenues.',
      'Les avis que tu as reçus sont supprimés ; ceux que tu as écrits restent, sans ton nom.',
      'Si tu es propriétaire d’un chien, son rôle passe au copropriétaire le plus ancien ; sans copropriétaire, le chien est supprimé. Tu quittes les autres chiens.',
      'Tes inscriptions, tes appareils, tes blocages et tes adhésions à des organisations sont supprimés. Les organisations dont tu es le seul responsable sont fermées.',
      'Tes messages dans les discussions et tes commentaires restent visibles, sans ton nom (« Compte supprimé »). Tes balades restent dans l’historique des autres personnes, sans organisateur.',
      'Tes signalements sont conservés, sans ton nom.',
      'Tu es déconnecté. Si tu te reconnectes avec le même compte Apple ou Google, tu repartiras d’un compte neuf. Seule exception : si ton compte est suspendu, ou si une personne t’a bloqué, une empreinte de ton identifiant de connexion, qui ne permet pas de le retrouver, est gardée 12 mois au plus, pour que la suspension ou le blocage s’applique de nouveau.',
    ],
    confirmWord: 'SUPPRIMER',
    confirmField: 'Confirmation',
    /** Above the button, while it is disabled; also the hint of the field for a screen reader. */
    confirmReason: 'Écris {word} pour confirmer.',
    submit: 'Supprimer définitivement mon compte',
    failed: 'Le compte n’a pas pu être supprimé.',
  },
  legal: legalFr,
  a11y: {
    avatarOf: 'Photo de {name}',
    photo: 'Photo',
    loading: 'Chargement en cours',
    mascot: 'Uzu',
  },
  enums: {
    DogSize: { Small: 'Petit', Medium: 'Moyen', Large: 'Grand' },
    Sociability: { Easygoing: 'À l’aise', Selective: 'Sélectif', Reserved: 'Réservé' },
    Reactivity: { None: 'Aucune', Mild: 'Légère', Strong: 'Marquée' },
    LeashHabit: { OnLeash: 'En laisse', LongLine: 'En longe', OffLeash: 'En liberté' },
    DogLegalCategory: { None: 'Aucune', Category1: 'Catégorie 1', Category2: 'Catégorie 2' },
    LeashRule: { LeashRequired: 'Laisse obligatoire', OffLeashAllowed: 'Liberté possible' },
    WalkAccess: { Open: 'Ouverte', Approval: 'Sur approbation' },
    WalkStatus: { Scheduled: 'Prévue', Cancelled: 'Annulée' },
    RegistrationStatus: {
      Pending: 'En attente',
      Accepted: 'Acceptée',
      Declined: 'Refusée',
      Cancelled: 'Annulée',
    },
    OrganizationKind: {
      Club: 'Club',
      Educator: 'Éducateur',
      Kennel: 'Pension',
      OtherProfessional: 'Autre professionnel',
    },
    OrganizationStatus: {
      Pending: 'En attente',
      Approved: 'Validée',
      Rejected: 'Refusée',
      Closed: 'Fermée',
    },
    /** `Withdrawn`: taken back by the owner. `Cancelled`: the organisation closed. */
    OrganizationChangeRequestStatus: {
      Pending: 'En attente',
      Accepted: 'Acceptée',
      Declined: 'Refusée',
      Withdrawn: 'Annulée',
      Cancelled: 'Annulée',
    },
    DogMemberRole: { Owner: 'Propriétaire', Carer: 'Gardien régulier' },
    DogMyRole: {
      PrimaryOwner: 'Propriétaire',
      CoOwner: 'Copropriétaire',
      Carer: 'Gardien régulier',
    },
    BroughtAs: { Owner: 'Propriétaire', RegularCarer: 'En garde', OneOffCarer: 'En garde' },
    MembershipRole: { Owner: 'Responsable', Educator: 'Éducateur', Member: 'Membre' },
    MembershipStatus: { Pending: 'En attente', Accepted: 'Accepté', Declined: 'Refusé' },
    ReportType: {
      IncidentNoInjury: 'Incident sans blessure',
      Altercation: 'Altercation',
      BiteOrInjury: 'Morsure ou blessure',
      HumanBehavior: 'Comportement d’un humain',
      InappropriateContent: 'Contenu inapproprié',
      Spam: 'Spam',
      Harassment: 'Harcèlement',
      PrivacyViolation: 'Atteinte à la vie privée',
    },
    ReportContentKind: {
      Message: 'Message',
      Souvenir: 'Souvenir',
      Photo: 'Photo',
      Comment: 'Commentaire',
      CareRequest: 'Demande de garde',
      Review: 'Avis',
      FriendRequest: 'Demande d’ami',
    },
    ReportStatus: { Open: 'Ouvert', Reviewed: 'Examiné', Closed: 'Clos' },
    UserStatus: { Active: 'Actif', Suspended: 'Suspendu' },
    InterestTag: {
      Hiking: 'Randonnée',
      Canicross: 'Canicross',
      Training: 'Éducation',
      Agility: 'Agility',
      Swimming: 'Baignade',
      Nature: 'Nature',
      CityWalks: 'Balades en ville',
      Puppies: 'Chiots',
      SeniorDogs: 'Chiens âgés',
      Adoption: 'Adoption',
      Photography: 'Photo',
      DogSports: 'Sports canins',
    },
    Housing: { House: 'Maison', Apartment: 'Appartement', Other: 'Autre' },
    CareKind: {
      OneOffWalk: 'Promenade',
      DayCare: 'Garde à la journée',
      OvernightCare: 'Garde avec nuits',
    },
    CarePlace: { CarerHome: 'Chez le gardien', OwnerHome: 'Chez le propriétaire' },
    CareRequestStatus: {
      Open: 'Ouverte',
      Confirmed: 'Confirmée',
      Cancelled: 'Annulée',
      Expired: 'Expirée',
      Completed: 'Terminée',
    },
    CareApplicationOrigin: { Invited: 'Invitation', Applied: 'Candidature' },
    CareApplicationStatus: {
      Pending: 'En attente',
      Accepted: 'Acceptée',
      Declined: 'Refusée',
      Withdrawn: 'Retirée',
    },
    CareStatus: { Scheduled: 'Prévue', Completed: 'Terminée', Cancelled: 'Annulée' },
    MyCareRole: { Owner: 'Mes demandes', Carer: 'Mes gardes' },
    FriendshipState: {
      None: 'Ajouter en ami',
      RequestSent: 'Demande envoyée',
      RequestReceived: 'Demande reçue',
      Friend: 'Ami',
    },
    FriendRequestDirection: { Received: 'Demandes reçues', Sent: 'Demandes envoyées' },
    SouvenirAudience: { Members: 'Tous les membres', Friends: 'Amis seulement' },
    FriendSuggestionReason: {
      WalkedTogether: 'Vous avez marché ensemble',
      FriendsOfFriends: 'Amis en commun',
    },
    ConversationKind: { Walk: 'Balade', Direct: 'Privée', Care: 'Garde' },
    ConversationFilter: { All: 'Toutes', Walks: 'Balades', Direct: 'Privées', Care: 'Gardes' },
    PlaceKind: {
      Carer: 'Gardiens',
      Kennel: 'Pensions',
      Professional: 'Professionnels',
      Club: 'Clubs et éducateurs',
      CareRequest: 'Demandes',
    },
    DayOfWeek: {
      Monday: 'Lundi',
      Tuesday: 'Mardi',
      Wednesday: 'Mercredi',
      Thursday: 'Jeudi',
      Friday: 'Vendredi',
      Saturday: 'Samedi',
      Sunday: 'Dimanche',
    },
  } satisfies { [E in EnumName]: Record<EnumValue<E>, string> },
  /** Messages for the stable `code` extension of API problem responses (spec §1, §4). */
  errors: {
    'photo.too_large': 'Cette photo est trop lourde (5 Mo au maximum).',
    'photo.unsupported_type': 'Ce format n’est pas accepté. Utilise une photo JPEG, PNG ou WebP.',
    'photo.not_found': 'Cette photo n’existe plus.',
    'carer.home_area_required':
      'Pour te montrer sur la carte, indique d’abord ta zone (où tu habites, à peu près).',
    'photo.draft_limit':
      'Tu as déjà 20 photos en attente d’être publiées. Utilise-les ou supprime-en avant d’en ajouter d’autres.',
    'request.too_large':
      'Ce que tu essaies d’envoyer est trop volumineux. Raccourcis tes textes et réessaie.',
    'request.invalid':
      'La demande n’a pas pu être comprise. Vérifie ce que tu as saisi et réessaie ; si le problème revient, mets l’application à jour.',
    'request.unsupported_media_type': 'Ce type de fichier n’est pas accepté.',
    'rate_limit.exceeded': 'Trop de demandes d’un coup. Réessaie dans un instant.',
    'auth.forbidden': 'Tu n’as pas accès à cette action.',
    'health.database_unavailable': 'Le service rencontre un problème. Réessaie dans un instant.',
    'demo.generation_running':
      'Les données de démonstration sont déjà en cours de génération. Patiente quelques minutes.',
    'demo.photo_pack_unavailable':
      'Le lot de photos de démonstration n’a pas pu être lu. Réessaie dans un instant.',
    'dog.not_found': 'Ce chien n’existe pas ou plus.',
    'dog.forbidden': 'Tu n’as pas le droit de faire cela avec ce chien.',
    'dog.size_in_use':
      'Ce chien est inscrit à une balade à venir qui n’accepte pas ce gabarit. Annule d’abord son inscription à cette balade, puis change son gabarit.',
    'dog.limit_reached':
      'Tu as atteint le maximum de 20 chiens. Supprime un chien avant d’en ajouter un autre.',
    'dog.last_owner':
      'Tu es le seul propriétaire de ce chien : tu ne peux pas le quitter, mais tu peux le supprimer.',
    'dog.not_primary_owner':
      'Seul le propriétaire du chien peut faire cela : le supprimer, inviter ou retirer un copropriétaire, ou transmettre son rôle.',
    'dog.target_not_owner':
      'Le rôle de propriétaire ne peut être transmis qu’à un copropriétaire de ce chien.',
    'dog.cannot_remove_primary':
      'Le propriétaire ne peut pas être retiré : il peut transmettre son rôle, puis quitter le chien.',
    'dog.member_not_found': 'Cette personne ne s’occupe plus de ce chien.',
    'dog.already_member': 'Tu fais déjà partie des humains de ce chien.',
    'dog.carer_limit_reached':
      'Tu t’occupes déjà de 30 chiens comme gardien. Quitte-en un avant d’en accepter un autre.',
    'invitation.limit_reached':
      'Ce chien a déjà 10 invitations en attente. Annule-en une, ou attends qu’elle soit acceptée, avant d’en créer une autre.',
    'invitation.not_found':
      'Cette invitation n’existe pas ou a été annulée. Demande un nouveau lien.',
    'invitation.already_used': 'Cette invitation a déjà été utilisée. Demande un nouveau lien.',
    'invitation.expired': 'Cette invitation a expiré. Demande un nouveau lien.',
    'user.not_found': 'Cette personne n’existe pas ou plus.',
    'auth.invalid_token': 'La connexion a été refusée. Réessaie.',
    'auth.unauthenticated': 'Ta session a expiré. Reconnecte-toi.',
    'walk.not_found': 'Cette balade n’existe pas ou plus.',
    'walk.forbidden': 'Seul l’organisateur peut faire cela sur cette balade.',
    'walk.size_in_use':
      'Un chien déjà accepté a ce gabarit : tu ne peux pas le retirer des gabarits admis.',
    'registration.not_found': 'Cette inscription n’existe pas ou plus.',
    'registration.forbidden': 'Cette inscription ne te concerne pas.',
    'registration.not_active': 'Cette inscription est déjà annulée ou refusée.',
    'walk.full': 'Cette balade est complète.',
    'walk.size_not_allowed': 'Le gabarit de ce chien n’est pas admis sur cette balade.',
    'registration.duplicate': 'Ce chien est déjà inscrit à cette balade.',
    'walk.not_open':
      'Cette balade n’accepte plus d’inscription : elle est annulée, déjà commencée, ou son organisation n’est plus validée.',
    'walk.members_only': 'Cette balade est réservée aux membres de l’organisation.',
    'walk.organization_forbidden':
      'Tu ne peux pas organiser de balade au nom de cette organisation : il faut en être le responsable ou un éducateur, et qu’elle soit validée.',
    'organization.not_found': 'Cette organisation n’existe pas ou plus.',
    'organization.forbidden': 'Tu n’as pas le droit de faire cela dans cette organisation.',
    'organization.closed': 'Cette organisation est fermée : elle ne peut plus être modifiée.',
    'organization.review_required':
      'Le nom et le type d’une organisation déjà validée ne peuvent plus être modifiés directement. Pour en changer, passe par « Demander un changement ».',
    'organization.changed_since_review':
      'Le nom ou le type a changé depuis que tu as ouvert cette page. Relis-la avant de décider.',
    // The forms that send it say it for their own decision (`notToRefuse`, `notToWithdraw`).
    'organization.decided_meanwhile':
      'L’état de cette organisation a changé depuis que tu as ouvert cette page. Relis-la avant de décider.',
    'organization.not_rejected':
      'Cette organisation n’est plus refusée : tu n’as pas besoin de demander une nouvelle validation.',
    'organization.photo_limit':
      'Une organisation peut avoir 10 photos au maximum. Supprime-en une avant d’en ajouter une autre.',
    'organization.not_approved': 'Cette organisation n’est pas encore validée.',
    'organization.too_many_pending':
      'Tu as déjà trois organisations en attente de validation. Attends qu’une soit traitée avant d’en demander une autre.',
    'organization_change.not_found': 'Cette demande de changement n’existe pas ou plus.',
    'organization_change.already_pending': 'Une demande est déjà en attente.',
    'organization_change.not_pending': 'Cette demande n’attend plus de réponse.',
    'organization_change.unchanged': 'Change le nom ou le type pour envoyer la demande.',
    'membership.duplicate':
      'Tu as déjà une demande en cours, ou tu fais déjà partie de cette organisation.',
    'membership.not_found': 'Cette adhésion n’existe pas ou plus.',
    'membership.not_pending': 'Cette demande a déjà reçu une réponse.',
    'membership.owner_role': 'Le rôle du responsable ne peut pas être modifié.',
    'membership.not_accepted':
      'Cette personne n’est pas encore membre : accepte d’abord sa demande.',
    'membership.sole_owner':
      'Tu es le seul responsable de cette organisation : tu ne peux pas la quitter.',
    'block.self': 'Tu ne peux pas te bloquer toi-même.',
    'report.self': 'Tu ne peux pas te signaler toi-même.',
    'report.duplicate':
      'Tu as déjà signalé ce contenu : l’équipe Uzu va le lire, tu n’as rien d’autre à faire.',
    'report.no_content': 'Ce signalement ne vise aucun contenu, ou ce contenu n’existe plus.',
    'report.content_purged':
      'Ce contenu ne peut plus être restauré : ses fichiers ont déjà été effacés.',
    'conversation.not_found': 'Cette discussion n’existe pas ou plus.',
    'conversation.not_allowed':
      'Tu ne peux pas écrire à cette personne : envoie-lui d’abord une demande d’ami.',
    'souvenir.not_found': 'Ce souvenir n’est plus disponible.',
    'souvenir.forbidden': 'Seul l’auteur du souvenir peut faire cela.',
    'souvenir.walk_not_attended':
      'Tu ne peux lier un souvenir qu’à une balade où tu étais, et qui a déjà commencé.',
    'souvenir.last_photo':
      'C’est la dernière photo du souvenir : supprime le souvenir pour la retirer.',
    'comment.not_found': 'Ce commentaire n’existe pas ou plus.',
    'comment.forbidden':
      'Seuls l’auteur du commentaire et l’auteur du souvenir peuvent le supprimer.',
    'care.not_found': 'Cette demande de garde n’existe pas ou plus.',
    'care.forbidden':
      'Tu ne peux pas faire cela pour cette garde : seuls les propriétaires et copropriétaires de chaque chien demandent une garde, et chacun ne répond qu’à ce qui le concerne.',
    'care.invalid_period':
      'Ces dates ne conviennent pas : une promenade dure 3 h au maximum, une garde à la journée 14 h le même jour, une garde avec nuits de 1 à 30 nuits, dans les 6 prochains mois.',
    'care.home_area_required':
      'Pour publier ta demande, indique d’abord ta zone (où tu habites, à peu près).',
    'care.already_applied': 'Tu t’es déjà proposé pour cette demande.',
    'care.not_open': 'Cette demande n’est plus ouverte : quelqu’un a peut-être déjà été choisi.',
    'care.application_not_pending': 'Cette candidature a déjà reçu une réponse ou a été retirée.',
    'care.not_cancellable': 'Cette garde est déjà terminée ou annulée.',
    'care.not_in_series': 'Cette demande ne se répète pas, ou sa répétition est déjà arrêtée.',
    'review.not_found': 'Cet avis n’existe pas ou plus.',
    'review.forbidden':
      'Seuls la personne qui a demandé la garde et celle qui l’a assurée peuvent laisser un avis.',
    'review.not_open':
      'Tu pourras laisser un avis dès qu’une garde de cette demande sera terminée.',
    'review.duplicate':
      'Tu as déjà laissé un avis sur cette demande : il n’y a rien d’autre à faire.',
    'review.window_closed': 'Le délai de 14 jours pour laisser un avis est dépassé.',
    'friend.not_found': 'Cette demande d’ami n’existe pas ou plus.',
    'friend.self': 'Tu ne peux pas te demander toi-même en ami.',
    'friend.already_requested':
      'Tu as déjà envoyé une demande à cette personne. Il n’y a rien d’autre à faire que d’attendre sa réponse.',
    'friend.already_friends': 'Vous êtes déjà amis.',
    'friend.pending_limit':
      'Tu as déjà 30 demandes d’ami en attente. Annule-en une, ou attends une réponse, avant d’en envoyer d’autres.',
    'friend.list_private': 'Seuls les amis de cette personne peuvent voir sa liste d’amis.',
    'report.not_found': 'Ce signalement n’existe pas.',
    'admin.forbidden': 'Cette action est réservée à l’équipe Uzu.',
    'admin.self_suspension': 'Tu ne peux pas suspendre ton propre compte.',
    'walk.not_in_series': 'Cette balade ne fait pas partie d’une série hebdomadaire.',
    'message.forbidden':
      'Seuls l’organisateur et les personnes dont le chien est accepté accèdent à la discussion.',
    'walk.capacity_below_registered':
      'Le nombre maximum de chiens ne peut pas être inférieur au nombre de chiens déjà acceptés.',
    'account.suspended': 'Ton compte est suspendu : tu ne peux plus rien modifier.',
    'calendar_feed.not_enabled':
      'La synchronisation avec ton calendrier n’est pas activée. Active-la d’abord.',
    'validation.failed': 'Certains champs sont invalides. Vérifie le formulaire.',
    notFound: 'Cet élément n’existe pas ou plus.',
    forbidden: 'Tu n’as pas accès à cette action.',
    server: 'Le service rencontre un problème. Réessaie dans un instant.',
    network: 'Impossible de joindre le serveur. Vérifie ta connexion internet.',
    timeout: 'Le serveur met trop de temps à répondre. Vérifie ta connexion et réessaie.',
    tooManyRequests: 'Trop de demandes d’un coup. Réessaie dans un instant.',
    /** `Retry-After` of a 429, in seconds. */
    tooManyRequestsIn: 'Trop de demandes d’un coup. Réessaie dans {seconds} s.',
    unexpected:
      'Un problème est survenu dans l’application. Réessaie ; s’il persiste, redémarre-la.',
    generic: 'Une erreur est survenue. Réessaie.',
    /** Startup screen of a distribution build whose API address is missing or not https. */
    configTitle: 'Application mal configurée',
    configMissingApiUrl:
      'L’adresse du serveur Uzu n’est pas renseignée dans cette version de l’application. Elle ne peut rien charger : installe une version corrigée.',
    configInsecureApiUrl:
      'L’adresse du serveur Uzu de cette version n’est pas sécurisée (https). Par prudence, l’application ne s’y connecte pas : installe une version corrigée.',
  },
} as const;

export type Strings = typeof fr;
export type ApiErrorCode = Exclude<
  keyof Strings['errors'],
  | 'notFound'
  | 'forbidden'
  | 'server'
  | 'network'
  | 'timeout'
  | 'tooManyRequests'
  | 'tooManyRequestsIn'
  | 'unexpected'
  | 'generic'
  | 'configTitle'
  | 'configMissingApiUrl'
  | 'configInsecureApiUrl'
>;
