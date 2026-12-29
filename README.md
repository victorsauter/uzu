# Uzu

Mobile app to find and organise dog walks, knowing in advance which dogs will be there.

The product, the repository, the folders, the .NET projects and the namespaces are all called Uzu ([ADR 0041](docs/adr/0041-app-name-uzu.md), [ADR 0045](docs/adr/0045-code-renamed-to-uzu.md)). A few infrastructure values keep `dogo` (database, Docker containers, configuration variables, tokens): ADR 0045 gives the list and the reasons.

## Status

V1 and V2 are built and merged into `main`: an API (`api/`) and an iOS and Android app (`mobile/`).

- **V1:** profiles and dogs, walks with registrations, a discussion per walk, notifications, organisations, blocking, reports and account deletion.
- **V2** (merged on 03/12/2026): richer profiles and friends, souvenirs and a news feed, care between members, private conversations, a map of everything, and moderation in the app.
- **Interface:** moved to the [UI charter](docs/design/charter.md) on 4 and 5 December 2026 ([report](docs/design/ui-migration-report.md)).

The app runs locally and has been tried in the iOS simulator and the Android emulator. A demo API can be put online for free, with an iPhone build signed by a free Apple ID ([hosted demo guide](docs/hosted-demo.md), [ADR 0043](docs/adr/0043-hosted-demo.md)). The app is not published on any store and the production API is not hosted; the remaining steps are listed in the [plan](docs/plan.md#what-this-plan-does-not-cover).

## 🧱 Tech stack

```mermaid
flowchart TB
    idp["🔐 Apple and Google<br/>sign-in"]
    app["📱 Mobile app<br/>Expo · React Native · TypeScript"]
    contract["📄 api/openapi.json<br/>contract generated at build time"]
    api["⚙️ API<br/>.NET 10 · ASP.NET Core · EF Core"]
    db[("🗄️ PostgreSQL + PostGIS")]
    photos[("🖼️ Photos<br/>server disk or S3 storage")]
    push["🔔 Expo notification service"]

    app -- "identity token" --> idp
    app -- "HTTPS, JWT access token" --> api
    api -. "generates" .-> contract
    contract -. "TypeScript types" .-> app
    api --> db
    api --> photos
    api -- "push notifications" --> push
    push --> app
```

| Layer | Choice | Decisions |
| --- | --- | --- |
| 📱 Mobile app | Expo SDK 58, React Native, React, strict TypeScript | [0003](docs/adr/0003-mobile-react-native-expo.md) |
| 🧭 Navigation | Expo Router (one file per screen) | [0012](docs/adr/0012-navigation-expo-router.md) |
| 🔄 Data on the mobile side | TanStack Query and `openapi-fetch`, types generated from `api/openapi.json` | [0007](docs/adr/0007-openapi-generated-client.md), [0013](docs/adr/0013-api-client-and-data-cache.md) |
| 🗺️ Map and location | `react-native-maps`, `expo-location` | [0021](docs/adr/0021-map-and-mobile-location.md) |
| ⚙️ API | .NET 10, ASP.NET Core (minimal API), EF Core | [0004](docs/adr/0004-api-dotnet.md), [0011](docs/adr/0011-api-conventions.md) |
| 🗄️ Database | PostgreSQL 18 with PostGIS | [0005](docs/adr/0005-postgresql-postgis.md) |
| 🔐 Sign-in and session | Apple or Google only; short-lived JWT access token and rotating refresh token | [0006](docs/adr/0006-apple-google-sign-in.md), [0009](docs/adr/0009-session-tokens.md), [0014](docs/adr/0014-mobile-session.md) |
| 🖼️ Photos | Server disk or S3 storage, re-encoded with SkiaSharp | [0010](docs/adr/0010-photo-storage.md), [0032](docs/adr/0032-photo-cleaning.md), [0043](docs/adr/0043-hosted-demo.md) |
| 🔔 Notifications | Push through Expo's service, without real time | [0008](docs/adr/0008-notifications-without-real-time.md), [0022](docs/adr/0022-mobile-push-notifications.md) |
| 🧪 Tests | API: xUnit and Testcontainers; mobile: Jest and React Native Testing Library | [0011](docs/adr/0011-api-conventions.md) |
| 🚀 Delivery | Docker image with an EF Core migrations bundle, EAS builds, GitHub Actions, Dependabot | [0038](docs/adr/0038-production-image-and-migrations.md), [0039](docs/adr/0039-eas-build-profiles.md) |

The exact versions are in [`mobile/package.json`](mobile/package.json) and [`api/Directory.Packages.props`](api/Directory.Packages.props). The detail of each part is in the [API README](api/README.md) and the [mobile README](mobile/README.md).

## Prerequisites

On a Mac:

| Tool | Version | Role |
| --- | --- | --- |
| [Docker Desktop](https://www.docker.com/products/docker-desktop/) | recent, **running** | PostgreSQL + PostGIS database, and API tests |
| [SDK .NET](https://dotnet.microsoft.com/download/dotnet/10.0) | 10.0.400 or newer in 10.0 (`api/global.json`) | API |
| [Node.js](https://nodejs.org/) with npm | 22.13 or newer (developed with Node 26) | Mobile app |
| Xcode, with an iOS simulator | 26.4 or newer | iOS simulator |

Check:

```bash
docker info > /dev/null && echo "Docker OK"
dotnet --version
node -v
xcodebuild -version
```

The first time you start Xcode, accept the license and install an iOS simulator (Xcode > Settings > Components).

## Try it locally

Start the database and the API (on `http://localhost:5080`):

```bash
cd api
docker compose up -d --wait
dotnet run --project src/Uzu.Api
```

The first `docker compose up` downloads the PostGIS image; on an Apple silicon Mac, it runs under amd64 emulation, which can take one to two minutes. The API applies the database migrations at startup: there is nothing else to configure in development (the dev values are in `api/src/Uzu.Api/appsettings.Development.json`). Leave this terminal open.

In another terminal, prepare the app:

```bash
cd mobile
npm ci
cp .env.example .env
```

In `mobile/.env`, remove the `#` in front of `EXPO_PUBLIC_DEV_LOGIN=true` to show the test sign-in, then run:

```bash
npm start
```

Press `i` to open the app in the iOS simulator, with Expo Go (installed automatically on first launch). If a development build of Uzu is already installed on the simulator, that one opens. If nothing opens, start the simulator, then run:

```bash
xcrun simctl openurl booted "exp://127.0.0.1:8081"
```

The sign-in screen then offers a « Connexion de test » (test sign-in): each identifier you type creates a separate account, so you can play several people.

To see the app with walks, dogs and messages, the same card offers fictional demo data around Seppois-le-Haut, which you can generate and delete in one tap. It is only allowed in development; see [`mobile/README.md`](mobile/README.md#run-the-app-against-the-local-api-with-the-v2-demo-data) and [`api/README.md`](api/README.md#demo-data-development).

Organisations are approved in the app, signed in with a test administrator account (« Profil », section « Administration », « Organisations »): see « Becoming an administrator locally » in [`mobile/README.md`](mobile/README.md#run-the-app-against-the-local-api-with-the-v2-demo-data). The same with `curl`: [API README](api/README.md#acting-as-an-administrator-locally).

Android emulator or phone: the API address changes (`10.0.2.2` for the emulator, the Mac's IP address for a phone); see [`mobile/README.md`](mobile/README.md) and the comments in `mobile/.env.example`.

## Verify

```bash
cd api && dotnet test
```

```bash
cd mobile && npm run typecheck && npm run lint && npm run format:check && npm test
```

The API tests start their own PostgreSQL database and a MinIO storage in Docker (Testcontainers): Docker must be running, and the first run downloads the images.

## Change an API endpoint

1. Change the API, then run `dotnet build` in `api/`: `api/openapi.json` is regenerated ([details](api/README.md#openapi-description)).
2. **Restart the API** (`Ctrl+C`, then `dotnet run --project src/Uzu.Api`): `dotnet run` does not reload the code, while the mobile app reloads by itself and would call the old contract.
3. In `mobile/`, regenerate the client: `npm run api:generate && npm run typecheck` ([details](mobile/README.md#regenerate-the-api-client)).
4. Commit `api/openapi.json` and `mobile/src/api/schema.d.ts` in the same commit: CI fails if `openapi.json` is not up to date.

## Troubleshooting

| Symptom | Likely cause and fix |
| --- | --- |
| `docker compose` : « Cannot connect to the Docker daemon » | Docker Desktop is not running. |
| `docker compose` : port `54329` already in use | Another database is using the port: stop it, or use `docker ps` to find it. |
| `dotnet run` : address `5080` already in use | An API is already running in another terminal: stop it (`lsof -i :5080`). |
| `dotnet run` : database connection error | The database is not started or not ready: run `docker compose up -d --wait` in `api/`. |
| `npm ci` fails on the Node version | Node is too old: install Node 22.13 or newer. |
| The app shows network errors | The API is not running, or `EXPO_PUBLIC_API_URL` in `mobile/.env` does not point to it. |
| A screen crashes right after an API change | The API was not restarted: see « Change an API endpoint » above. |
| No « Connexion de test » | `EXPO_PUBLIC_DEV_LOGIN=true` is missing in `mobile/.env`; restart with `npm start -- --clear`. |
| Strange behaviour after a `.env` change | Metro cache: `npm start -- --clear`. |
| `xcrun simctl` : « No devices are booted » | Open the Simulator app (or press `i` in `npm start`). |

Other API-specific cases (Testcontainers, MinIO, slow first start): [API README](api/README.md).

## Documentation

| Document | Content |
| --- | --- |
| [V1 scope](docs/scope-v1.md) | What V1 does and what it leaves out |
| [V2 scope](docs/scope-v2.md) | What V2 adds, what it leaves out, the differences from V1 |
| [V1 specification](docs/specification-v1.md) and [V2 specification](docs/specification-v2.md) | Data model, business rules, endpoints. Together they are the contract; V2 complements V1 and overrides the sections it rewrites |
| [V1 plan](docs/plan.md) and [V2 plan](docs/plan-v2.md) | The tasks and how they were split; the V1 plan also lists what remains before publication |
| [UI charter](docs/design/charter.md) | The reference for every screen and component of the mobile app |
| [Plan: views of the Walks tab](docs/plan-walks-panel.md) | Sliding panel and list; what remains to be done |
| [Architecture decisions](docs/adr/README.md) | One file per technical decision |
| [Deployment guide](docs/deployment.md) | Putting the API online: image, migrations, backups, hosts |
| [Hosted demo](docs/hosted-demo.md) | Putting the demo API online for free and showing it from an iPhone |
| [Before production](docs/before-production.md) | What is development or demo only and must go before publication |
| [V1 review](docs/review-v1.md) | Findings of the general review and follow-up |
| [API](api/README.md) and [mobile](mobile/README.md) | Commands, configuration and conventions of each part |
