# Uzu — Development plan

> **Historical document.** V1, the version this plan builds, is delivered. Names and counts are those of the time: the code and the repository have since been renamed from `dogo` to `uzu` ([ADR 0045](adr/0045-code-renamed-to-uzu.md)). What changed since is in the [V1 specification](specification-v1.md), the [V2 specification](specification-v2.md) and the [ADRs](adr/README.md), which are the reference.

**Version:** 0.4 · 19/11/2026

V1 is developed in four lots, split into 31 tasks spread over six waves of work. Each task has a difficulty, and each group of tasks is given to a subagent whose model is chosen according to that difficulty.

This plan applies the [V1 scope](scope-v1.md) and the [technical specification](specification-v1.md). The technical choices are justified in the [ADRs](adr/README.md).

## Status as of 19/11/2026

All 31 tasks are done and merged into `main`, with the demonstration data, the two views of the Walks tab and the "Uzu" graphic identity. V1 runs locally; it is neither hosted nor published.

| Group | Content | Model | Pull request |
| --- | --- | --- | --- |
| A1 | API foundation: sign-in, profile, dogs, photos | Opus | [#3](https://github.com/victorsauter/dogo/pull/3) |
| M1 | Mobile app foundation | Opus | [#2](https://github.com/victorsauter/dogo/pull/2) |
| A2 | Walks, geographic search, registrations | Opus | [#5](https://github.com/victorsauter/dogo/pull/5) |
| M2 | Sign-in, profile, dogs | Sonnet | [#4](https://github.com/victorsauter/dogo/pull/4) |
| A3 | Walk thread, notifications, reminders, series | Opus | [#6](https://github.com/victorsauter/dogo/pull/6) |
| M3 | Map, walks, registrations | Opus | [#7](https://github.com/victorsauter/dogo/pull/7) |
| A4 | Organisations, blocking, reporting, administration, account deletion | Opus | [#8](https://github.com/victorsauter/dogo/pull/8) |
| M4 | Walk thread, notifications, repetition | Sonnet | [#9](https://github.com/victorsauter/dogo/pull/9) |
| M5 | Organisations, blocking, reporting, account, legal texts | Sonnet | [#10](https://github.com/victorsauter/dogo/pull/10) |
| Acceptance testing | Full journey in the simulator and fixes | Opus | [#11](https://github.com/victorsauter/dogo/pull/11) |
| Follow-ups | Getting-started guide, demonstration data, Walks tab in Panel and List views ([dedicated plan](plan-walks-panel.md)), "Uzu" identity | — | [#12](https://github.com/victorsauter/dogo/pull/12) to [#16](https://github.com/victorsauter/dogo/pull/16) |

### General review before testing

A general review (security, business rules, mobile app, documentation, acceptance testing) followed. Its findings, its fixes and its verdict are in [`review-v1.md`](review-v1.md).

The fixes are gathered on the branch `integration/review-v1`, merged into `main` by a single pull request:

| Lot | Content | ADR |
| --- | --- | --- |
| 1 | API hardening: allow-listed environments, rate limiting, headers, startup checks | 0031 |
| 2 | Photos rewritten without metadata | 0032 |
| 3 | Sessions and robustness: mobile (session, network, screens, synchronisation with the API) and API (tokens, suspension, reports, business rules) | 0033 to 0037, 0040 |
| 4 | Deployment preparation: Docker image, migrations, `eas.json`, [procedure](deployment.md) | 0038, 0039 |
| 5 | Documentation: specification 0.2, old ADRs annotated | — |
| 6 | Renaming to Uzu: displayed name, `com.victorsauter.uzu`, `uzu://` links; the repository and the code keep the name `dogo` | 0041 |
| 7 | Defects found by the final acceptance testing | 0040 revised |

**Checks on `integration/review-v1`:** 631 tests on the API side against a real PostGIS database (448 before the review), 821 tests on the mobile side (541 before). Acceptance testing replayed in full on the iOS simulator and, for the first time, on an Android emulator. The API Docker image was built and run locally.

**Known defects of the previous version of this plan:**

- The invitation to add a dog after the first profile: fixed.
- The registrations of a member who leaves an organisation: decided (they are cancelled) and fixed.
- Without real time, a change made by someone else appears only on returning to the screen, by pulling to refresh, or every 15 seconds in the thread: unchanged, this is the intended behaviour in V1. The app now signals when a refresh fails.

**What remains before the first testers** (details in [`review-v1.md`](review-v1.md) and [`deployment.md`](deployment.md)): merge the branch, choose the host, create the Apple, Google and Expo accounts, provide the legal texts.

**Never tried, for lack of accounts or a device:** Apple and Google sign-in, receiving a notification, the camera, the app on a physical device, the automatic creation of the next walk of a series over time.

## Organisation of the work

- **An orchestrator** splits the work, writes the instructions, reviews each change, runs the checks and merges.
- **Subagents** write the code, each in its own working copy and on its own branch.
- **One pull request per group of tasks**, merged only if the build, the tests and the lint pass.
- **The API is one wave ahead of the mobile app**: the mobile app is built on the OpenAPI description of the API that is already merged.

| Difficulty | Meaning | Model |
| --- | --- | --- |
| Low | Follows a pattern already present in the code | Sonnet |
| Medium | Several files, a few rules, few unknowns | Sonnet |
| High | Lays a foundation, crossed business rules, concurrency or native integration | Opus |

A group takes the model of its most difficult task.

## Waves

| Wave | API | Mobile |
| --- | --- | --- |
| 1 | Group A1 — Foundation (Opus) | Group M1 — Foundation (Opus) |
| 2 | Group A2 — Walks (Opus) | Group M2 — Sign-in, profile, dogs (Sonnet) |
| 3 | Group A3 — Thread, notifications, recurrence (Opus) | Group M3 — Walks (Opus) |
| 4 | Group A4 — Organisations and safety (Opus) | Group M4 — Thread, notifications, recurrence (Sonnet) |
| 5 | — | Group M5 — Organisations and safety (Sonnet) |
| 6 | End-to-end verification by the orchestrator | |

## Lot 1 — Foundation

**Done when:** on a test phone, you sign in, create your profile and two dogs, and find them again after reinstalling.

| No. | Task | Difficulty | Group |
| --- | --- | --- | --- |
| 1 | .NET 10 solution, feature-based structure, normalised errors, service status, generated OpenAPI description | Medium | A1 |
| 2 | EF Core, PostgreSQL and PostGIS, migrations, Docker Compose, integration tests on a real database | High | A1 |
| 3 | Sign-in: verification of Apple and Google tokens, session and refresh tokens, test sign-in | High | A1 |
| 4 | Profile and dogs: read, create, update, delete, owner rights | Low | A1 |
| 5 | Photos: upload, format check, storage behind an interface | Medium | A1 |
| 6 | API CI: build and tests | Low | A1 |
| 7 | Expo project, navigation, theme and base components, French texts, lint, tests, CI | High | M1 |
| 8 | API client generated from OpenAPI, session in secure storage, automatic token renewal | High | M1 |
| 9 | Apple, Google and test sign-in screens | Medium | M2 |
| 10 | Profile screen, with photo | Low | M2 |
| 11 | Dog list and dog form, with photo | Medium | M2 |

## Lot 2 — Walks

**Done when:** with two accounts, one creates a walk, the other finds it on the map, sees the registered dogs and registers.

| No. | Task | Difficulty | Group |
| --- | --- | --- | --- |
| 12 | Walks: creation, update, cancellation by the organiser | Medium | A2 |
| 13 | Search by proximity, period and size, with distance and places taken | High | A2 |
| 14 | Registrations: capacity, size and duplicate rules; open or approval-based access; no overrun in case of simultaneous requests | High | A2 |
| 15 | Page with participants, "my walks" | Low | A2 |
| 16 | Map and list of nearby walks, filters | High | M3 |
| 17 | Walk page and registration of its dogs | Medium | M3 |
| 18 | Creating and updating a walk, with choice of the point on the map | High | M3 |
| 19 | Organiser side: requests to approve, registered participants; "my walks" screen | Medium | M3 |

## Lot 3 — Life of the walk

**Done when:** a message in the thread triggers a notification for the registered participants, and a weekly walk creates the next one.

| No. | Task | Difficulty | Group |
| --- | --- | --- | --- |
| 20 | Message thread per walk, reserved for registered participants | Low | A3 |
| 21 | Devices, preferences, sending through the Expo service behind an interface | Medium | A3 |
| 22 | Notifications on registration, change and message events | Medium | A3 |
| 23 | Reminders and weekly recurrence through scheduled tasks, without duplicates, clock changes included | High | A3 |
| 24 | Walk thread | Low | M4 |
| 25 | Notifications: permission, device registration, opening the right walk | Medium | M4 |
| 26 | "Repeat every week" option, stopping the series, notification settings | Low | M4 |

## Lot 4 — Organisations and safety

**Done when:** a trainer of a validated organisation creates a walk reserved for its members, and any user can block, report and delete their account.

| No. | Task | Difficulty | Group |
| --- | --- | --- | --- |
| 27 | Organisations, memberships, roles, professional walks reserved for members | High | A4 |
| 28 | Blocking and its effects on registrations and display | Medium | A4 |
| 29 | Reports and administration: validation of organisations, suspension | Medium | A4 |
| 30 | Account deletion | Medium | A4 |
| 31 | Screens for organisation, blocking, reporting, account deletion, terms of use | Medium | M5 |

## What this plan does not cover

These steps need accounts, payments or choices that belong to you; the app is written to plug into them by simple configuration.

| Step | What is needed | Effect until it is done |
| --- | --- | --- |
| Apple sign-in | Apple Developer account (paid, yearly) | Apple sign-in cannot be tried; the test sign-in replaces it |
| Google sign-in | Google Cloud project and credentials | Same |
| Real notifications | Expo account and project, physical device | Notifications are logged on the server side, not received |
| Map on Android | Google Maps key | The map displays only on iPhone |
| Hosting | Choice of a host offering PostGIS | The API runs locally |
| Publication | Store accounts, listings, review | The app installs as a development build |
| Legal | Terms of use, personal data | The texts provided are provisional |

## Risks

- **Store delays.** Each first publication goes through a review. Google Play also imposes a closed testing period on new personal accounts; the exact conditions must be checked when the account is created.
- **App Store requirements.** Blocking, reporting and account deletion are required of an app where users publish content and create an account.
- **Code not tried on a real device.** Apple and Google sign-in and notifications can be verified only with the accounts above.
