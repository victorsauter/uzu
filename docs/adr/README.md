# Décisions d'architecture (ADR)

Chaque fichier consigne une décision technique : son contexte, ce qui est décidé, ce que cela entraîne et ce qui a été écarté.

| N° | Décision | Statut |
| --- | --- | --- |
| [0001](0001-consigner-les-decisions.md) | Consigner les décisions d'architecture dans des ADR | Accepté |
| [0002](0002-depot-dogo.md) | Développer l'application dans le dépôt `dogo` | Accepté |
| [0003](0003-mobile-react-native-expo.md) | Application mobile native avec React Native et Expo | Accepté |
| [0004](0004-api-dotnet.md) | API en .NET 10, code organisé par fonctionnalité | Accepté |
| [0005](0005-postgresql-postgis.md) | PostgreSQL et PostGIS pour les données | Accepté |
| [0006](0006-connexion-apple-google.md) | Connexion par Apple ou Google uniquement | Accepté |
| [0007](0007-client-api-openapi.md) | Client mobile généré depuis la description OpenAPI | Accepté |
| [0008](0008-notifications-sans-temps-reel.md) | Notifications push, sans temps réel | Accepté |
| [0009](0009-jetons-de-session.md) | Jetons de session : jeton d'accès JWT court et jeton de rafraîchissement rotatif | Accepté |
| [0010](0010-stockage-des-photos.md) | Photos stockées sur le disque du serveur, derrière une interface | Accepté |
| [0011](0011-conventions-api.md) | Conventions de code de l'API : fonctionnalités, erreurs, OpenAPI et tests | Accepté |
| [0012](0012-navigation-expo-router.md) | Navigation par fichiers avec Expo Router | Accepté |
| [0013](0013-client-api-et-donnees.md) | Client d'API typé et cache des données avec TanStack Query | Accepté |
| [0014](0014-session-mobile.md) | Session mobile : stockage sécurisé et renouvellement unique du jeton | Accepté |
| [0015](0015-concurrence-des-inscriptions.md) | Capacité des balades : verrou sur la ligne de la balade et index unique partiel | Accepté |
| [0017](0017-ecrans-empiles-sur-les-onglets.md) | Écrans empilés au-dessus des onglets | Accepté |
| [0018](0018-connexion-native-chargee-a-la-demande.md) | Connexion Apple et Google : modules natifs chargés à la demande | Accepté |
| [0019](0019-notifications-et-taches-planifiees.md) | Notifications et tâches planifiées : file en mémoire, boucle périodique, rappels au plus une fois | Accepté |
| [0020](0020-administration-par-e-mails-configures.md) | Administration : comptes désignés par leur e-mail dans la configuration, points d'entrée `/admin` sans écran | Accepté |
| [0021](0021-carte-et-position-mobile.md) | Carte et position dans l'application mobile | Accepté |
| [0022](0022-notifications-push-mobile.md) | Notifications push mobile : module chargé seulement avec un projet EAS, indisponibilité silencieuse | Accepté |
| [0023](0023-suppression-de-compte.md) | Suppression de compte : suppression réelle en une transaction, balades conservées sans organisateur | Accepté |
| [0025](0025-pages-legales-hors-garde.md) | Pages légales hors de la garde d'authentification | Accepté |
| [0026](0026-ordre-de-declaration-des-ecrans.md) | Écrans déclarés dans l'ordre de tri d'Expo Router | Accepté |
| [0027](0027-donnees-de-demonstration.md) | Données de démonstration : fonctionnalité de développement, générée par l'API, photos téléchargées à la génération | Accepté |
| [0028](0028-balades-carte-et-panneau-coulissant.md) | Onglet Balades : deux vues au choix, panneau coulissant par défaut | Accepté |
| [0029](0029-menus-ancres-et-finition-native.md) | Filtres en pastilles-menus ancrées, menu natif d'iOS par `@expo/ui`, matériaux et retour haptique | Accepté |
| [0030](0030-charte-graphique-uzu.md) | Charte graphique « Uzu » : blanc cassé, fauve et noir, couleurs du pelage d'un Jack Russell | Accepté |
| [0031](0031-durcissement-de-l-api.md) | Durcissement de l'API : environnements en liste blanche, limitation de débit, en-têtes transférés | Proposé |
| [0032](0032-nettoyage-des-photos.md) | Nettoyage des photos : décodage et réencodage côté serveur (SkiaSharp), HEIC refusé, cache privé ; précise l'ADR 0010 | Proposé |
| [0033](0033-fin-de-session-et-delais-reseau.md) | Mobile : fin de session expliquée, persistance sûre de la session, délais réseau et configuration de distribution (précise 0014 et 0022) | Proposé |
| [0034](0034-robustesse-des-ecrans.md) | Robustesse des écrans : cache cumulatif du fil, écritures sans attente, navigation conditionnée au focus | Proposé |
| [0035](0035-rotation-des-jetons-delai-de-grace.md) | Rotation des jetons de rafraîchissement : familles, délai de grâce, révocation par famille et purge ; précise l'ADR 0009 | Proposé |
| [0036](0036-suspension-et-signalements.md) | Suspension d'un compte (geler, annuler, laisser partir) et notification push des signalements ; précise les ADR 0020 et 0023 | Proposé |
| [0037](0037-organisations-gelees-et-blocage-indiscernable.md) | Organisation non validée : balades gelées sans annulation ; blocage indiscernable d'une balade complète (`walk.full`) ; écritures concurrentes par conditions sur le statut et verrous de lignes (chiens puis balade) ; précise l'ADR 0015 | Proposé |
| [0038](0038-image-et-migrations-en-production.md) | Image de l'API et migrations en production : image .NET Ubuntu non root, bundle EF Core lancé à chaque déploiement | Proposé |
| [0039](0039-profils-de-build-eas.md) | Profils de build EAS : variables d'environnement EAS, numéros de build distants, TestFlight par le profil `preview`, garde-fou de distribution | Proposé |
| [0040](0040-navigation-gardee-et-rafraichissement-apres-refus.md) | Navigation gardée contre les appuis répétés, rafraîchissement après un refus 404 ou 409, mise en page qui suit la taille du texte | Proposé |
| [0041](0041-nom-de-l-application-uzu.md) | Nom de l'application : Uzu (`com.victorsauter.uzu`, schéma `uzu://`, slug `uzu`) ; le dépôt et le code gardent `dogo` | Accepté |
| [0042](0042-chien-relie-a-plusieurs-humains.md) | Un chien relié à plusieurs humains : liens `DogMember` (rôle `Owner`), invitation par lien `uzu://`, droits égaux, plafond de 20 chiens par humain ; précise les ADR 0023 et 0037 | Proposé |
| [0043](0043-demo-hebergee.md) | Démo hébergée gratuitement : environnement `Demo`, photos en stockage S3, Render et Supabase ; précise les ADR 0010, 0027, 0031 et 0038 | Proposé |
| [0044](0044-logo-et-icone-uzu.md) | Logo, icône et écran de démarrage : la tête de la Jack Russell du porteur du produit en aplats, sur fond sable ; source SVG et export vérifié par script ; précise l'ADR 0030 | Accepté |
| [0045](0045-renommage-du-code-en-uzu.md) | Renommage du code en Uzu : namespaces, projets .NET, fichiers et dossier local ; la base, les conteneurs, les variables de configuration et les jetons gardent `dogo` ; remplace en partie les ADR 0002 et 0041 | Accepté |
| [0046](0046-multiple-photos-and-object-storage.md) | Multiple photos, thumbnails and object storage in production: `Photo` entity, drafts purged after 24 h, 640 px thumbnail, EU-hosted S3 storage in production; refines ADRs 0010, 0032 and 0043 | Proposed |
| [0047](0047-approximate-area-for-individuals.md) | Approximate area for individuals: server-rounded grid cell (`HomeArea:CellSizeKm`), raw position never stored or logged, circle display, opt-in map presence; refines ADR 0021 | Proposed |
| [0048](0048-mutual-blocking-and-content-hiding.md) | Mutual blocking and content hiding: both directions, indistinguishable 404 answers, walks keep the V1 rule, blocking deletes friendship; refines ADR 0037 | Proposed |
| [0049](0049-content-reports-and-moderation.md) | Content reports, reversible removal and in-app moderation screen: polymorphic target with snapshot, reason sent to the author, `report_created` link; refines ADRs 0020 and 0036 | Proposed |
| [0050](0050-dog-roles-three-levels.md) | Dog roles, three levels: primary owner (creator), co-owner, regular carer (`Carer`), nine-row rights matrix, role passes to the oldest co-owner; partly supersedes ADR 0042 | Proposed |
| [0051](0051-souvenirs-and-feed.md) | Souvenirs and a feed computed on read: single content object, `Members` or `Friends` audience, no fan-out, cursor-paginated union of queries, automatic cards | Proposed |
| [0052](0052-unified-messaging.md) | Unified messaging: `Conversation` and `ConversationMember`, direct conversation between friends or people sharing a walk or care request, read markers; ADR 0008 confirmed; refines ADR 0008 | Proposed |
| [0053](0053-care-between-members.md) | Care between members: requests, applications, confirmed cares, temporary rights, weekly series, automatic completion, lock on acceptance, double-blind reviews | Proposed |
| [0054](0054-unified-map-and-typed-organizations.md) | Unified map and typed organizations: `GET /places` next to `GET /walks`, pin types and color tokens, `OrganizationKind` with exact point, Panel and List views kept; refines ADRs 0021, 0028 and 0030 | Proposed |
| [0055](0055-five-tab-navigation.md) | Five-tab navigation: `index`, `feed`, `mine`, `inbox`, `profile` in Expo Router sort order; walk thread renamed walk discussion; refines ADRs 0026 and 0028 | Proposed |
| [0056](0056-friends-and-friend-requests.md) | Friends and friend requests: `Friendship` by mutual request, silent ignore, blocking indistinguishable, social proof, suggestions, single kind of request; "follow" postponed to V3; refines ADR 0037 | Proposed |

Les numéros 0016 et 0024 n'ont jamais été attribués : il n'y a pas d'ADR manquant.

## Statuts

- **Proposé** : recommandation en attente de validation.
- **Accepté** : décision prise, à appliquer.
- **Remplacé** : décision révisée par un ADR plus récent, cité dans le fichier.

## Ajouter un ADR

1. Copier [le modèle](0000-modele.md) sous le numéro suivant.
2. Remplir les quatre sections en restant court.
3. Ajouter la ligne au tableau ci-dessus.

Un ADR accepté ne se réécrit pas. Pour changer d'avis, on en ajoute un nouveau qui remplace l'ancien.

Pour garder cette règle sans laisser un lecteur sur une information périmée, on peut ajouter sous l'en-tête d'un ADR ancien une ligne « Précisé par » (un ADR plus récent complète ou corrige un point) ou « Remplacé en partie par » (il révise une partie de la décision). C'est le seul changement permis à un ADR accepté ; le texte de la décision reste tel qu'il a été écrit. Les ADR 0031 à 0040 sont « Proposé » tant que le porteur du projet ne les a pas validés, sauf 0033 et 0034, déjà « Accepté » dans leur fichier (à confirmer).
