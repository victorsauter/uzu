# Uzu — V2 technical specification

**Version:** 0.1 · 01/12/2026

This document turns the [V2 scope](scope-v2.md) into a data model, rules and endpoints. It is the contract between the API and the mobile app for tasks 34 to 68 of the [V2 plan](plan-v2.md).

It **complements** the [V1 specification](specification-v1.md) and keeps its structure. What does not change refers to the V1 section by number ("V1 §4.2"). What changes is rewritten in full here and overrides V1. Code identifiers, enum values, routes and error codes are in English. Text shown to users is in French, using "tu"; it is quoted here as French strings next to the English identifier. The product term "souvenir" is kept as is.

The exact shape of responses remains that of [`api/openapi.json`](../api/openapi.json), which is authoritative once a task is delivered; this document gives the rules and the expected fields. Technical decisions are in ADRs 0046 to 0056, accepted by the project owner on 23/12/2026:

| ADR | Subject |
| --- | --- |
| [0046](adr/0046-multiple-photos-and-object-storage.md) | Multiple photos, thumbnails, object storage in production |
| [0047](adr/0047-approximate-area-for-individuals.md) | Approximate area for individuals |
| [0048](adr/0048-mutual-blocking-and-content-hiding.md) | Mutual blocking and content hiding |
| [0049](adr/0049-content-reports-and-moderation.md) | Content reports, removal, moderation screen |
| [0050](adr/0050-dog-roles-three-levels.md) | Dog roles: three levels of rights |
| [0051](adr/0051-souvenirs-and-feed.md) | Souvenirs and a feed computed on read |
| [0052](adr/0052-unified-messaging.md) | Unified messaging |
| [0053](adr/0053-care-between-members.md) | Care between members |
| [0054](adr/0054-unified-map-and-typed-organizations.md) | Unified map and typed organizations |
| [0055](adr/0055-five-tab-navigation.md) | Five-tab navigation (now four tabs and a create button: [ADR 0058](adr/0058-tab-bar-with-central-create-button.md), [ADR 0068](adr/0068-one-app-drawn-tab-bar.md)) |
| [0056](adr/0056-friends-and-friend-requests.md) | Friends and friend requests |

Choices made without explicit approval are listed at the end, in section 7 "Autonomous choices".

## 1. API conventions

Unchanged: base `/api/v1`, JSON, identifiers, dates, authentication, tokens, `problem+json` errors with `code`, suspended account, limits and environments (V1 §1). Added:

- **Cursor pagination.** The feed, souvenirs, galleries, comments, friends, friend requests, conversations, reviews and the care journal are paged with `before` and `limit`. The response is `{ items, next }`: `next` is an opaque cursor (string), null when there is nothing more; it is sent back unchanged as `before`. A malformed cursor, or one from another list, returns 400 `request.invalid`. Items go from newest to oldest, except comments and messages (see below).
- **Messages.** `GET /conversations/{id}/messages` keeps the contract of `GET /walks/{id}/messages` (V1 §1): `before` is a message id, the response is `MessagePageResponse { items, hasMore }`, the most recent messages are loaded first and returned oldest first. Comments follow the same order (most recent loaded, returned oldest first), with an opaque cursor.
- **List limits.** `limit` defaults to 50 with a maximum of 100 (V1 §1), except: feed 20 by default, 50 at most; friend suggestions 20 and 50; a human's walk buddies 20 and 50; a dog's buddies 6 and 20; `GET /places` 200 at most; `GET /search` 10 by default and 20 at most, per section.
- **Photos.** A souvenir or organization photo is a `Photo` entity with a thumbnail (§4.1). `photoUrl`, `url` and `thumbnailUrl` are relative paths (`/photos/...`), served without authentication under a random name, as in V1 (ADR 0010, 0046). In production, files live in S3-compatible object storage hosted in the European Union, in a private bucket (the API relays the bytes); local disk is only for development and tests (`Storage__*` variables, [deployment guide](deployment.md)).
- **Positions.** A coordinate received for a human's area is never stored as received, never written to a log, never echoed in an error message (§4.2).
- **Mandatory paths.** Every content read goes through `BlockQueries` (§4.4); every "is this a friend?" test and every "Friends only" audience goes through `FriendQueries` (§4.6).
- **Sensitive writes.** These endpoint names are added to `RateLimiting.SensitiveEndpoints` (ADR 0031): `uploadDraftPhoto`, `sendFriendRequest`, `acceptFriendRequest`, `createSouvenir`, `createComment`, `pawSouvenir`, `createCareRequest`, `applyToCareRequest`, `createCareReview`, `startDirectConversation`, `postConversationMessage`, `addOrganizationPhoto`, and, because each of them notifies someone (§4.14), `createOrganization`, `resubmitOrganization`, `createOrganizationChangeRequest`, `adminApproveOrganization`, `adminRejectOrganization`, `adminAcceptOrganizationChangeRequest`, `adminDeclineOrganizationChangeRequest`. Beyond the limit: 429 `rate_limit.exceeded`.

### 1.1 New error codes

| Code | Status | When |
| --- | --- | --- |
| `request.invalid` | 400 | Malformed `before` cursor (V1 code, new use) |
| `photo.draft_limit` | 409 | 21st pending photo draft |
| `carer.home_area_required` | 409 | "Show me on the map" without an area |
| `report.duplicate` | 409 | Second open report by the same person on the same content |
| `report.no_content` | 409 | Removing or restoring the content of a report that targets no content, or whose content no longer exists |
| `report.content_purged` | 409 | Restoring content whose files have already been erased |
| `friend.self` | 409 | Friend request to oneself |
| `friend.already_requested` | 409 | A request from me to this person already exists (ignored included) |
| `friend.already_friends` | 409 | Friend request to a friend |
| `friend.pending_limit` | 409 | 31st pending sent request |
| `friend.not_found` | 404 | Unknown request, or one that does not concern me for the requested action |
| `friend.list_private` | 403 | Friend list of a person one is not friends with |
| `souvenir.not_found` | 404 | Souvenir unknown, deleted, removed or invisible to the reader |
| `souvenir.forbidden` | 403 | Editing, deleting or removing a photo from someone else's souvenir; removing a tag without the right to |
| `souvenir.walk_not_attended` | 409 | Linked walk the author did not attend, or that has not started |
| `souvenir.last_photo` | 409 | Removing the last photo of a souvenir |
| `comment.not_found` | 404 | Comment unknown or invisible |
| `comment.forbidden` | 403 | Deleting someone else's comment on someone else's souvenir |
| `dog.not_primary_owner` | 403 | A co-owner attempts an action reserved to the primary owner |
| `dog.target_not_owner` | 409 | Handing the primary role to someone who is not a co-owner |
| `dog.cannot_remove_primary` | 409 | Removing the primary owner through `DELETE /dogs/{id}/members/{userId}` |
| `dog.member_not_found` | 404 | Removing a human who is not linked to the dog |
| `dog.already_member` | 409 | Accepting an invitation for a dog one is already linked to, whatever the role (replaces `dog.already_owner`) |
| `dog.carer_limit_reached` | 409 | 31st regular-carer link |
| `invitation.limit_reached` | 409 | 11th pending invitation for a dog |
| `care.not_found` | 404 | Care request or care unknown or invisible |
| `care.forbidden` | 403 | Action reserved to another party of the request or care; creating a request without owning each dog (a carer included) |
| `care.invalid_period` | 400 | Dates contrary to the rules of the request kind |
| `care.home_area_required` | 409 | Publishing a request without an area |
| `care.already_applied` | 409 | Second application by the same person to a request |
| `care.not_open` | 409 | The request is no longer `Open` (edit, application, acceptance) |
| `care.application_not_pending` | 409 | Accepting, declining or withdrawing an application that is no longer `Pending` |
| `care.not_cancellable` | 409 | Cancelling a care that is completed or already cancelled |
| `care.not_in_series` | 409 | Stopping the series of a non-repeating or already stopped request |
| `review.not_found` | 404 | Review unknown, removed or not readable by the reporter (used when reporting a review, §4.3) |
| `review.forbidden` | 403 | Review by someone who is neither the creator nor the carer |
| `review.not_open` | 409 | Review before any `Completed` care of the request |
| `review.duplicate` | 409 | Second review by the same author on the same request |
| `review.window_closed` | 409 | Review more than 14 days after the end of the last care |
| `conversation.not_found` | 404 | Any read or write on a conversation id that is unknown, that one is not a member of, or that a block hides (`POST /conversations/direct` towards a hidden person answers `user.not_found` instead) |
| `conversation.not_allowed` | 403 | Direct conversation or send refused by the contact rules (§4.13) |
| `organization.photo_limit` | 409 | 11th photo of an organization |
| `organization.review_required` | 409 | Direct change of the name or kind of an organization approved once (§4.14) |
| `organization.changed_since_review` | 409 | Approval of a name or kind that is no longer the current one, or acceptance of a change request sent when the name or kind was another (§4.14) |
| `organization.decided_meanwhile` | 409 | Refusal of an organization, or withdrawal of its approval, when its status is no longer the one the administrator read (§4.14) |
| `organization.not_rejected` | 409 | Asking for a new validation of an organization that is not `Rejected` (§4.14) |
| `organization_change.not_found` | 404 | Unknown change request of this organization (§4.14) |
| `organization_change.already_pending` | 409 | A change request of this organization is already waiting (§4.14) |
| `organization_change.not_pending` | 409 | Withdrawing, accepting or declining a change request that is no longer waiting (§4.14) |
| `organization_change.unchanged` | 409 | Change request for the current name and kind (§4.14) |

**Removed codes:** `dog.has_other_owners` (replaced by `dog.not_primary_owner`, §4.9) and `dog.already_owner` (replaced by `dog.already_member`).

V1 codes keep their meaning. Reused V1 codes: `user.not_found` (hidden or unknown profile), `dog.not_found`, `dog.forbidden`, `dog.last_owner`, `dog.limit_reached`, `photo.not_found`, `report.self`, `admin.forbidden`, `account.suspended`, `walk.not_open`, `message.forbidden`, `validation.failed`.

## 2. Enumerations

V1 enumerations remain (V1 §2). New or changed:

| Enumeration | Values | Displayed labels (French) |
| --- | --- | --- |
| `InterestTag` | `Hiking`, `Canicross`, `Training`, `Agility`, `Swimming`, `Nature`, `CityWalks`, `Puppies`, `SeniorDogs`, `Adoption`, `Photography`, `DogSports` | « Randonnée », « Canicross », « Éducation », « Agility », « Baignade », « Nature », « Balades en ville », « Chiots », « Chiens âgés », « Adoption », « Photo », « Sports canins » |
| `Housing` | `House`, `Apartment`, `Other` | « Maison », « Appartement », « Autre » |
| `DayOfWeek` | `Monday` … `Sunday` (.NET names) | « Lundi » … « Dimanche » |
| `CareKind` | `OneOffWalk`, `DayCare`, `OvernightCare` | « Promenade », « Garde à la journée », « Garde avec nuits » |
| `CarePlace` | `CarerHome`, `OwnerHome` | « Chez le gardien », « Chez le propriétaire » |
| `CareRequestStatus` | `Open`, `Confirmed`, `Cancelled`, `Expired`, `Completed` | « Ouverte », « Confirmée », « Annulée », « Expirée », « Terminée » |
| `CareApplicationOrigin` | `Invited`, `Applied` | « Invitation », « Candidature » |
| `CareApplicationStatus` | `Pending`, `Accepted`, `Declined`, `Withdrawn` | « En attente », « Acceptée », « Refusée », « Retirée » |
| `CareStatus` | `Scheduled`, `Completed`, `Cancelled` | « Prévue », « Terminée », « Annulée » (« En cours » is computed: `Scheduled` and started) |
| `MyCareRole` | `Owner`, `Carer` | « Mes demandes », « Mes gardes » |
| `DogLegalCategory` | `None`, `Category1`, `Category2` | « Aucune », « Catégorie 1 », « Catégorie 2 » |
| `DogMemberRole` | `Owner`, `Carer` (`Trusted` and `Educator` dropped) | « Propriétaire » or « Copropriétaire » (depending on `isPrimary`), « Gardien régulier » |
| `DogMyRole` | `PrimaryOwner`, `CoOwner`, `Carer` | « Propriétaire », « Copropriétaire », « Gardien régulier » |
| `BroughtAs` | `Owner`, `RegularCarer`, `OneOffCarer` | « Propriétaire », « En garde », « En garde » (the one-off carer is shown as « Garde en cours » on the dog page) |
| `OrganizationKind` | `Club`, `Educator`, `Kennel`, `OtherProfessional` | « Club », « Éducateur », « Pension », « Autre professionnel » |
| `OrganizationChangeRequestStatus` (§4.14) | `Pending`, `Accepted`, `Declined`, `Withdrawn` (by the owner), `Cancelled` (the organization closed) | « En attente », « Acceptée », « Refusée », « Annulée » (`Withdrawn` and `Cancelled`; the second is not drawn, by delegation, §4.14 "Still to settle") |
| `OrganizationEventKind` (§4.14) | `Submitted`, `Resubmitted`, `ChangeRequested`, `Rejected`, `ApprovalWithdrawn`, `Approved`, `Closed` | Not shown as labels: they choose the sentence before the date (§4.14) |
| `AdminOrganizationFilter` (§4.14) | `Pending`, `Approved`, `Rejected`, `Closed`, `All`: the `status` parameter of `GET /admin/organizations`. `All` is not a stored status: `OrganizationStatus` does not change | `Pending`: the section « À valider » of « À traiter »; « Validées », « Refusées », « Toutes »; `Closed` has no filter in the app |
| `ConversationKind` | `Walk`, `Direct`, `Care` | « Balade », « Privée », « Garde » |
| `ConversationFilter` | `All`, `Walks`, `Direct`, `Care` | « Toutes », « Balades », « Privées », « Gardes » |
| `FriendshipStatus` | `Pending`, `Accepted` | « En attente », « Amis » |
| `FriendshipState` | `None`, `RequestSent`, `RequestReceived`, `Friend` | « Ajouter en ami », « Demande envoyée », « Demande reçue », « Ami » |
| `FriendRequestDirection` | `Received`, `Sent` | « Demandes reçues », « Demandes envoyées » |
| `FriendSuggestionReason` | `WalkedTogether`, `FriendsOfFriends` | « Vous avez marché ensemble », « Amis en commun » |
| `SouvenirAudience` | `Members`, `Friends` | « Tous les membres », « Amis seulement » |
| `FeedFilter` | `All`, `Nearby`, `Friends` | « Tout », « Autour de moi », « Mes amis » |
| `FeedItemKind` | `Souvenir`, `NewWalk`, `NewDog`, `DogBirthday`, `CareRequest` | « Souvenir », « Nouvelle balade », « Nouveau chien », « Anniversaire », « Demande de garde » |
| `PlaceKind` | `Carer`, `Kennel`, `Professional`, `Club`, `CareRequest` | « Gardiens », « Pensions », « Professionnels », « Clubs et éducateurs », « Demandes » |
| `ReportContentKind` | `Message`, `Souvenir`, `Photo`, `Comment`, `CareRequest`, `Review`, `FriendRequest` | « Message », « Souvenir », « Photo », « Commentaire », « Demande de garde », « Avis », « Demande d'ami » |
| `ReportType` | V1 + `InappropriateContent`, `Spam`, `Harassment`, `PrivacyViolation` | V1 + « Contenu inapproprié », « Spam », « Harcèlement », « Atteinte à la vie privée » |
| `NotificationCategory` | V1 + `Care`, `Social` | « Gardes », « Vie sociale » |

## 3. Data model

Conventions: `Guid` for identifiers, UTC `DateTimeOffset` for instants, `geography(Point, 4326)` for points. "Null if account deleted" means a `SetNull` foreign key. "Deleted with X" means `Cascade`. Enum lists are stored as `text[]` of names, like `Walk.allowedSizes`.

### 3.1 Changed V1 entities

| Entity | Added or changed fields | Task |
| --- | --- | --- |
| `User` | `bio` raised to 1,000 characters; `homeArea` (point, null: cell center, never the received point); `homeAreaLabel` (2 to 80, null; set if and only if `homeArea` is set); `interestTags` (list of `InterestTag`, 8 at most, no duplicates); `lastActiveOn` (date, null); `showLastActive` (boolean, true by default); `feedSeenAt` (instant, null: the last feed visit, §4.8) | 34, 35, 40, C3 |
| `Dog` | `favoriteToy`, `favoriteTreat`, `favoriteTerrain` (60 characters at most each, null); `legalCategory` (`DogLegalCategory`, `None` by default) | 41 |
| `DogMember` | `role` accepts `Carer`; `isPrimary` (boolean); partial unique index on (`dogId`) where `isPrimary`: one primary per dog. Migration `AddDogCarerRole` marks as primary the oldest `Owner` link of each dog | 49 |
| `DogInvitation` | `role` accepts `Owner` (co-owner) and `Carer` | 49 |
| `Registration` | `broughtAs` (`BroughtAs`, `Owner` for existing rows) | 49, 51 |
| `Message` | `conversationId` replaces `walkId` (deleted with the conversation); `removedAt` (null). Migration `AddConversations` creates one conversation per walk that has messages and attaches every message to it, order kept, with rollback | 36, 56 |
| `Report` | `contentKind` (`ReportContentKind`, null), `contentId` (null, no foreign key: polymorphic target), `contentSnapshot` (text ≤ 2,000, null); `targetUserId` receives the content author; index on (`contentKind`, `contentId`) | 36 |
| `Organization` | `kind` (`OrganizationKind`, required; `Club` for existing ones); `location` (exact point, null); `addressLabel` (≤ 160, null); `phone` (≤ 30, null); `website` (≤ 200, `https` only, null); `publicEmail` (≤ 320, null) | 58 |
| `Organization` | `approvedAt` (instant, null: the first approval; kept after a withdrawal, never cleared; locks the name and kind, §4.14). Existing rows: set for every `Approved` organization, and for a `Rejected` one that has a walk or a membership other than its owner's, whatever its status, since a walk and a join request both required an approval; the real date is not known for them, so their creation date stands for it. Rows created already `Approved`, without going through `approve` (the demo data), set it too. Migration `AddOrganizationApprovedAt` | DEV-226, lock |
| `Organization` | `rejectionReason` (3 to 500 characters, null: set by a rejection, cleared by an approval; null for the organizations rejected before it exists). Migration `AddOrganizationDecisionDates` | DEV-226, administration |
| `Organization` | `resubmittedAt` (instant, null: the last « Demander une nouvelle validation »), `rejectedAt` (instant, null: the last refusal or withdrawal), both cleared by an approval; `lastApprovedAt` (instant, null: the last approval, while `approvedAt` keeps the first); `closedAt` (instant, null). They give the dates shown to the administrator and the order of « Toutes » (§4.14). Existing rows, whatever their status: `lastApprovedAt` takes `approvedAt`, the only approval known, except when `approvedAt` equals `createdAt`: that date only stands for an unknown one (row above), so `lastApprovedAt` stays null. The three other dates stay null. What the administrator receives then: §4.14, "Dates before the feature". Rows created already `Approved` (the demo data) set `lastApprovedAt` too. Same migration | DEV-226, administration; proposal, like the data model of ADR 0078 |
| `NotificationPreferences` | `care`, `social` (booleans, true by default) | 50, 67 |

### 3.2 New entities

**`Photo`** (task 34): a souvenir or organization photo. Without an attachment, it is a draft.

| Field | Type | Rules |
| --- | --- | --- |
| `id` | Guid | Key |
| `uploaderId` | Guid, null | Null if account deleted |
| `fileName` | text ≤ 64 | Cleaned original (V1 §1) |
| `thumbnailFileName` | text ≤ 64 | Thumbnail, 640 px on the long side at most |
| `width`, `height` | integers | Of the original after processing |
| `position` | integer | Order in the souvenir or organization, from 0 |
| `souvenirId` | Guid, null | Deleted with the souvenir (files erased after commit) |
| `organizationId` | Guid, null | Deleted with the organization |
| `createdAt` | instant | |
| `removedAt` | instant, null | Removal by an administrator |
| `purgedAt` | instant, null | Internal: files erased after a removal (§4.3) |

Constraint: at most one of `souvenirId`, `organizationId`. Index on (`uploaderId`, `createdAt`) for drafts.

**`CarerProfile`** (task 40): the « Je peux garder des chiens » block. Deleted with the human.

| Field | Type | Rules |
| --- | --- | --- |
| `userId` | Guid | Key, and foreign key to `User` |
| `isAvailable` | boolean | Available to look after dogs |
| `showOnMap` | boolean | False by default; requires an area |
| `careKinds` | list of `CareKind` | At least one value when available |
| `places` | list of `CarePlace` | Optional |
| `acceptedSizes` | list of `DogSize` | At least one value when available |
| `housing` | `Housing`, null | |
| `hasEnclosedGarden` | boolean | |
| `otherAnimals` | text ≤ 200 | Empty by default |
| `usualDays` | list of `DayOfWeek` | No duplicates |
| `note` | text ≤ 500 | Empty by default |
| `updatedAt` | instant | |

**`Friendship`** (task 67): a friend request, then the friendship. One row per pair.

| Field | Type | Rules |
| --- | --- | --- |
| `id` | Guid | Key |
| `requesterId`, `addresseeId` | Guid | Deleted with either |
| `pairKey` | text ≤ 65 | Both ids sorted (`{smaller}_{larger}`, `N` format); unique |
| `status` | `FriendshipStatus` | `Pending` then `Accepted` |
| `message` | text ≤ 300, null | Optional request message |
| `messageRemovedAt` | instant, null | Message removed by an administrator |
| `createdAt` | instant | |
| `acceptedAt` | instant, null | |
| `ignoredAt` | instant, null | Request ignored by its addressee, or created already ignored (block) |

Indexes on (`addresseeId`, `status`) and (`requesterId`, `status`).

**`Souvenir`** (tasks 44, 51): text, 1 to 6 photos, tagged dogs.

| Field | Type | Rules |
| --- | --- | --- |
| `id` | Guid | Key |
| `authorId` | Guid | Deleted with the author |
| `text` | text ≤ 1,000 | Optional (empty allowed) |
| `walkId` | Guid, null | Linked walk |
| `careId` | Guid, null | Linked care (journal); at most one of `walkId`, `careId` |
| `showInFeed` | boolean | True by default |
| `audience` | `SouvenirAudience` | `Members` by default |
| `area` | point, null | Cell center (§4.7); GiST index |
| `createdAt` | instant | Indexed |
| `editedAt` | instant, null | Set when the text changes |
| `removedAt` | instant, null | Removal |
| `pawNotifiedAt` | instant, null | Internal: last paw notification |

**`SouvenirDog`**: `souvenirId`, `dogId` (composite key; deleted with the souvenir or the dog), `taggedById` (null if account deleted), `createdAt`. Ten dogs at most per souvenir.

**`SouvenirReaction`** (task 45): `souvenirId`, `userId` (composite key; deleted with the souvenir or the human), `createdAt`. One paw per person per souvenir.

**`Comment`** (task 45): `id`, `souvenirId` (deleted with the souvenir), `authorId` (null if account deleted), `text` (1 to 500), `createdAt`, `removedAt` (null). Index on (`souvenirId`, `createdAt`).

**`CareRequest`** (task 50): a walk or care request.

| Field | Type | Rules |
| --- | --- | --- |
| `id` | Guid | Key |
| `createdById` | Guid, null | Null if account deleted |
| `kind` | `CareKind` | |
| `place` | `CarePlace` | `OwnerHome` required for `OneOffWalk` |
| `startsAt`, `endsAt` | instants | Rules per kind (§4.11) |
| `repeatWeekly` | boolean | |
| `repeatUntil` | instant, null | After `startsAt` |
| `seriesStoppedAt` | instant, null | Series stopped |
| `note` | text ≤ 1,000 | Empty by default |
| `targetUserId` | Guid, null | Targeted person; null if account deleted |
| `isPublished` | boolean | Visible to other members |
| `area` | point, null | Creator's cell, copied at creation or publication |
| `areaLabel` | text ≤ 80, null | Creator's commune, copied with `area` |
| `status` | `CareRequestStatus` | `Open` at creation |
| `createdAt` | instant | |
| `removedAt` | instant, null | Removal |

**`CareRequestDog`**: `careRequestId`, `dogId` (composite key; deleted with the request or the dog). From 1 to 5 dogs.

**`CareApplication`** (task 50): `id`, `careRequestId` (deleted with the request), `carerId` (deleted with the human), `origin` (`CareApplicationOrigin`), `message` (≤ 500, empty by default), `status` (`CareApplicationStatus`), `createdAt`. Unique (`careRequestId`, `carerId`).

**`Care`** (tasks 50, 51): a confirmed care, one per occurrence.

| Field | Type | Rules |
| --- | --- | --- |
| `id` | Guid | Key |
| `careRequestId` | Guid | Deleted with the request |
| `carerId` | Guid, null | Null if account deleted |
| `startsAt`, `endsAt` | instants | Copied from the request, then shifted by 7 days per occurrence |
| `status` | `CareStatus` | `Scheduled` at creation |
| `cancelledById` | Guid, null | Null if account deleted |
| `cancelReason` | text ≤ 500, null | |
| `reminderSentAt` | instant, null | Internal |
| `createdAt` | instant | |

Indexes on (`careRequestId`, `startsAt`) and (`carerId`, `startsAt`).

**`CareReview`** (task 52): `id`, `careRequestId` (deleted with the request), `authorId` (null if account deleted), `subjectUserId` (deleted with the reviewed person), `rating` (1 to 5), `text` (10 to 500), `createdAt`, `publishedAt` (null), `removedAt` (null). Unique (`careRequestId`, `authorId`) when `authorId` is not null.

**`Conversation`** (task 56):

| Field | Type | Rules |
| --- | --- | --- |
| `id` | Guid | Key |
| `kind` | `ConversationKind` | |
| `walkId` | Guid, null | Unique; set if and only if `Walk` |
| `careApplicationId` | Guid, null | Unique; `Care`; null if the application is deleted (the conversation stays) |
| `directKey` | text ≤ 65, null | Sorted pair, like `Friendship.pairKey`; unique; `Direct` |
| `createdAt` | instant | |
| `lastMessageAt` | instant, null | Indexed |

**`ConversationMember`**: `conversationId`, `userId` (composite key; deleted with the conversation or the human), `lastReadAt` (null). For a `Direct` or `Care` conversation, the two rows say who its members are. For a `Walk` conversation, access follows the V1 rule (§4.13) and the row is only a read marker.

**`IdentityHold`** (ADR 0075, §4.16): what is kept of a deleted account that was suspended or blocked. `id`, `kind` (`Suspension`, `Block`), `identityHash` (keyed hash of the sign-in provider and subject, 64 hexadecimal characters, indexed), `blockerId` (set if and only if `Block`; deleted with the blocker), `expiresAt` (indexed). No other data of the deleted person, and never exposed by the API. Migration `AddIdentityHolds`.

**`OrganizationChangeRequest`** (ADR 0078, §4.14): a request to change the name or kind of an organization approved once. Deleted with the organization. Migration `AddOrganizationChangeRequests`.

| Field | Type | Rules |
| --- | --- | --- |
| `id` | Guid | Key |
| `organizationId` | Guid | Deleted with the organization |
| `previousName`, `previousKind` | text, `OrganizationKind` | The values in force when the request is sent; never modified |
| `requestedName`, `requestedKind` | text, `OrganizationKind` | Complete values: the one that does not change is copied; never modified |
| `status` | `OrganizationChangeRequestStatus` | `Pending` at creation |
| `decisionReason` | text of 3 to 500, null | Set when the request is declined |
| `requestedById`, `decidedById` | Guid, null | Null if account deleted |
| `createdAt` | instant | |
| `decidedAt` | instant, null | Set when an administrator accepts or declines; null for a request withdrawn or cancelled |

Partial unique index on (`organizationId`) where `status` is `Pending`: one waiting request per organization. Index on (`status`, `createdAt`) for the administrator's list.

### 3.3 Main responses

Fields added to V1 responses, and new responses. The camelCase names are those expected in `openapi.json`.

| Response | Fields |
| --- | --- |
| `MeResponse` | V1 + `interestTags`, `showLastActive`, `homeArea` (`HomeAreaResponse`, null) |
| `HomeAreaResponse` | `label`, `latitude`, `longitude` (cell center), `radiusMeters` |
| `PublicUserResponse` | V1 (`id`, `displayName`, `bio`, `photoUrl`, `dogs`) + `interestTags`, `homeAreaLabel`, `memberSince` (date), `activeRecently` (boolean), `stats { walksDone, walkBuddies }`, `carerProfile` (null if absent or unavailable), `reviews { count, average }` (`average` null without reviews), `friendCount`, `friendshipState`, `friendshipId` (null), `socialProof` (null on one's own profile), `canMessage` |
| `UserSummaryResponse` | Unchanged: `id`, `displayName`, `photoUrl` |
| `CarerProfileResponse` | All `CarerProfile` fields except `userId` |
| `SocialProofResponse` | `mutualFriendCount`, `mutualFriends` (≤ 3 `UserSummaryResponse`), `walksTogether`, `friendsWhoWalkedWith { count, friends (≤ 3) }` |
| `WalkBuddyResponse` | `user`, `sharedWalks` |
| `FriendResponse` | `friendshipId`, `user`, `friendsSince` |
| `FriendRequestResponse` | `id`, `direction`, `user` (the other person), `message` (null, and null if removed), `createdAt` |
| `FriendRequestResultResponse` | `friendshipId`, `state` (`RequestSent` or `Friend`) |
| `FriendSuggestionResponse` | `user`, `reason`, `walksTogether`, `mutualFriendCount` |
| `DogResponse` | V1 + `favoriteToy`, `favoriteTreat`, `favoriteTerrain`, `legalCategory`, `myRole` (`DogMyRole`, null if not linked); `members[]` gains `isPrimary` |
| `DogSummaryResponse` | `id`, `name`, `photoUrl`, `size`, `legalCategory` |
| `DogBuddyResponse` | `dog` (`DogSummaryResponse`), `sharedWalks` |
| `ParticipantResponse` | V1 + `broughtAs` |
| `PhotoResponse` | `id`, `url`, `thumbnailUrl`, `width`, `height` |
| `GalleryPhotoResponse` | `photo` (`PhotoResponse`), `souvenirId` |
| `SouvenirResponse` | `id`, `author` (`UserSummaryResponse`), `text`, `photos[]`, `dogs[]` (`DogSummaryResponse`), `walk` (`{ id, title, startsAt }`, null), `careId` (null), `createdAt`, `editedAt`, `showInFeed`, `audience`, `pawCount`, `pawedByMe`, `commentCount` |
| `CommentResponse` | `id`, `author` (null if account deleted), `text`, `createdAt`, `isMine` |
| `FeedItemResponse` | `kind`, `occurredAt`, `souvenir`, `walk` (same shape as an item of `GET /walks`), `dog` (`DogSummaryResponse`), `areaLabel` (commune, for `NewDog`), `careRequest` (`CareRequestSummaryResponse`); only the field of the `kind` is set |
| `FeedPageResponse` | `items`, `next` |
| `FeedVisitResponse` | `newCount`, `capped` |
| `CareRequestSummaryResponse` | `id`, `createdBy`, `kind`, `place`, `startsAt`, `endsAt`, `repeatWeekly`, `dogs[]`, `areaLabel`, `status` |
| `CareRequestResponse` | Summary + `note`, `repeatUntil`, `seriesStopped`, `isPublished`, `target` (null), `myApplication` (null), `currentCareId` (upcoming or ongoing care, null), `myReview` (null), `reviewDeadline` (null), `createdAt` |
| `CareApplicationResponse` | `id`, `carer`, `origin`, `message`, `status`, `createdAt`, `conversationId` |
| `CandidateResponse` | `application`, `carer`, `isFriend`, `mutualFriendCount`, `walksTogether`, `suggestWalkFirst`, `reviews { count, average }` (null without reviews) |
| `CareResponse` | `id`, `careRequestId`, `kind`, `place`, `carer`, `createdBy`, `dogs[]`, `startsAt`, `endsAt`, `status`, `cancelledBy`, `cancelReason` |
| `CareReviewResponse` | `id`, `careRequestId`, `author` (null), `subject`, `rating`, `text`, `createdAt`, `publishedAt` |
| `ConversationSummaryResponse` | `id`, `kind`, `title`, `avatars[]`, `lastMessage` (`{ text, authorName, createdAt }`, null), `unreadCount`, `walkId`, `careRequestId` |
| `ConversationResponse` | Summary + `members[]` (`UserSummaryResponse`), `canSend` |
| `UnreadCountResponse` | `total`, `walks`, `direct`, `care` |
| `MessageResponse` | V1 (`id`, `text`, `createdAt`, `author`, `isMine`) + `removed`, `hidden`; `text` empty and `author` null if either is true |
| `PlaceResponse` | `kind`, `id`, `title`, `subtitle`, `latitude`, `longitude`, `approximate`, `radiusMeters` (set for the `Carer` and `CareRequest` kinds, whose point is a cell center, formula of §4.2; null for exact points), `photoUrl` (null), `userId`, `organizationId`, `careRequestId` |
| `OrganizationDetailResponse` | V1 + `kind`, `latitude`, `longitude`, `addressLabel`, `phone`, `website`, `publicEmail`, `photos[]` |
| `OrganizationDetailResponse`, change requests (§4.14) | + `changeRequest` (`OrganizationChangeRequestResponse`, null). Who receives it: §4.14 |
| `OrganizationChangeRequestResponse` | `id`, `previousName`, `previousKind`, `requestedName`, `requestedKind`, `status`, `decisionReason` (null), `createdAt`, `decidedAt` (null) |
| `OrganizationDetailResponse`, administration (§4.14) | + `approvedAt` (null), `resubmittedAt` (null), `rejectionReason` (null), and a declined request in `changeRequest`. Who receives them: §4.14 |
| `MyOrganizationResponse` (item of `GET /me/organizations`) | V1 + `approvedAt` (null), beside `organization` and `membership`. Who receives it: §4.14 |
| `AdminOrganizationResponse` (§4.14) | V1 + `kind`, `owner` (`UserSummaryResponse`, null once closed; `createdBy` of V1 is who sent it), `phone`, `website`, `publicEmail`, `approvedAt`, `resubmittedAt` (null; set on a `Pending` organization, it was sent again), `lastEvent` (`{ kind, at }`, `kind` an `OrganizationEventKind`, `at` null when the date is not known), `changeRequested` (boolean: a change request waits) |
| `AdminOrganizationDetailResponse` (§4.14) | `AdminOrganizationResponse` + `addressLabel`, `latitude`, `longitude`, `photos[]`, `rejectedAt` (null), `rejectionReason` (null), `lastApprovedAt` (null), `changeRequests[]` (`OrganizationChangeRequestResponse`: every request of the organization, the waiting one included, latest first, 100 at most) |
| `AdminOrganizationChangeRequestResponse` (§4.14) | The fields of `OrganizationChangeRequestResponse` + `organization` (`{ id, name, kind, city, status, approvedAt }`, as it is now), `requestedBy`, `decidedBy` (`UserSummaryResponse`, null if account deleted) |
| `AdminOrganizationChangeRequestDetailResponse` (§4.14) | `AdminOrganizationChangeRequestResponse` + `earlierRequests[]` (`OrganizationChangeRequestResponse`: those the organization sent before this one, latest first, 100 at most) |
| `AdminReportResponse` | V1 + `contentKind`, `contentId`, `contentSnapshot`, `content` (`{ exists, removedAt, purged, currentText, photos[] }`, null without content) |
| `NotificationPreferencesResponse` | V1 + `care`, `social` |

### 3.4 Settings

| Key | Default | Purpose |
| --- | --- | --- |
| `Photos:ThumbnailSide` | 640 | Long side of the thumbnail, in pixels |
| `Photos:DraftLifetime` | 24 h | Age beyond which a draft is purged |
| `Photos:MaxDraftsPerUser` | 20 | Pending drafts per human |
| `Photos:RemovedRetention` | 90 days | Maximum delay before the files of removed content are erased |
| `Auth:IdentityHold:Key` | None | Secret of the keyed hash of §4.16; required in Production, feature off without it elsewhere |
| `Auth:IdentityHold:Retention` | 365 days (maximum) | How long a suspension or a block is held after an account deletion (proposal, ADR 0075) |
| `HomeArea:CellSizeKm` | 2 (from 1 to 10) | Side of a grid cell |
| `Friends:MaxPendingSent` | 30 | Pending sent requests, ignored included |
| `Feed:RadiusKm` | 15 | Feed radius |
| `Feed:NewWalkDays` | 7 | Maximum age of a "new walk" card |
| `Feed:NewDogDays` | 14 | Maximum age of a "new dog" card |
| `Feed:NewCountCap` | 20 | Highest count of the feed greeting (`POST /feed/visit`) |
| `Map:DefaultLatitude`, `Map:DefaultLongitude` | Seppois-le-Haut | Reader's point without position or area (feed, map) |
| `Storage:Provider`, `Storage:S3:*` | `Local` | `S3` in production (ADR 0043, 0046) |

## 4. Business rules

Unchanged: walks (V1 §4.2), walk recurrence (V1 §4.5), organizations (V1 §4.6, complemented by §4.14). The sections below replace or complement V1 §4.1, §4.3, §4.4, §4.7 and §4.8.

### 4.1 Photos

- `POST /photos` (multipart) creates a **draft** owned by the caller: same cleaning as V1 (formats, 25 megapixels, 2,048 px, metadata stripped), plus a thumbnail of at most 640 px on the long side, same proportions, without metadata, in the format of the cleaned original, produced in the same pass, under the same one-at-a-time processing limit (ADR 0032). An image smaller than 640 px is not enlarged: its thumbnail keeps its size.
- A draft is attached to a souvenir (§4.7) or an organization (§4.14). If still unattached after 24 h, it is deleted, row and files, by a scheduled job.
- The avatar (`PUT /me/photo`, V1) remains a `User` field, with no `Photo` entity and no thumbnail. A dog's photo remains the V1 field `Dog.photoFileName`.
- **No profile cover.** The profile cover is removed from the API (owner decision of 04/12/2026): `User.coverPhotoFileName` (and its variants), `coverUrl` (and its variants) in `MeResponse` and `PublicUserResponse`, `PUT /me/cover` and `DELETE /me/cover` no longer exist, and `uploadMyCover` leaves `RateLimiting.SensitiveEndpoints`. The files already uploaded are erased by the API itself when the version that removes the feature starts, on every environment, with no action of the member. Landed with step D4 of the UI migration plan: the migration queues every cover file and clears the cover columns, a background job erases the files from the storage, and the emptied columns are dropped in a later release (ADR 0069).
- Galleries are derived from souvenirs: a human's gallery is made of the photos of the souvenirs they authored, a dog's gallery of the photos of the souvenirs that tag it, in both cases among the souvenirs visible to the reader (§4.7). A removed photo is not included.
- A file is erased from storage only after the transaction that deletes its reference has committed.

| Rule | Code or behaviour |
| --- | --- |
| At most 20 pending drafts per human | 409 `photo.draft_limit` |
| Deleting a draft: its uploader only, while it is not attached | 404 `photo.not_found` otherwise |
| `DELETE /me/photo` | Clear the field; file erased after commit; idempotent |
| `DELETE /dogs/{id}/photo`: primary owner or co-owner (`CanEdit`, §4.9) | 403 `dog.forbidden` otherwise |
| `PUT /dogs/{id}/photo`: same | 403 `dog.forbidden` otherwise |
| Same behaviour with S3 storage as with disk | Tested (`S3PhotoApiTests`) |

### 4.2 Approximate area

- A human may set an **area**: a commune (label) and a point. The server snaps the received point to a grid of about `HomeArea:CellSizeKm` km and stores only the **cell center**. The received point is never stored, never logged, never echoed in a validation error (message without the value).
- The grid is deterministic: latitude step = size / 111.32 km; the latitude is snapped to its cell, then the longitude step is computed on the snapped latitude. Every point of a cell gives the same center, within half a diagonal of the received point.
- `radiusMeters` is half the cell diagonal (about 1,414 m for 2 km): the zone it describes always contains the true position. Other members never see this zone as a circle: the app draws one marker at a deterministic pseudo-random point of the zone, derived from the place id alone (distance = 0.75 x `radiusMeters` x sqrt(u1), bearing = 2 x pi x u2, u1 and u2 from a generator seeded with a hash of the id), with a dashed ring that tells it from an exact pin. The offset is deterministic on purpose: an offset that changed at each display could be averaged to recover the center. The circle is drawn only on the member's own « Ma zone » screen (ADR 0047, amendment of 2026-12-02).
- The label is suggested by the phone's reverse geocoding (no third-party service) and stays editable; the API does not check it.
- The area is optional. The public profile shows only the label (`homeAreaLabel`), never the point. The point is only used for computations (feed, candidate distance) and, for a carer who chose it, for the map marker (§4.14). A published care request copies the creator's cell and is drawn the same way (§4.14).
- `DELETE /me/home-area` clears the area and sets `CarerProfile.showOnMap` back to false. Care requests already published keep their copied cell.

| Rule | Code |
| --- | --- |
| Latitude in [-90, 90], longitude in [-180, 180] | 400 `validation.failed`, without echoing the value |
| Label of 2 to 80 characters | 400 `validation.failed` |

### 4.3 Reports and removal

Replaces the "reports" part of V1 §4.7. V1 reports (person, dog, walk) remain allowed.

- A report may target **content**: `{ contentKind, contentId }`, instead of `targetUserId`, `targetDogId` and `walkId` (both forms together: 400 `validation.failed`). The server sets `targetUserId` to the content author and takes a copy at report time (`contentSnapshot`, truncated to 2,000 characters): the text, and for a photo the file names. The snapshot never changes afterwards, even if the author edits or deletes the content. An administrator reads a private message only through a report that targets it.
- Every report type (`ReportType`) is accepted with every target.
- Reportable kinds, each through an `IReportableContent` that gives its author, its copy, whether the reporter can read it, and how to remove or restore it:

| `contentKind` | Content | Readable by | Task |
| --- | --- | --- | --- |
| `Message` | Message of a conversation | Conversation members | 36, 56 |
| `Souvenir` | Souvenir (text and photos) | Readers of the souvenir (§4.7) | 44 |
| `Photo` | Photo of a souvenir or an organization | Readers of the souvenir; everyone for an `Approved` organization | 44, 58 |
| `Comment` | Comment | Readers of the souvenir | 45 |
| `CareRequest` | Care request (note) | Readers of the request (§4.11) | 50 |
| `Review` | Published review | All members | 52 |
| `FriendRequest` | Message of a friend request | Its addressee | 67 |

- **Removal** (`POST /admin/reports/{id}/remove-content { reason }`, reason of 3 to 500 characters): the content gets `removedAt` (`messageRemovedAt` for a friend request). It disappears at once for everyone except administrators. A removed message stays in the conversation with `removed: true` and empty text; a removed souvenir, comment, photo, review or care request is absent from lists and returns 404; a removed friend request keeps the request, without its message. An `Open` care request that is removed also becomes `Cancelled`, and candidates are told (`care_request_cancelled`). A `Confirmed` care request that is removed becomes `Cancelled` together with its upcoming cares (§4.11, rule C, decided during implementation, pending product validation).
- The author receives `content_removed` with the reason; the reporter is never named. Removing twice is idempotent and notifies once.
- **Restore** (`POST /admin/reports/{id}/restore-content`) clears `removedAt`. A care request cancelled by the removal stays cancelled.
- **Retention**: the files of removed content (souvenir photos, photo) are erased when all its reports are `Closed`, at the latest `Photos:RemovedRetention` (90 days) after the removal; the text copy stays with the report. After that, restoring returns 409 `report.content_purged`. Content deleted by its author is erased at once, files included: only the text copy remains.
- `report_created` carries the link `uzu://admin/reports/{id}` (`data.url`); it still gives only the category (V1 §4.7).
- The moderation screen (task 64) reads `GET /admin/reports` and `GET /admin/reports/{id}`: copy, current state of the content, removal, restore, suspension of the author, closing.

| Rule | Code |
| --- | --- |
| Content unknown or not readable by the reporter (hidden, removed, invisible) | 404 with the code of the content kind: `conversation.not_found` (`Message`), `souvenir.not_found`, `photo.not_found`, `comment.not_found`, `care.not_found` (`CareRequest`), `review.not_found`, `friend.not_found` (`FriendRequest`) |
| One open report (`Open` or `Reviewed`) per person per content | 409 `report.duplicate` |
| Reporting one's own content | 409 `report.self` |
| Removing or restoring without targeted content, or content deleted since | 409 `report.no_content` |
| Restoring after the files were erased | 409 `report.content_purged` |
| Non-administrator on `/admin/*` | 403 `admin.forbidden` |

### 4.4 Blocking

Replaces the "blocking" part of V1 §4.7 (ADR 0048).

- A block hides, **both ways**, the profile, souvenirs, comments, paws, reviews, care requests, direct and care conversations, friend lists, suggestions, social proof and presence on the map. The blocked person is not told and cannot guess: responses are those of a deleted account or non-existent content.
- `BlockQueries.IsBlockedEitherWayAsync(db, a, b)` and `BlockQueries.HiddenUserIds(db, viewerId)` (`IQueryable<Guid>`) are the mandatory path for every read.
- Walks keep the V1 rule: `hasBlockedParticipant`, registration refused with `walk.full`, walk discussion readable by its members (V1 §4.3, §4.4). Only the messages of a hidden person are masked there.
- Blocking deletes the friendship and the blocker's requests to the blocked person; the blocked person's requests to the blocker become ignored (§4.6). The friendship is updated in the same transaction as the block. Unblocking recreates nothing. A block survives the deletion of the blocked person's account for a limited time (§4.16, ADR 0075). A block also ends the pending applications and the scheduled cares between the two members (§4.11, rule B, decided during implementation, pending product validation).

| Rule | Behaviour |
| --- | --- |
| `GET /users/{id}` of a hidden person | 404 `user.not_found` |
| `GET /dogs/{id}` | Hidden humans disappear from `members`; 404 `dog.not_found` if all are hidden |
| Messages of a hidden person | `hidden: true`, without text or author |
| Souvenirs, comments, reviews, care requests of a hidden person | Absent from lists; 404 on direct access |
| Direct or care conversation with a hidden person | Absent from the inbox; any read or write on its id: 404 `conversation.not_found`; `POST /conversations/direct` towards them: 404 `user.not_found` |
| Unblocking | Everything becomes visible again |

### 4.5 Profiles

Replaces V1 §4.1 for humans; dogs are in §4.9.

- A human edits their profile: `displayName`, `bio` (1,000 characters at most), `interestTags` (8 at most, no duplicates), `showLastActive`, avatar, area, carer profile.
- **Member since**: `memberSince` is the account creation date.
- **Active recently**: `lastActiveOn` is written at most once a day, by the middleware that reloads the account. `activeRecently` is true if `lastActiveOn` is at most 7 days old and `showLastActive` is true; false otherwise. The date is never exposed.
- **Walk done**: a walk that has started and is not cancelled. A person has done it if they are its organizer or the human of an `Accepted` registration. `stats.walksDone` counts them. Every "walk done" of this document (§4.6, §4.8, §4.9, ADR 0051, 0056) has this meaning.
- **Walk buddy**: another human present on a walk done (organizer or `Accepted` human), with no date limit; deleted accounts and hidden persons excluded. `stats.walkBuddies` counts them; `GET /me/walk-buddies` lists them, sorted by shared walks, for oneself only.
- **Carer profile**: `GET /me/carer-profile` returns the profile, or an empty profile (`isAvailable` false) if none exists; `PUT` replaces it entirely; `DELETE` deletes it. The public profile shows `carerProfile` only if it exists and `isAvailable` is true.
- The public profile also shows `friendCount`, `friendshipState`, `socialProof` (§4.6), `reviews` (§4.12), `canMessage` (§4.13) and the dogs the person owns (primary or co-owner), each with its humans.
- The e-mail is never exposed to others (V1 §4.1).

| Rule | Code |
| --- | --- |
| More than 8 interests, or a duplicate | 400 `validation.failed` |
| `showOnMap` true without an area | 409 `carer.home_area_required` |
| `isAvailable` true without accepted sizes or care kinds | 400 `validation.failed` |
| Profile of a hidden person | 404 `user.not_found` |

### 4.6 Friends

New (ADR 0056). The link is mutual; one does not "follow" an individual.

- **Request**: `POST /friend-requests { userId, message? }`, optional message of at most 300 characters. The response gives `friendshipId` and `state`.
- **Crossing requests**: requesting someone who has already requested me (their request pending, ignored or not) makes us friends at once (`state = Friend`); the first person receives `friend_accepted`.
- **Accept**: `POST /friend-requests/{id}/accept`, by the addressee only, even if the request is ignored. Both become friends (`Accepted`, `acceptedAt`). Accepting opens the direct conversation and places the request message in it (§4.13).
- **Ignore**: `POST /friend-requests/{id}/ignore`, by the addressee. It is silent and idempotent: no notification; the request disappears from received requests; the sender still sees it "sent" (`RequestSent`). The sender cannot send it again; the addressee can still accept, or request in turn (crossing requests). For the addressee, a request they ignored counts as `None` in `friendshipState`.
- **Cancel**: `DELETE /friend-requests/{id}`, by the sender, while the request is `Pending` (ignored included). A new request is possible afterwards: cancelling then resending after an ignore creates a new, notified request, bounded by the rate limit and the cap of pending sent requests.
- **Remove a friend**: `DELETE /friends/{userId}`, by either, without notification; the row disappears.
- **Block**: a block in either direction answers a friend request like a success (`RequestSent`), never 404: the row is created already ignored and nothing is notified; if a request from the other person already exists, it stays ignored and no friendship is created. Accepting a request between two people one of whom has blocked the other returns 404 `friend.not_found`. The outcome is indistinguishable from an ignored request. The block itself also updates the friendship (§4.4).
- **Lists**: `GET /me/friends` and `GET /users/{id}/friends` (reserved to the person and their friends), sorted by most recent friendship. `GET /me/friend-requests?direction=Received` excludes ignored requests; `direction=Sent` includes them (the sender must not see the difference). For the same reason, `direction=Sent` still lists a request to someone who has blocked the sender; it leaves out the people the sender has blocked (ADR 0072).
- **Friend count**: `friendCount` is visible to all members.
- **Social proof** (on another member's profile, never on one's own): mutual friends (my friends who are also theirs; three names at most, and their count); walks done together (walks done, §4.5: started and not cancelled, where we were both present); "walked with" (my friends who have done at least one walk done with this person; three names at most, and their count).
- **Suggestions**: `GET /me/friend-suggestions?limit` (20 by default, 50 at most): people I have walked with (`WalkedTogether`), then friends of friends (`FriendsOfFriends`); excluding me, my friends, requests in progress in either direction (ignored included), hidden persons and suspended accounts; sorted by walks together, then mutual friends. No hiding of a suggestion in V2.
- Lists, counts, suggestions and social proof exclude deleted, suspended and hidden accounts. `FriendQueries.FriendIdsOf(db, userId)` and `FriendQueries.AreFriendsAsync(db, a, b)` already exclude them and are the mandatory path.
- Friend requests do not expire in V2.

| Rule | Code |
| --- | --- |
| Request to oneself | 409 `friend.self` |
| Addressee unknown or deleted (a hidden addressee is not an error: see "Block") | 404 `user.not_found` |
| Message longer than 300 characters | 400 `validation.failed` |
| A request from me to this person already exists (ignored included) | 409 `friend.already_requested` |
| Already friends | 409 `friend.already_friends` |
| At most 30 pending sent requests, ignored included; accepting or cancelling frees one | 409 `friend.pending_limit` |
| Accepting or ignoring a request one is not the addressee of, cancelling a request one is not the sender of, unknown request | 404 `friend.not_found` |
| Removing someone who is not a friend | 404 `friend.not_found` |
| `GET /users/{id}/friends` by someone who is neither the person nor one of their friends | 403 `friend.list_private` |

### 4.7 Souvenirs, paws and comments

New (ADR 0051). A souvenir is the only content object: profile, dog page, feed and care journal.

**Publish.** `POST /souvenirs { text, photoIds[1..6], dogIds[0..10], walkId?, careId?, showInFeed, audience }`.

- Photos are the author's drafts; they take their position from their order in `photoIds`.
- One can only tag a dog one is allowed to tag (`DogAccess.CanTagAsync`, §4.9): primary owner, co-owner, regular carer, one-off carer during the care and 24 h after.
- A linked walk requires the author to be a member of it (organizer or `Accepted` human) and the walk to have started. A linked care requires the author to be its carer or an owner (primary or co-owner) of one of its dogs. At most one of the two.
- **Area**: cell of the linked walk's location; otherwise cell of the author's area; otherwise none.
- **Audience**: `Members` (« Tous les membres ») by default, or `Friends` (« Amis seulement »), chosen by the author at each publication, editable afterwards with immediate effect.
- `showInFeed` (« Afficher dans le fil »): when false, the souvenir stays on the profile, the dog pages and the journal.

**Who sees a souvenir.** The souvenir is visible if all of this holds:

1. it is not removed, and its author is neither suspended nor hidden for the reader;
2. the audience allows it: `Members`, any member; `Friends`, the author, their friends, the humans (all roles) of the tagged dogs, and, for a souvenir linked to a care, the carer and the humans of the care's dogs.

An invisible souvenir returns 404 `souvenir.not_found` and appears in no list, gallery, feed or journal. Removing a friend hides their "Friends only" souvenirs; becoming friends again shows them.

**Edit, delete.** The author only: `PATCH { text, showInFeed, audience }`, `DELETE`, `DELETE /souvenirs/{id}/photos/{photoId}`. An owner (primary or co-owner) of a tagged dog may also remove that dog's tag (`DELETE /souvenirs/{id}/dogs/{dogId}`), as can the author. Deleting a souvenir deletes its photos (files erased after commit), tags, paws and comments.

**Paws.** `PUT` and `DELETE /souvenirs/{id}/paw`, idempotent; one paw per person per souvenir. `GET /souvenirs/{id}/paws` lists the humans, without hidden or suspended ones, who are also excluded from `pawCount`.

**Comments.** `POST /souvenirs/{id}/comments { text }` (1 to 500 characters), `GET /souvenirs/{id}/comments`, `DELETE /souvenirs/{id}/comments/{commentId}`. A comment follows the visibility of its souvenir. Comments by a hidden or suspended person, and removed comments, are absent and excluded from `commentCount`.

| Rule | Code |
| --- | --- |
| No photo, or more than 6 photos | 400 `validation.failed` |
| A photo id that is not a draft of the author, or is already attached | 404 `photo.not_found` |
| Tagging a dog without the right to | 403 `dog.forbidden` |
| More than 10 dogs | 400 `validation.failed` |
| Linked walk not attended, or not started yet | 409 `souvenir.walk_not_attended` |
| Linked care without being a party to it | 403 `care.forbidden` |
| `walkId` and `careId` together | 400 `validation.failed` |
| Editing or deleting someone else's souvenir, removing one of its photos | 403 `souvenir.forbidden` |
| Removing a tag without being the author or an owner of the dog | 403 `souvenir.forbidden` |
| Removing the last photo | 409 `souvenir.last_photo` |
| Paw or comment on an invisible souvenir | 404 `souvenir.not_found` |
| Empty comment or longer than 500 characters | 400 `validation.failed` |
| Deleting a comment: its author or the souvenir author | 403 `comment.forbidden` otherwise |
| Unknown comment | 404 `comment.not_found` |

### 4.8 Feed

New (ADR 0051). The feed is computed on read, with no copy per subscriber.

`GET /feed?lat&lng&filter&before&limit` returns `{ items, next }`, newest first, with a stable cursor on (`occurredAt`, `kind`, `id`).

- **Reader's point**: `lat` and `lng` if given (both or neither); otherwise the center of their area; otherwise `Map:DefaultLatitude`, `Map:DefaultLongitude`. The received point is not stored.
- **Radius**: `Feed:RadiusKm` (15 km).
- **Souvenirs**: visible to the reader (§4.7) and `showInFeed`. With `All`: area within the radius, or author is a walk buddy (present on a walk done, §4.5), or author is a friend (at any distance). With `Nearby`: area within the radius only. With `Friends`: friends' souvenirs only, at any distance. The "Friends only" souvenir of a buddy who is not a friend never appears.
- **Automatic cards**, only with `All` and `Nearby`:

| `kind` | Condition | `occurredAt` |
| --- | --- | --- |
| `NewWalk` | Walk created at most 7 days ago, `Scheduled`, upcoming, within the radius; organizer not hidden | Walk creation |
| `NewDog` | Dog created at most 14 days ago, one of whose humans has an area within the radius; only the commune is shown (`areaLabel`) | Dog creation |
| `DogBirthday` | Dog's birthday today (Paris time; a dog born on 29 February celebrates on the 28th in non-leap years), dog within the radius, or a buddy's, or a friend's | Midnight, Paris time, of the day |
| `CareRequest` | Published request, `Open`, upcoming, cell within the radius (task 51) | Request creation |

- A dog is "within the radius" when one of its humans has an area within the radius. A dog all of whose humans are hidden, removed content, and a hidden or suspended author are excluded from every card.

- **Visit count** (feed greeting): `POST /feed/visit { lat, lng }` returns `{ newCount, capped }` and sets `User.feedSeenAt` to now. `lat` and `lng` as in `GET /feed` (both or neither, never stored). `newCount` counts the `Souvenir` and `NewWalk` cards of the reader's `All` feed (same rules as the feed itself) created after the previous `feedSeenAt`, the reader's own souvenirs and walks excluded. Above `Feed:NewCountCap` (20), `newCount` is the cap and `capped` is true. On the first visit (`feedSeenAt` null), `newCount` is 0. A "new walk" card older than `Feed:NewWalkDays` is not counted. Two visits at once are serialised: the second counts from the first.
- **Greeting on the app side.** The app records a visit when the « Fil » tab is opened, and posts no new visit within 30 minutes of the last one; in between it keeps the last answer in memory and shows the same count. Copy of the caption under the greeting (charter 6.1 and 8): `newCount` 0 « Tu es à jour. »; 1 « Une nouvelle à renifler. »; 2 to 9 in words (« Deux nouvelles à renifler. »); 10 and above in digits (« 12 nouvelles à renifler. »); `capped` « Plus de 20 nouvelles à renifler. » (20 being `Feed:NewCountCap`). The word « aujourd'hui » is not used, since the count covers more than the day. A 404 on the endpoint (older API) means no count: no caption count is shown.

| Rule | Code |
| --- | --- |
| Invalid cursor | 400 `request.invalid` |
| Only one of `lat`, `lng` | 400 `validation.failed` |

### 4.9 Dog roles and rights

Replaces V1 §4.1 for dogs (ADR 0050). Decision 2 of ADR 0042 (equal rights) is dropped.

- A dog has a **primary owner** (`DogMember.role = Owner`, `isPrimary`), who is its creator, **co-owners** (`Owner`, not primary) and **regular carers** (`Carer`). Labels: « Propriétaire », « Copropriétaire », « Gardien régulier », and « Garde en cours » for a one-off carer during a care (§4.11).
- `DogAccess` has one method per row of the matrix: `CanEdit`, `CanRegisterAsync(dog, user, walkStartsAt)`, `CanTagAsync(dog, user, at)`, `CanCreateCareRequest`, `CanManageCarers`, `CanInviteOwner`, `CanRemoveOwner`, `CanDelete`, `CanHandOverPrimary`.

**Rights matrix** (approved cell by cell by the project owner):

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

The one-off carer has these rights only within their window: registration for walks that start during the care; tagging during the care and 24 h after (§4.11).

**Invitations.** The V1 mechanism is unchanged (link `uzu://invitation/{token}`, single use, 7 days, revocable; V1 §4.1), with two roles: `Owner` (co-owner), created by the primary only; `Carer`, created by the primary or a co-owner. Revoking follows the rights matrix: only the primary owner revokes a co-owner invitation; the primary owner and co-owners list and revoke `Carer` invitations (a co-owner's list shows `Carer` invitations only). At most ten pending invitations per dog.

**Caps.** `Owner` links count towards a human's 20 dogs (`dog.limit_reached`, V1). `Carer` links have their own cap of 30.

**Remove, leave, hand over.**

- `DELETE /dogs/{id}/members/{userId}`: the primary removes a co-owner or a carer; a co-owner removes a carer. The primary cannot be removed through this route.
- `DELETE /dogs/{id}/members/me`: a co-owner or a carer leaves at any time. A primary who leaves hands the role to the oldest co-owner (oldest link); if they are the only owner, 409 `dog.last_owner`, even if carers remain.
- `POST /dogs/{id}/primary-owner { userId }`: the primary hands the role to a co-owner; the target becomes primary, the former primary becomes co-owner, the target receives `dog_primary_changed`. An automatic hand-over (leaving, account deletion) notifies the new primary in the same way.
- Removing or leaving does not touch registrations already made: they stay with the human who created them (as in V1).
- As soon as a human is no longer linked to a dog, whatever the reason (they leave, they are removed, they delete their account), the unused invitations for this dog that they created are revoked, whatever the role: neither they nor someone they gave the link to can use one (404 `invitation.not_found`), and coming back takes a new invitation (ADR 0074; replaces V1 §4.1, "an invitation remains valid if its author stops taking care of the dog").
- Handing over the primary role through `POST /dogs/{id}/primary-owner` keeps the former primary linked, as a co-owner: only the unused `Owner` invitations for this dog that they created are revoked, not their `Carer` ones (ADR 0072).
- A carer cannot be promoted to co-owner in place: they leave the dog, then accept a co-owner invitation (otherwise `dog.already_member`).
- A suspended primary owner keeps the role; the actions reserved to the primary owner are frozen during the suspension (co-owners keep theirs).
- Hand-over, leave, remove and delete lock the dog row (`FOR UPDATE`), so that "one primary, at least one owner" holds under concurrency. They follow the lock order of §4.11 (account, care request, dogs, walks).

**Delete a dog.** Reserved to the primary, even if co-owners remain. Effects: upcoming registrations cancelled and photo erased (V1); tags deleted; dog removed from care requests, and a request or care whose only dog it was is cancelled (§4.11); invitations deleted; the dog's other humans receive `dog_deleted`.

**List.** `GET /me/dogs` returns every dog one is linked to, with `myRole`. Dogs of a one-off care are not included: they are in the care (`GET /me/cares`).

| Rule | Code |
| --- | --- |
| Carer: edit page or photos, invite or remove a carer, invite or remove a co-owner, delete, hand over | 403 `dog.forbidden` |
| Person with no link to the dog on a reserved action | 403 `dog.forbidden` (404 `dog.not_found` if the dog is unknown or hidden) |
| Carer (regular or one-off) creating a care or walk request | 403 `care.forbidden` (§4.11), not `dog.forbidden` |
| Co-owner: invite a co-owner, remove a co-owner, delete, hand over | 403 `dog.not_primary_owner` |
| Removing the primary through `DELETE /dogs/{id}/members/{userId}` | 409 `dog.cannot_remove_primary` |
| Removing a human who is not linked to the dog | 404 `dog.member_not_found` |
| Handing over to someone who is not a co-owner | 409 `dog.target_not_owner` |
| The primary, as sole owner, leaves the dog | 409 `dog.last_owner` |
| Accepting an invitation while already linked to the dog, whatever the role | 409 `dog.already_member` |
| 31st carer link | 409 `dog.carer_limit_reached` |
| 11th pending invitation for the dog | 409 `invitation.limit_reached` |
| "Il adore" fields longer than 60 characters | 400 `validation.failed` |
| `legalCategory` changed by a carer | 403 `dog.forbidden` |

V1 invitation errors (`invitation.not_found`, `invitation.already_used`, `invitation.expired`, `dog.limit_reached`) keep their check order; `dog.already_member` takes the place of `dog.already_owner`.

**Dog page.** `GET /dogs/{id}` adds « Il adore » (`favoriteToy`, `favoriteTreat`, `favoriteTerrain`), `legalCategory`, `isPrimary` on each human and `myRole`. `GET /dogs/{id}/buddies` gives its buddies: other `Accepted` dogs on a walk done (started and not cancelled, §4.5) where it was `Accepted`, sorted by shared walks then most recent; a dog all of whose humans are hidden is excluded. Category 1 or 2 is optional; the reminder « Laisse et muselière obligatoires » is shown by the app on walks and care requests where the dog appears.

### 4.10 Registrations

Complements V1 §4.3; the rest of V1 §4.3 is unchanged.

- May register a dog: its primary owner, a co-owner, a regular carer, or its one-off carer for a walk that starts during a `Scheduled` care (`DogAccess.CanRegisterAsync`). The V1 rule "The user is an owner of the dog | 404" becomes "The user may register the dog | 404".
- `Registration.broughtAs` is `Owner`, `RegularCarer` or `OneOffCarer` according to the right used; `ParticipantResponse.broughtAs` exposes it (« Oslo y va avec Thomas · En garde »).
- A registration made by a carer (regular or one-off) notifies the dog's owners (`dog_registered_by_carer`).
- V1 rules apply to the carer as to an owner: duplicate, size, capacity, block of the registration's human, membership.
- Cancel: the registration's author, or an owner (primary or co-owner) of the dog.
- `myDogsRegistrations` (V1 §4.3) covers the dogs the human is linked to, whatever the role.
- Cancelling a care cancels the upcoming registrations made by its one-off carer for those dogs (§4.11).

### 4.11 Care

New (ADR 0053). Care is free and unpaid; Uzu puts people in touch, without guaranteeing anything: the app shows the disclaimer « Uzu met en relation… » before the first request or application; it is accepted once and remembered on the device.

**Lock order.** Every transaction that locks several kinds of rows takes the locks in one order: account, care request, dogs, walks, organizations, change requests of organizations (ADR 0037, 0050, 0053, 0078). Every write that depends on the status of a change request holds the lock of its organization (§4.14). A change to the photos of an organization page locks the photo after the organization. Accepting an application locks the request, then the dogs. Deleting a dog, deleting an account and suspending an account therefore lock the affected care requests **before** the dog rows, so that they cannot deadlock with an acceptance.

**Request.** `POST /care-requests { kind, place, startsAt, endsAt, dogIds[1..5], repeatWeekly, repeatUntil?, note, targetUserId?, isPublished }`.

- Only an owner (primary or co-owner) of **each** dog creates the request. A carer, regular or one-off, cannot.
- The request is targeted at a person, published, or both: at least one of the two.
- **Durations** (Paris time):

| `kind` | Rule |
| --- | --- |
| `OneOffWalk` | 3 h at most; `place = OwnerHome` (start from the owner's home) |
| `DayCare` | Same local date for start and end; 14 h at most |
| `OvernightCare` | From 1 to 30 nights (local end date minus local start date) |

  For all: `endsAt` after `startsAt`, start in the future and within 6 months. A repeating request lasts less than 7 days.
- **Publishing** requires an area: the request copies the creator's cell and commune (`area`, `areaLabel`). It is never shown more precisely. The address of a care at the owner's home only goes through the care conversation, once the carer is accepted; no field stores it.
- **Targeted**: an `Invited` application, with its care conversation (below), is created for the target, who receives `care_invited`. If either has blocked the other, nothing is created and the response is identical.
- `PATCH /care-requests/{id}` (creator, while `Open`): `note`, `startsAt`, `endsAt`, `place`, `repeatWeekly`, `repeatUntil`, `isPublished`. Dogs, kind and target do not change.
- `POST /care-requests/{id}/cancel`: the creator or an owner of one of the dogs, while the request is `Open` or `Confirmed`. Pending applications become `Declined`, upcoming cares `Cancelled`; candidates and carer receive `care_request_cancelled`.
- An `Open` request whose start passes without acceptance becomes `Expired` (scheduled job).

**Who sees a request.** Published: any member, except hidden persons and when the creator is suspended. Unpublished: the creator, the owners of the dogs, the target and the candidates. Removed: nobody except administrators. Otherwise 404 `care.not_found`. The dogs' other owners see the request and the care in their Agenda.

**Applications.**

- `POST /care-requests/{id}/applications { message }` (500 characters at most): `Applied` application to a published, `Open` request; the creator receives `care_application`.
- Each application, `Invited` as well as `Applied`, opens one care conversation between the creator and that candidate (§4.13), created with the application.
- `Invited`: the target accepts or declines. `Applied`: the creator accepts or declines.
- **Accepting** creates the care (`Care`, `Scheduled`, same dates), sets the request to `Confirmed`, declines the other pending applications and tells them (`care_declined`); the other party receives `care_accepted`. The request is locked during acceptance (lock order above): of two simultaneous acceptances, only one succeeds.
- **Declining** sets the application to `Declined` and tells the other party (`care_declined`).
- `DELETE /care-requests/{id}/applications/{applicationId}`: the candidate withdraws their `Pending` application (`Withdrawn`), without notification.
- `GET /care-requests/{id}/applications` (creator and owners of the dogs) ranks candidates: friends of the creator first, then more mutual friends with the creator, then walks done together, then average rating, then distance between areas. `suggestWalkFirst` is true only if the candidate is not a friend of the creator and has done no walk with them; the app then offers « Proposer une balade d'abord ».

**Life of a care.**

- **Temporary rights** of the one-off carer, on the request's dogs: registration for walks starting between `startsAt` and `endsAt` of a `Scheduled` care; tagging during the care and 24 h after. No rights before, after, or on a cancelled care.
- **Reminder** 2 h before the start, to the carer and the creator, once (`care_starting`).
- **End**: the scheduled job sets the care to `Completed` at its end, once, even after a restart; carer and creator receive `care_completed`. The request becomes `Completed` when its last care is completed and no occurrence follows.
- **Cancel a care**: `POST /cares/{id}/cancel { reason }` (500 characters at most), by an owner of one of the dogs or by the carer, before the end. The care becomes `Cancelled`; upcoming registrations made by the one-off carer (`OneOffCarer`) for those dogs are cancelled; the other party receives `care_cancelled`.
- **Weekly repetition**: at the start of a care, the next occurrence is created 7 days later, same local time (daylight-saving changes included, logic of `WeeklyRecurrence`), same carer, as long as `repeatUntil` has not passed and the series is not stopped. Never two upcoming occurrences. Cancelling one occurrence does not stop the series. `POST /care-requests/{id}/stop-series` (creator, owner of one of the dogs, or carer) stops the series.
- **Journal**: `GET /cares/{id}/journal` lists the souvenirs linked to the care, visible to the carer and the dogs' humans whatever the souvenir's audience (§4.7).
- **Dog deleted**: removed from the request; the request (and its upcoming cares) is cancelled if it was its only dog.

**Rules decided during implementation, pending product validation.** Three rules were decided while building care (`CareRules`); each is marked here so that the product can confirm or change it.

- **A. Managing a request requires still owning its dogs** (decided during implementation, pending product validation). Editing a request, deciding an `Applied` application (accepting or declining) and every action reserved to the creator require being its creator **and** still being an owner (primary or co-owner) of **each** of its dogs. A creator who left one of its dogs or was removed from it is treated as an unlinked person for that request: an unpublished request answers 404 `care.not_found` to them, a published one is shown as to a stranger, and the actions above answer 403 `care.forbidden`. The other owners of the dogs keep the rights of an owner (see the candidates, cancel the request, cancel a care, stop the series); an `Invited` application is still answered by its target alone. When a person leaves a dog (`DELETE /dogs/{id}/members/me`) or is removed from it (`DELETE /dogs/{id}/members/{userId}`), every `Open` request they created that includes that dog is cancelled in the same transaction: its `Pending` applications, invitations included, become `Declined`, and its pending candidates and its target receive `care_request_cancelled`. Their `Confirmed` requests are not cancelled: the remaining owners can cancel them. Handing over the primary role changes nothing.
- **B. A block ends the care relationship between the two members** (decided during implementation, pending product validation). In the transaction of `POST /blocks`: `Pending` applications between the two (one the request's creator, the other the candidate, invitations included) are closed without notification, `Withdrawn` when the candidate is the blocker and `Declined` otherwise; their upcoming or ongoing `Scheduled` cares (one the creator, the other the carer) become `Cancelled` by the blocker, as `POST /cares/{id}/cancel` does (the carer's one-off registrations for those dogs are cancelled and the request is settled), and the other party receives the ordinary `care_cancelled`, which does not mention the block; an `Open` request targeted at the other member loses its target, and is cancelled (`care_request_cancelled` to its remaining candidates) if it is not published either. Afterwards a care or an application whose counterpart is hidden answers 404 `care.not_found` like an unknown one, and a care is absent from `GET /me/cares`. Unblocking restores nothing.
- **C. Moderation removing a confirmed request cancels it with its upcoming cares** (decided during implementation, pending product validation). When an administrator removes a care request (§4.16): if it is `Open`, it becomes `Cancelled` and its pending candidates receive `care_request_cancelled`; if it is `Confirmed`, it becomes `Cancelled` together with its upcoming cares (`Cancelled`, with no `cancelledBy`, the one-off registrations of the carer cancelled), and the creator, the carer and the owners of the dogs receive `care_cancelled` (one per care). Restoring the content does not reopen the request.

| Rule | Code |
| --- | --- |
| Creating without owning each dog (carer included) | 403 `care.forbidden` |
| Unknown dog | 404 `dog.not_found` |
| Neither target nor publication; target is oneself or an owner of one of the dogs; `place = CarerHome` for a walk | 400 `validation.failed` |
| Target unknown or deleted | 404 `user.not_found` |
| Dates contrary to the kind's rules | 400 `care.invalid_period` |
| Publishing without an area | 409 `care.home_area_required` |
| Invisible request | 404 `care.not_found` |
| Editing, applying, accepting when the request is no longer `Open` | 409 `care.not_open` |
| Second application by the same person | 409 `care.already_applied` |
| An owner of the dogs applies | 403 `care.forbidden` |
| Accepting or declining without being the right party; editing without being the creator; cancelling without being an owner or the carer | 403 `care.forbidden` |
| Editing or deciding an `Applied` application as a creator who no longer owns each dog of the request (rule A) | 403 `care.forbidden` |
| Cancelling a request that is `Expired` or `Completed` | 403 `care.forbidden` (a request already `Cancelled` answers 200 and changes nothing) |
| Application no longer `Pending` | 409 `care.application_not_pending` |
| Cancelling a care that is completed or already cancelled | 409 `care.not_cancellable` |
| Stopping the series of a non-repeating or already stopped request | 409 `care.not_in_series` |

### 4.12 Reviews

New (ADR 0053). A review follows a completed care, both ways.

- `POST /care-requests/{id}/reviews { rating, text }`: rating from 1 to 5, text of 10 to 500 characters. The creator reviews the carer; the carer reviews the creator.
- One review per author per request, series included; possible as soon as one care of the request is `Completed`, and until 14 days after the end of the last `Completed` care (`reviewDeadline`).
- **Double blind**: a review is published (`publishedAt`) when both parties have written, or at the deadline (scheduled job); invisible before, except to its author (`myReview`). The reviewed person receives `review_published`.
- `GET /users/{id}/reviews` lists published reviews received. Removed reviews, and those whose author is suspended or hidden for the reader, are excluded from the list and from `reviews { count, average }`.

| Rule | Code |
| --- | --- |
| Neither creator nor carer of the request | 403 `review.forbidden` |
| No `Completed` care | 409 `review.not_open` |
| Second review by the same author | 409 `review.duplicate` |
| More than 14 days after the end of the last care | 409 `review.window_closed` |
| The person to review has deleted their account | 404 `user.not_found` |
| Rating or text out of bounds | 400 `validation.failed` |

### 4.13 Conversations, without real time

Replaces V1 §4.4 for messages (ADR 0052). The notifications table is in §4.15.

- A conversation has three kinds: `Walk` (walk discussion), `Direct` (private) and `Care` (one per application). Messages are attached to it; a message has 1 to 1,000 characters.
- **Walk discussion**: same readers and writers as V1 (organizer and `Accepted` humans); writing to a cancelled walk is still refused (`walk.not_open`). It appears in a member's inbox for a walk that is upcoming, ended less than 7 days ago, or has messages. `GET /walks/{id}/messages` and `POST /walks/{id}/messages` remain, delegated to the walk's conversation, with the same contract.
- **Who can write to whom** (`ContactRules`): a direct conversation is open between two people who are friends, or have shared a non-cancelled walk (organizer or `Accepted` human, past or upcoming), or a care request (creator and candidate). To write to anyone else, one sends a friend request with a short message; accepting it opens the conversation. There is only one kind of request: no separate "message request".
- `POST /conversations/direct { userId, text }` creates the pair's conversation, or reuses the existing one, and posts the message in it.
- **Accepting a friend request** (crossing requests included) opens the direct conversation and places the request message in it, if there was one and it is not removed, authored by the requester and timestamped at acceptance.
- **Removing a friend** without a shared walk or care closes sending (`canSend` false); reading stays. The app then replaces the input with « Tu n'es plus en contact avec cette personne : ajoute-la en ami pour lui réécrire. ».
- **Care conversation**: the creator and the candidate only; the dogs' other owners have no access.
- `PublicUserResponse.canMessage` and `ConversationResponse.canSend` follow `ContactRules` (and, for a walk, the V1 rule).
- **Inbox**: `GET /me/conversations?filter` sorts by last message. `unreadCount` counts messages after `lastReadAt`, excluding mine, hidden and removed ones; `GET /me/conversations/unread-count` gives the total and the total per filter. `POST /conversations/{id}/read` sets `lastReadAt` to now. The « Demandes » section is served by `GET /me/friend-requests?direction=Received` (§4.6).
- **« Ta prochaine balade » (inbox, client only).** On the « Toutes » and « Balades » filters, the inbox opens with the next walk the member can talk in: the earliest walk not started and not cancelled that they organise or where one of their dogs is `Accepted` (a pending request gives no access to the discussion). It is read from the existing agenda queries (`GET /me/walks`, roles organiser and participant, upcoming), with no new endpoint, and opens `walks/[id]/messages`. Absent when there is no such walk.
- **No real time** (ADR 0008 confirmed): refresh on open and on return to the tab, every 15 s in an open conversation, push for the rest.
- No photos in messages in V2.

| Rule | Code |
| --- | --- |
| Direct conversation without friendship, shared walk or shared care request; sending after removing a friend without shared context; sending to a deleted account | 403 `conversation.not_allowed` |
| `POST /conversations/direct` to a hidden person (block either way) | 404 `user.not_found` |
| Any read or write on a conversation id that is unknown, that one is not a member of, or that a block hides | 404 `conversation.not_found` |
| Writing to a walk discussion without being a member | 403 `message.forbidden` |
| Writing to a cancelled walk's discussion | 409 `walk.not_open` |
| Empty message or longer than 1,000 characters | 400 `validation.failed` |

### 4.14 Map and typed organizations

Complements V1 §4.6 (ADR 0054).

- An organization has a kind (`kind`, required at creation), an optional exact point entered by its manager, a displayed address, and optional contacts (phone, `https` website, public e-mail). It is still validated by hand (`Approved`, V1); a showcase page is visible to others only if `Approved`. No booking and no calendar in V2.
- Only the manager (the organization's `Owner`) edits the page and its photos (once approved, not the name nor the kind: see below): `POST /organizations/{id}/photos { photoId }` (a draft of the caller), `DELETE /organizations/{id}/photos/{photoId}`.
- `GET /places?lat&lng&radiusKm&kinds&size&careKinds&limit` returns pins other than walks, sorted by distance; walks stay on `GET /walks`. `radiusKm` defaults to 15, 100 at most; 200 results at most; `kinds` filters (all by default); without `lat` and `lng`, the default point (§3.4).
- Two optional filters narrow the pins of people, in the database query, so that `limit` still returns the nearest pins that match; absent, they change nothing:
  - `size` (one `DogSize`: `Small`, `Medium`, `Large`) is the size of the reader's dog: only the `Carer` pins whose profile accepts that size remain. Organizations and care requests (which are about other people's dogs) are not affected.
  - `careKinds` (comma-separated or repeated `CareKind`: `OneOffWalk`, `DayCare`, `OvernightCare`): only the `Carer` pins that offer at least one of these kinds, and the `CareRequest` pins of one of these kinds, remain. Organizations are not affected. An empty value is the same as absent.

| `kind` | Condition | Point |
| --- | --- | --- |
| `Carer` | Carer profile available, `showOnMap`, area set, active account, not hidden | Cell center, `approximate = true`, `radiusMeters` (§4.2) |
| `Club` | `Approved` organization with a point, `kind` `Club` or `Educator` | Exact point |
| `Kennel` | `Approved` organization with a point, `kind` `Kennel` | Exact point |
| `Professional` | `Approved` organization with a point, `kind` `OtherProfessional` | Exact point |
| `CareRequest` | Published request, `Open`, upcoming, not removed, creator active and not hidden | Copied cell center (the creator's cell), `approximate = true`, `radiusMeters` (§4.2) |

- **No point of an individual** is anything other than a cell center. An individual appears as a carer only after choosing to (`showOnMap`, false by default). A published care request sits at the center of its creator's cell: the client draws it as an approximate zone, a single marker with the request glyph and a dashed ring at a deterministic pseudo-random point of the zone (§4.2), never a circle around it for other members and never a pin at an address. The place card says « Zone approximative, l’adresse reste privée. ».
- App filter chips: « Tout » (default, every family), then one chip per pin family: walks (`GET /walks`), carers (`Carer`), kennels and other professionals (one chip covering both `Kennel` and `Professional`), clubs and educators (`Club`), care requests (`CareRequest`). The chips are combined with `kinds` when calling `GET /places`. The Panel and List views (ADR 0028) are kept; the List shows the filtered kinds, sorted by distance.

| Rule | Code |
| --- | --- |
| Editing the page or its photos without being its manager | 403 `organization.forbidden` |
| 11th photo | 409 `organization.photo_limit` |
| Website not `https`, malformed e-mail or phone | 400 `validation.failed` |
| `radiusKm` above 100, `limit` above 200 | 400 `validation.failed` |
| Unknown `kinds`, `careKinds` or `size` value | 400 `validation.failed` (on the parameter) |

**Name and kind of an approved organization: the lock** (ADR 0078, DEV-226, built first). Completes V1 §4.6. An organization approved once no longer changes its name or its kind directly. The description, city, photos, contacts, address and point stay freely editable. Here and in the change requests below, "default" marks a rule proposed to the project owner, who may still change it. A rule without that mark is either a decision of the owner, of 23/12/2026 (the rule and the seven answers listed in ADR 0078) or of 28/12/2026 (the mock-ups, ADR 0080; the text then says so), or a technical choice, which waits for the owner together with the data model of ADR 0078.

| Rule | Behaviour |
| --- | --- |
| First approval | Sets `approvedAt`, which nothing clears afterwards. An `Approved` organization found without it is locked all the same; the next approval or withdrawal sets it to the creation date |
| `PATCH /organizations/{id}` with a different `name` or `kind` once `approvedAt` is set, or while `Approved` | 409 `organization.review_required`, and nothing of the request is saved. The same after a withdrawal of the approval (default): the name still shows on the walks already planned, which stay public (ADR 0037) |
| The same with an unchanged `name` and `kind` | Accepted, and the other fields are saved. Names are compared without the spaces around them |
| Organization never approved (`Pending` or `Rejected`) | Everything stays editable, name and kind included (default) |
| `POST /admin/organizations/{id}/approve { name, kind }` | Both required: the values the administrator read. No longer the current ones: 409 `organization.changed_since_review`, nothing is approved (default). Repeating an approval with the same values changes nothing and notifies nobody |
| Concurrency | The update, the approval and the rejection lock the organization row, then read its status; the owner is notified after the commit |
| `Closed` organization | 409 `organization.closed`, as in V1 |

- An administrator can open the page of an organization whatever its status (`GET /organizations/{id}`): it gives the name and kind to send back.
- The name and kind of an approved organization now change only through an accepted change request (below). The administrator no longer corrects them in the database. The owner sends the request in the app, and the administrators answer it there.

**Change requests and administration of the organizations** (ADR 0078, DEV-226). Built in steps, all delivered on 29/12/2026. The screens are drawn, and the project owner validated the drawings on 28/12/2026 ([ADR 0080](adr/0080-organization-screens-validated-on-28-december-2026.md)); they are listed in the [UI charter](design/charter.md#12-mock-ups), section 12, by the codes used below (A1 to A7 for the administrator, O1 to O5 for the organization).

| Part | State |
| --- | --- |
| Filing and withdrawing a request, with their rules and codes | Built (API) |
| `changeRequest` of `GET /organizations/{id}` for a waiting request | Built (API) |
| Cancellation of the waiting request when the organization closes | Built (API) |
| Accepting and declining; the administrator's lists and the new `/admin` routes; the reason of a refusal or of a withdrawal (`rejectionReason`); asking for a new validation; `approvedAt` and `resubmittedAt` in a response; the other dates and the events; notifications (§4.15) | Built (API) |
| Declined request in `changeRequest` | Built (API) |
| Screens of the owner and the educators: asking, waiting and cancelling (O1 to O3) | Built (app) |
| Screens of the owner, the educators and the members after an answer (O4, O5) | Built (app) |
| Screens of the administrator (A1 to A7) | Built (app) |

"By delegation" below marks a point the specification left open and that was decided on 29/12/2026 without the owner, who had delegated the choice: to confirm with them.

*The request*

| Rule | Behaviour |
| --- | --- |
| Filing: `POST /organizations/{id}/change-requests { name?, kind? }` | The `Owner` only (default); 403 `organization.forbidden` otherwise. A missing value means the current one. The name follows the rule of the creation (3 to 80 characters) |
| Before the answer | The current name and kind stay in force and shown everywhere. A requested value never appears in the search, the pins, the walks, the feed or the public page |
| One at a time | 409 `organization_change.already_pending`. There is no other limit than the sensitive writes (§1) |
| Same name and kind as today | 409 `organization_change.unchanged` |
| Correcting a waiting request | The owner withdraws it (`DELETE /organizations/{id}/change-requests/{requestId}`) and sends another. The row stays, `Withdrawn`. Repeating the withdrawal changes nothing. A request unknown to this organization: 404 `organization_change.not_found` |
| Accepting | Applies the requested name and kind together. It does not approve again an organization whose approval was withdrawn. If the name or kind in force is no longer the one the request recorded (`previousName`, `previousKind`), nothing is applied: 409 `organization.changed_since_review`; the request keeps waiting, and can be declined or withdrawn (code and rule: by delegation) |
| Declining | Requires a reason of 3 to 500 characters (400 `validation.failed`). The name and kind do not change |
| Repeating the same decision | Changes nothing and notifies nobody. Any other action on a request that no longer waits: 409 `organization_change.not_pending` |

| State of the organization | Filing | Withdrawing, accepting, declining |
| --- | --- | --- |
| Never approved (`approvedAt` null) | 409 `organization.not_approved`: the page is edited directly | No request can exist |
| `Approved` | Allowed | Allowed |
| Approved once, not approved now: `Rejected` (approval withdrawn), or `Pending` (new validation asked for) | Allowed (default) | Allowed: the waiting request keeps waiting (default) |
| `Closed` | 409 `organization.closed` | 409 `organization_change.not_pending`: closing cancelled the request, without a notification (default) |

*Refusing an organization, withdrawing an approval, asking again*

- `POST /admin/organizations/{id}/reject { reason, expectedStatus }` requires a reason of 3 to 500 characters, kept in `rejectionReason`. The same endpoint refuses a new organization and withdraws an approval (« Retirer la validation »); `approvedAt` tells them apart afterwards.
- `expectedStatus`, required, is the status the administrator read: `Pending` to refuse, `Approved` to withdraw the approval; any other value is a 400. It is compared with the current status after the lock. When they differ, nothing is written, nobody is notified and the answer is 409 `organization.decided_meanwhile`: a refusal never withdraws an approval that another administrator gave meanwhile, and a withdrawal never refuses an organization withdrawn, then sent again meanwhile. An organization already `Rejected` is a repeat, whichever status was read.
- Repeating it changes nothing: the first reason stays and nobody is notified again. A withdrawal requires its reason like a refusal (validated on 28/12/2026, A7). An organization rejected before the reasons existed is already refused: repeating the refusal records no reason (by delegation). An organization approved once, sent again and then refused has its approval withdrawn again: `approvedAt` decides, in the texts as in the lists (by delegation).
- `POST /organizations/{id}/resubmit` (« Demander une nouvelle validation »), `Owner` only: `Rejected` becomes `Pending`, after a refusal as after a withdrawal. It counts toward the three `Pending` organizations of a person (409 `organization.too_many_pending`). Not `Rejected`: 409 `organization.not_rejected`. An organization approved once keeps its name and kind locked meanwhile (default), and its waiting change request, if any, is left as it is. The reason and the date of the earlier refusal stay until an approval, so the owner still receives `rejectionReason` while the organization waits again (by delegation). `Closed`: 409 `organization.closed`.
- A weekly series stopped by a withdrawal does not start again with a new approval (V1 §4.6).

*Who reads what* (fields of `GET /organizations/{id}`)

| Field | `Owner` | `Educator` | Anyone else, administrators included |
| --- | --- | --- | --- |
| `changeRequest`, waiting | Yes | Yes | Null |
| `changeRequest`, declined, with its reason | Yes, for 30 days after the decision or until they send another request (validated on 28/12/2026) | Null | Null |
| `rejectionReason` | Yes | Null | Null |
| `approvedAt` | Yes | Yes | Yes |
| `resubmittedAt` | Yes | Yes | Yes (default) |

`GET /me/organizations` gives `approvedAt` by the same rule: to everyone while the organization is `Approved`, to its accepted members only otherwise. A person whose request to join waits or was declined cannot open the page then, and receives null.

An ordinary member can open the page of their organization when it is not approved: the limits above apply there too. Administrators read the reasons and the requests through `/admin`. When they decide, they see the earlier requests of the organization: old and new values, answer, reason and date (default). An administrator may decide on their own organization (default). A declined request is shown only while it is the latest: another one sent since replaces it for good, even if the owner withdraws that one (by delegation).

*Where the owner asks* (validated on 28/12/2026, O1 and O2)

- In « Modifier l'organisation », the name and the type of an organization approved once are shown, not editable, above « Demander un changement ». While a request waits, the button is disabled and says why.
- The request opens over the form. What was typed in the form and not saved is still there on return, and « Enregistrer » still saves it. The two are independent: sending a request saves nothing of the form, and saving the form sends no request.
- One request holds a new name, a new kind, or both.
- After a refusal, « Faire une autre demande » on the page starts another request; for a refused organization or a withdrawn approval, « Demander une nouvelle validation » is on the page too (O4, O5).

*The administrator's lists* (validated on 28/12/2026, A1 to A3). One screen, « Organisations », with four filters:

| Filter | Holds | Order | Read with |
| --- | --- | --- | --- |
| « À traiter » (selected when the screen opens; carries the count of both sections) | Two sections with their count: « À valider », the `Pending` organizations; « Changements demandés », the `Pending` change requests | Each section: the oldest first, by the date of sending. For an organization sent again, the date it was sent again, not its creation | `GET /admin/organizations?status=Pending` and `GET /admin/organization-change-requests?status=Pending` |
| « Toutes » | Every organization, whatever its status, closed ones included | The last event first | `GET /admin/organizations?status=All` |
| « Validées » | The `Approved` organizations | The last event first | `GET /admin/organizations?status=Approved` |
| « Refusées » | The `Rejected` organizations: those refused, and those whose approval was withdrawn | The last event first | `GET /admin/organizations?status=Rejected` |

- The owner validated « the most recent first » for the last three filters, and the last event as the date of « Toutes ». That « Validées » and « Refusées » use the same date is a default.
- **The last event** of an organization is the most recent of the events below. It gives the row its place and its date; each row also shows the state.

| Event | Date | On the row (A3) |
| --- | --- | --- |
| Sent (`Submitted`) | `createdAt` | « Envoyée il y a 2 jours » |
| Sent again (`Resubmitted`), after a refusal as after a withdrawal | `resubmittedAt` | « Renvoyée hier à 19:05 » |
| Change asked (`ChangeRequested`) | `createdAt` of the latest change request, waiting or not | « Demande envoyée il y a 3 heures » |
| Refused (`Rejected`): the organization was never approved | `rejectedAt` | « Refusée le 9 décembre » |
| Approval withdrawn (`ApprovalWithdrawn`): `Rejected` with `approvedAt` set | `rejectedAt` | « Retirée le 14 décembre » |
| Validated (`Approved`), for the first time or again | `lastApprovedAt` | « Validée le 3 octobre » |
| Closed (`Closed`) (default) | `closedAt` | « Fermée le 12 septembre » |

- The owner validated the events sent, asked, refused, withdrawn and validated. The closing was not in that list: that it counts is a default. The picture of A3 stops at the sixth row, so the owner did not see the rows « Refusée le … », « Validée le … » and « Fermée le … »: they come from its generator ([screens.py](design/mockups/src/organisation-changes/screens.py), `org-admin-A3-all`).
- **Dates before the feature.** An existing organization whose `rejectedAt`, `closedAt` or `lastApprovedAt` is not known (§3.1) returns the event of its status (`Rejected` or `ApprovalWithdrawn`, `Closed`, `Approved`) with `at` null, never `Submitted`, unless something dated happened to it since: that event then is the last one. With `at` null, its creation date gives its place in the list (default) and is not sent as the date of the event.
- **The other dates of the screens** do not come from the last event. A row of « À valider », and « Créée par » (A4), show `resubmittedAt`, or `createdAt` when it is null: the last event may be a change request filed since. « Refusée le … » and « Validation retirée le … » in a banner (A4, A7) show `rejectedAt`. « Organisation validée le … » (A7) shows `lastApprovedAt`: `approvedAt` is only the first approval.
- Nothing else counts: neither an edit of the page or its photos, nor a member who joins or leaves, nor a decision repeated without effect.
- Asking for a change stays an event once the request is answered, withdrawn or cancelled, at the date it was sent: the organization does not go back to an older event. Neither the answer, nor the withdrawal, nor the cancellation is an event (decided on 29/12/2026 by delegation, to confirm with the owner: "Still to settle"): an organization renamed a minute ago stands at the date its change was asked for.
- A closed organization has no other last event than its closing, whatever was asked before (by delegation).
- **State on the row:** « En attente », « Validée », « Refusée », « Validation retirée » (instead of « Refusée » when `approvedAt` is set) or « Fermée ». Added to it: « Changement demandé » while a change request waits, and « Renvoyée après un refus » on a `Pending` organization sent again.
- A row also shows the name, the kind and the city; in « À valider », the owner's name; in « Changements demandés », what is asked, who asked and when.
- An organization sent again that also has a waiting change request is in both sections of « À traiter », and counts twice (default).
- The section « Administration » of the Profile tab shows two rows for administrators: the open reports, and « 3 à valider · 2 changements demandés », counted on the two lists of « À traiter ». The list of reports is then titled « Signalements » instead of « Modération ».

*Decisions* (validated on 28/12/2026, A4 to A7). « Valider » and « Accepter » act at once. A refusal is sent from its own screen, where the reason is written, without a second confirmation. The « … » menu of a validated organization holds « Voir la page publique » and « Retirer la validation »; the latter shows its effects, asks for the reason, then asks to confirm. An organization to decide on also names what its page lacks (photo, address, contact…).

*Locks.* In the order of §4.11. The status is read after the lock, the notification leaves after the commit. A filing first takes `FOR KEY SHARE` on the owner's account, and each of the four decisions (approve, reject, accept, decline) on the administrator's own account: the row of a request refers to it. Asking for a new validation locks the owner's account like a creation, for the limit of three. A rejection locks no walk. Besides one test per rule, these races are tested: an update against an approval, two requests filed at once, a filing against the deletion of the owner's account, an acceptance against a withdrawal or a refusal of the organization, against the withdrawal of the request and against the deletion of the owner's account, two administrators who decide at once (two refusals; an approval and a refusal of the same waiting organization), a new validation asked for against a creation.

*In the app.* The refusal screen sends `expectedStatus` `Pending`, the withdrawal screen `Approved`. Both also read the organization again just before sending, and send nothing when its status changed. That read and a 409 `organization.decided_meanwhile` have the same effect: « Cette organisation n'attend plus ta réponse. » (refusal) or « Cette organisation n'est plus validée. » (withdrawal) above the disabled button, the reason typed is kept, and what the administrator was reading is read again. When an answer arrives or a decision is taken, the page, « Mes organisations », the walks, the map pins and the search are refreshed. Nothing read through `/admin` is saved on the device. A page saved by an earlier version has none of the new fields: a missing value means none. Until it is read again, a `Rejected` page saved without `approvedAt` is therefore shown as refused, not as withdrawn, except when it was saved with a waiting change request: a request needs a first approval, so the page is titled « Validation retirée »; saved without `rejectionReason`, it shows no line about the reason, not even that none was recorded. A refusal reason is saved with the page on the owner's phone only, like the rest of the page (ADR 0063).

*What the screens must show.* The validated mock-ups show where and how ([UI charter](design/charter.md#12-mock-ups), section 12); the rules of the components are in the charter, sections 6.7 and 6.8.

| Who | What |
| --- | --- |
| Administrator | How many organizations and change requests wait. The organizations that wait, and those approved and refused. For one organization: everything a visitor would see, its owner, its number of members, its dates and its earlier refusal; the possible actions (approve, refuse with a reason, « Retirer la validation »), and before a withdrawal all its effects: page hidden, no new registration, walks already planned kept under the organization's name, weekly walks stopped. For one change request: the old and new values side by side, which one does not change, the earlier requests; accept, or refuse with a reason. When the values changed or the request no longer waits: what changed |
| Owner | That the name and kind of an approved organization change through a request, and that the current ones stay until the answer. The waiting request, and a way to withdraw it. A refused change, its reason, and the possibility to ask again. For a refused organization or a withdrawn approval, two different texts, the reason (or its absence for an old refusal) and « Demander une nouvelle validation » |
| Educator | The waiting change, without an action. The status of the organization, without the reason |
| Ordinary member, visitor | Nothing about a change request |

« Mes organisations » shows no badge for a waiting change (default).

**Still to settle** (change requests and administration)

- **An approval can follow a refusal unseen.** `approve` compares the name and the kind, not the status: sent for a waiting organization that another administrator refused a moment before, it approves it, as « Valider » does on a refused organization. The owner then receives both notifications. Whether `approve` should also take the status that was read is not decided.
- **Long lists.** `limit` is 100 at most and the lists of the administration have no cursor: beyond 100 organizations in a filter, the others cannot be reached, and « Toutes » gets there first. How a list or a count cut at 100 says so is not drawn; written on 29/12/2026 by delegation, to confirm with the owner: « Seules les 100 premières organisations sont affichées. », in « À traiter » « Seules les 100 premières organisations à valider sont affichées. » and « Seuls les 100 premiers changements demandés sont affichés. », and « 100 ou plus ». A search by name would help; it is not decided.
- **Organization sent again without a recorded reason** (refused before the reasons existed). The badge « Renvoyée après un refus » tells it from a new one, since it depends on the new validation asked for, not on the reason. What the administrator reads in place of the date and the reason of the earlier refusal is not drawn; written on 29/12/2026 by delegation, to confirm with the owner: « Refusée à une date inconnue », « Aucun motif n'a été enregistré. ».
- **Text of an unknown date.** What a row, or the page of the organization, shows when the date of the refusal, of the withdrawal, of the approval or of the closing is not known (`at`, `rejectedAt` or `lastApprovedAt` null). It must not present the creation date as that date. In the administration, written on 29/12/2026 by delegation, to confirm with the owner: « à une date inconnue » in place of the date (« Validée à une date inconnue »).
- **An answered or cancelled change request in « Toutes »: decided on 29/12/2026 by delegation, to confirm with the owner.** The validated rule is the last thing that happened, and its list names the request, not its answer. Only the sending is an event: an accepted, refused, withdrawn or cancelled request does not move the organization to the top. So an organization renamed a minute ago stands at the date its change was asked for, unless something else happened to it since. To confirm: is that enough, or should the answer count too, at its own date, and with which text?
- **French texts written by analogy.** Those of the notifications for a kind alone, or a name and a kind (§4.15), were written on 29/12/2026 by delegation from the drawn ones: to confirm with the owner.
- **Two situations at once: decided on 29/12/2026 by delegation, to confirm with the owner.** When a change request waits, or was refused, while the organization is not approved, the page keeps one banner. It explains the state of the organization first, with its button; the change is its last paragraph. The owner cancels the waiting request with « Annuler la demande de changement » in the « … » menu.
- **Cards of « Mes organisations ».** What the card shows for an organization refused, whose approval was withdrawn, or sent again. Not drawn. It says « Refusée » for the first, and « Validation retirée » for the second, as the badges of an organization do in general ([UI charter](design/charter.md), section 4.5): to confirm with the owner. A person whose request to join waits still reads « Refusée » after a withdrawal, since they do not receive `approvedAt`. One sent again says « En attente de validation », like a first request: the list does not have `resubmittedAt`.
- **French texts that are not drawn.** A text that is in no mock-up is asked for, not invented. Known to be missing from the mock-ups:
  - *Change of a kind alone, or of a name and a kind:* written on 29/12/2026 by delegation from the drawn texts, to confirm with the owner: the waiting banner of a kind alone (O3 draws a name, and a name with a kind), « Nouveau type : … » and « Demande envoyée …. Le type actuel reste affiché jusqu'à la réponse de l'équipe Uzu. »; the question before cancelling (O3 says « Le nom reste « Club canin du Sundgau » »), « Le type reste « … ». Tu pourras envoyer une autre demande. » and « Le nom reste « … » et le type reste « … ». Tu pourras envoyer une autre demande. »; the row of an earlier request (A5 says « Nom demandé le … »), « Type demandé le … » and « Nom et type demandés le … », followed once accepted by « , à la place de « … » » or « , à la place de « … » et « … » ».
  - *Administrator* (none is drawn; the texts below were written on 29/12/2026 by delegation, by analogy with the drawn ones, to confirm with the owner): the toasts « Organisation validée » and « Changement accepté »; the banner of A4 when the kind changed (« Le type a changé… », « Le nom et le type ont changé… »); the empty « Toutes », « Validées » and « Refusées »; the entry « Organisations », which names only the count that is not zero, none while a list is not loaded, and « 100 à valider ou plus »; « Ce qui manque sur la page » for a description, a city or an exact point; a change request `Cancelled` by the closing (« Annulée », « … : l'organisation a fermé. »); the banner of a request answered by another administrator (« … : un autre administrateur l'a acceptée. » or « … l'a refusée. »); « Renvoyée après un retrait » for an organization sent again after a withdrawal; « Compte supprimé » for a deleted person; a change request made under a name or a kind that is no longer the one in force (« Le nom ou le type a changé depuis cette demande. Tu ne peux plus l'accepter, seulement la refuser. »), in the banner of the refusal and above « Accepter », which is disabled; the reason of a disabled « Envoyer le refus » (« Cette organisation n'attend plus ta réponse. ») and of a disabled « Retirer la validation » (« Cette organisation n'est plus validée. »). A closed organization, which has no owner left, shows neither « Responsable » nor the date of its approval.
  - *Owner, educator and member:* written on 29/12/2026 by delegation from the drawn texts, to confirm with the owner: « Type demandé : … » in the banner « Changement refusé »; the state of a refused organization for an educator or a member (« Seuls les membres voient la page, et elle ne peut pas proposer de balades. »); « L'équipe Uzu examine de nouveau la page. … » for them; the sentence of « Modifier l'organisation » when the approval was withdrawn (« L'équipe Uzu vérifie tout changement de nom ou de type. »); « Annuler la demande de changement ».
- **Line of the organization on a walk page** when the organization is no longer approved: its name shows, but a visitor cannot open its page.
- **Retention** of the earlier requests and of the reasons, which can carry a person's name: for the lawyer.

### 4.15 Notifications

Replaces the table of V1 §4.4. V1 sending rules remain: best-effort delivery through Expo's service, the actor is never notified, preferences are respected, a reminder is never sent twice (ADR 0019). Each type is a value of `NotificationType`, sent as `data.type` in snake_case, with a `data.url` link when a screen exists. The new preferences `care` and `social` are true by default; `social` also covers friend notifications.

| Type | Event | Recipients | Preference | Title / text (French) | Link |
| --- | --- | --- | --- | --- | --- |
| V1 walk and organization types | Unchanged (V1 §4.4), except `organization_approved`, always sent (below) | V1 | V1 | V1 | V1 |
| `message_posted` | New message | Conversation members except the author (walk: V1 rule) | `messages` | {conversation title} / « {nom} : {extrait} » | `uzu://conversations/{id}` |
| `report_created` | Report created | Administrators except the reporter | Always sent | « Nouveau signalement » / « Un signalement « {catégorie} » attend d'être examiné. » | `uzu://admin/reports/{id}` |
| `content_removed` | Content removed | Content author | Always sent | « Contenu retiré » / « Un de tes contenus a été retiré : {motif}. » | None |
| `friend_request` | Friend request received (never for a request created ignored) | Addressee | `social` | « Nouvelle demande d'ami » / « {nom} veut devenir ton ami. » | `uzu://friends` |
| `friend_accepted` | Request accepted, or crossing requests | Request sender | `social` | « Demande acceptée » / « {nom} et toi êtes amis. » | `uzu://users/{id}` |
| `souvenir_pawed` | Paw on a souvenir, at most one notification per souvenir per hour | Souvenir author | `social` | « Nouvelle patte » / « {nom} a mis une patte à ton souvenir. » or « {nom} et {n} autres ont mis une patte à ton souvenir. » | `uzu://souvenirs/{id}` |
| `souvenir_commented` | New comment | Souvenir author | `social` | « Nouveau commentaire » / « {nom} : {extrait} » | `uzu://souvenirs/{id}` |
| `dog_tagged` | Dog tagged in a souvenir | The dog's humans (all roles) except the author | `social` | « Nouveau souvenir » / « {nom} a identifié {chien} dans un souvenir. » | `uzu://souvenirs/{id}` |
| `dog_registered_by_carer` | Registration by a regular or one-off carer | The dog's owners | `care` | « Inscription par un gardien » / « {nom} a inscrit {chien} à « {balade} ». » | `uzu://walks/{id}` |
| `dog_primary_changed` | Primary role handed over (explicitly or automatically) | New primary | Always sent | « Tu es propriétaire de {chien} » / « Tu es maintenant le propriétaire principal de {chien}. » | `uzu://dogs/{id}` |
| `dog_deleted` | Dog deleted by the primary | The dog's other humans | Always sent | « Chien supprimé » / « {nom} a supprimé la fiche de {chien}. » | None |
| `care_invited` | Targeted request created | Target | `care` | « Demande de garde » / « {nom} te demande : {type}, le {date}. » | `uzu://care-requests/{id}` |
| `care_application` | Application received | Request creator | `care` | « Nouvelle candidature » / « {nom} se propose pour {type}, le {date}. » | `uzu://care-requests/{id}` |
| `care_accepted` | Application accepted | The other party (carer or creator) | `care` | « Garde confirmée » / « {type} le {date} : c'est confirmé avec {nom}. » | `uzu://cares/{id}` |
| `care_declined` | Application declined, or another one accepted | Candidate; creator if the target declines | `care` | « Demande non retenue » / candidate: « {type} le {date} ne se fera pas avec toi. »; creator: « {nom} ne peut pas assurer {type} le {date}. » | `uzu://care-requests/{id}` |
| `care_request_cancelled` | Request cancelled (or removed) | Pending candidates and carer | `care` | « Demande annulée » / « {type} le {date} est annulé. » | `uzu://care-requests/{id}` |
| `care_starting` | 2 h before a care starts | Carer and creator | `reminders` | « Garde bientôt » / « {type} commence à {heure}. » | `uzu://cares/{id}` |
| `care_cancelled` | Care cancelled | The other party | `care` | « Garde annulée » / « {nom} a annulé {type} le {date}. » | `uzu://cares/{id}` |
| `care_completed` | Care completed | Carer and creator | `care` | « Garde terminée » / « {type} est terminé. Tu peux laisser un avis pendant 14 jours. » | `uzu://cares/{id}` |
| `review_published` | Review published | Reviewed person | `care` | « Nouvel avis » / « Un avis sur toi vient d'être publié. » | `uzu://reviews/{userId}` |

- `{type}` is the lower-case `CareKind` label (« promenade », « garde à la journée », « garde avec nuits »); `{date}` and `{heure}` are in Paris time, as in V1.
- **Grouped paws**: a paw notifies if no paw notification has been sent for this souvenir in the last hour (`pawNotifiedAt`); paws within the following hour do not notify, and are counted in `{n}` at the next notification.
- In this table, the dog's owners are the primary and the co-owners.
- **Link of `message_posted`.** `uzu://conversations/{id}` is the single link for every conversation. For a walk conversation, this route redirects to the existing screen `walks/[id]/messages`; direct and care conversations open in the Discussions tab.

**Organizations** (§4.14, ADR 0078). All are always sent, whatever the preferences (default for those sent to the `Owner`; those sent to administrators follow `report_created`). The French texts are those of the mock-ups validated on 28/12/2026 (A2, O4). Those sent to administrators say only that something is waiting, without a name, as for `report_created`. Those that tell the owner about a refusal contain the reason, which can then be read on a locked phone; it also stays on the page.

| Type | Event | Recipients | Title / text (French) | Link |
| --- | --- | --- | --- | --- |
| `organization_submitted` | New organization, or new validation asked for (same text: default) | Administrators except the author | « Nouvelle organisation » / « Une organisation attend ta validation. » | `uzu://admin/organizations/{id}` |
| `organization_change_requested` | Change request filed | Administrators except the author | « Changement demandé » / « Une organisation demande à changer de nom ou de type. » | `uzu://admin/organization-change-requests/{id}` |
| `organization_change_accepted` | Change request accepted | The organization's `Owner` | « Changement accepté » / new name: « « {ancien nom} » s'appelle maintenant « {nouveau nom} ». »; new kind: « Le type de « {organisation} » est maintenant « {type} ». »; both: « « {ancien nom} » s'appelle maintenant « {nouveau nom} ». Son type est maintenant « {type} ». » | `uzu://organizations/{id}` |
| `organization_change_declined` | Change request declined | The organization's `Owner` | « Changement refusé » / name: « « {organisation} » garde son nom. Motif : {motif} »; kind: « « {organisation} » garde son type. Motif : {motif} »; both: « « {organisation} » garde son nom et son type. Motif : {motif} » | `uzu://organizations/{id}` |
| `organization_rejected` | Organization refused, or approval withdrawn | The organization's `Owner` | Refused: « Organisation refusée » / « « {organisation} » n'est pas validée. Motif : {motif} »; withdrawn: « Validation retirée » / « « {organisation} » n'est plus validée. Motif : {motif} » | `uzu://organizations/{id}` |

- `{motif}` is the reason exactly as the administrator wrote it, without added quotation marks (only the spaces around it are removed). `{type}` is the label of the `OrganizationKind` (§2).
- The texts for a kind alone, and for a name and a kind, are not in the mock-ups: they are written by analogy with those for a name (decided on 29/12/2026 by delegation, to confirm with the owner).
- Besides `type` and `url`, the data carries `organizationId`, or `changeRequestId` for `organization_change_requested`.
- `organization_approved` is always sent too, instead of following `registrations` (V1 §4.4) (default).
- The members are not told when an accepted change renames their organization (default). An administrator who decides on their own organization is not notified (V1 rule: never the actor).

### 4.16 Account suspension and deletion

Complements V1 §4.7 (suspension) and V1 §4.8 (deletion), which remain true for V1 data. A suspended account can still delete itself; its contents are hidden while it is suspended and come back on reinstatement, but what the suspension cancelled is not restored.

| Data | Suspension | Account deletion |
| --- | --- | --- |
| Avatar | Kept | Erased (files after commit) |
| Photo drafts | Kept (purged at 24 h) | Deleted with their files |
| Area (`homeArea`, `homeAreaLabel`) | Kept; absent from the map | Erased |
| `interestTags`, `lastActiveOn`, `showLastActive` | Kept | Erased with the account |
| Carer profile | Kept; absent from the map and profiles | Deleted |
| Public profile | Visible as in V1 | Gone (404 `user.not_found`) |
| Friendships | Kept; the account disappears from others' lists, counts, suggestions and social proof | Deleted on both sides |
| Friend requests sent and received | Kept, without notification | Deleted on both sides |
| Souvenirs and their photos | Hidden (404, absent from lists, galleries, feed) | Deleted, files included |
| Tags made by them (`taggedById`) | Kept | Kept, `taggedById` null |
| Tags of their dogs | Kept | Deleted with the dog when the dog is deleted |
| Paws | Kept, excluded from lists and counts | Deleted |
| Comments | Hidden | Kept without author |
| Links to their dogs | Kept (V1) | Primary: role handed to the oldest co-owner (`dog_primary_changed`); dog deleted if no co-owner remains, carer links included; co-owner and carer links deleted |
| Dog invitations created or accepted | Kept | Kept without author (V1); the unused ones they created are revoked (§4.9) |
| Registrations | Upcoming ones cancelled (V1) | Deleted (V1) |
| Care requests created | `Open` and `Confirmed` ones cancelled, upcoming cares cancelled, candidates and carer told | Same, then kept without creator (`createdById` null) |
| Applications as carer | `Pending` ones withdrawn (`Withdrawn`), without notification | Deleted |
| Upcoming cares as carer | Cancelled, owners told | Cancelled, owners told; `carerId` null |
| Reviews written | Hidden | Kept without author |
| Reviews received | Kept | Deleted |
| Conversation memberships | Kept; writing refused (`account.suspended`) | Deleted |
| Messages | Kept (V1) | Kept without author (V1) |
| Direct and care conversations | Kept | Kept for the other person, sending closed; a care conversation whose application is deleted keeps its messages (`careApplicationId` null) |
| Reports made and received | Kept | Kept, `reporterId` or `targetUserId` null (V1) |
| Organization photos uploaded | Kept | Kept, `uploaderId` null |
| Organizations of which they are the sole `Owner` | Kept | `Closed` (V1), with their phone, public e-mail, website, address label and point erased |
| Waiting change request of such an organization (§4.14) | Kept, still waiting (default) | `Cancelled` with the closing, without a notification |
| Change requests they sent or decided (§4.14) | Kept | Kept, `requestedById` or `decidedById` null |
| Notification preferences (`care`, `social` included), devices | Devices deleted (V1) | Deleted (V1) |
| Suspension; blocks others put on the account | Kept | Held as a keyed hash of the sign-in identity (below); the blocks themselves are deleted (V1) |

After a deletion or a suspension, the access token stops working immediately (V1 §4.8).

**Signing in again after a deletion** (ADR 0075). Signing in with the same Apple or Google account creates a new, empty account (ADR 0023), except for what follows. When the deleted account was suspended, or blocked by at least one person, the deletion keeps an `IdentityHold` per suspension or block, for `Auth:IdentityHold:Retention`.

| Rule | Behaviour |
| --- | --- |
| A suspension is held | Every sign-in with this identity, while it has no account: 403 `account.suspended`, no account created. The holds are read only when an account is about to be created (ADR 0075) |
| Blocks are held | The new account is created with a block from each person who had blocked the former one and still has an account; the holds are deleted. The two are hidden from each other from the first request (§4.4) |
| Suspended and blocked | Refused; the blocks stay held until they expire |
| The hold has expired | It no longer applies; it is deleted by an hourly purge |
| The deleted account was neither suspended nor blocked | Nothing is kept |
| No key configured (outside Production) | Nothing is kept nor applied |

### 4.17 Search

`GET /search?q&lat&lng&limit` (ADR 0057) feeds the search bar of the map: organizations and members that match a text. Never an individual's position.

- **Parameters.** `q` (required): trimmed, 2 to 50 characters. `lat` and `lng` (optional, both or neither, same ranges as §4.2): only used to order organizations and measure their distance; never stored. `limit` (optional): per section, 10 by default, 20 at most.
- **Response.** `{ organizations, members }`, each cut to `limit`.
- **Matching.** The text must be contained in the name, ignoring case and accents (« education » finds « Éducation canine du Sundgau »). The text is matched literally: `%`, `_` and `\` have no special meaning.

**Organizations.** Only those every member can see (`Approved`, §4.14), whose name or city matches. Each item: `id`, `name`, `kind`, `city` (nullable), `photoUrl` (thumbnail of the first photo of the page, nullable), `latitude` and `longitude` (the exact public point, nullable if the organization gave none), `distanceMeters` (null without `lat` and `lng`, or without a point). Order: by distance when a position is given (those without a point last), otherwise by name, then by `id`.

**Members.** Found by display name, or by the name of a dog they own (primary owner or co-owner; not the dogs they only look after). Each item: `id`, `displayName`, `photoUrl` (nullable), `isFriend`, `mutualFriendsCount` (friends in common, §4.6) and `dogs`: up to 3 of their dogs as `{ id, name }`, the dogs that match first. Order: friends first, then more mutual friends, then display name, then `id`.

- **Left out.** The viewer; anyone hidden by a block in either direction (§4.4), in a way the viewer cannot tell from a person who does not exist; accounts that are suspended (§4.16) or deleted.
- **Privacy.** A member item never carries a position, an area (`homeArea`, `homeAreaLabel`), a distance, or an e-mail (ADR 0047): `q` cannot be used to locate a private person. This is tested on the raw JSON.

| Rule | Code |
| --- | --- |
| `q` missing, under 2 or over 50 characters once trimmed | 400 `validation.failed` on `q` |
| `lat` without `lng`, or the reverse; a coordinate out of range | 400 `validation.failed` on the field |
| `limit` below 1 or above 20 | 400 `validation.failed` on `limit` |
| No access token | 401 |

### 4.18 Calendar feed

A member can subscribe their phone's calendar (Apple Calendar, Google Calendar, Outlook) to their Uzu Agenda (ADR 0059). The API serves a personal iCalendar feed at a secret address; the calendar app downloads it by itself, on its own schedule, with no permission on the phone and without the app being open. A walk or a care cancelled by someone else disappears from the calendar at the next refresh.

**Settings** (access token, `GET` allowed to a suspended account, writes refused to it, §4.16):

| Method and path | Purpose |
| --- | --- |
| `GET /calendar-feed` | `{ enabled, url, webcalUrl, createdAt }`. `enabled` is false and the three others are `null` while the feed is off. The address is shown again as often as needed, without being changed. |
| `POST /calendar-feed` | Turns the feed on. Idempotent: a feed that is already on is returned unchanged (200 either way). |
| `POST /calendar-feed/reset` | Replaces the secret: the old address stops working at once, the new one is returned. 409 `calendar_feed.not_enabled` while the feed is off. |
| `DELETE /calendar-feed` | Turns the feed off (204): the address stops working at once. Idempotent. Turning it on again gives a new address. |

`url` is the absolute `https://…/api/v1/calendar/{token}.ics` address (the request's scheme is kept on a local host such as `localhost`, for development; `Calendar:PublicBaseUrl` overrides the origin); `webcalUrl` is the same address with the `webcal://` scheme, which a phone opens as a subscription. `createdAt` is the creation of the current address (turning on, or the last reset). Enabling, resetting and disabling are sensitive writes (V1 §1, rate limits).

**The feed.** `GET /calendar/{token}.ics`, outside the access-token rule (the secret is in the address). The token is 44 URL-safe characters (128 random bits of identifier and a 128-bit MAC, ADR 0059).

- `200 text/calendar; charset=utf-8` with `ETag` (strong, it changes when anything in the feed changes, and only then), `Cache-Control: private, no-store`, `Content-Disposition: inline; filename="uzu.ics"`. A request whose `If-None-Match` matches gets `304` with the same `ETag`.
- `404` with the same status, headers and body (`code` `calendar_feed.not_found`) for every other case: unknown token, token replaced by a reset, feed turned off, malformed token, and the account of a feed that is deleted or suspended (a suspended account's feed answers again once it is restored). The token's MAC is compared in constant time.
- Rate limit per client address, dedicated and generous (`RateLimiting:CalendarFeed`, 300 per 10 minutes by default): beyond it 429 `rate_limit.exceeded` with `Retry-After`.
- A path that does not match the route (no `.ics`, wrong length of the last segment) is an unknown route like any other (401 without an access token, 404 with one).

**Content.** One `VCALENDAR` (`VERSION:2.0`, `PRODID:-//Uzu//Calendar feed//FR`, `CALSCALE:GREGORIAN`, `METHOD:PUBLISH`, `X-WR-CALNAME:Uzu`, `REFRESH-INTERVAL;VALUE=DURATION:PT1H`, `X-PUBLISHED-TTL:PT1H`) holding exactly the member's Agenda:

- **Walks**: those `GET /me/walks` lists, that is the walks they organise and the walks where one of their dogs has a pending or accepted registration (§4.2 of V1); a walk of someone they blocked stays, as it does in the Agenda (it is only flagged there). **Cares**: those `GET /me/cares` lists, as owner or as carer, with the same visibility and block rules (§4.4, §4.11), so a care hidden by a block is absent. Cancelled walks and cares, and declined or cancelled registrations, are **absent** (calendar apps then remove the event); no `STATUS:CANCELLED` is written. Completed cares are kept.
- **Window**: from 30 days ago (a care still going on is kept) to the last upcoming event, 500 events at most; beyond that the ones nearest to now are kept. Events are sorted by start.
- **An event** (`VEVENT`): `UID` `walk-{id}@uzu` or `care-{id}@uzu` (stable); `DTSTAMP` the creation of the walk or care (not the time of the request, so that the `ETag` does not change by itself); `DTSTART` and `DTEND` in UTC (`…Z`), a walk ending after its `durationMinutes` and a care at its `endsAt`; `SUMMARY`, `LOCATION`, `DESCRIPTION`, `URL` and one alarm (`VALARM`, `ACTION:DISPLAY`, `TRIGGER:-PT1H`). There is no `LAST-MODIFIED` nor `SEQUENCE`: the entities do not keep a modification date, and the calendar apps replace a subscribed calendar as a whole.

| | Walk | Care |
| --- | --- | --- |
| `SUMMARY` | « Balade : {title} » | « Promenade : {dogs} », « Garde à la journée : {dogs} » or « Garde avec nuits : {dogs} » (the role is in the description) |
| `LOCATION` | the public meeting point label of the walk | none (a care has no place beyond « chez le propriétaire » or « chez le gardien », which is not an address) |
| `DESCRIPTION` | « Tu organises cette balade. », « Tu y participes avec {dogs}. » or « Inscription de {dogs} en attente de validation. » | « Tu gardes ces chiens. » (carer) or « Tes chiens sont gardés par un membre Uzu. » (owner side) |
| `URL` | `uzu://walks/{id}` | `uzu://cares/{id}` |

`{dogs}` are dog names (« Rex », « Rex et Oslo », « Rex, Oslo et Luna »): the member's own registered dogs for a walk, the dogs of the request for a care, which the carer and the owners already see.

**Privacy.** The feed carries only what its owner already sees in their Agenda: never the name, e-mail, phone, area or position of another member, and never coordinates (a walk's meeting point is its public label). This is tested on the raw text.

**Texts.** Event texts are shown to members, so they are in French, in the voice of the notifications (§4.15). Values are escaped, lines are folded at 75 octets, and line endings are CRLF (RFC 5545).

| Rule | Code |
| --- | --- |
| Reset while the feed is off | 409 `calendar_feed.not_enabled` |
| Any unusable feed address | 404 `calendar_feed.not_found` (always the same answer) |
| Too many requests for the feed from one address | 429 `rate_limit.exceeded` |
| Settings without an access token | 401 |
| Enabling, resetting or disabling while suspended | 403 `account.suspended` |

## 5. Endpoints

All under `/api/v1`. V1 endpoints remain (V1 §5), except as stated here. Lists accept `limit` (§1); those marked "cursor" also accept `before`.

### Lot 1 — Foundations

| Method and path | Purpose |
| --- | --- |
| `POST /photos` | Upload a photo (multipart): draft, returns `PhotoResponse` |
| `DELETE /photos/{id}` | Delete one's draft |
| `DELETE /me/photo` | Delete one's avatar |
| `DELETE /dogs/{id}/photo` | Delete a dog's photo (primary or co-owner) |
| `PUT /me/home-area { latitude, longitude, label }`, `DELETE /me/home-area` | Set or clear one's area; returns `HomeAreaResponse` |
| `POST /reports` | V1, plus the form `{ type, facts, contentKind, contentId }` |
| `GET /admin/reports`, `GET /admin/reports/{id}` | Reports with copy and current state of the content |
| `POST /admin/reports/{id}/remove-content { reason }`, `POST /admin/reports/{id}/restore-content` | Remove or restore the content |
| `GET /users/{id}`, `GET /dogs/{id}`, `GET /walks/{id}/messages` | Changed: mutual hiding (§4.4), `removed` and `hidden` messages |

### Lot 2 — Rich profiles and friends

| Method and path | Purpose |
| --- | --- |
| `PATCH /me` | V1 + `bio` (1,000), `interestTags`, `showLastActive` |
| `GET /me/carer-profile`, `PUT /me/carer-profile`, `DELETE /me/carer-profile` | Carer profile |
| `GET /me/walk-buddies?limit` | My walk buddies (`WalkBuddyResponse`) |
| `GET /users/{id}` | Enriched profile (§3.3) |
| `PATCH /dogs/{id}` | V1 + `favoriteToy`, `favoriteTreat`, `favoriteTerrain`, `legalCategory` |
| `GET /dogs/{id}/buddies?limit` | The dog's buddies (`DogBuddyResponse`) |
| `POST /friend-requests { userId, message? }` | Send a friend request; `FriendRequestResultResponse` |
| `POST /friend-requests/{id}/accept`, `POST /friend-requests/{id}/ignore` | Accept, ignore |
| `DELETE /friend-requests/{id}` | Cancel a sent request |
| `DELETE /friends/{userId}` | Remove a friend |
| `GET /me/friends` (cursor) | My friends (`FriendResponse`) |
| `GET /users/{id}/friends` (cursor) | A person's friends (the person and their friends only) |
| `GET /me/friend-requests?direction=Received\|Sent` (cursor) | Received requests (ignored excluded) or sent requests (ignored included) |
| `GET /me/friend-suggestions?limit` | Suggestions (`FriendSuggestionResponse`) |
| `GET /me/notification-preferences`, `PUT /me/notification-preferences` | V1 + `social` (lot 2) and `care` (lot 4) |

### Lot 3 — Souvenirs and feed

| Method and path | Purpose |
| --- | --- |
| `POST /souvenirs` | Publish a souvenir |
| `GET /souvenirs/{id}`, `PATCH /souvenirs/{id}`, `DELETE /souvenirs/{id}` | Read, edit (`text`, `showInFeed`, `audience`), delete |
| `DELETE /souvenirs/{id}/photos/{photoId}` | Remove a photo |
| `DELETE /souvenirs/{id}/dogs/{dogId}` | Remove a tag |
| `GET /users/{id}/souvenirs`, `GET /dogs/{id}/souvenirs` (cursor) | A human's, a dog's souvenirs |
| `GET /users/{id}/photos`, `GET /dogs/{id}/photos` (cursor) | Derived galleries (`GalleryPhotoResponse`) |
| `PUT /souvenirs/{id}/paw`, `DELETE /souvenirs/{id}/paw` | Add or remove a paw |
| `GET /souvenirs/{id}/paws` | Who added a paw |
| `GET /souvenirs/{id}/comments` (cursor), `POST /souvenirs/{id}/comments { text }` | Read, comment |
| `DELETE /souvenirs/{id}/comments/{commentId}` | Delete a comment |
| `GET /feed?lat&lng&filter` (cursor) | Feed (`FeedPageResponse`) |
| `POST /feed/visit { lat, lng }` | Feed greeting: new items since the last visit (`FeedVisitResponse`) |

### Lot 4 — Care and regular carers

| Method and path | Purpose |
| --- | --- |
| `GET /me/dogs` | Changed: every linked dog, with `myRole` |
| `DELETE /dogs/{id}` | Changed: primary owner only (`dog.not_primary_owner`) |
| `DELETE /dogs/{id}/members/{userId}` | Remove a co-owner (primary) or a carer (primary, co-owner) |
| `DELETE /dogs/{id}/members/me` | Changed: a primary who leaves hands over the role |
| `POST /dogs/{id}/primary-owner { userId }` | Hand over the primary role |
| `POST /dogs/{id}/invitations` | Changed: roles `Owner` (primary) and `Carer` (primary, co-owner) |
| `POST /walks/{id}/registrations` | Changed: regular and one-off carers (§4.10) |
| `POST /care-requests` | Create a request |
| `GET /care-requests/{id}`, `PATCH /care-requests/{id}` | Read (`CareRequestResponse`), edit while `Open` |
| `POST /care-requests/{id}/cancel` | Cancel a request |
| `POST /care-requests/{id}/stop-series` | Stop the repetition |
| `GET /care-requests?lat&lng&radiusKm&from&to&kind` | Nearby published, open, upcoming requests |
| `GET /me/care-requests?role&when` | My requests (`role = Owner`) or my applications (`role = Carer`); `when` is `Upcoming` or `Past` |
| `POST /care-requests/{id}/applications { message }` | Apply |
| `GET /care-requests/{id}/applications` | Ranked candidates (`CandidateResponse`) |
| `POST /care-requests/{id}/applications/{applicationId}/accept` and `/decline` | Accept, decline |
| `DELETE /care-requests/{id}/applications/{applicationId}` | Withdraw one's application |
| `GET /cares/{id}` | Read a care |
| `POST /cares/{id}/cancel { reason }` | Cancel a care |
| `GET /cares/{id}/journal` (cursor) | Care journal (linked souvenirs) |
| `GET /me/cares?role&when` | My cares, as owner or as carer |
| `POST /care-requests/{id}/reviews { rating, text }` | Leave a review |
| `GET /users/{id}/reviews` (cursor) | Published reviews received |

### Lot 5 — Discussions

| Method and path | Purpose |
| --- | --- |
| `GET /me/conversations?filter=All\|Walks\|Direct\|Care` (cursor) | Inbox (`ConversationSummaryResponse`) |
| `GET /me/conversations/unread-count` | Unread counts (`UnreadCountResponse`) |
| `POST /conversations/direct { userId, text }` | Open or resume a direct conversation, with a first message |
| `GET /conversations/{id}` | Read a conversation (`ConversationResponse`) |
| `GET /conversations/{id}/messages?before&limit` | Messages (`MessagePageResponse`, §1) |
| `POST /conversations/{id}/messages` | Write |
| `POST /conversations/{id}/read` | Mark as read |
| `GET /walks/{id}/messages`, `POST /walks/{id}/messages` | Unchanged for the client; delegated to the walk's conversation |

### Lot 6 — Unified map

| Method and path | Purpose |
| --- | --- |
| `POST /organizations`, `PATCH /organizations/{id}` | V1 + `kind`, `latitude`, `longitude`, `addressLabel`, `phone`, `website`, `publicEmail`. `PATCH` refuses a different `name` or `kind` once the organization was approved (§4.14) |
| `GET /organizations/{id}` | Showcase page (`OrganizationDetailResponse`) |
| `POST /organizations/{id}/photos { photoId }`, `DELETE /organizations/{id}/photos/{photoId}` | Page photos (manager) |
| `GET /places?lat&lng&radiusKm&kinds&size&careKinds&limit` | Pins other than walks (`PlaceResponse`) |
| `GET /search?q&lat&lng&limit` | Organizations and members that match a text (`SearchResponse`, §4.17) |

### Validation of organizations and change requests (§4.14, ADR 0078)

| Method and path | Purpose | Built |
| --- | --- | --- |
| `POST /admin/organizations/{id}/approve { name, kind }` | Approve the values read (body added to V1) | With the lock |
| `POST /admin/organizations/{id}/reject { reason, expectedStatus }` | Refuse, or withdraw the approval, if the status is still the one read (body added to V1) | With the administration |
| `GET /admin/organizations?status&limit`, `GET /admin/organizations/{id}` | V1 list with more fields; `status` is an `AdminOrganizationFilter` (§2), still `Pending` by default; `Pending` from the oldest sending to the newest, every other value from the last event to the oldest (§4.14); one organization with its photos, reason and change requests (new) | With the administration |
| `POST /organizations/{id}/change-requests { name?, kind? }` | File a change request (201 `OrganizationChangeRequestResponse`) | With the change requests |
| `DELETE /organizations/{id}/change-requests/{requestId}` | Withdraw the waiting request (204) | With the change requests |
| `POST /organizations/{id}/resubmit` | Ask for a new validation (200 `OrganizationDetailResponse`) | With the administration |
| `GET /admin/organization-change-requests?status&limit`, `GET /admin/organization-change-requests/{id}` | Change requests, oldest first; one request with the earlier ones; `status` is an `OrganizationChangeRequestStatus`, `Pending` by default | With the administration |
| `POST /admin/organization-change-requests/{id}/accept`, `POST /admin/organization-change-requests/{id}/decline { reason }` | Decide | With the administration |

### Lot 7 — Finishing

No new endpoint. The demo data set (`/dev/demo-data`, V1 §5) covers every kind of pin, feed card and conversation, every care state, every friendship state, suggestions, and souvenirs with both audiences; deleting it leaves no row and no file.

### Calendar feed (§4.18)

| Method and path | Purpose |
| --- | --- |
| `GET /calendar-feed`, `POST /calendar-feed`, `POST /calendar-feed/reset`, `DELETE /calendar-feed` | Read, turn on, replace the secret of, turn off one's calendar feed (`CalendarFeedResponse`) |
| `GET /calendar/{token}.ics` | The iCalendar feed itself, for calendar apps (no access token; the secret is the address) |

## 6. Architecture

Unchanged: V1 §6. Added:

### API (`api/`)

- New folders under `Features/`: `Friends`, `Souvenirs`, `Feed`, `Care`, `Conversations`, `Places`.
- Mandatory paths: `BlockQueries` (blocking), `FriendQueries` (friendship and audience), `DogAccess` (rights matrix), `ContactRules` (who can write to whom), the `IReportableContent` registry (reports).
- Scheduled jobs added to `BackgroundJobsService`: purge of drafts and of removed files, `CareJob` (end of cares, next occurrence, reminder, expiry of requests, publication of reviews at the deadline). Same guarantee as V1: a one-off effect is never applied twice after a restart (ADR 0019).
- Photo storage: local `IPhotoStorage` in development and tests, S3-compatible in production (ADR 0043, 0046).
- One EF Core migration per API task, named in the plan.

### Mobile (`mobile/`)

- Four tabs, files `index` (Carte), `feed` (Fil), `inbox` (Discussions), `profile` (Profil), in the Expo Router sort order checked by `navigation-order.test.ts` (ADR 0026), and a create button « + », which is not a route: it opens the « Créer » sheet (ADR 0058). The Agenda is a screen above the tabs (`agenda`), opened by a calendar button (ADR 0058). The bar is drawn by the app on both platforms (ADR 0068). « Fil de balade » becomes « Discussion de la balade ».
- Texts in `src/strings/fr.ts`, one block per feature; every new error code has a French message.
- An area, and the zone of an approximate place, always come from the API; the position sent is never displayed as such. The circle is drawn only on the member's own « Ma zone » screen; other members' carers and requests are single markers (§4.2).

## 7. Autonomous choices

These points were not settled by the project owner. They are easy to change until the pilot starts.

### 7.1 Open questions of the plan: default retained

Questions 1, 2, 3, 5 and 24 are settled by the project owner and written here as rules (§4.13, §4.9, §1, §4.7, §4.14).

| No. | Subject | Value retained |
| --- | --- | --- |
| 4 | Gallery | Derived from souvenirs; avatar separate (§4.1) |
| 6 | Souvenir without a photo | No: 1 to 6 photos, optional text of 1,000 characters |
| 7 | Who tags a dog | Owners, regular carers, one-off carer during the care and 24 h after; an owner removes a tag |
| 8 | Feed radius, buddies | 15 km, configurable; buddy with no date limit; friends at any distance |
| 9 | Area | Cell of about 2 km; label suggested by the phone's reverse geocoding, editable |
| 10 | Care requests on the map | Yes, `CareRequest` pin, included in « Tout » |
| 11 | One-off carer window | Registration for walks that start during the care; tagging during and 24 h after; cancellation = carer's upcoming registrations cancelled |
| 12 | Carer links and the 20 dogs | Outside the cap of 20; separate cap of 30 |
| 13 | Review format | 1 to 5, text of 10 to 500, both ways, one per request, double blind within 14 days |
| 14 | Content of a suspended account | Souvenirs, comments, reviews and map presence are hidden, then shown again on reinstatement. Care requests and upcoming cares are cancelled and not restored (§4.16) |
| 15 | Files of removed content | Hidden at once; files erased on closing, at the latest 90 days later; text copy kept. To be validated by the lawyer |
| 16 | "Active recently" | Shown by default, to within 7 days, can be hidden |
| 17 | Kennels and professionals | Typed organization, validated by hand; exact address public |
| 18 | Categories 1 and 2 | Optional field on the dog, leash and muzzle reminder; wording to be validated by the lawyer |
| 19 | Administration screen | Moderation screen in the app, administrators only; no web version. Screens for the organizations too, in the app (§4.14, ADR 0078, ADR 0080) |
| 20 | Identity verification | V3 |
| 21 | Request for a dog with several owners | The creator chooses the carer; the other owners see request and care and can cancel them |
| 22 | Photos in messages | Not in V2 |
| 23 | Panel and List views | Kept; the List shows all filtered kinds, by distance |
| 25 | Friend list | Visible to friends only; count public; no setting in V2 |
| 26 | Friend request limits | 300 characters; 30 sent pending, ignored included; no expiry; crossing requests = acceptance |
| 27 | Conversation after removing a friend | Reading kept; sending closed unless a walk or care is shared |
| 28 | Friend suggestions | Walk buddies then friends of friends; sorted by walks together then mutual friends; 20 by default; no hiding |
| 29 | Walk first for a friend | No: only for a candidate who is neither a friend nor a walk buddy |

### 7.2 Drafting choices

These points were missing from the plan or ambiguous in it; here is the reading retained.

| Subject | Choice | Why |
| --- | --- | --- |
| `InterestTag` list | Twelve values (§2) | The plan requires a list identical to the specification without giving it |
| Usual days | .NET `DayOfWeek`, serialized by name | Standard enumeration, no type to invent |
| Pagination | Opaque cursor `{ items, next }` for new lists; messages keep the V1 contract (`before` = id, `hasMore`) | The walk-discussion client works unchanged for conversations |
| Default limits | Feed 20/50, a human's buddies 20/50, a dog's 6/20, map 200 | Short screens; the plan only fixes suggestions and the map |
| Sent friend requests | `direction=Sent` includes ignored requests; only `Received` excludes them | Task 67 says "excluding ignored requests" for both directions, but also that the sender always sees their request as "sent" (indistinguishability) |
| Friend action with a block | Send: apparent success, ignored row, no friendship even with a crossing request; accept: 404 `friend.not_found` | The blocker cannot see the blocked profile, so cannot be misled; the blocked person cannot guess anything |
| Accepting an ignored request | Allowed to the addressee | They can already do it through a crossing request; same effect |
| Removed request message | Field `Friendship.messageRemovedAt`; the request stays, without its message | Removal must not create or destroy a relationship |
| `DogSummaryResponse` | `{ id, name, photoUrl, size, legalCategory }` | Task 41 uses it although it does not exist; the category drives the muzzle reminder |
| Commune on a "new dog" card | Field `FeedItemResponse.areaLabel` | Task 46 wants the commune without providing a field |
| "New walk" card of a hidden organizer | Excluded | "Hidden content excluded from every card"; walk search keeps the V1 rule |
| Inviting an already linked human | Checked at acceptance; `dog.already_member` replaces `dog.already_owner`, whatever the role | An invitation is an anonymous link: the invitee is only known at acceptance |
| Removing an unlinked human | 404 `dog.member_not_found` | Code missing from the plan |
| One-off carer in `GET /me/dogs` | Absent; their dogs are in `GET /me/cares` | `DogMyRole` has only three values |
| `myDogsRegistrations` | Every linked dog, whatever the role | A carer must see « Déjà inscrit par {prénom} » |
| Preferences of dog notifications | `dog_registered_by_carer`: `care`; `dog_primary_changed`, `dog_deleted`: always sent | The plan does not set them; the last two are rare and change the person's rights |
| `care_starting` | Preference `reminders` | It is a reminder, like the walk reminder |
| `CareStatus` values | `Scheduled`, `Completed`, `Cancelled`; « En cours » computed | Task 50 gives the field without values |
| `CareRequest` targeted or published | At least one of the two | "Targeted and/or published" |
| Walk request | `place = OwnerHome` enforced | "For a walk: start from the owner's home" |
| Repeating request | Lasts less than 7 days | Two occurrences must not overlap |
| Cancelling a request | Creator or owner of one of the dogs, `Open` or `Confirmed` | Question 21 |
| Expiry | An `Open` request unfilled at its start becomes `Expired` | The status exists without a rule |
| Stopping a series | `seriesStoppedAt`; creator, owner or carer | The plan gives the endpoint without the field |
| Added care codes | `care.not_found`, `care.application_not_pending`, `care.not_cancellable`, `care.not_in_series` | Cases without a code in task 50 or 51 |
| Review codes | `review.forbidden` (403 without a code in task 52), `review.not_open` (review too early) | Cases without a code |
| Linking a souvenir | Walk or care, not both; care linked by a party whatever its status | "Optional linked walk or care" |
| "Friends only" audience and dogs | Visible to the humans of all roles of the tagged dogs | They are told through `dog_tagged` |
| Grouped paws | At most one notification per hour; later paws counted in the next one | Simplest reading of task 45 without a queue |
| Removed comments | Absent, like hidden comments | Only messages keep a "removed" trace in the conversation |
| Content report | Exclusive of V1 targets; any `ReportType` accepted | Avoids two authors for one report |
| Organization photo | Reportable kind `Photo` | Task 58 adds it without a new kind |
| Removed care request | Hidden and cancelled if `Open`; restoring does not reopen it | A removed request must not receive applications |
| Restoring after erasure | 409 `report.content_purged` | Question 15 erases the files; restoring becomes impossible |
| Content deleted by its author | Erased at once, files included; only the text copy remains | Right to erasure; the retention of question 15 only concerns removed content |
| `content_removed` | No link | Removed content no longer opens |
| `message_posted` link | `uzu://conversations/{id}` for every conversation; for a walk conversation it redirects to `walks/[id]/messages` | A single opening route in the Discussions tab |
| Request message in the conversation | Placed at acceptance time | Messages stay in increasing order even if the conversation existed |
| Profile of a suspended account | Visible as in V1; its V2 contents hidden | Question 14 talks about contents |
| Applications of a suspended carer | `Withdrawn`, without notification | They can no longer write; their applications must not be accepted |
| Request of a deleted creator | Kept without creator, like a walk (ADR 0023) | Reviews written by the other party stay attached to it |
| Care conversation of a deleted application | Kept, `careApplicationId` null | Messages are kept without author (V1) |
| Zone radius | Half the cell diagonal | The zone always contains the true position |
| Clearing the area | Sets `showOnMap` back to false | No carer on the map without an area |
| `GET /me/carer-profile` without a profile | Empty profile (`isAvailable` false), no error | Avoids one more code |
| Default point | `Map:DefaultLatitude`, `Map:DefaultLongitude`, Seppois-le-Haut | The feed and the map need it on the API side |
| Removal and cancellation reasons | 3 to 500 characters; 500 at most | Bounds missing from the plan |

### 7.3 Still to confirm

- ADRs 0046 to 0056 were accepted on 23/12/2026; no review of this specification itself by the project owner is recorded.
- [ADR 0078](adr/0078-name-and-kind-of-an-approved-organization.md) is « Proposed »: the rule and the seven answers of the project owner are final, but the data model and the technical choices, the rules marked "default" and the points "Still to settle" of §4.14 wait for the owner. Its screens were validated on 28/12/2026 ([ADR 0080](adr/0080-organization-screens-validated-on-28-december-2026.md)).
- The new notification texts, except those given by the plan (`content_removed`, `friend_request`, `friend_accepted`) and those of the organizations drawn in the mock-ups (§4.15), are proposals.
- The legal points of the [V2 scope](scope-v2.md) (care, dog categories, reviews, retention, location) may change rules in this document.
