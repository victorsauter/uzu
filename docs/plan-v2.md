# Uzu — V2 development plan

> **Historical document.** V2, the version this plan builds, is delivered and was merged into `main` on 03/12/2026. Superseded since this plan was written: the profile cover photo and its endpoints no longer exist ([ADR 0069](adr/0069-profile-cover-removal-and-file-erasure.md)); the five tabs are now four (Carte, Fil, Discussions, Profil) with a round « + » button beside them, and the Agenda is a screen opened from a calendar button ([ADR 0058](adr/0058-tab-bar-with-central-create-button.md), [ADR 0066](adr/0066-ui-charter.md), [ADR 0068](adr/0068-one-app-drawn-tab-bar.md)). The ADRs called « Proposed » below are accepted. What changed since is in the [V2 specification](specification-v2.md) and the [ADRs](adr/README.md), which are the reference.

**Version:** 0.3 · 01/12/2026

This plan applies the [V2 scope](scope-v2.md). It follows the conventions of the [V1 plan](plan.md): one orchestrator, sub-agents per side (`api` or `mobile`), one pull request per group, the API one wave ahead of the mobile app. Task numbers continue those of V1 (1 to 31): V2 runs from **32 to 68**, that is 37 tasks. Tasks **67 and 68** (friends) were added afterwards, in lot 2; they keep the last two numbers so that existing tasks are not renumbered, hence their out-of-order place: they run after 41 (API) and after 42 (mobile).

The [V2 specification](specification-v2.md) (v0.1, written in lot 0) is the contract for tasks 34 to 68: where a task of this plan and the specification differ, the specification wins, and the task has been aligned with it in this version.

# Part 1 — Summary for the project owner

## 🎯 Goal

- Ship a **complete first public version**: rich profiles and friends, souvenirs and feed, care between members, discussions, a map of everything, moderation.
- Keep the app **usable at the end of each lot**: we can stop, show, resume.

## 🧱 Key changes

- **Lot 0**: V2 specification and eleven ADRs, before any line of code.
- **Lot 1**: photo galleries and object storage, approximate area (never the address), content reports, blocking that hides everything.
- **Lots 2 to 4**: rich profiles and **friends** (friend requests, friends in common, suggestions), souvenirs and feed (audience « Tous les membres » or « Amis seulement »), cares and three levels of rights on a dog.
- **Friends**: they also settle "who can write to whom": a conversation is open between friends and between people who share a walk or a care, otherwise a friend request with a short message.
- **Lots 5 and 6**: Discussions tab, then the map of everything with filters.
- **Lot 7**: welcome for members without a dog, moderation screen, demo data, acceptance testing.
- **Final navigation**: Map · Feed · Agenda · Discussions · Profile, built tab by tab (Feed in lot 3, Agenda in lot 4, Discussions in lot 5, Map in lot 6).

## ✅ Validation

- Each task: `dotnet build` with no new warning, `dotnet test` green, `openapi.json` up to date; on the mobile side, types, lint and tests green.
- Each business rule has its test, named in the task.
- Each lot ends with a "Done when" scenario, played in the simulator by the orchestrator.
- Full acceptance testing (iPhone and Android) before publication.

## 🗺️ Lots and dependencies

```mermaid
flowchart TD
    L0["Lot 0 · Scoping<br/>V2 specification, ADR 0046-0056"]
    L1["Lot 1 · Foundations<br/>photos, area, reports, blocking"]
    L2["Lot 2 · Rich profiles and friends"]
    L3["Lot 3 · Souvenirs and feed<br/>Feed tab"]
    L4["Lot 4 · Care<br/>Agenda tab"]
    L5["Lot 5 · Discussions<br/>Discussions tab"]
    L6["Lot 6 · Unified map<br/>Map tab"]
    L7["Lot 7 · Finishing<br/>welcome, moderation, demo, acceptance"]
    L0 --> L1 --> L2
    L2 --> L3
    L2 --> L4
    L3 --> L4
    L4 --> L5
    L4 --> L6
    L5 --> L7
    L6 --> L7
```

- The API advances lot by lot (one migration per task, so no two API tasks in parallel).
- The mobile side of a lot runs at the same time as the API of the next lot.
- If time runs short: lot 6 can come out last; only the demo data (task 62) depends on it.

## ✅ Decisions taken before lot 0

Already settled by the project owner and built into the plan: the **friends system** (tasks 67 and 68, which also settles "who can write to whom"), the **three levels of rights on a dog** (task 49) and **S3 object storage in the European Union** (only the choice of hosting provider remains, at publication time).

Also settled on 01/12/2026:

1. **Rights matrix on a dog**: validated cell by cell (table of task 49).
2. **Individual available to look after dogs**: appears on the map only after their agreement, off by default.
3. **Default audience of a souvenir**: « Tous les membres »; « Amis seulement » stays the author's choice at each publication.

**Nothing blocks lot 0 any more.** The remaining questions have a default value (section "Open questions").

---

# Part 2 — Detail for the agents

## Common rules for all tasks

- **Read before coding**: `CLAUDE.md`, `docs/specification-v2.md` (written in task 32, awaiting the owner's review), ADRs 0046 to 0056, the folder's `README.md`.
- **Language**: documentation, code, identifiers, file names, comments, log messages and commit messages are in English (Conventional Commits, `type: summary`). Only text shown to app users is in French, using "tu", in `mobile/src/strings/fr.ts` (one block per feature) or in `NotificationTexts.cs` on the API side. This overrides the French rule of the repo's `CLAUDE.md`, by decision of the project owner on 01/12/2026.
- **One side only**: an `api` task does not touch `mobile/`, a `mobile` task does not touch `api/`. `docs` tasks do not touch code.
- **Do not modify** `docs/scope-v1.md`, `docs/plan.md`, `docs/scope-v2.md`, `docs/plan-v2.md`. An accepted ADR is not rewritten (only a "Refined by" line is added).
- **Migrations**: one EF Core migration per API task, named in the task (`dotnet ef migrations add <Name> --project src/Uzu.Api --output-dir Infrastructure/Persistence/Migrations`). No production data: a migration may transform local data, with a rollback.
- **New writes**: those that notify someone or store a file go into `RateLimiting.SensitiveEndpoints` (`api/src/Uzu.Api/Infrastructure/Http/RateLimiting.cs`); `Common/RateLimitingTests.cs` checks that each name exists. Beyond the limit: 429 `rate_limit.exceeded`.
- **Notifications**: each type is a row of `NotificationTexts.cs` and a value of `NotificationType` (`Features/Notifications/NotificationRequest.cs`); on the mobile side, an entry of `src/notifications/routing.ts`. Each type has its preference as set in section 4.15 of the specification.
- **Pagination**: the new lists (feed, souvenirs, galleries, comments, friends, friend requests, conversations, reviews, care journal) use an opaque cursor: `before` and `limit` in, `{ items, next }` out; a malformed cursor or one from another list gives 400 `request.invalid`. Conversation messages keep the V1 contract (`before` = message id, `MessagePageResponse { items, hasMore }`).
- **Account deletion and suspension**: every task that adds data linked to a human says what becomes of it (`Features/Users/AccountDeletion.cs`, `AccountSuspension.cs`) and tests it, following the table of section 4.16 of the specification. A suspended account keeps its public profile visible as in V1; its V2 contents (souvenirs, comments, reviews, care requests, map presence) are hidden; its messages in conversations stay visible.
- **Blocking**: every content read goes through `BlockQueries` (task 37).
- **Friendship**: every "is this a friend?" test and every « Amis seulement » audience goes through `FriendQueries` (task 67).
- **Reports**: every new published content registers as a reportable kind (task 36).
- **Screen order**: every route added under `mobile/src/app/` is declared in Expo Router's sort order (ADR 0026); `src/__tests__/navigation-order.test.ts` checks it.
- **Report back**: done, not done, not verified, differences from the specification.

### Standard validation

**API** (Docker must be running for Testcontainers):

```sh
cd api
dotnet build                       # expected: "Build succeeded", no new warning
dotnet test                        # expected: all tests pass
git diff --stat -- openapi.json    # expected: modified if the contract changes, then versioned with the task
```

**Mobile**:

```sh
cd mobile
npm run api:generate               # if api/openapi.json changed; updates src/api/schema.d.ts
npm run typecheck                  # expected: no error
npm run lint                       # expected: no error
npm run format:check               # expected: no file to reformat
npm test                           # expected: all tests pass
```

Each task adds a targeted command (`dotnet test --filter …`, `npm test -- …`) for its own tests.

### Agent models

| Model | When |
| --- | --- |
| Haiku (high effort) | Mechanical work that follows an existing pattern |
| Sonnet | Regular development: several files, known rules |
| Opus | Foundation, cross-cutting rules, concurrency, privacy, complex queries |

### Waves

| Wave | API | Mobile |
| --- | --- | --- |
| 1 | Lot 0 (`docs`): 32, 33 | — |
| 2 | Lot 1: 34 → 35 → 36 → 37 | — |
| 3 | Lot 2: 40 → 41 → 67 | Lot 1: 38 ∥ 39 |
| 4 | Lot 3: 44 → 45 → 46 | Lot 2: 42 ∥ 43, then 68 |
| 5 | Lot 4: 49 → 50 → 51 → 52 | Lot 3: 47 → 48 |
| 6 | Lot 5: 56 | Lot 4: 53 ∥ 54, then 55 |
| 7 | Lot 6: 58 → 59 | Lot 5: 57 |
| 8 | Lot 7: 62 | Lot 6: 60 ∥ 61 |
| 9 | — | Lot 7: 63 ∥ 64, then 65 |
| 10 | Acceptance testing: 66 | |

`→`: one after the other; `∥`: in parallel, in separate working copies. Task 68 waits for 42 (both modify `users/[id].tsx`) and for 67 to be merged. Two parallel mobile tasks regenerate the same `schema.d.ts` (identical file) and each adds its own block to `fr.ts`; the orchestrator merges.

---

## Lot 0 — Scoping

**Status:** tasks 32 and 33 are **written** (the V2 specification v0.1 and the ADRs 0046 to 0056, "Proposed"), **awaiting the project owner's review**. Their descriptions below are kept as the record of what was asked.

**Done when:** the V2 specification and ADRs 0046 to 0056 are read and validated by the project owner; the open questions below have an answer or keep their default value.

### Task 32 — Write `docs/specification-v2.md`

- **Side:** `docs` · **Depends on:** the project owner's decisions on friends, the rights matrix, the audience of souvenirs and the map (all taken: questions 1, 2, 3, 5 and 24) · **Model:** Opus · **Status:** written, awaiting review
- **Files:** create `docs/specification-v2.md`; add a row to `docs/README.md`.
- **Form:** same structure as `specification-v1.md` (conventions, enumerations, model, rules, endpoints, architecture, autonomous choices). It **complements** V1: what does not change refers to the V1 section, what changes is rewritten in full.
- **Mandatory content:**
  1. **Conventions**: cursor pagination (`before`) for the feed, souvenirs, comments, conversations; new error codes (complete list, taken from tasks 34 to 59 and 67).
  2. **New enumerations** with labels: `InterestTag`, `Housing`, `CareKind` (`OneOffWalk` « Promenade », `DayCare` « Garde à la journée », `OvernightCare` « Garde avec nuits »), `CarePlace` (`CarerHome` « Chez le gardien », `OwnerHome` « Chez le propriétaire »), `CareRequestStatus`, `CareApplicationOrigin`, `CareApplicationStatus`, `CareStatus`, `DogLegalCategory`, `DogMemberRole` + `Carer` (« Gardien régulier »), `DogMyRole` (`PrimaryOwner` « Propriétaire », `CoOwner` « Copropriétaire », `Carer` « Gardien régulier »), `BroughtAs`, `OrganizationKind`, `ConversationKind`, `FriendshipStatus` (`Pending`, `Accepted`), `FriendshipState` (`None`, `RequestSent`, `RequestReceived`, `Friend`), `SouvenirAudience` (`Members` « Tous les membres », `Friends` « Amis seulement »), `FeedFilter` (`All`, `Nearby` « Autour de moi », `Friends` « Mes amis »), `ReportContentKind`, `ReportType` + `InappropriateContent`, `Spam`, `Harassment`, `PrivacyViolation`, `FeedItemKind`, `PlaceKind`.
  3. **Model**: every new or modified entity of tasks 34 to 59 and 67, with fields, lengths, keys, cascading deletes or detachments.
  4. **Rules**: one section per block (photos, area, reports and removal, blocking, profiles, friends, souvenirs, feed, dog roles with the nine-row rights matrix of task 49, cares, reviews, conversations, map), each rule with its error code.
  5. **Account deletion and suspension**: a complete table of what becomes of each V2 data item.
  6. **Notifications**: a complete table (event, recipients, preference, text), with the new preferences `care` and `social` (the `social` preference also covers friend notifications).
  7. **Endpoints**: one table per lot, as in V1.
  8. **Autonomous choices**: each default value retained for an open question of this plan.
- **Validation:** review by the orchestrator; each rule has an error code or an observable behaviour; no broken link (`grep -o '](.*)' docs/specification-v2.md`, to be checked by hand).
- **Done when:** the project owner validates the document; tasks 34 to 68 refer to it without contradiction.

### Task 33 — Write ADRs 0046 to 0056

- **Side:** `docs` · **Depends on:** 32 (drafting in parallel possible, review afterwards) · **Model:** Opus · **Status:** written, awaiting review
- **Files:** create the eleven ADR files below from `0000-template.md`; add the rows to `docs/adr/README.md`; add "Refined by" or "Partly replaced by" under the header of the ADRs affected (0008, 0010, 0020, 0021, 0026, 0028, 0030, 0032, 0036, 0037, 0042, 0043).
- **Content of each ADR (status "Proposed"):**

| No. | File | Title | Must decide |
| --- | --- | --- | --- |
| 0046 | [`0046-multiple-photos-and-object-storage.md`](adr/0046-multiple-photos-and-object-storage.md) | Multiple photos, thumbnails and object storage in production | `Photo` entity; drafts purged after 24 h; 640 px thumbnail; S3 in production, disk in development and tests; photos always served by the API without authentication (random names); galleries derived from souvenirs. Refines 0010, 0032, 0043 |
| 0047 | [`0047-approximate-area-for-individuals.md`](adr/0047-approximate-area-for-individuals.md) | Approximate area for individuals | Commune + point rounded by the server on a grid of about 2 km (`HomeArea:CellSizeKm`); raw position never stored or logged; label suggested by the phone's reverse geocoding; display as a circle; consent. Refines 0021 |
| 0048 | [`0048-mutual-blocking-and-content-hiding.md`](adr/0048-mutual-blocking-and-content-hiding.md) | Mutual blocking and content hiding | Hiding both ways (profile, dogs all of whose humans are hidden, souvenirs, comments, conversations, map); indistinguishable responses (404 like a deleted account); walks keep the V1 rule; blocking deletes the friendship (ADR 0056). Refines 0037 |
| 0049 | [`0049-content-reports-and-moderation.md`](adr/0049-content-reports-and-moderation.md) | Content reports, removal and moderation screen | Polymorphic target (`contentKind`, `contentId`) with a copy of the content; reversible removal (`removedAt`); reason sent to the author; retention; screen reserved for administrators; link in the `report_created` notification. Refines 0020, 0036 |
| 0050 | [`0050-dog-roles-three-levels.md`](adr/0050-dog-roles-three-levels.md) | Dog roles: three levels of rights | `Carer` replaces `Trusted`; three levels (primary owner = creator, co-owner, regular carer) and the nine-row rights matrix (`DogAccess`, task 49); only the primary invites or removes a co-owner, deletes the dog and hands over their role, which passes to the oldest co-owner if they leave; temporary rights of a care; 10 pending invitations per dog; cap on carer links. Partly replaces 0042 (decision 2 "equal rights" and the rejected "primary owner" alternative) |
| 0051 | [`0051-souvenirs-and-feed.md`](adr/0051-souvenirs-and-feed.md) | Souvenirs and a feed computed on read | A single object; audience `Members` or `Friends` chosen by the author; no copy per subscriber (fan-out); union of queries with a cursor; friends' souvenirs at any distance, `Nearby` and `Friends` filters; automatic cards; default radius. — |
| 0052 | [`0052-unified-messaging.md`](adr/0052-unified-messaging.md) | Unified messaging | `Conversation` and `ConversationMember` entities; messages attached to a conversation; rule for opening a private conversation (friends, or a shared walk or care request; otherwise a friend request, ADR 0056, with no separate "message request"); read markers; **ADR 0008 confirmed** (15 s refresh in an open conversation, on return to the tab, push). Refines 0008 |
| 0053 | [`0053-care-between-members.md`](adr/0053-care-between-members.md) | Care between members | Request, applications, confirmed care; weekly recurrence through the logic of `WeeklyRecurrence`; automatic end by scheduled job; request lock on acceptance; double-blind reviews. — |
| 0054 | [`0054-unified-map-and-typed-organizations.md`](adr/0054-unified-map-and-typed-organizations.md) | Unified map and typed organizations | `GET /places` endpoint next to `GET /walks`; pin kinds and color tokens; `OrganizationKind` with an exact point; Panel and List views kept. Refines 0021, 0028, 0030 |
| 0055 | [`0055-five-tab-navigation.md`](adr/0055-five-tab-navigation.md) | Five-tab navigation | Files `index` (Map), `feed` (Feed), `mine` (Agenda), `inbox` (Discussions), `profile`; sort order checked; "walk thread" renamed "walk discussion". Refines 0026, 0028 |
| 0056 | [`0056-friends-and-friend-requests.md`](adr/0056-friends-and-friend-requests.md) | Friends and friend requests | `Friendship` entity (requester, addressee, status `Pending` or `Accepted`, message ≤ 300); one request per pair; silent ignoring (`IgnoredAt`); blocked or blocking indistinguishable from ignored; blocking deletes the friendship; at most 30 pending sent requests; social proof (friends in common, walks together, "walked with"); suggestions; list visible to friends only, count public; a single kind of request, which replaces the message request; "follow" postponed to V3 (professional pages). Refines 0037 |

- **Validation:** each ADR has the four sections and at least one rejected alternative; the index lists 0046 to 0056; the ADRs affected carry the cross-reference line.
- **Done when:** the project owner has reviewed; the ADRs stay "Proposed" until their validation.

---

## Lot 1 — Foundations

**Done when:** in the simulator, one adds a cover then deletes it, deletes one's profile photo, sets one's area (only the commune is displayed), reports a message of a walk discussion, the administrator removes it, and a blocked user no longer sees the profile of the person who blocked them.

### Task 34 — Multiple photos, thumbnails, deletion of a single photo

- **Side:** `api` · **Depends on:** 32, 33 · **Model:** Opus
- **Create:** `api/src/Uzu.Api/Features/Photos/Photo.cs` (entity and configuration), `Features/Photos/PhotoContracts.cs`, `Features/Photos/DraftPhotoPurgeJob.cs`, migration `AddPhotosAndCovers`, tests `api/tests/Uzu.Api.Tests/Photos/PhotoDraftTests.cs`, `Photos/PhotoThumbnailTests.cs`, `Photos/PhotoRemovalTests.cs`.
- **Modify:** `Features/Photos/PhotoEndpoints.cs`, `PhotoProcessor.cs`, `PhotoProcessingOptions.cs`, `PhotoUrls.cs`, `Features/Users/User.cs`, `UserResponses.cs`, `AccountDeletion.cs`, `Infrastructure/Persistence/UzuDbContext.cs`, `Infrastructure/Jobs/BackgroundJobsService.cs`, `Infrastructure/Http/RateLimiting.cs`, `Program.cs`, `api/README.md`, `docs/deployment.md` (S3 storage in production, `Storage__*` variables), `api/deploy/docker-compose.production.example.yml`.
- **Interfaces:**
  - `Photo`: `Id`, `UploaderId` (null if account deleted), `FileName` (cleaned original), `ThumbnailFileName`, `Width`, `Height` (of the original after processing), `Position`, `CreatedAt`, `RemovedAt` (removal by an administrator), `PurgedAt` (internal: files erased after a removal, set by the job of task 62); the attachments (`SouvenirId`, `OrganizationId`; at most one of the two) arrive in tasks 44 and 58. No attachment = draft. Index on (`UploaderId`, `CreatedAt`) for drafts.
  - `User.CoverPhotoFileName`; `MeResponse` and `PublicUserResponse` gain `coverUrl`. The cover (`PUT /me/cover`) and the avatar (`PUT /me/photo`, V1) remain `User` fields, with no `Photo` entity and no thumbnail; a dog's photo remains the V1 field `Dog.photoFileName`.
  - `PhotoResponse { id, url, thumbnailUrl, width, height }`; URLs are relative paths (`/photos/...`), served without authentication under a random name, as in V1; in production the S3 bucket is private and the API relays the bytes.
  - `POST /photos` (multipart, creates a draft), `DELETE /photos/{id}` (draft of its uploader), `PUT /me/cover`, `DELETE /me/cover`, `DELETE /me/photo`, `PUT /dogs/{id}/photo` and `DELETE /dogs/{id}/photo`.
  - Settings `Photos:ThumbnailSide` (640), `Photos:DraftLifetime` (24 h), `Photos:MaxDraftsPerUser` (20), `Photos:RemovedRetention` (90 days; used by the job of task 62).
- **Steps:** 1. entity and migration; 2. thumbnail produced by `PhotoProcessor` in the same pass as the cleaning (ADR 0032), under the same one-at-a-time processing limit, with the format of the cleaned original and without enlarging an image smaller than 640 px; 3. endpoints; 4. purge job added to `BackgroundJobsService`; 5. `uploadDraftPhoto` and `uploadMyCover` in `SensitiveEndpoints`; 6. README and deployment guide. A file is erased from storage only after the transaction that deletes its reference has committed.

| Rule | Test |
| --- | --- |
| An unattached draft is deleted (row and files) after 24 h | `PhotoDraftTests.Draft_older_than_lifetime_is_purged` |
| 21st pending draft: 409 `photo.draft_limit` | `PhotoDraftTests.Twenty_first_draft_is_refused` |
| The thumbnail has at most 640 px on the long side and keeps the proportions | `PhotoThumbnailTests.Thumbnail_fits_side_and_keeps_ratio` |
| The thumbnail uses the format of the cleaned original | `PhotoThumbnailTests.Thumbnail_keeps_original_format` |
| An image smaller than 640 px is not enlarged | `PhotoThumbnailTests.Small_image_is_not_enlarged` |
| The thumbnail has no metadata, like the original | `PhotoThumbnailTests.Thumbnail_has_no_metadata` |
| Deleting someone else's draft, or a draft that is already attached: 404 `photo.not_found` | `PhotoRemovalTests.Cannot_delete_someone_elses_draft` |
| `DELETE /me/photo` and `DELETE /me/cover` clear the field and erase the file after commit; they are idempotent | `PhotoRemovalTests.Deleting_avatar_and_cover_removes_files` |
| `PUT` and `DELETE /dogs/{id}/photo` reserved to the owners (primary owner or co-owner, `CanEdit` of task 49): 403 `dog.forbidden` otherwise | `PhotoRemovalTests.Only_owner_deletes_dog_photo` |
| Account deletion erases the cover and the drafts, files included | `PhotoRemovalTests.Account_deletion_removes_cover_and_drafts` |
| Same behaviour with S3 storage | `S3PhotoApiTests` (cases added for draft and thumbnail) |

- **Validation:** standard API; `dotnet test --filter "FullyQualifiedName~Photos"` → green.
- **Done when:** tests green, `openapi.json` regenerated, README describes drafts, thumbnails and purge.

### Task 35 — Approximate area

- **Side:** `api` · **Depends on:** 34 · **Model:** Opus
- **Create:** `Features/Users/HomeArea.cs` (grid rounding), `Features/Users/HomeAreaOptions.cs`, `Features/Users/HomeAreaEndpoints.cs`, `Features/Users/HomeAreaContracts.cs`, migration `AddHomeArea`, tests `Users/HomeAreaTests.cs`, `Users/HomeAreaGridTests.cs`.
- **Modify:** `Features/Users/User.cs` (`HomeArea` as `geography(Point, 4326)`, `HomeAreaLabel`; the label is set if and only if the area is), `UserResponses.cs`, `Program.cs`, `appsettings.json`, `api/README.md`.
- **Interfaces:**
  - `PUT /me/home-area { latitude, longitude, label }` → `HomeAreaResponse { label, latitude, longitude, radiusMeters }` (cell center); `DELETE /me/home-area`.
  - `MeResponse.homeArea` (`HomeAreaResponse`, null) ; `PublicUserResponse.homeAreaLabel` (label only).
  - `radiusMeters` is **half the diagonal of the grid cell** (about 1,414 m for a 2 km cell): the displayed circle always contains the true position.
  - Settings `HomeArea:CellSizeKm` (2, from 1 to 10), `Map:DefaultLatitude` and `Map:DefaultLongitude` (Seppois-le-Haut: the reader's point when there is neither a position nor an area, used by the feed and the map, tasks 46 and 59).
- **Steps:** 1. deterministic grid: latitude step = size / 111.32 km; the latitude is snapped to its cell, then the longitude step is computed on the snapped latitude, so that every point of a cell gives the same center; 2. rounding before any write; 3. no received coordinate in logs or validation errors (message without the value); 4. `DELETE /me/home-area` clears the area and the label **and turns "show me on the map" off** (`CarerProfile.ShowOnMap` set back to false; the carer profile arrives in task 40, which adds the test); care requests already published keep their copied cell (task 50); 5. README.

| Rule | Test |
| --- | --- |
| The stored point is the cell center, never the received point | `HomeAreaTests.Stored_point_is_cell_center` |
| Two points of the same cell give the same center | `HomeAreaGridTests.Points_in_same_cell_share_center` |
| The center is within half a diagonal of the received point | `HomeAreaGridTests.Center_is_within_half_diagonal` |
| `radiusMeters` is half the cell diagonal | `HomeAreaGridTests.Radius_is_half_diagonal` |
| Latitude outside [-90, 90] or longitude outside [-180, 180]: 400 `validation.failed`, without echoing the value | `HomeAreaTests.Invalid_coordinates_are_rejected_without_echo` |
| Label of 2 to 80 characters | `HomeAreaTests.Label_length_is_enforced` |
| The public profile gives only the label | `HomeAreaTests.Public_profile_exposes_label_only` |
| `DELETE` clears the area and the label | `HomeAreaTests.Delete_clears_home_area` |
| Clearing the area turns "show me on the map" off | `CarerProfileTests.Clearing_area_turns_off_show_on_map` (written in task 40) |
| Account deletion erases the area and the label | `HomeAreaTests.Account_deletion_erases_area` |

- **Validation:** standard API; `dotnet test --filter "FullyQualifiedName~HomeArea"`.
- **Done when:** tests green, contract regenerated, README describes the grid and the settings.

### Task 36 — Content reports and removal by the administrator

- **Side:** `api` · **Depends on:** 35 · **Model:** Opus
- **Create:** `Features/Reports/ReportableContent.cs` (`IReportableContent` interface per kind: author, copy, whether the reporter can read it, removal, restoration; registry), `Features/Reports/MessageReportableContent.cs`, migration `AddContentReports`, tests `Reports/ContentReportTests.cs`, `Admin/ContentRemovalTests.cs`.
- **Modify:** `Features/Reports/Report.cs` (`ContentKind`, `ContentId` without a foreign key, `ContentSnapshot` ≤ 2,000, new `ReportType` values `InappropriateContent`, `Spam`, `Harassment`, `PrivacyViolation`; index on (`ContentKind`, `ContentId`)), `ReportEndpoints.cs`, `ReportNotifier.cs` (`url` field `uzu://admin/reports/{id}`), `Features/Admin/AdminEndpoints.cs`, `AdminContracts.cs` (`AdminReportResponse` gains `contentKind`, `contentId`, `contentSnapshot`, `content { exists, removedAt, purged, currentText, photos[] }`, null without content), `Features/Messages/Message.cs` (`RemovedAt`), `MessageContracts.cs` (`removed: true`, empty text), `MessageEndpoints.cs`, `Features/Notifications/NotificationRequest.cs`, `NotificationTexts.cs`, `Common/ErrorCodes.cs`, `Program.cs`.
- **Interfaces:**
  - `POST /reports` additionally accepts `{ contentKind, contentId }`, which is exclusive of the V1 targets (`targetUserId`, `targetDogId`, `walkId`; both forms together: 400 `validation.failed`); `targetUserId` is then filled with the content author; every `ReportType` is accepted with every target.
  - `GET /admin/reports` and `GET /admin/reports/{id}` (new) return the copy and the current state of the content.
  - `POST /admin/reports/{id}/remove-content { reason }` (reason of 3 to 500 characters), `POST /admin/reports/{id}/restore-content`.
  - Notification `content_removed` to the author: « Contenu retiré » / « Un de tes contenus a été retiré : {motif}. » (category `Administration`, always sent, no link).
  - Reportable kinds (`ReportContentKind`): `Message` (this task), then `Souvenir` and `Photo` (task 44), `Comment` (45), `CareRequest` (50), `Review` (52), `FriendRequest` (67) and, for the photos of an organization, `Photo` again (task 58).
- **Steps:** 1. registry of kinds, only `Message` in lot 1; 2. copy taken at report creation (the text, and for a photo its file names; it never changes afterwards, even if the author edits or deletes the content; an administrator reads a private message only through a report that targets it); 3. reversible removal; 4. removal hides the content from everyone except administrators; removing twice is idempotent and notifies once; 5. retention: the files of removed content are erased when all its reports are `Closed`, at the latest 90 days (`Photos:RemovedRetention`) after the removal, and the text copy stays with the report; the job that does this is **not in this task**: lot 1 has no removable content with files (a message has none), and the specification does not place it in a task of its own, so it is written in **task 62** (see there); this task only provides `report.content_purged` and the `purged` flag of the content, tested by setting `PurgedAt` directly; 6. content deleted by its author is erased at once, files included, and only the text copy remains (the 90-day retention concerns content removed by an administrator only).

| Rule | Test |
| --- | --- |
| Reporting content one cannot read (hidden, removed, invisible): 404 with the code of the content kind: `conversation.not_found` (`Message`), `souvenir.not_found`, `photo.not_found`, `comment.not_found`, `care.not_found` (`CareRequest`), `review.not_found`, `friend.not_found` (`FriendRequest`); each code is added with its kind | `ContentReportTests.Cannot_report_unreadable_content` |
| One open report (`Open` or `Reviewed`) per person and per content: 409 `report.duplicate` | `ContentReportTests.Second_open_report_is_refused` |
| The copy keeps the text at report time | `ContentReportTests.Snapshot_keeps_original_text` |
| Reporting one's own content: 409 `report.self` | `ContentReportTests.Cannot_report_own_content` |
| Content target together with a V1 target: 400 `validation.failed` | `ContentReportTests.Content_and_v1_targets_are_exclusive` |
| A removed message shows as `removed`, without text, for everyone | `ContentRemovalTests.Removed_message_is_hidden_to_members` |
| The author receives `content_removed` with the reason, never the reporter | `ContentRemovalTests.Author_is_told_without_reporter` |
| Restoring gives the content back; removing twice is idempotent | `ContentRemovalTests.Restore_and_idempotent_remove` |
| Removing or restoring when the report targets no content, or the content no longer exists: 409 `report.no_content` | `ContentRemovalTests.No_content_is_refused` |
| Restoring content whose files are already erased: 409 `report.content_purged` | `ContentRemovalTests.Restore_after_purge_is_refused` |
| A non-administrator gets 403 `admin.forbidden` | `ContentRemovalTests.Non_admin_cannot_remove` |
| `report_created` carries the link to the report and still gives only the category | `ContentReportTests.Admin_notification_has_link` |

- **Validation:** standard API; `dotnet test --filter "FullyQualifiedName~Report|FullyQualifiedName~ContentRemoval"`.
- **Done when:** tests green; the specification lists the reportable kinds added by tasks 44, 45, 50, 52, 58 and 67.

### Task 37 — Mutual blocking

- **Side:** `api` · **Depends on:** 36 · **Model:** Sonnet (high effort)
- **Create:** `Features/Blocks/BlockQueries.cs` (`IsBlockedEitherWayAsync(db, a, b)`, `HiddenUserIds(db, viewerId)` as `IQueryable<Guid>`), tests `Blocks/BlockVisibilityTests.cs`.
- **Modify:** `Features/Users/UserEndpoints.cs`, `Features/Dogs/DogEndpoints.cs`, `DogResponse.cs`, `Features/Messages/MessageEndpoints.cs`, `MessageContracts.cs` (`hidden: true` for the reader who blocked the author or was blocked), `api/README.md`.
- **Scope:** a block hides, both ways, the profile, souvenirs, comments, paws, reviews, care requests, direct and care conversations, friend lists, suggestions, social proof and presence on the map; the blocked person is not told and cannot guess (responses are those of a deleted account or of non-existent content). Tasks 40 to 59 and 67 apply it through `BlockQueries`. Walks keep the V1 rule (`hasBlockedParticipant`, registration refused with `walk.full`, walk discussion readable by its members); only the messages of a hidden person are masked there.

| Rule | Test |
| --- | --- |
| `GET /users/{id}`: 404 `user.not_found` if either has blocked the other, both ways | `BlockVisibilityTests.Profile_is_hidden_both_ways` |
| `GET /dogs/{id}`: hidden humans disappear from `members`; 404 `dog.not_found` if all are hidden | `BlockVisibilityTests.Dog_hides_blocked_humans` |
| Messages of a hidden person: `hidden`, without text or author | `BlockVisibilityTests.Messages_of_hidden_user_are_masked` |
| V1 rules for walks unchanged (`hasBlockedParticipant`, `walk.full`) | existing `BlockTests` green |
| Unblocking makes everything visible again | `BlockVisibilityTests.Unblock_restores_visibility` |

- **Validation:** standard API; `dotnet test --filter "FullyQualifiedName~Block"`.
- **Done when:** tests green; `BlockQueries` documented in the README as the mandatory path.

### Task 38 — Mobile: photos, cover, deletion of a single photo

- **Side:** `mobile` · **Depends on:** 34 to 37 merged · **In parallel with:** 39 · **Model:** Sonnet
- **Create:** `mobile/src/api/photos.ts`, `src/components/PhotoGrid.tsx`, `src/components/PhotoViewer.tsx` (full screen, swipe, « Supprimer » and « Signaler » actions depending on rights), tests `src/components/__tests__/PhotoGrid.test.tsx`, `src/components/__tests__/PhotoViewer.test.tsx`.
- **Modify:** `src/api/schema.d.ts` (regenerated), `src/api/types.ts`, `src/api/photoUpload.ts`, `src/lib/photoPicker.ts` (bounded multiple selection), `src/components/PhotoPicker.tsx` (« Supprimer la photo » action), `src/components/index.ts`, `src/app/(app)/edit-profile.tsx` (cover), `src/components/DogForm.tsx` (delete the photo), `src/strings/fr.ts` (`photo` block), `src/__tests__/profile.test.tsx`, `src/lib/__tests__/` (picker test).
- **Rules and tests:** deleting asks for confirmation (`PhotoViewer.test.tsx`); multiple selection stops at the limit passed (`photoPicker` test); error `photo.draft_limit` translated (`profile.test.tsx`); the grid shows thumbnails and opens the original (`PhotoGrid.test.tsx`).
- **Validation:** standard mobile; `npm test -- Photo profile`.
- **Done when:** cover added and deleted in the simulator; avatar and dog photo deletable.

### Task 39 — Mobile: area, reporting a message, hidden profile

- **Side:** `mobile` · **Depends on:** 34 to 37 merged · **In parallel with:** 38 · **Model:** Sonnet
- **Create:** `src/app/(app)/home-area.tsx` (map with `MeetingPointPicker`, suggested label, circle of the saved area, privacy explanation), `src/api/homeArea.ts`, `src/lib/reverseGeocode.ts` (`expo-location` `reverseGeocodeAsync`, no third-party service; editable label), tests `src/__tests__/home-area.test.tsx`, `src/lib/__tests__/report.test.ts`.
- **Modify:** `src/lib/report.ts` (content kinds, `message` first), `src/app/(app)/report.tsx` (content categories), `src/api/reports.ts`, `src/app/(app)/walks/[id]/messages.tsx` (long press: « Signaler »; `removed` and `hidden` messages), `src/components/MessageBubble.tsx`, `src/app/(app)/users/[id].tsx` (404: « Ce profil n'est pas disponible »), `src/app/(app)/(tabs)/profile.tsx` (« Ma zone » entry), `src/app/(app)/_layout.tsx`, `src/strings/fr.ts` (`homeArea`, `report` blocks), `src/__tests__/moderation.test.tsx`, `src/__tests__/thread.test.tsx`.
- **Rules and tests:** the position sent is never displayed as such, only the circle returned by the API is (`home-area.test.tsx`); location refused: the map stays usable (`home-area.test.tsx`); removed message: « Message retiré par la modération » (`thread.test.tsx`); hidden message: « Message masqué » (`thread.test.tsx`).
- **Validation:** standard mobile; `npm test -- home-area moderation thread report`.
- **Done when:** lot 1 scenario played in the simulator.

---

## Lot 2 — Rich profiles and friends

**Done when:** a member without a dog fills in their profile (cover, « À propos », interests, commune) and their « Je peux garder des chiens » block; another member sees this profile with « Membre depuis », « Actif récemment », the number of walks and of walk buddies; a dog's page shows « Il adore », its walk buddies and its birthday; a member sends a friend request with a short message, the other accepts it from « Mes amis », then a third member sees on their profile the number of friends in common, the walks done together and « a marché avec {friend} ».

Tasks 67 and 68 (friends) have out-of-order numbers: see the introduction. They are written after task 43.

### Task 40 — Rich human profile and carer profile

- **Side:** `api` · **Depends on:** 37 · **Model:** Opus
- **Create:** `Features/Users/InterestTag.cs`, `Features/Users/CarerProfile.cs`, `Features/Users/CarerProfileEndpoints.cs`, `Features/Users/CarerProfileContracts.cs`, `Features/Users/UserStats.cs` (walks done, walk buddies), migration `AddRichProfiles`, tests `Users/RichProfileTests.cs`, `Users/CarerProfileTests.cs`, `Users/UserStatsTests.cs`, `Users/LastActiveTests.cs`.
- **Modify:** `Features/Users/User.cs` (`InterestTags`, `LastActiveOn`, `ShowLastActive` true by default, `Bio` raised to 1,000), `UpdateMeRequest.cs`, `UserResponses.cs`, `UserEndpoints.cs`, `Infrastructure/Auth/AccountStatusMiddleware.cs` (`LastActiveOn` updated at most once a day), `AccountDeletion.cs`, `AccountSuspension.cs`, `Program.cs`, `api/README.md`.
- **Interfaces:**
  - `InterestTag`: twelve values, identical to the specification (§2): `Hiking`, `Canicross`, `Training`, `Agility`, `Swimming`, `Nature`, `CityWalks`, `Puppies`, `SeniorDogs`, `Adoption`, `Photography`, `DogSports`.
  - `CarerProfile` (deleted with the human): `UserId` (key), `IsAvailable`, `ShowOnMap` (false by default, requires an area), `CareKinds` (list of `CareKind`), `Places` (list of `CarePlace`, optional), `AcceptedSizes` (list of `DogSize`), `Housing` (`House`, `Apartment`, `Other`; null), `HasEnclosedGarden`, `OtherAnimals` (≤ 200), `UsualDays` (list of .NET `DayOfWeek`, serialized by name, no duplicates), `Note` (≤ 500), `UpdatedAt`. `CarerProfileResponse` is every field except `UserId`.
  - `GET /me/carer-profile` (an empty profile, `isAvailable` false, if none exists: no error), `PUT /me/carer-profile` (replaces it entirely), `DELETE /me/carer-profile`.
  - `PATCH /me`: `bio`, `interestTags` (≤ 8, no duplicate), `showLastActive`.
  - `PublicUserResponse`: `coverUrl`, `bio`, `interestTags`, `homeAreaLabel`, `memberSince` (account creation date), `activeRecently` (boolean), `stats { walksDone, walkBuddies }`, `carerProfile` (null if absent, unavailable, or if the account is suspended), and the dogs the person owns (primary owner or co-owner), each with its humans. Reviews arrive in task 52, friends and social proof in task 67, `canMessage` in task 56.
  - `GET /me/walk-buddies?limit` (20 by default, 50 at most) → `WalkBuddyResponse { user, sharedWalks }`: humans I walked with, sorted by shared walks (visible to oneself only).

| Rule | Test |
| --- | --- |
| Walk done = started, not cancelled, and the person is its organizer or the human of an `Accepted` registration | `UserStatsTests.Walk_done_definition` |
| Buddy = another human present on a walk done, with no date limit; deleted and hidden accounts excluded | `UserStatsTests.Buddies_exclude_deleted_and_hidden` |
| `activeRecently` true if active within 7 days and `showLastActive` true; no exact date ever exposed | `LastActiveTests.Active_recently_is_coarse_and_optional` |
| `LastActiveOn` written at most once a day | `LastActiveTests.Last_active_written_once_a_day` |
| `ShowOnMap` without an area: 409 `carer.home_area_required` | `CarerProfileTests.Show_on_map_requires_home_area` |
| Clearing the area (task 35) turns `ShowOnMap` back off | `CarerProfileTests.Clearing_area_turns_off_show_on_map` |
| Available without a size or a care kind: 400 `validation.failed` | `CarerProfileTests.Available_requires_sizes_and_kinds` |
| `GET` without a profile gives an empty profile; the public profile shows `carerProfile` only if it exists and is available | `CarerProfileTests.Empty_profile_and_public_visibility` |
| More than 8 interests, or a duplicate: 400 `validation.failed` | `RichProfileTests.Interest_tags_are_bounded` |
| Account deletion deletes the carer profile and erases interests and last-active data | `CarerProfileTests.Account_deletion_removes_carer_profile` |
| Suspension: the profile stays visible as in V1, the carer profile is kept but absent from the profile and the map | `CarerProfileTests.Suspension_hides_carer_profile` |
| Profile of a hidden person: 404 `user.not_found` (task 37) | `RichProfileTests.Hidden_user_profile_is_not_found` |

- **Validation:** standard API; `dotnet test --filter "FullyQualifiedName~Users"`.
- **Done when:** tests green; `InterestTag` list identical to the specification.

### Task 41 — Rich dog profile

- **Side:** `api` · **Depends on:** 40 · **Model:** Sonnet
- **Create:** `Features/Dogs/DogBuddies.cs`, migration `AddDogFavorites`, tests `Dogs/DogFavoritesTests.cs`, `Dogs/DogBuddiesTests.cs`.
- **Modify:** `Features/Dogs/Dog.cs` (`FavoriteToy`, `FavoriteTreat`, `FavoriteTerrain` ≤ 60 each, `LegalCategory` `None` by default / `Category1` / `Category2`), `DogRequests.cs`, `DogResponse.cs`, `DogEndpoints.cs`, `api/README.md`.
- **Interfaces:**
  - `DogSummaryResponse { id, name, photoUrl, size, legalCategory }` (new; the category drives the muzzle reminder shown by the app).
  - `DogResponse` gains `favoriteToy`, `favoriteTreat`, `favoriteTerrain`, `legalCategory` (`myRole` and `members[].isPrimary` arrive in task 49).
  - `GET /dogs/{id}/buddies?limit` (6 by default, 20 at most) → `[DogBuddyResponse { dog: DogSummaryResponse, sharedWalks }]`.

| Rule | Test |
| --- | --- |
| Buddy = another `Accepted` dog on a walk done where this dog was `Accepted`; sorted by shared walks then most recent | `DogBuddiesTests.Buddies_ranked_by_shared_walks` |
| A dog all of whose humans are hidden does not appear | `DogBuddiesTests.Hidden_dogs_are_excluded` |
| « Il adore » fields optional, 60 characters at most (400 `validation.failed` beyond) | `DogFavoritesTests.Favorites_are_bounded` |
| `LegalCategory` editable by an owner (primary or co-owner) only; a carer gets 403 `dog.forbidden` once task 49 exists | `DogFavoritesTests.Only_owner_sets_category` |

- **Validation:** standard API; `dotnet test --filter "FullyQualifiedName~Dogs"`.
- **Done when:** tests green, contract regenerated.

### Task 42 — Mobile: human profile and carer profile

- **Side:** `mobile` · **Depends on:** 40, 41 merged · **In parallel with:** 43 · **Model:** Sonnet
- **Create:** `src/components/ProfileHeader.tsx` (cover, avatar, name, commune, member since, recently active), `src/components/ProfileStats.tsx`, `src/components/CarerCard.tsx`, `src/components/TagList.tsx`, `src/app/(app)/carer-profile.tsx`, tests `src/__tests__/rich-profile.test.tsx`, `src/__tests__/carer-profile.test.tsx`.
- **Modify:** `src/app/(app)/users/[id].tsx`, `src/app/(app)/(tabs)/profile.tsx`, `src/app/(app)/edit-profile.tsx` (« À propos », interests, « Montrer quand je suis actif »), `src/api/profile.ts`, `src/api/enums.ts`, `src/app/(app)/_layout.tsx`, `src/strings/fr.ts` (`profile`, `carer` blocks).
- **Rules and tests:** a profile without a dog shows the carer block first (`rich-profile.test.tsx`); « Me montrer sur la carte » disabled without an area, with a link to « Ma zone » (`carer-profile.test.tsx`); labels of all `InterestTag` values present (`src/strings/__tests__`).
- **Validation:** standard mobile; `npm test -- rich-profile carer-profile`.
- **Done when:** human profile of the lot 2 scenario conforming, in light and dark. The friend button and the social proof of this same screen arrive in task 68.

### Task 43 — Mobile: enriched dog page

- **Side:** `mobile` · **Depends on:** 40, 41 merged · **In parallel with:** 42 · **Model:** Sonnet
- **Create:** `src/components/DogBuddies.tsx`, `src/components/BirthdayBadge.tsx`, tests `src/__tests__/dog-profile.test.tsx`.
- **Modify:** `src/app/(app)/dogs/[id]/index.tsx`, `src/components/DogForm.tsx`, `src/components/DogCard.tsx`, `src/components/ParticipantRow.tsx` (badge « Catégorie 1/2 · muselière »), `src/api/dogs.ts`, `src/lib/age.ts` (birthday today, this week), `src/api/enums.ts`, `src/strings/fr.ts` (`dog` block), `src/lib/__tests__/age.test.ts`.
- **Rules and tests:** a 29 February birthday shown on the 28th in non-leap years (`age.test.ts`); the reminder « Laisse et muselière obligatoires » shown for a category 1 or 2 dog (`dog-profile.test.tsx`).
- **Validation:** standard mobile; `npm test -- dog-profile age`.
- **Done when:** dog page of the lot 2 scenario conforming.

### Task 67 — Friends: requests, list, suggestions, social proof

- **Side:** `api` · **Depends on:** 37 (blocking), 40 (rich profile), 41 (it comes after in the lot 2 API queue) · **Model:** Opus
- **Why this number:** task added to lot 2 after the plan was written; it runs before 44, which depends on it.
- **Create:** `api/src/Uzu.Api/Features/Friends/Friendship.cs` (entity, `FriendshipStatus` enumeration, configuration), `FriendEndpoints.cs`, `FriendContracts.cs`, `FriendOptions.cs`, `FriendQueries.cs` (`FriendIdsOf(db, userId)`, `AreFriendsAsync(db, a, b)`: mandatory path, like `BlockQueries`, which already exclude deleted, suspended and hidden accounts), `SocialProof.cs`, `FriendSuggestions.cs`, `FriendRequestReportableContent.cs`, migration `AddFriendships` (with indexes on addressee and requester by status), tests `api/tests/Uzu.Api.Tests/Friends/FriendRequestTests.cs`, `FriendRemovalTests.cs`, `FriendBlockTests.cs`, `FriendSuggestionTests.cs`, `SocialProofTests.cs`, `FriendNotificationTests.cs`, `FriendAccountTests.cs`.
- **Modify:** `Features/Users/UserResponses.cs`, `UserEndpoints.cs`, `AccountDeletion.cs`, `AccountSuspension.cs`, `Features/Blocks/BlockEndpoints.cs` (blocking acts on friendship), `Features/Notifications/NotificationRequest.cs`, `NotificationTexts.cs`, `NotificationPreferences.cs` (`Social` preference, which task 45 reuses), `NotificationContracts.cs`, `Features/Reports/ReportableContent.cs` (`FriendRequest` kind), `Infrastructure/Http/RateLimiting.cs` (`sendFriendRequest`, `acceptFriendRequest` in `SensitiveEndpoints`), `Infrastructure/Persistence/UzuDbContext.cs`, `Program.cs`, `appsettings.json` (`Friends:MaxPendingSent` 30), `Common/ErrorCodes.cs`, `api/README.md`.
- **Interfaces:**
  - `Friendship`: `Id`, `RequesterId`, `AddresseeId` (deleted with either human), `PairKey` (both ids sorted, `{smaller}_{larger}`, `N` format, unique: one row per pair), `Status` (`Pending`, `Accepted`), `Message?` (≤ 300), `MessageRemovedAt?` (message removed by an administrator: the request stays, without its message), `CreatedAt`, `AcceptedAt?`, `IgnoredAt?` (request ignored by its addressee, or created already ignored when either has blocked the other; it disappears from the addressee's received requests, the sender still sees it "sent").
  - `POST /friend-requests { userId, message? }` → `FriendRequestResultResponse { friendshipId, state }` (`RequestSent`, or `Friend` if the request crosses a received one); `POST /friend-requests/{id}/accept`; `POST /friend-requests/{id}/ignore`; `DELETE /friend-requests/{id}` (cancels a sent request); `DELETE /friends/{userId}` (removes a friend).
  - Lists (opaque cursor, `{ items, next }`): `GET /me/friends` and `GET /users/{id}/friends` (the person's friends, reserved to the person and their friends) → `FriendResponse { friendshipId, user, friendsSince }`, sorted by most recent friendship; `GET /me/friend-requests?direction=Received|Sent` → `FriendRequestResponse { id, direction, user (the other person), message (null, and null if removed), createdAt }`: **`Received` excludes ignored requests, `Sent` includes them** (the sender must not see the difference); `GET /me/friend-suggestions?limit` (20 by default, 50 at most) → `[FriendSuggestionResponse { user, reason, walksTogether, mutualFriendCount }]` (`reason`: `WalkedTogether` or `FriendsOfFriends`).
  - `PublicUserResponse` gains `friendCount`, `friendshipState` (`None`, `RequestSent`, `RequestReceived`, `Friend`; a request I ignored counts as `None`), `friendshipId?` and `socialProof?` (null on one's own profile): `{ mutualFriendCount, mutualFriends[≤ 3], walksTogether, friendsWhoWalkedWith { count, friends[≤ 3] } }`.
  - Notifications `friend_request` (« Nouvelle demande d'ami » / « {nom} veut devenir ton ami. », link `uzu://friends`) and `friend_accepted` (« Demande acceptée » / « {nom} et toi êtes amis. », link `uzu://users/{id}`), preference `social`.
- **Steps:** 1. entity, migration, `FriendQueries`; 2. send, accept, ignore, cancel, remove; 3. effect of blocking (friendship and requests between the two are handled in `BlockEndpoints`); 4. list, suggestions, social proof; 5. notifications, rate limits, reporting of the message; 6. effects of account suspension and deletion; 7. README.

| Rule | Test |
| --- | --- |
| One request per pair: asking someone who already has a request from me (ignored included) gives 409 `friend.already_requested`; asking a friend gives 409 `friend.already_friends` | `FriendRequestTests.One_request_per_pair` |
| Asking someone who already asked me: we become friends at once (`state = Friend`), and the first person is notified (`friend_accepted`) | `FriendRequestTests.Crossing_requests_make_friends` |
| Request to oneself: 409 `friend.self` | `FriendRequestTests.Cannot_request_self` |
| Message optional, 300 characters at most (400 `validation.failed` beyond); addressee unknown, deleted or hidden: 404 `user.not_found` | `FriendRequestTests.Message_is_optional_and_bounded` |
| Accepting: the addressee only; they become friends; otherwise (unknown request, not the addressee) 404 `friend.not_found` | `FriendRequestTests.Only_addressee_accepts` |
| Ignoring is silent: no notification, the sender still sees "sent", the call is idempotent | `FriendRequestTests.Ignore_is_silent_for_sender` |
| After ignoring, the sender cannot send again (409 `friend.already_requested`); the addressee can still accept the request they ignored (directly, or by sending a request in turn, which is a crossing) | `FriendRequestTests.Ignored_cannot_be_resent_but_addressee_can_accept` |
| `GET /me/friend-requests`: `Received` excludes ignored requests, `Sent` includes them | `FriendRequestTests.Directions_and_ignored_visibility` |
| At most 30 pending sent requests, ignored included: 31st gives 409 `friend.pending_limit`; accepting or cancelling frees one | `FriendRequestTests.Pending_sent_cap` |
| Cancelling a sent request: the sender only (a third party: 404 `friend.not_found`); a new request is possible afterwards; cancel-then-resend creates a new notified request, bounded by the rate limit and by the cap of 30 pending requests | `FriendRemovalTests.Sender_cancels_request_and_can_resend` |
| Removing a friend: either of the two, without notification; the row disappears; removing someone who is not a friend: 404 `friend.not_found` | `FriendRemovalTests.Remove_friend_is_silent` |
| Blocked or blocking, sending: responds as a success (`RequestSent`), the row is created already ignored, nothing is notified, no friendship is created even if a request from the other person already exists (it stays ignored); indistinguishable from an ignored request | `FriendBlockTests.Blocked_request_is_indistinguishable_from_ignored` |
| Blocked or blocking, accepting: 404 `friend.not_found` | `FriendBlockTests.Accept_with_block_is_not_found` |
| Blocking deletes the friendship and the blocker's requests; the blocked person's requests to the blocker become ignored; unblocking recreates nothing | `FriendBlockTests.Block_removes_friendship_and_requests` |
| Friend lists, counts and suggestions exclude deleted, suspended and hidden accounts | `FriendRemovalTests.Lists_exclude_hidden_and_suspended` |
| `GET /users/{id}/friends` reserved to the person and their friends: otherwise 403 `friend.list_private` | `SocialProofTests.Friend_list_is_friends_only` |
| `friendCount` visible to all members, hidden and suspended accounts excluded | `SocialProofTests.Friend_count_is_public_and_clean` |
| Friends in common = my friends who are also their friends, three names at most | `SocialProofTests.Mutual_friends` |
| Walks done together: walks done (definition of task 40) where we were both present | `SocialProofTests.Walks_together` |
| "Walked with": my friends who did at least one walk with this person, with their count, three names at most | `SocialProofTests.Friends_who_walked_with` |
| No social proof on one's own profile; hidden profile: 404 (task 37) | `SocialProofTests.No_social_proof_on_own_profile` |
| Suggestions: people I walked with, then friends of friends; excluding me, my friends, requests in progress in either direction (ignored included), hidden persons and suspended accounts; sorted by walks together then friends in common; 20 by default, 50 at most; no hiding of a suggestion in V2 | `FriendSuggestionTests.Ranking_and_exclusions` |
| `friend_request` to the addressee (never for a request created ignored), `friend_accepted` to the sender; nothing if the `social` preference is off | `FriendNotificationTests.Types_and_preference` |
| A request's message is reportable by its addressee (kind `FriendRequest`); once removed by an administrator, the request stays without its message (`messageRemovedAt`) | `FriendRequestTests.Request_message_is_reportable_and_removable` |
| `sendFriendRequest` and `acceptFriendRequest` are sensitive writes | `Common/RateLimitingTests` (existing test, name checked) |
| Account deletion: friendships and requests deleted on both sides | `FriendAccountTests.Account_deletion_removes_friendships` |
| Suspension: the account disappears from others' lists, counts, suggestions and social proof, its requests are kept without notification; reinstatement restores everything | `FriendAccountTests.Suspension_hides_and_restores` |

- **Validation:** standard API; `dotnet test --filter "FullyQualifiedName~Friends|FullyQualifiedName~Block"`; execution plan of the social proof reviewed on the demo set (`EXPLAIN ANALYZE`, noted in the report).
- **Done when:** tests green, contract regenerated; `FriendQueries` documented in the README as the mandatory path; `social` preference exposed by `GET /me/notification-preferences`.

### Task 68 — Mobile: friends, social proof, « Mes amis » screen

- **Side:** `mobile` · **Depends on:** 67 merged, and 42 (both modify `users/[id].tsx`) · **Model:** Sonnet
- **Create:** `src/api/friends.ts`, `src/app/(app)/friends.tsx` (« Mes amis »: sections Demandes reçues, Suggestions, Mes amis, Demandes envoyées; with a `userId` parameter, another member's friend list), `src/components/FriendButton.tsx`, `src/components/SocialProof.tsx`, `src/components/FriendRow.tsx`, tests `src/__tests__/friends.test.tsx`, `src/__tests__/friend-profile.test.tsx`, `src/components/__tests__/FriendButton.test.tsx`.
- **Modify:** `src/app/(app)/users/[id].tsx` (friend button, social proof block, friend count that opens the list when it is visible), `src/app/(app)/(tabs)/profile.tsx` (« Mes amis » entry with the number of received requests), `src/api/notifications.ts` (`preferenceNames` gains `social`), `src/api/enums.ts`, `src/api/types.ts`, `src/api/schema.d.ts` (regenerated), `src/notifications/routing.ts` (`friend_request` opens « Mes amis », `friend_accepted` opens the friend's profile), `src/app/(app)/_layout.tsx`, `src/components/index.ts`, `src/strings/fr.ts` (`friends` block; `notifications` block for the `social` preference), `src/__tests__/notification-settings.test.tsx`.
- **Rules and tests:** the button follows `friendshipState`: « Ajouter en ami » (optional message field of 300 characters), « Demande envoyée » (tap: cancel), « Accepter » and « Ignorer », « Ami » (remove, with confirmation) (`FriendButton.test.tsx`); an ignored request disappears from the list without any message (`friends.test.tsx`); another member's profile shows « {n} amis en commun » with three names and avatars, « {n} balades ensemble » and « A marché avec {prénom} » (`friend-profile.test.tsx`); none of these blocks on one's own profile (`friend-profile.test.tsx`); the friend count of a non-friend does not open the list (`friend-profile.test.tsx`); errors `friend.pending_limit`, `friend.already_requested`, `friend.list_private` translated (`friends.test.tsx`); the `friend_request` and `friend_accepted` notifications open the right screen (`src/notifications/__tests__`); the `social` preference appears in the notification settings (`notification-settings.test.tsx`).
- **Validation:** standard mobile; `npm test -- friends friend-profile FriendButton routing notification-settings navigation-order`.
- **Done when:** lot 2 friends scenario played in the simulator, in light and dark.

---

## Lot 3 — Souvenirs and feed

**Done when:** after a walk, a member publishes a souvenir with two photos and two tagged dogs; it appears on their profile, on the page of both dogs and in a neighbour's feed, who adds a paw and comments; the author is notified; the feed of a new account shows at least the automatic cards; a « Amis seulement » souvenir is seen only by the author's friends, and the « Mes amis » chip of the feed shows it to a distant friend.

### Task 44 — Souvenirs and galleries

- **Side:** `api` · **Depends on:** 41, 67 (friends, for the audience) · **Model:** Opus
- **Create:** `Features/Souvenirs/Souvenir.cs` (`Souvenir`, `SouvenirDog`, `SouvenirAudience` enumeration), `Features/Souvenirs/SouvenirContracts.cs`, `SouvenirEndpoints.cs`, `SouvenirQueries.cs` (visibility: removed, author hidden or suspended, audience through `FriendQueries`), `SouvenirReportableContent.cs`, `Features/Dogs/DogAccess.cs` (first version: `CanTagAsync` = owner; extended in task 49), migration `AddSouvenirs`, tests `Souvenirs/SouvenirTests.cs`, `Souvenirs/SouvenirTagTests.cs`, `Souvenirs/SouvenirVisibilityTests.cs`, `Souvenirs/GalleryTests.cs`.
- **Modify:** `Features/Photos/Photo.cs` (`SouvenirId`; a photo takes its `Position` from its order in `photoIds`), `Infrastructure/Persistence/UzuDbContext.cs`, `Program.cs`, `RateLimiting.cs` (`createSouvenir`), `AccountDeletion.cs`, `AccountSuspension.cs`, `Features/Reports/ReportableContent.cs` (kinds `Souvenir` and `Photo`), `api/README.md`.
- **Interfaces:**
  - `Souvenir`: `Id`, `AuthorId` (deleted with the author), `Text` (≤ 1,000, optional), `WalkId?`, `CareId?` (column added in task 51), at most one of the two, `ShowInFeed` (true by default), `Audience` (`Members` « Tous les membres », default; `Friends` « Amis seulement »), `Area` (cell center, may be null; GiST index), `CreatedAt` (indexed), `EditedAt?` (set when the text changes), `RemovedAt?`, `PawNotifiedAt?` (internal, task 45). `SouvenirDog`: `SouvenirId`, `DogId` (composite key; deleted with the souvenir or the dog), `TaggedById` (null if account deleted), `CreatedAt`; ten dogs at most per souvenir.
  - `POST /souvenirs { text, photoIds[1..6], dogIds[0..10], walkId?, careId?, showInFeed, audience }`; `GET /souvenirs/{id}`; `PATCH /souvenirs/{id} { text, showInFeed, audience }`; `DELETE /souvenirs/{id}`; `DELETE /souvenirs/{id}/photos/{photoId}`; `DELETE /souvenirs/{id}/dogs/{dogId}`.
  - `GET /users/{id}/souvenirs`, `GET /dogs/{id}/souvenirs`, `GET /users/{id}/photos`, `GET /dogs/{id}/photos` (derived galleries, `GalleryPhotoResponse { photo, souvenirId }`), with an opaque cursor (`before`, `limit`, `{ items, next }`); a removed photo is not included.
  - `SouvenirResponse { id, author, text, photos[], dogs[] (DogSummaryResponse), walk? { id, title, startsAt }, careId?, createdAt, editedAt?, showInFeed, audience, pawCount, pawedByMe, commentCount }` (the last three arrive in task 45).
  - **Who sees a souvenir:** it is not removed, its author is neither suspended nor hidden for the reader, and the audience allows it: `Members`, any member; `Friends`, the author, their friends, the humans (all roles) of the tagged dogs and, for a souvenir linked to a care, the carer and the humans of the care's dogs. An invisible souvenir gives 404 `souvenir.not_found` and appears in no list, gallery, feed or journal.

| Rule | Test |
| --- | --- |
| No photo, or more than 6: 400 `validation.failed` | `SouvenirTests.Photo_count_is_bounded` |
| A photo id that is not a draft of the author, or is already attached: 404 `photo.not_found` | `SouvenirTests.Photos_must_be_own_drafts` |
| One may only tag dogs one is allowed to tag: 403 `dog.forbidden` (more than 10 dogs: 400 `validation.failed`) | `SouvenirTagTests.Can_tag_only_allowed_dogs` |
| An owner (primary or co-owner) of a tagged dog can remove the tag, like the author; anyone else: 403 `souvenir.forbidden` | `SouvenirTagTests.Owner_can_untag_dog` |
| Linked walk only if the author was a member of it (organizer or `Accepted` human) and it has started: otherwise 409 `souvenir.walk_not_attended` | `SouvenirTests.Walk_link_requires_attendance` |
| `walkId` and `careId` together: 400 `validation.failed` (linked care without being a party to it: 403 `care.forbidden`, task 51) | `SouvenirTests.Walk_and_care_are_exclusive` (written in task 51, when `careId` exists) |
| Removing the last photo: 409 `souvenir.last_photo` | `SouvenirTests.Cannot_remove_last_photo` |
| Editing or deleting someone else's souvenir, or removing one of its photos: 403 `souvenir.forbidden` | `SouvenirTests.Only_author_edits` |
| Area = cell of the linked walk's location, otherwise the author's area, otherwise none | `SouvenirTests.Area_comes_from_walk_then_home` |
| Souvenir of a hidden person, removed, or of a suspended account: 404 `souvenir.not_found` and absent from lists | `SouvenirVisibilityTests.Hidden_souvenirs_are_not_listed` |
| Audience `Members` by default; the author changes it afterwards, with immediate effect | `SouvenirTests.Audience_defaults_to_members_and_can_change` |
| Audience `Friends`: visible to the author, their friends and the humans of the tagged dogs (told by `dog_tagged`); for anyone else, 404 and absent from lists | `SouvenirVisibilityTests.Friends_only_visibility` |
| Removing a friend hides their « Amis seulement » souvenirs; becoming friends again shows them | `SouvenirVisibilityTests.Unfriend_hides_friends_only` |
| The photos of a « Amis seulement » souvenir stay out of the galleries seen by a non-friend | `GalleryTests.Friends_only_photos_are_not_in_public_galleries` |
| Deleting a souvenir deletes its photos, tags, paws and comments, and erases the files after commit, at once (a souvenir deleted by its author is not kept for 90 days); a report on it keeps only the text copy and answers 409 `report.no_content` to removal or restoration | `SouvenirTests.Delete_removes_files` |
| Account deletion: souvenirs and photos deleted, files included; tags of their dogs deleted with the dog; `taggedById` set to null on tags they made | `SouvenirTests.Account_deletion_removes_souvenirs` |
| Suspension: souvenirs and their photos hidden (404, absent from lists, galleries, feed); everything returns on reinstatement | `SouvenirVisibilityTests.Suspension_hides_and_restores` |
| A dog's gallery = photos of the visible souvenirs that tag it | `GalleryTests.Dog_gallery_is_derived` |

- **Validation:** standard API; `dotnet test --filter "FullyQualifiedName~Souvenirs"`.
- **Done when:** tests green; `Souvenir` and `Photo` kinds reportable.

### Task 45 — Paws and comments

- **Side:** `api` · **Depends on:** 44 · **Model:** Sonnet (high effort)
- **Create:** `Features/Souvenirs/SouvenirReaction.cs` (`SouvenirId`, `UserId` composite key, `CreatedAt`), `Features/Souvenirs/Comment.cs` (`Id`, `SouvenirId`, `AuthorId` null if account deleted, `Text` 1 to 500, `CreatedAt`, `RemovedAt?`; index on (`SouvenirId`, `CreatedAt`)), `CommentEndpoints.cs`, `CommentContracts.cs`, `ReactionEndpoints.cs`, `CommentReportableContent.cs`, migration `AddReactionsAndComments`, tests `Souvenirs/ReactionTests.cs`, `Souvenirs/CommentTests.cs`, `Notifications/SocialNotificationTests.cs`.
- **Modify:** `SouvenirContracts.cs` (`pawCount`, `pawedByMe`, `commentCount`), `Features/Notifications/NotificationRequest.cs`, `NotificationTexts.cs`, `NotificationPreferences.cs` (`Social`, already added by task 67: only the text of the new types is added), `NotificationContracts.cs`, `RateLimiting.cs` (`createComment`, `pawSouvenir`), `AccountDeletion.cs`, `AccountSuspension.cs`, `ReportableContent.cs` (kind `Comment`).
- **Interfaces:** `PUT /souvenirs/{id}/paw`, `DELETE /souvenirs/{id}/paw`, `GET /souvenirs/{id}/paws` (the humans, without hidden or suspended ones, who are also excluded from `pawCount`), `GET /souvenirs/{id}/comments?before&limit` (opaque cursor; the most recent are loaded first and returned oldest first), `POST /souvenirs/{id}/comments { text }`, `DELETE /souvenirs/{id}/comments/{commentId}`; `CommentResponse { id, author (null if account deleted), text, createdAt, isMine }`. Notifications `souvenir_pawed` (« Nouvelle patte » / « {nom} a mis une patte à ton souvenir. » or « {nom} et {n} autres ont mis une patte à ton souvenir. », link `uzu://souvenirs/{id}`), `souvenir_commented` (« Nouveau commentaire » / « {nom} : {extrait} »), `dog_tagged` (« Nouveau souvenir » / « {nom} a identifié {chien} dans un souvenir. »), all with the `social` preference.

| Rule | Test |
| --- | --- |
| One paw per person and per souvenir; `PUT` and `DELETE` idempotent | `ReactionTests.Paw_is_idempotent` |
| Souvenir invisible to me: 404 `souvenir.not_found` for paw and comment | `CommentTests.Cannot_act_on_hidden_souvenir` |
| Comment of 1 to 500 characters (400 `validation.failed` otherwise); unknown comment: 404 `comment.not_found` | `CommentTests.Comment_length` |
| The comment's author or the souvenir's author deletes it; otherwise 403 `comment.forbidden` | `CommentTests.Who_can_delete_comment` |
| At most one paw notification per souvenir and per hour (`PawNotifiedAt`); paws within the following hour do not notify and are counted in `{n}` at the next notification | `SocialNotificationTests.Paws_are_grouped_hourly` |
| Nobody is notified of their own action | `SocialNotificationTests.No_self_notification` |
| Tagging a dog notifies its other humans (all roles) | `SocialNotificationTests.Tag_notifies_dog_humans` |
| Account deletion: paws deleted, comments kept without author | `CommentTests.Account_deletion_keeps_comments_anonymous` |
| Suspension: paws kept but excluded from lists and counts; their comments hidden | `ReactionTests.Suspension_excludes_paws_and_comments` |
| Comments of a hidden or suspended person, and removed comments, are absent and excluded from `commentCount` | `CommentTests.Hidden_authors_comments_are_excluded` |

- **Validation:** standard API; `dotnet test --filter "FullyQualifiedName~Reaction|FullyQualifiedName~Comment|FullyQualifiedName~Social"`.
- **Done when:** tests green; the `social` preference (task 67) also covers these three types.

### Task 46 — News feed

- **Side:** `api` · **Depends on:** 45 (and 67, through 44) · **Model:** Opus
- **Create:** `Features/Feed/FeedEndpoints.cs`, `FeedContracts.cs`, `FeedQueries.cs`, `FeedOptions.cs`, `FeedCursor.cs`, tests `Feed/FeedTests.cs`, `Feed/FeedCardsTests.cs`, `Feed/FeedPaginationTests.cs`.
- **Modify:** `Program.cs`, `appsettings.json` (`Feed:RadiusKm` 15, `Feed:NewWalkDays` 7, `Feed:NewDogDays` 14; `Map:DefaultLatitude` and `Map:DefaultLongitude` were added in task 35), migration `AddFeedIndexes` (GiST index on `souvenirs.area`, index on `created_at`), `api/README.md`.
- **Interfaces:** `GET /feed?lat&lng&filter&before&limit` (`filter` ∈ `All` by default, `Nearby` « Autour de moi », `Friends` « Mes amis »; `limit` 20 by default, 50 at most) → `FeedPageResponse { items: FeedItemResponse[], next }`, newest first, with a stable cursor on (`occurredAt`, `kind`, `id`). `FeedItemResponse { kind, occurredAt, souvenir?, walk? (same shape as an item of GET /walks), dog? (DogSummaryResponse), areaLabel? (commune, for NewDog), careRequest? (CareRequestSummaryResponse) }`; only the field of the `kind` is set; `kind` ∈ `Souvenir`, `NewWalk`, `NewDog`, `DogBirthday` (`CareRequest` added in task 51). The automatic cards appear only with `All` and `Nearby`.
- **Reader's point:** `lat` and `lng` if given (both or neither: only one of them gives 400 `validation.failed`); otherwise the center of their area; otherwise `Map:DefaultLatitude`, `Map:DefaultLongitude`. The received point is not stored. A dog is "within the radius" when one of its humans has an area within the radius.

| Rule | Test |
| --- | --- |
| Souvenir visible if `showInFeed`, compatible audience (task 44) and, with `All`: area within the reader's radius, or author is a walk buddy, or author is a friend (at any distance) | `FeedTests.Souvenirs_local_buddies_and_friends` |
| `Nearby`: only souvenirs whose area is within the radius; a distant friend does not appear | `FeedTests.Filter_nearby_excludes_distant_friends` |
| `Friends`: only my friends' souvenirs, at any distance, without automatic cards | `FeedTests.Filter_friends_ignores_distance` |
| The « Amis seulement » souvenir of a walk buddy who is not a friend is absent from the feed | `FeedTests.Friends_only_souvenir_needs_friendship` |
| Reader's point: parameters, otherwise their area, otherwise the default center | `FeedTests.Viewer_point_fallbacks` |
| New walk: created at most 7 days ago, `Scheduled`, upcoming, within the radius, organizer not hidden (a "new walk" card whose organizer is hidden by a block is not shown, while `GET /walks` and the map keep the V1 rule) | `FeedCardsTests.New_walk_card` |
| New dog: created at most 14 days ago, one of its humans has an area within the radius; only the commune (`areaLabel`) is shown | `FeedCardsTests.New_dog_card_shows_commune_only` |
| Birthday: dog's birthday today (Paris time; 29 February celebrated on the 28th in non-leap years), dog within the radius, or a buddy's, or a friend's; `occurredAt` = midnight Paris time | `FeedCardsTests.Birthday_card` |
| Hidden and removed content, a dog all of whose humans are hidden, and hidden or suspended authors are excluded from every card | `FeedTests.Hidden_content_is_excluded` |
| Stable pagination by (`occurredAt`, `kind`, `id`), no duplicate or gap | `FeedPaginationTests.Cursor_is_stable` |
| Invalid cursor: 400 `request.invalid` | `FeedPaginationTests.Invalid_cursor` |

- **Validation:** standard API; `dotnet test --filter "FullyQualifiedName~Feed"`; execution plan reviewed on the demo set (`EXPLAIN ANALYZE`, noted in the report).
- **Done when:** tests green; the feed of a new account of the demo set is not empty.

### Task 47 — Mobile: souvenirs

- **Side:** `mobile` · **Depends on:** 44 to 46 merged · **Model:** Sonnet (high effort)
- **Create:** `src/api/souvenirs.ts`, `src/app/(app)/souvenirs/new.tsx` (photos, text, dogs, linked walk, audience, « Afficher dans le fil »), `src/app/(app)/souvenirs/[id].tsx` (detail, comments), `src/components/SouvenirCard.tsx`, `src/components/PawButton.tsx`, `src/components/CommentRow.tsx`, `src/components/DogTagPicker.tsx`, `src/components/AudiencePicker.tsx` (« Tous les membres » or « Amis seulement »), tests `src/__tests__/souvenirs.test.tsx`, `src/components/__tests__/SouvenirCard.test.tsx`.
- **Modify:** `src/app/(app)/users/[id].tsx`, `src/app/(app)/(tabs)/profile.tsx`, `src/app/(app)/dogs/[id]/index.tsx` (Souvenirs and Gallery sections), `src/app/(app)/walks/[id]/index.tsx` (« Partager un souvenir » after the walk), `src/lib/report.ts` (`souvenir`, `comment`, `photo`), `src/notifications/routing.ts`, `src/app/(app)/_layout.tsx`, `src/strings/fr.ts` (`souvenir` block).
- **Rules and tests:** Publish button inactive without a photo (`souvenirs.test.tsx`); the paw shows at once and rolls back on error (`SouvenirCard.test.tsx`); souvenir 404: screen « Ce souvenir n'est plus disponible » (`souvenirs.test.tsx`); audience « Tous les membres » by default, editable before and after publication (`souvenirs.test.tsx`); the card of a « Amis seulement » souvenir flags it (`SouvenirCard.test.tsx`); notifications `souvenir_pawed`, `souvenir_commented`, `dog_tagged` open the souvenir (`src/notifications/__tests__`).
- **Validation:** standard mobile; `npm test -- souvenirs SouvenirCard routing`.
- **Done when:** publication of the lot 3 scenario played in the simulator.

### Task 48 — Mobile: Feed tab

- **Side:** `mobile` · **Depends on:** 47 · **Model:** Sonnet
- **Create:** `src/app/(app)/(tabs)/feed.tsx`, `src/api/feed.ts`, `src/components/FeedCard.tsx` (one variant per `kind`), `src/components/FeedFilterChips.tsx` (chips « Autour de moi » and « Mes amis »), tests `src/__tests__/feed.test.tsx`.
- **Modify:** `src/app/(app)/(tabs)/_layout.tsx` (`feed` tab between `index` and `mine`, icon to add in `src/components/Icon.tsx`), `src/strings/fr.ts` (`tabs.feed` « Fil », `feed` block).
- **Rules and tests:** tab order conforming to Expo Router's sort (`navigation-order.test.ts`); next page loaded at the end of the list (`feed.test.tsx`); empty state with an invitation to publish or join a walk (`feed.test.tsx`); without location, the feed loads anyway (`feed.test.tsx`); only one chip active at a time, tapping it again goes back to all (`feed.test.tsx`); « Mes amis » without a souvenir: « Tes amis n'ont rien publié », with a link to « Mes amis » (`feed.test.tsx`).
- **Validation:** standard mobile; `npm test -- feed navigation-order`.
- **Done when:** four tabs (« Balades », « Fil », « Mes balades », « Profil »), complete lot 3 scenario.

---

## Lot 4 — Care and regular carers

**Done when:** Victor invites Thomas as a regular carer of Oslo; Thomas registers Oslo for a walk (« Oslo y va avec Thomas · En garde »); Victor publishes a walk request every Thursday at noon; Léa, a stranger, applies and is offered a walk first; Thomas is chosen, publishes a souvenir during the care (journal), the care ends by itself, and both leave a review, visible on the profiles after publication.

### Task 49 — Three levels of rights on a dog: primary owner, co-owner, regular carer

- **Side:** `api` · **Depends on:** 46 · **Model:** Opus
- **Decision of the project owner:** no equal rights between owners. The note in the open points (a primary owner, always the creator of the dog, then co-owners) takes precedence over decision 2 of ADR 0042. Displayed labels: « Propriétaire », « Copropriétaire », « Gardien régulier » (and « Garde en cours » for a one-off carer, task 51).
- **Rights matrix** (validated cell by cell by the project owner, question 2):

| Action | Primary owner | Co-owner | Regular carer, or one-off carer during the care |
| --- | --- | --- | --- |
| Edit the dog's page and photos | yes | yes | no |
| Register the dog for walks | yes | yes | yes |
| Publish souvenirs tagging the dog | yes | yes | yes |
| Create a care or walk request | yes | yes | no |
| Invite or remove a carer | yes | yes | no |
| Invite a co-owner | yes | no | no |
| Remove a co-owner | yes | no | no |
| Delete the dog | yes | no | no |
| Hand over the primary role | yes | no | no |

- **Primary:** the creator of the dog. If they leave the dog or delete their account, the role passes to the oldest co-owner (oldest link); the dog is deleted only if no co-owner remains, carer links included (they are deleted with it); the role can also be handed over explicitly, and an automatic hand-over notifies the new primary like an explicit one. A co-owner or a carer leaves at any time. **A suspended primary owner keeps the role**: the actions reserved to the primary are frozen during the suspension (`account.suspended`), and nothing is handed over; the co-owners keep their own rights.
- **Invitations:** the V1 mechanism is unchanged (link `uzu://invitation/{token}`, single use, 7 days, revocable) with two roles: `Owner` (co-owner), created by the primary only; `Carer`, created by the primary or a co-owner. Revoking follows the rights matrix: only the primary revokes a co-owner invitation; the primary and co-owners list and revoke `Carer` invitations (a co-owner's list shows `Carer` invitations only). `Owner` links count towards a human's 20 dogs; `Carer` links have their own cap of 30.
- **Not covered:** promoting a carer to co-owner in place. The carer leaves the dog, then accepts an owner invitation (otherwise `dog.already_member`).
- **Concurrency:** hand-over, leave, remove and delete lock the dog row (`FOR UPDATE`) so that "one primary, at least one owner" holds under concurrency, and follow the lock order account, care request, dogs, walks (specification §4.11): deleting a dog, deleting an account and suspending an account lock the affected care requests before the dog rows.
- **Create:** migration `AddDogCarerRole` (`dog_members.is_primary`, partial unique index on (`dog_id`) where `is_primary`: one primary per dog; the oldest `Owner` link of each dog becomes primary), tests `Dogs/DogRightsMatrixTests.cs`, `Dogs/DogCarerTests.cs`, `Dogs/PrimaryOwnerTests.cs`, `Dogs/DogInvitationLimitTests.cs`, `Walks/CarerRegistrationTests.cs`.
- **Modify:** `Features/Dogs/Dog.cs` (`DogMemberRole.Carer`), `DogMember.cs` (`IsPrimary`), `DogAccess.cs` (one method per row of the matrix: `CanEdit`, `CanRegisterAsync(dog, user, walkStartsAt)`, `CanTagAsync(dog, user, at)`, `CanCreateCareRequest`, `CanManageCarers`, `CanInviteOwner`, `CanRemoveOwner`, `CanDelete`, `CanHandOverPrimary`), `DogEndpoints.cs` (`FindOwnedDogAsync` goes through `DogAccess`; `GET /me/dogs` returns every linked dog with `myRole`, one-off cares excluded: their dogs are in `GET /me/cares`; `DELETE /dogs/{id}/members/{userId}`: the primary removes a co-owner or a carer, a co-owner removes a carer; `POST /dogs/{id}/primary-owner { userId }` hands over the role; `DELETE /dogs/{id}` reserved to the primary; `DELETE /dogs/{id}/members/me`: a primary who leaves hands over the role), `DogInvitation.cs`, `DogInvitationEndpoints.cs` (role `Owner` = co-owner: primary only; role `Carer`: primary or co-owner; the invitee is only known at acceptance), `DogInvitationContracts.cs`, `DogResponse.cs` (`members[].isPrimary`, `myRole` ∈ `PrimaryOwner`, `CoOwner`, `Carer`, null if not linked), `Features/Walks/Registration.cs` (`BroughtAs` ∈ `Owner`, `RegularCarer`, `OneOffCarer`), `RegistrationRules.cs` (the V1 rule "the user is an owner of the dog | 404" becomes "the user may register the dog | 404"; `myDogsRegistrations` covers every dog the human is linked to, whatever the role), `RegistrationEndpoints.cs` (cancelling: the registration's author, or an owner of the dog; a carer cancels only their own registrations), `WalkResponses.cs` (`ParticipantResponse.broughtAs`), `Features/Souvenirs/SouvenirEndpoints.cs`, `NotificationRequest.cs`, `NotificationTexts.cs` (`dog_registered_by_carer`, `dog_primary_changed`, `dog_deleted`), `AccountDeletion.cs` (a primary who deletes their account hands over their role), `AccountSuspension.cs`, `Common/ErrorCodes.cs` (`dog.not_primary_owner`, `dog.target_not_owner`, `dog.cannot_remove_primary`, `dog.member_not_found`, `dog.already_member`, `dog.carer_limit_reached`, `invitation.limit_reached`; `dog.has_other_owners` and `dog.already_owner` are removed), existing tests `Dogs/DogInvitationTests.cs` (the `Carer` role is no longer refused) and the V1 tests of dog deletion (`dog.has_other_owners` is replaced by `dog.not_primary_owner`).
- **Notifications and preferences:**
  - `dog_registered_by_carer` (« Inscription par un gardien » / « {nom} a inscrit {chien} à « {balade} ». », to the owners — primary and co-owners —, link `uzu://walks/{id}`): preference `care`.
  - `dog_primary_changed` (« Tu es propriétaire de {chien} » / « Tu es maintenant le propriétaire principal de {chien}. », to the new primary, link `uzu://dogs/{id}`): always sent.
  - `dog_deleted` (« Chien supprimé » / « {nom} a supprimé la fiche de {chien}. », to **all the dog's other humans, carers included**, no link): always sent.

| Rule | Test |
| --- | --- |
| The creator of a dog is the primary owner; the migration marks the oldest `Owner` link | `PrimaryOwnerTests.Creator_is_primary` |
| One primary per dog | `PrimaryOwnerTests.Single_primary_per_dog` |
| Every cell of the matrix, for each of the three levels (test driven by the table's data) | `DogRightsMatrixTests.Matrix_matches_specification` |
| A person with no link to the dog on a reserved action: 403 `dog.forbidden` (404 `dog.not_found` if the dog is unknown or hidden) | `DogRightsMatrixTests.Unlinked_person_is_refused` |
| Carer: edit the page or photos: 403 `dog.forbidden` | `DogCarerTests.Carer_cannot_edit_dog` |
| Carer (regular or one-off): create a care or walk request: 403 `care.forbidden`, not `dog.forbidden` (`CanCreateCareRequest`; the endpoint arrives in task 50, which also tests it) | `DogCarerTests.Carer_cannot_create_care_request` |
| Carer: invite or remove a carer: 403 `dog.forbidden` | `DogCarerTests.Carer_cannot_manage_carers` |
| Carer: invite or remove a co-owner, delete the dog, hand over the role: 403 `dog.forbidden` | `DogCarerTests.Carer_cannot_do_owner_only_actions` |
| Co-owner: invite a co-owner: 403 `dog.not_primary_owner` | `PrimaryOwnerTests.Coowner_cannot_invite_owner` |
| Co-owner: remove another co-owner: 403 `dog.not_primary_owner` | `PrimaryOwnerTests.Coowner_cannot_remove_owner` |
| Co-owner: delete the dog: 403 `dog.not_primary_owner` | `PrimaryOwnerTests.Coowner_cannot_delete_dog` |
| Co-owner: hand over the primary role: 403 `dog.not_primary_owner` | `PrimaryOwnerTests.Coowner_cannot_hand_over` |
| The primary and the co-owner invite and remove a carer; the primary revokes co-owner invitations, the primary and co-owners list and revoke `Carer` invitations | `DogCarerTests.Owners_manage_carers` |
| The primary removes a co-owner; removing the primary through `DELETE /dogs/{id}/members/{userId}`: 409 `dog.cannot_remove_primary` | `PrimaryOwnerTests.Primary_removes_coowner` |
| Removing a human who is not linked to the dog: 404 `dog.member_not_found` | `DogCarerTests.Remove_unlinked_member_is_not_found` |
| The primary deletes the dog even with co-owners; the dog's other humans (carers included) receive `dog_deleted`; upcoming registrations are cancelled, tags and invitations deleted, the dog removed from care requests (task 51) | `PrimaryOwnerTests.Primary_deletes_dog_and_others_are_told` |
| Handing over: the target must be a co-owner (otherwise 409 `dog.target_not_owner`); they become primary, the former primary becomes co-owner, the target receives `dog_primary_changed` | `PrimaryOwnerTests.Hand_over_swaps_roles` |
| A primary who leaves the dog hands the role to the oldest co-owner (who is notified); if they are the only owner: 409 `dog.last_owner`, even if carers remain | `PrimaryOwnerTests.Primary_leaving_passes_role_on` |
| Deletion of the primary's account: role handed to the oldest co-owner (notified); the dog is deleted only if none remains (carer links deleted with it) | `PrimaryOwnerTests.Account_deletion_passes_role_or_deletes_dog` |
| A suspended primary keeps the role; the actions reserved to the primary are frozen during the suspension, the co-owners keep theirs | `PrimaryOwnerTests.Suspended_primary_keeps_role` |
| Two simultaneous hand-overs, leaves or removals keep exactly one primary and at least one owner | `PrimaryOwnerTests.Concurrent_operations_keep_one_primary` |
| A co-owner or a carer leaves at any time | `DogCarerTests.Self_removal` |
| Carer links do not count in the 20 dogs; 31st carer link: 409 `dog.carer_limit_reached` | `DogCarerTests.Carer_links_have_own_limit` |
| Accepting an invitation while already linked to the dog, whatever the role: 409 `dog.already_member` (checked at acceptance; replaces `dog.already_owner`; the V1 order of invitation checks is kept) | `DogInvitationLimitTests.Already_member_is_refused` |
| 11th pending invitation for the dog: 409 `invitation.limit_reached` | `DogInvitationLimitTests.Eleventh_pending_invitation_is_refused` |
| `GET /me/dogs` returns every linked dog with `myRole`, without one-off care dogs | `DogCarerTests.My_dogs_include_carer_links` |
| Registration by a carer: `broughtAs = RegularCarer`, owners notified (`dog_registered_by_carer`, preference `care`) | `CarerRegistrationTests.Carer_registration_is_marked_and_notified` |
| V1 registration rules unchanged for the carer (duplicate, size, capacity, block of the registration's human) | `CarerRegistrationTests.V1_rules_apply_to_carer` |
| Cancelling a registration: its author, or an owner of the dog; a carer cancels only their own; removing or leaving does not touch registrations already made | `CarerRegistrationTests.Who_can_cancel` |
| `dog_primary_changed` and `dog_deleted` are sent even if the recipient turned preferences off | `PrimaryOwnerTests.Dog_notifications_are_always_sent` |

- **Validation:** standard API; `dotnet test --filter "FullyQualifiedName~Dogs|FullyQualifiedName~Registration"`.
- **Done when:** tests green, including the adapted V1 tests; lock order respected (account, care request, dogs, walks); the matrix table is in the README and in the specification.

### Task 50 — Care requests and applications

- **Side:** `api` · **Depends on:** 49, 67 (friends, for the ranking of candidates) · **Model:** Opus
- **Create:** `Features/Care/CareRequest.cs` (`CareRequest`, `CareRequestDog`, enumerations), `Features/Care/CareApplication.cs`, `Features/Care/Care.cs` (confirmed care, one per occurrence: `Id`, `CareRequestId`, `CarerId` null if account deleted, `StartsAt`, `EndsAt`, `Status`, `CancelledById?`, `CancelReason?` ≤ 500, `ReminderSentAt?` internal, `CreatedAt`; indexes on (`CareRequestId`, `StartsAt`) and (`CarerId`, `StartsAt`)), `CareRequestEndpoints.cs`, `CareApplicationEndpoints.cs`, `CareContracts.cs`, `CareRules.cs`, `CareCandidates.cs`, `CareRequestReportableContent.cs`, migration `AddCareRequests`, tests `Care/CareRequestTests.cs`, `Care/CareApplicationTests.cs`, `Care/CareAcceptConcurrencyTests.cs`, `Care/CareCandidatesTests.cs`.
- **Modify:** `UzuDbContext.cs`, `Program.cs`, `RateLimiting.cs` (`createCareRequest`, `applyToCareRequest`), `NotificationRequest.cs`, `NotificationTexts.cs`, `NotificationPreferences.cs` (`Care`), `AccountDeletion.cs`, `AccountSuspension.cs`, `ReportableContent.cs`, `Common/ErrorCodes.cs`, `api/README.md`.
- **Interfaces:**
  - `CareRequest`: `Id`, `CreatedById` (null if account deleted), `Kind`, `Place`, `StartsAt`, `EndsAt`, `RepeatWeekly`, `RepeatUntil?` (after `StartsAt`), `SeriesStoppedAt?` (series stopped, task 51), `Note` (≤ 1,000, empty by default), `TargetUserId?` (null if account deleted), `IsPublished`, `Area?` and `AreaLabel?` (the creator's cell and commune, copied at creation or publication; never shown more precisely), `Status` (`Open` at creation, `Confirmed`, `Cancelled`, `Expired`, `Completed`), `CreatedAt`, `RemovedAt?`. `CareRequestDog`: `CareRequestId`, `DogId` (composite key, deleted with the request or the dog), from 1 to 5 dogs.
  - `CareApplication`: `Id`, `CareRequestId` (deleted with the request), `CarerId` (deleted with the human), `Origin` (`Invited`, `Applied`), `Message` (≤ 500, empty by default), `Status` (`Pending`, `Accepted`, `Declined`, `Withdrawn`), `CreatedAt`; unique (`CareRequestId`, `CarerId`).
  - `CareStatus` = `Scheduled`, `Completed`, `Cancelled` (« en cours » is computed: `Scheduled` and started).
  - `POST /care-requests { kind, place, startsAt, endsAt, dogIds[1..5], repeatWeekly, repeatUntil?, note, targetUserId?, isPublished }`, `GET /care-requests/{id}` (`CareRequestResponse`), `PATCH /care-requests/{id}` (creator, while `Open`: `note`, `startsAt`, `endsAt`, `place`, `repeatWeekly`, `repeatUntil`, `isPublished`; dogs, kind and target do not change), `POST /care-requests/{id}/cancel` (the creator or an owner of one of the dogs, while the request is `Open` or `Confirmed`), `GET /care-requests?lat&lng&radiusKm&from&to&kind` (published, open, upcoming), `GET /me/care-requests?role&when` (`role` = `Owner` for my requests or `Carer` for my applications; `when` = `Upcoming` or `Past`), `POST /care-requests/{id}/applications { message }`, `GET /care-requests/{id}/applications` (creator and owners of the dogs; ranked), `POST /care-requests/{id}/applications/{applicationId}/accept` and `/decline`, `DELETE /care-requests/{id}/applications/{applicationId}` (the candidate withdraws their `Pending` application, without notification).
  - Responses: `CareRequestSummaryResponse { id, createdBy, kind, place, startsAt, endsAt, repeatWeekly, dogs[], areaLabel, status }`; `CareRequestResponse` = summary + `note`, `repeatUntil`, `seriesStopped`, `isPublished`, `target`, `myApplication`, `currentCareId`, `myReview`, `reviewDeadline`, `createdAt`; `CareApplicationResponse { id, carer, origin, message, status, createdAt, conversationId }`; `CandidateResponse { application, carer, isFriend, mutualFriendCount, walksTogether, suggestWalkFirst, reviews { count, average }? }` (`reviews` null without reviews, filled by task 52); `CareResponse { id, careRequestId, kind, place, carer, createdBy, dogs[], startsAt, endsAt, status, cancelledBy, cancelReason }` (task 51).
  - **Who sees a request:** published: any member, except hidden persons and when the creator is suspended; unpublished: the creator, the owners of the dogs, the target and the candidates; removed: nobody except administrators; otherwise 404 `care.not_found`. The dogs' other owners see the request and the care in their Agenda.
  - **Durations** (Paris time): `OneOffWalk` 3 h at most and `place = OwnerHome` (start from the owner's home); `DayCare` same local date for start and end, 14 h at most; `OvernightCare` from 1 to 30 nights (local end date minus local start date). For all: `endsAt` after `startsAt`, start in the future and within 6 months; **a repeating request lasts less than 7 days** (each occurrence), so that two occurrences never overlap.
  - **Targeted and/or published:** at least one of the two. Targeted: an `Invited` application is created for the target, who receives `care_invited`.
  - **Lock order:** every transaction that locks several kinds of rows takes the locks in the order account, care request, dogs, walks (ADR 0037, 0050, 0053). Accepting an application locks the request, then the dogs.
  - **Accepting** creates the care (`Scheduled`, same dates), sets the request to `Confirmed`, declines the other pending applications and tells them (`care_declined`); the other party receives `care_accepted`; the request is locked during acceptance. **Declining** sets `Declined` and tells the other party (`care_declined`). Each application, `Invited` as well as `Applied`, opens one care conversation between the creator and that candidate, created with the application (task 56). The address of a care at the owner's home only goes through that conversation, once the carer is accepted; no field stores it. A removed `Open` request also becomes `Cancelled`, and candidates are told (`care_request_cancelled`); restoring does not reopen it.
  - Notifications, all with the `care` preference: `care_invited` (« Demande de garde » / « {nom} te demande : {type}, le {date}. »), `care_application` (« Nouvelle candidature » / « {nom} se propose pour {type}, le {date}. »), `care_accepted` (« Garde confirmée » / « {type} le {date} : c'est confirmé avec {nom}. »), `care_declined` (« Demande non retenue » / candidate: « {type} le {date} ne se fera pas avec toi. », creator: « {nom} ne peut pas assurer {type} le {date}. »), `care_request_cancelled` (« Demande annulée » / « {type} le {date} est annulé. »); `{type}` is the lower-case `CareKind` label (« promenade », « garde à la journée », « garde avec nuits »).

| Rule | Test |
| --- | --- |
| Only an owner (primary or co-owner) of **each** dog creates the request (1 to 5 dogs): 403 `care.forbidden`; unknown dog: 404 `dog.not_found` | `CareRequestTests.Only_owners_create` |
| A regular or one-off carer cannot create a request: 403 `care.forbidden` | `CareRequestTests.Carer_cannot_create` |
| Neither target nor publication; target is oneself or an owner of one of the dogs; `place = CarerHome` for a walk: 400 `validation.failed`; target unknown or deleted: 404 `user.not_found` | `CareRequestTests.Targeting_and_walk_place_rules` |
| Walk ≤ 3 h; day: same local date, ≤ 14 h; nights: 1 to 30 nights; start in the future, within 6 months; repeating request shorter than 7 days: 400 `care.invalid_period` | `CareRequestTests.Period_rules_by_kind` |
| Publishing requires an area: 409 `care.home_area_required`; the published area is the creator's cell and commune | `CareRequestTests.Publishing_requires_home_area` |
| Editing, applying or accepting when the request is no longer `Open`: 409 `care.not_open`; editing without being the creator: 403 `care.forbidden` | `CareRequestTests.Edit_only_while_open_by_creator` |
| Cancelling a request: the creator or an owner of one of the dogs, while `Open` or `Confirmed` (otherwise 403 `care.forbidden`); pending applications become `Declined`, upcoming cares `Cancelled`, candidates and carer receive `care_request_cancelled` | `CareRequestTests.Cancel_request` |
| Targeted: an `Invited` application is created for the target; if either has blocked the other, nothing is created and the response is identical | `CareApplicationTests.Blocked_target_is_indistinguishable` |
| One application per person and per request: 409 `care.already_applied`; an owner of the dogs cannot apply: 403 `care.forbidden` | `CareApplicationTests.One_application_per_carer` |
| `Invited`: the target accepts or declines; `Applied`: the creator accepts or declines; otherwise 403 `care.forbidden` | `CareApplicationTests.Who_accepts` |
| Accepting, declining or withdrawing an application that is no longer `Pending`: 409 `care.application_not_pending` | `CareApplicationTests.Application_must_be_pending` |
| Accepting creates the care, sets the request to `Confirmed`, declines the other pending applications and tells them | `CareApplicationTests.Accept_confirms_and_declines_others` |
| Two simultaneous acceptances: only one succeeds, the other gets 409 `care.not_open` (request lock) | `CareAcceptConcurrencyTests.Single_winner` |
| Deleting a dog, deleting an account or suspending an account at the same time as an acceptance does not deadlock (care requests are locked before dogs) | `CareAcceptConcurrencyTests.No_deadlock_with_dog_or_account_changes` |
| Ranking of candidates: friends of the creator first, then more friends in common with the creator, then walks done together, then average rating, then distance between areas | `CareCandidatesTests.Ranking_friends_first` |
| `suggestWalkFirst` only if the candidate is not a friend of the creator and has done no walk with them | `CareCandidatesTests.Walk_first_only_for_strangers` |
| Request of a hidden person, a suspended creator, or a removed request: 404 `care.not_found` and absent from lists; the unpublished request is seen only by the people listed above | `CareRequestTests.Visibility_and_hidden_requests` |
| Suspension of the creator: `Open` and `Confirmed` requests cancelled, upcoming cares cancelled, candidates and carer told; deletion: same, then the request is kept without creator (`createdById` null) | `CareRequestTests.Creator_suspension_and_deletion` |
| Suspension of a carer: their `Pending` applications are `Withdrawn`, without notification; deletion: applications deleted | `CareApplicationTests.Carer_suspension_and_deletion` |

- **Validation:** standard API; `dotnet test --filter "FullyQualifiedName~Care"`.
- **Done when:** tests green; `CareRequest` kind reportable.

### Task 51 — Life of a care: temporary rights, repetition, end, journal

- **Side:** `api` · **Depends on:** 50 · **Model:** Opus
- **Create:** `Features/Care/CareEndpoints.cs`, `Features/Care/CareJob.cs` (automatic end, next occurrence, reminder, expiry of requests; the publication of reviews at the deadline is added by task 52), `Features/Care/CareCancellation.cs`, migration `AddCareLifecycle` (`souvenirs.care_id`), tests `Care/CareRightsTests.cs`, `Care/CareLifecycleTests.cs`, `Care/CareSeriesTests.cs`, `Care/CareJournalTests.cs`.
- **Modify:** `Features/Dogs/DogAccess.cs` (active care), `Features/Walks/RegistrationRules.cs` (`BroughtAs.OneOffCarer`), `Features/Souvenirs/Souvenir.cs`, `SouvenirEndpoints.cs` (`careId`), `Features/Feed/FeedQueries.cs` (`CareRequest` card), `Features/Walks/WeeklyRecurrence.cs` (reused, without changing its behaviour), `Infrastructure/Jobs/BackgroundJobsService.cs`, `NotificationTexts.cs` (`care_starting`, `care_cancelled`, `care_completed`), `AccountDeletion.cs`, `AccountSuspension.cs`, `Features/Dogs/DogEndpoints.cs` (dog deletion).
- **Interfaces:** `GET /cares/{id}` (`CareResponse`), `POST /cares/{id}/cancel { reason }` (500 characters at most; by an owner of one of the dogs or by the carer, before the end), `POST /care-requests/{id}/stop-series`, `GET /cares/{id}/journal?before&limit` (opaque cursor), `GET /me/cares?role&when`. Notifications: `care_starting` (« Garde bientôt » / « {type} commence à {heure}. », to the carer and the creator, preference **`reminders`**, link `uzu://cares/{id}`), `care_cancelled` (« Garde annulée » / « {nom} a annulé {type} le {date}. », to the other party, `care`), `care_completed` (« Garde terminée » / « {type} est terminé. Tu peux laisser un avis pendant 14 jours. », to the carer and the creator, `care`).
- **Rules of the job (`CareJob`):** it sets the care to `Completed` at its end, once, even after a restart; the request becomes `Completed` when its last care is completed and no occurrence follows; an `Open` request whose start has passed without acceptance becomes `Expired`; the next occurrence is created at the start of a care, 7 days later, same local time (daylight-saving changes included, logic of `WeeklyRecurrence`), same carer, as long as `RepeatUntil` has not passed and the series is not stopped, never two upcoming occurrences; the reminder goes out 2 h before the start, once.
- **Stopping a series:** `POST /care-requests/{id}/stop-series` sets `SeriesStoppedAt`; it is open to the creator, to an owner of one of the dogs, or to the carer. Cancelling one occurrence does not stop the series.

| Rule | Test |
| --- | --- |
| The one-off carer registers the dog only for a walk that starts during the care (`StartsAt` to `EndsAt`), care `Scheduled` | `CareRightsTests.Registration_window` |
| They tag the dog during the care and 24 h after | `CareRightsTests.Tag_window` |
| No rights before, after, or on a cancelled care | `CareRightsTests.No_rights_outside_window` |
| The job sets the care to `Completed` at its end, once, even after a restart; the request becomes `Completed` after its last care | `CareLifecycleTests.Completion_is_once` |
| An `Open` request whose start has passed becomes `Expired` | `CareLifecycleTests.Open_request_expires_at_start` |
| Cancelling a care (owner of one of the dogs or carer, before the end) cancels the upcoming registrations made by the one-off carer for those dogs and tells the other party | `CareLifecycleTests.Cancel_cleans_registrations` |
| Cancelling a care that is completed or already cancelled: 409 `care.not_cancellable`; by someone else: 403 `care.forbidden` | `CareLifecycleTests.Cancel_rules` |
| Weekly: the next occurrence is created at the start of the previous one, same local time, same carer, until `RepeatUntil` or the stop; never two upcoming occurrences | `CareSeriesTests.Next_occurrence_like_walk_series` |
| Stopping a series: creator, owner of one of the dogs or carer (`SeriesStoppedAt`); a non-repeating or already stopped series: 409 `care.not_in_series`; anyone else: 403 `care.forbidden` | `CareSeriesTests.Stop_series_rules` |
| Reminder 2 h before the start, to the carer and the creator, once, with the `reminders` preference | `CareLifecycleTests.Reminder_once` |
| Journal = souvenirs linked to the care, visible to the dogs' humans and the carer whatever the souvenir's audience | `CareJournalTests.Journal_lists_linked_souvenirs` |
| A « Amis seulement » souvenir linked to the care stays visible to both parties, even if they are not friends | `CareJournalTests.Parties_see_friends_only_journal_entries` |
| Linking a souvenir to a care: reserved to the carer and the owners (primary or co-owner) of one of its dogs: 403 `care.forbidden`; `walkId` and `careId` together: 400 `validation.failed` | `CareJournalTests.Only_parties_link` |
| Carer suspended or deleted: upcoming cares cancelled, owners told (deletion: `carerId` null) | `CareLifecycleTests.Carer_suspension_cancels` |
| Dog deleted: removed from the requests and cares; request (and its upcoming cares) cancelled if it was its only dog; the dog's other humans receive `dog_deleted` (task 49) | `CareLifecycleTests.Dog_deletion` |
| Feed card for a published open request within the radius | `Feed/FeedCardsTests.Care_request_card` |

- **Validation:** standard API; `dotnet test --filter "FullyQualifiedName~Care|FullyQualifiedName~Feed"`.
- **Done when:** tests green; daylight-saving change covered as for walk series.

### Task 52 — Reviews after a care

- **Side:** `api` · **Depends on:** 51 · **Model:** Sonnet (high effort)
- **Create:** `Features/Care/CareReview.cs`, `CareReviewEndpoints.cs`, `CareReviewContracts.cs`, `CareReviewReportableContent.cs`, migration `AddCareReviews`, tests `Care/CareReviewTests.cs`.
- **Modify:** `Features/Users/UserResponses.cs` (`reviews { count, average }`, `average` null without reviews), `Features/Care/CareJob.cs` (publication at the deadline), `CareContracts.cs` (`CandidateResponse.reviews`), `NotificationTexts.cs` (`review_published`), `RateLimiting.cs` (`createCareReview`), `AccountDeletion.cs`, `AccountSuspension.cs`, `ReportableContent.cs`.
- **Interfaces:** `CareReview`: `Id`, `CareRequestId` (deleted with the request), `AuthorId?` (null if account deleted), `SubjectUserId` (deleted with the reviewed person), `Rating` (1 to 5), `Text` (10 to 500), `CreatedAt`, `PublishedAt?`, `RemovedAt?`; unique (`CareRequestId`, `AuthorId`) when `AuthorId` is not null. `CareReviewResponse { id, careRequestId, author (null), subject, rating, text, createdAt, publishedAt }`. `POST /care-requests/{id}/reviews { rating, text }`, `GET /users/{id}/reviews?before&limit` (published reviews received; opaque cursor). Notification `review_published` (« Nouvel avis » / « Un avis sur toi vient d'être publié. », to the reviewed person, preference `care`, link `uzu://reviews/{userId}`).

| Rule | Test |
| --- | --- |
| A review is possible as soon as one care of the request is `Completed`; before that: 409 `review.not_open` | `CareReviewTests.Requires_completed_care` |
| The creator reviews the carer, the carer reviews the creator; anyone else: 403 `review.forbidden`; the person to review has deleted their account: 404 `user.not_found` | `CareReviewTests.Only_parties_review` |
| Rating outside 1 to 5 or text outside 10 to 500 characters: 400 `validation.failed` | `CareReviewTests.Bounds` |
| One review per author and per request (series included): 409 `review.duplicate` | `CareReviewTests.One_per_request` |
| Until 14 days after the end of the last `Completed` care (`reviewDeadline`): otherwise 409 `review.window_closed` | `CareReviewTests.Window` |
| Published when both have written (`publishedAt`), or at the deadline (scheduled job); invisible before, except to its author (`myReview`); the reviewed person receives `review_published` | `CareReviewTests.Double_blind_publication` |
| Removed reviews, and those whose author is suspended or hidden for the reader, are excluded from the list and from `reviews { count, average }` | `CareReviewTests.Hidden_reviews_excluded` |
| Deletion of the author's account: review kept without author; of the reviewed person's account: reviews received deleted; suspension: reviews written hidden, reviews received kept | `CareReviewTests.Account_deletion_and_suspension` |

- **Validation:** standard API; `dotnet test --filter "FullyQualifiedName~CareReview"`.
- **Done when:** tests green; `Review` kind reportable.

### Task 53 — Mobile: three levels of rights on a dog

- **Side:** `mobile` · **Depends on:** 49 to 52 merged · **In parallel with:** 54 · **Model:** Sonnet
- **Create:** tests `src/__tests__/dog-carer.test.tsx`, `src/__tests__/dog-owners.test.tsx`.
- **Modify:** `src/app/(app)/dogs/[id]/invite.tsx` (role « Gardien régulier » active, no more « Bientôt »; the « Copropriétaire » role is offered only to the primary owner), `src/app/(app)/dogs/[id]/index.tsx` (badges « Propriétaire », « Copropriétaire », « Gardien régulier »; actions according to `myRole`: remove, « Transmettre le rôle de propriétaire à {prénom} » with confirmation, « Supprimer » reserved to the primary owner), `src/app/(app)/invitation/[token].tsx`, `src/lib/dogMembers.ts`, `src/components/ParticipantRow.tsx` (« Oslo y va avec Thomas · En garde »), `src/components/WalkRegistrationPanel.tsx`, `src/api/dogs.ts`, `src/api/enums.ts`, `src/strings/fr.ts` (`dogInvitation` block; « Garde en cours » for a one-off carer), `src/__tests__/dog-humans.test.tsx`.
- **Rules and tests:** a carer sees neither « Modifier », nor « Ajouter un humain », nor « Supprimer » (`dog-carer.test.tsx`); label « En garde » for `RegularCarer` and `OneOffCarer` (`dog-carer.test.tsx`); a co-owner sees « Modifier » but neither « Inviter un copropriétaire », nor « Retirer » a co-owner, nor « Supprimer », nor « Transmettre » (`dog-owners.test.tsx`); the primary owner sees all these actions (`dog-owners.test.tsx`); errors `dog.not_primary_owner`, `dog.target_not_owner`, `dog.already_member`, `invitation.limit_reached` translated (`dog-humans.test.tsx`).
- **Validation:** standard mobile; `npm test -- dog-carer dog-owners dog-humans`.
- **Done when:** "regular carer" part of the lot 4 scenario played; the three levels checked with three accounts in the simulator.

### Task 54 — Mobile: care requests and Agenda tab

- **Side:** `mobile` · **Depends on:** 49 to 52 merged · **In parallel with:** 53 · **Model:** Opus
- **Create:** `src/api/care.ts`, `src/app/(app)/care-requests/new.tsx`, `src/app/(app)/care-requests/[id]/index.tsx` (creator's view: ranked candidates, « Proposer une balade d'abord » which opens `walks/new`; carer's view: apply, withdraw), `src/app/(app)/cares/[id]/index.tsx`, `src/components/CareRequestForm.tsx`, `src/components/CareCard.tsx`, `src/components/CandidateRow.tsx`, `src/components/CareDisclaimer.tsx` (« Uzu met en relation… », to be accepted before the first request or application), tests `src/__tests__/care-request.test.tsx`, `src/__tests__/agenda.test.tsx`.
- **Modify:** `src/app/(app)/(tabs)/mine.tsx` (becomes Agenda: Walks and Cares segments, upcoming and past), `src/app/(app)/(tabs)/_layout.tsx` (`tabs.agenda` « Agenda »), `src/app/(app)/users/[id].tsx` (« Demander une garde » if the carer profile is available), `src/notifications/routing.ts`, `src/app/(app)/_layout.tsx`, `src/api/enums.ts`, `src/strings/fr.ts` (`care`, `agenda` blocks).
- **Rules and tests:** form: durations by kind and repetition (`care-request.test.tsx`); warning shown once then remembered on the device (`care-request.test.tsx`); Agenda mixes walks and cares by date (`agenda.test.tsx`); « Demander une garde » and the form are absent for someone who is neither owner nor co-owner of any dog (`care-request.test.tsx`); `care_*` notifications open the request or the care (`src/notifications/__tests__`).
- **Validation:** standard mobile; `npm test -- care-request agenda routing navigation-order`.
- **Done when:** "request, application, choice" part of the lot 4 scenario played.

### Task 55 — Mobile: care journal and reviews

- **Side:** `mobile` · **Depends on:** 53, 54 · **Model:** Sonnet
- **Create:** `src/app/(app)/cares/[id]/journal.tsx`, `src/app/(app)/care-requests/[id]/review.tsx`, `src/app/(app)/reviews/[userId].tsx`, `src/components/ReviewRow.tsx`, `src/components/RatingInput.tsx`, tests `src/__tests__/care-journal.test.tsx`, `src/__tests__/reviews.test.tsx`.
- **Modify:** `src/app/(app)/souvenirs/new.tsx` (`careId` parameter), `src/app/(app)/cares/[id]/index.tsx` (journal link, « Laisser un avis »), `src/app/(app)/users/[id].tsx` (Reviews section), `src/lib/report.ts` (`review`), `src/app/(app)/_layout.tsx`, `src/strings/fr.ts` (`review` block).
- **Rules and tests:** « Laisser un avis » visible only within the window (`reviews.test.tsx`); pending review: « Ton avis sera publié quand … » (`reviews.test.tsx`); a souvenir published from the care appears in the journal (`care-journal.test.tsx`).
- **Validation:** standard mobile; `npm test -- care-journal reviews`.
- **Done when:** complete lot 4 scenario played.

---

## Lot 5 — Discussions

**Done when:** the Discussions tab lists a walk discussion, a private conversation with a walk buddy and the conversation of a care request; the filters work; the badge counts unread messages; a stranger who sends them a friend request with a short message arrives in « Demandes »: once accepted, they become friends and the conversation opens with that message; once ignored, the sender does not know.

### Task 56 — Unified conversations

- **Side:** `api` · **Depends on:** 52, 67 (friends) · **Model:** Opus
- **Opening rule:** a private conversation is open between friends and between people who share a non-cancelled walk (organizer or `Accepted` human, past or upcoming) or a care request (creator and candidate), to coordinate. To write to anyone else, one sends a friend request (task 67), which can carry a short message; accepting it opens the conversation. There is **no** separate "message request": a single kind of request.
- **Create:** `Features/Conversations/Conversation.cs` (`Conversation`, `ConversationMember`, `ConversationKind` enumeration), `ConversationEndpoints.cs`, `ConversationContracts.cs`, `ConversationAccess.cs`, `InboxQueries.cs`, `ContactRules.cs` (who can write to whom), migration `AddConversations` (creates one conversation per walk that has messages, attaches every message to it, order kept, with rollback), tests `Conversations/InboxTests.cs`, `Conversations/DirectConversationTests.cs`, `Conversations/ContactRulesTests.cs`, `Conversations/UnreadCountTests.cs`, `Conversations/ConversationMigrationTests.cs`.
- **Modify:** `Features/Messages/Message.cs` (`ConversationId` replaces `WalkId`, deleted with the conversation; `RemovedAt` from task 36), `MessageEndpoints.cs` (`/walks/{id}/messages` kept, delegated to the walk's conversation, same contract), `MessageContracts.cs`, `MessageReportableContent.cs`, `Features/Care/CareApplicationEndpoints.cs` (one conversation per application), `Features/Friends/FriendEndpoints.cs` (accepting a friend request opens the direct conversation and places the request message in it, if there was one, if it is not removed, authored by the requester and timestamped at the moment of acceptance), `Features/Users/UserResponses.cs` (`PublicUserResponse.canMessage`), `NotificationRequest.cs`, `NotificationTexts.cs` (`message_posted` with the link `uzu://conversations/{id}`, the single link for every conversation: for a walk conversation the mobile route redirects to the existing screen `walks/[id]/messages`, direct and care conversations open in the Discussions tab; preference `messages`), `RateLimiting.cs` (`startDirectConversation`, `postConversationMessage`), `AccountDeletion.cs`, `AccountSuspension.cs`, `Features/DemoData/DemoConversations.cs`, `UzuDbContext.cs`, `Program.cs`, `api/README.md`.
- **Interfaces:**
  - `Conversation`: `Id`, `Kind` (`Walk`, `Direct`, `Care`), `WalkId?` (unique; set if and only if `Walk`), `CareApplicationId?` (unique; `Care`; null if the application is deleted, the conversation stays), `DirectKey?` (sorted pair, like `Friendship.PairKey`, unique; `Direct`), `CreatedAt`, `LastMessageAt?` (indexed).
  - `ConversationMember`: `ConversationId`, `UserId` (composite key; deleted with the conversation or the human), `LastReadAt?`. For a `Direct` or `Care` conversation, the two rows say who its members are; for a walk, access follows the V1 rule (organizer and `Accepted` humans) and the row is only a read marker.
  - `GET /me/conversations?filter=All|Walks|Direct|Care&before&limit` (opaque cursor, sorted by last message), `GET /me/conversations/unread-count` (`UnreadCountResponse { total, walks, direct, care }`), `POST /conversations/direct { userId, text }` (creates or reuses the pair's conversation and posts the message), `GET /conversations/{id}` (`ConversationResponse` = summary + `members[]`, `canSend`), `GET /conversations/{id}/messages?before&limit` (V1 contract: `before` is a message id, `MessagePageResponse { items, hasMore }`, most recent loaded first, returned oldest first), `POST /conversations/{id}/messages`, `POST /conversations/{id}/read` (sets `lastReadAt` to now). The « Demandes » section of the inbox is served by `GET /me/friend-requests?direction=Received` (task 67).
  - `ConversationSummaryResponse { id, kind, title, avatars[], lastMessage? { text, authorName, createdAt }, unreadCount, walkId?, careRequestId? }`; `MessageResponse` = V1 + `removed`, `hidden` (`text` empty and `author` null if either is true). A message has 1 to 1,000 characters; no photos in messages in V2.
  - A walk discussion appears in a member's inbox for a walk that is upcoming, ended less than 7 days ago, or has messages. Writing to a cancelled walk's discussion stays refused (`walk.not_open`).

| Rule | Test |
| --- | --- |
| Walk discussion: same readers and writers as in V1; visible in the inbox as soon as one is a member, for upcoming walks or walks ended less than 7 days ago, or with messages; writing without being a member: 403 `message.forbidden`; cancelled walk: 409 `walk.not_open` | `InboxTests.Walk_threads_follow_v1_access` |
| Direct conversation allowed if the two are friends, have shared a non-cancelled walk (organizer or `Accepted` human) or a care request (creator and candidate); otherwise 403 `conversation.not_allowed` | `DirectConversationTests.Allowed_for_friends_or_shared_context` |
| One direct conversation per pair | `DirectConversationTests.One_per_pair` |
| Accepting a friend request (crossing requests included) opens the conversation and places the request message in it | `ContactRulesTests.Accepting_friend_request_opens_conversation` |
| Block in either direction: `POST /conversations/direct` gives 404 `user.not_found`, like the profile; an existing direct or care conversation with a hidden person is absent from the inbox and gives 404 `conversation.not_found` | `ContactRulesTests.Blocked_is_not_found` |
| Removing a friend with no shared walk or care closes sending (403 `conversation.not_allowed`, `canSend` false); reading stays; sending to a deleted account: 403 `conversation.not_allowed` | `ContactRulesTests.Unfriend_closes_sending` |
| `canMessage` of the public profile follows `ContactRules` | `ContactRulesTests.Can_message_flag` |
| Care conversation: one per application (`Invited` included), created with it; the creator and the candidate only; the dogs' other owners have no access | `InboxTests.Care_conversation_members` |
| Any read or write on a conversation id that is unknown, that one is not a member of, or that a block hides: 404 `conversation.not_found` | `InboxTests.Unknown_or_hidden_conversation_is_not_found` |
| Empty message or longer than 1,000 characters: 400 `validation.failed` | `DirectConversationTests.Message_length` |
| Unread = messages after `LastReadAt`, excluding mine, hidden and removed ones; total and total per filter | `UnreadCountTests.Unread_rules` |
| Migration: each V1 message is attached to its walk's conversation, order kept | `ConversationMigrationTests.Messages_are_moved` |
| Old `/walks/{id}/messages` endpoints unchanged for the client | `Messages/MessageTests.cs` tests green |
| Account deletion: member rows deleted, messages kept without author, direct and care conversations kept for the other person with sending closed; suspension: memberships kept, writing refused (`account.suspended`), messages stay visible | `DirectConversationTests.Account_deletion_and_suspension` |

- **Validation:** standard API; `dotnet test --filter "FullyQualifiedName~Conversation|FullyQualifiedName~Message|FullyQualifiedName~Friends"`.
- **Done when:** tests green; ADRs 0052 and 0056 and the specification up to date with the `conversation.*` codes.

### Task 57 — Mobile: Discussions tab

- **Side:** `mobile` · **Depends on:** 56 merged, 68 (friend buttons) · **Model:** Opus
- **Create:** `src/app/(app)/(tabs)/inbox.tsx`, `src/app/(app)/conversations/[id].tsx`, `src/api/conversations.ts`, `src/components/ConversationRow.tsx`, `src/components/InboxFilters.tsx` (`Chip` chips), `src/lib/unread.ts`, tests `src/__tests__/inbox.test.tsx`, `src/__tests__/conversation.test.tsx`.
- **Modify:** `src/app/(app)/(tabs)/_layout.tsx` (`inbox` tab between `mine` and `profile`, unread badge), `src/app/(app)/walks/[id]/messages.tsx` (opens the walk's conversation), `src/lib/thread.ts` (conversation id, guarded 15 s refresh), `src/api/messages.ts`, `src/app/(app)/users/[id].tsx` (« Écrire » when `canMessage`, otherwise the « Ajouter en ami » button of task 68), `src/app/(app)/care-requests/[id]/index.tsx` (« Discuter »), `src/notifications/routing.ts` (`message_posted` opens `uzu://conversations/{id}`; for a walk conversation the route redirects to `walks/[id]/messages`), `src/app/(app)/_layout.tsx`, `src/strings/fr.ts` (`tabs.inbox` « Discussions », `inbox` block; « Fil de la balade » becomes « Discussion de la balade »), `src/__tests__/thread.test.tsx`.
- **Rules and tests:** filters « Toutes » / « Balades » / « Privées » / « Gardes » (`inbox.test.tsx`); the « Demandes » section lists received friend requests, with the request message and the Accepter and Ignorer buttons; accepting opens the conversation (`inbox.test.tsx`); read marked on opening, badge updated (`inbox.test.tsx`); « Écrire » absent when `canMessage` is false, replaced by « Ajouter en ami » (`conversation.test.tsx`); conversation whose sending is closed: input field replaced by « Tu n'es plus en contact avec cette personne : ajoute-la en ami pour lui réécrire. » (`conversation.test.tsx`); tab order (`navigation-order.test.ts`).
- **Validation:** standard mobile; `npm test -- inbox conversation thread navigation-order`.
- **Done when:** five tabs (« Balades », « Fil », « Agenda », « Discussions », « Profil »); lot 5 scenario played.

---

## Lot 6 — Unified map

**Done when:** the first tab is called « Carte » and shows walks, available carers and care requests (approximate circles, never an address point), kennels and other professionals, clubs and educators; the chips filter; each pin opens its page.

### Task 58 — Typed organizations and showcase pages

- **Side:** `api` · **Depends on:** 56 · **Model:** Sonnet
- **Create:** migration `AddOrganizationShowcase`, tests `Organizations/OrganizationShowcaseTests.cs`.
- **Modify:** `Features/Organizations/Organization.cs` (`Kind`: `Club`, `Educator`, `Kennel`, `OtherProfessional`, required at creation, `Club` for existing ones; `Location?` exact point entered by the manager; `AddressLabel` ≤ 160; `Phone` ≤ 30, `Website` ≤ 200 (`https` only), `PublicEmail` ≤ 320, all optional), `OrganizationContracts.cs` (`OrganizationDetailResponse` = V1 + `kind`, `latitude`, `longitude`, `addressLabel`, `phone`, `website`, `publicEmail`, `photos[]`), `OrganizationEndpoints.cs` (`POST /organizations`, `PATCH /organizations/{id}` and `GET /organizations/{id}` extended; `POST /organizations/{id}/photos { photoId }` with a draft of the caller, `DELETE /organizations/{id}/photos/{photoId}`), `Features/Photos/Photo.cs` (`OrganizationId`; deleted with the organization), `RateLimiting.cs` (`addOrganizationPhoto`), `ReportableContent.cs` (kind `Photo`, here for the photos of an organization, readable by everyone when the organization is `Approved`), `api/README.md`.

| Rule | Test |
| --- | --- |
| `Kind` required at creation; existing organizations become `Club` | `OrganizationShowcaseTests.Kind_required_and_migrated` |
| Only the manager (the organization's `Owner`) edits the page and its photos: otherwise 403 `organization.forbidden`; 11th photo: 409 `organization.photo_limit` | `OrganizationShowcaseTests.Owner_edits_showcase` |
| `https` website only; e-mail and phone in the right format: 400 `validation.failed` | `OrganizationShowcaseTests.Contact_formats` |
| A showcase page is visible to others only if `Approved` (V1 rule) | existing `OrganizationTests` green |
| The photo of an organization is reportable (kind `Photo`) | `OrganizationShowcaseTests.Photo_is_reportable` |

- **Validation:** standard API; `dotnet test --filter "FullyQualifiedName~Organization"`.
- **Done when:** tests green, contract regenerated.

### Task 59 — `GET /places` endpoint

- **Side:** `api` · **Depends on:** 58 · **Model:** Sonnet (high effort)
- **Create:** `Features/Places/PlaceEndpoints.cs`, `PlaceContracts.cs`, `PlaceQueries.cs`, tests `Places/PlacesTests.cs`, `Places/PlacesPrivacyTests.cs`.
- **Modify:** `Program.cs`, `api/README.md`.
- **Interfaces:** `GET /places?lat&lng&radiusKm&kinds=Carer,Kennel,Professional,Club,CareRequest&limit` → `[PlaceResponse { kind, id, title, subtitle, latitude, longitude, approximate, radiusMeters?, photoUrl?, userId?, organizationId?, careRequestId? }]`, sorted by distance. `radiusMeters` is set for the `Carer` and `CareRequest` kinds (cell center, half the cell diagonal) and null for exact points (`Club`, `Kennel`, `Professional`). Walks stay on `GET /walks`. `radiusKm` defaults to 15, 100 at most; `limit` 200 at most; `kinds` filters (all by default); without `lat` and `lng`, the default point (`Map:DefaultLatitude`, `Map:DefaultLongitude`).

| Rule | Test |
| --- | --- |
| Carer: available profile, `ShowOnMap`, area set, active account, not hidden; point = cell center, `approximate = true`, `radiusMeters` = half the cell diagonal | `PlacesTests.Carer_pins` |
| No point of an individual is anything other than a cell center, and `Carer` and `CareRequest` pins always carry `radiusMeters` (approximate circle, never an address) | `PlacesPrivacyTests.Individuals_are_cell_centers_only` |
| Organization: `Approved` with a point; `Club` and `Educator` → `Club`, `Kennel` → `Kennel`, `OtherProfessional` → `Professional`; exact point | `PlacesTests.Organization_pins_by_kind` |
| Care request: published, `Open`, upcoming, not removed, creator active and not hidden; copied cell center, `approximate = true`, `radiusMeters` = half the cell diagonal | `PlacesTests.Care_request_pins` |
| Organization pins: exact point, `approximate = false`, `radiusMeters` null | `PlacesTests.Organization_pins_by_kind` |
| Suspended account: its carer pin and requests are absent | `PlacesPrivacyTests.Suspended_accounts_are_absent` |
| `radiusKm` above 100 or `limit` above 200: 400 `validation.failed`; radius ≤ 100 km, 200 results at most, `kinds` filter | `PlacesTests.Radius_limit_and_filter` |

- **Validation:** standard API; `dotnet test --filter "FullyQualifiedName~Places"`.
- **Done when:** tests green, contract regenerated.

### Task 60 — Mobile: the map of everything

- **Side:** `mobile` · **Depends on:** 58, 59 merged · **In parallel with:** 61 · **Model:** Opus
- **Create:** `src/api/places.ts`, `src/lib/mapKinds.ts`, `src/components/PlacePin.tsx`, `src/components/ApproxZone.tsx` (`Circle` of `react-native-maps`, radius `radiusMeters`, with a glyph), `src/components/MapFilterChips.tsx`, `src/components/PlaceCard.tsx`, tests `src/__tests__/unified-map.test.tsx`.
- **Modify:** `src/components/WalksMap.tsx`, `src/discover/PanelLayout.tsx`, `src/discover/ListLayout.tsx`, `src/discover/shared.tsx`, `src/app/(app)/(tabs)/index.tsx`, `src/app/(app)/(tabs)/_layout.tsx` (`tabs.discover` becomes « Carte »), `src/components/Icon.tsx` (house, building, school), `src/theme/tokens.ts` (color per pin kind), `src/theme/__tests__/theme.test.ts`, `src/strings/fr.ts` (`map` block), `src/__tests__/discover-layouts.test.tsx`, `jest.setup.ts` (mock of `Circle`).
- **Rules and tests:** « Tout » by default (every family), then five chips: walks (`GET /walks`), carers (`Carer`), kennels and other professionals (one chip covering both `Kennel` and `Professional`), clubs and educators (`Club`), care requests (`CareRequest`), combined with `kinds` when calling `GET /places` (`unified-map.test.tsx`); a carer and a care request are each shown as an approximate circle of `radiusMeters` with a glyph, never as a pin at an address; exact points (`Club`, `Kennel`, `Professional`) are pins (`unified-map.test.tsx`); the List view shows the filtered kinds, sorted by distance (`discover-layouts.test.tsx`); contrasts of the new tokens in light and dark (`theme.test.ts`).
- **Validation:** standard mobile; `npm test -- unified-map discover theme`.
- **Done when:** lot 6 scenario played on iPhone; Android checked in the emulator.

### Task 61 — Mobile: showcase pages

- **Side:** `mobile` · **Depends on:** 58, 59 merged · **In parallel with:** 60 · **Model:** Sonnet
- **Create:** tests `src/__tests__/showcase.test.tsx`.
- **Modify:** `src/app/(app)/organizations/[id]/index.tsx` (kind, photos, address, call, website, e-mail, directions), `src/app/(app)/organizations/[id]/edit.tsx`, `src/components/OrganizationForm.tsx` (kind, point through `MeetingPointPicker`, contact, photos), `src/components/OrganizationCard.tsx`, `src/api/organizations.ts`, `src/api/enums.ts`, `src/strings/fr.ts` (`organization` block), `src/__tests__/organizations.test.tsx`.
- **Rules and tests:** contact actions present only if the field is filled (`showcase.test.tsx`); no booking and no calendar (`showcase.test.tsx`).
- **Validation:** standard mobile; `npm test -- showcase organizations`.
- **Done when:** page of a kennel created, validated by the administrator, visible on the map.

---

## Lot 7 — Finishing and launch

**Done when:** a member without a dog signs up without being pushed to create a dog; the administrator handles a report from the app; the demo set fills every tab; full acceptance testing passes on iPhone and Android.

### Task 62 — API: V2 demo data, deletion audit, purge of removed files, README

- **Side:** `api` · **Depends on:** 59, 67 (and 36, 44, 58, whose removable content it purges) · **Model:** Sonnet
- **Create:** `Features/DemoData/DemoSouvenirs.cs`, `DemoCare.cs`, `DemoProfessionals.cs`, `DemoFriends.cs`, `Features/Photos/RemovedContentPurgeJob.cs` (see below), tests `Users/AccountDeletionV2Tests.cs`, `Photos/RemovedContentPurgeTests.cs`.
- **Modify:** `Features/DemoData/DemoPeople.cs` (members without a dog, carers, areas), `DemoCommunity.cs`, `DemoConversations.cs`, `DemoWalks.cs`, `DemoDataBuilder.cs`, `DemoDataService.cs` (deletion of the whole set), `Infrastructure/Jobs/BackgroundJobsService.cs`, `api/tests/Uzu.Api.Tests/DemoData/DemoDataInvariantTests.cs`, `api/README.md`, `docs/deployment.md`.
- **Purge of removed files (decision):** the specification (§4.3, §6) names this job ("purge of removed files", setting `Photos:RemovedRetention`, `Photo.PurgedAt`) but assigns it to no task. Task 36 cannot carry it (in lot 1 the only removable content, a message, has no file) and removable content with files only exists after tasks 44 and 58; it is therefore **placed here, in task 62**, the last API task. `RemovedContentPurgeJob` erases the files of removed content (souvenir photos, photos) when all its reports are `Closed`, and at the latest `Photos:RemovedRetention` (90 days) after the removal, keeps the text copy with the report, sets `PurgedAt`, and never erases twice after a restart (ADR 0019). Content deleted by its author is not concerned: it is erased at once, files included (tasks 36 and 44).

| Rule | Test |
| --- | --- |
| The set covers every kind of pin, feed card and conversation, and every care state; every friendship state (friend, received request, sent request, ignored request), suggestions (walk buddy, friend of a friend) and souvenirs of both audiences | `DemoDataInvariantTests.Covers_v2_content` |
| Deleting the set leaves no row and no file | `DemoDataTests` (V2 cases added) |
| After an account deletion, no personal data remains (area, carer profile, souvenirs, photos, conversation members, friendships and friend requests) | `AccountDeletionV2Tests.Nothing_personal_remains` |
| The files of removed content are erased when all its reports are `Closed`, and at the latest 90 days after the removal; the text copy stays with the report | `RemovedContentPurgeTests.Files_erased_at_close_or_retention` |
| Restoring content after its files were erased: 409 `report.content_purged`; the job never erases twice | `RemovedContentPurgeTests.Restore_after_purge_and_once_only` |

- **Validation:** standard API; `dotnet test --filter "FullyQualifiedName~DemoData|FullyQualifiedName~AccountDeletion|FullyQualifiedName~RemovedContentPurge"`.
- **Done when:** tests green; API README up to date with every V2 endpoint and setting.

### Task 63 — Mobile: welcome for members without a dog and final navigation

- **Side:** `mobile` · **Depends on:** 62 merged · **In parallel with:** 64 · **Model:** Sonnet
- **Create:** `src/app/(app)/welcome.tsx` (« J'ai un chien », « Je peux garder des chiens », « Les deux », « Je découvre »), tests `src/__tests__/onboarding.test.tsx`.
- **Modify:** `src/lib/welcomeNudge.ts`, `src/app/(app)/edit-profile.tsx`, `src/app/(app)/_layout.tsx`, `src/app/(app)/(tabs)/profile.tsx` (no-dog state), empty states of the five tabs, `src/strings/fr.ts` (`welcome` block).
- **Rules and tests:** « Je peux garder des chiens » leads to the carer profile, then to « Ma zone » (`onboarding.test.tsx`); no screen blocks a member without a dog (`onboarding.test.tsx`); a pending invitation is still opened after the welcome (`pending-invitation.test.tsx`).
- **Validation:** standard mobile; `npm test -- onboarding pending-invitation navigation-order`.
- **Done when:** sign-up path without a dog played.

### Task 64 — Mobile: moderation screen

- **Side:** `mobile` · **Depends on:** 62 merged · **In parallel with:** 63 · **Model:** Sonnet
- **Create:** `src/api/admin.ts`, `src/app/(app)/admin/reports/index.tsx`, `src/app/(app)/admin/reports/[id].tsx` (copy, current state, remove with a reason, restore, suspend, close), tests `src/__tests__/admin-moderation.test.tsx`.
- **Modify:** `src/app/(app)/(tabs)/profile.tsx` (entry visible if `isAdmin`), `src/notifications/routing.ts` (`report_created`, `content_removed`), `src/app/(app)/_layout.tsx`, `src/strings/fr.ts` (`admin` block).
- **Rules and tests:** entry absent for a non-administrator (`admin-moderation.test.tsx`); removal asks for a reason and a confirmation (`admin-moderation.test.tsx`); the `report_created` notification opens the report (`src/notifications/__tests__`).
- **Validation:** standard mobile; `npm test -- admin-moderation routing`.
- **Done when:** a report handled end to end from the app.

### Task 65 — Mobile: texts, warnings and README

- **Side:** `mobile` · **Depends on:** 63, 64 · **Model:** Sonnet
- **Modify:** `src/strings/legal.ts` (terms and privacy: connecting people, care, content, area, reviews, friends and friend requests; "provisional" banner kept), `src/components/CareDisclaimer.tsx`, `mobile/README.md` (new screens, settings, tests), `src/strings/__tests__/` (presence of the sections).
- **Rules and tests:** each new error code of the API has a French message (`src/strings/__tests__` compared with the codes of `schema.d.ts` when possible, otherwise a hand-maintained list); 429 handled on the new writes (existing test extended).
- **Validation:** standard mobile.
- **Done when:** texts ready for the lawyer's review; README up to date.

### Task 66 — V2 acceptance testing

- **Side:** orchestrator · **Depends on:** 62 to 65 · **Model:** Opus
- **Steps:** replay the "Done when" scenarios of lots 1 to 7 in the iOS simulator and the Android emulator, in light and dark, with the enlarged font; check privacy (no raw coordinate in the database: `select st_astext(home_area) from users` gives only cell centers) and indistinguishability (with two accounts: an ignored friend request and a request to an account that blocked the sender give the same result on the sender's side); note each defect in a `docs/revue-v2.md`; fix them through dedicated tasks.
- **Done when:** no blocking defect; list of what could not be tried (real device, real notifications, Apple and Google sign-in).

---

## Open questions

Each question has a default value: without an answer, the V2 specification retains it and notes it in "Autonomous choices". Questions **1, 2, 3, 5 and 24 are settled by the project owner**. The specification (section 7) writes down the defaults retained for the others; rows below are updated with what it adds.

| No. | Question | Recommended default |
| --- | --- | --- |
| 1 | Who can write to whom? | **Decided.** Conversation open between friends and between people who shared a non-cancelled walk or a care request; otherwise a friend request with an optional short message, whose acceptance opens the conversation. A single kind of request: the "message request" is removed |
| 2 | Primary owner (the note in the open points) versus equal rights (ADR 0042)? | **Decided**: three levels, primary owner (the creator), co-owner, regular carer; the note takes precedence over ADR 0042; the role passes to the oldest co-owner when the primary leaves (a suspended primary keeps the role, and the actions reserved to them are frozen meanwhile). **Matrix (task 49) validated cell by cell by the project owner**: edit the page, create a care request, invite or remove a carer (primary and co-owner, not the carer); register for walks, publish souvenirs (the three levels); invite a co-owner, remove a co-owner, delete the dog, hand over the role (primary only). Promoting a carer to co-owner is not covered: the carer leaves, then accepts an owner invitation |
| 3 | Photo storage in production? | **Decided**: S3-compatible object storage hosted in the European Union, by default (already written for the demo); local disk only in development. The choice of hosting provider remains, made at publication; it blocks no task |
| 4 | Separate gallery or derived from souvenirs? | Derived: a gallery photo is a souvenir photo. Cover and avatar stay apart |
| 5 | Audience of a souvenir? | **Decided**: two levels chosen by the author, « Tous les membres » (default) or « Amis seulement ». Hidden members never see it; « Afficher dans le fil » switch; no "walk buddies only" level in V2 |
| 6 | A souvenir without a photo? | No: 1 to 6 photos, optional text (1,000 characters) |
| 7 | Who can tag a dog? | Its owners (primary and co-owners), its regular carers, its one-off carer during the care (+ 24 h); an owner of a tagged dog, like the author, removes a tag |
| 8 | Feed radius and definition of buddies? | 15 km, adjustable (`Feed:RadiusKm`); buddy = present on the same walk done, with no date limit; my friends' souvenirs show at any distance |
| 9 | Size of the approximate area and label? | Cell of about 2 km; the circle shown has the radius of half the cell diagonal and always contains the true position; label suggested by the phone's reverse geocoding, editable; clearing the area also turns off "show me on the map" |
| 10 | Published care requests on the map? | Yes, a separate pin family (approximate circle with a glyph, never an address) with its own chip, included in « Tout » |
| 11 | Rights of a one-off carer: exact window? | Registration for walks that start during the care; tagging during the care and 24 h after; cancelling the care = the carer's upcoming registrations cancelled |
| 12 | Do carer links count in the 20 dogs? | No; separate cap of 30 |
| 13 | Review format? | Rating from 1 to 5 and text of 10 to 500 characters, both ways, one per request, published double blind within 14 days |
| 14 | Suspension: visible content? | Hidden while the account is suspended, restored on reinstatement; the profile itself stays visible as in V1 and its messages in conversations stay visible; what the suspension cancelled (care requests, applications, upcoming cares) is not restored |
| 15 | Removed content: how long to keep the files? | Hidden at once; files erased when the report is closed, at the latest 90 days after (`Photos:RemovedRetention`), by the purge job of task 62; copy kept with the report; restoring after that: 409 `report.content_purged`. Content deleted by its author is erased at once, files included; the 90 days concern only content removed by an administrator. To be validated by the lawyer |
| 16 | "Recently active"? | Shown by default, to within 7 days, can be hidden in the profile |
| 17 | Kennels and professionals: a new entity or a typed organization? | Typed organization, validated by hand as in V1; exact address public |
| 18 | Mention of categories 1 and 2 (the note in the open points)? | Optional field on the dog, leash and muzzle reminder on walks and cares; wording validated by the lawyer |
| 19 | Administration screen (the note in the open points)? | Moderation screen in the app, reserved for administrators (task 64); no web version in V2 |
| 20 | Identity verification? | V3; to review if the pilot shows that trust blocks cares |
| 21 | Who manages a care request when the dog has several owners? | The creator of the request (primary or co-owner) chooses the carer; the other owners see the request and the care in their Agenda; the creator or any owner of one of the dogs can cancel the request or the care |
| 22 | Photos in private messages? | Not in V2 |
| 23 | Panel and List views (ADR 0028) with the map of everything? | Kept; the List shows all filtered kinds, sorted by distance |
| 24 | Does an individual available to look after dogs appear on the map by default? | **Decided**: no. They appear only after their agreement, off by default (privacy in a village) |
| 25 | Who sees a person's friend list? | Their friends only; the friend count is visible to all members. A setting (« everyone » or « nobody ») is added if the owner asks |
| 26 | Friend request limits? | Message of 300 characters at most; 30 pending sent requests, ignored included; no expiry in V2; two crossing requests count as acceptance; a request cancelled then sent again is a new notified request, bounded by the rate limit and the cap of 30; an ignored request still shows as "sent" to its sender and can still be accepted by its addressee |
| 27 | What happens to the private conversation when a friend is removed? | Reading kept; sending closed, unless a walk or a care is shared (`conversation.not_allowed`) |
| 28 | Friend suggestions: which criteria? | People I walked with, then friends of friends; sorted by walks together then friends in common; 20 by default; no hiding of a suggestion in V2 |
| 29 | Should a walk be suggested first to a friend who never walked with me? | No: a friend is not a stranger; the suggestion only targets candidates who are neither friends nor walk buddies |
| 30 | Status of ADRs 0046 to 0056? | They stay "Proposed" until the project owner approves them; the V2 specification (v0.1) follows this plan and is reviewed together with them (section 7.3 of the specification) |
| 31 | Texts of the new notifications? | The proposals of section 4.15 of the specification stand, except those given by this plan (`content_removed`, `friend_request`, `friend_accepted`), which are fixed; to be reviewed by the owner (section 7.3 of the specification) |
| 32 | Legal points of the V2 scope (care, dog categories, reviews, retention, location)? | They may change rules of the specification; texts stay provisional and publication stays blocked until the lawyer's review (section 7.3 of the specification) |

## Differences from V1 ADRs and specification

| Difference | Source | Resolution | ADR |
| --- | --- | --- | --- |
| A single photo per profile and per dog, local disk | ADR 0010, specification §3 | `Photo` entity, thumbnails, S3 in production | 0046 |
| No user position stored; location only at use | ADR 0021 | Area rounded by the server, optional | 0047 |
| Blocking limited to registrations; `GET /users/{id}` and `GET /dogs/{id}` ignore blocks | ADR 0037, specification §4.7 | Mutual hiding, indistinguishable 404 responses | 0048 |
| Reports limited to a person, a dog, a walk; administration without a screen; `report_created` without a link | ADR 0020, 0036, specification §4.7 | Polymorphic target, removal, moderation screen, link | 0049 |
| Equal rights between owners, no primary owner; role `Trusted` "Personne de confiance" | ADR 0042 (decision 2), specification §4.1 | Three levels (primary owner, co-owner, `Carer` « Gardien régulier ») and rights matrix; the project owner's note in the open points takes precedence over decision 2 | 0050 |
| Registration reserved to owners | Specification §4.3 | `DogAccess.CanRegisterAsync`: primary owner, co-owner, regular carer, one-off carer within the window | 0050, 0053 |
| Deleting a dog reserved to the last owner (`dog.has_other_owners`) | ADR 0042 (decision 4) | Reserved to the primary owner, even if co-owners remain, who are told (`dog_deleted`, like the carers); a primary who leaves hands over their role | 0050 |
| Message attached to a walk; thread reserved to the walk | Specification §3, §4.4 | `Conversation`; old endpoints kept; private conversation open between friends or people who share a walk or a care, otherwise a friend request (no separate "message request") | 0052, 0056 |
| No relation between members outside walks; blocking with no effect on a friendship | Specification §3, §4.7 | `Friendship` (request accepted or silently ignored), social proof, suggestions; blocking deletes the friendship and stays indistinguishable | 0048, 0056 |
| No real time | ADR 0008 | **Maintained**: no strong reason to change at pilot scale; the Discussions tab refreshes on return and every 15 s in an open conversation | 0052 |
| Tabs named by their sort order (`index`, `mine`, `profile`) | ADR 0026 | `index`, `feed`, `mine`, `inbox`, `profile`; the equal length of `feed` and `mine` is to be checked by the order test (fallback without equality: `feed`, `agenda`, `messages`, `my-profile`, updating the links to `/mine` and `/profile`) | 0055 |
| Walks tab with two views | ADR 0028 | Becomes the map of everything; views kept | 0054 |
| Pins for walks only; `pro` token | ADR 0030 | Tokens per pin kind, contrasts tested | 0054 |
| "Walk thread" | V1 scope, `fr.ts` | « Discussion de la balade », so as not to be confused with the Feed tab | 0055 |
| Organization with a city only | Specification §3 | `Kind`, exact point, contact | 0054 |
| Care, kennels "later" | V1 scope | Enter V2 (project owner's decision) | — |

## What this plan does not cover

| Step | What is needed | Effect until it is done |
| --- | --- | --- |
| Apple, Google, Expo, Play Console accounts | Unchanged since V1 | Test sign-in, logged notifications |
| Production host and object storage | The project owner chooses the host, at publication (S3 object storage in the European Union is already decided: question 3) | Photos on disk, a single instance |
| Lawyer | Points of the [V2 scope](scope-v2.md) | Provisional texts; publication blocked |
| Store listings | Texts, screenshots, data declarations | Publication blocked |

## What could not be verified when writing this plan

- How Expo Router breaks a tie between two tab names of the same length (`feed`, `mine`): the `navigation-order.test.ts` test will tell.
- The reverse geocoding of `expo-location` on Android without a key or third-party service.
- The current store rules on content published by members and meetings between strangers.
- The cost of object storage and photo traffic at a European host.
- The cost of the social proof queries (friends in common, "walked with") on a profile at real scale: measured only on the demo set in task 67.
