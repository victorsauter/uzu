# ADR 0051 — Souvenirs and a feed computed on read

- **Status:** Proposed
- **Date:** 01/12/2026
- **Note:** the two-level audience, « Tous les membres » by default or « Amis seulement » chosen by the author, is a decision of the project owner (question 5 of the [V2 plan](../plan-v2.md)).

## Context

V1 has no published content outside walk threads: no shared photos, no news feed. The only home screen is the walk map.

V2 wants a feed that makes people open the app between two walks, and profiles that tell the dogs' lives ([V2 scope](../scope-v2.md), block B). The "one content object" principle requires a single object, the **souvenir**, which serves the author's profile, the page of each tagged dog, the feed and the care journal (ADR 0053). There is no subscription: one does not "follow" an individual (ADR 0056). The feed is therefore made of what is nearby, of what the people one walked with publish, and of what one's friends publish, at any distance.

Constraints:

- the feed must not be empty on day one, in a rural pilot area with few members;
- a single API instance, a PostgreSQL database with PostGIS (ADR 0005), no message queue or shared cache;
- blocking (ADR 0048), removal (ADR 0049), suspension and audience must be honored on every read, including after a change (unfriending, unblocking, changing the audience).

## Decision

1. **A single object.** `Souvenir`: `Id`, `AuthorId`, `Text` (optional, 1,000 characters at most), `WalkId?`, `CareId?` (ADR 0053), `ShowInFeed`, `Audience`, `Area` (cell center, nullable), `CreatedAt`, `EditedAt?`, `RemovedAt?`. `SouvenirDog`: `SouvenirId`, `DogId`, `TaggedById`. A souvenir carries 1 to 6 photos, all drafts of the author at publication time (ADR 0046), and 0 to 10 tagged dogs.
2. **Audience chosen by the author.** `SouvenirAudience`: `Members` (« Tous les membres », default) or `Friends` (« Amis seulement »). The author chooses it at each publication and can change it later (`PATCH /souvenirs/{id}`); the effect is immediate.
   - `Members`: visible to every non-hidden member.
   - `Friends`: visible to the author, to their friends (through `FriendQueries`, ADR 0056) and to the humans of the tagged dogs, who are told through `dog_tagged`. The carer and the humans of the care's dogs also see it in the journal (ADR 0053). For any other reader: 404 and absent from lists and galleries.
   - No "buddies only" level in V2.
3. **Common visibility.** `SouvenirQueries` applies on every read: removed (`RemovedAt`), hidden author (ADR 0048), suspended author, audience. An invisible souvenir answers 404 everywhere (detail, paws, comments).
4. **Tagging a dog.** One tags only dogs one is linked to, following the "publish souvenirs tagging the dog" row of the matrix (ADR 0050): owners, regular carers, one-off carer during the care and for 24 h after. Otherwise 403 `dog.forbidden`. An owner of a tagged dog removes the tag (`DELETE /souvenirs/{id}/dogs/{dogId}`).
5. **Linked walk and area.** A walk can be linked only if the author attended it (organizer or human of an accepted registration) and it has started: otherwise 409 `souvenir.walk_not_attended`. `Area` = cell of the linked walk's meeting point, else the author's area (ADR 0047), else null. Removing the last photo: 409 `souvenir.last_photo`.
6. **Paws and comments.** One paw per person and per souvenir (`PUT` and `DELETE /souvenirs/{id}/paw`, idempotent). Comments of 1 to 500 characters; the comment's author or the souvenir's author deletes it, otherwise 403 `comment.forbidden`. Notifications `souvenir_pawed` (at most one per souvenir per hour, grouped), `souvenir_commented`, `dog_tagged`, preference `social`. Nobody is notified of their own action.
7. **Feed computed on read, no per-follower copy.** `GET /feed?lat&lng&filter&before&limit` assembles, on each call, a union of queries (`FeedQueries`):
   - `ShowInFeed` souvenirs whose audience allows the read and, with the `All` filter, whose area is within the reader's radius, **or** whose author is a walk buddy, **or** whose author is a friend, at any distance;
   - automatic cards: new walk (created in the last 7 days, scheduled, upcoming, within the radius), new dog (created in the last 14 days, one of its humans has an area within the radius; only the commune is shown), dog birthday (within the radius, of a buddy or a friend, on the day), published open care request within the radius (added by task 51).
   Hidden content, removed content and content of a suspended account are excluded from every card. A "new walk" card whose organizer is hidden is not offered (ADR 0048, point 5).
8. **Filters.** `FeedFilter`: `All` (default), `Nearby` (« Autour de moi »: souvenirs of the reader's area only, a distant friend is not included, automatic cards included), `Friends` (« Mes amis »: friends' souvenirs, at any distance, no automatic card). A « Amis seulement » souvenir of a buddy who is not a friend appears in no filter.
9. **Reader point and radius.** Point: `lat` and `lng` parameters, else the reader's area, else the default center. Radius: `Feed:RadiusKm`, 15 km by default. Walk buddy: another human present on the same walk done (a walk that has started and is not cancelled), with no date limit (definition of task 40, specification §4.5).
10. **Pagination.** Opaque `before` cursor, ordered by (`occurredAt`, `kind`, `id`): stable, without duplicates or gaps. Invalid cursor: 400 `request.invalid`. GiST index on `souvenirs.area` and index on `created_at` (migration `AddFeedIndexes`).

## Consequences

- **Migrations.** `AddSouvenirs` (souvenirs, tagged dogs, `photos.souvenir_id`), `AddReactionsAndComments`, `AddFeedIndexes`, then `souvenirs.care_id` with task 51.
- **Read cost.** Each feed opening runs several geographic and social queries. Acceptable at pilot scale; the execution plan is reviewed on the demo data set (`EXPLAIN ANALYZE`, task 46). To revisit if a feed exceeds a few hundred milliseconds.
- **Immediate changes.** Unfriending, blocking, unblocking, changing the audience or removing content takes effect on the next read, with nothing to recompute.
- **Account deletion.** Souvenirs and photos deleted, files included; a tag is deleted with its dog, and the dog is deleted only when it has no remaining owner (ADR 0050); tags made by the person keep `taggedById` null; paws deleted; comments kept without author.
- **Suspension.** Souvenirs and comments hidden while the suspension lasts, restored on reinstatement (question 14 of the plan).
- **Blocking.** Through `BlockQueries` (ADR 0048); comments of a hidden person are absent.
- **Reports.** `Souvenir`, `Photo` and `Comment` are reportable types (ADR 0049).
- **Rate limits.** `createSouvenir`, `createComment`, `pawSouvenir` are sensitive writes.
- **Bootstrapping.** A new account sees at least the automatic cards; the demo data set must fill the feed (task 62).
- **Mobile.** New Fil tab (ADR 0055), « Autour de moi » and « Mes amis » chips, audience picker; a « Amis seulement » souvenir card says so.

## Open questions

- **Feed radius.** 15 km, adjustable (question 8 of the plan); to revisit with the pilot.
- **Optional text.** A souvenir without a photo is not allowed (question 6); to revisit if members ask for it.

## Rejected alternatives

- **Per-follower copy (fan-out on write).** One row per reader and per souvenir, to recompute on every block, unfriending, audience or area change. It would need a background job and a fast-growing table, for no gain at this scale.
- **Subscriptions ("follow").** Against the "friends, not followers" choice; postponed to V3 for professional pages (ADR 0056).
- **Two objects, "post" and "gallery photo".** Two paths to moderate and hide (question 4 of the plan).
- **Algorithmic ranking (engagement score).** Hard to explain and test, useless with little content; chronological order is enough.
- **Three-level audience, with "buddies only".** Rejected by the owner (question 5): two levels stay understandable.
- **Page-number pagination.** Duplicates and gaps when new content arrives while scrolling.
