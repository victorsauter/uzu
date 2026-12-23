# Uzu — V1 scope (v0.3)

> **Historical document.** V1, the version this scope describes, is delivered. Names and counts are those of the time: the code and the repository have since been renamed from `dogo` to `uzu` ([ADR 0045](adr/0045-code-renamed-to-uzu.md)). What changed since is in the [V1 specification](specification-v1.md), the [V2 specification](specification-v2.md) and the [ADRs](adr/README.md), which are the reference.

**Version:** 0.3 · 18/11/2026

## What changes since v0.2

v0.3 keeps only one product, the dog app, and only one promise: safe social walks in a pilot zone. The decisions taken on 18/11/2026 are listed below; the rest is a proposal to be validated.

- **Horse app removed from the roadmap.** It stays as a note at the end of the document.
- **Pro space reduced** to the organisation, its members and its reserved walks. Payment, services and calendar are postponed.
- **Pros become the bootstrap channel**, built into V1 rather than delivered afterwards.
- **Ratings and badges in V1.1.** v0.2 placed them both in the MVP (2.2) and in V1.1 (§5).
- **Manual moderation**: blocking and private reporting, with no tooled procedure in the app.
- **Two additions**: a message thread per walk and recurring walks.

## V1 promise and target

V1 fits in one sentence: find and join a quiet walk near home, knowing which dogs will be there.

- **Audience:** dog owners of a single pilot zone, and 1 to 3 trainers or partner clubs in that zone.
- **Pilot zone:** Seppois-le-Haut and its surroundings (Haut-Rhin).
- **Success criterion:** to be set after the interviews, once the number of partners is known. Starting point: 10 walks per week for 4 weeks, half of them created by individuals.
- **Free of charge:** all of V1 is free, for individuals and trainers alike.

## V1 scope

V1 keeps twelve building blocks, against twenty-one in v0.2 (MVP and pro space): the ten below, plus blocking and reporting.

| Module | What it does in V1 |
| --- | --- |
| Accounts | One human profile, several dogs per owner |
| Dog profile | Photo, name, size, age, sociability, reactivity, leash habits; breed optional |
| Discovery | Nearby walks on a map and in a list; filters by date and by accepted size |
| Walk creation | Date, time, meeting point, description, maximum number of dogs, accepted sizes, rules (leash) |
| Recurrence | A walk can repeat every week; registered participants are notified of the next one |
| Access | Open registration or registration subject to the organiser's approval |
| Visible participants | Profiles of the dogs already registered can be viewed before joining |
| Place | Exact meeting point visible to everyone, on the map and in the list |
| Walk thread | Messages between registered participants, with no real time or photos; notifications for registration, approval, change and reminder |
| Organisations | Page, attached trainers, membership on request, walks reserved for members and marked as professional |

Blocking and reporting are also part of V1; they are described in the Safety section. Professional walks are paid outside the app.

## Out of V1

Nothing is abandoned: each topic is placed in a later stage, with the reason for the postponement.

| Topic | Postponed to | Reason |
| --- | --- | --- |
| Short post-walk rating, community badges | V1.1 | Needs volume, and a minimum number of answers to preserve anonymity |
| Favourites and affinities between dogs | V1.1 | Useful only once people have already met |
| Per-dog payment at registration | Pro lot 2 | Provider, refunds, cancellations and commission not defined |
| Service catalogue, calendar, booking | Pro lot 2 | A product in itself; to launch when trainers already use the walks |
| Pro dashboard (attendance, payments received) | Pro lot 2 | Depends on payment |
| Trainer certification, trainer badges | Later | Verification process not defined |
| Tooled moderation: graded restrictions, appeal in the app | When volume requires it | Can be handled by hand at the scale of a pilot zone |
| Support for dogs with difficulties, AI assistance | Later | Requires certified trainers and an incident history |
| Health, pet sitting, boarding, sports activities | Later | Outside the initial promise |

## Bootstrapping

The empty map is solved by recruiting trainers before individuals: each one brings their clients and already organises walks.

1. **Pilot zone chosen**: Seppois-le-Haut and its surroundings.
2. **Convince 1 to 3 trainers or clubs.** What they gain in V1: replace their Facebook or WhatsApp group, see the list of registered participants per walk, set capacity and accepted sizes.
3. **Bring in their members.** Each member creates their account and the profile of their dogs, which forms the first local base.
4. **Open community walks** in the same zone, and organise a few yourself in the first weeks.

The main risk is that a trainer refuses without built-in payment. If that happens in an interview, pro lot 2 comes before V1.1.

## Safety and reports in V1

V1 relies on three simple mechanisms; the rest is handled by hand as long as the volume allows.

- **Transparency before the walk.** Profiles of registered dogs visible, accepted sizes and maximum capacity set by the organiser.
- **Individual blocking.** A blocked person can no longer register for the walks I organise. The walks where they are registered are flagged to me before I join. They are not notified.
- **Private report.** A form with the type (incident without injury, altercation, bite or injury, behaviour of a human) and the facts observed. It reaches you, and you can suspend an account by hand.

The principles of v0.2 remain: no public label, no automatic sanction, human review, right of reply. In V1, this right of reply goes through email.

Three points must be framed by a lawyer before launch:

- **Liability** of the platform if a dog that was already reported later causes injury, and the corresponding terms of use.
- **Personal data**: reports name individuals. Their retention period must be set, along with the response to an access request from the person concerned.
- **French rules** on category 1 and 2 dogs (leash and muzzle in public places), to be included in the walk rules.

## Decisions

Twelve decisions are taken; one remains open and depends on the partner trainers.

| Decision taken | Choice |
| --- | --- |
| Name and repository | The app has been called Uzu since 19/11/2026 ([ADR 0041](adr/0041-app-name-uzu.md)) and lives in the `dogo` repository; `DogoMeet` is kept apart |
| Pilot zone | Seppois-le-Haut and its surroundings (Haut-Rhin) |
| Payment for professional walks | Outside the app in V1 |
| Pilot country | France |
| Form of the app | Native iOS and Android app |
| Mobile technology | React Native with Expo |
| Sign-in | Apple or Google only, no password |
| Place visibility | Exact meeting point visible to everyone |
| Walk thread | Simple thread built into the app |
| Creating an organisation | On request, validated by hand by you |
| Pace | Alone, in your free time, with the help of Claude |
| Start | Code first |

| Open decision | Lead | What it blocks |
| --- | --- | --- |
| Pilot success criterion | To be set with the partner trainers | Decision to move on to what follows |

Native requires publishing on the App Store and Google Play: developer accounts and review before each release. Expo then makes it possible to fix the app code without going through that review again.

## Revised roadmap

Development starts now, in four short lots; the trainers you know see the app from lot 2.

1. **Lot 1 — Foundation.** API, database, Expo app, Apple or Google sign-in, account and dog profiles.
2. **Lot 2 — Walks.** Creation, map and list, open or approval-based registration, visible participants. Output: demonstration to the trainers you know, whose feedback adjusts what follows.
3. **Lot 3 — Life of the walk.** Simple thread, notifications, weekly recurrence.
4. **Lot 4 — Organisations and safety.** Page, members, reserved walks, blocking and reporting. Output: publication on the stores and opening of the pilot.
5. **Pilot.** In Seppois-le-Haut and its surroundings, with the success criterion set with the trainers.
6. **V1.1.** Short post-walk rating, community badges, affinities between dogs.
7. **Pro lot 2.** Per-dog payment, service catalogue, calendar and booking. It comes before V1.1 if the trainers make it a condition.
8. **Afterwards.** Trainer certification, support, services, health.

Blocking and reporting cannot wait until after lot 4: the App Store requires them of any app where users publish content.

## Technical

The app is called Uzu and is developed in the `dogo` repository; the `DogoMeet` repository is kept as is, apart.

- **Name.** Uzu, since 19/11/2026 ([ADR 0041](adr/0041-app-name-uzu.md)). The previous name, dogo, remains that of the repository and the code.
- **`DogoMeet` repository.** First development in .NET (user, dog, walk). It is neither modified nor moved.
- **API.** .NET 10 minimal API, PostgreSQL with PostGIS for geographic search, EF Core migrations.
- **Code organisation.** By feature (accounts, dogs, walks, registrations, organisations, reports); see ADR 0004.
- **Tests.** From the start on the registration rules: capacity, accepted sizes, approval, blocking, member-only booking.
- **Mobile client.** Native iOS and Android app, Apple or Google sign-in; developed with React Native and Expo. The API publishes an OpenAPI description to generate the client.
- **No sharing.** No common package with a future horse app as long as there is only one product.

The details are in the [technical specification](specification-v1.md), the [development plan](plan.md) and the [architecture decisions](adr/README.md).

## Set aside

The horse app is removed from the roadmap until the dog V1 has reached its success criterion.

- **Reference.** Section 3 of v0.2 remains the starting point; nothing in it is modified.
- **Reason.** It is a stable comparison tool, with other users and other journeys. Only the technical foundation would be common.
- **Idea to keep.** Distinguish what is declared by the stable from what is confirmed by customers.

The dog extensions of v0.2 (section 2.6) are distributed in the Out of V1 table.
