# ADR 0041 — App name: Uzu

- **Status:** Accepted
- **Date:** 19/11/2026
- **Note:** decision of the project owner.
- **Partly superseded by:** [ADR 0045](0045-renommage-du-code-en-uzu.md): the code, the namespaces and the names of projects and files go from `dogo` to `Uzu`; the deployed infrastructure keeps `dogo`.

## Context

The app was developed under the provisional name `dogo` (ADR 0002), with a provisional bundle identifier and link scheme (`com.victorsauter.dogo`, `dogo://`, specification §7). The project owner chose its final name: **Uzu**. The iOS bundle identifier, the Android package name and the link scheme are frozen from the first build sent to TestFlight or Google Play (ADR 0039): the rename had to happen before.

## Decision

The app is called **Uzu**. The final identifiers are:

| Item | Value |
| --- | --- |
| Displayed name | `Uzu` |
| iOS bundle identifier and Android package name | `com.victorsauter.uzu` |
| Deep link scheme | `uzu://` (instead of `dogo://`) |
| Expo slug | `uzu` |

**What is renamed.**

- The product name in the documentation, the titles, the text displayed to the user and the OpenAPI description (title "Uzu API").
- The deep links that the API puts in the notifications: `uzu://walks/<id>` and `uzu://organizations/<id>`. The scheme is defined in a single place in the API, the constant `NotificationService.DeepLinkScheme`.
- The example Apple audience of the API (`Auth__Apple__Audiences__0`), which must equal the bundle identifier.
- The user agent of the demo data (`uzu-demo-data/1.0`) and the presentation of one of the fictional people.
- On the mobile side (separate batch, `mobile/app.config.ts` and the notification routing): displayed name, slug, scheme, identifiers.

**What deliberately keeps the name `dogo`, to limit the risk.**

- The repository, its folders, the names of .NET files and projects, the `Dogo.Api` namespace, the classes (`DogoDbContext`, `DogoEnvironments`…) and the GitHub URLs.
- The database, the project and the Docker containers `dogo`, the local image names (`dogo-api`), the volumes.
- The names of existing configuration sections and environment variables (`ConnectionStrings__Dogo`, `DOGO_VERSION`…).
- The issuer and audience of the API's access token (`dogo-api`, `dogo-app`): these are internal values the user never sees; changing them would invalidate the open sessions and bring nothing.
- The example addresses `admin@dogo.local` of the tests and the development configuration.

## Consequences

- The bundle identifier, the package name and the scheme are frozen from the first build sent to TestFlight or Google Play: they are not changed afterwards without creating a new app.
- In Production, the API's Apple audience (`Auth__Apple__Audiences__0`) must equal the bundle identifier, `com.victorsauter.uzu`; otherwise the Apple sign-in is refused.
- The Google OAuth clients (iOS and Android) and the Android Google Maps key (restriction by package name) are to be created or restricted for `com.victorsauter.uzu`; the Android app of the Firebase project too. Nothing was created before this rename: there is nothing to migrate.
- The notification contract changes: `data.url` starts with `uzu://`. The app and the API must be deployed together; an app still on `dogo://` would ignore the links (no build was distributed).
- `api/openapi.json` changes (title and description): the mobile TypeScript client must be regenerated.
- The repository keeps the name `dogo`: in the code and the infrastructure, `dogo` designates the repository, `Uzu` the product.

## Rejected alternatives

- **Rename everything, repository, namespaces, database and containers included.** Nothing visible to the user, a lot of risk (migrations, containers in place, volumes, Git history, URLs) and a large diff without benefit.
- **Change the issuer and audience of the access token to `uzu`.** This would invalidate the open sessions for a value nobody sees.
- **Keep the identifier `com.victorsauter.dogo`.** The identifier would have stayed in contradiction with the displayed name, and freezing it at the first upload would have made it definitive.
