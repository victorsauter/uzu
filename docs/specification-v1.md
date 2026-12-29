# Uzu — V1 technical specification

**Version:** 0.3 · 20/11/2026

This document turns the [V1 scope](scope-v1.md) into a data model, rules and endpoints. It is the contract between the API and the mobile app. Code identifiers are in English; displayed texts are in French.

**V2 overrides parts of this document.** The [V2 specification](specification-v2.md) complements this one; where it rewrites a rule, V2 applies. The V1 text below is kept as it was written.

| V1 section | What V2 changes | V2 section |
| --- | --- | --- |
| §1 (photos), §7 (photos on the server's disk) | S3 storage in production | §1 |
| §2 | New and changed enumerations, `DogMemberRole` and `ReportType` among them | §2 |
| §3 | Changed fields of the V1 entities; messages belong to a conversation, no longer to a walk | §3.1, §3.3 |
| §4.1 | Humans; then dogs: primary owner, co-owners and regular carers instead of equal owners, removal of a human, hand-over, end of some invitations (ADR 0072), codes `dog.has_other_owners` and `dog.already_owner` removed | §4.5, §4.9, §1.1 |
| §4.3 | Who may register a dog: carers too, no longer its owners only | §4.10 |
| §4.4 | Messages; the table of notifications | §4.13, §4.15 |
| §4.6 | Completed: kind, contact details, exact point and photos of an organization; name and kind locked once approved, then changed through a request (ADR 0078) | §4.14 |
| §4.7 | Blocking hides both ways; reports may target content; a suspension also hides content; approving and rejecting an organization (ADR 0078) | §4.4, §4.3, §4.16, §4.14 |
| §4.8 | Completed: what a deletion does to V2 data, to shared dogs and to the contact details of a closed organization | §4.16 |
| §5 | Changed endpoints: dogs, invitations, registrations, reports, organizations, preferences | §5 |
| §7 (administration without a screen) | Screens in the app for the reports and for the organizations (ADR 0049, 0078, 0080) | §4.3, §4.14 |

Two points of §1 were changed by later ADRs instead: `Demo` is a third environment where the test login and the demonstration data are allowed (ADR 0043), and photo files are cached for one year instead of one day (ADR 0064).

The choices made here without explicit validation are listed at the end, in the section "Choices made autonomously". The exact shape of the responses (fields, types, status codes) is the one in [`api/openapi.json`](../api/openapi.json), which is authoritative; this document gives the rules.

Version 0.2 carries over the decisions of the V1 review (ADR 0031 to 0037). The project owner accepted these ADRs on 23/12/2026.

Version 0.3 allows a dog to be linked to several humans (ADR 0042, accepted on the same day): `Dog.ownerId` goes away in favor of `DogMember` links, with invitation by link. The sections affected are the model (§3), the rules for dogs (§4.1), registrations (§4.3), notifications (§4.4), blocking (§4.7), account deletion (§4.8) and the lot 1 endpoints (§5).

## 1. API conventions

- **Base:** `/api/v1`. JSON in camelCase. Enumerations are serialized as strings and accepted only by their name, never by their integer value.
- **Identifiers:** GUID. **Dates:** ISO 8601; in output in UTC, in input with a mandatory explicit offset (`Z` or `±hh:mm`).
- **Authentication:** `Bearer` access token (JWT, 15 minutes) and refresh token (30 days, renewed on every use, stored hashed). Everything requires authentication, except `/auth/*`, `/health`, `/dev/demo-data` (development only, ADR 0027) and the photo files.
- **Refresh token:** a replaced token is still accepted for 60 seconds and then gives a new session of the same family; after that, presenting it again revokes the token family issued from the same login, not all of the person's sessions. Logout revokes the family (ADR 0035).
- **Errors:** `application/problem+json` (RFC 9457), with a stable `code` extension, for example `walk.full`. Validation errors list the faulty fields.
- **Photos:** `photoUrl` is a path relative to the server origin (`/photos/...`), served without authentication under a random name; see ADR 0010. Only JPEG, PNG and WebP are accepted (HEIC is refused). The server re-encodes the image and removes all metadata from it, including the GPS position; it refuses more than 25 megapixels and reduces the long side to 2,048 pixels. The file is served with a private cache of one day (ADR 0032).
- **Lists:** `limit` parameter (50 by default, 100 at most). The message thread is paginated with `before`.
- **Suspended account:** every write returns 403 with the code `account.suspended`, except `DELETE /me` (ADR 0036).
- **Limits (ADR 0031):**
  - rate limiting answers 429 `rate_limit.exceeded` with a `Retry-After` header;
  - a request body is 256 KB at most, photos excluded; beyond that, 413 `request.too_large`;
  - a device token must have the form of an Expo token;
  - an account keeps ten devices at most: registering an eleventh replaces the oldest one.
- **Environments (ADR 0031):** the test login and the demonstration data are allowed only in `Development` and `Testing`. Any other environment name is treated as production, where a test account is never an administrator.

## 2. Enumerations

| Enumeration | Values | Label (French UI) |
| --- | --- | --- |
| `DogSize` | `Small`, `Medium`, `Large` | Petit, Moyen, Grand |
| `Sociability` | `Easygoing`, `Selective`, `Reserved` | À l'aise, Sélectif, Réservé |
| `Reactivity` | `None`, `Mild`, `Strong` | Aucune, Légère, Marquée |
| `LeashHabit` | `OnLeash`, `LongLine`, `OffLeash` | En laisse, En longe, En liberté |
| `LeashRule` | `LeashRequired`, `OffLeashAllowed` | Laisse obligatoire, Liberté possible |
| `WalkAccess` | `Open`, `Approval` | Ouverte, Sur approbation |
| `WalkStatus` | `Scheduled`, `Cancelled` | Prévue, Annulée |
| `RegistrationStatus` | `Pending`, `Accepted`, `Declined`, `Cancelled` | En attente, Acceptée, Refusée, Annulée |
| `OrganizationStatus` | `Pending`, `Approved`, `Rejected`, `Closed` | En attente, Validée, Refusée, Fermée |
| `DogMemberRole` | `Owner` | Propriétaire |
| `MembershipRole` | `Owner`, `Educator`, `Member` | Responsable, Éducateur, Membre |
| `MembershipStatus` | `Pending`, `Accepted`, `Declined` | En attente, Accepté, Refusé |
| `ReportType` | `IncidentNoInjury`, `Altercation`, `BiteOrInjury`, `HumanBehavior` | Incident sans blessure, Altercation, Morsure ou blessure, Comportement d'un humain |
| `ReportStatus` | `Open`, `Reviewed`, `Closed` | Ouvert, Examiné, Clos |
| `UserStatus` | `Active`, `Suspended` | Actif, Suspendu |

## 3. Data model

| Entity | Lot | Fields |
| --- | --- | --- |
| `User` | 1 | `id`, `provider` (`Apple`, `Google`, `Dev`), `providerSubject`, `email` (private, optional), `displayName`, `bio`, `photoUrl`, `status`, `createdAt` |
| `RefreshToken` | 1 | `id`, `userId`, `familyId`, `tokenHash`, `expiresAt`, `revokedAt`, `replacedAt` |
| `Dog` | 1 | `id`, `name`, `photoUrl`, `size`, `birthDate` (optional), `breed` (optional), `sociability`, `reactivity`, `leashHabit`, `description`, `createdAt` |
| `DogMember` | 1 | `dogId`, `userId`, `role` (`DogMemberRole`), `createdAt`; unique key (`dogId`, `userId`); deleted with the dog or with the user |
| `DogInvitation` | 1 | `id`, `dogId`, `createdById` (null if account deleted), `role`, `tokenHash`, `expiresAt`, `usedAt`, `usedById` (null if account deleted), `revokedAt`, `createdAt`; deleted with the dog |
| `Walk` | 2 | `id`, `organizerId`, `title`, `description`, `startsAt`, `durationMinutes`, `location` (geographic point), `locationLabel`, `maxDogs`, `allowedSizes` (at least one), `leashRule`, `rules`, `access`, `status`, `organizationId` (lot 4), `seriesId` (lot 3), `reminderSentAt` (internal, not exposed), `createdAt` |
| `Registration` | 2 | `id`, `walkId`, `dogId`, `userId`, `status`, `createdAt` |
| `WalkSeries` | 3 | `id`, `organizerId`, `timeZone` (`Europe/Paris`), `active`, `createdAt` |
| `Message` | 3 | `id`, `walkId`, `authorId` (null if account deleted), `text` (1,000 characters at most), `createdAt` |
| `Device` | 3 | `id`, `userId`, `expoPushToken`, `platform`, `updatedAt` |
| `NotificationPreferences` | 3 | `userId`, `registrations`, `walkChanges`, `messages`, `reminders` (booleans, true by default) |
| `Organization` | 4 | `id`, `name`, `description`, `city`, `status`, `createdById`, `createdAt` |
| `Membership` | 4 | `id`, `organizationId`, `userId`, `role`, `status`, `createdAt` |
| `Block` | 4 | `id`, `blockerId`, `blockedId`, `createdAt` |
| `Report` | 4 | `id`, `reporterId` (null if account deleted), `targetUserId`, `targetDogId`, `walkId` (all optional, at least one target), `type`, `facts`, `status`, `adminNote`, `createdAt` |

`MeResponse` (the response of `GET /me`) also contains `email` and `isAdmin`, visible only to the person themselves. `DogResponse` replaces `ownerId` with `members`: the list of `{ user: UserSummaryResponse, role }`, from the oldest link to the most recent. `ReportDogResponse` (administration) likewise replaces `ownerId` with `members`. `RefreshToken.familyId` is explained by ADR 0035 and `Walk.reminderSentAt` by the reminder rule (§4.4).

## 4. Business rules

### 4.1 Profiles

- A user edits only their own profile and the dogs they own.
- A user's public profile shows `displayName`, `bio`, `photoUrl` and their dogs, that is, those they own, each with its humans. The e-mail is never exposed to others; `GET /me` returns it to the person themselves, with `isAdmin`.
- A dog is linked to one or more humans by `DogMember` links (ADR 0042). The creator of a dog becomes its owner. In V1.x, the only role is `Owner` ("Propriétaire"). The roles `Trusted` ("Personne de confiance") and `Educator` ("Éducateur") are planned for phase 2 and are not yet accepted by the API.
- The owners of a dog all have the same rights: edit the dog, change its photo, register it for a walk, invite another human. There is no "main" owner. `GET /me/dogs` returns the dogs the user owns.
- A human has 20 dogs at most, shared dogs included: the cap is counted on their links, both when creating a dog and when accepting an invitation. Beyond that, `dog.limit_reached` (ADR 0037, 0042).
- Deleting a dog is reserved to its last owner; it cancels its upcoming registrations (whichever human made them) and deletes its photo. As long as another owner remains, one can only stop taking care of the dog (see below).
- A dog's size cannot change while it is registered (`Pending` or `Accepted`) for an upcoming walk that does not allow the new size: code `dog.size_in_use`.

**Inviting a human.** An owner creates an invitation for a dog and a role (`Owner` only in V1.x).

- The invitation takes the form of a link `uzu://invitation/{token}` that the owner shares however they like. The token is random; the server keeps only its fingerprint, and returns it only at creation.
- It is single-use and expires 7 days after its creation. An owner can revoke it before then.
- The invited person must be logged in and accept: accepting creates their link with the dog. Opening the link gives no right; viewing only shows the dog, the inviter and the proposed role.
- An invitation remains valid if its author stops taking care of the dog or deletes their account: it belongs to the dog.

| Rule | Error code |
| --- | --- |
| The token matches an existing, non-revoked invitation | 404 `invitation.not_found` |
| The invitation has not already been used | 409 `invitation.already_used` |
| The invitation has not expired | 410 `invitation.expired` |
| The user is not already an owner of the dog | 409 `dog.already_owner` |
| The user has fewer than 20 dogs | 409 `dog.limit_reached` |

The rules are checked in this order on acceptance; viewing checks only the first three. Creating or revoking an invitation is reserved to the owners of the dog (otherwise 403 `dog.forbidden`, 404 if the dog does not exist), and a role other than `Owner` is refused as a validation error on the `role` field.

Implementation details: the token is 256 random bits, encoded in base64url without padding (43 characters); the server keeps its SHA-256 fingerprint. A malformed token answers like an unknown token (`invitation.not_found`). Revoking is idempotent; revoking an invitation that was already accepted answers 409 `invitation.already_used`, and an invitation unknown to this dog answers 404 `invitation.not_found`. Viewing and accepting by token follow the rate limit of sensitive writes, even viewing, which is a read (ADR 0031, 0042).

**Stopping taking care of a dog.** An owner deletes their own link with the dog, provided at least one other owner remains; otherwise 409 `dog.last_owner` (they can then only delete the dog). Deleting the dog while another owner remains is refused: 409 `dog.has_other_owners`. An owner cannot remove another owner (open question, ADR 0042). Leaving a dog does not touch the registrations already made: they stay with the human who created them. Someone who is not an owner of the dog receives 403 `dog.forbidden`.

### 4.2 Walks

- Only the organizer edits or cancels a walk, and only before it starts.
- The title is 3 to 80 characters long, leading and trailing spaces excluded.
- A walk starts one year at most after its creation or modification. *Rule added by the review, to be confirmed by the project owner.*
- `maxDogs` cannot go below the number of dogs already accepted: code `walk.capacity_below_registered`.
- Cancelling a walk sets it to `Cancelled` and notifies those registered.
- The search returns upcoming `Scheduled` walks, within a radius around a point, filterable by period and by allowed size. For each one it gives the distance, the number of places taken and whether it is professional.
- The exact meeting point is visible to everyone.
- Removing an allowed size that an accepted dog has is refused: code `walk.size_in_use`.

### 4.3 Registrations

A registration concerns a dog. Several of one's dogs can be registered in one request; it succeeds or fails as a whole. Any owner of the dog can register it; `Registration.userId` is the human who comes with the dog (ADR 0042).

| Rule | Error code |
| --- | --- |
| The walk is `Scheduled`, has not started, and its organization (if there is one) is `Approved` | `walk.not_open` |
| The user is an owner of the dog | 404 |
| The dog's size is allowed | `walk.size_not_allowed` |
| The dog does not already have a `Pending` or `Accepted` registration, whichever human made it | `registration.duplicate` |
| Enough places remain (only `Accepted` registrations count) and the organizer has not blocked the user | `walk.full` |
| Professional walk: the user is an accepted member of the organization | `walk.members_only` |

- `Open` access: the registration is `Accepted` right away. `Approval` access: it is `Pending` until the organizer decides.
- A block by the organizer answers exactly like a full walk (`walk.full`): the blocked person cannot guess it (ADR 0037).
- Acceptance rechecks the organization status, the size, the capacity and the membership.
- On an `Approval` walk that is already full, a new request is refused with `walk.full`.
- The organizer can register their own dogs; they are accepted automatically and count toward the capacity.
- A dog already registered by another owner cannot be registered a second time (`registration.duplicate`); the client displays "Déjà inscrit par {prénom}".
- The author of the registration or any owner of the dog cancels it before the start; the place is freed.
- The organizer can decline or remove a participant; the registration becomes `Declined`.
- A walk's page shows the `Accepted` dogs with their profile and the human who comes with them. `Pending` registrations are visible only to the organizer, to their author and to the owners of the dog.
- A walk's page (`WalkDetailResponse`) gives each person, in addition to `myRegistrations` (their own registrations, any status), `myDogsRegistrations`: the `Pending` and `Accepted` registrations of the dogs they own, whichever human made them, from the oldest to the most recent. Each item is `{ id, dogId, status, registeredBy }`, where `registeredBy` is the human of the registration (`UserSummaryResponse`). This is what makes it possible to display "Déjà inscrit par {prénom}" and to cancel the registration (`DELETE /walks/{id}/registrations/{id}`).
- Blocking, notifications and the message thread target the human of the registration (`Registration.userId`), never the dog nor its other owners. Accepted consequence: if an organizer has blocked Camille, Victor can still register Noux, their shared dog.

### 4.4 Walk thread and notifications

- Only the organizer and the humans of `Accepted` registrations (those who come with a dog) read and write in the thread. Another owner of the dog has no access to it.
- Notifications are sent by the Expo service, behind an interface. Each type respects the recipient's preferences.

| Event | Recipients | Preference |
| --- | --- | --- |
| New registration or request | Organizer | `registrations` |
| Registration accepted or declined | Author of the registration | `registrations` |
| Registration cancelled by another owner of the dog (`registration_cancelled_by_owner`) | Author of the registration | `registrations` |
| Walk modified or cancelled | `Accepted` and `Pending` registered people | `walkChanges` |
| New message | Organizer and `Accepted` registered people, except the author | `messages` |
| Reminder, 2 hours before the start | Organizer and `Accepted` registered people | `reminders` |
| Next walk of a series created | `Accepted` registered people of the previous one | `walkChanges` |
| Report created (`report_created`) | Administrators, except the reporter | None: always sent |
| Membership request received, membership accepted, organization approved | People concerned | `registrations` |

- In this table, "registered people" and "author of the registration" mean the human of the registration (`Registration.userId`); the other owners of the dog are not notified. When an owner cancels a registration made by another human, the author of the registration is notified.
- A reminder is sent once per start time, even if the server restarts: moving a walk after the reminder was sent triggers a new one.
- Notifications are sent on a best-effort basis: a queued notification is lost if the server stops, and a reminder is never sent twice (ADR 0019).
- Writing in the thread of a cancelled walk is refused (`walk.not_open`); reading remains possible.

### 4.5 Recurrence

- A walk created with `repeatWeekly` belongs to a series.
- When a walk of a series starts, the next one is created seven days later at the same local time (`Europe/Paris`, clock changes included). There is never more than one upcoming walk per series.
- Registrations are not carried over; the people registered for the previous walk are notified.
- The organizer can stop the series. Cancelling a walk does not stop the series.
- The next walk takes the local time of the last walk of the series: changing the time of one walk shifts the following ones.

### 4.6 Organizations

- Any user can request the creation of an organization. It is `Pending` until an administrator approves it; its creator is its `Owner`.
- Only an `Approved` organization is visible to other users and can hold walks.
- A user asks to join; an `Owner` or an `Educator` accepts or declines. The `Owner` can appoint a member as `Educator`.
- A professional walk carries an `organizationId`. Only the `Owner` and the `Educator`s of an `Approved` organization create them. It is visible to everyone and marked as professional, but registration is reserved to accepted members.
- The list of members is visible only to the `Owner` and the `Educator`s.
- A user cannot have more than three `Pending` organizations at a time. The sole `Owner` cannot leave their organization.
- A walk whose organization is no longer `Approved` (closed or rejected) is frozen: it remains, with its registrations, but accepts no more (`walk.not_open`); the organizer can cancel it. Its series stops at the next occurrence. A series also stops when its organizer is no longer an owner or an accepted educator of the organization.
- Leaving an organization or being removed from it cancels the person's upcoming registrations for walks of that organization, except those they organize, without notification (ADR 0037).

### 4.7 Blocking, reporting, administration

- Blocking a person prevents them from registering for the walks I organize; the block targets the human, not their dogs: a dog they share can be registered by another of its owners (§4.3). They are not notified and the response is exactly that of a full walk (`walk.full`, §4.3).
- A walk's page and the list of walks indicate `hasBlockedParticipant` when the organizer or an `Accepted` registered person is among the people I have blocked.
- A report targets a person, a dog or a walk. It is visible only to administrators. When it is created, the administrators receive a push notification that gives only the category, never the facts or the people, and the report is logged (ADR 0036). No e-mail is sent.
- Administrators are the accounts whose verified e-mail appears in the `Admin:Emails` configuration (ADR 0020). In development, the test login accepts an e-mail to create an administrator account. They approve or reject organizations, read and sort reports, and suspend or reinstate an account.
- Suspending an account (ADR 0036): stops its series, cancels its upcoming walks while notifying those registered, deletes its devices and cancels its upcoming registrations for other people's walks. Its links with its dogs are kept: the other owners of a shared dog can keep registering it. Reinstating an account only sets its status back to `Active` and restores nothing. A suspended account is not an administrator.

### 4.8 Account deletion

A suspended account can delete its account: this is the only write still allowed to it (ADR 0036).

Deleting one's account:

- cancels its upcoming walks and notifies those registered;
- deletes its link with each of its dogs, and deletes a dog (with its upcoming registrations cancelled and its photo deleted) only if the user was its last owner; a shared dog stays with its other owners;
- deletes its registrations, devices, memberships, blocks and tokens;
- closes (`Closed`) the organizations of which it was the sole `Owner`;
- keeps its messages and its reports, without an author, and the dog invitations it created or accepted, without an author (`createdById` and `usedById` null);
- keeps the walks it organized, without an organizer: `organizer` can therefore be null in the responses (ADR 0023).

After a deletion or a suspension, the still-valid access token stops working immediately: the account is reloaded on every request.

## 5. Endpoints

All under `/api/v1`.

### Lot 1

| Method and path | Purpose |
| --- | --- |
| `POST /auth/apple` | Exchanges an Apple identity token for a session; creates the account on first use |
| `POST /auth/google` | Same with a Google identity token |
| `POST /auth/dev` | Session for a test account; active only if `Auth:AllowDevLogin` is true, and only in `Development` or `Testing` |
| `POST /auth/refresh` | Renews the session |
| `POST /auth/logout` | Revokes the refresh token family |
| `GET /me`, `PATCH /me` | Read and edit one's profile |
| `PUT /me/photo` | Upload one's photo (multipart) |
| `GET /me/dogs`, `POST /dogs` | List the dogs one owns, create a dog (one becomes its owner) |
| `GET /dogs/{id}`, `PATCH /dogs/{id}`, `DELETE /dogs/{id}` | Read a dog with its humans; edit it (any owner); delete it (last owner only, otherwise `dog.has_other_owners`) |
| `DELETE /dogs/{id}/members/me` | Stop taking care of the dog; `dog.last_owner` if one is the last owner |
| `POST /dogs/{id}/invitations` | Create an invitation (body: `role`); returns the token, the link `uzu://invitation/{token}` and `expiresAt`, only once |
| `GET /dogs/{id}/invitations` | Pending invitations of the dog (owners): identifier, role, author, `expiresAt`, without the token |
| `DELETE /dogs/{id}/invitations/{invitationId}` | Revoke a pending invitation |
| `GET /dog-invitations/{token}` | View an invitation: dog, inviter, role, `expiresAt`; `invitation.not_found`, `invitation.already_used` or `invitation.expired` |
| `POST /dog-invitations/{token}/accept` | Accept the invitation while logged in: creates the link and returns the dog; errors from §4.1 |
| `PUT /dogs/{id}/photo` | Upload a dog's photo |
| `GET /users/{id}` | Public profile and the dogs the user owns |
| `GET /health` | Service status |

### Lot 2

| Method and path | Purpose |
| --- | --- |
| `POST /walks` | Create a walk |
| `GET /walks?lat&lng&radiusKm&from&to&size` | Search nearby walks |
| `GET /walks/{id}` | Page, with the participants, my registrations and the active registrations of my dogs (`myDogsRegistrations`, §4.3) |
| `PATCH /walks/{id}`, `POST /walks/{id}/cancel` | Edit, cancel |
| `GET /me/walks?role&when` | My walks: `role` is `Organizer` or `Participant`, `when` is `Upcoming` or `Past` |
| `POST /walks/{id}/registrations` | Register one or more dogs |
| `DELETE /walks/{id}/registrations/{registrationId}` | Cancel a registration (its author or an owner of the dog) |
| `POST /walks/{id}/registrations/{registrationId}/accept` and `/decline` | Organizer's decision |

### Lot 3

| Method and path | Purpose |
| --- | --- |
| `GET /walks/{id}/messages?before&limit`, `POST /walks/{id}/messages` | Read and write in the thread |
| `PUT /me/devices`, `DELETE /me/devices/{token}` | Register or remove a device |
| `GET /me/notification-preferences`, `PUT /me/notification-preferences` | Notification preferences |
| `POST /walks` with `repeatWeekly` | Create a weekly walk |
| `POST /walks/{id}/stop-series` | Stop the series |

### Lot 4

| Method and path | Purpose |
| --- | --- |
| `POST /organizations`, `GET /organizations?query`, `GET /organizations/{id}`, `PATCH /organizations/{id}` | Request, search, read, edit an organization |
| `GET /me/organizations` | My organizations and my role |
| `POST /organizations/{id}/memberships` | Ask to join |
| `GET /organizations/{id}/memberships?limit` | Members and requests |
| `POST /organizations/{id}/memberships/{membershipId}/accept` and `/decline` | Decision on a request |
| `PATCH /organizations/{id}/memberships/{membershipId}` | Change the role |
| `DELETE /organizations/{id}/memberships/{membershipId}` | Leave or remove |
| `POST /blocks`, `GET /me/blocks`, `DELETE /blocks/{userId}` | Block, list, unblock |
| `POST /reports` | Report |
| `GET /admin/organizations?status`, `POST /admin/organizations/{id}/approve` and `/reject` | Approve organizations |
| `GET /admin/reports`, `PATCH /admin/reports/{id}` | Handle reports |
| `POST /admin/users/{id}/suspend` and `/unsuspend` | Suspend an account |
| `DELETE /me` | Delete one's account |

### Development only

Allowed only in `Development` and `Testing`, anonymous (ADR 0027 and 0031).

| Method and path | Purpose |
| --- | --- |
| `POST /dev/demo-data` | Generates the fictional dataset around Seppois-le-Haut |
| `GET /dev/demo-data` | Tells whether the demonstration dataset is present |
| `DELETE /dev/demo-data` | Deletes the demonstration dataset |

The lists (`/me/dogs`, `/walks`, `/me/walks`, `/organizations`, `/me/organizations`, `/me/blocks` and the administration lists) all accept `limit` (§1).

## 6. Architecture

### API (`api/`)

- .NET 10, minimal API, one folder per feature under `src/Uzu.Api/Features/`.
- EF Core with Npgsql and NetTopologySuite; versioned migrations.
- Integration tests against a real PostgreSQL database with PostGIS, started by Testcontainers.
- `docker-compose.yml` for the local database, on a non-standard port.
- The OpenAPI description is generated at build time and versioned in `api/openapi.json`.
- Photo storage, notification sending and e-mail sending behind interfaces, with a local or logging implementation.

### Mobile (`mobile/`)

- Expo, strict TypeScript, file-based navigation.
- API client and types generated from `api/openapi.json`.
- Session kept in the device's secure storage; automatic renewal of the access token.
- Map, notifications, camera and Apple/Google login through Expo or compatible modules.
- A test login button appears only if `EXPO_PUBLIC_DEV_LOGIN` is `true`.
- All displayed texts are in French, grouped in one module.

## 7. Choices made autonomously

These points were not settled in the scope. They are easy to change as long as the pilot has not started.

| Subject | Choice | Why |
| --- | --- | --- |
| Size categories | Petit, Moyen, Grand | The scope asks for at least small and large |
| Sociability and reactivity scales | Three levels each | Enough to filter, without claiming a diagnosis |
| Choice of place | The organizer drops a point on the map and writes a label | Avoids depending on an address search service |
| Reminder | 2 hours before the start | Early enough to get organized, late enough to be useful |
| Test login | `/auth/dev` endpoint, disabled by default | Allows testing without Apple or Google accounts |
| Photos | Files on the server's disk | Hosting is not chosen |
| Report alert | Push notification to administrators, no e-mail (ADR 0036) | No e-mail provider is chosen |
| Administration | `/admin` endpoints, no screen | Sufficient at the scale of a pilot |
| App name | Uzu (display name), Expo slug `uzu` | Decision of the project owner (ADR 0041); the repository and the code are also called Uzu since ADR 0045 (the database, the containers and the configuration variables keep `dogo`) |
| App identifier | `com.victorsauter.uzu` (iOS bundle and Android package), link scheme `uzu://` | Frozen at the first upload to a store (ADR 0039, 0041) |
| Dog invitation | Link `uzu://invitation/{token}`, token kept hashed, single-use, 7 days, revocable, valid even if its author leaves the dog | Decided by the project owner (ADR 0042); form of the link, hashing and survival after the author chosen by the agent |
| Departure of an owner | Their registrations already made for the dog stay | Avoids silently cancelling what a human organized; to be confirmed |
| Registrations of shared dogs on the walk page | List `myDogsRegistrations` next to `myRegistrations`, without changing the latter | The client displays "Déjà inscrit par {prénom}" without cross-checking the participants; `myRegistrations` keeps its meaning (choice of the API agent) |
| Time zone of series | `Europe/Paris` | The pilot is in France |
| Default map center | Seppois-le-Haut, adjustable by configuration | It is the pilot area |
| Demonstration data | Fictional dataset around Seppois-le-Haut, can be enabled in development only (ADR 0027) | Try the app without waiting for real users |

Hosting (server, database, backups) is not chosen: see the [deployment guide](deployment.md).
