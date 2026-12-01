# ADR 0039 — EAS build profiles: EAS environment variables, remote build numbers, TestFlight through the `preview` profile

- **Status:** Proposed
- **Date:** 19/11/2026
- **Refined by:** [ADR 0041](0041-nom-de-l-application-uzu.md): the planned rename is done; final identifiers `com.victorsauter.uzu`, scheme `uzu://`, slug `uzu`.
- **Note:** decided by the mobile agent, by delegation, from the Expo documentation consulted today; to be confirmed. Refines [ADR 0021](0021-carte-et-position-mobile.md) (Google Maps key) and [ADR 0022](0022-notifications-push-mobile.md) (EAS project identifier), and completes [ADR 0033](0033-fin-de-session-et-delais-reseau.md) (distribution configuration).

## Context

The app has never been built for distribution: no `eas.json`, a configuration designed for Expo Go. The product owner wants a test build (TestFlight, Android internal testing) as soon as they have their Apple Developer, Google and Expo accounts, which do not exist yet. The configuration therefore has to be prepared without an account, without a secret or an invented address in the repository, and without a build being able to leave with the test sign-in or an `http` API. The `.env` file is not versioned: EAS Build does not see it.

## Decision

- **Four profiles in `mobile/eas.json`.** `development` (development client on a device) and `development-simulator` (same profile, for the iOS simulator), `preview` (testers) and `production` (stores). `expo-dev-client` is added to the dependencies: without it, `developmentClient` does not produce a development client.
- **Variables per EAS environment.** Each profile designates its environment (`"environment"`: `development`, `preview`, `production`); the values (`EXPO_PUBLIC_API_URL`, `EXPO_PUBLIC_EAS_PROJECT_ID`, Google identifiers, Android Google Maps key, `google-services.json` as a file-type variable) are set with `eas env:set` on expo.dev, never in the repository. The `env` block of `eas.json` is ruled out: its values are versioned.
- **Remote build numbers.** `"appVersionSource": "remote"` with `autoIncrement` on `preview` and `production`: EAS keeps `buildNumber` and `versionCode`; `app.config.ts` keeps only the displayed version (`0.1.0`).
- **TestFlight through `preview`.** On iOS, `preview` is a "store" build sent to TestFlight (no ad hoc distribution, so no iPhone to register); on Android, `preview` is an `.apk` to install through a link. Google Play (`.aab`) goes through `production`, with two submit profiles: `production` (internal track) and `closed-test` (closed testing track, `alpha`), as a draft.
- **Build-time safeguard.** `app.config.ts` reads `EAS_BUILD_PROFILE` (set by EAS Build) and, for `preview` and `production`, fails if `EXPO_PUBLIC_API_URL` is missing or not `https`, or if `EXPO_PUBLIC_DEV_LOGIN` is `true`. Without this variable (local development, tests), nothing is checked. This doubles the "Application mal configurée" ("Application misconfigured") screen of ADR 0033: the error arrives before distribution, not at the tester's.
- **Identity at the top of `app.config.ts`.** Displayed name, slug, link scheme and bundle and package identifiers are grouped in an `APP` constant, which the permission texts reuse: a rename is done in a single place (plus the few external values listed in `mobile/README.md`).
- **Build settings added.** `usesNonExemptEncryption: false` (standard encryption only: no more export question at each TestFlight upload); splash screen and adaptive icon colors aligned with the graphic identity (`#FBF6EC`, `#14100D`, ADR 0030), the background image of the Expo template for the adaptive icon being removed so that the color applies; icon (white paw on a transparent background, provisional) and tan color of the Android notifications; Android Google Maps key passed through the `androidGoogleMapsApiKey` option of the `react-native-maps` plugin, as the Expo documentation indicates for SDK 58 (ADR 0021 cited `android.config.googleMaps.apiKey`, which also works).
- **Submit fields to fill in.** `appleId`, `appleTeamId` and `ascAppId` are set to `A_REMPLIR_…` ("TO_FILL_IN_…"): their invalid form makes `eas submit` for iOS refuse with a precise message, rather than sending to an invented account.

## Consequences

- No build was launched and no account was used: the configuration is validated locally (reading the profiles with the `eas.json` parser, `expo config`, a disposable `expo prebuild` for both platforms, `expo-doctor`, tests), not by a real build.
- The `preview` and `production` profiles share one environment per profile but not per platform: `preview` iOS (TestFlight) and `preview` Android (`.apk`) read the same variables.
- The iOS bundle identifier, the Android package name and the `dogo://` scheme are frozen from the first upload to a store: the planned rename must happen before.
- An embedded Google Maps key is readable in the app; its protection relies on the restrictions set in the Google console (package name and SHA-1 fingerprints: EAS keystore and Google Play signing key).
- `channel` only has an effect with `expo-updates` (not installed); it is ready for a later decision on updates without going through the stores.
- The safeguard only triggers on the build machine: EAS CLI does not set `EAS_BUILD_PROFILE` when it reads the configuration locally; the `eas env:exec` command of the README allows checking it beforehand.
- Android: `userInterfaceStyle: automatic` requires `expo-system-ui` on Android (prebuild warning); not handled here, to check on the first build.

## Rejected alternatives

- **`env` block in `eas.json`.** Versioned, hence unsuitable for an API address specific to an environment and for any value we do not want in the repository.
- **`.env` sent to EAS (`.easignore`).** Would carry local files, with the risk of embedding `EXPO_PUBLIC_DEV_LOGIN=true`.
- **`appVersionSource: local`.** Forces committing each increment and syncing them between machines.
- **`preview` iOS in internal distribution (ad hoc).** Requires registering each tester's iPhone before each build (100 devices per year at most); TestFlight does not have this constraint and prepares the production upload.
- **Only three profiles, without `development-simulator`.** The iOS simulator development client requires `ios.simulator: true`, incompatible with the device profile.
- **Plausible submit values instead of `A_REMPLIR_…`.** A build could be sent to an account that is not the owner's.
