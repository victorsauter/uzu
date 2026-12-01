# Uzu

Application mobile pour trouver et organiser des balades entre chiens, en sachant à l'avance quels chiens seront là.

Le produit, le dépôt, les dossiers, les projets .NET et les namespaces s'appellent Uzu ([ADR 0041](docs/adr/0041-nom-de-l-application-uzu.md), [ADR 0045](docs/adr/0045-renommage-du-code-en-uzu.md)). Quelques valeurs d'infrastructure gardent `dogo` (base, conteneurs Docker, variables de configuration, jetons) : l'ADR 0045 en donne la liste et les raisons.

## État

La V1 est développée : une API (`api/`) et une application iOS et Android (`mobile/`). Elle tourne en local et a été essayée dans le simulateur iOS. Une API de démonstration peut être mise en ligne gratuitement, avec une build pour iPhone signée par un Apple ID gratuit ([guide de la démo hébergée](docs/demo-hebergee.md), [ADR 0043](docs/adr/0043-demo-hebergee.md)). L'application n'est publiée sur aucun magasin et l'API de production n'est pas hébergée ; les étapes restantes sont listées dans le [plan](docs/plan.md#ce-que-ce-plan-ne-couvre-pas).

## 🧱 Stack technique

```mermaid
flowchart TB
    idp["🔐 Apple et Google<br/>connexion"]
    app["📱 Application mobile<br/>Expo · React Native · TypeScript"]
    contract["📄 api/openapi.json<br/>contrat généré à la compilation"]
    api["⚙️ API<br/>.NET 10 · ASP.NET Core · EF Core"]
    db[("🗄️ PostgreSQL + PostGIS")]
    photos[("🖼️ Photos<br/>disque du serveur ou stockage S3")]
    push["🔔 Service de notifications d'Expo"]

    app -- "jeton d'identité" --> idp
    app -- "HTTPS, jeton d'accès JWT" --> api
    api -. "génère" .-> contract
    contract -. "types TypeScript" .-> app
    api --> db
    api --> photos
    api -- "notifications push" --> push
    push --> app
```

| Couche | Choix | Décisions |
| --- | --- | --- |
| 📱 Application mobile | Expo SDK 58, React Native, React, TypeScript strict | [0003](docs/adr/0003-mobile-react-native-expo.md) |
| 🧭 Navigation | Expo Router (un fichier par écran) | [0012](docs/adr/0012-navigation-expo-router.md) |
| 🔄 Données côté mobile | TanStack Query et `openapi-fetch`, types générés depuis `api/openapi.json` | [0007](docs/adr/0007-client-api-openapi.md), [0013](docs/adr/0013-client-api-et-donnees.md) |
| 🗺️ Carte et position | `react-native-maps`, `expo-location` | [0021](docs/adr/0021-carte-et-position-mobile.md) |
| ⚙️ API | .NET 10, ASP.NET Core (minimal API), EF Core | [0004](docs/adr/0004-api-dotnet.md), [0011](docs/adr/0011-conventions-api.md) |
| 🗄️ Base de données | PostgreSQL 18 avec PostGIS | [0005](docs/adr/0005-postgresql-postgis.md) |
| 🔐 Connexion et session | Apple ou Google uniquement ; jeton d'accès JWT court et jeton de rafraîchissement rotatif | [0006](docs/adr/0006-connexion-apple-google.md), [0009](docs/adr/0009-jetons-de-session.md), [0014](docs/adr/0014-session-mobile.md) |
| 🖼️ Photos | Disque du serveur ou stockage S3, réencodage par SkiaSharp | [0010](docs/adr/0010-stockage-des-photos.md), [0032](docs/adr/0032-nettoyage-des-photos.md), [0043](docs/adr/0043-demo-hebergee.md) |
| 🔔 Notifications | Push par le service d'Expo, sans temps réel | [0008](docs/adr/0008-notifications-sans-temps-reel.md), [0022](docs/adr/0022-notifications-push-mobile.md) |
| 🧪 Tests | API : xUnit et Testcontainers ; mobile : Jest et React Native Testing Library | [0011](docs/adr/0011-conventions-api.md) |
| 🚀 Livraison | Image Docker avec bundle de migrations EF Core, builds EAS, GitHub Actions, Dependabot | [0038](docs/adr/0038-image-et-migrations-en-production.md), [0039](docs/adr/0039-profils-de-build-eas.md) |

Les versions exactes sont dans [`mobile/package.json`](mobile/package.json) et [`api/Directory.Packages.props`](api/Directory.Packages.props). Le détail de chaque partie est dans le [README de l'API](api/README.md) et le [README du mobile](mobile/README.md).

## Prérequis

Sur un Mac :

| Outil | Version | Rôle |
| --- | --- | --- |
| [Docker Desktop](https://www.docker.com/products/docker-desktop/) | récent, **lancé** | Base PostgreSQL + PostGIS, et tests de l'API |
| [SDK .NET](https://dotnet.microsoft.com/download/dotnet/10.0) | 10.0.400 ou plus récent en 10.0 (`api/global.json`) | API |
| [Node.js](https://nodejs.org/) avec npm | 22.13 ou plus récent (développé avec Node 26) | Application mobile |
| Xcode, avec un simulateur iOS | 26.4 ou plus récent | Simulateur iOS |

Vérifier :

```bash
docker info > /dev/null && echo "Docker OK"
dotnet --version
node -v
xcodebuild -version
```

Au premier lancement de Xcode, accepter la licence et installer un simulateur iOS (Xcode > Settings > Components).

## Essayer en local

Lancer la base de données et l'API (sur `http://localhost:5080`) :

```bash
cd api
docker compose up -d --wait
dotnet run --project src/Uzu.Api
```

Le premier `docker compose up` télécharge l'image PostGIS ; sur un Mac Apple silicon, elle tourne en émulation amd64, ce qui peut prendre une à deux minutes. L'API applique les migrations de la base au démarrage : rien d'autre à configurer en développement (les valeurs de dev sont dans `api/src/Uzu.Api/appsettings.Development.json`). Laisser ce terminal ouvert.

Dans un autre terminal, préparer l'application :

```bash
cd mobile
npm ci
cp .env.example .env
```

Dans `mobile/.env`, retirer le `#` devant `EXPO_PUBLIC_DEV_LOGIN=true` pour afficher la connexion de test, puis lancer :

```bash
npm start
```

Appuyer sur `i` ouvre l'application dans le simulateur iOS, avec Expo Go (installé automatiquement au premier lancement). Si une build de développement d'Uzu est déjà installée sur le simulateur, c'est elle qui s'ouvre. Si rien ne s'ouvre, démarrer le simulateur puis lancer :

```bash
xcrun simctl openurl booted "exp://127.0.0.1:8081"
```

L'écran de connexion propose alors une « Connexion de test » : chaque identifiant saisi crée un compte distinct, ce qui permet de jouer plusieurs personnes.

Pour voir l'application avec des balades, des chiens et des messages, la même carte propose des données de démonstration fictives autour de Seppois-le-Haut, à générer et à supprimer d'un geste. Elles ne sont permises qu'en développement ; voir [`mobile/README.md`](mobile/README.md#données-de-démonstration-développement) et [`api/README.md`](api/README.md#données-de-démonstration-développement).

Les organisations se valident avec un compte administrateur de test ; la marche à suivre est dans le [README de l'API](api/README.md#agir-en-administrateur-en-local).

Émulateur Android ou téléphone : l'adresse de l'API change (`10.0.2.2` pour l'émulateur, l'adresse IP du Mac pour un téléphone) ; voir [`mobile/README.md`](mobile/README.md) et les commentaires de `mobile/.env.example`.

## Vérifier

```bash
cd api && dotnet test
```

```bash
cd mobile && npm run typecheck && npm run lint && npm test
```

Les tests de l'API démarrent leur propre base PostgreSQL et un stockage MinIO dans Docker (Testcontainers) : Docker doit être lancé, et le premier passage télécharge les images.

## Modifier un point d'entrée de l'API

1. Modifier l'API, puis `dotnet build` dans `api/` : `api/openapi.json` est régénéré ([détails](api/README.md#description-openapi)).
2. **Relancer l'API** (`Ctrl+C` puis `dotnet run --project src/Uzu.Api`) : `dotnet run` ne recharge pas le code, alors que l'application mobile, elle, se recharge seule et appellerait l'ancien contrat.
3. Dans `mobile/`, régénérer le client : `npm run api:generate && npm run typecheck` ([détails](mobile/README.md#régénérer-le-client-dapi)).
4. Versionner `api/openapi.json` et `mobile/src/api/schema.d.ts` dans le même commit : la CI échoue si `openapi.json` n'est pas à jour.

## Dépannage

| Symptôme | Cause probable et solution |
| --- | --- |
| `docker compose` : « Cannot connect to the Docker daemon » | Docker Desktop n'est pas lancé. |
| `docker compose` : port `54329` déjà utilisé | Une autre base occupe le port : l'arrêter, ou `docker ps` pour la trouver. |
| `dotnet run` : adresse `5080` déjà utilisée | Une API tourne déjà dans un autre terminal : l'arrêter (`lsof -i :5080`). |
| `dotnet run` : erreur de connexion à la base | La base n'est pas démarrée ou pas prête : `docker compose up -d --wait` dans `api/`. |
| `npm ci` échoue sur la version de Node | Node trop ancien : installer Node 22.13 ou plus récent. |
| L'application affiche des erreurs réseau | L'API n'est pas lancée, ou `EXPO_PUBLIC_API_URL` dans `mobile/.env` ne pointe pas vers elle. |
| Un écran plante juste après un changement de l'API | L'API n'a pas été relancée : voir « Modifier un point d'entrée de l'API ». |
| Pas de « Connexion de test » | `EXPO_PUBLIC_DEV_LOGIN=true` manque dans `mobile/.env` ; relancer `npm start -- --clear`. |
| Comportement étrange après un changement de `.env` | Cache de Metro : `npm start -- --clear`. |
| `xcrun simctl` : « No devices are booted » | Ouvrir l'app Simulator (ou appuyer sur `i` dans `npm start`). |

Autres cas propres à l'API (Testcontainers, MinIO, premier démarrage lent) : [README de l'API](api/README.md).

## Documentation

| Document | Contenu |
| --- | --- |
| [Périmètre V1](docs/perimetre-v1.md) | Ce que fait la V1 et ce qui en est exclu |
| [Spécification technique](docs/specification-v1.md) | Modèle de données, règles métier, points d'entrée |
| [Plan de développement](docs/plan.md) | Les tâches, leur état, et ce qu'il reste à faire |
| [Plan : vues de l'onglet Balades](docs/plan-panneau-balades.md) | Panneau coulissant et liste ; ce qui reste à faire |
| [Décisions d'architecture](docs/adr/README.md) | Un fichier par décision technique |
| [Guide de déploiement](docs/deploiement.md) | Mettre l'API en ligne : image, migrations, sauvegardes, hébergeurs |
| [Démo hébergée](docs/demo-hebergee.md) | Mettre l'API de démonstration en ligne gratuitement et la montrer depuis un iPhone |
| [Revue de la V1](docs/revue-v1.md) | Constats de la revue générale et suites données |
| [API](api/README.md) et [mobile](mobile/README.md) | Commandes, configuration et conventions de chaque partie |
