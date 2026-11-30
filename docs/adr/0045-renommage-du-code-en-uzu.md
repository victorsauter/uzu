# ADR 0045 — Renommage du code en Uzu

- **Statut :** Accepté
- **Date :** 30/11/2026
- **Note :** décision du porteur du projet.
- **Remplace en partie :** [ADR 0002](0002-depot-dogo.md) et [ADR 0041](0041-nom-de-l-application-uzu.md), qui gardaient le nom `dogo` pour le dépôt et le code.

## Contexte

L'ADR 0041 a donné son nom définitif au produit, Uzu, mais a gardé `dogo` pour le dépôt, les dossiers, les projets .NET, les namespaces et les classes, afin de limiter le risque. Depuis, le dépôt GitHub a été renommé `victorsauter/uzu`. Deux noms pour la même chose, `Uzu` dans l'application et `Dogo.Api` dans le code, prêtent à confusion pour les personnes comme pour les agents : on ne sait plus lequel écrire dans un nouveau fichier, ni si une occurrence de `dogo` est un oubli ou un choix.

Le renommage du code est sans effet pour l'utilisateur et sans effet sur les données : le risque se limite à ce qui est déjà déployé ou déjà stocké, qui est listé ci-dessous.

## Décision

Le code, les noms de projets et de fichiers, les namespaces et la documentation passent de `Dogo` / `dogo` à `Uzu` / `uzu`. Les valeurs d'infrastructure déjà déployées ou déjà stockées gardent `dogo`.

**Ce qui est renommé.**

| Avant | Après |
| --- | --- |
| `api/Dogo.slnx` | `api/Uzu.slnx` |
| `api/src/Dogo.Api/Dogo.Api.csproj` | `api/src/Uzu.Api/Uzu.Api.csproj` |
| `api/tests/Dogo.Api.Tests/Dogo.Api.Tests.csproj` | `api/tests/Uzu.Api.Tests/Uzu.Api.Tests.csproj` |
| Namespaces `Dogo.Api*`, `InternalsVisibleTo`, `RootNamespace` | `Uzu.Api*` |
| `DogoDbContext`, `DogoDbContextModelSnapshot`, `DogoEnvironments`, `DogoApiFactory` | `UzuDbContext`, `UzuDbContextModelSnapshot`, `UzuEnvironments`, `UzuApiFactory` |
| Méthodes d'extension `AddDogo…` et `UseDogo…` | `AddUzu…` et `UseUzu…` |
| `api/Dockerfile` : chemins du projet, `dotnet publish`, `--project src/Uzu.Api`, `ENTRYPOINT … Uzu.Api.dll` | Les mêmes, sous le nom `Uzu.Api` |
| Documentation (`README.md`, `api/README.md`, `mobile/README.md`, `CLAUDE.md`, `docs/`) : chemins, commandes, noms de projets | `Uzu` |
| Dossier local `~/dev/dogo` | `~/dev/uzu` |

Les migrations EF Core suivent le renommage pour leurs namespaces, l'attribut `[DbContext(typeof(UzuDbContext))]` et le nom de la classe d'instantané ; **leurs identifiants et leurs noms de fichiers ne changent pas**, et aucune migration n'est ajoutée : le modèle est le même.

**Ce qui garde `dogo`.**

| Valeur | Raison |
| --- | --- |
| Clé de configuration `ConnectionStrings:Dogo`, variable `ConnectionStrings__Dogo`, `DOGO_VERSION` et les autres noms de variables ou de sections existants | Déjà posés sur les hébergeurs (variables d'environnement de Render, de Supabase, fichier `.env` des serveurs) : les renommer casserait le démarrage tant que chaque hébergeur n'est pas mis à jour, sans rien apporter. |
| Émetteur et audience des jetons d'accès : `dogo-api`, `dogo-app` | Les changer invaliderait les sessions ouvertes (déjà décidé dans l'ADR 0041). |
| Base, utilisateur et mot de passe PostgreSQL `dogo`, projet Compose `name: dogo`, volume `dogo-db`, noms de conteneurs | Renommer le projet Compose ou le volume crée une base vide à côté de l'ancienne : les données locales de développement seraient perdues. |
| Étiquette d'image locale `dogo-api` (Compose, commentaires du Dockerfile, CI `dogo-api:ci`) | Simple étiquette, référencée par les exemples de déploiement et les sauvegardes ; sans effet sur le code. |
| Adresses d'exemple `admin@dogo.local` (développement) et adresses de test `…@dogo.test` | Données de développement et de test, sans effet hors de la machine. |
| Identifiant des secrets utilisateur (`UserSecretsId` : `dogo-api`) et clé de verrou des données de démonstration (`"dogodemo"`) | Le premier renommé ferait perdre les secrets locaux déjà enregistrés ; la seconde est une valeur stockée côté base, qui doit rester la même d'une version à l'autre. |
| Identifiants de l'application mobile (déjà renommés par l'ADR 0041) | Rien à faire : `uzu.` pour les clés de stockage, `com.victorsauter.uzu`, `uzu://`. |

Quand un identifiant C# contient `Dogo` mais ne fait que porter une de ces valeurs, l'identifiant est renommé et la valeur reste telle quelle (par exemple, la constante `PersistenceSetup.ConnectionStringName` vaut toujours `"Dogo"`).

## Conséquences

- Le dossier local devient `~/dev/uzu`. Les terminaux, les éditeurs et les sessions d'agents ouverts sur l'ancien chemin sont à rouvrir.
- Les variables d'environnement configurées sur Render et Supabase ne changent pas.
- L'image Docker construite par l'hébergeur lance désormais `Uzu.Api.dll`. Le seul endroit du dépôt qui nomme le fichier, le projet ou son dossier est `api/Dockerfile`. La démonstration hébergée ([ADR 0043](0043-demo-hebergee.md), `docs/demo-hebergee.md`) a été relue : Render construit l'image du Dockerfile (Root Directory `api`, Dockerfile Path `./Dockerfile`), sans commande de démarrage ni chemin de projet saisi à la main ; **rien ne change côté Render**. Ses variables d'environnement (`ConnectionStrings__Dogo`, `Storage__S3__*`, `Auth__Jwt__*`…) et le bucket Supabase `photos` gardent leurs valeurs. Le guide de déploiement (`docs/deploiement.md`) ne cite que le dossier des migrations, mis à jour. Seul le nom du dépôt GitHub (`uzu`) est corrigé dans `docs/demo-hebergee.md`.
- L'historique Git garde les anciens chemins : `git log --follow` suit les fichiers renommés. Les ADR plus anciens gardent leur texte d'origine, qui cite `Dogo.Api` ou `dogo://` ; ils sont à lire comme de l'histoire.
- Les demandes de fusion et les branches en cours, ouvertes avant ce renommage, touchent des chemins qui n'existent plus : elles seront à rebaser, Git suit en général les fichiers déplacés.
- `api/openapi.json` ne change pas (le titre de l'API est déjà « Uzu API ») ; le client TypeScript du mobile n'est donc pas à régénérer.
- Le test mobile `strings.test.ts` lit désormais `api/src/Uzu.Api/Common/ErrorCodes.cs`.

## Alternatives écartées

- **Renommer aussi l'infrastructure** (base, conteneurs, volumes, variables de configuration, jetons). Risque réel (variables d'environnement des hébergeurs à changer en même temps que le code, sessions ouvertes invalidées, données locales de développement laissées dans l'ancien volume) pour un bénéfice nul : personne ne voit ces noms.
- **Garder `dogo` dans le code** (l'état de l'ADR 0041). Les deux noms continueraient de se croiser dans chaque fichier et dans chaque conversation avec un agent.
- **Renommer le projet sans les namespaces.** Un projet `Uzu.Api` dont les types vivent dans `Dogo.Api` cumule les défauts des deux options.
