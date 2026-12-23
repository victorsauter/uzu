# ADR 0042 — A dog linked to several humans: `DogMember` links, invitation by link, equal rights

- **Status:** Accepted
- **Date:** 20/11/2026
- **Note:** decisions of the project owner; to be confirmed at implementation.
- **Refines:** [ADR 0023](0023-account-deletion.md) (deleting a dog when the account is deleted) and [ADR 0037](0037-frozen-organizations-indistinguishable-block.md) (20-dog cap and locks on dogs).
- **Partly superseded by:** [ADR 0050](0050-dog-roles-three-levels.md) (three levels of rights: primary owner, co-owner, regular carer; decision 2 "equal rights" and the rejected "primary owner" alternative are superseded).
- **Refined by:** [ADR 0072](0072-invitations-revoked-on-removal-and-block-report-exception.md) (decision 3: an unused invitation is revoked when its author is removed from the dog, and a co-owner one when its author hands over the primary role).
- **Refined by:** [ADR 0074](0074-invitations-revoked-when-the-link-to-the-dog-ends.md) (decision 3: an unused invitation is revoked as soon as its author is no longer linked to the dog, leaving by oneself and account deletion included).

## Context

A dog today has a single owner (`Dog.OwnerId`, cascading foreign key; `DogResponse.ownerId`). This does not match real life: Victor has Uzu, his wife Camille has Noux, but both dogs belong to both of them. Victor must be able to take Noux to a walk without Camille, without Noux existing twice on two accounts.

Over time, other roles will attach to the dog: a trusted person, a dog trainer.

V1 is not deployed: there is no production data to carry over.

In the current code, the registration (`Registration`) already carries `DogId` and `UserId` (the human who brings the dog), with a partial unique index (`WalkId`, `DogId`) on the `Pending` and `Accepted` statuses: a dog has only one active registration per walk, whatever the human. Notifications, the message thread and blocking go through `Registration.UserId`, and a block always targets a human, never a dog.

## Decision

1. **Model.** Many-to-many relationship between `User` and `Dog` through a link entity `DogMember` (table `dog_members`: `DogId`, `UserId`, `Role`, `CreatedAt`; unique key (`DogId`, `UserId`)). `Dog.OwnerId` disappears. The role is an enumeration `DogMemberRole`. In V1.x, a single role exists: `Owner` (« Propriétaire », "Owner"). `Trusted` (« Personne de confiance », "Trusted person": registers the dog for walks without being able to edit it) and `Educator` (« Éducateur », "Educator": displayed on the profile, without rights) are a planned evolution (phase 2), not specified in detail; the API does not accept them yet.
2. **Equal rights between owners.** Any owner edits the dog, changes its photo, registers it for a walk and invites another human. There is no "primary" owner.
3. **Invitation.** An owner creates an invitation for a dog and a role (entity `DogInvitation`). It takes the form of a link to share (`uzu://invitation/{jeton}`), single-use, which expires after 7 days. The invited person must accept it, signed in; accepting creates the link. The token is random, only its fingerprint is kept (like the refresh tokens, ADR 0035) and it is returned only at creation. Endpoints: `POST /dogs/{id}/invitations`, `GET /dogs/{id}/invitations`, `DELETE /dogs/{id}/invitations/{invitationId}`, `GET /dog-invitations/{token}`, `POST /dog-invitations/{token}/accept`. Errors: 404 `invitation.not_found`, 409 `invitation.already_used`, 410 `invitation.expired`, 409 `dog.already_owner`, 409 `dog.limit_reached`. An invitation belongs to the dog: it stays valid if its author leaves the dog or deletes their account (`createdById` becomes null).
4. **Leave, delete.** An owner can "stop looking after" the dog (`DELETE /dogs/{id}/members/me`, which deletes their link) if at least one other owner remains; otherwise 409 `dog.last_owner`. Deleting the dog is possible only for the last owner; otherwise 409 `dog.has_other_owners`. An owner cannot remove another owner (open question below). Leaving a dog does not touch the registrations already made.
5. **Account deletion.** It deletes the user's link to each of their dogs. A dog is deleted, with its current effects (upcoming registrations cancelled, photo erased), only if the user was its last owner.
6. **Registration to a walk.** Any owner of the dog can register it; `Registration.UserId` stays the human who comes with the dog. A dog already registered (`Pending` or `Accepted`) by another owner cannot be registered a second time: the duplicate rule is unchanged, and the client displays « Déjà inscrit par {prénom} » ("Already registered by {first name}"). `Pending` registrations become visible to the dog's owners, so that this message is possible. Notifications, the message thread and blocking continue to target the human of the registration. Assumed consequence: if an organizer has blocked Camille, Victor can still register Noux.
7. **Cancelling a registration.** The author of the registration or any owner of the dog can cancel it. When the cancellation comes from another owner, the author of the registration receives a notification (preference `registrations`): they must not come to the walk believing the dog is registered. Decision of the project owner.
8. **20-dog limit.** It is counted per human, shared dogs included, on their `DogMember` links. It applies to the creation of a dog and to the acceptance of an invitation.
9. **API contract.** `DogResponse` replaces `ownerId` with `members`: list of `{ user: UserSummaryResponse, role }`, from the oldest link to the newest. `GET /me/dogs` and the public profile (`GET /users/{id}`) return the dogs the human owns. `ReportDogResponse` (administration) also replaces `ownerId` with `members`, so that the administrator sees all the humans of a reported dog.

**Mobile display.** The dog profile shows:

- a header: the dog's photo with the avatars of its humans attached at the bottom right, its name, its breed, and a line « avec Camille et Victor » ("with Camille and Victor") (or « avec Camille et toi », "with Camille and you");
- then, in this order, « Son caractère » ("Its character"), « Description » and « Ses humains » ("Its humans"): one row per human with avatar, name and role pill, clickable to their profile; for an owner, an « Ajouter un humain » ("Add a human") row at the end of the card, which creates the invitation and opens the link sharing;
- finally the buttons « Modifier » ("Edit") and « Ne plus m'occuper de {nom} » ("Stop looking after {name}") (or « Supprimer » ("Delete") for the last owner).

On a human's profile, the card of a shared dog displays « aussi avec {prénom} » ("also with {first name}") with the small avatar.

**Postponed.** An Instagram-style gallery of the dog's photos (phase 3); the detail of the `Trusted` and `Educator` roles (phase 2).

## Consequences

- **Migration.** `dogs.owner_id` is replaced by the `dog_members` table. Since V1 is not deployed, the migration has no production data to carry over; it does however carry over local databases (see "Implementation notes (API)"). A created dog receives its `Owner` link. The demo data (`DemoDataBuilder`, `DemoDataService`) and the tests that read `OwnerId` are to be adapted.
- **Authorizations.** `FindOwnedDogAsync` checks an `Owner` link instead of `OwnerId`; the registration filter (`RegistrationRules`) does the same; cancelling a registration accepts its author or an owner of the dog.
- **ADR 0037 refined.** The cap of 20 is now counted on the human's links, not on the dogs they created. Creating a dog and accepting an invitation therefore lock the account row so that the cap holds. The lock order stays: account, dogs, then walks. Stopping looking after a dog, deleting it and accepting an invitation lock the dog (`FOR UPDATE`) so that the "at least one owner" invariant holds when two owners leave at the same time.
- **ADR 0023 refined.** Account deletion deletes links, and deletes a dog only if the user was its last owner. Their registrations are deleted as before, including those they made for a shared dog: the other owner can register the dog again. The invitations they created or accepted are detached (`createdById` and `usedById` null) rather than deleted.
- **Block bypassable through a shared dog.** A blocked human cannot register, but another owner of their dog can register it. This is assumed: the block targets a person, not a dog.
- **Suspended account.** Its links are kept, the other owners can continue to register the dog.
- **Specification and contract.** `docs/specification-v1.md` goes to version 0.3; `api/openapi.json` and the mobile client will have to be regenerated at implementation.

## Implementation notes (API)

- **Migration.** The sixth migration (`AddDogMembersAndInvitations`) creates `dog_members` and `dog_invitations`, copies each `dogs.owner_id` into an `Owner` link dated like the dog, then deletes `owner_id`, its index and its foreign key: existing local databases are carried over. The rollback puts back the owner of the oldest link.
- **Token.** 32 bytes from a cryptographic generator, encoded in base64url without padding (43 characters); SHA-256 fingerprint in hexadecimal, unique index. A malformed token answers `invitation.not_found`. Creation response: `{ id, dogId, role, token, link, expiresAt, createdAt }`.
- **Locks.** Accepting takes the account row (`FOR UPDATE`, cap), then the dog's, then the invitation's: deleting a dog locks the dog before its invitations leave in cascade, so the invitation is never locked first. Account deletion locks its dogs, by increasing identifier, right after the account row and before the walks.
- **Rate limiting.** Invitation creation, consultation and acceptance by token count as sensitive writes (ADR 0031); consultation is a read, but it takes a token: the "sensitive" rule no longer looks at the method, only at the endpoint name.
- **Walk card.** `WalkDetailResponse.myDogsRegistrations` lists the `Pending` and `Accepted` registrations of the dogs the user owns, whoever their author: `{ id, dogId, status, registeredBy }`. `myRegistrations` is unchanged. `GET /me/walks?role=Participant` stays based on `Registration.userId`: a dog registered by another owner does not appear there.
- **Notification.** Type `registration_cancelled_by_owner`, preference `registrations`: « Inscription annulée » ("Registration cancelled") / « {nom} a annulé l'inscription de {chien} à « {titre} ». » ("{name} cancelled the registration of {dog} to « {title} ».").
- **Demo data.** Romain Gasser and Laura Petit share Oscar; Laura registers him for "Cani-balade au lever du soleil".

## Implementation notes (mobile)

- **Invitation link before sign-in.** The link `uzu://invitation/{jeton}` is intercepted by `src/app/+native-intent.ts` (Expo Router), at startup as with the app open. The token is kept in memory only (never written to the device, displayed or logged), then the invitation screen opens as soon as the person is signed in. For a new account, the invitation comes right after the profile, before "Ajoute ton premier chien" ("Add your first dog"). The link is used once and is erased at the end of a session; it is lost if the system kills the app during sign-in. This mechanism is distinct from that of notifications, which on the contrary throws away a tap received while signed out so as not to deliver it to another account.

## Open questions

- **Removing another owner.** Today only an owner can remove themselves. Should an owner be allowed to remove another (separation, invitation to the wrong person), and under what protection against an abusive removal?
- **Phase 2 roles.** Exact rights of `Trusted` and `Educator`, who can assign them, display on the profile, and effect on the registration and cap rules.
- **Registrations of a human who leaves.** They are kept when an owner stops looking after the dog; to review if this surprises in use.
- **Invitation limit.** No cap on pending invitations per dog; to add only if abuse appears (the rate limiting of ADR 0031 already applies).

## Rejected alternatives

- **Duplicate the dog on each account.** Noux would exist twice: two profiles to keep up to date, two possible registrations to the same walk for the same animal, and the capacity of a walk counted twice. The rule "one dog, one active registration per walk" would no longer make sense.
- **Primary owner and co-owners with reduced rights.** A "primary" would have to be designated, their departure or the transfer handled, and it would have to be explained why Camille, owner of Noux, would have fewer rights than Victor. This does not match the use case, and reduced rights are what the future `Trusted` role will bring, for real.
- **Simple `coOwnerId` field on the dog.** Limited to two humans, with no room for a role or for a trainer, and to be replaced from phase 2. The join table costs barely more right now.
