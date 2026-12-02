# Uzu — mobile app

iOS and Android app of Uzu (the product name, see ADR 0041; the repository, the folder and the code are also called Uzu since ADR 0045), in React Native with Expo (SDK 58, React Native 0.88, React 19.3), strict TypeScript and Expo Router.

## Prerequisites

- Node.js 22.13 or newer (developed with Node 26 and npm 11, also used by CI).
- For the iOS simulator: Xcode 26.4 or newer, on macOS.
- For the Android emulator: Android Studio and a virtual device.
- For a phone: the Expo Go app (App Store or Play Store).
- The Uzu API running locally (see `api/README.md`), on `http://localhost:5080` by default.

The app runs and can be used entirely in **Expo Go and the iOS simulator** with the test sign-in. What requires a **development build** (`expo prebuild` or EAS, see « Building a test version » below; no EAS build has been made yet):

- **Google sign-in** (`@react-native-google-signin/google-signin`, native code absent from Expo Go); without it, or without credentials, the button is hidden;
- **push notifications**: without an EAS project (`EXPO_PUBLIC_EAS_PROJECT_ID`), they are unavailable and the app ignores this without showing anything (see « Notifications » below and [ADR 0022](../docs/adr/0022-mobile-push-notifications.md)).

**Apple sign-in** (`expo-apple-authentication`) works in Expo Go on iOS (the button is hidden on Android); it will only succeed once the API is configured with an Apple audience identifier (`Auth:Apple:Audiences`). Camera, photo library, date picker, maps (`react-native-maps`: Apple Maps on iOS, Google Maps on Android), location (`expo-location`), native iOS menus (`@expo/ui`), iOS 26 liquid glass (`expo-glass-effect`), blur (`expo-blur`) and haptic feedback (`expo-haptics`) work in Expo Go. A published Android version requires a Google Maps key (variable `GOOGLE_MAPS_ANDROID_API_KEY`, see « Building a test version » and [ADR 0021](../docs/adr/0021-map-and-mobile-location.md)). See [ADR 0018](../docs/adr/0018-lazy-loaded-native-sign-in.md).

## Installation

```sh
cd mobile
npm ci
cp .env.example .env   # then adjust the values
```

npm 11 blocks install scripts by default and shows a warning for `fsevents` and `@parcel/watcher`: these packages are optional and the app works without these scripts.

## Run the app

```sh
npm start          # Metro server; then i (iOS), a (Android) or QR code for Expo Go
npm run ios        # opens the iOS simulator directly
npm run android    # opens the Android emulator directly
```

- **iOS simulator**: `localhost` is the computer, the default value works.
- **Android emulator**: `localhost` is the emulator; set `EXPO_PUBLIC_API_URL=http://10.0.2.2:5080`, or redirect the ports (`adb reverse tcp:5080 tcp:5080` and `adb reverse tcp:8081 tcp:8081`) and keep `localhost`, which has proved more reliable. Start the emulator with `-gpu swiftshader_indirect` if the map stays gray.
- **Real phone**: on the same Wi-Fi network, set the computer's IP address, for example `http://192.168.1.20:5080`.

After a change to `.env`, restart Metro with `npx expo start --clear`.

## Environment variables

Read only once in `src/lib/config.ts` (typed `config` object). Expo inlines the `EXPO_PUBLIC_*` variables at build time: they are not secret and must never contain a secret.

| Variable                                                        | Default                                    | Role                                                                                                                                                                                                                           |
| --------------------------------------------------------------- | ------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `EXPO_PUBLIC_API_URL`                                           | `http://localhost:5080` (development only) | API address, without `/api/v1`; required and in `https` in a distribution build (see below)                                                                                                                                    |
| `EXPO_PUBLIC_DEV_LOGIN`                                         | absent                                     | `true` shows, **in a development build only** (`__DEV__`), the test sign-in (the API must have `Auth:AllowDevLogin=true`) and the demo data                                                                                    |
| `EXPO_PUBLIC_DEMO_MODE`                                         | absent                                     | `true` shows the test sign-in and the demo data **even in a Release build** (demo build on one's own iPhone, ADR 0043); the API address stays required and in `https`. Refused for the EAS profiles `preview` and `production` |
| `UZU_FREE_SIGNING`                                              | absent                                     | `true` (read by `app.config.ts` at build time, without the `EXPO_PUBLIC_` prefix): build signed with a free Apple ID, without Apple sign-in or push notifications (plugins and Apple entitlement removed, `extra.freeSigning`) |
| `UZU_IOS_BUNDLE_IDENTIFIER`                                     | `com.victorsauter.uzu`                     | Replaces the iOS bundle identifier if Xcode refuses it for a personal team (e.g. `com.victorsauter.uzudemo`); the Android identifier does not change                                                                           |
| `EXPO_PUBLIC_DEFAULT_LATITUDE`, `EXPO_PUBLIC_DEFAULT_LONGITUDE` | Seppois-le-Haut (`47.5339`, `7.1844`)      | Map center when the position is not known; both are needed, an invalid value is ignored                                                                                                                                        |
| `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID`                              | absent                                     | Google web OAuth client identifier; without it, Google button hidden (development build required)                                                                                                                              |
| `EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID`                              | absent                                     | iOS OAuth client identifier, also required on iOS; it is also used by the native plugin (`app.config.ts`)                                                                                                                      |
| `EXPO_PUBLIC_EAS_PROJECT_ID`                                    | absent                                     | EAS project identifier (`eas init`): without it, push notifications are unavailable (`extra.eas.projectId`)                                                                                                                    |
| `GOOGLE_MAPS_ANDROID_API_KEY`                                   | absent                                     | Google Maps key for Android, read by `app.config.ts` at build time (without the `EXPO_PUBLIC_` prefix); without it, gray map outside Expo Go                                                                                   |
| `GOOGLE_SERVICES_JSON`                                          | absent                                     | Path of `google-services.json` (Firebase), needed for push notifications on Android; on EAS, a file-type variable                                                                                                              |

**Distribution build** (`__DEV__` false: preview or production build): there is no fallback to `http://localhost:5080`. Without `EXPO_PUBLIC_API_URL`, or with an address that is not in `https`, the app shows the « Application mal configurée » (application misconfigured) screen at startup (`AppProviders`, `config.error`) instead of trying requests that are bound to fail. The test sign-in and the demo data never appear there, even with `EXPO_PUBLIC_DEV_LOGIN=true`; **the only exception** is `EXPO_PUBLIC_DEMO_MODE=true` (local demo build, see « Demo build on an iPhone with a free Apple ID »), which `app.config.ts` refuses for the `preview` and `production` profiles. To see this screen: `npx expo start --no-dev --minify` without the variable.

## Demo data (development)

With `EXPO_PUBLIC_DEV_LOGIN=true` (development build) or `EXPO_PUBLIC_DEMO_MODE=true` (demo build, including in Release), the sign-in screen shows, under « Connexion de test » (test sign-in), two cards reserved for development (see [ADR 0027](../docs/adr/0027-demo-data.md) and « Demo data » in `api/README.md`):

- **« Données de démonstration »** (demo data): the state (no data, or the number of accounts, dogs, walks, messages and photos), the « Télécharger des photos » (download photos) switch (on by default), « Générer les données de démonstration » (generate the demo data; with photos, allow a few seconds to a minute: the button spins and a sentence explains it, then a summary is shown) and « Supprimer les données de démonstration » (delete the demo data) after confirmation. Generating again replaces the demo data; the test account (`dev-user-1`) is never touched. If the API answers 404 (`DemoData:Enabled` is `false`), the card says so in one sentence.
- **« Se connecter comme… »** (sign in as…): the demo accounts with their avatar, their dogs, the « Éducateur » (educator) badge and their organization, and a search field (name, dog or organization, accent-insensitive). Tapping an account opens a session through the test sign-in, with its `subject`.

To try it: start the API in Development (`DemoData:Enabled` is true there), open the app signed out, generate, then sign in as `demo-marie-schmitt` (full walk, discussion threads), `demo-thomas-haas` (« Participant bloqué » warning) or `demo-sandrine-gutzwiller` (organization owner: members and requests). Signing out goes back to the sign-in screen to change account.

The code lives separately, in `src/devtools/` (`demoData.ts` for the calls typed from `schema.d.ts`, `DemoDataSection.tsx` for the interface); `loadDemoDataSection()` loads it only if `config.devLogin` is true (development build with `EXPO_PUBLIC_DEV_LOGIN` set to `true`, or `EXPO_PUBLIC_DEMO_MODE` set to `true`): otherwise nothing is rendered or called. The photos come from DiceBear (drawn avatars, CC0) and Wikimedia Commons (breed photos under a free license); they stay on the development API.

## Building a test version

This section explains how to produce a build installable on a real phone: TestFlight on iOS, internal testing on Android. It is written for a first time, with EAS (Expo Application Services). The configuration is ready (`eas.json`, `app.config.ts`); **nothing has been built with EAS or sent yet** (only the free-signing demo build, below, was made locally): the accounts are missing, and only the product owner can create them (see [ADR 0039](../docs/adr/0039-eas-build-profiles.md)).

> **Confirmed identifiers (ADR 0041).** Display name `Uzu`, Expo slug `uzu`, iOS bundle identifier and Android package name `com.victorsauter.uzu`, link scheme `uzu://` (`uzu://walks/<id>`). They are **frozen from the first build sent** to App Store Connect or Google Play: they cannot be changed afterwards without creating a new app. Making development or `preview` builds for oneself (installed by link or by cable) has no consequence. No build has ever been distributed: the old `dogo://` scheme is no longer accepted, and the device's `dogo.*` storage keys are not carried over (`uzu.*`).

### Build profiles (`eas.json`)

| Profile                 | Use                                                                                                                            | Distribution                  | EAS environment | Build number    |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------ | ----------------------------- | --------------- | --------------- |
| `development`           | Development client on a device (iOS: ad hoc, device to register; Android: `.apk`)                                              | internal                      | `development`   | not incremented |
| `development-simulator` | Development client for the iOS simulator                                                                                       | internal                      | `development`   | not incremented |
| `preview`               | Testing by testers. iOS: « store » build sent to **TestFlight**; Android: `.apk` installable by a link, without the Play Store | iOS: store; Android: internal | `preview`       | incremented     |
| `production`            | The stores. iOS: TestFlight then App Store; Android: `.aab` for Google Play                                                    | store                         | `production`    | incremented     |

- **Version.** The displayed version number (`0.1.0`) comes from `app.config.ts`. The iOS build number (`buildNumber`) and the Android version code (`versionCode`) are managed by EAS (`"appVersionSource": "remote"`) and increase by themselves on each `preview` and `production` build; they are written nowhere in the repository. The first build asks to initialize them: accept the proposed values.
- **Why iOS `preview` goes through TestFlight.** EAS « internal » distribution on iOS is an ad hoc distribution: each iPhone must be registered (`eas device:create`) before the build, 100 devices per year at most. TestFlight avoids this: testers get the app from the TestFlight app.
- **Channel.** `channel` (`preview`, `production`) only has an effect with `expo-updates` (updates without going through the stores), which is not installed: it is ready for later. If EAS CLI complains about it, delete these two lines.
- **`submit`.** The fields `appleId`, `appleTeamId` and `ascAppId` are `A_REMPLIR_…` (to be filled in): replace them (see below). As long as they do not have a valid form, `eas submit` for iOS refuses to go, with a message saying which one to fix. The `closed-test` profile sends an `.aab` to Google Play's closed testing track.

### What it costs

| Item                               | Cost                                                                                                                                                                  | Good to know                                                                     |
| ---------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| Apple Developer Program account    | 99 USD per year                                                                                                                                                       | essential for TestFlight, for Apple sign-in in a build and for iOS notifications |
| Google Play Console account        | 25 USD, one time                                                                                                                                                      | identity verification (ID document, bank card)                                   |
| EAS Build and EAS Submit           | free plan: up to 15 Android and 15 iOS builds (Expo's pricing page; the quota seems monthly, to be checked), low-priority queue; then from 19 USD per month (Starter) | each `eas build` uses this quota                                                 |
| Firebase (Android notifications)   | free (FCM)                                                                                                                                                            | a Firebase project is needed                                                     |
| Google Maps Platform (Android map) | a Google Cloud billing account with a bank card is required to get the key, even if usage stays within the free tier; check the price list                            |                                                                                  |
| API hosting                        | outside this section (see `api/README.md`)                                                                                                                            |                                                                                  |

None of these commands must be run by an agent: they use the owner's accounts and consume their quota.

### Steps, in order

Everything is done from `mobile/`. Install the tool once: `npm install -g eas-cli` (version 27.10 or newer, checked at the time of writing).

**1. Create the accounts** (by the owner, with their documents):

1. an **Expo** account (free) at <https://expo.dev>;
2. an **Apple Developer Program** account (99 USD per year), waiting several days is possible; note the **Team ID** (10 characters);
3. a **Google Play Console** account (25 USD), with identity verification, and verification of an Android device through the Play Console app, which Google requires of a personal account before any publication;
4. a **Google Cloud** project (sign-in credentials and Maps key) and a **Firebase** project (Android notifications).

**2. Create the EAS project and copy its identifier.**

```sh
eas login                       # the owner types their own password
eas init                        # creates the uzu project on expo.dev (or: eas init --id <id> for an existing project)
```

The Expo project must have the slug `uzu` (the one in `app.config.ts`) and belong to the owner's account.

`app.config.ts` is dynamic: EAS CLI cannot write the identifier into it, it displays it (it is also on the project page, on expo.dev). It is copied into the variable `EXPO_PUBLIC_EAS_PROJECT_ID` (see the next step). For the first commands, also define it in the terminal so that EAS CLI finds the project: `export EXPO_PUBLIC_EAS_PROJECT_ID=<id>` (not verified without an account: if EAS CLI asks for it elsewhere, also put it in `mobile/.env`, which is not committed).

**3. Set the EAS environment variables.** `.env` is not committed, so EAS Build does not see it: a build's variables come from the project's **EAS environment variables** (the mechanism recommended by Expo), organized by environment (`development`, `preview`, `production`); each profile of `eas.json` designates its own (`"environment"`). No value is in the repository.

| Variable                                                        | `development`                                                 | `preview`                  | `production`               | Visibility |
| --------------------------------------------------------------- | ------------------------------------------------------------- | -------------------------- | -------------------------- | ---------- |
| `EXPO_PUBLIC_API_URL`                                           | address of the API reachable from the device (`http` allowed) | `https` address of the API | `https` address of the API | plain text |
| `EXPO_PUBLIC_EAS_PROJECT_ID`                                    | project identifier                                            | same                       | same                       | plain text |
| `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID`                              | Google web client                                             | same                       | same                       | plain text |
| `EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID`                              | Google iOS client                                             | same                       | same                       | plain text |
| `GOOGLE_MAPS_ANDROID_API_KEY`                                   | Android Maps key                                              | same                       | same                       | sensitive  |
| `GOOGLE_SERVICES_JSON` (**file** type)                          | `google-services.json`                                        | same                       | same                       | sensitive  |
| `EXPO_PUBLIC_DEV_LOGIN`                                         | `true` if the test sign-in is wanted                          | **absent**                 | **absent**                 | plain text |
| `EXPO_PUBLIC_DEFAULT_LATITUDE`, `EXPO_PUBLIC_DEFAULT_LONGITUDE` | optional                                                      | optional                   | optional                   | plain text |

`EXPO_PUBLIC_*` variables are built into the app's code: anyone can read them, they are never secrets (Expo says so: a « secret » value would gain no protection there). `GOOGLE_MAPS_ANDROID_API_KEY` and `GOOGLE_SERVICES_JSON` do not have the `EXPO_PUBLIC_` prefix: `app.config.ts` reads them at build time, they do not enter the JavaScript (but the Maps key ends up readable in the app, see below).

```sh
# examples (one command per value; --environment can be repeated)
eas env:set --name EXPO_PUBLIC_API_URL --value https://api.exemple.fr --environment preview --environment production --visibility plaintext
eas env:set --name EXPO_PUBLIC_EAS_PROJECT_ID --value <id> --environment development --environment preview --environment production --visibility plaintext
eas env:set --name GOOGLE_SERVICES_JSON --type file --value ./google-services.json --environment development --environment preview --environment production --visibility sensitive
eas env:list --environment preview        # check
```

(The exact options of `eas env:set` are in `eas env:set --help`; the same settings can also be made on expo.dev, in the project's « Environment variables » page.) To see what a profile's configuration will produce, without starting a build:

```sh
eas env:exec preview "EAS_BUILD_PROFILE=preview npx expo config --type public"
```

**Safeguard.** For the `preview` and `production` profiles, `app.config.ts` makes the build fail, with a message saying what to fix, if `EXPO_PUBLIC_API_URL` is missing or not in `https`, or if `EXPO_PUBLIC_DEV_LOGIN` or `EXPO_PUBLIC_DEMO_MODE` is `true`. It relies on `EAS_BUILD_PROFILE`, which EAS Build sets on the build machine: EAS CLI does not have it when it reads the configuration on your machine, so the error may only appear at the « Read app config » step of the build log (the `eas env:exec` command above shows it beforehand). Local development and tests are never hindered (`app.config.ts`, tests in `src/lib/__tests__/appConfig.test.ts`).

**4. Create the Apple and Google sign-in credentials, and copy them on both sides.** Everything is tied to the identifier `com.victorsauter.uzu`: the API's Apple audience (`Auth__Apple__Audiences__0`) is exactly this identifier, and the Google OAuth clients (iOS, Android) and the Android Google Maps key are created for this bundle and this package.

| Provider | To create                                                                                                                                                                                                            | To copy on the app side                                                                             | To copy on the API side (`api/.env.example`)                                                                   |
| -------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| Apple    | nothing but the account: EAS creates the app identifier, the certificate and enables the « Sign in with Apple » capability at the first iOS build (to be checked)                                                    | nothing                                                                                             | `Auth__Apple__Audiences__0` = the bundle identifier (`com.victorsauter.uzu`, already in the example file)      |
| Google   | in the Google Cloud console, OAuth consent screen, then three OAuth credentials: a **Web client**, an **iOS client** (bundle identifier) and an **Android client by certificate fingerprint** (package name + SHA-1) | `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID` (Web client) and `EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID` (iOS client) | `Auth__Google__Audiences__0` = the **Web client** identifier (it is the audience of the token sent by the app) |

- The Android client is written nowhere in the code: Google uses it to recognize the app that opens the sign-in window. Without it, sign-in fails on Android (error `DEVELOPER_ERROR`). One is needed **per SHA-1 fingerprint**: that of the keystore managed by EAS (for `development` and `preview`; `eas credentials -p android`, or expo.dev, project, Credentials) and that of the **Google Play app signing key** (Play Console, App integrity) for builds installed from the Play Store.
- The API must have `Auth__AllowDevLogin=false` and `DemoData__Enabled=false` outside development (it refuses to start otherwise); it is deployed by another lot.
- After renaming the app, the API's Apple audience must follow the new bundle identifier.

**5. Push notifications.**

- **iOS**: at the first build, EAS CLI offers to configure notifications and create an APNs key: answer yes (paid Apple account required).
- **Android**: add an Android app in the Firebase project (package name `com.victorsauter.uzu`), download `google-services.json` (variable `GOOGLE_SERVICES_JSON`, step 3), then create a service account key (Firebase, Settings, Service accounts, « Generate new private key ») and upload it to EAS: `eas credentials`, Android, then the service account key for notifications (FCM V1); or on expo.dev, Project settings, Credentials. This key never goes into the repository (the `.gitignore` of `mobile/` ignores `google-service-account*.json` and `google-services.json`). If the Google Cloud API key of the Firebase project is restricted, allow « FCM Registration API » and « Firebase Installations API », with the SHA-1 fingerprint of the Google Play signing key.

**6. Google Maps key for Android.** Without it, the map stays gray outside Expo Go. In the Google Cloud console: enable **Maps SDK for Android**, create an API key, then **restrict it**: application restriction « Android apps », with the package name (`com.victorsauter.uzu`) and one entry per SHA-1 fingerprint (that of the EAS keystore and that of the Google Play signing key, as above), and an API restriction limited to Maps SDK for Android. A key embedded in an app is readable by anyone who opens it: these restrictions are what protect it. The key goes in `GOOGLE_MAPS_ANDROID_API_KEY`; `app.config.ts` adds it through the `androidGoogleMapsApiKey` option of the `react-native-maps` plugin (Apple Maps on iOS needs no key).

**7. Build and send on iOS (TestFlight).**

```sh
# Fill in eas.json first, submit section: appleId, appleTeamId and ascAppId.
# ascAppId = the app's « Apple ID » in App Store Connect, App Information.
# As long as the listing does not exist, delete the ascAppId line: EAS creates the listing on submission.
eas build -p ios --profile preview                 # the first time, EAS CLI asks for the Apple sign-in (the owner types it, with their verification code)
eas submit -p ios --profile preview --latest       # sends the latest build to App Store Connect
# or, in one command:
eas build -p ios --profile preview --auto-submit
```

Apple's processing generally takes 10 to 15 minutes; the build then appears in App Store Connect, TestFlight tab. **Internal testers** (100 at most) are users of the App Store Connect team (Users and Access): they receive the build without review, from the TestFlight app. **External testers** (10,000 at most, by link or by email) require Apple to review the first build. A build stays testable for 90 days. The encryption question at submission no longer comes up (`usesNonExemptEncryption: false`).

**8. Build and send on Android.**

```sh
eas build -p android --profile preview             # .apk: EAS gives a link and a QR code, to open on the phone, without the Play Store
eas build -p android --profile production          # .aab, for Google Play
eas submit -p android --profile production --latest   # « internal testing » track, as a draft
eas submit -p android --profile closed-test --latest  # « closed testing » track (alpha)
```

- Before `eas submit`, in Play Console: create the app (« Create app »), create a service account key in Google Cloud, invite it in Play Console (Users and permissions) with the right to publish, and upload it to EAS (`eas credentials -p android` or expo.dev, Credentials). Then finish the listing setup tasks (privacy policy, content rating, data safety, app access). **The app's legal texts are still a provisional version** (`src/strings/legal.ts`): they must be validated and hosted before any public listing.
- Submissions are in `releaseStatus: draft`: the version is uploaded without being rolled out, to be finished in Play Console. Once the listing is complete, switch to `completed` in `eas.json` if a direct rollout is wanted. EAS documentation says the first submission goes through `eas submit`; if Google refuses it, download the `.aab` from expo.dev and upload it by hand in Play Console, Internal testing.
- **Internal testing**: 100 testers at most, available within minutes, with no conditions.
- **Closed testing is required before production.** For a recent personal account, Google requires, before being able to request production access, a closed test with **at least 12 testers opted in continuously for 14 days** (rule of Google's help page « Test requirements for new personal developer accounts », checked at the time of writing: to be re-read when needed, Google changes it over time). Internal testing does not replace it. So 12 testers (Google addresses) must be recruited and the closed test (`closed-test`) opened **as early as possible**, without waiting for a finished app: the 14-day duration cannot be shortened.

**9. What to check on the first build.**

1. **Startup**: no « Application mal configurée » screen; the sign-in screen does **not** show « Connexion de test » or the demo data.
2. **Apple sign-in** (iPhone) then **Google sign-in** (iPhone and Android): an account is created, the profile opens; the API answers without refusing the token (otherwise, check the audiences in `api/.env.example`).
3. **Android map**: the tiles are displayed (gray = Maps key missing, badly restricted, or SHA-1 fingerprint missing in the restriction). On iOS, the Apple Maps map.
4. **Notifications**: accept the permission offered after registering for a walk; from a second account, write in the walk's feed; the notification arrives with the app closed, and a tap opens the feed. To be done on iOS and on Android (without `google-services.json` and an FCM key, Android receives nothing).
5. **Deep links**: open `uzu://walks/<id>` (simulator: `xcrun simctl openurl booted uzu://walks/<id>`; Android: `adb shell am start -a android.intent.action.VIEW -d "uzu://walks/<id>"`); an unknown link (`uzu://nimporte`) shows the « introuvable » (not found) page.
6. **Location, photos, camera**: the three permission requests appear with their texts in French.
7. **Dark mode on Android**: `expo-doctor` does not report it, but the prebuild warns that `userInterfaceStyle` requires `expo-system-ui` on Android; to be checked on the build, and installed if needed.
8. **Icon, splash screen**: the Jack Russell head on a sand background (see « Logo, icons and splash screen »); on Android, the themed icon (Android 13+) shows the single-color silhouette, and the splash screen is only faithful on a distribution build (not in Expo Go).

### Development client

To try native code (Google sign-in, notifications) with the development server:

```sh
eas build -p ios --profile development-simulator   # iOS simulator, nothing to register
eas build -p ios --profile development             # iPhone: the device must first be registered (eas device:create)
eas build -p android --profile development         # .apk
npx expo start --dev-client
```

### Demo build on an iPhone with a free Apple ID

To show Uzu from your own iPhone, without EAS or a paid developer account, with the hosted demo API (ADR 0043; set up in `docs/hosted-demo.md`). Local Release build, signed by Xcode with a personal team.

1. In `.env` (see `.env.example`):

   ```sh
   EXPO_PUBLIC_API_URL=https://<service>.onrender.com
   EXPO_PUBLIC_DEMO_MODE=true
   UZU_FREE_SIGNING=true
   # Only if Xcode refuses the bundle identifier for the personal team:
   # UZU_IOS_BUNDLE_IDENTIFIER=com.victorsauter.uzudemo
   ```

2. Generate the native project (the `ios/` folder is ignored by git): `npx expo prebuild --clean -p ios`.
3. Open `ios/*.xcworkspace` in Xcode, **Signing & Capabilities** tab of the app target, check « Automatically manage signing » and choose your personal team (« Name (Personal Team) »), after signing in with your Apple ID in Xcode > Settings > Accounts. If the bundle identifier is refused, use `UZU_IOS_BUNDLE_IDENTIFIER` and redo step 2.
4. With the iPhone plugged in and unlocked: `npx expo run:ios --device --configuration Release`, then choose the iPhone.
5. On the iPhone, at first launch: enable **Developer Mode** (Settings > Privacy & Security > Developer Mode, restart required), then trust the developer (Settings > General > VPN & Device Management > your Apple ID > Trust).

**Expiration.** With a free Apple ID, the app stops opening after 7 days: running the same command again (step 4) with the iPhone plugged in reinstalls it for 7 days, device data kept; redoing `prebuild` is only useful if the configuration changes.

**Limits.** No Apple sign-in (the button is hidden), no push notifications (entitlements that the free Apple ID cannot sign); Google sign-in depends on the configured OAuth credentials. You sign in with « Se connecter comme… » (sign in as…). The number of apps installed with a free Apple ID is limited by Apple.

_Not verified here (no iPhone or Xcode used): the exact names of Xcode and iOS menus, the 7-day duration and the limits of the free Apple ID come from Apple and may change. The Expo documentation confirms `prebuild --clean` and `run:ios --device --configuration Release`, but not the signing or Developer Mode._

### If the app had to be renamed again

The renaming to Uzu (ADR 0041) followed this path; it cannot be redone after the first submission to a store. Everything starts from `APP` at the top of `app.config.ts` (display name, slug, link scheme, bundle and package identifiers); the permission texts reuse it. The scheme is also written in `src/lib/appLinks.ts` (`APP_URL_SCHEME`, read by `src/notifications/routing.ts`), which a test in `appConfig.test.ts` keeps equal to `APP.urlScheme`, and in the API (notification links). Then, by hand: the API's `Auth__Apple__Audiences__0`, the Google OAuth clients (bundle identifier and package name), the Android app of the Firebase project (package name), the Maps key restriction (package name), the EAS project (slug), `fr.app.name` and the texts of `src/strings/` that mention the name, and the `uzu.*` storage keys.

## Scripts

| Command                                   | Role                                                         |
| ----------------------------------------- | ------------------------------------------------------------ |
| `npm run typecheck`                       | Type checking (`tsc --noEmit`)                               |
| `npm run lint`                            | ESLint (Expo configuration, `eslint-config-prettier`)        |
| `npm run format` / `npm run format:check` | Prettier: fix / check                                        |
| `npm test`                                | Jest tests (`jest-expo`, React Native Testing Library 14)    |
| `npm run api:generate`                    | Regenerates `src/api/schema.d.ts` from `../api/openapi.json` |
| `npm run brand:export`                    | Re-exports the icons and the splash screen from the logo     |

CI (`.github/workflows/mobile.yml`) runs `npm ci`, then types, lint, format and tests.

**Test environment.** Jest always runs in `TZ=Europe/Paris` (`jest.global-setup.js`), whatever the machine's time zone: the date tests cover the switches to summer time (29 March 2026) and winter time (25 October 2026). TanStack Query's garbage-collection timers (`gcTime`, 5 min) no longer hold the process (`jest.setup.ts`, `timeoutManager`): without this, Jest reported « A worker process has failed to exit gracefully ». A test that starts a real long timer must clean it up.

## Regenerate the API client

```sh
npm run api:generate
npm run typecheck
```

The script reads `../api/openapi.json` and fails with a clear message if it does not exist. `src/api/schema.d.ts` is generated from `api/openapi.json`. After an API change, restart it before testing the app (`dotnet run` does not reload the code); the full procedure is in the [root README](../README.md#change-an-api-endpoint). Each time `api/openapi.json` changes, regenerate and commit `schema.d.ts` in the same pull request.

## Structure

```text
mobile/
├── app.config.ts          name, identifiers, uzu:// scheme, permission texts, distribution safeguard
├── eas.json               EAS build profiles (development, preview, production) and submission
├── scripts/generate-api.mjs
└── src/
    ├── app/               screens (Expo Router) — only routes and layouts
    │   ├── _layout.tsx    providers + authentication guard + `ErrorBoundary` (error screen in French, « Réessayer »)
    │   ├── +not-found.tsx unknown address (`uzu://nimporte`): screen in French, back to home
    │   ├── +native-intent.ts received links: an invitation link is kept pending until sign-in
    │   ├── (auth)/        screens available when signed out (sign-in)
    │   ├── (legal)/       terms of use and privacy, without a guard (ADR 0025)
    │   └── (app)/         stack: (tabs)/ (Balades, Fil `feed`, Mes balades `mine`, Profil) and pushed screens
    │       ├── edit-profile, home-area, carer-profile, friends, users/[id], dogs/new, dogs/[id]/{index,edit,invite}, invitation/[token]
    │       ├── walks/new, walks/[id]/{index,edit,messages}, notifications
    │       ├── souvenirs/new, souvenirs/[id]
    │       ├── organizations/{index,new}, organizations/[id]/{index,edit,members}
    │       └── blocked, report, delete-account
    ├── api/               typed client, errors, cache, photos, enumerations, hooks (profile and carer profile, home area, dogs, walks, organizations, blocks, friends, souvenirs, reports, account)
    ├── notifications/     push notifications: conditional loading, device registration, links, listening
    ├── auth/              session (secure store, SessionProvider, useSession), signIn, providers/ (Apple, Google)
    ├── components/        base components (Screen, Text, Button, TextField…)
    ├── discover/          the two views of the Balades tab (panel, list), their preference and the profile setting
    ├── theme/             light and dark colors (« Uzu » palette), spacing, radii, typography
    ├── strings/           all the French texts (fr.ts)
    ├── lib/               configuration, providers, age, dates, geography, location, form validation, photo picker
    ├── devtools/          development tools (demo data), loaded only if config.devLogin is true
    └── test/              test utilities (no tests here)
```

Tests live in `__tests__/` folders next to the tested code, never in `src/app/` (every file in `src/app/` is a route).

## Conventions

### Add a screen

1. Create the file in `src/app/(app)/` (signed in; a detail or form screen goes there, a tab in `(app)/(tabs)/`, see [ADR 0017](../docs/adr/0017-screens-stacked-above-tabs.md)) or `src/app/(auth)/` (signed out). Example: `src/app/(app)/walks/[id].tsx` gives `/walks/123` and `uzu://walks/123`.
2. Wrap it in `<Screen>`; `scroll={false}` for a list (`FlatList`) or a centered state, `edges={['top', 'left', 'right']}` in a tab.
3. For states: `<LoadingState />`, `<ErrorState error={error} onRetry={refetch} />`, `<EmptyState title=… />`.
4. Use `Text`, `Button`, `TextField`, `Card`, `ListItem`, `Avatar`, `ChoiceGroup` and the tokens of `useTheme()`; no hard-coded color or size.
5. Add a rendering or behavior test in a `__tests__/` outside `src/app/`.

### Colors (« Uzu » palette)

The palette is that of a Jack Russell's coat (see [ADR 0030](../docs/adr/0030-uzu-visual-identity.md)); the values live in `src/theme/tokens.ts`, in light and dark:

- **off-white background** (`background`, `surface`) and **warm black** for text (`text`);
- **tawny** (`primary`) for action: primary buttons, « + », active filter pill, active tab, links, walk pins;
- **sand** for soft tints: selected background (`primarySoft`), information pills and banners (`infoSoft`), hairlines (`border`);
- **professionals' walks** in `pro`: warm black in light, off-white in dark (« Pro » badge, detail border, pin), always with the « Pro » label;
- the danger red stays a red, brick, matched to the palette.

The map pins are drawn by the app (`WalkPin` in `WalksMap.tsx`): a circle with a paw, bigger when the walk is selected; native pins do not accept a glyph. Untinted glass carries a light tint of the background (`glassTint`), and the panel a veil of the background (`PANEL_VEIL`), to lean toward off-white rather than toward the green of Apple Maps, which cannot be recolored. Text/background pairs are checked in `src/theme/__tests__/theme.test.ts` (4.5:1 for text, 3:1 for icons that carry meaning): a newly used pair is added there.

### Logo, icons and splash screen

The logo is the head of the product owner's Jack Russell, drawn in flat colors from a photo (see [ADR 0044](../docs/adr/0044-uzu-logo-and-icon.md)). Its vector source is `assets/brand/uzu-head.svg`; all the images are derived from it by `npm run brand:export` (`scripts/export-brand-assets.mjs`, rendered by `@resvg/resvg-js`), which writes them in `assets/`:

| File                          | Content                                                                                    |
| ----------------------------- | ------------------------------------------------------------------------------------------ |
| `icon.png`                    | iOS icon: 1024 px, solid sand background, **no alpha channel** (App Store requirement)     |
| `android-icon-foreground.png` | Foreground of the adaptive icon, transparent, head inside the 66 dp safe circle out of 108 |
| `android-icon-monochrome.png` | Android 13 themed icon: white silhouette, eyes, nose and mouth cut out                     |
| `splash-icon.png`             | Splash screen: sand disc with the head, readable on both the light and the dark background |
| `favicon.png`                 | 48 px (web is not a shipped platform, the configuration asks for it anyway)                |

The adaptive icon's background is the color `BRAND.iconBackground` (sand, equal to the `infoSoft` token). The script refuses to write an image that breaks the rules: a transparent pixel in the iOS icon, drawing outside the visible circle on Android (foreground, monochrome, and the central two thirds of the splash image, the only part shown by Android 12+). To change the logo: edit the SVG (keep the identifiers `ears`, `head`, `markings`, `features`, used for the silhouette), run `npm run brand:export`, then `npm test` (`appConfig.test.ts` checks the size and transparency of each image); commit the SVG and the PNGs together. `notification-icon.png` is not part of this: white silhouette on a transparent background, tinted by Android with the primary color.

### Add a text

Every displayed text goes in `src/strings/fr.ts`, organized by screen or feature, then is used with `t.section.key`. Variables are written `{nom}` and filled with `format(t.profile.greeting, { name })`. Enumerations are displayed with `enumLabel('DogSize', value)`. A new API error code is added in `t.errors` under its exact name (`walk.full`).

### Add an API call

```ts
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, unwrap } from '@/api/client';

export function useMyDogs() {
  return useQuery({
    queryKey: ['me', 'dogs'],
    queryFn: () => unwrap(api.GET('/api/v1/me/dogs')),
  });
}

export function useCreateDog() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: CreateDogRequest) => unwrap(api.POST('/api/v1/dogs', { body })),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['me', 'dogs'] }),
  });
}
```

- Always go through `api` (token, renewal and replay are automatic) and `unwrap()` (failure → `ApiError` with a French message in `error.message`, the code in `error.code`, field errors in `error.fieldErrors`).
- Types come from `schema.d.ts` (`components['schemas']['…']`); do not copy a model by hand.
- Query keys start with the resource (`['me', …]`, `['walks', id]`).
- A mutation **must not wait** for the reload of the lists it makes stale: `onSuccess` calls `walksChanged()`, `organizationsChanged()` or `invalidateDogs()`, which start the invalidations without waiting for them (otherwise, on a slow network, the button spins although the write succeeded). What changes the content of a walk (profile, dog, organization) goes through these same functions: walks and organization pages update.
- Photos (`photoUrl`, relative paths) are displayed with `Avatar` or `photoUri(photoUrl)`.

### Walks (lot 2)

- **« Balades » tab** (`(tabs)/index.tsx`, two views, see below): map (`WalksMap`) and list (`WalkCard`) of the same walks, period and size filters. When the search reaches its cap (100 results, `isSearchCapped()`), the header says the list is partial (« 100 balades affichées : zoome pour affiner ») instead of announcing 100 walks as a total, and after an error it says « Impossible de charger les balades », never « Aucune balade ». The search follows the visible area: `searchParamsFor(region, filtres)` (`src/api/walks.ts`) computes center, radius (capped at 100 km) and end of period; the request goes out 400 ms after the last move and keeps the previous results while loading (« Recherche… » indicator after 300 ms only).
- **Detail** `walks/[id]`: everything about the walk, registration of my dogs (`WalkRegistrationPanel`), and the « Participants » section in a single card (`ParticipantsCard`): places gauge, for the organizer the requests to approve (round ✓ and ✕ buttons), then one row per dog (`ParticipantRow`: the dog's photo with the small photo of its owner, « owner · size », « Toi » on one's own dog; tapping the row opens the dog). The organizer removes a dog (with confirmation) through the row's « … » menu (`ActionMenu`: view the dog, view the owner, remove), by swiping the row left (`ReanimatedSwipeable`) or through the « Retirer » action for screen readers. The detail also allows editing and cancelling.
- **Meeting point marker**: a new walk is only valid if the person has tapped the map or moved the marker (even when the position is known: the organizer's address is not published by default); without location permission, a warning says so, with « Ouvrir les réglages ». When editing, the saved point counts as placed (`pinPlaced`).
- **Form** `walks/new`, `walks/[id]/edit`: `WalkForm` (validation `validateWalk` in `src/lib/forms.ts`, meeting point on `MeetingPointPicker`). The conflicts `walk.capacity_below_registered` and `walk.size_in_use` are shown on their field (`walkSubmitErrors`).
- **« Mes balades »**: `GET /me/walks` with `role` (`Organizer`, `Participant`) and `when` (`Upcoming`, `Past`), in PascalCase.
- **Consistency**: every write on a walk goes through `walksChanged()`, which updates the detail from the response and invalidates `['walks']`, `['me', 'walks']` and `['organizations']` (an organization's page lists its upcoming walks), without waiting for the reloads.
- **Dates**: `src/lib/dates.ts` (`formatWalkStart` → « Demain à 09:30 », `formatDuration` → « 1 h 30 »), in French and in the device's time zone (product choice to be confirmed: a walk's time is displayed in the time zone of the person looking at it, not that of the place). Plurals: `plural(t.discover.resultCount, n)`.
- **Fields of later lots** (`isProfessional`, `organization`, `hasBlockedParticipant`) are already displayed by `WalkCard` and the detail (« Pro » badge and border in the `pro` color, organization name, discreet warning).

### « Balades » tab: two views to choose from

The tab has two views, chosen by each person in the profile, under **Réglages › Affichage des balades** (two cards with a small illustration: « Carte et panneau » and « Liste »). **« Carte et panneau » is the default view.** The choice applies immediately to the tab and is remembered on the device (`expo-secure-store`, key `uzu.discoverLayout`); an unknown value (or the old « current ») gives the panel again. It does not depend on `EXPO_PUBLIC_DEV_LOGIN`.

- The code lives in `src/discover/`: `shared.tsx` (filter state shared by the two views, list header and row of pills, floating controls on the map, search that follows the map, refresh, floating buttons), `PanelLayout.tsx`, `ListLayout.tsx`, `layoutPreference.ts` (the preference) and `LayoutSetting.tsx` (the profile setting). The route `(tabs)/index.tsx` chooses the view and keeps the filters.
- **Observable preference**: `layoutPreference.ts` is a small store (`useSyncExternalStore`) read once from secure storage, then shared by the tab and the setting. `useDiscoverLayout()` returns `{ layout, setLayout }`; `layout` is `null` while reading (a few milliseconds), the tab then shows nothing rather than the wrong view.
- **Filters, common to both views**: a row of menu pills under the title and « Créer » (`FilterBar`, component `MenuPill`): period (« 7 jours », default; Aujourd'hui, 7 jours, Toutes les dates), size (« Taille », then the chosen value: Petit, Moyen, Grand) and, **only in the list**, distance (« 10 km »; 5, 10, 25 km: the full-screen map follows its visible area). Each pill is a capsule of the floating material (`Material`); a pill whose value differs from the default is tinted with the primary color, in bold, and shows the chosen value (not only a color). Tapping a pill opens its menu **below it**: on iOS, the real system menu (SwiftUI `Menu`, `@expo/ui`, included in Expo Go, see `src/components/nativeMenu.ts`); elsewhere (Android, web, tests), the app's menu (`AnchoredMenu`, shared with `ActionMenu`, the « … » menu of participant rows): it grows from the pill with a short spring, on a translucent material, checkmark on the current choice, thin separators, no gray veil (a transparent background catches the outside tap to close), repositioned so it never leaves the screen (`placeMenu`), also closed by Android's back button. A choice applies right away and closes the menu. Accessibility: the pill is a « Taille, Petit » button (expanded state), the menu names its items and checks the choice. The filters live in the tab's screen (`useDiscoverFilterState`): they stay the same when the view is changed in the profile, for the whole session.
- **« Ma position » button**: round capsule of the floating material, the size of the pills, at the bottom right of the map (panel and full-screen map of the List view), which recenters the map on the user's position; in the panel, it continuously follows the top edge of the panel during the drag (`animatedPosition` of `@gorhom/bottom-sheet`), without going above the pills, and fades out at the top position (the glass « dematerializes » instead of lowering its opacity, which glass does not support). It is not shown when the position is refused or unavailable (a sentence already explains it under the filters).
- **« Carte et panneau »**: the map fills the whole screen, up to the top, with no band: only capsules float on it (`MapTopControls`): the pills on the left and « Créer » on the right (round « + » button, glass tinted with the primary color, label « Créer une balade »). The « Balades » title is no longer displayed (the tab says it) but stays a header for screen readers. The panel stops, at the top position, below the pills (`topInset`). **Map margin**: the bottom of `mapPadding` follows the panel's resting position (low or middle; the top one keeps the middle one, the logo is then covered), so that the « Plans » logo and « Légal » stay just above the panel; it follows the target position (`onAnimate`), not each frame of a drag. On iOS, this margin only moves these elements (verified: the map does not move, no search is restarted); the searched area is the whole map, panel included, so « N balades dans cette zone » does not change when the panel moves. On Android, Google Maps would recenter the camera at each change: the margin stays that of the middle position there. The panel is on the same material as the capsules at the low and middle positions, and becomes opaque as it rises toward the top position (like iOS sheets), the detail cards staying on their background. It has three heights (`@gorhom/bottom-sheet`); its header fits on one line: « N balades dans cette zone » on the left (the list follows the map's visible area), a chevron and the « Actualiser les balades » button on the right. The header is a button: « Voir la liste » → « Agrandir la liste » → « Voir la carte ». A tapped pin brings the walk to the top of the panel, highlighted. No « pull to refresh » (the gesture would be used to lower the panel).
- **« Liste »**: full-screen list, which scrolls under the status bar (a translucent material appears there as soon as the list scrolls), same pills plus distance (10 km by default), search around the position (or the default center, with a sentence), sorted by date (`searchParamsAround`). « Créer » there is the same round button, next to the title. The « Carte » button (tinted capsule) opens a full-screen map where the same pills float, with no band (without the distance, search on the visible area); a tapped pin shows the walk at the bottom (« Fermer », or tap the walk to open it); « Liste » goes back, filters, scrolling and last map area kept. Pull to refresh is kept there.
- **Refresh on returning to the tab**: both views restart the search when the tab regains focus (`useRefetchOnFocusIfStale`, `src/lib/hooks.ts`), but not at first display nor if the data is less than 30 seconds old.
- **Setup**: `react-native-gesture-handler`, `react-native-reanimated` and `react-native-worklets` (Expo SDK 58 versions, `npx expo install`) and `@gorhom/bottom-sheet`; `GestureHandlerRootView` wraps the app (`AppProviders`). The worklets Babel plugin is added by `babel-preset-expo`, with no configuration. In tests, `jest.setup.ts` loads the gesture-handler mocks and replaces the panel with a view whose `snapToIndex` calls `onChange`; tests that change view call `resetDiscoverLayout()` to forget the choice kept in memory.
- **Native finish**: the motion, shadow and material tokens are in the theme (`motion`, `shadows`, `material`, colors `materialTint`, `materialFallback`, `glassTint`, `glassEdge`, `separator`, capsule height `controlHeight`, 44 pt inside a 48 touch area). `PressableScale` slightly shrinks a pressed control with a spring (pills, buttons, walk cards, floating buttons); `haptics` (`src/lib/haptics.ts`, `expo-haptics`) gives a light feedback on a menu choice, on a panel height change and on a tapped pin; `Material` is the only surface of the floating layer (pills, buttons, cards and messages on the map, panel, menus, list status bar): on iOS 26 and later, the system's liquid glass (`GlassView` of `expo-glass-effect`, included in Expo Go, after `isLiquidGlassAvailable()` and `isGlassEffectAPIAvailable()`), tinted with the primary color for the main action and active pills (`tinted`); on an older iOS, the blur of `expo-blur` under a light tint, with a light hairline and a soft shadow; on Android and web, an almost opaque theme background. Bars (`variant="bar"`) stay on the blur, like iOS bars. With « Reduce Transparency » (iOS), all surfaces become opaque. To make a glass capsule disappear, change its style (`hidden`), never its opacity or that of a parent. With « Reduce Motion », controls no longer shrink, the menu appears with a fade and the panel follows the system setting. In tests, Reanimated runs on its JavaScript implementation (`resolver` of `jest.config.js`), the native menu is replaced by the app's, `expo-haptics`, `expo-blur` and `expo-glass-effect` are mocked (`jest.setup.ts`; glass is unavailable there, except in `Material.test.tsx`), and the mocked map exposes its `mapPadding`.

### Walk feed, repetition and notifications (lot 3)

- **Feed** `walks/[id]/messages`: visible to the organizer and to owners of accepted dogs (`canUseThread`, `src/lib/thread.ts`); others see, on the detail, a sentence explaining why the button is absent. `useWalkMessages` (`src/api/messages.ts`) loads the latest page (key `['walks', id, 'messages']`, so refreshed by `walksChanged`), reloads it on focus, by pull to refresh and every 15 s while the screen is in the foreground, and adds older pages with `before=<id of the first message>`. **The feed cache is cumulative**: each read is merged (without duplicates, by date) into what it contains at the time of the response, so a message already received never disappears; if more than one page arrived between two reads, the intermediate pages are read again. Sending cancels reads in progress before writing to the cache. `useSendMessage` sends optimistically: the text appears immediately (« Envoi… »), then becomes the real message, or « Message non envoyé » with « Réessayer » / « Supprimer ». Cancelled walk: read-only with a banner.
- **Notifications** (`src/notifications/`, see [ADR 0022](../docs/adr/0022-mobile-push-notifications.md)): `expo-notifications` is loaded only if `EXPO_PUBLIC_EAS_PROJECT_ID` is defined; otherwise everything is inactive, without a message. `offerNotifications()` explains then asks for permission (only once, after a registration or a walk creation); `registerDevice()` / `unregisterDevice()` handle `PUT` and `DELETE /me/devices` (signing out deletes the device before erasing the session); `targetForNotification()` follows only `uzu://walks/<id>` (the feed for `message_posted`, otherwise the detail); `NotificationsEffects` (in the root layout) listens to notifications and to push token renewal (`addPushTokenListener`: the device is re-registered, the old token removed). A tap received while the session is being read waits for sign-in; as soon as the person is signed out, a remembered tap is forgotten and those that arrive are ignored (they may come from another account). Tests enable the feature with `config.easProjectId = '…'`; `expo-notifications` is mocked there (`jest.setup.ts`: `__tap(data)`, `__receive(data)`, `__state`).
- **Notifications received, on a device**: a development build and an EAS project are needed (`eas init`, then `EXPO_PUBLIC_EAS_PROJECT_ID`); neither Expo Go nor the simulator without a project can get a token. On Android, Expo Go no longer handles push notifications since SDK 53.
- **Settings**: `notifications` screen (« Profil » tab), four switches linked to `/me/notification-preferences` (`useUpdateNotificationPreferences(change)`, immediate saving, rollback on failure; sends are made one after the other, each carrying the cache values in turn) and the state of the phone's permission.
- **Repetition**: `repeatWeekly` in `WalkForm` (creation only, option `allowRepeat`), « Chaque semaine » badge (`repeatsWeekly`) on `WalkCard` and the detail, « Arrêter la répétition » (`useStopSeries`) for the organizer.
- `SwitchRow` (switch with description) is the component to reuse for any setting.

### Organizations, blocking, reporting, account (lot 4)

- **Screen order.** The `Stack.Screen` / `Tabs.Screen` of a layout are declared in Expo Router's sort order (`index` and groups, static routes by name length, dynamic routes); otherwise launching shows in development a « ROUTE_NAMES_CHANGED … not handled by any navigator » error. A test (`navigation-order.test.ts`) checks it; see [ADR 0026](../docs/adr/0026-screen-declaration-order.md). The « Mes balades » tab is therefore `mine`.
- **Organizations**: « Profil » tab (my organizations, « Trouver », « Créer »), `organizations/` (search at 400 ms, creation, detail, editing), `organizations/[id]/members` (owner and educators; role change reserved to the owner). Hooks in `src/api/organizations.ts`; every write calls `organizationsChanged()` (list, detail, members). `organizingOrganizations()` gives the organizations for which I can organize (approved, accepted membership, owner or educator): `WalkForm` then shows « Organiser pour » (creation only, `organizationId`).
- **Professional walk**: the organization's name opens its page; a `walk.members_only` refusal at registration shows a card with « Voir l'organisation » (`WalkRegistrationPanel`).
- **Deleted organizer**: `organizer` can be `null` (« Compte supprimé », without a link) in `WalkCard` and the detail.
- **Shared dogs and invitations** (ADR 0042): a dog has several owners (`members`, `isDogOwner()` and the « avec … » sentences in `src/lib/dogMembers.ts`). On `dogs/[id]`, an owner sees « Ajouter un humain » (modal sheet `dogs/[id]/invite`: choice of role, only « Propriétaire » is active, then creation of the invitation and native share sheet with `uzu://invitation/<token>`; the link is created once, sharing again reuses it), pending invitations (« Annuler l'invitation ») and, depending on the number of owners, « Supprimer » (last owner) or « Ne plus m'occuper de … ». The `invitation/[token]` screen (deep link `uzu://invitation/<token>`) shows who invites, the role and the expiry, then « Accepter » or « Plus tard »; it explains refusals (`invitation.not_found`, `invitation.already_used`, `invitation.expired`, `dog.already_owner`, `dog.limit_reached`). Hooks in `src/api/dogs.ts`. The link also works for a person who is not signed in yet (see « Invitation link before sign-in » below). In `WalkRegistrationPanel`, a dog already registered by another owner (`myDogsRegistrations`) cannot be selected (« Déjà inscrit par … ») and its registration, cancellable by any owner, appears in « Mes inscriptions » with « par … ». To test a link locally, signed in: `xcrun simctl openurl booted "uzu://invitation/<token>"` (Android: `adb shell am start -a android.intent.action.VIEW -d "uzu://invitation/<token>"`); the token is in the `token` field of the response of `POST /api/v1/dogs/{id}/invitations` (see `api/README.md`), or at the end of the link shared from the app.
- **Blocking**: « Bloquer » / « Débloquer » on `users/[id]` (confirmation explaining the effect), `blocked` list, and `src/api/blocks.ts`, which also refreshes walks (`walksChanged`) for the « Participant bloqué » badge (card and detail, with an explanatory sentence).
- **Reporting**: a single `report?kind=message|user|dog|walk&id=…&name=…` screen (`reportHref()` in `src/lib/report.ts`), opened from a profile, a dog and a walk that are not mine, and, for a message, from a long press in a walk thread (see « Approximate area, reporting a message, hidden profile » below).
- **Settings and account**: the « Profil » tab arranges « Mes chiens », the organizations, « Réglages » (notifications, blocked people, legal texts, deletion) then « Se déconnecter ». `delete-account` asks to type `SUPPRIMER`, calls `DELETE /me`, then `endSession()` (session erased on the device only: neither sign-out nor device removal, the server took care of it) and the sign-in screen shows a sentence (`setSignInNotice`). A `Suspended` account sees a banner in the profile.
- **Legal texts**: `src/strings/legal.ts`, displayed by `LegalDocument` in `(legal)/terms` and `(legal)/privacy` (accessible signed in or not, ADR 0025), with the banner « Version provisoire — à faire valider avant la publication » (provisional version, to be validated before publication) and `[…]` passages to complete (publisher, address, contact, applicable law, retention period of reports).
- **Notifications**: `registration_cancelled_by_owner` (another owner cancelled my dog's registration) opens the walk's detail; `membership_requested` opens the members screen, `membership_accepted` and `organization_approved` the organization's detail; only `uzu://organizations/<id>` is followed, and the type must match the kind of link.
- **Refresh on return**: `useRefetchOnFocus()` (`src/lib/hooks.ts`) re-reads the profile, the organizations and the members when the screen regains focus (for example after approval by the team).
- **Administration**: no screen (ADR 0020), to be done with `curl` (see `api/README.md`, « Acting as an administrator locally »).

### Approximate area, reporting a message, hidden profile (V2, task 39)

- **« Ma zone »** (`src/app/(app)/home-area.tsx`, entry at the top of « Réglages » in the « Profil » tab; [ADR 0047](../docs/adr/0047-approximate-area-for-individuals.md)). Without an area the screen shows the form: the map of `MeetingPointPicker` (with its own texts), a « Commune » field and « Enregistrer ma zone ». With one it shows only what the server answered: `HomeAreaMap` draws a `Circle` of `radiusMeters` around the cell centre (`GET /me` → `homeArea`), the label, « Modifier ma zone » and « Supprimer ma zone » (after a confirmation, `DELETE /me/home-area`). A short text explains what is stored and shown.
- **Privacy of the position.** The phone sends a position only in `PUT /me/home-area` (`useSetHomeArea()`, `src/api/homeArea.ts`), when the person taps « Enregistrer ma zone ». The pin is a `useState` of the form and disappears with it; what the profile cache and the session (`updateUser`) keep is the answer (`HomeAreaResponse`: label, cell centre, radius), never the point sent. The app does not write the position anywhere, does not log it and does not show it as text; the screens and the stored session are checked in `src/__tests__/home-area.test.tsx`.
- **Starting point.** The pin starts on the saved cell centre, else on the phone's position (`useUserLocation()`), else on the default centre; in the last case nothing is chosen until the person touches the map (« Place le repère sur la carte. »). A refused or unavailable location only adds a sentence: the map stays usable.
- **Label.** `reverseGeocode()` (`src/lib/reverseGeocode.ts`) asks the phone's own geocoder (`expo-location` `reverseGeocodeAsync`, no third-party service) for the commune of the point (city, else sub-region, district, region; 6 s at most) each time the pin moves, and fills the field **unless the person already typed their own**. When it finds nothing, fails or is unavailable, the hint says so and the person types the label (2 to 80 characters, checked by `validateHomeArea()`).
- **Reporting a message.** A long press on someone else's message in a walk thread (`MessageBubble` `onReport`; also the « Signaler » accessibility action) opens a menu « Signaler » / « Annuler », then `report?kind=message&id=<message id>&name=<author>`. The request carries `contentKind: 'Message'` and `contentId` instead of a person, dog or walk target (`reportTarget()` in `src/lib/report.ts`). A message gets the four content categories (« Contenu inapproprié », « Spam », « Harcèlement », « Atteinte à la vie privée »); a person, a dog or a walk keep the four incident categories (`reportTypesFor()`). `report.duplicate`, `report.self` and `conversation.not_found` have their French message. Text of someone else's message is no longer selectable (the selection gesture would take the long press).
- **Removed and hidden messages.** `MessageResponse.removed` shows « Message retiré », `hidden` (author hidden by a block) shows « Message masqué », both a grey placeholder with no author, no avatar and no menu; when both are true the removed label wins. The API sends neither text nor author in these cases.
- **Hidden profile.** `GET /users/{id}` answers 404 `user.not_found` for a person hidden by a block in either direction, like an unknown account: `users/[id]` shows the same « Ce profil n’est pas disponible » state for both and never mentions a block.
- **Notifications.** `content_removed` is a known type with no link; `report_created` carries `uzu://admin/reports/{id}` but the moderation screen is a later task, so the link is not followed and a tap does nothing. An unknown route (`/admin/reports/<id>`) shows the French « not found » screen.

### Rich human profile and carer profile (V2, task 42)

- **Public profile** (`src/app/(app)/users/[id].tsx`), from top to bottom: `ProfileHeader` (cover, avatar overlapping it, name, commune = `homeAreaLabel` and never a point, « Membre depuis novembre 2026 » from `memberSince` read as a calendar date by `formatMonthYear()`, the « Actif récemment » chip when `activeRecently`), `ProfileStats` (walks done and walk buddies, singular for 0 and 1), « À propos » (bio and the interests as `TagList` chips, French labels from `t.enums.InterestTag`), the dogs, then the « Garde » block (`CarerCard`) when the API sends `carerProfile` (it sends it only when the person exists as available and is not suspended). A member **without a dog** gets the « Garde » block instead of the empty dog list; with no carer block either, the usual « Aucun chien pour l’instant ». `CarerCard` only lists the facts that were filled in (care kinds, places, accepted sizes, housing, enclosed garden, other animals, usual days, a word); the days are always shown from Monday (`inEnumOrder()` in `src/api/enums.ts`: the API enumeration starts on Sunday). Reviews (task 52) are not shown, and nothing holds their place; friends and social proof are described in « Friends and social proof » below.
- **My profile tab** shows the same header (with the « Bonjour {name} ! » title), my figures (read from my own public profile, `GET /users/{me}`), my bio and interests, and a row « Je peux garder des chiens » that says whether the block is visible and opens `src/app/(app)/carer-profile.tsx`.
- **Edit my profile** (`edit-profile.tsx`) adds the interests (twelve chips, eight at most: a ninth is refused on the spot with a sentence instead of an API error), « Montrer quand je suis actif » (`showLastActive`) and a 1,000-character bio; `PATCH /me` always sends `displayName`, `bio`, `interestTags` and `showLastActive`.
- **« Je peux garder des chiens »** (`carer-profile.tsx`, `useCarerProfile()`, `useSaveCarerProfile()` = `PUT /me/carer-profile` which replaces the whole profile, `useDeleteCarerProfile()`): an « available » switch; once on, care kinds and sizes (required, checked by `validateCarerProfile()` and by the API), places, housing (a second touch clears it), enclosed garden, other animals (200), usual days, a word (500) and « Me montrer sur la carte ». That last switch is **off and disabled without an area**, with a « Ma zone » button that opens `home-area` ([ADR 0047](../docs/adr/0047-approximate-area-for-individuals.md)); the form never sends `showOnMap: true` without an area, whatever it remembers, and a server `carer.home_area_required` has its French message. Clearing the area re-reads the carer profile (the server turns the switch off). The lists are sent in enumeration order. « Supprimer ce bloc » (after a confirmation) shows only when a profile exists (`updatedAt` not null).
- **Not in this task**: the list of walk buddies (`GET /me/walk-buddies` has no screen yet), the galleries of photos (task 47).
- Tests: `src/__tests__/rich-profile.test.tsx`, `src/__tests__/carer-profile.test.tsx`; labels of every `InterestTag`, `Housing`, `CareKind`, `CarePlace` and `DayOfWeek` value and the French message of every API error code in `src/strings/__tests__/`. `publicUser()` and `carerProfile()` in `src/test/fixtures.ts` give a complete `PublicUserResponse` and `CarerProfileResponse`.

### Enriched dog page (V2, task 43)

- **Dog page** (`src/app/(app)/dogs/[id]/index.tsx`), from top to bottom: photo, name, breed, the `LegalCategoryBadge` and « avec Camille et Hugo » (unchanged: « Ses humains » still lists the humans, roles come with task 53); for a category 1 or 2 dog, a warning banner « Laisse et muselière obligatoires »; « Son caractère » (unchanged card: size, sociability, reactivity, leash habit, age); the « Il adore » card (`favoriteToy`, `favoriteTreat`, `favoriteTerrain`: **a line only when filled in** and trimmed, the whole card absent when the three are empty); `DogBuddies` (« Ses copains de balade », round pictures with the name and « 7 balades », `useDogBuddies()` = `GET /dogs/{id}/buddies`, 6 buddies by default and in the API's order; **the block is absent** when there is no buddy and also when the read fails, without an error; touching a buddy opens its dog page); `BirthdayBadge`; then the description, « Ses humains » and the actions. The « Photos » gallery and the « Souvenirs » of the dog come right after the description (see « Souvenirs, paws and comments »).
- **Birthday** (`nextBirthday()` and `nearBirthday()` in `src/lib/age.ts`): « near » is the birthday **today or within the next 7 days** (`BIRTHDAY_NEAR_DAYS`, the plan says « today, this week »): « C'est son anniversaire aujourd'hui ! », « Son anniversaire, c'est demain ! », « Son anniversaire est dans N jours », with the age reached. A dog born on **29 February** celebrates on the **28th** in the years without a 29 February (`birthdayIn()`), on the 29th otherwise. A dog under one year old, a future date or a missing date show nothing.
- **Legal category** (`DogLegalCategory`: `None`, `Category1`, `Category2`, French labels « Aucune », « Catégorie 1 », « Catégorie 2 »): optional. `LegalCategoryBadge` (« Catégorie 1 · muselière ») shows on the dog page, in `DogCard` and on the dog's line in the walk participants (`ParticipantRow`); the reminder sentence is `t.dog.legalReminder`. Nothing is shown for `None`.
- **Dog form** (`DogForm`): three « Il adore » fields (60 characters at most, `limits.dogFavorite`) and a « Catégorie légale » choice. **Edit** sends all four fields in `PATCH /dogs/{id}`: an emptied favourite goes as `null`, « Aucune » as `"None"` (never `null`). **Creation**: `POST /dogs` does not accept them, so `dogs/new` creates the dog, then sends a `PATCH` with only what was filled in (`toNewDogExtras()`, `useCompleteNewDog()`), and nothing when everything is empty; if that second request fails the dog exists, an alert says what is missing and the dog page opens, as for a failed photo.
- **Not in this task**: roles and `isPrimary` (task 53), souvenirs and gallery (task 47), the carers' reminder on care requests (a later task: only walks show it, through `ParticipantRow`).
- Tests: `src/__tests__/dog-profile.test.tsx` (« Il adore », buddies, reminder, birthday highlight, form), `src/lib/__tests__/age.test.ts` (birthdays, 29 February), `src/lib/__tests__/forms.test.ts`.

### Friends and social proof (V2, task 68)

- **Public profile** (`users/[id].tsx`), under the header: `FriendButton` (not on my own profile, not for someone I blocked), the row of figures (`ProfileStats`: walks done, walk buddies and **friends**, from `friendCount`, public) and `SocialProof` (« Ce qui vous relie », only on another member's profile: the API sends `socialProof: null` on mine). The friend count is a button that opens `friends?userId=…` **only when I may see the list** (my own profile, or a friend's: `friendshipState === 'Friend'`); for anyone else it is a plain figure.
- **`FriendButton`** follows `friendshipState` and is presentational (the screen owns the writes): `None` « Ajouter en ami » (a tap opens the optional message, 300 characters at most with a counter, then « Envoyer la demande »; the message is trimmed and **left out of the body when blank**), `RequestSent` « Demande envoyée » (a tap cancels it), `RequestReceived` « Accepter » / « Ignorer » (ignoring is silent: no dialog, and the state goes back to `None`, as the API counts an ignored request for the one who ignored it), `Friend` « Ami » (a tap asks « Retirer {nom} de tes amis ? » and only then calls `DELETE /friends/{userId}`). A refused write is explained under the button (`friend.already_requested`, `friend.pending_limit`…); what was typed is kept. After a send, the app takes the API answer (`RequestSent`) as it comes: an ignored request or one sent to someone who blocked me answers the same, and nothing in the app tries to tell them apart.
- **`SocialProof`**: stacked avatars and the first names of the friends in common (`{n} amis en commun`, `Léa, Sam, Jo et 2 autres`), `{n} balades ensemble`, and one `{ami} a marché avec {prénom}` line per friend of mine who walked with that person (up to three, then « et {n} autres amis ont aussi marché avec {prénom} »). With no link at all: « Vous n’avez pas encore marché ensemble. » and a sentence suggesting a walk (text only, no button).
- **« Mes amis »** (`src/app/(app)/friends.tsx`, entry from the Profil tab, whose row says « {n} demandes reçues » when requests wait, else « {n} amis »; the figure of my own profile opens it too): « Demandes reçues » (with the sender's message, « Accepter » / « Ignorer »), « Suggestions » (reason from `FriendSuggestionReason`, plus friends in common; « Ajouter » sends a request without message), « Tes amis ({count}) » and « Demandes envoyées » (« Annuler »). A section with nothing in it is not shown, except the friends. Ignoring is silent and the row leaves the list at once. With `userId` (another member), the same route shows only that member's friends; a non-friend gets 403 `friend.list_private` in French. The lists use the API's opaque cursor: « Voir plus » sends `next` back unchanged as `before` (`useInfiniteQuery`, `src/api/friends.ts`).
- **`src/api/friends.ts`**: `useFriends(userId?)`, `useFriendRequests(direction)`, `useFriendSuggestions()`, `useSendFriendRequest()`, `useAcceptFriendRequest()`, `useIgnoreFriendRequest()`, `useCancelFriendRequest()`, `useRemoveFriend()`. Every write updates the loaded profile and lists at once, then refreshes the friend lists and the public profiles (`friendsChanged()`, also called when a notification arrives).
- **Notifications**: `friend_request` (link `uzu://friends`) opens « Mes amis », `friend_accepted` (link `uzu://users/{id}`) opens that profile; as for the other links, the type must match the kind of link and the link must be exactly one of the app's. The new `social` preference (« Vie sociale ») has its switch on the notification settings screen.
- **Strings and enums**: block `t.friends`; `FriendshipState`, `FriendRequestDirection` and `FriendSuggestionReason` in `src/api/enums.ts` with their French labels; French messages for `friend.self`, `friend.already_requested`, `friend.already_friends`, `friend.pending_limit`, `friend.list_private` (`friend.not_found` existed).
- **Not in this task**: a message button (conversations arrive with task 57), hiding a suggestion (no such thing in V2), friend-only audiences (souvenirs, feed).
- Tests: `src/components/__tests__/FriendButton.test.tsx`, `src/__tests__/friend-profile.test.tsx`, `src/__tests__/friends.test.tsx`, `src/notifications/__tests__/notifications.test.tsx` (links and taps), `src/__tests__/notification-settings.test.tsx`. `publicUser()` in `src/test/fixtures.ts` now carries `friendCount`, `friendshipState`, `friendshipId` and `socialProof`.

### Souvenirs, paws and comments (V2, task 47)

- **Routes**: `souvenirs/new` (the composer) and `souvenirs/[id]` (the souvenir in full), declared in the `(app)` layout in Expo Router's sort order (`navigation-order.test.ts`). Notifications `souvenir_pawed`, `souvenir_commented` and `dog_tagged` (link `uzu://souvenirs/{id}`, payload `souvenirId`) open the souvenir: the link only goes with one of these three types, and a souvenir type never opens a walk, an organisation or a profile (`src/notifications/routing.ts`). Receiving one refreshes the souvenirs.
- **`SouvenirCard`**: author avatar and name (they open the profile), « Il y a 5 min » / « Hier » / the date (`formatRelative()` in `src/lib/dates.ts`), the linked walk (opens it), the photos (one large, two side by side, more in a grid of three columns: touching one opens the full-screen viewer), the text, one chip per tagged dog (opens its page), a « Amis seulement » badge for that audience, then the footer with `PawButton` and the comments count. Given `onOpen` (lists), the text and the comments count open the souvenir; without it (the souvenir's own screen) it is the detail. In the viewer, « Signaler » reports a photo of someone else's souvenir (`report?kind=photo`), and the author deletes one of their photos on the souvenir's own screen, except the last one (409 `souvenir.last_photo` in French otherwise).
- **`PawButton`**: the only reaction. A tap shows the paw and the new count at once (a local overlay, kept only while the server's numbers are the ones it was worked out from), then sends `PUT` or `DELETE /souvenirs/{id}/paw` (204, no body, idempotent). A refused request puts the old state back and says why under the button; while one is under way the button ignores taps, so the answers cannot cross. When it succeeds, every souvenir view except the galleries is read again (`useSetPaw()`).
- **Composer** (`souvenirs/new`): « Ajouter des photos » opens the library (`pickPhotos(limit)`, what is left of the 6); each photo is uploaded as a draft (`POST /photos`) one after the other as soon as it is chosen, with a spinner and « Envoi des photos : 2 sur 3 »; a failed one shows « Réessayer », and the cross removes any photo (an uploaded draft is deleted with `DELETE /photos/{id}`; one removed while it uploads is deleted when it arrives). Then the text (1,000 characters), « Chiens sur les photos » (`DogTagPicker`, my dogs, 10 at most), « Balade » (the 10 most recent walks I attended: organized, or a dog of mine accepted, not cancelled, started; `attendedWalks()` in `src/lib/souvenirs.ts`), « Qui peut le voir ? » (`AudiencePicker`: **« Tous les membres » by default**, or « Amis seulement ») and « Afficher dans le fil » (on by default). **« Publier » stays inactive** with no photo, while one uploads, or while one failed, and says which; it then sends `{ text, photoIds (in order), dogIds, walkId?, audience, showInFeed }` and replaces itself with the souvenir. The `walkId` and `dogId` parameters preselect the walk or the dog the person comes from. Drafts that are never published are left to the API, which deletes them after 24 h.
- **Where the composer opens from**: « + Souvenir » on my profile (Profil tab and my own `users/[id]`), on the page of a dog I am an owner of (the dog is then tagged), and « Partager un souvenir » on the page of a walk that has started, not cancelled, where I took part (`canShareSouvenirFromWalk()`: the organizer, or an accepted registration).
- **Souvenir screen** (`souvenirs/[id]`): the card; for the author, « Modifier le souvenir » (text, audience, « Afficher dans le fil » with `PATCH`, **the audience is editable after publishing**, effective at once) and « Supprimer le souvenir » (after a confirmation); « Chiens identifiés » with « Retirer » for the author and for an owner of the dog (`DELETE /souvenirs/{id}/dogs/{dogId}`); « Voir qui a mis une patte » (`GET /souvenirs/{id}/paws`, read only when asked); the comments; « Signaler » for someone else's souvenir (`report?kind=souvenir`). A souvenir that was deleted, removed or is hidden (404 `souvenir.not_found`) shows **« Ce souvenir n’est plus disponible »** with « Retour », and no « Réessayer »; any other failure offers « Réessayer ».
- **Comments**: the latest page first, shown oldest first, « Voir les commentaires précédents » sends `next` back as `before` (`useSouvenirComments()`, `commentsOldestFirst()`); « Publier » (1 to 500 characters, a counter near the limit) adds the comment at once and keeps what was typed when it is refused; the author of a comment and the author of the souvenir may delete it (`comment.forbidden` otherwise), anyone may report someone else's (`report?kind=comment`); a comment whose author deleted their account shows « Compte supprimé ».
- **Profiles and dog pages**: `GallerySection` (« Photos », the thumbnails of `GET /users/{id}/photos` or `/dogs/{id}/photos`, each opening its souvenir, « Voir plus de photos » with the cursor) then `SouvenirsSection` (« Souvenirs », the cards, « Voir plus de souvenirs »), on `users/[id]`, the Profil tab and `dogs/[id]`. A list the API refuses for good (404) leaves no trace; a transient failure offers « Réessayer »; an empty gallery is not shown.
- **Reports**: `souvenir`, `photo` and `comment` join `message` as content kinds of `src/lib/report.ts` (`contentKind` `Souvenir`, `Photo`, `Comment`), with the content categories.
- **`src/api/souvenirs.ts`**: `useSouvenir`, `useSouvenirs(owner)`, `useGallery(owner)`, `useSouvenirPaws`, `useSouvenirComments`, `useCreateSouvenir`, `useUpdateSouvenir`, `useDeleteSouvenir`, `useDeleteSouvenirPhoto`, `useUntagDog`, `useSetPaw`, `useCreateComment`, `useDeleteComment`. Every key sits under `['souvenirs']`; `souvenirsChanged()` refreshes all of it.
- **Strings and enums**: block `t.souvenir`; `SouvenirAudience` in `src/api/enums.ts` with its French labels; French messages for `souvenir.forbidden`, `souvenir.walk_not_attended`, `souvenir.last_photo`, `comment.forbidden`; `social` preference hint updated.
- **Not in this task**: the feed tab (task 48, below), the care journal and `careId` (task 55), a camera button in the composer (the library only), reordering photos after publishing.
- Tests: `src/__tests__/souvenirs.test.tsx` (composer, screen, comments, profiles, dog page, walk page), `src/components/__tests__/SouvenirCard.test.tsx` (card and paw), `src/lib/__tests__/souvenirs.test.ts`, `src/notifications/__tests__/notifications.test.tsx` (links and taps), `src/lib/__tests__/report.test.ts`, `src/lib/__tests__/dates.test.ts` (`formatRelative`). `souvenir()`, `comment()`, `photoFixture()` and `dogSummary()` are in `src/test/fixtures.ts`.

### Feed tab « Fil » (V2, task 48)

- **Tab**: `src/app/(app)/(tabs)/feed.tsx`, declared between `index` and `mine` in the tabs layout (icon `feed` in `Icon.tsx`, label `t.tabs.feed`). The tabs are now Balades, Fil, Mes balades, Profil; the other tabs keep their names until their own tasks (ADR 0055). `feed` and `mine` have the same length, so Expo Router keeps the input order of the route files (`sortRoutes` returns 0) and the files come in alphabetical order: `navigation-order.test.ts` checks `index, feed, mine, profile` (what the app does on a device was not run, see « Not in this task »). If a device ever reports `ROUTE_NAMES_CHANGED` for the tabs, ADR 0055 gives the fallback (`feed`, `agenda`, `messages`, `my-profile`).
- **Screen**: title « Fil », « + Souvenir » (opens `souvenirs/new`), the chips `FeedFilterChips` (« Autour de moi » = `Nearby`, « Mes amis » = `Friends`; **one lit at most, pressing the lit one again goes back to `All`**, so there is no « Tout » chip), then one `FlatList` of cards. Pull to refresh; the next page is read at the end of the list (`onEndReached`, cursor `next` sent back unchanged as `before`, `limit` 20); a failed next page says so and offers « Réessayer » under the cards already there; a failed first read shows `ErrorState` with « Réessayer ».
- **Position**: `useUserLocation()` like the walk search. The first read waits until the position is known or known to be missing (refusal, timeout), then sends `lat` and `lng` **together** (rounded to about 10 m, never shown, nothing kept apart from the in-memory request) or neither: the API then uses my area or its default point and the feed still answers.
- **Cards** (`src/components/FeedCard.tsx`, one variant per `kind`): `Souvenir` is the `SouvenirCard` of task 47 (paw, audience badge, photo viewer, reports, `onOpen` to the souvenir); `NewWalk` is « Nouvelle balade près de toi » with title, day and time, place (with the distance when the API gives it), the places left (or « Complet ») and « Voir la balade »; `NewDog` is « {Nom} vient d’arriver dans le coin » with size and commune and « Voir sa fiche »; `DogBirthday` is a soft highlighted card (`primarySoft`, like `BirthdayBadge`) that opens the dog. **A card of an unknown `kind`** (such as `CareRequest` before task 51) **or without the field of its kind is left out** by `feedItems()` (no hole, no crash); a page made only of such cards makes the screen read on.
- **Birthday age**: `DogSummaryResponse` carries no birth date, so the card reads the dog (`GET /dogs/{id}`, one request per birthday card, cached) and computes the age with `birthdayCardAge()` (`src/lib/age.ts`: the day of `occurredAt` read at noon, so a device in any time zone sees the date of Paris). « {Nom} a 4 ans aujourd’hui » when it is known, « C’est l’anniversaire de {Nom} aujourd’hui » otherwise. Likewise a `NewDog` card shows the size, not the breed (not in the summary).
- **Empty states**: « Le fil est encore calme » with « Publier un souvenir » and « Chercher une balade » (`EmptyState` got an optional `secondaryAction`); with « Mes amis » and nothing published, « Tes amis n’ont rien publié » with « Voir mes amis » (opens `friends`).
- **`src/api/feed.ts`**: `useFeed(filter, position, enabled)` (infinite query under the `['souvenirs']` root: `feedKeys.list(filter, withPosition)`, so a paw, a comment or a new souvenir refresh it through `souvenirsChanged()`), `feedItems()`, `isShowableFeedItem()`, `feedItemKey()`. Types `FeedItem`, `FeedPage`, `FeedFilter` in `src/api/types.ts`. Strings: block `t.feed`.
- **Not in this task**: the `CareRequest` card (task 51), other tab renamings (Agenda, Discussions, Carte), hiding a card, the feed setting « Afficher dans le fil » beyond what the composer has. Nothing was run in a simulator or on a device.
- Tests: `src/__tests__/feed.test.tsx` (cards, unknown kind, position or none, filters, pages, refresh, paw refresh, empty and error states, entries), `src/__tests__/navigation-order.test.ts` (tab order), `src/lib/__tests__/age.test.ts` (`birthdayCardAge`).

### Session

- `useSession()` gives `status` (`loading`, `signedOut`, `signedIn`), `user`, `setSession(response)`, `updateUser(user)` (after a profile edit: updates the session and its storage) and `signOut()`.
- After a sign-in call (`/auth/apple`, `/auth/google`, `/auth/dev`), call `setSession(response)`: the guard then shows the tabs.
- The session is kept in `expo-secure-store`. Before being erased at sign-out, `onBeforeSignOut` (3 s at most, failure ignored) removes the device from notifications. The data cache is emptied at sign-out. See [ADR 0033](../docs/adr/0033-session-end-and-network-timeouts.md) for what follows.
- **Renewal** (`src/api/authFetch.ts`): only one in flight, shared by requests; the session is closed only if `/auth/refresh` answers 401 (invalid or revoked token) or 403 `account.suspended`, or if the request replayed with the new token still answers 401. Any other response (network, timeout, 5xx, 429, 404, 408, 413…) is transient: the session is kept and the displayed error is the real one (« Trop de demandes… », « Impossible de joindre le serveur… »).
- **Session end explained**: an imposed end carries a reason (`endReason`: `expired` or `suspended`); `SessionProvider` turns it into a sentence on the sign-in screen (`t.auth.sessionExpired`, `t.auth.accountSuspended`) through `setSignInNotice`, as after an account deletion. A voluntary sign-out shows nothing.
- **Persistence** (`src/auth/sessionStore.ts`): the in-memory state is published right away, then storage operations are applied one by one in call order (a sign-out during the write of a renewal never brings the session back). A failed write is retried (3 attempts); if it still fails, the stored entry is erased so as never to present an old token at the next launch (which would revoke all sessions, ADR 0009), the session remaining in memory; a log says so in development. At sign-out, the revocation is always sent, even if the local erasure fails, and the state goes to « signed out ».
- **Timeouts**: 20 s per request (`DEFAULT_TIMEOUT_MS`), 60 s for a photo upload (`UPLOAD_TIMEOUT_MS`, any multipart request: `PUT …/photo`, `PUT /me/cover`, `POST /photos`), including `/auth/refresh` and `/auth/logout`, until the headers are received and combined with TanStack Query's cancellation. An exceeded timeout gives a network `ApiError` with `timedOut` and the message `t.errors.timeout`; an expired request is never retried (it has already waited 20 s), nor is a 429. If the session renewal fails while the token has already expired, the request is not sent: the renewal's failure is the response (otherwise, two 20 s timeouts followed each other against an unreachable API).

### Permissions

The iOS and Android texts (location, photos, camera) are in `app.config.ts`. The module that needs them (`expo-location`, `expo-image-picker`…) must reuse the same texts in its plugin options. The explanatory text before the notification permission request is `t.permissions.notifications`.

**Permission denied.** Wherever a denial is signaled (Balades tab, walk creation, photo picker for the camera, notifications screen), an « Ouvrir les réglages » button leads to the phone's settings (`openAppSettings()`, `src/lib/linking.ts`, which never throws). `useUserLocation()` re-reads the permission (without asking again) each time the app returns to the foreground while the position is missing. To open a map, `openMapsAt()` tries the native address then a Google Maps `https` address, and the detail warns if nothing opens.

### Photos, forms and screen tests

- Choosing a photo: `PhotoPicker` (photo library or camera, through `pickPhoto()` of `src/lib/photoPicker.ts`, which crops to a square, reduces to 1280 px and re-encodes to JPEG). Upload is done by `useUploadMyPhoto()` / `useUploadDogPhoto()` (multipart, field `file`). The file part is a `File` from `expo-file-system`: since SDK 58, the global `fetch` is that of `expo/fetch`, which refuses the `{ uri, name, type }` object specific to React Native (see `src/api/photoUpload.ts`). An error thrown inside the app (and not by the network) gives an `ApiError` of type `client`, never « Impossible de joindre le serveur ». The `photo.too_large` and `photo.unsupported_type` errors have their French message.
- **Cover, photo deletion and drafts (V2, task 38).**
  - `PhotoPicker` takes `variant="cover"` (wide 16:9 banner, crop ratio 16:9, its own « Choisir une couverture » / « Photographier une couverture » / « Supprimer la couverture » labels so that it can sit beside the avatar picker) and `onRemove`: when it is given and `photoUrl` is set, a « Supprimer la photo » button asks for a confirmation (`Alert`), then runs `onRemove`; a rejection is shown under the buttons. `DogForm` forwards it as `onRemovePhoto` (set on the edit screen only).
  - `edit-profile` has two pickers, « Photo de profil » and « Photo de couverture ». Chosen photos are uploaded on « Enregistrer », profile first, then avatar (`useUploadMyPhoto`), then cover (`useUploadMyCover`, `PUT /me/cover`); a failed cover keeps the form open with `t.profile.coverSaveFailed`. Deleting is immediate once confirmed.
  - `src/api/photos.ts`: `useUploadDraftPhoto` (`POST /photos`, a draft `Photo` with `thumbnailUrl`; 20 drafts at most, `photo.draft_limit`), `useDeleteDraftPhoto`, `useUploadMyCover`, `useDeleteMyCover`, `useDeleteMyPhoto`, `useDeleteDogPhoto`. The `DELETE` endpoints answer 204 and are idempotent: the hooks read `GET /me` again (profile and session are updated), or patch the cached dog and refresh every view of it.
  - `pickPhoto(source, { aspect })` (`aspect: null` skips the crop) and `pickPhotos(limit)` (`src/lib/photoPicker.ts`): several photos from the library at once, never more than `limit` (system `selectionLimit`, and the result is cut to `limit` where the system ignores it), not cropped, each one resized and re-encoded like a single photo; `limit` below 1 does not open the picker.
  - `PhotoGrid` (square thumbnails from `thumbnailUrl`) opens `PhotoViewer` (full-screen `Modal`, swipe between originals from `url`, counter, « Fermer ») on the photo touched. « Supprimer » (after a confirmation) and « Signaler » only show when the caller passes `onDelete` / `onReport`, narrowed per photo by `canDelete` / `canReport`: the rights stay with the screen that knows them. No screen uses them yet (galleries and souvenirs, tasks 44 onwards): « Signaler » there needs the `Photo` and `Souvenir` content kinds, which the API only makes reportable with those tasks (in lot 1 only `Message` is), so task 39 does not wire it.
  - Every multipart upload (`POST /photos`, `PUT /me/cover` included) gets the 60 s upload time limit.
- **Navigation after an `await`** (save, create, delete): `useFocusedRouter()` (`src/lib/hooks.ts`) gives `back()` and `replace()` that do nothing if the screen no longer has focus; without this, a back navigation during the upload made one screen too many pop. Use it instead of the router in any screen that navigates after a write.
- **Invitation link before sign-in** (`src/app/+native-intent.ts`, `src/lib/pendingInvitation.ts`): the `invitation/[token]` screen is behind the authentication guard, which would send a signed-out person to `/sign-in`, forgetting the link. Expo Router passes each received link through `redirectSystemPath` of `+native-intent` ([documentation](https://docs.expo.dev/router/advanced/native-intent/)) before navigating, at cold start (`initial: true`) as well as with the app open: an invitation link is set aside there in memory as a **pending link** (the router receives nothing, the app stays where it is or starts on its usual screen). The layout `(app)/_layout.tsx`, which exists only when signed in, opens it as soon as the person is known, **only once** (the link is removed when it is opened: « Plus tard » does not bring it back). For a new account, the invitation comes after the profile (`edit-profile?welcome=1`) and **before** « Ajoute ton premier chien », since accepting gives a dog: the profile screen handles it on save as on « Plus tard », and, if it is closed otherwise, the layout opens it when the welcome is finished (`welcomeNudge`). The pending link stays in memory only (never written to the device), is neither displayed nor logged (the token is a secret) and is erased when a signed-in session ends (`AppProviders`, `onSignedOut`). No manual entry of the link and no « tu as été invité » text on the sign-in screen. To test: sign out, then `xcrun simctl openurl booted "uzu://invitation/<token>"` (Android: `adb shell am start -a android.intent.action.VIEW -d "uzu://invitation/<token>"`); the sign-in screen stays displayed; sign in (an already known account arrives on the invitation; a new account goes through its profile, then arrives on the invitation). Also try with the app closed (cold start) and the app open (background). Tests: `src/__tests__/pending-invitation.test.tsx`.
- **Navigation by tap**: `useGuardedRouter()` (`src/lib/navigation.ts`) replaces `useRouter()` (an ESLint rule enforces it): `push`, `navigate` and `replace` ignore the same destination (path and parameters) as long as the requested navigation has not happened and then been left: the guard drops at the second path change (arrival on the screen, then return or departure elsewhere), observed by `useNavigationGuardReset` (mounted in `src/app/_layout.tsx`). Taps spaced one second apart on a slow device therefore no longer stack the screen, and going back then reopening the same destination works right away. If the path does not change at all (navigation that does not complete), the guard drops after 5 s (`PENDING_NAVIGATION_TIMEOUT_MS`). A different destination is never held back. See [ADR 0040](../docs/adr/0040-guarded-navigation-and-refresh-after-refusal.md).
- **404 and 409 refusals of a write**: the `MutationCache` (`src/api/queryClient.ts`) then invalidates all queries, so that the screen shows the real state behind the message (full walk, organization no longer approved, request already handled, membership removed). Nothing to do in screens. A definitive 4xx error message (`ErrorState`) offers « Retour » instead of « Réessayer »; a 429 announces the `Retry-After` delay. A 404 has a title saying what is missing instead of « Oups, un problème est survenu »: `notFoundTitle` (« Balade introuvable », « Chien introuvable », « Organisation introuvable », « Ce profil n’est pas disponible »), « Introuvable » by default.
- **Error codes**: `src/strings/__tests__/strings.test.ts` reads `api/src/Uzu.Api/Common/ErrorCodes.cs` and requires a French message for each code (except `error`, `not_found`, `method_not_allowed`, `server.error`, covered by the status) and no message for a code that has disappeared. A refusal that targets a field (`dog.size_in_use` → the size) is declared in `fieldOfCode` (`src/lib/forms.ts`).
- **API rules reflected in the form**: walk title of 3 to 80 characters without edge spaces; start at most one year later (`latestWalkStart()`, picker bound and validation); 20 dogs at most (`limits.dogsMax`: the profile replaces « Ajouter un chien » with an explanation, `dogs/new` does not open the form); every instant sent goes through `toApiDateTime()` (UTC with `Z`); enumerations sent by name; member list requested with `limit=100`, with the « liste partielle » (partial list) mention when it is full. `src/api/__tests__/wire-format.test.ts` checks the real wire format.
- **Suspended account**: `DELETE /me` is allowed (ADR 0036); the `delete-account` screen and its profile entry do not depend on the status. The tokens of a suspended account are revoked: the screen is reachable only while the open session still holds. The `report_created` (administrators) and `content_removed` notifications are known and ignored (no link or navigation).
- **Text size**: `useLargeText()`, `useLineLimit(n)`, `useFontScale()` and `scaledSize()` (`src/theme/textScale.ts`): from 1.3 (Android announces its « 130 % » as 1.2999999: the threshold has a tolerance of 0.001), line limits drop, button rows stack, the filter pills of the list wrap instead of scrolling sideways (`FilterBar wrap`), minimum heights grow (never a fixed height for a field or a button). The word of a floating button (« Carte », « Liste ») grows only up to 1.5 times: it covers the cards. In tests, `setFontScale(2.5)` (`src/test/fontScale.ts`) sets the factor; it is 1 at the start of each test.
- **Stale data**: if the refresh of the Balades tab fails while old walks are displayed, `StaleNotice` says so discreetly (panel and list); the search then retries by itself every 30 s (`staleSearchRetryInterval`, `src/api/walks.ts`), and the signal disappears as soon as the API answers.
- **Android**: `expo-system-ui` is installed (without it `userInterfaceStyle: 'automatic'` is ignored on Android); `Screen` uses `KeyboardAvoidingView behavior="padding"` on both platforms (edge-to-edge display), without `softwareKeyboardLayoutMode: 'pan'`. The vertical offset comes from `measureScreenTop`: `measure` (`pageY`) on Android, where `measureInWindow` does not count the status bar (the feed field stayed half under the keyboard), `measureInWindow` on iOS. The feed restarts its scroll to the last message on the next frame (on Android, the native view does not know the new height yet at the first call). Maps receive `userInterfaceStyle` according to the theme (Google Maps stayed light in dark mode; on Android, it is only read when the map is created). Verified on the Android emulator (API 37, Expo Go): field above the keyboard, message visible after sending, dark map.
- **First dog**: after the first profile edit (`?welcome=1`), a member with no dog is taken to `dogs/new?welcome=1` (« Dernière étape : présente ton chien »); without a dog, the profile and the registration for a walk already offer « Ajouter un chien ».
- Forms: API limits in `src/lib/forms.ts` (`limits`, `validateDog`, `validateProfile`); the server's field errors are displayed on the right field by `serverFieldErrors()`.
- Scroll to the first error: a form rendered in a scrolling `Screen` calls `useScrollToFirstError()(errors)` after a validation failure (client or server). Fields are located by name: `name` prop of `TextField` and `DateField`, or `<FieldAnchor name="…">` around another field (chip group, card). The component that calls the hook must be **inside** the `Screen`.
- Screen tests: `renderRouter('./src/app', …)` with `mockApi({ 'GET /api/v1/me': () => ok(…) })` (`src/test/mockApi.ts`, which replaces `fetch`; `call.form` gives the re-read multipart body); native modules (`expo-apple-authentication`, `photoPicker`, date picker) are mocked with `jest.mock`. `jest.setup.ts` mocks for all tests `expo-file-system` (`File` is a real `Blob`), `react-native-maps` (a view that forwards `regionChangeComplete` and `press`), `ReanimatedSwipeable` (a view that shows the row then its swipe action, which is tapped through its `testID`) and `expo-location` (allowed, at Altkirch; the default center is Seppois-le-Haut). Walk data: `walkResult()`, `walkDetail()`, `participant()` in `src/test/fixtures.ts`.
