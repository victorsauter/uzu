# General review of V1

Version 0.2 — 19/11/2026. Review of `main` at commit `b8a2832` (PRs #2 to #16 merged), fixes gathered on the `integration/revue-v1` branch.

This document says whether V1 is ready to be deployed and tested by real users, lists what is wrong by severity, and tracks the fixes.

## Verdict

**On `main`, V1 was not ready to be put under test.** The business code was sound and well tested; what was missing was around it: configuration safeguards, API hardening, session robustness on the mobile side, and everything used to deploy.

**On `integration/revue-v1`, the code is ready to be put under test.** The final acceptance test (API, iPhone, Android) finds no blocking defect any more. What still separates V1 from its first testers cannot be settled in code: merging the branch, choosing the host, Apple, Google and Expo accounts, legal texts, and the tests that need a real device.

| Area | Before the review (`main`) | After fixes (`integration/revue-v1`) |
| --- | --- | --- |
| API business rules | Ready, with 2 bugs | Ready: bugs fixed, new rules decided and tested |
| API security | Not ready: 1 blocking finding, 11 important | Ready: all fixed and verified by execution; one decision remains (login of a suspended account) |
| Mobile app | Not ready: 3 blocking findings, 8 important | Ready on the code side; the legal texts remain and, for Android, the Google Maps key and the Google credentials |
| Deployment | Nothing existed | Files ready and tried locally (Docker image, migrations, `eas.json`, procedure); nothing is deployed, the host remains to be chosen |
| Documentation | To be updated | Up to date; ADRs 0031 to 0040 to be confirmed |
| Acceptance test | — | Replayed in full, Android included; see the "Acceptance test" section |
| Never tried | Apple and Google login, real notification, physical device | Unchanged: accounts and a device are needed |

## Method

- Reference state: builds, tests, lint, dependency vulnerabilities, CI.
- Four read-only reviews: API security, business rules against the specification, mobile app, documentation.
- Blocking findings were reread in the code before being kept.
- Acceptance test on an iOS simulator and an Android emulator.

Severity: **blocking** = to fix before any test with real users; **important** = to fix before the pilot; **minor** = to fix when passing by.

## Reference state

Everything is green as of 18/11/2026, without any change to the repository.

| Check | Result |
| --- | --- |
| API tests (PostGIS through Testcontainers) | 448 passed |
| Mobile tests | 541 passed, 37 suites |
| Mobile types, lint, format | compliant |
| `expo-doctor` | 20 checks out of 20 |
| API build | 0 warnings, `openapi.json` up to date |
| NuGet vulnerabilities | none |
| `npm audit` | 22 moderate, none high or critical |
| CI of `main` | last 6 runs successful |

Reservations: the API tests ran in `Debug` (CI builds in `Release`); Jest reports a test process that does not close cleanly.

## Blocking findings

### SEC-1 — Environment safeguards as a deny list

`api/src/Dogo.Api/Infrastructure/Auth/AuthOptions.cs:60-63`, `Features/DemoData/DemoDataOptions.cs:50`, `AuthOptions.cs:53-54`.

The test login and the demonstration data are refused only if the environment is named exactly `Production`. The administrator is recognized by their e-mail, whatever the provider, and `POST /auth/dev` takes the e-mail provided as verified. The development signing key is in the repository.

- On a server named `Staging` with the test login active, anyone gets the administrator role with the e-mail listed in `Admin:Emails`, opens the session of any test account, and wipes the data through `DELETE /dev/demo-data`, which is anonymous.
- On a server started in `Development` (tempting, for the automatic migration), the repository's public key makes it possible to forge a token for any account.

No severity if the server runs in `Production`. Kept as blocking because the configuration error is likely at the first test deployment.

Fix (batch 1): environment allow list, development key refused outside Development, a test account is never an administrator outside that list.

### MOB-1 — No distribution build configuration

`mobile/src/lib/config.ts:34,67,70`, `mobile/src/app/(auth)/sign-in.tsx`, no `eas.json`.

- Without `EXPO_PUBLIC_API_URL`, the app silently falls back to `http://localhost:5080`: a test build reaches no server.
- The test login and the demonstration data are displayed on the sole basis of `EXPO_PUBLIC_DEV_LOGIN`. A build made from a machine whose `.env` enables it embeds them.

Fix (batches 3 and 4): `eas.json` with its variables per profile, URL mandatory and in `https` outside development, test login impossible in a distribution build.

### MOB-2 — Logout on any transient refresh error

`mobile/src/api/authFetch.ts:69-71`.

Any unsuccessful response below 500 clears the session. A 404, 408 or 429 returned by a proxy during a deployment logs out all active users, without a message. The rate limiting added by batch 1 makes this case certain: **this fix must be in place before batch 1 is deployed.**

Fix (batch 3): only 401, and 403 with its code, clear the session.

### MOB-3 — Incomplete legal texts

`mobile/src/strings/legal.ts:27,68,74,87,129,135,141`.

Publisher, address, contact, host and retention period are placeholders in square brackets, displayed as is. This is content, not code: **to be provided by the project owner.**

### MOB-4 — Android: map and login (only if Android is distributed)

`mobile/app.config.ts:60-75`. Without a Google Maps key, the map stays gray outside Expo Go; without a Google client ID, Android has no way to log in.

## Important findings

### API security

| No. | Finding | Where | Batch |
| --- | --- | --- | --- |
| SEC-2 | Replaying a refresh token revokes all of the user's sessions. A response lost on a mobile network logs out all their devices | `SessionService.cs:82-101` | 3 |
| SEC-3 | The block can be guessed: `walk.not_allowed` is produced only by a block, and comes before `walk.full` (contrary to §4.7) | `RegistrationRules.cs:57-61` | 3, decision |
| SEC-4 | No rate limiting or per-account cap: notification spam through registrations and cancellations in a loop, unlimited messages and re-requests, disk filled by dogs with a photo, JSON body up to 28 MB | `Program.cs:65-69` | 1 and 3 |
| SEC-5 | Device tokens not validated and with no per-account cap | `NotificationEndpoints.cs:39-57` | 1 |
| SEC-6 | Personal data in the logs: excerpt of thread messages (`Log` provider, which is the default), device token in Expo errors | `LoggingPushSender.cs:17`, `ExpoPushSender.cs:61-110` | 1 |
| SEC-7 | Incomplete suspension: the walks and series of the suspended account continue, it still receives notifications, a suspended administrator still reads the reports, and it cannot delete its account | `AccountStatusMiddleware.cs:34-38`, `AdminEndpoints.cs:164-189` | 1 and 3, decision |
| SEC-8 | The series job rechecks neither the organization nor the role (same cause as MET-1) | `WalkSeriesJob.cs:82-98` | 3 |
| SEC-9 | Race between cancelling and accepting a registration: a cancelled registration can stay accepted and take a place | `RegistrationEndpoints.cs:99-186` | 3 |
| SEC-10 | A report alerts nobody, and there is no administration screen | `ReportNotifier.cs:19-28` | decision |
| SEC-11 | Photos: EXIF and GPS metadata kept by the server (the mobile app re-encodes, but another client can upload the original); public cache of one year after deletion | `PhotoEndpoints.cs:119-150` | 2 |
| SEC-12 | Without `tzdata` on the image, no notification goes out any more and the weekly series fails every minute | `NotificationTexts.cs:72`, `WalkSeriesJob.cs:79` | 1 and 4 |

### Business rules

| No. | Finding | Where | Batch |
| --- | --- | --- | --- |
| MET-1 | A closed or rejected organization keeps walks open to registrations, and an educator's series keeps creating walks. The specification (§4.6) says that only an approved organization holds walks | `RegistrationRules.cs:65-72`, `WalkSeriesJob.cs:82-98` | 3, decision |
| MET-2 | Changing the size of an already accepted dog bypasses the sizes allowed by the walk. No test covers this case | `DogEndpoints.cs:109-112` | 3 |

### Mobile app

| No. | Finding | Where | Batch |
| --- | --- | --- | --- |
| MOB-5 | No timeout on requests; creation also waits for cache invalidation. On a weak network, "Créer" spins endlessly although the walk exists, and the user creates it twice | `authFetch.ts`, `api/walks.ts:119-125` | 3 |
| MOB-6 | Fragile session persistence: if writing the renewed token fails, the next launch presents the old token and logs out all devices (with SEC-2); `revoke` is skipped if the clearing fails | `sessionStore.ts:100-119`, `SessionProvider.tsx:100-101` | 3 |
| MOB-7 | Forced logout without explanation; `t.auth.sessionExpired` is used nowhere | `authFetch.ts:71,113-116` | 3 |
| MOB-8 | No error boundary and no `+not-found` screen: a render exception closes the app, an unknown link shows a screen in English | `src/app/_layout.tsx` | 3 |
| MOB-9 | Without location permission, the walk is created at Seppois-le-Haut without a warning | `walks/new.tsx:24`, `WalkForm.tsx:97-98` | 3 |
| MOB-10 | Message thread: after "Charger plus", new messages make the ones at the junction disappear | `api/messages.ts:51-64` | 3 |
| MOB-11 | Android: the keyboard may hide the thread field and the bottom of forms | `components/Screen.tsx:75` | acceptance test then 3 |
| MOB-12 | Back navigation during a save: navigation pops one screen too many | `walks/[id]/edit.tsx:46`, `edit-profile.tsx:76` and others | 3 |

## Minor findings

API:
- Exception after the commit if deleting a photo file fails: 500 although the operation succeeded (`AccountDeletion.cs:96-106`). Batch 2.
- `/auth/logout` does not remove the notification device; the app does it beforehand, on a best-effort basis (`AuthEndpoints.cs:83-88`).
- Identity tokens: neither `ValidAlgorithms` nor `nonce` (`JwksIdentityTokenValidator.cs:109-118`).
- Memberships without a lock: an acceptance that crosses a removal answers 500 (`MembershipEndpoints.cs:164,296`).
- Orphan photo files on concurrent uploads (`PhotoEndpoints.cs:75-105`).
- Reminder sent again when the time is moved within the 2-hour window (`WalkEndpoints.cs:269-274`).
- Walk title made of spaces accepted (`WalkRequests.cs:19-22`).
- Numeric enumeration values probably accepted (`Program.cs:27`), to verify.
- `startsAt` without an upper bound or an offset requirement (`WalkRequests.cs:28`).
- A request on a members-only walk can be accepted after the member has left the organization (`RegistrationEndpoints.cs:166-176`).
- Refresh tokens never purged; `AllowedHosts` at `*`; no maximum time per job.
- Pagination: `/organizations/{id}/memberships` without `limit`; no list other than the thread goes beyond 100.

Mobile:
- Notification preferences: two quick toggles can arrive out of order (`api/notifications.ts:24-40`).
- A message sent during a poll disappears for up to 15 s (`api/messages.ts:117`).
- A notification tap stored outside a session opens after another account logs in (`NotificationsEffects.tsx:27,63`).
- No listener for push token renewal.
- No link to the settings after a refusal of location or camera.
- The cap of 100 results is not signaled (`PanelLayout.tsx:393`).
- `Linking.openURL` and `openSettings` without `catch` (`walks/[id]/index.tsx:48`, `notifications.tsx:103`).
- Names and photos stale for up to 30 s after a profile, dog or organization change.
- Times displayed in the phone's time zone; date tests dependent on the machine's time zone.
- Splash screen colors different from the brand guidelines; no `usesNonExemptEncryption`.
- Google not logged out on logout; deep link received outside a session lost.

## Disproved findings

- Dog name made of spaces: `[Required]` already refuses it, a test covers it.
- Unverified Apple or Google e-mail giving the administrator role: no, only a verified e-mail is kept.
- Path traversal, SVG or HTML through photos: no, constrained name and limited formats.
- SQL injection: no, all raw SQL is parameterized.
- Access to another person's resource through a nested identifier: no, filtered everywhere.
- `request.clone()` on the upload, blocked logout button, effect dependency of the thread: no defect.

## Coverage of the specification rules

The 50 rules (R1 to R50) are enforced by the code. 45 are "compliant and tested". Insufficient tests:

| Rule | Missing case |
| --- | --- |
| R3 pagination | Default value of 50 never tested; `limit` absent or not tested on memberships, blocks, organizations, administration |
| R33 reminder | Walk created less than 2 hours before the start; modification after the reminder was sent |
| R38 series time | No test changes the time through `PATCH` and then checks the next walk |
| R40 approved organization | Only creation is checked (see MET-1) |
| Registration lock (ADR 0015) | Lowering `maxDogs`, deleting a dog or cancelling in parallel with an acceptance |
| Token replay (ADR 0009) | Two parallel refreshes |

## Documentation

Fixes to make (batch 5):
- `docs/plan.md` and `docs/plan-panneau-balades.md` say that the two views of the Walks tab are not developed; tasks 1 to 5 are delivered (#15, #16), 6 to 10 remain. Outdated test numbers (415 and 446, for 541 actual). Dates of 19/11.
- ADRs 0003, 0006, 0007, 0012, 0014 clarified by more recent ADRs without annotation; numbers 0016 and 0024 never assigned.
- Specification: `/dev/demo-data`, `isAdmin` and `email` in `GET /me`, `reminderSentAt`, response shapes, version.
- `mobile/README.md`: headings "batch 2, 3, 4" that mean nothing to a new reader.

Promises of the scope that V1 does not keep:
- The report "arrives at your place": it is only written in the logs (SEC-10).
- The right of reply by e-mail: no channel, no contact defined.
- The rules on category 1 and 2 dogs: no rule or field.

## Decisions to make

They belong to the project owner. Each line gives a recommendation.

Decided by the project owner during the review, on 18/11/2026:

| Subject | Decision |
| --- | --- |
| Closed or rejected organization, member who leaves (MET-1) | Freeze without cancelling: no new registration, series stopped, upcoming registrations of the departed member cancelled; walks already created remain |
| Block that can be guessed (SEC-3) | Answer exactly as for a full walk |
| Suspended account (SEC-7) | Series stopped, upcoming walks cancelled, devices removed; the account can delete its account |
| Reports (SEC-10) | Push notification to administrators |
| Final name and identifiers (decided on 19/11/2026) | Uzu, `com.victorsauter.uzu`, `uzu://` links (ADR 0041) |

Remaining to decide:

| Subject | Recommendation |
| --- | --- |
| Host | Hetzner Cloud server with Docker Compose; comparison in `docs/deploiement.md` |
| Login of a suspended account to delete its account | Allow it for this one action |
| Additions made without an explicit request (see "Corrections") | Keep them |
| Legal texts, legal points of the scope | Content to provide |
| Sentences of `docs/perimetre-v1.md` that are no longer true (report, right of reply, category 1 and 2 dogs, roadmap) | Reword them |
| ADRs 0031 to 0040 with "Proposed" status, and the 18 ADRs "accepted by delegation" | To confirm or to take back up |

## Corrections

All the fixes are gathered on the `integration/revue-v1` branch. Nothing is merged into `main`.

| Batch | Branch | Content | ADR |
| --- | --- | --- | --- |
| 1 | `fix/api-durcissement` | SEC-1, SEC-4, SEC-5, SEC-6, SEC-12: environment allow list, development key refused elsewhere, startup checks, rate limiting (429), headers, body limited to 256 KB, logs without text or token | 0031 |
| 2 | `fix/photos-vie-privee` | SEC-11: photos decoded then rewritten without metadata, HEIC refused, private cache of one day, file deletion that no longer fails the request | 0032 |
| 3a | `fix/mobile-session-reseau` | MOB-1 (app part), MOB-2, MOB-5, MOB-6, MOB-7: session kept on a transient error, end of session explained, 20 s timeout, missing-configuration screen, test login reserved to development | 0033 |
| 3b | `fix/mobile-ecrans` | MOB-8, MOB-9, MOB-10, MOB-12 and the minor ones: error boundary, unknown route, pin required, cumulative thread, navigation after saving, prompt to add a dog | 0034 |
| 3c | `fix/api-sessions-suspension` | SEC-2, SEC-7, SEC-10: grace period and token families, purge, suspension that freezes and cancels, reports notified to administrators | 0035, 0036 |
| 3d | `fix/api-regles-metier` | SEC-3, SEC-8, SEC-9, MET-1, MET-2: frozen organizations, indistinguishable block, size of a registered dog, races, validation, caps, missing tests | 0037 |
| 4a | `chore/deploiement-api` | Docker image, migration bundle, continuous integration, Dependabot, `docs/deploiement.md` | 0038 |
| 4b | `chore/mobile-build-de-test` | `eas.json`, build safeguard, splash screen brand guidelines, procedure | 0039 |
| 5 | `docs/mise-a-jour-apres-revue` | Specification 0.2, old ADRs annotated, Walks tab plan | — |
| 3e | `fix/mobile-synchro-api` | Regenerated client, new error codes, form rules, REC-1 to REC-4, REC-6, Android keyboard and dark mode | 0040 |
| 7 | `fix/api-recette-finale`, `fix/mobile-recette-finale` | Defects of the final acceptance test (RF-2 to RF-10): navigation guard lifted by the navigation itself, thread on Android, "not found" titles, single refresh timeout, signal that clears by itself, large font, dark map; development routes not declared when disabled, date without offset refused in search | 0040 revised |
| 6 | `chore/renommage-uzu-api`, `chore/renommage-uzu-mobile` | Renaming to Uzu: display name, `com.victorsauter.uzu`, `uzu://`, texts, storage keys, documentation | 0041 |

State of the tests on `integration/revue-v1`: 631 on the API side (448 before the review), 821 on the mobile side (541 before).

A defect that only the merging of the batches revealed was fixed: a suspension that crossed a registration of the same account caused a deadlock and a 500 error.

### Final verification

Done on 19/11/2026 on the complete branch, renaming included (`9a36290`):

| Check | Result |
| --- | --- |
| API build in `Release` | 0 warnings, `openapi.json` unchanged |
| API tests | 631 passed |
| Mobile types, lint, format, tests | compliant, 821 tests passed |
| `expo-doctor` | 20 checks out of 20 |
| Expo configuration | name `Uzu`, slug `uzu`, scheme `uzu`, `com.victorsauter.uzu` for iOS and Android |
| Mobile API client | up to date after regeneration |
| Notification links | the API and the app agree on `uzu://walks/<id>` and `uzu://organizations/<id>` |
| Docker image in `Production` | migrations applied by the bundle, `/health` at 200, `nosniff`, non-root user, development routes and OpenAPI indistinguishable from an unknown route, stop with an error code on an invalid configuration |
| Renamed app on an iPhone simulator | login, demonstration data, Walks in map and list, registration, message, three taps on "+", unknown link: compliant; no "dogo" on screen |

### What remains open after corrections

- **Deleting a suspended account (RF-1).** The API allows it, but a suspended account can no longer authenticate: deletion is possible only as long as its open session holds, that is 15 minutes. Confirmed by the final acceptance test. To decide: let a suspended account log in for this one action.
- **Simultaneous account deletion and registration from the same account**: the registration may answer 500. Very unlikely, no effect on data; recorded in ADR 0037.
- **Block**: the blocked person receives "walk full", but the page still shows the places taken; they can therefore see free places.
- **REC-5** (`HEAD /photos/…` at 401): not handled.
- **MOB-3** (legal texts) and **MOB-4** (Google Maps key and Google credentials for Android): depend on the project owner.
- **Docker volumes**: ten empty anonymous volumes left by the image tests, to delete by hand.
- **Android, font at 200%**: the "+" and map icons overflow their frame (behavior of the icon library). Minor, not fixed.
- **Tap that lands elsewhere**: if the new screen appears between two taps, the second tap acts on that new screen. The guard cannot distinguish it from a deliberate choice (ADR 0040).

### Additions made without an explicit request, removable

| Addition | Where |
| --- | --- |
| Suspension also cancels the account's registrations for other people's walks | commit `e6df22b` |
| A walk starts one year in the future at most | commit `17ffbae` |
| The meeting point pin must be placed deliberately even when the position is known | batch 3b |
| A member's departure cancels their registrations without notifying the organizer | batch 3d |
| Mobile dependencies added: `expo-dev-client`, `expo-system-ui` | batches 4b and 3e |
| Provisional notification icon (white paw) | batch 4b |

## Acceptance test

### First pass, before corrections

Done on `main` (`b8a2832`): API through `curl`, app in Expo Go on an iPhone 17 Pro simulator (iOS 26.0).

Compliant: test login, profile and photo, dogs, Walks tab in Panel and List views with its filters, creating, editing and cancelling a walk, registering one or several dogs, size refused, full walk, approval, removal, message thread, organizations and memberships, members-only walk, block, report, account switch without residual data, account deletion, dark mode, recovery after the API stops. In `Production`, the API does refuse to start with the test login, the demonstration data or without a signing key.

Review findings confirmed by execution:

| Finding | Observation |
| --- | --- |
| SEC-1 | In `Staging` with the test login, `POST /auth/dev` with the administrator e-mail gives `isAdmin: true` and `GET /admin/reports` answers 200 |
| SEC-11 | A JPEG photo with GPS coordinates comes out byte-for-byte identical through its public URL |
| SEC-4 | 30 rapid requests on `/auth/refresh`: 30 responses 401, no 429 |
| Headers | In `Production`, no security header on the responses |
| MOB-10 | Thread of 76 messages: after "Charger les messages précédents" and the arrival of a message, one message disappears at the junction |
| MOB-12 | "Enregistrer" then "Retour" before the response: navigation pops one screen too many |
| MOB-8 | An unknown link shows the "Unmatched Route" screen in English |
| MOB-9 | Location refused: the walk is created at Seppois-le-Haut without a warning |
| MOB-3 | The legal texts display their placeholders in square brackets |

New defects, all minor:

| No. | Defect |
| --- | --- |
| REC-1 | Repeated taps on a walk card or on "+": the screen opens twice |
| REC-2 | Very large font size: truncated titles, "Carte" button that covers a walk card, cropped avatar, truncated time in the form |
| REC-3 | API stopped: the Walks tab keeps its old data without signaling it |
| REC-4 | Nonexistent walk: network error screen with a useless "Réessayer" |
| REC-5 | `HEAD /photos/…` answers 401 while `GET` answers 200 |
| REC-6 | Empty state of the Walks tab: the same title appears twice |

Not tested:
- **Android**: the emulator became unstable ("System UI isn't responding") on a machine saturated by other tasks. To replay.
- `dogo://` links: the scheme does not exist in Expo Go; a development build is needed.
- Notification preference switches by short tap: inconclusive result on a simulator, to verify on a device.
- In the interface: weekly walk, zero capacity, restricted sizes, reporting a dog or a walk, "Inscrit" tab.

### Final acceptance test, after corrections

Done on 19/11/2026 on `integration/revue-v1` (`6075561`), on a separate database: API through `curl`, app in Expo Go on an iPhone 17 Pro simulator and on an Android emulator (API 37).

**API.** Each fix was verified by execution.

| Point | Observation |
| --- | --- |
| Environments (SEC-1) | Refusal to start in `Staging` with the test login or the demonstration data, in `Staging` and `Production` with the development key, in `Production` without a connection string, without an Apple or Google audience, or with notifications in log mode. A valid `Production` starts; `/auth/dev` and `/dev/demo-data` answer 404 there |
| Headers | `nosniff` everywhere; one-year HSTS over HTTPS on a non-local host |
| Rate (SEC-4) | 61st authentication request of the minute: 429 `rate_limit.exceeded` with `Retry-After`; 31st thread message in ten minutes: 429 |
| Body too large | 300 KB of JSON: 413 `request.too_large`; a 4.2 MB photo goes through |
| Photos (SEC-11) | A photo with GPS position, comment and Photoshop block comes out with none of the three; fake JPEG and HEIC refused (415); private cache, `nosniff`, sandbox |
| Refresh token (SEC-2) | Replayed within the minute: accepted. Replayed after 65 s: refused, and its whole family is revoked; the account's other session stays valid |
| Block (SEC-3) | Response byte-for-byte identical to that of a full walk |
| Size of a registered dog | Change to a size refused by the walk: 409 `dog.size_in_use`; other changes go through |
| Rejected organization (MET-1) | New registration: 409 `walk.not_open`; the walk remains; the departing member loses their registration |
| Suspension (SEC-7) | Upcoming walk cancelled, series stopped, registration with another person freed, writes at 403, reads at 200, account deletion possible with the current token |
| Report (SEC-10) | "Nouveau signalement" notification to the administrator, without the facts; the text of a message appears nowhere in the log |
| Enumerations and dates | Numeric value instead of a name, `startsAt` without offset: 400 |

**iPhone.** Main journeys compliant: test login, profile with photo, dog, walk creation, registration, thread, block, report, account deletion. Fixes verified:

| Point | Observation |
| --- | --- |
| New member | After the profile, the "Nouveau chien" screen opens with its explanation |
| Meeting point (MOB-9) | Creation without a marker refused; location refused: warning and button to the settings |
| Thread of more than 50 messages (MOB-10) | Old messages connect without a gap; new ones arrive on their own; a burst of 75 messages displays without gaps at the junctions |
| "Enregistrer" then "Retour" (MOB-12) | Back to the page, no extra screen, change saved |
| Links (MOB-8, REC-4) | Unknown link: "Page introuvable" in French; nonexistent walk: "Cette balade n'existe pas ou plus" with a back button |
| API stopped (REC-3) | Clear message and "Réessayer"; the Walks tab keeps its list and signals its time |
| End of session (MOB-2, MOB-5) | Back to the login with "Ta session a expiré. Reconnecte-toi." |
| Rate | "Trop de demandes d'un coup. Réessaie dans 60 s.", without logout |
| Very large font (REC-2) | Screens wrap without truncated text; two minor reservations below |
| Dark mode | Readable everywhere |
| Notification preferences | Repeated toggles and toggles during a frozen API: the final state is correct on the server side |
| 20 dogs | Cap message, add button removed; 409 `dog.limit_reached` from the API |

**Android.** First acceptance test on this platform. Compliant: launch, test login, demonstration data, map with its pins, filters, page, creation form with the keyboard, profile editing, dark mode, hardware back, enlarged font. The emulator stayed unstable (system freezes under load, gray map with the default graphics rendering): these are defects of the environment, not demonstrated as defects of the app.

**Defects found by the final acceptance test.** None blocking.

| No. | Severity | Defect | Follow-up |
| --- | --- | --- | --- |
| RF-1 | Important | A suspended account can no longer log in: it can delete its account only during the 15 minutes of its current token | Decision to make |
| RF-2 | Important, to confirm on a device | Three taps spaced one second apart on "+" or on a card, before the screen appears, stack two screens: the 800 ms guard is not enough on a slow machine | Fixed (batch 7): the guard holds until the navigation has taken place, with a safety delay of 5 s; verified on iPhone and Android |
| RF-3 | Minor | Android, thread: the input field is half hidden by the keyboard; display of the message after sending was not confirmed | Fixed (batch 7): two real defects, the keyboard offset and a scroll launched too early; verified on the emulator |
| RF-4 | Minor | In `Production`, `POST /auth/dev` with an invalid body answers 400 instead of 404, and `/dev/demo-data` with a non-JSON body answers 401 | Fixed (batch 7): these routes are no longer declared; they answer like any unknown route, 401 without a token and 404 with one |
| RF-5 | Minor | `GET /walks?from=` accepts a date without offset, while writes refuse it | Fixed (batch 7): 400 |
| RF-6 | Minor | The served photo file carries a standard sRGB color profile written by the library, while the README announced its removal | Documentation fixed (batch 7) |
| RF-7 | Minor | Nonexistent walk: generic title "Oups, un problème est survenu" | Fixed (batch 7): "Balade introuvable", and likewise for a dog, an organization, a profile |
| RF-8 | Minor | API stopped: the refresh indicator spins for up to 40 s; when the API returns, the "Impossible d'actualiser" signal clears only when changing tabs | Fixed (batch 7): a single 20 s timeout, new attempt every 30 s as long as the signal is displayed |
| RF-9 | Minor | Very large font: filter row cut at the edge, "Carte" button that covers a walk card | Fixed (batch 7): filters on several lines, smaller button; it still covers a card when scrolling, like any floating button |
| RF-10 | Minor | Android in dark mode: the map stays light | Fixed (batch 7) |
| RF-11 | Minor | 429 response: `Retry-After` always gives the whole window, without a countdown | Left as is |

Not tested by the final acceptance test:
- Real double taps of less than one second, and instantaneous switch toggles: the driving tool spaces its taps about one second apart.
- The effective stop of a frozen organization's series at its weekly occurrence.
- The membership request through to the end and the Panel view on iPhone (view on Android); the complete creation of a walk on Android.
- The cause of a timeout when the Android emulator reaches the API through the address `10.0.2.2` (through port forwarding, everything works).

## What could not be verified

- Apple and Google login, real receipt of a notification, camera: accounts and a physical device are needed.
- `dogo://` links: the scheme does not exist in Expo Go; a development build is needed.
- The API's Docker image was built and run locally only, never at a host.
- Expo's behavior with a malformed device token in a batch.
- Execution plans of geographic searches on a large volume.
- Apple's current requirements on revoking the token when an account is deleted.
