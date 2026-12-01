# Uzu — Plan de développement V2

**Version :** 0.2 · 01/12/2026

Ce plan applique le [périmètre V2](perimetre-v2.md). Il suit les conventions du [plan V1](plan.md) : un orchestrateur, des sous-agents par côté (`api` ou `mobile`), une demande de fusion par groupe, l'API une vague devant le mobile. Les numéros de tâche continuent ceux de la V1 (1 à 31) : la V2 va de **32 à 68**, soit 37 tâches. Les tâches **67 et 68** (amis) ont été ajoutées après coup, dans le lot 2 ; elles gardent les deux derniers numéros pour ne pas renuméroter les tâches existantes, d'où leur place hors ordre : elles s'exécutent après la 41 (API) et après la 42 (mobile).

# Partie 1 — Résumé pour le porteur

## 🎯 But

- Sortir une **première version publique complète** : profils riches et amis, souvenirs et fil, garde entre membres, discussions, carte de tout, modération.
- Garder l'application **utilisable à la fin de chaque lot** : on peut s'arrêter, montrer, reprendre.

## 🧱 Changements clés

- **Lot 0** : spécification V2 et onze ADR, avant toute ligne de code.
- **Lot 1** : galeries de photos et stockage objet, zone approximative (jamais l'adresse), signalement de contenus, blocage qui masque tout.
- **Lots 2 à 4** : profils riches et **amis** (demandes d'ami, amis en commun, suggestions), souvenirs et fil (audience « Tous les membres » ou « Amis seulement »), gardes et trois niveaux de droits sur un chien.
- **Amis** : ils règlent aussi « qui peut écrire à qui » : conversation ouverte entre amis et entre personnes qui partagent une balade ou une garde, sinon demande d'ami avec un court message.
- **Lots 5 et 6** : onglet Discussions, puis carte de tout avec filtres.
- **Lot 7** : accueil des membres sans chien, écran de modération, données de démonstration, recette.
- **Navigation finale** : Carte · Fil · Agenda · Discussions · Profil, posée onglet par onglet (Fil au lot 3, Agenda au lot 4, Discussions au lot 5, Carte au lot 6).

## ✅ Validation

- Chaque tâche : `dotnet build` sans nouvel avertissement, `dotnet test` vert, `openapi.json` à jour ; côté mobile, types, lint et tests verts.
- Chaque règle métier a son test, nommé dans la tâche.
- Chaque lot finit par un scénario « Terminé quand », joué dans le simulateur par l'orchestrateur.
- Recette complète (iPhone et Android) avant la publication.

## 🗺️ Lots et dépendances

```mermaid
flowchart TD
    L0["Lot 0 · Cadrage<br/>spécification V2, ADR 0046-0056"]
    L1["Lot 1 · Fondations<br/>photos, zone, signalements, blocage"]
    L2["Lot 2 · Profils riches et amis"]
    L3["Lot 3 · Souvenirs et fil<br/>onglet Fil"]
    L4["Lot 4 · Garde<br/>onglet Agenda"]
    L5["Lot 5 · Discussions<br/>onglet Discussions"]
    L6["Lot 6 · Carte unifiée<br/>onglet Carte"]
    L7["Lot 7 · Finitions<br/>accueil, modération, démo, recette"]
    L0 --> L1 --> L2
    L2 --> L3
    L2 --> L4
    L3 --> L4
    L4 --> L5
    L4 --> L6
    L5 --> L7
    L6 --> L7
```

- L'API avance lot par lot (une migration par tâche, donc pas deux tâches API en parallèle).
- Le mobile d'un lot tourne en même temps que l'API du lot suivant.
- Si le temps manque : le lot 6 peut sortir en dernier ; seules les données de démonstration (tâche 62) en dépendent.

## ✅ Décisions prises avant le lot 0

Déjà tranché par toi et intégré au plan : le **système d'amis** (tâches 67 et 68, qui règle aussi « qui peut écrire à qui »), les **trois niveaux de droits sur un chien** (tâche 49) et le **stockage objet S3 dans l'Union européenne** (seul le choix de l'hébergeur reste à faire, à la publication).

Tranché aussi le 01/12/2026 :

1. **Matrice des droits sur un chien** : validée case par case (tableau de la tâche 49).
2. **Particulier disponible pour garder** : il n'apparaît sur la carte qu'après son accord, désactivé par défaut.
3. **Audience par défaut d'un souvenir** : « Tous les membres » ; « Amis seulement » reste au choix de l'auteur à chaque publication.

**Plus rien ne bloque le lot 0.** Les questions restantes ont une valeur par défaut (section « Questions ouvertes »).

---

# Partie 2 — Détail pour les agents

## Règles communes à toutes les tâches

- **Lire avant de coder** : `CLAUDE.md`, `docs/specification-v2.md` (écrite à la tâche 32), les ADR 0046 à 0056, le `README.md` du dossier.
- **Côté unique** : une tâche `api` ne touche pas `mobile/`, une tâche `mobile` ne touche pas `api/`. Les tâches `docs` ne touchent pas au code.
- **Ne pas modifier** `docs/perimetre-v1.md`, `docs/plan.md`, `docs/perimetre-v2.md`, `docs/plan-v2.md`. Un ADR accepté ne se réécrit pas (ajout d'une ligne « Précisé par » seulement).
- **Textes** : code et identifiants en anglais ; textes affichés en français, au tutoiement, dans `mobile/src/strings/fr.ts` (un bloc par fonctionnalité) ou dans `NotificationTexts.cs` côté API.
- **Migrations** : une migration EF Core par tâche API, nommée dans la tâche (`dotnet ef migrations add <Nom> --project src/Uzu.Api --output-dir Infrastructure/Persistence/Migrations`). Pas de données de production : une migration peut transformer les données locales, avec retour arrière.
- **Nouvelles écritures** : celles qui notifient quelqu'un ou stockent un fichier vont dans `RateLimiting.SensitiveEndpoints` (`api/src/Uzu.Api/Infrastructure/Http/RateLimiting.cs`) ; `Common/RateLimitingTests.cs` vérifie que chaque nom existe.
- **Notifications** : chaque type est une ligne de `NotificationTexts.cs` et une valeur de `NotificationType` (`Features/Notifications/NotificationRequest.cs`) ; côté mobile, une entrée de `src/notifications/routing.ts`.
- **Suppression et suspension de compte** : toute tâche qui ajoute une donnée liée à un humain dit ce qu'elle devient (`Features/Users/AccountDeletion.cs`, `AccountSuspension.cs`) et le teste.
- **Blocage** : toute lecture de contenu passe par `BlockQueries` (tâche 37).
- **Amitié** : tout test « est-ce un ami ? » et toute audience « Amis seulement » passent par `FriendQueries` (tâche 67).
- **Signalement** : tout nouveau contenu publié s'enregistre comme type signalable (tâche 36).
- **Ordre des écrans** : toute route ajoutée sous `mobile/src/app/` est déclarée dans l'ordre de tri d'Expo Router (ADR 0026) ; `src/__tests__/navigation-order.test.ts` le vérifie.
- **Compte rendu** : fait, pas fait, non vérifié, écarts avec la spécification.

### Validation standard

**API** (Docker doit tourner pour Testcontainers) :

```sh
cd api
dotnet build                       # attendu : « Build succeeded », aucun avertissement nouveau
dotnet test                        # attendu : tous les tests passent
git diff --stat -- openapi.json    # attendu : modifié si le contrat change, puis versionné avec la tâche
```

**Mobile** :

```sh
cd mobile
npm run api:generate               # si api/openapi.json a changé ; met à jour src/api/schema.d.ts
npm run typecheck                  # attendu : aucune erreur
npm run lint                       # attendu : aucune erreur
npm run format:check               # attendu : aucun fichier à reformater
npm test                           # attendu : tous les tests passent
```

Chaque tâche ajoute une commande ciblée (`dotnet test --filter …`, `npm test -- …`) pour ses propres tests.

### Modèles des agents

| Modèle | Quand |
| --- | --- |
| Haiku (effort élevé) | Travail mécanique qui suit un modèle présent |
| Sonnet | Développement courant : plusieurs fichiers, règles connues |
| Opus | Fondation, règles croisées, concurrence, vie privée, requêtes complexes |

### Vagues

| Vague | API | Mobile |
| --- | --- | --- |
| 1 | Lot 0 (`docs`) : 32, 33 | — |
| 2 | Lot 1 : 34 → 35 → 36 → 37 | — |
| 3 | Lot 2 : 40 → 41 → 67 | Lot 1 : 38 ∥ 39 |
| 4 | Lot 3 : 44 → 45 → 46 | Lot 2 : 42 ∥ 43, puis 68 |
| 5 | Lot 4 : 49 → 50 → 51 → 52 | Lot 3 : 47 → 48 |
| 6 | Lot 5 : 56 | Lot 4 : 53 ∥ 54, puis 55 |
| 7 | Lot 6 : 58 → 59 | Lot 5 : 57 |
| 8 | Lot 7 : 62 | Lot 6 : 60 ∥ 61 |
| 9 | — | Lot 7 : 63 ∥ 64, puis 65 |
| 10 | Recette : 66 | |

`→` : à la suite ; `∥` : en parallèle, dans des copies de travail séparées. La 68 attend la 42 (elles modifient toutes deux `users/[id].tsx`) et la 67 fusionnée. Deux tâches mobiles parallèles régénèrent le même `schema.d.ts` (fichier identique) et ajoutent chacune leur propre bloc dans `fr.ts` ; l'orchestrateur fusionne.

---

## Lot 0 — Cadrage

**Terminé quand :** la spécification V2 et les ADR 0046 à 0056 sont relus et validés par le porteur ; les questions ouvertes ci-dessous ont une réponse ou gardent leur valeur par défaut.

### Tâche 32 — Écrire `docs/specification-v2.md`

- **Côté :** `docs` · **Dépend de :** décisions du porteur sur les amis, la matrice des droits, l'audience des souvenirs et la carte (toutes prises : questions 1, 2, 3, 5 et 24) · **Modèle :** Opus
- **Fichiers :** créer `docs/specification-v2.md` ; ajouter une ligne dans `docs/README.md`.
- **Forme :** même structure que `specification-v1.md` (conventions, énumérations, modèle, règles, points d'entrée, architecture, choix faits en autonomie). Elle **complète** la V1 : ce qui ne change pas renvoie à la section V1, ce qui change est réécrit en entier.
- **Contenu obligatoire :**
  1. **Conventions** : pagination par curseur `before` pour le fil, les souvenirs, les commentaires, les conversations ; codes d'erreur nouveaux (liste complète, tirée des tâches 34 à 59 et 67).
  2. **Énumérations nouvelles** avec libellés : `InterestTag`, `Housing`, `CareKind` (`OneOffWalk` Promenade, `DayCare` Garde à la journée, `OvernightCare` Garde avec nuits), `CarePlace` (`CarerHome` Chez le gardien, `OwnerHome` Chez le propriétaire), `CareRequestStatus`, `CareApplicationOrigin`, `CareApplicationStatus`, `CareStatus`, `DogLegalCategory`, `DogMemberRole` + `Carer` (Gardien régulier), `DogMyRole` (`PrimaryOwner` Propriétaire, `CoOwner` Copropriétaire, `Carer` Gardien régulier), `BroughtAs`, `OrganizationKind`, `ConversationKind`, `FriendshipStatus` (`Pending`, `Accepted`), `FriendshipState` (`None`, `RequestSent`, `RequestReceived`, `Friend`), `SouvenirAudience` (`Members` Tous les membres, `Friends` Amis seulement), `FeedFilter` (`All`, `Nearby` Autour de moi, `Friends` Mes amis), `ReportContentKind`, `ReportType` + `InappropriateContent`, `Spam`, `Harassment`, `PrivacyViolation`, `FeedItemKind`, `PlaceKind`.
  3. **Modèle** : chaque entité nouvelle ou modifiée des tâches 34 à 59 et 67, avec champs, longueurs, clés, suppressions en cascade ou détachements.
  4. **Règles** : une section par bloc (photos, zone, signalement et retrait, blocage, profils, amis, souvenirs, fil, rôles du chien avec la matrice des droits à neuf lignes de la tâche 49, gardes, avis, conversations, carte), chaque règle avec son code d'erreur.
  5. **Suppression et suspension de compte** : tableau complet de ce que devient chaque donnée V2.
  6. **Notifications** : tableau complet (événement, destinataires, préférence, texte), avec les préférences nouvelles `care` et `social` (la préférence `social` couvre aussi les notifications d'amis).
  7. **Points d'entrée** : tableau par lot, comme la V1.
  8. **Choix faits en autonomie** : chaque valeur par défaut retenue pour une question ouverte de ce plan.
- **Validation :** relecture par l'orchestrateur ; chaque règle a un code d'erreur ou un comportement observable ; aucun lien cassé (`grep -o '](.*)' docs/specification-v2.md` à vérifier à la main).
- **Terminé quand :** le porteur valide le document ; les tâches 34 à 68 s'y réfèrent sans contradiction.

### Tâche 33 — Écrire les ADR 0046 à 0056

- **Côté :** `docs` · **Dépend de :** 32 (rédaction en parallèle possible, relecture après) · **Modèle :** Opus
- **Fichiers :** créer `docs/adr/0046-…` à `docs/adr/0056-…` depuis `0000-modele.md` ; ajouter les lignes dans `docs/adr/README.md` ; ajouter « Précisé par » ou « Remplacé en partie par » sous l'en-tête des ADR touchés (0008, 0010, 0020, 0021, 0026, 0028, 0030, 0032, 0036, 0037, 0042, 0043).
- **Contenu de chaque ADR (statut « Proposé ») :**

| N° | Titre | Doit décider |
| --- | --- | --- |
| 0046 | Photos multiples, miniatures et stockage objet en production | Entité `Photo` ; brouillons purgés après 24 h ; miniature de 640 px ; S3 en production, disque en développement et tests ; photos toujours servies par l'API sans authentification (noms aléatoires) ; galeries dérivées des souvenirs. Précise 0010, 0032, 0043 |
| 0047 | Zone approximative des particuliers | Commune + point arrondi par le serveur sur une grille d'environ 2 km (`HomeArea:CellSizeKm`) ; position brute jamais stockée ni journalisée ; libellé proposé par le géocodage inverse du téléphone ; affichage en cercle ; consentement. Précise 0021 |
| 0048 | Blocage réciproque et masquage des contenus | Masquage dans les deux sens (profil, chiens dont tous les humains sont masqués, souvenirs, commentaires, conversations, carte) ; réponses indiscernables (404 comme un compte supprimé) ; les balades gardent la règle V1 ; le blocage supprime l'amitié (ADR 0056). Précise 0037 |
| 0049 | Signalement de contenus, retrait et écran de modération | Cible polymorphe (`contentKind`, `contentId`) avec copie du contenu ; retrait réversible (`removedAt`) ; motif envoyé à l'auteur ; conservation ; écran réservé aux administrateurs ; lien de la notification `report_created`. Précise 0020, 0036 |
| 0050 | Rôles d'un chien : trois niveaux de droits | `Carer` remplace `Trusted` ; trois niveaux (propriétaire principal = créateur, copropriétaire, gardien régulier) et matrice des droits à neuf lignes (`DogAccess`, tâche 49) ; seul le principal invite ou retire un copropriétaire, supprime le chien et transmet son rôle, qui passe au copropriétaire le plus ancien s'il part ; droits temporaires d'une garde ; 10 invitations en attente par chien ; plafond des liens de gardien. Remplace en partie 0042 (décision 2 « droits égaux » et alternative « propriétaire principal » écartée) |
| 0051 | Souvenirs et fil calculé à la lecture | Un objet unique ; audience `Members` ou `Friends` choisie par l'auteur ; pas de copie par abonné (fan-out) ; union de requêtes avec curseur ; souvenirs des amis à toute distance, filtres `Nearby` et `Friends` ; cartes automatiques ; rayon par défaut. — |
| 0052 | Messagerie unifiée | Entités `Conversation` et `ConversationMember` ; messages rattachés à une conversation ; règle d'ouverture d'une conversation privée (amis, ou balade ou demande de garde en commun ; sinon demande d'ami, ADR 0056, sans « demande de message » à part) ; marqueurs de lecture ; **ADR 0008 confirmé** (rafraîchissement 15 s dans une conversation ouverte, au retour sur l'onglet, push). Précise 0008 |
| 0053 | Gardes entre membres | Demande, candidatures, garde confirmée ; récurrence hebdomadaire par la logique de `WeeklyRecurrence` ; fin automatique par tâche planifiée ; verrou de la demande à l'acceptation ; avis en double aveugle. — |
| 0054 | Carte unifiée et organisations typées | Point d'entrée `GET /places` à côté de `GET /walks` ; types d'épingles et jetons de couleur ; `OrganizationKind` avec point exact ; vues Panneau et Liste conservées. Précise 0021, 0028, 0030 |
| 0055 | Navigation à cinq onglets | Fichiers `index` (Carte), `feed` (Fil), `mine` (Agenda), `inbox` (Discussions), `profile` ; ordre de tri vérifié ; « fil de balade » renommé « discussion de la balade ». Précise 0026, 0028 |
| 0056 | Amis et demandes d'ami | Entité `Friendship` (demandeur, destinataire, statut `Pending` ou `Accepted`, message ≤ 300) ; une demande par paire ; ignorer en silence (`IgnoredAt`) ; bloqué ou bloquant indiscernable d'ignoré ; le blocage supprime l'amitié ; au plus 30 demandes envoyées en attente ; preuve sociale (amis en commun, balades ensemble, « a marché avec ») ; suggestions ; liste visible des amis seulement, nombre public ; une seule sorte de demande, qui remplace la demande de message ; « suivre » reporté à la V3 (pages de professionnels). Précise 0037 |

- **Validation :** chaque ADR a les quatre sections et au moins une alternative écartée ; l'index liste 0046 à 0056 ; les ADR touchés portent la ligne de renvoi.
- **Terminé quand :** le porteur a relu ; les ADR restent « Proposé » jusqu'à sa validation.

---

## Lot 1 — Fondations

**Terminé quand :** dans le simulateur, on ajoute une couverture puis on la supprime, on supprime sa photo de profil, on règle sa zone (seule la commune s'affiche), on signale un message d'une discussion de balade, l'administrateur le retire, et un utilisateur bloqué ne voit plus le profil de celui qui l'a bloqué.

### Tâche 34 — Photos multiples, miniatures, suppression d'une photo

- **Côté :** `api` · **Dépend de :** 32, 33 · **Modèle :** Opus
- **Créer :** `api/src/Uzu.Api/Features/Photos/Photo.cs` (entité et configuration), `Features/Photos/PhotoContracts.cs`, `Features/Photos/DraftPhotoPurgeJob.cs`, migration `AddPhotosAndCovers`, tests `api/tests/Uzu.Api.Tests/Photos/PhotoDraftTests.cs`, `Photos/PhotoThumbnailTests.cs`, `Photos/PhotoRemovalTests.cs`.
- **Modifier :** `Features/Photos/PhotoEndpoints.cs`, `PhotoProcessor.cs`, `PhotoProcessingOptions.cs`, `PhotoUrls.cs`, `Features/Users/User.cs`, `UserResponses.cs`, `AccountDeletion.cs`, `Infrastructure/Persistence/UzuDbContext.cs`, `Infrastructure/Jobs/BackgroundJobsService.cs`, `Infrastructure/Http/RateLimiting.cs`, `Program.cs`, `api/README.md`, `docs/deploiement.md` (stockage S3 en production, variables `Storage__*`), `api/deploy/docker-compose.production.example.yml`.
- **Interfaces :**
  - `Photo` : `Id`, `UploaderId` (nul si compte supprimé), `FileName`, `ThumbnailFileName`, `Width`, `Height`, `Position`, `CreatedAt`, `RemovedAt` ; les rattachements (`SouvenirId`, `OrganizationId`) arrivent aux tâches 44 et 58. Sans rattachement = brouillon.
  - `User.CoverPhotoFileName` ; `MeResponse` et `PublicUserResponse` gagnent `coverUrl`.
  - `PhotoResponse { id, url, thumbnailUrl, width, height }`.
  - `POST /photos` (multipart, crée un brouillon), `DELETE /photos/{id}` (brouillon de l'auteur), `PUT /me/cover`, `DELETE /me/cover`, `DELETE /me/photo`, `DELETE /dogs/{id}/photo`.
  - `Photos:ThumbnailSide` (640) ; `Photos:DraftLifetime` (24 h) ; `Photos:MaxDraftsPerUser` (20).
- **Étapes :** 1. entité et migration ; 2. miniature produite par `PhotoProcessor` dans le même passage que le nettoyage (ADR 0032), sous la même limite d'un traitement à la fois ; 3. points d'entrée ; 4. tâche de purge ajoutée à `BackgroundJobsService` ; 5. `uploadDraftPhoto` et `uploadMyCover` dans `SensitiveEndpoints` ; 6. README et guide de déploiement.

| Règle | Test |
| --- | --- |
| Un brouillon non rattaché est supprimé (ligne et fichiers) après 24 h | `PhotoDraftTests.Draft_older_than_lifetime_is_purged` |
| 21e brouillon en attente : 409 `photo.draft_limit` | `PhotoDraftTests.Twenty_first_draft_is_refused` |
| La miniature a au plus 640 px de grand côté et garde les proportions | `PhotoThumbnailTests.Thumbnail_fits_side_and_keeps_ratio` |
| La miniature est sans métadonnées, comme l'original | `PhotoThumbnailTests.Thumbnail_has_no_metadata` |
| Supprimer le brouillon d'un autre : 404 `photo.not_found` | `PhotoRemovalTests.Cannot_delete_someone_elses_draft` |
| `DELETE /me/photo` et `DELETE /me/cover` vident le champ et effacent le fichier après validation | `PhotoRemovalTests.Deleting_avatar_and_cover_removes_files` |
| `DELETE /dogs/{id}/photo` réservé aux propriétaires (403 `dog.forbidden`) | `PhotoRemovalTests.Only_owner_deletes_dog_photo` |
| La suppression de compte efface couverture et brouillons | `PhotoRemovalTests.Account_deletion_removes_cover_and_drafts` |
| Même comportement avec le stockage S3 | `S3PhotoApiTests` (cas ajoutés pour brouillon et miniature) |

- **Validation :** standard API ; `dotnet test --filter "FullyQualifiedName~Photos"` → vert.
- **Terminé quand :** tests verts, `openapi.json` régénéré, README décrit brouillons, miniatures et purge.

### Tâche 35 — Zone approximative

- **Côté :** `api` · **Dépend de :** 34 · **Modèle :** Opus
- **Créer :** `Features/Users/HomeArea.cs` (arrondi sur la grille), `Features/Users/HomeAreaOptions.cs`, `Features/Users/HomeAreaEndpoints.cs`, `Features/Users/HomeAreaContracts.cs`, migration `AddHomeArea`, tests `Users/HomeAreaTests.cs`, `Users/HomeAreaGridTests.cs`.
- **Modifier :** `Features/Users/User.cs` (`HomeArea` en `geography(Point, 4326)`, `HomeAreaLabel`), `UserResponses.cs`, `Program.cs`, `appsettings.json`, `api/README.md`.
- **Interfaces :**
  - `PUT /me/home-area { latitude, longitude, label }` → `HomeAreaResponse { label, latitude, longitude, radiusMeters }` (centre de la case) ; `DELETE /me/home-area`.
  - `MeResponse.homeArea` (centre et rayon) ; `PublicUserResponse.homeAreaLabel` (libellé seulement).
  - `HomeArea:CellSizeKm` (2, de 1 à 10).
- **Étapes :** 1. grille déterministe : pas de latitude = taille / 111,32 km ; pas de longitude calculé sur la latitude arrondie, pour que chaque point d'une case donne le même centre ; 2. arrondi avant toute écriture ; 3. aucune coordonnée reçue dans les journaux ni les erreurs de validation (message sans valeur) ; 4. README.

| Règle | Test |
| --- | --- |
| Le point stocké est le centre de la case, jamais le point reçu | `HomeAreaTests.Stored_point_is_cell_center` |
| Deux points de la même case donnent le même centre | `HomeAreaGridTests.Points_in_same_cell_share_center` |
| Le centre est à moins d'une demi-diagonale du point reçu | `HomeAreaGridTests.Center_is_within_half_diagonal` |
| Latitude hors [-90, 90] ou longitude hors [-180, 180] : erreur de validation, sans écho de la valeur | `HomeAreaTests.Invalid_coordinates_are_rejected_without_echo` |
| Libellé de 2 à 80 caractères | `HomeAreaTests.Label_length_is_enforced` |
| Le profil public ne donne que le libellé | `HomeAreaTests.Public_profile_exposes_label_only` |
| `DELETE` vide la zone | `HomeAreaTests.Delete_clears_home_area` |

- **Validation :** standard API ; `dotnet test --filter "FullyQualifiedName~HomeArea"`.
- **Terminé quand :** tests verts, contrat régénéré, README décrit la grille et le réglage.

### Tâche 36 — Signalement de contenus et retrait par l'administrateur

- **Côté :** `api` · **Dépend de :** 35 · **Modèle :** Opus
- **Créer :** `Features/Reports/ReportableContent.cs` (interface `IReportableContent` par type : auteur, copie, visibilité pour le signalant, retrait, rétablissement ; registre), `Features/Reports/MessageReportableContent.cs`, migration `AddContentReports`, tests `Reports/ContentReportTests.cs`, `Admin/ContentRemovalTests.cs`.
- **Modifier :** `Features/Reports/Report.cs` (`ContentKind`, `ContentId`, `ContentSnapshot` ≤ 2 000, nouveaux `ReportType`), `ReportEndpoints.cs`, `ReportNotifier.cs` (champ `url` `uzu://admin/reports/{id}`), `Features/Admin/AdminEndpoints.cs`, `AdminContracts.cs`, `Features/Messages/Message.cs` (`RemovedAt`), `MessageContracts.cs` (`removed: true`, texte vide), `MessageEndpoints.cs`, `Features/Notifications/NotificationRequest.cs`, `NotificationTexts.cs`, `Common/ErrorCodes.cs`, `Program.cs`.
- **Interfaces :**
  - `POST /reports` accepte en plus `{ contentKind, contentId }` ; `targetUserId` est alors rempli avec l'auteur du contenu.
  - `GET /admin/reports` et `GET /admin/reports/{id}` (nouveau) renvoient la copie et l'état actuel du contenu.
  - `POST /admin/reports/{id}/remove-content { reason }`, `POST /admin/reports/{id}/restore-content`.
  - Notification `content_removed` à l'auteur : « Contenu retiré » / « Un de tes contenus a été retiré : {motif}. » (catégorie `Administration`, toujours envoyée).
- **Étapes :** 1. registre des types, seul `Message` en lot 1 ; 2. copie prise à la création du signalement ; 3. retrait réversible ; 4. le retrait cache le contenu à tous sauf aux administrateurs.

| Règle | Test |
| --- | --- |
| Signaler un contenu qu'on ne peut pas lire : 404 | `ContentReportTests.Cannot_report_unreadable_content` |
| Un seul signalement ouvert par personne et par contenu : 409 `report.duplicate` | `ContentReportTests.Second_open_report_is_refused` |
| La copie garde le texte au moment du signalement | `ContentReportTests.Snapshot_keeps_original_text` |
| Signaler son propre contenu : 409 `report.self` | `ContentReportTests.Cannot_report_own_content` |
| Un message retiré s'affiche `removed`, sans texte, pour tous | `ContentRemovalTests.Removed_message_is_hidden_to_members` |
| L'auteur reçoit `content_removed` avec le motif, jamais le signalant | `ContentRemovalTests.Author_is_told_without_reporter` |
| Rétablir rend le contenu ; retirer deux fois est idempotent | `ContentRemovalTests.Restore_and_idempotent_remove` |
| Un non-administrateur reçoit 403 `admin.forbidden` | `ContentRemovalTests.Non_admin_cannot_remove` |
| `report_created` porte le lien vers le signalement | `ContentReportTests.Admin_notification_has_link` |

- **Validation :** standard API ; `dotnet test --filter "FullyQualifiedName~Report|FullyQualifiedName~ContentRemoval"`.
- **Terminé quand :** tests verts ; la spécification liste les types signalables ajoutés par les tâches 44, 45, 50, 52 et 67.

### Tâche 37 — Blocage réciproque

- **Côté :** `api` · **Dépend de :** 36 · **Modèle :** Sonnet (effort élevé)
- **Créer :** `Features/Blocks/BlockQueries.cs` (`IsBlockedEitherWayAsync(db, a, b)`, `HiddenUserIds(db, viewerId)` en `IQueryable<Guid>`), tests `Blocks/BlockVisibilityTests.cs`.
- **Modifier :** `Features/Users/UserEndpoints.cs`, `Features/Dogs/DogEndpoints.cs`, `DogResponse.cs`, `Features/Messages/MessageEndpoints.cs`, `MessageContracts.cs` (`hidden: true` pour le lecteur qui a bloqué l'auteur ou a été bloqué), `api/README.md`.

| Règle | Test |
| --- | --- |
| `GET /users/{id}` : 404 `user.not_found` si l'un a bloqué l'autre, dans les deux sens | `BlockVisibilityTests.Profile_is_hidden_both_ways` |
| `GET /dogs/{id}` : les humains masqués disparaissent de `members` ; 404 si tous le sont | `BlockVisibilityTests.Dog_hides_blocked_humans` |
| Messages d'une personne masquée : `hidden`, sans texte ni auteur | `BlockVisibilityTests.Messages_of_hidden_user_are_masked` |
| Les règles V1 des balades sont inchangées (`hasBlockedParticipant`, `walk.full`) | tests existants `BlockTests` verts |
| Débloquer rend tout visible | `BlockVisibilityTests.Unblock_restores_visibility` |

- **Validation :** standard API ; `dotnet test --filter "FullyQualifiedName~Block"`.
- **Terminé quand :** tests verts ; `BlockQueries` documenté dans le README comme passage obligé.

### Tâche 38 — Mobile : photos, couverture, suppression d'une photo

- **Côté :** `mobile` · **Dépend de :** 34 à 37 fusionnées · **Parallèle avec :** 39 · **Modèle :** Sonnet
- **Créer :** `mobile/src/api/photos.ts`, `src/components/PhotoGrid.tsx`, `src/components/PhotoViewer.tsx` (plein écran, balayage, actions « Supprimer » et « Signaler » selon les droits), tests `src/components/__tests__/PhotoGrid.test.tsx`, `src/components/__tests__/PhotoViewer.test.tsx`.
- **Modifier :** `src/api/schema.d.ts` (régénéré), `src/api/types.ts`, `src/api/photoUpload.ts`, `src/lib/photoPicker.ts` (sélection multiple bornée), `src/components/PhotoPicker.tsx` (action « Supprimer la photo »), `src/components/index.ts`, `src/app/(app)/edit-profile.tsx` (couverture), `src/components/DogForm.tsx` (supprimer la photo), `src/strings/fr.ts` (bloc `photo`), `src/__tests__/profile.test.tsx`, `src/lib/__tests__/` (test du sélecteur).
- **Règles et tests :** supprimer demande confirmation (`PhotoViewer.test.tsx`) ; la sélection multiple s'arrête à la limite passée (`photoPicker` test) ; erreur `photo.draft_limit` traduite (`profile.test.tsx`) ; la grille affiche les miniatures et ouvre l'original (`PhotoGrid.test.tsx`).
- **Validation :** standard mobile ; `npm test -- Photo profile`.
- **Terminé quand :** couverture ajoutée et supprimée dans le simulateur ; avatar et photo de chien supprimables.

### Tâche 39 — Mobile : zone, signalement d'un message, profil masqué

- **Côté :** `mobile` · **Dépend de :** 34 à 37 fusionnées · **Parallèle avec :** 38 · **Modèle :** Sonnet
- **Créer :** `src/app/(app)/home-area.tsx` (carte avec `MeetingPointPicker`, libellé proposé, cercle de la zone enregistrée, explication de vie privée), `src/api/homeArea.ts`, `src/lib/reverseGeocode.ts` (`expo-location` `reverseGeocodeAsync`, sans service tiers ; libellé modifiable), tests `src/__tests__/home-area.test.tsx`, `src/lib/__tests__/report.test.ts`.
- **Modifier :** `src/lib/report.ts` (types de contenu, d'abord `message`), `src/app/(app)/report.tsx` (catégories de contenu), `src/api/reports.ts`, `src/app/(app)/walks/[id]/messages.tsx` (appui long : « Signaler » ; messages `removed` et `hidden`), `src/components/MessageBubble.tsx`, `src/app/(app)/users/[id].tsx` (404 : « Ce profil n'est pas disponible »), `src/app/(app)/(tabs)/profile.tsx` (entrée « Ma zone »), `src/app/(app)/_layout.tsx`, `src/strings/fr.ts` (blocs `homeArea`, `report`), `src/__tests__/moderation.test.tsx`, `src/__tests__/thread.test.tsx`.
- **Règles et tests :** la position envoyée n'est jamais affichée telle quelle, seul le cercle revenu de l'API l'est (`home-area.test.tsx`) ; refus de localisation : la carte reste utilisable (`home-area.test.tsx`) ; message retiré : « Message retiré par la modération » (`thread.test.tsx`) ; message masqué : « Message masqué » (`thread.test.tsx`).
- **Validation :** standard mobile ; `npm test -- home-area moderation thread report`.
- **Terminé quand :** scénario du lot 1 joué dans le simulateur.

---

## Lot 2 — Profils riches et amis

**Terminé quand :** un membre sans chien remplit son profil (couverture, à propos, centres d'intérêt, commune) et son bloc « Je peux garder des chiens » ; un autre membre voit ce profil avec « Membre depuis », « Actif récemment », le nombre de balades et de compagnons ; la page d'un chien montre « Il adore », ses compagnons de balade et son anniversaire ; un membre envoie une demande d'ami avec un court message, l'autre l'accepte depuis « Mes amis », puis un troisième membre voit sur leur profil le nombre d'amis en commun, les balades faites ensemble et « a marché avec {ami} ».

Les tâches 67 et 68 (amis) portent des numéros hors ordre : voir l'introduction. Elles sont écrites après la tâche 43.

### Tâche 40 — Profil humain enrichi et profil de gardien

- **Côté :** `api` · **Dépend de :** 37 · **Modèle :** Opus
- **Créer :** `Features/Users/InterestTag.cs`, `Features/Users/CarerProfile.cs`, `Features/Users/CarerProfileEndpoints.cs`, `Features/Users/CarerProfileContracts.cs`, `Features/Users/UserStats.cs` (balades faites, compagnons de balade), migration `AddRichProfiles`, tests `Users/RichProfileTests.cs`, `Users/CarerProfileTests.cs`, `Users/UserStatsTests.cs`, `Users/LastActiveTests.cs`.
- **Modifier :** `Features/Users/User.cs` (`InterestTags`, `LastActiveOn`, `ShowLastActive`, `Bio` porté à 1 000), `UpdateMeRequest.cs`, `UserResponses.cs`, `UserEndpoints.cs`, `Infrastructure/Auth/AccountStatusMiddleware.cs` (mise à jour de `LastActiveOn` au plus une fois par jour), `AccountDeletion.cs`, `Program.cs`, `api/README.md`.
- **Interfaces :**
  - `CarerProfile` : `UserId` (clé), `IsAvailable`, `ShowOnMap`, `CareKinds` (liste de `CareKind`), `Places` (liste de `CarePlace`), `AcceptedSizes` (liste de `DogSize`), `Housing` (`House`, `Apartment`, `Other`), `HasEnclosedGarden`, `OtherAnimals` (≤ 200), `UsualDays` (liste de jours), `Note` (≤ 500), `UpdatedAt`.
  - `GET /me/carer-profile`, `PUT /me/carer-profile`, `DELETE /me/carer-profile`.
  - `PATCH /me` : `bio`, `interestTags` (≤ 8, sans doublon), `showLastActive`.
  - `PublicUserResponse` : `coverUrl`, `bio`, `interestTags`, `homeAreaLabel`, `memberSince`, `activeRecently` (booléen), `stats { walksDone, walkBuddies }`, `carerProfile` (nul si absent ou indisponible). Les avis arrivent à la tâche 52.
  - `GET /me/walk-buddies?limit` : humains avec qui j'ai marché, triés par balades partagées (visible de soi seulement).

| Règle | Test |
| --- | --- |
| Balade faite = commencée, non annulée, la personne en est l'organisateur ou l'humain d'une inscription `Accepted` | `UserStatsTests.Walk_done_definition` |
| Compagnon = autre humain présent sur une balade faite ; comptes supprimés et masqués exclus | `UserStatsTests.Buddies_exclude_deleted_and_hidden` |
| `activeRecently` vrai si actif dans les 7 jours et `showLastActive` vrai ; jamais de date exacte exposée | `LastActiveTests.Active_recently_is_coarse_and_optional` |
| `LastActiveOn` écrit au plus une fois par jour | `LastActiveTests.Last_active_written_once_a_day` |
| `ShowOnMap` sans zone : 409 `carer.home_area_required` | `CarerProfileTests.Show_on_map_requires_home_area` |
| Disponible sans gabarit ni type de garde : erreur de validation | `CarerProfileTests.Available_requires_sizes_and_kinds` |
| Plus de 8 centres d'intérêt ou un doublon : erreur de validation | `RichProfileTests.Interest_tags_are_bounded` |
| Supprimer le compte supprime le profil de gardien | `CarerProfileTests.Account_deletion_removes_carer_profile` |
| Profil d'une personne masquée : 404 (tâche 37) | `RichProfileTests.Hidden_user_profile_is_not_found` |

- **Validation :** standard API ; `dotnet test --filter "FullyQualifiedName~Users"`.
- **Terminé quand :** tests verts ; liste `InterestTag` identique à la spécification.

### Tâche 41 — Profil chien enrichi

- **Côté :** `api` · **Dépend de :** 40 · **Modèle :** Sonnet
- **Créer :** `Features/Dogs/DogBuddies.cs`, migration `AddDogFavorites`, tests `Dogs/DogFavoritesTests.cs`, `Dogs/DogBuddiesTests.cs`.
- **Modifier :** `Features/Dogs/Dog.cs` (`FavoriteToy`, `FavoriteTreat`, `FavoriteTerrain` ≤ 60 chacun, `LegalCategory` `None`/`Category1`/`Category2`), `DogRequests.cs`, `DogResponse.cs`, `DogEndpoints.cs`, `api/README.md`.
- **Interfaces :** `GET /dogs/{id}/buddies?limit=6` → `[{ dog: DogSummaryResponse, sharedWalks }]`.

| Règle | Test |
| --- | --- |
| Compagnon = autre chien `Accepted` sur une balade faite ; tri par balades partagées puis la plus récente | `DogBuddiesTests.Buddies_ranked_by_shared_walks` |
| Un chien dont tous les humains sont masqués n'apparaît pas | `DogBuddiesTests.Hidden_dogs_are_excluded` |
| Champs « Il adore » facultatifs, 60 caractères au plus | `DogFavoritesTests.Favorites_are_bounded` |
| `LegalCategory` modifiable par un propriétaire (principal ou copropriétaire) seulement | `DogFavoritesTests.Only_owner_sets_category` |

- **Validation :** standard API ; `dotnet test --filter "FullyQualifiedName~Dogs"`.
- **Terminé quand :** tests verts, contrat régénéré.

### Tâche 42 — Mobile : profil humain et profil de gardien

- **Côté :** `mobile` · **Dépend de :** 40, 41 fusionnées · **Parallèle avec :** 43 · **Modèle :** Sonnet
- **Créer :** `src/components/ProfileHeader.tsx` (couverture, avatar, nom, commune, membre depuis, actif récemment), `src/components/ProfileStats.tsx`, `src/components/CarerCard.tsx`, `src/components/TagList.tsx`, `src/app/(app)/carer-profile.tsx`, tests `src/__tests__/rich-profile.test.tsx`, `src/__tests__/carer-profile.test.tsx`.
- **Modifier :** `src/app/(app)/users/[id].tsx`, `src/app/(app)/(tabs)/profile.tsx`, `src/app/(app)/edit-profile.tsx` (à propos, centres d'intérêt, « Montrer quand je suis actif »), `src/api/profile.ts`, `src/api/enums.ts`, `src/app/(app)/_layout.tsx`, `src/strings/fr.ts` (blocs `profile`, `carer`).
- **Règles et tests :** le profil sans chien montre le bloc gardien en premier (`rich-profile.test.tsx`) ; « Me montrer sur la carte » désactivé sans zone, avec lien vers « Ma zone » (`carer-profile.test.tsx`) ; libellés de tous les `InterestTag` présents (`src/strings/__tests__`).
- **Validation :** standard mobile ; `npm test -- rich-profile carer-profile`.
- **Terminé quand :** profil humain du scénario du lot 2 conforme, en clair et en sombre. Le bouton d'ami et la preuve sociale de ce même écran arrivent à la tâche 68.

### Tâche 43 — Mobile : page du chien enrichie

- **Côté :** `mobile` · **Dépend de :** 40, 41 fusionnées · **Parallèle avec :** 42 · **Modèle :** Sonnet
- **Créer :** `src/components/DogBuddies.tsx`, `src/components/BirthdayBadge.tsx`, tests `src/__tests__/dog-profile.test.tsx`.
- **Modifier :** `src/app/(app)/dogs/[id]/index.tsx`, `src/components/DogForm.tsx`, `src/components/DogCard.tsx`, `src/components/ParticipantRow.tsx` (pastille « Catégorie 1/2 · muselière »), `src/api/dogs.ts`, `src/lib/age.ts` (anniversaire aujourd'hui, cette semaine), `src/api/enums.ts`, `src/strings/fr.ts` (bloc `dog`), `src/lib/__tests__/age.test.ts`.
- **Règles et tests :** anniversaire du 29 février affiché le 28 les années non bissextiles (`age.test.ts`) ; rappel « Laisse et muselière obligatoires » affiché pour un chien de catégorie 1 ou 2 (`dog-profile.test.tsx`).
- **Validation :** standard mobile ; `npm test -- dog-profile age`.
- **Terminé quand :** page du chien du scénario du lot 2 conforme.

### Tâche 67 — Amis : demandes, liste, suggestions, preuve sociale

- **Côté :** `api` · **Dépend de :** 37 (blocage), 40 (profil riche), 41 (elle passe après dans la file API du lot 2) · **Modèle :** Opus
- **Pourquoi ce numéro :** tâche ajoutée au lot 2 après la rédaction du plan ; elle s'exécute avant la 44, qui en dépend.
- **Créer :** `api/src/Uzu.Api/Features/Friends/Friendship.cs` (entité, énumération `FriendshipStatus`, configuration), `FriendEndpoints.cs`, `FriendContracts.cs`, `FriendOptions.cs`, `FriendQueries.cs` (`FriendIdsOf(db, userId)`, `AreFriendsAsync(db, a, b)` : passage obligé, comme `BlockQueries`, qui écarte déjà les masqués), `SocialProof.cs`, `FriendSuggestions.cs`, `FriendRequestReportableContent.cs`, migration `AddFriendships` (avec index sur le destinataire et le demandeur par statut), tests `api/tests/Uzu.Api.Tests/Friends/FriendRequestTests.cs`, `FriendRemovalTests.cs`, `FriendBlockTests.cs`, `FriendSuggestionTests.cs`, `SocialProofTests.cs`, `FriendNotificationTests.cs`, `FriendAccountTests.cs`.
- **Modifier :** `Features/Users/UserResponses.cs`, `UserEndpoints.cs`, `AccountDeletion.cs`, `AccountSuspension.cs`, `Features/Blocks/BlockEndpoints.cs` (le blocage agit sur l'amitié), `Features/Notifications/NotificationRequest.cs`, `NotificationTexts.cs`, `NotificationPreferences.cs` (préférence `Social`, que la tâche 45 réutilise), `NotificationContracts.cs`, `Features/Reports/ReportableContent.cs` (type `FriendRequest`), `Infrastructure/Http/RateLimiting.cs` (`sendFriendRequest`, `acceptFriendRequest` dans `SensitiveEndpoints`), `Infrastructure/Persistence/UzuDbContext.cs`, `Program.cs`, `appsettings.json` (`Friends:MaxPendingSent` 30), `Common/ErrorCodes.cs`, `api/README.md`.
- **Interfaces :**
  - `Friendship` : `Id`, `RequesterId`, `AddresseeId`, `PairKey` (paire triée, unique : une seule ligne par paire), `Status` (`Pending`, `Accepted`), `Message?` (≤ 300), `CreatedAt`, `AcceptedAt?`, `IgnoredAt?` (demande ignorée par son destinataire, ou créée déjà ignorée quand l'un a bloqué l'autre ; elle disparaît de la liste du destinataire, l'expéditeur la voit toujours « envoyée »).
  - `POST /friend-requests { userId, message? }` → `{ friendshipId, state }` (`RequestSent` ou `Friend` si la demande croise une demande reçue) ; `POST /friend-requests/{id}/accept` ; `POST /friend-requests/{id}/ignore` ; `DELETE /friend-requests/{id}` (annule une demande envoyée) ; `DELETE /friends/{userId}` (retire un ami).
  - `GET /me/friends?before&limit`, `GET /users/{id}/friends?before&limit` (amis de la personne, réservé à elle-même et à ses amis), `GET /me/friend-requests?direction=Received|Sent&before&limit` (hors demandes ignorées), `GET /me/friend-suggestions?limit` → `[{ user, reason, walksTogether, mutualFriendCount }]` (`reason` : `WalkedTogether` ou `FriendsOfFriends`).
  - `PublicUserResponse` gagne `friendCount`, `friendshipState` (`None`, `RequestSent`, `RequestReceived`, `Friend` ; une demande que j'ai ignorée compte pour `None`), `friendshipId?` et `socialProof?` (nul sur son propre profil) : `{ mutualFriendCount, mutualFriends[≤ 3], walksTogether, friendsWhoWalkedWith { count, friends[≤ 3] } }`.
  - Notifications `friend_request` (« Nouvelle demande d'ami » / « {nom} veut devenir ton ami. ») et `friend_accepted` (« Demande acceptée » / « {nom} et toi êtes amis. »), préférence `social`.
- **Étapes :** 1. entité, migration, `FriendQueries` ; 2. envoi, acceptation, ignorance, annulation, retrait ; 3. effet du blocage (l'amitié et les demandes entre les deux sont traitées dans `BlockEndpoints`) ; 4. liste, suggestions, preuve sociale ; 5. notifications, limites de débit, signalement du message ; 6. effets de la suspension et de la suppression de compte ; 7. README.

| Règle | Test |
| --- | --- |
| Une demande par paire : demander à quelqu'un qui a déjà une demande de moi, ou à un ami : 409 `friend.already_requested` ou `friend.already_friends` | `FriendRequestTests.One_request_per_pair` |
| Demander à quelqu'un qui m'a déjà demandé en ami : nous devenons amis, et la première personne est notifiée | `FriendRequestTests.Crossing_requests_make_friends` |
| Demande à soi-même : 409 `friend.self` | `FriendRequestTests.Cannot_request_self` |
| Message facultatif, 300 caractères au plus ; destinataire inconnu ou supprimé : 404 `user.not_found` | `FriendRequestTests.Message_is_optional_and_bounded` |
| Accepter : seul le destinataire ; ils deviennent amis ; sinon 404 `friend.not_found` | `FriendRequestTests.Only_addressee_accepts` |
| Ignorer est silencieux : aucune notification, l'expéditeur voit toujours « envoyée », l'appel est idempotent | `FriendRequestTests.Ignore_is_silent_for_sender` |
| Après ignorance, l'expéditeur ne peut pas renvoyer (409 `friend.already_requested`) ; le destinataire peut encore accepter en envoyant à son tour une demande | `FriendRequestTests.Ignored_cannot_be_resent_but_crossing_accepts` |
| 30 demandes envoyées en attente au plus, ignorées comprises : 409 `friend.pending_limit` ; accepter ou annuler en libère une | `FriendRequestTests.Pending_sent_cap` |
| Annuler une demande envoyée : l'expéditeur seulement (un tiers : 404) ; une nouvelle demande est possible ensuite | `FriendRemovalTests.Sender_cancels_request` |
| Retirer un ami : l'un ou l'autre, sans notification ; la ligne disparaît | `FriendRemovalTests.Remove_friend_is_silent` |
| Bloqué ou bloquant : l'envoi répond comme un succès, la ligne est créée déjà ignorée, rien n'est notifié ; indiscernable d'une demande ignorée | `FriendBlockTests.Blocked_request_is_indistinguishable_from_ignored` |
| Bloquer supprime l'amitié et les demandes du bloqueur ; les demandes du bloqué vers lui passent en ignorées | `FriendBlockTests.Block_removes_friendship_and_requests` |
| Listes d'amis, comptes et suggestions sans compte supprimé, suspendu ou masqué | `FriendRemovalTests.Lists_exclude_hidden_and_suspended` |
| `GET /users/{id}/friends` réservé à la personne et à ses amis : sinon 403 `friend.list_private` | `SocialProofTests.Friend_list_is_friends_only` |
| `friendCount` visible de tous les membres, masqués et suspendus exclus | `SocialProofTests.Friend_count_is_public_and_clean` |
| Amis en commun = mes amis qui sont aussi ses amis, trois noms au plus | `SocialProofTests.Mutual_friends` |
| Balades faites ensemble : balades faites (définition de la tâche 40) où nous étions tous deux | `SocialProofTests.Walks_together` |
| « A marché avec » : mes amis qui ont fait au moins une balade avec cette personne, avec leur nombre, trois noms au plus | `SocialProofTests.Friends_who_walked_with` |
| Pas de preuve sociale sur son propre profil ; profil masqué : 404 (tâche 37) | `SocialProofTests.No_social_proof_on_own_profile` |
| Suggestions : personnes avec qui j'ai marché, puis amis d'amis ; hors moi, amis, demandes en cours (envoyées ou reçues, ignorées comprises), masqués, suspendus ; tri par balades ensemble puis amis en commun ; 20 par défaut, 50 au plus | `FriendSuggestionTests.Ranking_and_exclusions` |
| `friend_request` au destinataire (jamais pour une demande créée ignorée), `friend_accepted` à l'expéditeur ; rien si la préférence `social` est coupée | `FriendNotificationTests.Types_and_preference` |
| Le message d'une demande est signalable par son destinataire (type `FriendRequest`) | `FriendRequestTests.Request_message_is_reportable` |
| `sendFriendRequest` et `acceptFriendRequest` sont des écritures sensibles | `Common/RateLimitingTests` (test existant, nom vérifié) |
| Suppression de compte : amitiés et demandes supprimées des deux côtés | `FriendAccountTests.Account_deletion_removes_friendships` |
| Suspension : le compte disparaît des listes, comptes, suggestions et preuves sociales des autres, ses demandes sont gardées sans notification ; le rétablissement remet tout | `FriendAccountTests.Suspension_hides_and_restores` |

- **Validation :** standard API ; `dotnet test --filter "FullyQualifiedName~Friends|FullyQualifiedName~Block"` ; plan d'exécution de la preuve sociale relu sur le jeu de démonstration (`EXPLAIN ANALYZE`, noté dans le compte rendu).
- **Terminé quand :** tests verts, contrat régénéré ; `FriendQueries` documenté dans le README comme passage obligé ; préférence `social` exposée par `GET /me/notification-preferences`.

### Tâche 68 — Mobile : amis, preuve sociale, écran « Mes amis »

- **Côté :** `mobile` · **Dépend de :** 67 fusionnée, et 42 (elles modifient toutes deux `users/[id].tsx`) · **Modèle :** Sonnet
- **Créer :** `src/api/friends.ts`, `src/app/(app)/friends.tsx` (« Mes amis » : sections Demandes reçues, Suggestions, Mes amis, Demandes envoyées ; avec un paramètre `userId`, la liste d'amis d'un autre membre), `src/components/FriendButton.tsx`, `src/components/SocialProof.tsx`, `src/components/FriendRow.tsx`, tests `src/__tests__/friends.test.tsx`, `src/__tests__/friend-profile.test.tsx`, `src/components/__tests__/FriendButton.test.tsx`.
- **Modifier :** `src/app/(app)/users/[id].tsx` (bouton d'ami, bloc de preuve sociale, nombre d'amis qui ouvre la liste quand elle est visible), `src/app/(app)/(tabs)/profile.tsx` (entrée « Mes amis » avec le nombre de demandes reçues), `src/api/notifications.ts` (`preferenceNames` gagne `social`), `src/api/enums.ts`, `src/api/types.ts`, `src/api/schema.d.ts` (régénéré), `src/notifications/routing.ts` (`friend_request` ouvre « Mes amis », `friend_accepted` ouvre le profil de l'ami), `src/app/(app)/_layout.tsx`, `src/components/index.ts`, `src/strings/fr.ts` (bloc `friends` ; bloc `notifications` pour la préférence `social`), `src/__tests__/notification-settings.test.tsx`.
- **Règles et tests :** le bouton suit `friendshipState` : « Ajouter en ami » (champ de message facultatif de 300 caractères), « Demande envoyée » (appui : annuler), « Accepter » et « Ignorer », « Ami » (retirer, avec confirmation) (`FriendButton.test.tsx`) ; une demande ignorée disparaît de la liste sans rien dire (`friends.test.tsx`) ; le profil d'un autre membre montre « {n} amis en commun » avec trois noms et avatars, « {n} balades ensemble » et « A marché avec {prénom} » (`friend-profile.test.tsx`) ; aucun de ces blocs sur son propre profil (`friend-profile.test.tsx`) ; le nombre d'amis d'un non-ami n'ouvre pas la liste (`friend-profile.test.tsx`) ; erreurs `friend.pending_limit`, `friend.already_requested`, `friend.list_private` traduites (`friends.test.tsx`) ; les notifications `friend_request` et `friend_accepted` ouvrent le bon écran (`src/notifications/__tests__`) ; la préférence `social` s'affiche dans les réglages de notification (`notification-settings.test.tsx`).
- **Validation :** standard mobile ; `npm test -- friends friend-profile FriendButton routing notification-settings navigation-order`.
- **Terminé quand :** scénario d'amis du lot 2 joué dans le simulateur, en clair et en sombre.

---

## Lot 3 — Souvenirs et fil

**Terminé quand :** après une balade, un membre publie un souvenir avec deux photos et deux chiens identifiés ; il apparaît sur son profil, la page des deux chiens et le fil d'un voisin, qui met une patte et commente ; l'auteur est notifié ; le fil d'un nouveau compte montre au moins les cartes automatiques ; un souvenir « Amis seulement » n'est vu que par les amis de l'auteur, et la pastille « Mes amis » du fil le montre à un ami éloigné.

### Tâche 44 — Souvenirs et galeries

- **Côté :** `api` · **Dépend de :** 41, 67 (amis, pour l'audience) · **Modèle :** Opus
- **Créer :** `Features/Souvenirs/Souvenir.cs` (`Souvenir`, `SouvenirDog`, énumération `SouvenirAudience`), `Features/Souvenirs/SouvenirContracts.cs`, `SouvenirEndpoints.cs`, `SouvenirQueries.cs` (visibilité : retiré, auteur masqué ou suspendu, audience via `FriendQueries`), `SouvenirReportableContent.cs`, `Features/Dogs/DogAccess.cs` (première version : `CanTagAsync` = propriétaire ; étendu à la tâche 49), migration `AddSouvenirs`, tests `Souvenirs/SouvenirTests.cs`, `Souvenirs/SouvenirTagTests.cs`, `Souvenirs/SouvenirVisibilityTests.cs`, `Souvenirs/GalleryTests.cs`.
- **Modifier :** `Features/Photos/Photo.cs` (`SouvenirId`), `Infrastructure/Persistence/UzuDbContext.cs`, `Program.cs`, `RateLimiting.cs` (`createSouvenir`), `AccountDeletion.cs`, `Features/Reports/ReportableContent.cs` (type `Souvenir`, `Photo`), `api/README.md`.
- **Interfaces :**
  - `Souvenir` : `Id`, `AuthorId`, `Text` (≤ 1 000), `WalkId?`, `CareId?` (colonne ajoutée à la tâche 51), `ShowInFeed`, `Audience` (`Members` « Tous les membres », par défaut ; `Friends` « Amis seulement »), `Area` (point de case, nul possible), `CreatedAt`, `EditedAt?`, `RemovedAt?`. `SouvenirDog` : `SouvenirId`, `DogId`, `TaggedById`.
  - `POST /souvenirs { text, photoIds[1..6], dogIds[0..10], walkId?, showInFeed, audience }` ; `GET /souvenirs/{id}` ; `PATCH /souvenirs/{id} { text, showInFeed, audience }` ; `DELETE /souvenirs/{id}` ; `DELETE /souvenirs/{id}/photos/{photoId}` ; `DELETE /souvenirs/{id}/dogs/{dogId}`.
  - `GET /users/{id}/souvenirs`, `GET /dogs/{id}/souvenirs`, `GET /users/{id}/photos`, `GET /dogs/{id}/photos` (galeries dérivées), avec `before` et `limit`.
  - `SouvenirResponse { id, author, text, photos[], dogs[], walk?, createdAt, editedAt?, showInFeed, audience }`.

| Règle | Test |
| --- | --- |
| 1 à 6 photos, toutes des brouillons de l'auteur ; sinon `photo.not_found` ou erreur de validation | `SouvenirTests.Photos_must_be_own_drafts` |
| On n'identifie que les chiens auxquels on est lié : 403 `dog.forbidden` | `SouvenirTagTests.Can_tag_only_linked_dogs` |
| Un propriétaire d'un chien identifié peut retirer l'identification | `SouvenirTagTests.Owner_can_untag_dog` |
| Balade liée seulement si l'auteur y était et qu'elle a commencé : 409 `souvenir.walk_not_attended` | `SouvenirTests.Walk_link_requires_attendance` |
| Retirer la dernière photo : 409 `souvenir.last_photo` | `SouvenirTests.Cannot_remove_last_photo` |
| Zone = case du lieu de la balade liée, sinon zone de l'auteur, sinon aucune | `SouvenirTests.Area_comes_from_walk_then_home` |
| Souvenir d'une personne masquée, retiré ou d'un compte suspendu : 404 et absent des listes | `SouvenirVisibilityTests.Hidden_souvenirs_are_not_listed` |
| Audience `Members` par défaut ; l'auteur la change après coup, l'effet est immédiat | `SouvenirTests.Audience_defaults_to_members_and_can_change` |
| Audience `Friends` : visible de l'auteur, de ses amis et des humains des chiens identifiés (ils sont prévenus par `dog_tagged`) ; pour tout autre, 404 et absent des listes | `SouvenirVisibilityTests.Friends_only_visibility` |
| Retirer un ami cache ses souvenirs « Amis seulement » ; redevenir ami les rend | `SouvenirVisibilityTests.Unfriend_hides_friends_only` |
| Les photos d'un souvenir « Amis seulement » restent hors des galeries vues par un non-ami | `GalleryTests.Friends_only_photos_are_not_in_public_galleries` |
| Supprimer un souvenir efface ses fichiers après validation | `SouvenirTests.Delete_removes_files` |
| Suppression de compte : souvenirs et photos supprimés ; identifications de ses chiens supprimées | `SouvenirTests.Account_deletion_removes_souvenirs` |
| Galerie d'un chien = photos des souvenirs visibles qui l'identifient | `GalleryTests.Dog_gallery_is_derived` |

- **Validation :** standard API ; `dotnet test --filter "FullyQualifiedName~Souvenirs"`.
- **Terminé quand :** tests verts ; type `Souvenir` signalable.

### Tâche 45 — Pattes et commentaires

- **Côté :** `api` · **Dépend de :** 44 · **Modèle :** Sonnet (effort élevé)
- **Créer :** `Features/Souvenirs/SouvenirReaction.cs`, `Features/Souvenirs/Comment.cs`, `CommentEndpoints.cs`, `CommentContracts.cs`, `ReactionEndpoints.cs`, `CommentReportableContent.cs`, migration `AddReactionsAndComments`, tests `Souvenirs/ReactionTests.cs`, `Souvenirs/CommentTests.cs`, `Notifications/SocialNotificationTests.cs`.
- **Modifier :** `SouvenirContracts.cs` (`pawCount`, `pawedByMe`, `commentCount`), `Features/Notifications/NotificationRequest.cs`, `NotificationTexts.cs`, `NotificationPreferences.cs` (`Social`, déjà ajoutée par la tâche 67 : seul le texte des nouveaux types est ajouté), `NotificationContracts.cs`, `RateLimiting.cs` (`createComment`, `pawSouvenir`), `AccountDeletion.cs`, `ReportableContent.cs` (type `Comment`).
- **Interfaces :** `PUT /souvenirs/{id}/paw`, `DELETE /souvenirs/{id}/paw`, `GET /souvenirs/{id}/paws`, `GET /souvenirs/{id}/comments?before&limit`, `POST /souvenirs/{id}/comments { text }`, `DELETE /souvenirs/{id}/comments/{commentId}`. Notifications `souvenir_pawed`, `souvenir_commented`, `dog_tagged` (préférence `social`).

| Règle | Test |
| --- | --- |
| Une patte par personne et par souvenir ; `PUT` et `DELETE` idempotents | `ReactionTests.Paw_is_idempotent` |
| Souvenir invisible pour moi : 404 pour patte et commentaire | `CommentTests.Cannot_act_on_hidden_souvenir` |
| Commentaire de 1 à 500 caractères | `CommentTests.Comment_length` |
| L'auteur du commentaire ou du souvenir le supprime ; sinon 403 `comment.forbidden` | `CommentTests.Who_can_delete_comment` |
| Au plus une notification de patte par souvenir et par heure, regroupée (« Camille et 2 autres ») | `SocialNotificationTests.Paws_are_grouped_hourly` |
| Personne n'est notifié de sa propre action | `SocialNotificationTests.No_self_notification` |
| Identifier un chien notifie ses autres humains | `SocialNotificationTests.Tag_notifies_dog_humans` |
| Suppression de compte : pattes supprimées, commentaires gardés sans auteur | `CommentTests.Account_deletion_keeps_comments_anonymous` |
| Commentaires d'une personne masquée absents | `CommentTests.Hidden_authors_comments_are_excluded` |

- **Validation :** standard API ; `dotnet test --filter "FullyQualifiedName~Reaction|FullyQualifiedName~Comment|FullyQualifiedName~Social"`.
- **Terminé quand :** tests verts ; la préférence `social` (tâche 67) couvre aussi ces trois types.

### Tâche 46 — Fil d'actualité

- **Côté :** `api` · **Dépend de :** 45 (et 67, par la 44) · **Modèle :** Opus
- **Créer :** `Features/Feed/FeedEndpoints.cs`, `FeedContracts.cs`, `FeedQueries.cs`, `FeedOptions.cs`, `FeedCursor.cs`, tests `Feed/FeedTests.cs`, `Feed/FeedCardsTests.cs`, `Feed/FeedPaginationTests.cs`.
- **Modifier :** `Program.cs`, `appsettings.json` (`Feed:RadiusKm` 15, `Feed:NewWalkDays` 7, `Feed:NewDogDays` 14), migration `AddFeedIndexes` (index GiST sur `souvenirs.area`, index sur `created_at`), `api/README.md`.
- **Interfaces :** `GET /feed?lat&lng&filter&before&limit` (`filter` ∈ `All` par défaut, `Nearby` « Autour de moi », `Friends` « Mes amis ») → `{ items: FeedItemResponse[], next }` ; `FeedItemResponse { kind, occurredAt, souvenir?, walk?, dog?, careRequest? }` ; `kind` ∈ `Souvenir`, `NewWalk`, `NewDog`, `DogBirthday` (`CareRequest` ajouté à la tâche 51). Les cartes automatiques n'apparaissent qu'avec `All` et `Nearby`.

| Règle | Test |
| --- | --- |
| Souvenir visible si `showInFeed`, audience compatible (tâche 44) et, avec `All` : zone dans le rayon du lecteur, ou auteur compagnon de balade, ou auteur ami | `FeedTests.Souvenirs_local_buddies_and_friends` |
| `Nearby` : seulement les souvenirs de la zone du lecteur ; un ami éloigné n'y figure pas | `FeedTests.Filter_nearby_excludes_distant_friends` |
| `Friends` : seulement les souvenirs de mes amis, à toute distance, sans carte automatique | `FeedTests.Filter_friends_ignores_distance` |
| Le souvenir « Amis seulement » d'un compagnon de balade qui n'est pas ami est absent du fil | `FeedTests.Friends_only_souvenir_needs_friendship` |
| Point du lecteur : paramètres, sinon sa zone, sinon centre par défaut | `FeedTests.Viewer_point_fallbacks` |
| Nouvelle balade : créée depuis 7 jours, prévue, à venir, dans le rayon | `FeedCardsTests.New_walk_card` |
| Nouveau chien : créé depuis 14 jours, un de ses humains a une zone dans le rayon ; seule la commune est montrée | `FeedCardsTests.New_dog_card_shows_commune_only` |
| Anniversaire : chien dans le rayon, d'un compagnon ou d'un ami, le jour même | `FeedCardsTests.Birthday_card` |
| Contenus masqués et retirés exclus de toutes les cartes | `FeedTests.Hidden_content_is_excluded` |
| Pagination stable par (`occurredAt`, `kind`, `id`), sans doublon ni trou | `FeedPaginationTests.Cursor_is_stable` |
| Curseur invalide : 400 `request.invalid` | `FeedPaginationTests.Invalid_cursor` |

- **Validation :** standard API ; `dotnet test --filter "FullyQualifiedName~Feed"` ; plan d'exécution relu sur le jeu de démonstration (`EXPLAIN ANALYZE`, noté dans le compte rendu).
- **Terminé quand :** tests verts ; le fil d'un compte neuf du jeu de démonstration n'est pas vide.

### Tâche 47 — Mobile : souvenirs

- **Côté :** `mobile` · **Dépend de :** 44 à 46 fusionnées · **Modèle :** Sonnet (effort élevé)
- **Créer :** `src/api/souvenirs.ts`, `src/app/(app)/souvenirs/new.tsx` (photos, texte, chiens, balade liée, audience, « Afficher dans le fil »), `src/app/(app)/souvenirs/[id].tsx` (détail, commentaires), `src/components/SouvenirCard.tsx`, `src/components/PawButton.tsx`, `src/components/CommentRow.tsx`, `src/components/DogTagPicker.tsx`, `src/components/AudiencePicker.tsx` (« Tous les membres » ou « Amis seulement »), tests `src/__tests__/souvenirs.test.tsx`, `src/components/__tests__/SouvenirCard.test.tsx`.
- **Modifier :** `src/app/(app)/users/[id].tsx`, `src/app/(app)/(tabs)/profile.tsx`, `src/app/(app)/dogs/[id]/index.tsx` (sections Souvenirs et Galerie), `src/app/(app)/walks/[id]/index.tsx` (« Partager un souvenir » après la balade), `src/lib/report.ts` (`souvenir`, `comment`, `photo`), `src/notifications/routing.ts`, `src/app/(app)/_layout.tsx`, `src/strings/fr.ts` (bloc `souvenir`).
- **Règles et tests :** bouton Publier inactif sans photo (`souvenirs.test.tsx`) ; la patte s'affiche aussitôt et revient en arrière sur erreur (`SouvenirCard.test.tsx`) ; souvenir 404 : écran « Ce souvenir n'est plus disponible » (`souvenirs.test.tsx`) ; audience « Tous les membres » par défaut, modifiable avant et après publication (`souvenirs.test.tsx`) ; la carte d'un souvenir « Amis seulement » le signale (`SouvenirCard.test.tsx`) ; notifications `souvenir_pawed`, `souvenir_commented`, `dog_tagged` ouvrent le souvenir (`src/notifications/__tests__`).
- **Validation :** standard mobile ; `npm test -- souvenirs SouvenirCard routing`.
- **Terminé quand :** publication du scénario du lot 3 jouée dans le simulateur.

### Tâche 48 — Mobile : onglet Fil

- **Côté :** `mobile` · **Dépend de :** 47 · **Modèle :** Sonnet
- **Créer :** `src/app/(app)/(tabs)/feed.tsx`, `src/api/feed.ts`, `src/components/FeedCard.tsx` (une variante par `kind`), `src/components/FeedFilterChips.tsx` (pastilles « Autour de moi » et « Mes amis »), tests `src/__tests__/feed.test.tsx`.
- **Modifier :** `src/app/(app)/(tabs)/_layout.tsx` (onglet `feed` entre `index` et `mine`, icône à ajouter dans `src/components/Icon.tsx`), `src/strings/fr.ts` (`tabs.feed` « Fil », bloc `feed`).
- **Règles et tests :** ordre des onglets conforme au tri d'Expo Router (`navigation-order.test.ts`) ; chargement de la page suivante en fin de liste (`feed.test.tsx`) ; état vide avec invitation à publier ou à rejoindre une balade (`feed.test.tsx`) ; sans localisation, le fil se charge quand même (`feed.test.tsx`) ; une seule pastille active à la fois, la retoucher revient à tout (`feed.test.tsx`) ; « Mes amis » sans souvenir : « Tes amis n'ont rien publié », avec un lien vers « Mes amis » (`feed.test.tsx`).
- **Validation :** standard mobile ; `npm test -- feed navigation-order`.
- **Terminé quand :** quatre onglets (Balades, Fil, Mes balades, Profil), scénario du lot 3 complet.

---

## Lot 4 — Garde et gardiens réguliers

**Terminé quand :** Victor invite Thomas comme gardien régulier d'Oslo ; Thomas inscrit Oslo à une balade (« Oslo y va avec Thomas · En garde ») ; Victor publie une promenade chaque jeudi à midi ; Léa, inconnue, postule et se voit proposer une balade d'abord ; Thomas est choisi, publie un souvenir pendant la garde (carnet), la garde se termine seule, les deux laissent un avis visible sur les profils après publication.

### Tâche 49 — Trois niveaux de droits sur un chien : propriétaire principal, copropriétaire, gardien régulier

- **Côté :** `api` · **Dépend de :** 46 · **Modèle :** Opus
- **Décision du porteur :** pas de droits égaux entre propriétaires. Sa note des points ouverts (un propriétaire principal, toujours le créateur du chien, puis des copropriétaires) l'emporte sur la décision 2 de l'ADR 0042. Libellés affichés : « Propriétaire », « Copropriétaire », « Gardien régulier » (et « Garde en cours » pour un gardien ponctuel, tâche 51).
- **Matrice des droits** (validée case par case par le porteur, question 2) :

| Action | Propriétaire principal | Copropriétaire | Gardien régulier, ou gardien ponctuel pendant la garde |
| --- | --- | --- | --- |
| Modifier la page et les photos du chien | oui | oui | non |
| Inscrire le chien à des balades | oui | oui | oui |
| Publier des souvenirs identifiant le chien | oui | oui | oui |
| Créer une demande de garde ou de promenade | oui | oui | non |
| Inviter ou retirer un gardien | oui | oui | non |
| Inviter un copropriétaire | oui | non | non |
| Retirer un copropriétaire | oui | non | non |
| Supprimer le chien | oui | non | non |
| Transmettre le rôle de principal | oui | non | non |

- **Principal :** le créateur du chien. S'il quitte le chien ou supprime son compte, le rôle passe au copropriétaire le plus ancien (lien le plus ancien) ; le chien n'est supprimé que s'il ne reste aucun copropriétaire. Le rôle se transmet aussi explicitement. Un copropriétaire ou un gardien se retire seul à tout moment.
- **Créer :** migration `AddDogCarerRole` (`dog_members.is_primary`, index unique partiel : un seul principal par chien ; le lien `Owner` le plus ancien de chaque chien devient principal), tests `Dogs/DogRightsMatrixTests.cs`, `Dogs/DogCarerTests.cs`, `Dogs/PrimaryOwnerTests.cs`, `Dogs/DogInvitationLimitTests.cs`, `Walks/CarerRegistrationTests.cs`.
- **Modifier :** `Features/Dogs/Dog.cs` (`DogMemberRole.Carer`), `DogMember.cs` (`IsPrimary`), `DogAccess.cs` (une méthode par ligne de la matrice : `CanEdit`, `CanRegisterAsync(dog, user, walkStartsAt)`, `CanTagAsync(dog, user, at)`, `CanCreateCareRequest`, `CanManageCarers`, `CanInviteOwner`, `CanRemoveOwner`, `CanDelete`, `CanHandOverPrimary`), `DogEndpoints.cs` (`FindOwnedDogAsync` passe par `DogAccess` ; `GET /me/dogs` renvoie tous les chiens liés avec `myRole` ; `DELETE /dogs/{id}/members/{userId}` ; `POST /dogs/{id}/primary-owner { userId }` transmet le rôle ; `DELETE /dogs/{id}` réservé au principal ; `DELETE /dogs/{id}/members/me` : le principal qui part transmet le rôle), `DogInvitation.cs`, `DogInvitationEndpoints.cs` (rôle `Owner` = copropriétaire : principal seulement ; rôle `Carer` : principal ou copropriétaire), `DogInvitationContracts.cs`, `DogResponse.cs` (`members[].isPrimary`, `myRole` ∈ `PrimaryOwner`, `CoOwner`, `Carer`), `Features/Walks/Registration.cs` (`BroughtAs`), `RegistrationRules.cs`, `RegistrationEndpoints.cs`, `WalkResponses.cs` (`ParticipantResponse.broughtAs`), `Features/Souvenirs/SouvenirEndpoints.cs`, `NotificationRequest.cs`, `NotificationTexts.cs` (`dog_registered_by_carer`, `dog_primary_changed`, `dog_deleted`), `AccountDeletion.cs` (le principal qui supprime son compte transmet son rôle), `Common/ErrorCodes.cs` (`dog.not_primary_owner`, `dog.target_not_owner`, `dog.cannot_remove_primary`, `dog.already_member`, `dog.carer_limit_reached`, `invitation.limit_reached`), tests existants `Dogs/DogInvitationTests.cs` (le rôle `Carer` n'est plus refusé) et les tests V1 de suppression d'un chien (`dog.has_other_owners` est remplacé par `dog.not_primary_owner`).

| Règle | Test |
| --- | --- |
| Le créateur d'un chien est propriétaire principal ; la migration marque le lien `Owner` le plus ancien | `PrimaryOwnerTests.Creator_is_primary` |
| Un seul principal par chien | `PrimaryOwnerTests.Single_primary_per_dog` |
| Chaque cellule de la matrice, pour chacun des trois niveaux (test piloté par les données du tableau) | `DogRightsMatrixTests.Matrix_matches_specification` |
| Gardien : modifier la page ou les photos du chien : 403 `dog.forbidden` | `DogCarerTests.Carer_cannot_edit_dog` |
| Gardien : créer une demande de garde ou de promenade : refusé (`CanCreateCareRequest` ; le point d'entrée arrive à la tâche 50, qui le teste aussi) | `DogCarerTests.Carer_cannot_create_care_request` |
| Gardien : inviter ou retirer un gardien : 403 `dog.forbidden` | `DogCarerTests.Carer_cannot_manage_carers` |
| Gardien : inviter ou retirer un copropriétaire, supprimer le chien, transmettre le rôle : 403 `dog.forbidden` | `DogCarerTests.Carer_cannot_do_owner_only_actions` |
| Copropriétaire : inviter un copropriétaire : 403 `dog.not_primary_owner` | `PrimaryOwnerTests.Coowner_cannot_invite_owner` |
| Copropriétaire : retirer un autre copropriétaire : 403 `dog.not_primary_owner` | `PrimaryOwnerTests.Coowner_cannot_remove_owner` |
| Copropriétaire : supprimer le chien : 403 `dog.not_primary_owner` | `PrimaryOwnerTests.Coowner_cannot_delete_dog` |
| Copropriétaire : transmettre le rôle de principal : 403 `dog.not_primary_owner` | `PrimaryOwnerTests.Coowner_cannot_hand_over` |
| Le principal et le copropriétaire invitent et retirent un gardien | `DogCarerTests.Owners_manage_carers` |
| Le principal retire un copropriétaire ; se retirer lui-même par cette route : 409 `dog.cannot_remove_primary` | `PrimaryOwnerTests.Primary_removes_coowner` |
| Le principal supprime le chien même avec des copropriétaires ; les autres humains du chien reçoivent `dog_deleted` | `PrimaryOwnerTests.Primary_deletes_dog_and_others_are_told` |
| Transmettre : la cible doit être copropriétaire (sinon 409 `dog.target_not_owner`) ; elle devient principal, l'ancien principal devient copropriétaire, la cible est notifiée | `PrimaryOwnerTests.Hand_over_swaps_roles` |
| Le principal qui quitte le chien transmet son rôle au copropriétaire le plus ancien ; s'il est le seul propriétaire : 409 `dog.last_owner` | `PrimaryOwnerTests.Primary_leaving_passes_role_on` |
| Suppression du compte du principal : rôle transmis au copropriétaire le plus ancien ; le chien n'est supprimé que s'il n'y en a plus (liens de gardien détachés) | `PrimaryOwnerTests.Account_deletion_passes_role_or_deletes_dog` |
| Un copropriétaire ou un gardien se retire seul à tout moment | `DogCarerTests.Self_removal` |
| Les liens de gardien ne comptent pas dans les 20 chiens ; 30 au plus : 409 `dog.carer_limit_reached` | `DogCarerTests.Carer_links_have_own_limit` |
| Inviter un humain déjà lié : 409 `dog.already_member` | `DogInvitationLimitTests.Already_member_is_refused` |
| 10 invitations en attente au plus par chien : 409 `invitation.limit_reached` | `DogInvitationLimitTests.Eleventh_pending_invitation_is_refused` |
| Inscription par un gardien : `broughtAs = RegularCarer`, propriétaires notifiés | `CarerRegistrationTests.Carer_registration_is_marked_and_notified` |
| Règles d'inscription V1 inchangées pour le gardien (doublon, gabarit, places, blocage de l'humain de l'inscription) | `CarerRegistrationTests.V1_rules_apply_to_carer` |

- **Validation :** standard API ; `dotnet test --filter "FullyQualifiedName~Dogs|FullyQualifiedName~Registration"`.
- **Terminé quand :** tests verts, y compris les tests V1 adaptés ; ordre des verrous inchangé (compte, chiens, balades) ; la matrice du tableau figure dans le README et dans la spécification.

### Tâche 50 — Demandes de garde et candidatures

- **Côté :** `api` · **Dépend de :** 49, 67 (amis, pour le classement des candidats) · **Modèle :** Opus
- **Créer :** `Features/Care/CareRequest.cs` (`CareRequest`, `CareRequestDog`, énumérations), `Features/Care/CareApplication.cs`, `Features/Care/Care.cs` (garde confirmée : `Id`, `CareRequestId`, `CarerId`, `StartsAt`, `EndsAt`, `Status`, `CancelledById?`, `CreatedAt`), `CareRequestEndpoints.cs`, `CareApplicationEndpoints.cs`, `CareContracts.cs`, `CareRules.cs`, `CareCandidates.cs`, `CareRequestReportableContent.cs`, migration `AddCareRequests`, tests `Care/CareRequestTests.cs`, `Care/CareApplicationTests.cs`, `Care/CareAcceptConcurrencyTests.cs`, `Care/CareCandidatesTests.cs`.
- **Modifier :** `UzuDbContext.cs`, `Program.cs`, `RateLimiting.cs` (`createCareRequest`, `applyToCareRequest`), `NotificationRequest.cs`, `NotificationTexts.cs`, `NotificationPreferences.cs` (`Care`), `AccountDeletion.cs`, `AccountSuspension.cs`, `ReportableContent.cs`, `Common/ErrorCodes.cs`, `api/README.md`.
- **Interfaces :**
  - `CareRequest` : `Id`, `CreatedById`, `Kind`, `Place`, `StartsAt`, `EndsAt`, `RepeatWeekly`, `RepeatUntil?`, `Note` (≤ 1 000), `TargetUserId?`, `IsPublished`, `Area?`, `Status` (`Open`, `Confirmed`, `Cancelled`, `Expired`, `Completed`), `CreatedAt`.
  - `CareApplication` : `Id`, `CareRequestId`, `CarerId`, `Origin` (`Invited`, `Applied`), `Message` (≤ 500), `Status` (`Pending`, `Accepted`, `Declined`, `Withdrawn`), `CreatedAt`.
  - `POST /care-requests`, `GET /care-requests/{id}`, `PATCH /care-requests/{id}` (tant que `Open`), `POST /care-requests/{id}/cancel`, `GET /care-requests?lat&lng&radiusKm&from&to&kind` (publiées), `GET /me/care-requests?role&when`, `POST /care-requests/{id}/applications`, `GET /care-requests/{id}/applications` (triées), `POST /care-requests/{id}/applications/{applicationId}/accept`, `/decline`, `DELETE /care-requests/{id}/applications/{applicationId}`.
  - `CandidateResponse { application, carer, isFriend, mutualFriendCount, walksTogether, suggestWalkFirst, reviews? }`.
  - Notifications `care_invited`, `care_application`, `care_accepted`, `care_declined`, `care_request_cancelled` (préférence `care`).

| Règle | Test |
| --- | --- |
| Seul un propriétaire (principal ou copropriétaire) de chaque chien crée la demande (1 à 5 chiens) : 403 `care.forbidden` | `CareRequestTests.Only_owners_create` |
| Un gardien régulier ou ponctuel ne crée pas de demande : 403 `care.forbidden` | `CareRequestTests.Carer_cannot_create` |
| Promenade ≤ 3 h ; journée : même date locale, ≤ 14 h ; nuits : de 1 à 30 nuits ; début à venir, au plus 6 mois : `care.invalid_period` | `CareRequestTests.Period_rules_by_kind` |
| Publier exige une zone : 409 `care.home_area_required` ; la zone publiée est la case du créateur | `CareRequestTests.Publishing_requires_home_area` |
| Ciblée : une candidature `Invited` est créée pour la cible ; si la cible a bloqué ou est bloquée, rien n'est créé et la réponse est identique | `CareApplicationTests.Blocked_target_is_indistinguishable` |
| Une candidature par personne et par demande : 409 `care.already_applied` ; un propriétaire des chiens ne postule pas | `CareApplicationTests.One_application_per_carer` |
| `Invited` : la cible accepte ; `Applied` : le créateur accepte ; sinon 403 | `CareApplicationTests.Who_accepts` |
| Accepter crée la garde, passe la demande à `Confirmed`, refuse les autres candidatures en attente et les prévient | `CareApplicationTests.Accept_confirms_and_declines_others` |
| Deux acceptations simultanées : une seule réussit, l'autre 409 `care.not_open` (verrou de la demande) | `CareAcceptConcurrencyTests.Single_winner` |
| Tri des candidats : amis d'abord, puis plus d'amis en commun avec le créateur, puis balades faites ensemble, puis note moyenne, puis distance | `CareCandidatesTests.Ranking_friends_first` |
| `suggestWalkFirst` seulement si le candidat n'est pas ami du créateur et n'a fait aucune balade avec lui | `CareCandidatesTests.Walk_first_only_for_strangers` |
| Demande d'une personne masquée : 404 et absente des listes | `CareRequestTests.Hidden_requests_are_not_listed` |
| Suspension : demandes ouvertes annulées, candidats prévenus ; suppression : idem, candidatures supprimées | `CareRequestTests.Suspension_and_deletion` |

- **Validation :** standard API ; `dotnet test --filter "FullyQualifiedName~Care"`.
- **Terminé quand :** tests verts ; type `CareRequest` signalable.

### Tâche 51 — Vie d'une garde : droits temporaires, répétition, fin, carnet

- **Côté :** `api` · **Dépend de :** 50 · **Modèle :** Opus
- **Créer :** `Features/Care/CareEndpoints.cs`, `Features/Care/CareJob.cs` (fin automatique, occurrence suivante, rappel), `Features/Care/CareCancellation.cs`, migration `AddCareLifecycle` (`souvenirs.care_id`), tests `Care/CareRightsTests.cs`, `Care/CareLifecycleTests.cs`, `Care/CareSeriesTests.cs`, `Care/CareJournalTests.cs`.
- **Modifier :** `Features/Dogs/DogAccess.cs` (garde active), `Features/Walks/RegistrationRules.cs` (`BroughtAs.OneOffCarer`), `Features/Souvenirs/Souvenir.cs`, `SouvenirEndpoints.cs` (`careId`), `Features/Feed/FeedQueries.cs` (carte `CareRequest`), `Features/Walks/WeeklyRecurrence.cs` (réutilisée, sans changer son comportement), `Infrastructure/Jobs/BackgroundJobsService.cs`, `NotificationTexts.cs` (`care_starting`, `care_cancelled`, `care_completed`), `AccountDeletion.cs`, `AccountSuspension.cs`, `Features/Dogs/DogEndpoints.cs` (suppression d'un chien).
- **Interfaces :** `GET /cares/{id}`, `POST /cares/{id}/cancel { reason }`, `POST /care-requests/{id}/stop-series`, `GET /cares/{id}/journal?before&limit`, `GET /me/cares?role&when`.

| Règle | Test |
| --- | --- |
| Le gardien ponctuel inscrit le chien seulement à une balade qui commence pendant la garde (`StartsAt` à `EndsAt`), garde `Scheduled` | `CareRightsTests.Registration_window` |
| Il identifie le chien pendant la garde et 24 h après | `CareRightsTests.Tag_window` |
| Aucun droit avant, après, ni sur une garde annulée | `CareRightsTests.No_rights_outside_window` |
| La tâche passe la garde à `Completed` à sa fin, une seule fois, même après un redémarrage | `CareLifecycleTests.Completion_is_once` |
| Annuler (propriétaire ou gardien, avant la fin) annule les inscriptions à venir faites par le gardien pour ces chiens et prévient l'autre partie | `CareLifecycleTests.Cancel_cleans_registrations` |
| Hebdomadaire : l'occurrence suivante est créée au début de la précédente, même heure locale, même gardien, jusqu'à `RepeatUntil` ou l'arrêt ; jamais deux occurrences à venir | `CareSeriesTests.Next_occurrence_like_walk_series` |
| Rappel 2 h avant le début, au gardien et au créateur, une seule fois | `CareLifecycleTests.Reminder_once` |
| Carnet = souvenirs liés à la garde, visibles des humains des chiens et du gardien, quelle que soit l'audience du souvenir | `CareJournalTests.Journal_lists_linked_souvenirs` |
| Un souvenir « Amis seulement » lié à la garde reste visible des deux parties, même non amies | `CareJournalTests.Parties_see_friends_only_journal_entries` |
| Lier un souvenir à une garde : réservé au gardien et aux propriétaires (principal ou copropriétaire) : 403 `care.forbidden` | `CareJournalTests.Only_parties_link` |
| Gardien suspendu ou supprimé : gardes à venir annulées, propriétaires prévenus | `CareLifecycleTests.Carer_suspension_cancels` |
| Chien supprimé : retiré des gardes ; garde annulée s'il était le seul | `CareLifecycleTests.Dog_deletion` |
| Carte du fil pour une demande publiée ouverte dans le rayon | `Feed/FeedCardsTests.Care_request_card` |

- **Validation :** standard API ; `dotnet test --filter "FullyQualifiedName~Care|FullyQualifiedName~Feed"`.
- **Terminé quand :** tests verts ; changement d'heure couvert comme pour les séries de balades.

### Tâche 52 — Avis après une garde

- **Côté :** `api` · **Dépend de :** 51 · **Modèle :** Sonnet (effort élevé)
- **Créer :** `Features/Care/CareReview.cs`, `CareReviewEndpoints.cs`, `CareReviewContracts.cs`, `CareReviewReportableContent.cs`, migration `AddCareReviews`, tests `Care/CareReviewTests.cs`.
- **Modifier :** `Features/Users/UserResponses.cs` (`reviews { count, average }`), `Features/Care/CareJob.cs` (publication à l'échéance), `CareContracts.cs` (`CandidateResponse.reviews`), `NotificationTexts.cs` (`review_published`), `RateLimiting.cs` (`createCareReview`), `AccountDeletion.cs`, `ReportableContent.cs`.
- **Interfaces :** `CareReview` : `Id`, `CareRequestId`, `AuthorId?`, `SubjectUserId`, `Rating` (1 à 5), `Text` (10 à 500), `CreatedAt`, `PublishedAt?`, `RemovedAt?`. `POST /care-requests/{id}/reviews`, `GET /users/{id}/reviews?before&limit`.

| Règle | Test |
| --- | --- |
| Avis possible seulement après au moins une garde `Completed` de la demande | `CareReviewTests.Requires_completed_care` |
| Le créateur note le gardien, le gardien note le créateur ; personne d'autre : 403 | `CareReviewTests.Only_parties_review` |
| Un avis par auteur et par demande (série comprise) : 409 `review.duplicate` | `CareReviewTests.One_per_request` |
| Dans les 14 jours après la fin de la dernière garde : sinon 409 `review.window_closed` | `CareReviewTests.Window` |
| Publié quand les deux ont écrit, ou à l'échéance ; invisible avant | `CareReviewTests.Double_blind_publication` |
| Avis masqués, retirés exclus de la moyenne | `CareReviewTests.Hidden_reviews_excluded` |
| Suppression du compte auteur : avis gardé sans auteur ; du compte noté : avis reçus supprimés | `CareReviewTests.Account_deletion` |

- **Validation :** standard API ; `dotnet test --filter "FullyQualifiedName~CareReview"`.
- **Terminé quand :** tests verts ; type `Review` signalable.

### Tâche 53 — Mobile : trois niveaux de droits sur un chien

- **Côté :** `mobile` · **Dépend de :** 49 à 52 fusionnées · **Parallèle avec :** 54 · **Modèle :** Sonnet
- **Créer :** tests `src/__tests__/dog-carer.test.tsx`, `src/__tests__/dog-owners.test.tsx`.
- **Modifier :** `src/app/(app)/dogs/[id]/invite.tsx` (rôle « Gardien régulier » actif, plus de « Bientôt » ; le rôle « Copropriétaire » n'est proposé qu'au propriétaire principal), `src/app/(app)/dogs/[id]/index.tsx` (pastilles « Propriétaire », « Copropriétaire », « Gardien régulier » ; actions selon `myRole` : retirer, « Transmettre le rôle de propriétaire à {prénom} » avec confirmation, « Supprimer » réservé au propriétaire), `src/app/(app)/invitation/[token].tsx`, `src/lib/dogMembers.ts`, `src/components/ParticipantRow.tsx` (« Oslo y va avec Thomas · En garde »), `src/components/WalkRegistrationPanel.tsx`, `src/api/dogs.ts`, `src/api/enums.ts`, `src/strings/fr.ts` (bloc `dogInvitation` ; « Garde en cours » pour un gardien ponctuel), `src/__tests__/dog-humans.test.tsx`.
- **Règles et tests :** un gardien ne voit ni « Modifier », ni « Ajouter un humain », ni « Supprimer » (`dog-carer.test.tsx`) ; libellé « En garde » pour `RegularCarer` et `OneOffCarer` (`dog-carer.test.tsx`) ; un copropriétaire voit « Modifier » mais ni « Inviter un copropriétaire », ni « Retirer » un copropriétaire, ni « Supprimer », ni « Transmettre » (`dog-owners.test.tsx`) ; le propriétaire voit toutes ces actions (`dog-owners.test.tsx`) ; erreurs `dog.not_primary_owner`, `dog.target_not_owner`, `invitation.limit_reached` traduites (`dog-humans.test.tsx`).
- **Validation :** standard mobile ; `npm test -- dog-carer dog-owners dog-humans`.
- **Terminé quand :** partie « gardien régulier » du scénario du lot 4 jouée ; les trois niveaux vérifiés avec trois comptes dans le simulateur.

### Tâche 54 — Mobile : demandes de garde et onglet Agenda

- **Côté :** `mobile` · **Dépend de :** 49 à 52 fusionnées · **Parallèle avec :** 53 · **Modèle :** Opus
- **Créer :** `src/api/care.ts`, `src/app/(app)/care-requests/new.tsx`, `src/app/(app)/care-requests/[id]/index.tsx` (vue du créateur : candidats triés, « Proposer une balade d'abord » qui ouvre `walks/new` ; vue du gardien : postuler, retirer), `src/app/(app)/cares/[id]/index.tsx`, `src/components/CareRequestForm.tsx`, `src/components/CareCard.tsx`, `src/components/CandidateRow.tsx`, `src/components/CareDisclaimer.tsx` (« Uzu met en relation… », à accepter avant la première demande ou candidature), tests `src/__tests__/care-request.test.tsx`, `src/__tests__/agenda.test.tsx`.
- **Modifier :** `src/app/(app)/(tabs)/mine.tsx` (devient Agenda : segments Balades et Gardes, à venir et passées), `src/app/(app)/(tabs)/_layout.tsx` (`tabs.agenda` « Agenda »), `src/app/(app)/users/[id].tsx` (« Demander une garde » si le profil de gardien est disponible), `src/notifications/routing.ts`, `src/app/(app)/_layout.tsx`, `src/api/enums.ts`, `src/strings/fr.ts` (blocs `care`, `agenda`).
- **Règles et tests :** formulaire : durées par type et répétition (`care-request.test.tsx`) ; avertissement montré une fois puis mémorisé sur l'appareil (`care-request.test.tsx`) ; Agenda mélange balades et gardes par date (`agenda.test.tsx`) ; « Demander une garde » et le formulaire sont absents pour qui n'est propriétaire ou copropriétaire d'aucun chien (`care-request.test.tsx`) ; notifications `care_*` ouvrent la demande ou la garde (`src/notifications/__tests__`).
- **Validation :** standard mobile ; `npm test -- care-request agenda routing navigation-order`.
- **Terminé quand :** partie « demande, candidature, choix » du scénario du lot 4 jouée.

### Tâche 55 — Mobile : carnet de garde et avis

- **Côté :** `mobile` · **Dépend de :** 53, 54 · **Modèle :** Sonnet
- **Créer :** `src/app/(app)/cares/[id]/journal.tsx`, `src/app/(app)/care-requests/[id]/review.tsx`, `src/app/(app)/reviews/[userId].tsx`, `src/components/ReviewRow.tsx`, `src/components/RatingInput.tsx`, tests `src/__tests__/care-journal.test.tsx`, `src/__tests__/reviews.test.tsx`.
- **Modifier :** `src/app/(app)/souvenirs/new.tsx` (paramètre `careId`), `src/app/(app)/cares/[id]/index.tsx` (lien carnet, « Laisser un avis »), `src/app/(app)/users/[id].tsx` (section Avis), `src/lib/report.ts` (`review`), `src/app/(app)/_layout.tsx`, `src/strings/fr.ts` (bloc `review`).
- **Règles et tests :** « Laisser un avis » visible seulement dans la fenêtre (`reviews.test.tsx`) ; avis en attente : « Ton avis sera publié quand … » (`reviews.test.tsx`) ; souvenir publié depuis la garde apparaît dans le carnet (`care-journal.test.tsx`).
- **Validation :** standard mobile ; `npm test -- care-journal reviews`.
- **Terminé quand :** scénario complet du lot 4 joué.

---

## Lot 5 — Discussions

**Terminé quand :** l'onglet Discussions liste la discussion d'une balade, une conversation privée avec un compagnon de balade et celle d'une demande de garde ; les filtres marchent ; le badge compte les non-lus ; un inconnu qui lui envoie une demande d'ami avec un court message arrive dans « Demandes » : accepté, il devient ami et la conversation s'ouvre avec ce message ; ignoré, l'expéditeur ne le sait pas.

### Tâche 56 — Conversations unifiées

- **Côté :** `api` · **Dépend de :** 52, 67 (amis) · **Modèle :** Opus
- **Règle d'ouverture :** une conversation privée est ouverte entre amis et entre personnes qui partagent une balade non annulée ou une demande de garde (pour se coordonner). Pour écrire à toute autre personne, on envoie une demande d'ami (tâche 67), qui peut porter un court message ; l'accepter ouvre la conversation. Il n'y a **pas** de « demande de message » à part : une seule sorte de demande.
- **Créer :** `Features/Conversations/Conversation.cs` (`Conversation`, `ConversationMember`, énumération `ConversationKind`), `ConversationEndpoints.cs`, `ConversationContracts.cs`, `ConversationAccess.cs`, `InboxQueries.cs`, `ContactRules.cs` (qui peut écrire à qui), migration `AddConversations` (crée une conversation par balade qui a des messages, rattache chaque message, retour arrière compris), tests `Conversations/InboxTests.cs`, `Conversations/DirectConversationTests.cs`, `Conversations/ContactRulesTests.cs`, `Conversations/UnreadCountTests.cs`, `Conversations/ConversationMigrationTests.cs`.
- **Modifier :** `Features/Messages/Message.cs` (`ConversationId` remplace `WalkId`), `MessageEndpoints.cs` (`/walks/{id}/messages` conservés, délégués à la conversation de la balade), `MessageContracts.cs`, `MessageReportableContent.cs`, `Features/Care/CareApplicationEndpoints.cs` (une conversation par candidature), `Features/Friends/FriendEndpoints.cs` (accepter une demande d'ami ouvre la conversation directe et y place le message de la demande, s'il y en avait un), `Features/Users/UserResponses.cs` (`PublicUserResponse.canMessage`), `NotificationRequest.cs`, `NotificationTexts.cs` (`message_posted` avec lien de conversation), `RateLimiting.cs` (`startDirectConversation`, `postConversationMessage`), `AccountDeletion.cs`, `Features/DemoData/DemoConversations.cs`, `UzuDbContext.cs`, `Program.cs`, `api/README.md`.
- **Interfaces :**
  - `Conversation` : `Id`, `Kind` (`Walk`, `Direct`, `Care`), `WalkId?` (unique), `CareApplicationId?` (unique), `DirectKey?` (paire triée, unique), `CreatedAt`, `LastMessageAt?`.
  - `ConversationMember` : `ConversationId`, `UserId`, `LastReadAt?`. Pour une balade, l'accès suit la règle V1 (organisateur et humains `Accepted`) ; la ligne ne sert que de marqueur de lecture.
  - `GET /me/conversations?filter=All|Walks|Direct|Care&before&limit`, `GET /me/conversations/unread-count`, `POST /conversations/direct { userId, text }`, `GET /conversations/{id}`, `GET /conversations/{id}/messages?before&limit`, `POST /conversations/{id}/messages`, `POST /conversations/{id}/read`. La section « Demandes » de la boîte est servie par `GET /me/friend-requests?direction=Received` (tâche 67).
  - `ConversationSummaryResponse { id, kind, title, avatars[], lastMessage?, unreadCount, walkId?, careRequestId? }`.

| Règle | Test |
| --- | --- |
| Discussion de balade : mêmes lecteurs et écrivains qu'en V1 ; visible dans la boîte dès qu'on en est membre, pour les balades à venir ou finies depuis moins de 7 jours, ou ayant des messages | `InboxTests.Walk_threads_follow_v1_access` |
| Conversation directe permise si les deux sont amis, ont partagé une balade non annulée (organisateur ou humain `Accepted`) ou une demande de garde (créateur et candidat) ; sinon 403 `conversation.not_allowed` | `DirectConversationTests.Allowed_for_friends_or_shared_context` |
| Une seule conversation directe par paire | `DirectConversationTests.One_per_pair` |
| Accepter une demande d'ami ouvre la conversation et y place le message de la demande | `ContactRulesTests.Accepting_friend_request_opens_conversation` |
| Blocage dans un sens ou l'autre : 404 `user.not_found`, comme le profil | `ContactRulesTests.Blocked_is_not_found` |
| Retirer un ami sans balade ni garde en commun ferme l'envoi (403 `conversation.not_allowed`), la lecture reste | `ContactRulesTests.Unfriend_closes_sending` |
| `canMessage` du profil public suit `ContactRules` | `ContactRulesTests.Can_message_flag` |
| Conversation de garde : créateur et candidat seulement | `InboxTests.Care_conversation_members` |
| Non-lus : messages après `LastReadAt`, hors les miens, masqués et retirés ; total par filtre | `UnreadCountTests.Unread_rules` |
| Migration : chaque message V1 est rattaché à la conversation de sa balade, l'ordre est conservé | `ConversationMigrationTests.Messages_are_moved` |
| Anciens points d'entrée `/walks/{id}/messages` inchangés pour le client | tests `Messages/MessageTests.cs` verts |
| Suppression de compte : lignes de membre supprimées, messages gardés sans auteur | `DirectConversationTests.Account_deletion` |

- **Validation :** standard API ; `dotnet test --filter "FullyQualifiedName~Conversation|FullyQualifiedName~Message|FullyQualifiedName~Friends"`.
- **Terminé quand :** tests verts ; ADR 0052 et 0056 et spécification à jour des codes `conversation.*`.

### Tâche 57 — Mobile : onglet Discussions

- **Côté :** `mobile` · **Dépend de :** 56 fusionnée, 68 (boutons d'ami) · **Modèle :** Opus
- **Créer :** `src/app/(app)/(tabs)/inbox.tsx`, `src/app/(app)/conversations/[id].tsx`, `src/api/conversations.ts`, `src/components/ConversationRow.tsx`, `src/components/InboxFilters.tsx` (pastilles `Chip`), `src/lib/unread.ts`, tests `src/__tests__/inbox.test.tsx`, `src/__tests__/conversation.test.tsx`.
- **Modifier :** `src/app/(app)/(tabs)/_layout.tsx` (onglet `inbox` entre `mine` et `profile`, badge de non-lus), `src/app/(app)/walks/[id]/messages.tsx` (ouvre la conversation de la balade), `src/lib/thread.ts` (identifiant de conversation, rafraîchissement 15 s gardé), `src/api/messages.ts`, `src/app/(app)/users/[id].tsx` (« Écrire » quand `canMessage`, sinon le bouton « Ajouter en ami » de la tâche 68), `src/app/(app)/care-requests/[id]/index.tsx` (« Discuter »), `src/notifications/routing.ts`, `src/app/(app)/_layout.tsx`, `src/strings/fr.ts` (`tabs.inbox` « Discussions », bloc `inbox` ; « Fil de la balade » devient « Discussion de la balade »), `src/__tests__/thread.test.tsx`.
- **Règles et tests :** filtres Toutes / Balades / Privées / Gardes (`inbox.test.tsx`) ; la section « Demandes » liste les demandes d'ami reçues, avec le message de la demande et les boutons Accepter et Ignorer ; accepter ouvre la conversation (`inbox.test.tsx`) ; lecture marquée à l'ouverture, badge mis à jour (`inbox.test.tsx`) ; « Écrire » absent quand `canMessage` est faux, remplacé par « Ajouter en ami » (`conversation.test.tsx`) ; conversation dont l'envoi est fermé : champ de saisie remplacé par « Tu n'es plus en contact avec cette personne : ajoute-la en ami pour lui réécrire. » (`conversation.test.tsx`) ; ordre des onglets (`navigation-order.test.ts`).
- **Validation :** standard mobile ; `npm test -- inbox conversation thread navigation-order`.
- **Terminé quand :** cinq onglets (Balades, Fil, Agenda, Discussions, Profil) ; scénario du lot 5 joué.

---

## Lot 6 — Carte unifiée

**Terminé quand :** le premier onglet s'appelle Carte et montre balades, gardiens disponibles (cercles, jamais de point d'adresse), pensions et professionnels, clubs et éducateurs, demandes de garde ; les pastilles filtrent ; chaque épingle ouvre sa fiche.

### Tâche 58 — Organisations typées et fiches vitrines

- **Côté :** `api` · **Dépend de :** 56 · **Modèle :** Sonnet
- **Créer :** migration `AddOrganizationShowcase`, tests `Organizations/OrganizationShowcaseTests.cs`.
- **Modifier :** `Features/Organizations/Organization.cs` (`Kind` : `Club`, `Educator`, `Kennel`, `OtherProfessional` ; `Location?` point exact ; `AddressLabel` ≤ 160 ; `Phone`, `Website`, `PublicEmail` facultatifs), `OrganizationContracts.cs`, `OrganizationEndpoints.cs` (`POST /organizations/{id}/photos { photoId }`, `DELETE /organizations/{id}/photos/{photoId}`), `Features/Photos/Photo.cs` (`OrganizationId`), `RateLimiting.cs`, `ReportableContent.cs` (photo d'organisation), `api/README.md`.

| Règle | Test |
| --- | --- |
| `Kind` obligatoire à la création ; les organisations existantes deviennent `Club` | `OrganizationShowcaseTests.Kind_required_and_migrated` |
| Seul le responsable modifie la fiche et ses photos (10 au plus : 409 `organization.photo_limit`) | `OrganizationShowcaseTests.Owner_edits_showcase` |
| Site en `https` seulement ; e-mail et téléphone au format | `OrganizationShowcaseTests.Contact_formats` |
| Fiche visible seulement si `Approved` (règle V1) | tests `OrganizationTests` verts |

- **Validation :** standard API ; `dotnet test --filter "FullyQualifiedName~Organization"`.
- **Terminé quand :** tests verts, contrat régénéré.

### Tâche 59 — Point d'entrée `GET /places`

- **Côté :** `api` · **Dépend de :** 58 · **Modèle :** Sonnet (effort élevé)
- **Créer :** `Features/Places/PlaceEndpoints.cs`, `PlaceContracts.cs`, `PlaceQueries.cs`, tests `Places/PlacesTests.cs`, `Places/PlacesPrivacyTests.cs`.
- **Modifier :** `Program.cs`, `api/README.md`.
- **Interfaces :** `GET /places?lat&lng&radiusKm&kinds=Carer,Kennel,Professional,Club,CareRequest&limit` → `[{ kind, id, title, subtitle, latitude, longitude, approximate, radiusMeters?, photoUrl?, userId?, organizationId?, careRequestId? }]`. Les balades restent sur `GET /walks`.

| Règle | Test |
| --- | --- |
| Gardien : profil disponible, `ShowOnMap`, zone renseignée, compte actif, non masqué ; point = centre de case, `approximate = true` | `PlacesTests.Carer_pins` |
| Aucun point d'un particulier n'est autre chose qu'un centre de case | `PlacesPrivacyTests.Individuals_are_cell_centers_only` |
| Organisation : `Approved` avec point ; `Club` et `Educator` → `Club`, `Kennel` → `Kennel`, `OtherProfessional` → `Professional` | `PlacesTests.Organization_pins_by_kind` |
| Demande de garde : publiée, `Open`, à venir, case du créateur | `PlacesTests.Care_request_pins` |
| Rayon ≤ 100 km, 200 résultats au plus, filtre `kinds` | `PlacesTests.Radius_limit_and_filter` |

- **Validation :** standard API ; `dotnet test --filter "FullyQualifiedName~Places"`.
- **Terminé quand :** tests verts, contrat régénéré.

### Tâche 60 — Mobile : carte de tout

- **Côté :** `mobile` · **Dépend de :** 58, 59 fusionnées · **Parallèle avec :** 61 · **Modèle :** Opus
- **Créer :** `src/api/places.ts`, `src/lib/mapKinds.ts`, `src/components/PlacePin.tsx`, `src/components/ApproxZone.tsx` (`Circle` de `react-native-maps`), `src/components/MapFilterChips.tsx`, `src/components/PlaceCard.tsx`, tests `src/__tests__/unified-map.test.tsx`.
- **Modifier :** `src/components/WalksMap.tsx`, `src/discover/PanelLayout.tsx`, `src/discover/ListLayout.tsx`, `src/discover/shared.tsx`, `src/app/(app)/(tabs)/index.tsx`, `src/app/(app)/(tabs)/_layout.tsx` (`tabs.discover` devient « Carte »), `src/components/Icon.tsx` (maison, bâtiment, école), `src/theme/tokens.ts` (couleur par type d'épingle), `src/theme/__tests__/theme.test.ts`, `src/strings/fr.ts` (bloc `map`), `src/__tests__/discover-layouts.test.tsx`, `jest.setup.ts` (simulation de `Circle`).
- **Règles et tests :** « Tout » par défaut, une pastille par type (`unified-map.test.tsx`) ; un gardien s'affiche en cercle, jamais en épingle d'adresse (`unified-map.test.tsx`) ; la vue Liste montre les types filtrés, triés par distance (`discover-layouts.test.tsx`) ; contrastes des nouveaux jetons en clair et en sombre (`theme.test.ts`).
- **Validation :** standard mobile ; `npm test -- unified-map discover theme`.
- **Terminé quand :** scénario du lot 6 joué sur iPhone ; Android vérifié dans l'émulateur.

### Tâche 61 — Mobile : fiches vitrines

- **Côté :** `mobile` · **Dépend de :** 58, 59 fusionnées · **Parallèle avec :** 60 · **Modèle :** Sonnet
- **Créer :** tests `src/__tests__/showcase.test.tsx`.
- **Modifier :** `src/app/(app)/organizations/[id]/index.tsx` (type, photos, adresse, appeler, site, e-mail, itinéraire), `src/app/(app)/organizations/[id]/edit.tsx`, `src/components/OrganizationForm.tsx` (type, point via `MeetingPointPicker`, contact, photos), `src/components/OrganizationCard.tsx`, `src/api/organizations.ts`, `src/api/enums.ts`, `src/strings/fr.ts` (bloc `organization`), `src/__tests__/organizations.test.tsx`.
- **Règles et tests :** actions de contact présentes seulement si le champ est rempli (`showcase.test.tsx`) ; pas de réservation ni de calendrier (`showcase.test.tsx`).
- **Validation :** standard mobile ; `npm test -- showcase organizations`.
- **Terminé quand :** fiche d'une pension créée, validée par l'administrateur, visible sur la carte.

---

## Lot 7 — Finitions et lancement

**Terminé quand :** un membre sans chien s'inscrit sans être poussé à créer un chien ; l'administrateur traite un signalement depuis l'application ; le jeu de démonstration remplit chaque onglet ; la recette complète passe sur iPhone et Android.

### Tâche 62 — API : données de démonstration V2, audit de suppression, README

- **Côté :** `api` · **Dépend de :** 59, 67 · **Modèle :** Sonnet
- **Créer :** `Features/DemoData/DemoSouvenirs.cs`, `DemoCare.cs`, `DemoProfessionals.cs`, `DemoFriends.cs`, tests `Users/AccountDeletionV2Tests.cs`.
- **Modifier :** `Features/DemoData/DemoPeople.cs` (membres sans chien, gardiens, zones), `DemoCommunity.cs`, `DemoConversations.cs`, `DemoWalks.cs`, `DemoDataBuilder.cs`, `DemoDataService.cs` (suppression du jeu complet), `api/tests/Uzu.Api.Tests/DemoData/DemoDataInvariantTests.cs`, `api/README.md`, `docs/deploiement.md`.

| Règle | Test |
| --- | --- |
| Le jeu couvre chaque type d'épingle, de carte du fil, de conversation et chaque état de garde ; chaque état d'amitié (ami, demande reçue, demande envoyée, demande ignorée), des suggestions (compagnon de balade, ami d'ami) et des souvenirs aux deux audiences | `DemoDataInvariantTests.Covers_v2_content` |
| Supprimer le jeu ne laisse aucune ligne ni fichier | `DemoDataTests` (cas V2 ajoutés) |
| Après une suppression de compte, aucune donnée personnelle ne reste (zone, profil de gardien, souvenirs, photos, membres de conversation, amitiés et demandes d'ami) | `AccountDeletionV2Tests.Nothing_personal_remains` |

- **Validation :** standard API ; `dotnet test --filter "FullyQualifiedName~DemoData|FullyQualifiedName~AccountDeletion"`.
- **Terminé quand :** tests verts ; README API à jour de tous les points d'entrée et réglages V2.

### Tâche 63 — Mobile : accueil des membres sans chien et navigation finale

- **Côté :** `mobile` · **Dépend de :** 62 fusionnée · **Parallèle avec :** 64 · **Modèle :** Sonnet
- **Créer :** `src/app/(app)/welcome.tsx` (« J'ai un chien », « Je peux garder des chiens », « Les deux », « Je découvre »), tests `src/__tests__/onboarding.test.tsx`.
- **Modifier :** `src/lib/welcomeNudge.ts`, `src/app/(app)/edit-profile.tsx`, `src/app/(app)/_layout.tsx`, `src/app/(app)/(tabs)/profile.tsx` (état sans chien), états vides des cinq onglets, `src/strings/fr.ts` (bloc `welcome`).
- **Règles et tests :** « Je peux garder des chiens » mène au profil de gardien, puis à « Ma zone » (`onboarding.test.tsx`) ; aucun écran ne bloque un membre sans chien (`onboarding.test.tsx`) ; invitation en attente toujours ouverte après l'accueil (`pending-invitation.test.tsx`).
- **Validation :** standard mobile ; `npm test -- onboarding pending-invitation navigation-order`.
- **Terminé quand :** parcours d'inscription sans chien joué.

### Tâche 64 — Mobile : écran de modération

- **Côté :** `mobile` · **Dépend de :** 62 fusionnée · **Parallèle avec :** 63 · **Modèle :** Sonnet
- **Créer :** `src/api/admin.ts`, `src/app/(app)/admin/reports/index.tsx`, `src/app/(app)/admin/reports/[id].tsx` (copie, état actuel, retirer avec motif, rétablir, suspendre, classer), tests `src/__tests__/admin-moderation.test.tsx`.
- **Modifier :** `src/app/(app)/(tabs)/profile.tsx` (entrée visible si `isAdmin`), `src/notifications/routing.ts` (`report_created`, `content_removed`), `src/app/(app)/_layout.tsx`, `src/strings/fr.ts` (bloc `admin`).
- **Règles et tests :** entrée absente pour un non-administrateur (`admin-moderation.test.tsx`) ; retrait demande un motif et une confirmation (`admin-moderation.test.tsx`) ; la notification `report_created` ouvre le signalement (`src/notifications/__tests__`).
- **Validation :** standard mobile ; `npm test -- admin-moderation routing`.
- **Terminé quand :** un signalement traité de bout en bout depuis l'application.

### Tâche 65 — Mobile : textes, avertissements et README

- **Côté :** `mobile` · **Dépend de :** 63, 64 · **Modèle :** Sonnet
- **Modifier :** `src/strings/legal.ts` (conditions et confidentialité : mise en relation, garde, contenus, zone, avis, amis et demandes d'ami ; bandeau « provisoire » conservé), `src/components/CareDisclaimer.tsx`, `mobile/README.md` (nouveaux écrans, réglages, essais), `src/strings/__tests__/` (présence des sections).
- **Règles et tests :** chaque nouveau code d'erreur de l'API a un message français (`src/strings/__tests__` comparé aux codes de `schema.d.ts` quand c'est possible, sinon liste tenue à la main) ; 429 traité sur les nouvelles écritures (test existant étendu).
- **Validation :** standard mobile.
- **Terminé quand :** textes prêts pour la relecture du juriste ; README à jour.

### Tâche 66 — Recette V2

- **Côté :** orchestrateur · **Dépend de :** 62 à 65 · **Modèle :** Opus
- **Étapes :** rejouer les scénarios « Terminé quand » des lots 1 à 7 dans le simulateur iOS et l'émulateur Android, en clair et en sombre, avec la police agrandie ; vérifier la vie privée (aucune coordonnée brute dans la base : `select st_astext(home_area) from users` ne donne que des centres de case) et l'indiscernabilité (avec deux comptes : une demande d'ami ignorée et une demande vers un compte qui a bloqué l'expéditeur donnent le même résultat côté expéditeur) ; noter chaque défaut dans un `docs/revue-v2.md` ; corriger par des tâches dédiées.
- **Terminé quand :** aucun défaut bloquant ; liste de ce qui n'a pas pu être essayé (appareil réel, notifications réelles, connexion Apple et Google).

---

## Questions ouvertes

Chaque question a une valeur par défaut : sans réponse, la spécification V2 la retient et la note dans « Choix faits en autonomie ». Les questions **1, 2, 3, 5 et 24 sont tranchées par le porteur**.

| N° | Question | Défaut recommandé |
| --- | --- | --- |
| 1 | Qui peut écrire à qui ? | **Décidé.** Conversation ouverte entre amis et entre personnes qui ont partagé une balade non annulée ou une demande de garde ; sinon une demande d'ami avec un court message facultatif, dont l'acceptation ouvre la conversation. Une seule sorte de demande : la « demande de message » est supprimée |
| 2 | Propriétaire principal (ta note des points ouverts) contre droits égaux (ADR 0042) ? | **Décidé** : trois niveaux, propriétaire principal (le créateur), copropriétaire, gardien régulier ; ta note l'emporte sur l'ADR 0042 ; le rôle passe au copropriétaire le plus ancien quand le principal part. **Matrice (tâche 49) validée case par case par le porteur** : modifier la page, créer une demande de garde, inviter ou retirer un gardien (principal et copropriétaire, pas le gardien) ; inscrire aux balades, publier des souvenirs (les trois niveaux) ; inviter un copropriétaire, retirer un copropriétaire, supprimer le chien, transmettre le rôle (principal seul) |
| 3 | Stockage des photos en production ? | **Décidé** : stockage objet compatible S3 hébergé dans l'Union européenne, par défaut (déjà écrit pour la démo) ; disque local seulement en développement. Reste le choix de l'hébergeur, fait à la publication ; il ne bloque aucune tâche |
| 4 | Galerie séparée ou dérivée des souvenirs ? | Dérivée : une photo de galerie est une photo de souvenir. Couverture et avatar restent à part |
| 5 | Audience d'un souvenir ? | **Décidé** : deux niveaux choisis par l'auteur, « Tous les membres » (par défaut) ou « Amis seulement ». Les membres masqués ne voient jamais ; interrupteur « Afficher dans le fil » ; pas de niveau « compagnons seulement » en V2 |
| 6 | Un souvenir sans photo ? | Non : 1 à 6 photos, texte facultatif (1 000 caractères) |
| 7 | Qui peut identifier un chien ? | Ses propriétaires (principal et copropriétaires), ses gardiens réguliers, son gardien ponctuel pendant la garde (+ 24 h) ; un propriétaire retire une identification |
| 8 | Rayon du fil et définition des compagnons ? | 15 km, réglable ; compagnon = présent sur une même balade faite, sans limite de date ; les souvenirs de mes amis s'affichent à toute distance |
| 9 | Taille de la zone approximative et libellé ? | Case d'environ 2 km ; libellé proposé par le géocodage inverse du téléphone, modifiable |
| 10 | Les demandes de garde publiées sur la carte ? | Oui, épingle à part avec sa pastille « Demandes », incluse dans « Tout » |
| 11 | Droits d'un gardien ponctuel : fenêtre exacte ? | Inscription aux balades qui commencent pendant la garde ; identification pendant la garde et 24 h après ; annulation de la garde = inscriptions à venir du gardien annulées |
| 12 | Les liens de gardien comptent-ils dans les 20 chiens ? | Non ; plafond séparé de 30 |
| 13 | Format des avis ? | Note de 1 à 5 et texte de 10 à 500 caractères, dans les deux sens, un par demande, publiés en double aveugle sous 14 jours |
| 14 | Suspension : contenus visibles ? | Masqués tant que le compte est suspendu, rendus au rétablissement |
| 15 | Contenu retiré : combien de temps garder les fichiers ? | Masqué aussitôt ; fichiers effacés au classement du signalement, au plus tard 90 jours après ; copie gardée avec le signalement. À valider par le juriste |
| 16 | « Actif récemment » ? | Affiché par défaut, à 7 jours près, masquable dans le profil |
| 17 | Pensions et professionnels : nouvelle entité ou organisation typée ? | Organisation typée, validée à la main comme en V1 ; adresse exacte publique |
| 18 | Mention des catégories 1 et 2 (ta note des points ouverts) ? | Champ facultatif sur le chien, rappel laisse et muselière sur balades et gardes ; formulation validée par le juriste |
| 19 | Écran d'administration (ta note des points ouverts) ? | Écran de modération dans l'application, réservé aux administrateurs (tâche 64) ; pas de version web en V2 |
| 20 | Vérification d'identité ? | V3 ; à revoir si le pilote montre que la confiance bloque les gardes |
| 21 | Qui gère une demande de garde quand le chien a plusieurs propriétaires ? | Le créateur de la demande (principal ou copropriétaire) choisit le gardien ; les autres propriétaires voient la demande et la garde dans leur Agenda et peuvent l'annuler |
| 22 | Photos dans les messages privés ? | Non en V2 |
| 23 | Vues Panneau et Liste (ADR 0028) avec la carte de tout ? | Conservées ; la Liste montre tous les types filtrés, triés par distance |
| 24 | Un particulier disponible pour garder apparaît-il sur la carte par défaut ? | **Décidé** : non. Il n'apparaît qu'après son accord, désactivé par défaut (vie privée dans un village) |
| 25 | Qui voit la liste d'amis d'une personne ? | Ses amis seulement ; le nombre d'amis est visible de tous les membres. Un réglage (« tous » ou « personne ») s'ajoute si tu le demandes |
| 26 | Limites des demandes d'ami ? | Message de 300 caractères au plus ; 30 demandes envoyées en attente, ignorées comprises ; pas d'expiration en V2 ; deux demandes croisées valent acceptation |
| 27 | Que devient la conversation privée quand on retire un ami ? | Lecture gardée ; envoi fermé, sauf balade ou garde en commun (`conversation.not_allowed`) |
| 28 | Suggestions d'amis : quels critères ? | Les personnes avec qui j'ai marché, puis les amis d'amis ; tri par balades ensemble puis amis en commun ; 20 par défaut ; pas de masquage d'une suggestion en V2 |
| 29 | Faut-il proposer une balade d'abord à un ami qui n'a jamais marché avec moi ? | Non : un ami n'est pas un inconnu ; la proposition ne vise que les candidats ni amis ni compagnons de balade |

## Écarts avec les ADR et la spécification V1

| Écart | Source | Résolution | ADR |
| --- | --- | --- | --- |
| Une seule photo par profil et par chien, disque local | ADR 0010, spécification §3 | Entité `Photo`, miniatures, S3 en production | 0046 |
| Aucune position d'utilisateur stockée ; localisation seulement à l'usage | ADR 0021 | Zone arrondie par le serveur, facultative | 0047 |
| Blocage limité aux inscriptions ; `GET /users/{id}` et `GET /dogs/{id}` ignorent les blocages | ADR 0037, spécification §4.7 | Masquage réciproque, réponses 404 indiscernables | 0048 |
| Signalement limité à une personne, un chien, une balade ; administration sans écran ; `report_created` sans lien | ADR 0020, 0036, spécification §4.7 | Cible polymorphe, retrait, écran de modération, lien | 0049 |
| Droits égaux entre propriétaires, pas de propriétaire principal ; rôle `Trusted` « Personne de confiance » | ADR 0042 (décision 2), spécification §4.1 | Trois niveaux (propriétaire principal, copropriétaire, `Carer` « Gardien régulier ») et matrice des droits ; la note du porteur dans les points ouverts l'emporte sur la décision 2 | 0050 |
| Inscription réservée aux propriétaires | Spécification §4.3 | `DogAccess.CanRegisterAsync` : propriétaire principal, copropriétaire, gardien régulier, gardien ponctuel dans la fenêtre | 0050, 0053 |
| Suppression d'un chien réservée au dernier propriétaire (`dog.has_other_owners`) | ADR 0042 (décision 4) | Réservée au propriétaire principal, même s'il reste des copropriétaires, qui sont prévenus ; le principal qui part transmet son rôle | 0050 |
| Message rattaché à une balade ; fil réservé à la balade | Spécification §3, §4.4 | `Conversation` ; anciens points d'entrée gardés ; conversation privée ouverte entre amis ou personnes qui partagent une balade ou une garde, sinon demande d'ami (aucune « demande de message » à part) | 0052, 0056 |
| Aucune relation entre membres hors balade ; blocage sans effet sur un lien d'amitié | Spécification §3, §4.7 | `Friendship` (demande acceptée ou ignorée en silence), preuve sociale, suggestions ; le blocage supprime l'amitié et reste indiscernable | 0048, 0056 |
| Pas de temps réel | ADR 0008 | **Maintenu** : aucune raison forte de changer à l'échelle du pilote ; l'onglet Discussions se rafraîchit au retour et toutes les 15 s dans une conversation ouverte | 0052 |
| Onglets nommés par leur ordre de tri (`index`, `mine`, `profile`) | ADR 0026 | `index`, `feed`, `mine`, `inbox`, `profile` ; l'égalité de longueur entre `feed` et `mine` est à vérifier par le test d'ordre (repli sans égalité : `feed`, `agenda`, `messages`, `my-profile`, en reprenant les liens vers `/mine` et `/profile`) | 0055 |
| Onglet Balades à deux vues | ADR 0028 | Devient la carte de tout ; vues conservées | 0054 |
| Épingles des balades seulement ; jeton `pro` | ADR 0030 | Jetons par type d'épingle, contrastes testés | 0054 |
| « Fil de balade » | Périmètre V1, `fr.ts` | « Discussion de la balade », pour ne pas confondre avec l'onglet Fil | 0055 |
| Organisation avec une ville seulement | Spécification §3 | `Kind`, point exact, contact | 0054 |
| Garde, pensions « plus tard » | Périmètre V1 | Entrent en V2 (décision du porteur) | — |

## Ce que ce plan ne couvre pas

| Étape | Ce qu'il faut | Effet tant que ce n'est pas fait |
| --- | --- | --- |
| Comptes Apple, Google, Expo, Play Console | Inchangé depuis la V1 | Connexion de test, notifications journalisées |
| Hébergeur et stockage objet de production | Choix de l'hébergeur par le porteur, à la publication (le stockage objet S3 dans l'Union européenne est déjà décidé : question 3) | Photos sur disque, une seule instance |
| Juriste | Points du [périmètre V2](perimetre-v2.md) | Textes provisoires ; publication bloquée |
| Fiches des stores | Textes, captures, déclarations de données | Publication bloquée |

## Ce qui n'a pas pu être vérifié en écrivant ce plan

- Le départage par Expo Router de deux noms d'onglet de même longueur (`feed`, `mine`) : le test `navigation-order.test.ts` le dira.
- Le géocodage inverse d'`expo-location` sur Android sans clé ni service tiers.
- Les règles actuelles des stores sur les contenus publiés par les membres et les rencontres entre inconnus.
- Le coût du stockage objet et du trafic des photos chez un hébergeur européen.
- Le coût des requêtes de preuve sociale (amis en commun, « a marché avec ») sur un profil à l'échelle réelle : mesuré seulement sur le jeu de démonstration à la tâche 67.
