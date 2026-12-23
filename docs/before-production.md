# Uzu — Before production: what is development or demo only

This file lists everything in the repository that exists only for development or for the hosted demo, and that must be removed, disabled or reconsidered before the app is published to real users. It is the single place to check, from any computer. Each item says where it lives, what gates it today and what to do.

How to use it: go through the summary table, open the section of each item, and tick it off in your release notes. The existing checklists stay the reference for what they cover: [deployment guide](deployment.md) (section 6), [open questions](open-questions.md) (sections 1, 5, 6 and 7), [V2 specification](specification-v2.md) (section 7.3). This file does not copy them.

Actions: **Remove** (delete the code or the resource), **Disable** (turn off in the production configuration), **Keep but configure** (stays, needs a production value), **Decide** (a choice is still open).

## Summary

| # | Item | Where it lives | How it is gated today | Action before production | Risk if forgotten |
| --- | --- | --- | --- | --- | --- |
| 1 | Test sign-in `POST /api/v1/auth/dev` | `api/src/Uzu.Api/Features/Auth/AuthEndpoints.cs`, `api/src/Uzu.Api/Infrastructure/Auth/AuthOptions.cs`, `api/src/Uzu.Api/Program.cs` | Environment allow list (`Development`, `Testing`, `Demo`) and `Auth:AllowDevLogin`; startup refuses otherwise | Disable (keep `Auth__AllowDevLogin` unset or `false`, environment `Production`) | Anyone signs in as any account, administrators included |
| 2 | Demo data endpoints `/api/v1/dev/demo-data` | `api/src/Uzu.Api/Features/DemoData/` | Same allow list and `DemoData:Enabled`; startup refuses otherwise | Disable (keep `DemoData__Enabled` unset or `false`) | Anonymous callers can wipe and regenerate data |
| 3 | Demo photo pack and upload tool | `api/tools/upload-demo-pack.cs`, `api/src/Uzu.Api/Features/DemoData/Assets/demo-photos.json`, `DemoData:Photos:*` | Only used by the demo data endpoints | Decide (keep the tool for the demo, or remove it with item 2); never reuse the demo bucket for production | Demo pictures mixed with real photos |
| 4 | Administrator test address | `api/src/Uzu.Api/appsettings.Development.json` (`Admin:Emails`), `email` field of the test sign-in | Development file is not copied to the production image; test sign-in is item 1 | Keep but configure (`Admin__Emails__*` with real addresses; empty on the demo) | Wrong people can act as administrators |
| 5 | Mobile test sign-in, demo data section and design gallery | `mobile/src/lib/config.ts`, `mobile/src/devtools/` (with `gallery/`), `mobile/src/app/gallery.tsx`, `mobile/src/app/(auth)/sign-in.tsx`, `mobile/app.config.ts` | `EXPO_PUBLIC_DEV_LOGIN` (development build only) or `EXPO_PUBLIC_DEMO_MODE`; `preview` and `production` builds fail if either is `true` | Disable (keep both absent in the EAS `preview` and `production` environments) | Test sign-in button shown to users |
| 6 | Free-signing iPhone build | `mobile/app.config.ts`, `mobile/src/lib/freeSigning.ts`, `mobile/.env.example` | `UZU_FREE_SIGNING=true` at build time; not checked by the distribution guard | Disable (never set it in the EAS `preview` and `production` environments) | Store build without Sign in with Apple and push notifications |
| 7 | Free-signing expiry warnings | `mobile/src/signing/`, `mobile/src/app/_layout.tsx`, `EXPO_PUBLIC_SIGNING_EXPIRES_AT` | Active only with `extra.freeSigning`; the override only in `__DEV__` | Decide (inert in a store build; remove with the demo build if it is dropped) | None in production; dead code |
| 8 | Hosted demo (Render, Supabase) | `docs/hosted-demo.md`, ADR 0043, `api/src/Uzu.Api/appsettings.Demo.json`, `api/src/Uzu.Api/Common/UzuEnvironments.cs` | Environment `Demo`, set by hand on Render | Decide (keep, close or replace: [open questions](open-questions.md) section 6) | Open demo API with fictional data stays public; free-tier limits |
| 9 | Request logging switched off | `api/src/Uzu.Api/Program.cs`, ADR 0059 | `Microsoft.AspNetCore.Hosting.Diagnostics` set to `None` for every environment | Decide (reconsider for production monitoring) | No request log lines for diagnosing incidents |
| 10 | Rate limits on reads, search and photo files | `api/src/Uzu.Api/Infrastructure/Http/RateLimiting.cs`, `RateLimiting` section of `appsettings.json` | On by default since 2026-12-23: `Reads`, `Search`, `Photos` | Keep but configure (keep the defaults, review them against real traffic) | Limits too low: ordinary use refused. Switched off: search used to scrape or load the database |
| 11 | Infrastructure names that keep `dogo` | ADR 0045 list: `ConnectionStrings__Dogo`, database and user `dogo`, Compose project, `dogo-api` tag, token issuer and audience | Not gated, deliberate | Decide (keep, rename with a migration plan) | None functional; confusion only |
| 12 | Defaults meant for local work | `api/src/Uzu.Api/appsettings.json` (`Notifications:Provider` `Log`, `Storage` local path, `AllowedHosts`; `Proxy:Enabled` not set), `mobile/eas.json` placeholders | Startup checks in Production, `AllowedHosts` and `Proxy:Enabled` included (see section 12) | Keep but configure | Refused start, or placeholders in a submission |
| 13 | Managed database: public data API and certificate check | Outside the repository (provider's settings), `ConnectionStrings__Dogo`; demo values in `docs/hosted-demo.md` sections 1.4 and 1.5 | Not gated: nothing in the API checks either | Disable (the data API) and keep but configure (`SSL Mode=VerifyFull`) | Anyone with the project's public key reads and writes every table; a false server can pose as the database |
| 14 | Suspensions and blocks after an account deletion | `api/src/Uzu.Api/Features/Auth/IdentityHolds.cs`, `Auth:IdentityHold:*`, ADR 0075 | Startup refuses a missing key in Production only; off with a warning elsewhere | Keep but configure (`Auth__IdentityHold__Key`) and decide (retention period) | Refused start. On the demo without a key, a suspended or blocked person starts again by deleting their account |

## 1. Test sign-in `POST /api/v1/auth/dev`

- **Where:** declared in `api/src/Uzu.Api/Features/Auth/AuthEndpoints.cs` (`SignInDev`); the request takes a subject, a display name and an optional email (`AuthContracts.cs`). Option in `api/src/Uzu.Api/Infrastructure/Auth/AuthOptions.cs` (`AllowDevLogin`), mapping in `api/src/Uzu.Api/Program.cs` (`mapDevSignIn`).
- **Gate today:** the route is declared only if the environment is in `UzuEnvironments.DevToolEnvironments` (`Development`, `Testing`, `Demo`) **and** `Auth:AllowDevLogin` is true. `AuthOptionsValidator` makes the API refuse to start if `Auth:AllowDevLogin` is true in any other environment. Otherwise the route does not exist (404, like any unknown route).
- **Before production:**
  - Run with `ASPNETCORE_ENVIRONMENT=Production` (the image default) and leave `Auth__AllowDevLogin` unset or `false` (`api/.env.example`).
  - After each deployment, check that `POST /api/v1/auth/dev` answers 404 ([deployment guide](deployment.md), section 3.3).
  - Never set `Development`, `Testing` or `Demo` on the production host.
- **Note:** `api/openapi.json` and the generated mobile client contain this route and the demo data routes on purpose (they are mapped while generating the contract). That is not a leak; the routes are absent at runtime.

## 2. Demo data endpoints `/api/v1/dev/demo-data`

- **Where:** `api/src/Uzu.Api/Features/DemoData/` (`DemoDataEndpoints.cs`, `DemoDataOptions.cs`, `DemoDataService.cs`, `DemoDataBuilder.cs`, `DemoShowcaseAccounts.cs` and the `Demo*` generators). Routes: `POST`, `GET` and `DELETE /api/v1/dev/demo-data`, `GET /api/v1/dev/demo-data/photo-pack`. They are anonymous. This is the only `/dev/` group.
- **Gate today:** same allow list as item 1, plus `DemoData:Enabled`. `DemoDataOptionsValidator` refuses to start if it is true outside `Development`, `Testing`, `Demo`, or if `Auth:AllowDevLogin` is false. Not mapped otherwise (404).
- **Before production:**
  - Leave `DemoData__Enabled` unset or `false`.
  - Check that `GET /api/v1/dev/demo-data` answers 404 on the production host.
  - Optional hardening: delete the folder and its registration in `Program.cs` once the demo is closed (see item 8). Generated accounts use the subject prefix `demo-` (`DemoDataBuilder.SubjectPrefix`): check that none exists in the production database.

## 3. Demo photo pack and upload tool

- **Where:** `api/tools/upload-demo-pack.cs` (uploads a local pack to the S3 bucket), curated list `api/src/Uzu.Api/Features/DemoData/Assets/demo-photos.json`, readers `DemoPhotoPack.cs`, `DemoPackBucket.cs`, `DemoPhotoFetcher.cs`; settings `DemoData:Photos:PackDirectory`, `DemoData:Photos:PackPrefix` (default `demo-pack/`). See [ADR 0061](adr/0061-demo-pictures-from-a-curated-manifest.md) and [hosted demo guide](hosted-demo.md) section 1.6.
- **Gate today:** only reached from the demo data endpoints (item 2); the pack is stored under the prefix in the private bucket of the demo.
- **Before production:**
  - Use a separate bucket (or at least a separate prefix and key) for production photos; do not point production at the demo bucket.
  - Decide whether the manifest and tool stay in the repository after the demo is closed (they hold no secret: the keys come from environment variables).
  - Check the licences of the pictures in the pack before any public use of the demo data.

## 4. Administrator test address

- **Where:** `api/src/Uzu.Api/appsettings.Development.json` (`Admin:Emails` with a `…@dogo.local` address), `AdminAccess.cs`; the test sign-in lets a tester pass an `email` that counts as verified.
- **Gate today:** the Development file is not copied into the production image ([ADR 0038](adr/0038-production-image-and-migrations.md)); the `email` field only exists with the test sign-in (item 1).
- **Before production:** set `Admin__Emails__0` … to the real administrator addresses, verified by Apple or Google ([deployment guide](deployment.md) section 2 and 6). On the hosted demo keep it empty ([open questions](open-questions.md) section 6).

## 5. Mobile test sign-in, demo data section and design gallery

- **Where:** `mobile/src/lib/config.ts` (`devLogin`, `demo`), `mobile/src/devtools/` (`DemoDataSection.tsx`, `demoData.ts`, `index.ts`, and the design gallery in `gallery/`), `mobile/src/app/gallery.tsx` (the route of the gallery), `mobile/src/app/(auth)/sign-in.tsx` (the demo data and the « Open the design gallery » button); the « Connexion de test » block, the « Données de démonstration » button and the « Se connecter comme… » list with the showcase tags (`showcaseTag`). Strings in `mobile/src/strings/fr.ts`.
- **Variables:** `EXPO_PUBLIC_DEV_LOGIN=true` (effective only in a development build, `__DEV__`) and `EXPO_PUBLIC_DEMO_MODE=true` (effective in a Release build, for the demo; the API address must be `https`). Both are in `mobile/.env.example`.
- **Gate today:** `loadDemoDataSection()`, `loadGalleryLink()` and `renderGalleryScreen()` return nothing, and the code is not even loaded, unless `config.devLogin` is true; the `/gallery` route then answers like an unknown address. The route file itself stays in the bundle. `assertDistributionConfig` in `mobile/app.config.ts` fails an EAS build of the `preview` or `production` profile if either variable is `true`.
- **Before production:**
  - Check that neither variable exists in the EAS `preview` and `production` environments (`eas env:list`; [mobile README](../mobile/README.md), section on EAS variables).
  - Build the store version from a clean environment, not from a shell where the demo variables are exported or from a `.env` that sets them.

## 6. Free-signing iPhone build

- **Where:** `mobile/app.config.ts` (`UZU_FREE_SIGNING`, `UZU_IOS_BUNDLE_IDENTIFIER`, `usesAppleSignIn`, removal of paid entitlements and plugins), `mobile/src/lib/freeSigning.ts`, `mobile/src/auth/providers/apple.ts`, `mobile/.env.example`; procedure in the [mobile README](../mobile/README.md) (« Demo build on an iPhone with a free Apple ID »).
- **Gate today:** both are build-time variables, absent by default. `assertDistributionConfig` in `mobile/app.config.ts` fails an EAS build of the `preview` or `production` profile if `UZU_FREE_SIGNING` is `true` or if `UZU_IOS_BUNDLE_IDENTIFIER` has any value. It reads the profile from `EAS_BUILD_PROFILE`: a build made outside EAS (Xcode, `expo run:ios`) is not checked.
- **Before production:**
  - Keep `UZU_FREE_SIGNING` and `UZU_IOS_BUNDLE_IDENTIFIER` absent from every EAS environment and from the shell used for the store build.
  - The store build needs a paid Apple Developer account and the real bundle identifier `com.victorsauter.uzu`.

## 7. Free-signing expiry warnings

- **Where:** `mobile/src/signing/` (`expiry.ts`, `provision.ts`, `SigningExpiry.tsx`), mounted in `mobile/src/app/_layout.tsx` and a few screens through `SigningExpiryFrame`; [ADR 0062](adr/0062-warning-before-a-free-signing-build-expires.md). Development override `EXPO_PUBLIC_SIGNING_EXPIRES_AT` (ignored outside `__DEV__`).
- **Gate today:** works only when `extra.freeSigning` is true (item 6) and reads `embedded.mobileprovision`; in any other build nothing is read, shown or planned.
- **Before production:** inert in a store build; keep, or remove it together with the demo build if the demo is dropped. If kept, make sure no `EXPO_PUBLIC_SIGNING_EXPIRES_AT` is set in a shared `.env`.

## 8. Hosted demo

- **Where:** [hosted demo guide](hosted-demo.md), [ADR 0043](adr/0043-hosted-demo.md); `api/src/Uzu.Api/appsettings.Demo.json`; the `Demo` environment in `api/src/Uzu.Api/Common/UzuEnvironments.cs` (also applies migrations at startup, `Program.cs`). Outside the repository: a Render web service `uzu-demo` deploying branch `feat/demo-hebergee`, a Supabase project (database, private bucket with the photo pack, and the scheduled job `uzu-keep-awake` that calls the health check: [hosted demo guide](hosted-demo.md) section 3).
- **Gate today:** `ASPNETCORE_ENVIRONMENT=Demo` plus `Auth__AllowDevLogin=true` and `DemoData__Enabled=true`, all set by hand on Render. The service is open to anyone who knows its address.
- **Before production:**
  - Decide whether to keep, close or replace it (open question in [open questions](open-questions.md) section 6); the guide's « Stopping everything » section lists what to delete.
  - Production must be a separate service, database and bucket, never the demo with the variables changed.
  - Delete the Render service and the Supabase project (its scheduled job goes with it) when the demo is closed, and remove the `EXPO_PUBLIC_API_URL` of the demo from any build you keep.
  - If the branch `feat/demo-hebergee` is obsolete, remove or retarget the Render branch setting.

## 9. Request logging switched off

- **Where:** `api/src/Uzu.Api/Program.cs`: `builder.Logging.AddFilter("Microsoft.AspNetCore.Hosting.Diagnostics", LogLevel.None)`; reason in [ADR 0059](adr/0059-calendar-subscription-feed.md) (the calendar feed token is in the request path).
- **Gate today:** none; it applies to every environment and every route, so there are no "Request starting" lines at all. Errors are still logged by the exception handler.
- **Before production:** decide whether that is enough for monitoring ([open questions](open-questions.md) section 6, monitoring), or whether to log requests with a redacted path (for example, a custom middleware that logs the route template, never the calendar feed address).

## 10. Rate limits on reads, search and photo files

- **Where:** `api/src/Uzu.Api/Infrastructure/Http/RateLimiting.cs`, `RateLimiting` section of `appsettings.json`.
- **Gate today:** since 2026-12-23, `GET /search` has its own limit (`Search`, 180 per minute per user), on top of the general limit on the reads of a signed-in user (`Reads`, 600 per minute). Photo files, served without a token, have a limit per client address (`Photos`, 3,000 per minute).
- **Before production:** keep the defaults. They were estimated from the code of the app, not measured: review them against real traffic. `Photos` is per client address, so it is shared by everyone if the proxy is not declared (item 12).

## 11. Infrastructure names that keep `dogo`

- **Where and why:** the list is in [ADR 0045](adr/0045-code-renamed-to-uzu.md): `ConnectionStrings:Dogo` and `ConnectionStrings__Dogo`, the PostgreSQL database, user and password `dogo` in `api/docker-compose.yml` and `appsettings.Development.json`, the Compose project and volume, the local `dogo-api` image tag, token issuer and audience `dogo-api` / `dogo-app`, `UserSecretsId`, and the demo lock key.
- **Before production:** keep them if the hosts already use them. The local database password `dogo` is for the local machine only; production uses its own `ConnectionStrings__Dogo` secret. Renaming the token issuer or audience signs everyone out; renaming the Compose project or volume creates an empty database next to the old one (see the ADR).

## 12. Defaults meant for local work

- **Where:** `api/src/Uzu.Api/appsettings.json`: `Notifications:Provider` is `Log`, photos go to the local disk (`Storage:Local:Path`), `AllowedHosts` is `*`, `Proxy:Enabled` is not set; `mobile/eas.json` submit profiles hold `A_REMPLIR_…` placeholders.
- **Gate today:** in Production the API refuses to start with `Notifications:Provider=Log`, and `StartupChecks` verifies the connection string, the time zone and the identity audiences ([deployment guide](deployment.md) section 2). Since 2026-12-23 it also refuses to start in Production when `AllowedHosts` is missing, empty or accepts any host, and when `Proxy:Enabled` is not set. Photos on the local disk are not refused.
- **Before production:** set `Notifications__Provider=Expo`, `Storage__Provider=S3`, `AllowedHosts` (the public name of the API), `Proxy__Enabled` (`true` behind a proxy, with its address or network), Apple and Google audiences; fill the submit values of `mobile/eas.json` with the real Apple team values. Follow [deployment.md](deployment.md) section 6 for the rest.

## 13. Managed database: public data API and certificate check

- **Where:** outside the repository, in the settings of the database provider and in `ConnectionStrings__Dogo`. The demo shows both risks: Supabase serves the tables of the `public` schema over REST ([hosted demo guide](hosted-demo.md) section 1.5), and its connection string uses `SSL Mode=Require;Trust Server Certificate=true` (section 1.4), which encrypts without checking who answers.
- **Gate today:** none. The API cannot see the provider's settings and does not check the connection string beyond its presence. Its migrations create the tables in the `public` schema and do not enable row-level security.
- **Before production:**
  - On a provider that exposes the database over HTTP (Supabase does), turn the data API off, or keep the tables outside the exposed schema. Check that a call with the project's public key returns no table.
  - For any managed database, use `SSL Mode=VerifyFull` with the provider's certificate (`Root Certificate=…` in the connection string, the file being available in the container), and no `Trust Server Certificate=true` ([Npgsql: security](https://www.npgsql.org/doc/security.html)).
  - Never copy the connection string of the demo.

## 14. Suspensions and blocks after an account deletion

- **Where:** `api/src/Uzu.Api/Features/Auth/IdentityHolds.cs` and `IdentityHoldPurgeJob.cs`, settings in `api/src/Uzu.Api/Infrastructure/Auth/IdentityHoldOptions.cs`, table `identity_holds` (migration `AddIdentityHolds`), [ADR 0075](adr/0075-suspension-and-blocks-survive-account-deletion.md).
- **Gate today:** in Production the API refuses to start without `Auth:IdentityHold:Key` (`StartupChecks`). In any other environment, the hosted demo included, a missing key turns the feature off with one warning at startup.
- **Before production:**
  - Generate the key (`openssl rand -base64 48`), different from the signing key and from any key of the demo, and keep a copy in the password manager: a lost or changed key drops what is held.
  - Decide the retention period: 365 days is a proposal waiting for the owner (ADR 0075 is « Proposed »). Check that the published privacy text says the same; it announces 12 months at most.

## Already safe in production

These look development-only but are correctly gated. Nothing to do beyond not changing the environment.

- **`/auth/dev` and `/dev/demo-data` routes:** not declared (404) unless the environment is `Development`, `Testing` or `Demo` and the option is on; startup fails with a message naming the option otherwise (`AuthOptionsValidator`, `DemoDataOptionsValidator`). Tests: `api/tests/Uzu.Api.Tests/Common/DevToolsHiddenTests.cs`, `StartupConfigurationTests.cs`.
- **Development signing key and identity hold key:** the keys committed in `appsettings.Development.json` are rejected outside `Development` (`AuthOptions.cs` and `IdentityHoldOptions.cs` in `api/src/Uzu.Api/Infrastructure/Auth/`).
- **Development settings file:** `appsettings.Development.json` (local database, development key, admin test address) is not copied into the production image ([ADR 0038](adr/0038-production-image-and-migrations.md)).
- **OpenAPI live document `/openapi/v1.json`:** mapped only in `Development` (`Program.cs`).
- **Migrations at startup:** only in `Development` and `Demo`; production uses the migration bundle at each deployment.
- **Startup deployment checks and HSTS:** HSTS and the checks of the connection string and time zone are skipped only in `Development`; the other startup checks run only under the exact name `Production` ([deployment guide](deployment.md) section 2) (`StartupChecks.cs`, `HttpHardening.cs`).
- **Mobile test sign-in in a distribution build:** the `preview` and `production` EAS profiles fail on `EXPO_PUBLIC_DEV_LOGIN=true` or `EXPO_PUBLIC_DEMO_MODE=true`, and a distribution build refuses a missing or non-`https` API address (`mobile/app.config.ts`, `mobile/src/lib/config.ts`).
- **Mobile `localhost` fallback:** the API address falls back to `http://localhost:5080` only in a development build (`__DEV__`).
- **Signing expiry override:** `EXPO_PUBLIC_SIGNING_EXPIRES_AT` is ignored outside `__DEV__`.
- **Test code:** the `Testing` environment is used by `UzuApiFactory` in `api/tests/` only; nothing in the production image selects it.

## Not verified

- The Render and Supabase configuration lives outside the repository; its current state (service name, branch, variables) is taken from `docs/hosted-demo.md` and was not checked online.
- The EAS environment variables (`preview`, `production`) were not read; whether `EXPO_PUBLIC_DEV_LOGIN`, `EXPO_PUBLIC_DEMO_MODE`, `UZU_FREE_SIGNING` are absent there must be checked with `eas env:list`.
- No app or API was run: the gating was read in the code, and the tests that cover it were not executed for this file.
- The licences of the pictures in the demo photo pack were not checked.
