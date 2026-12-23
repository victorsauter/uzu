# ADR 0050 — Dog roles: three levels of rights

- **Status:** Accepted
- **Date:** 01/12/2026
- **Note:** decisions of the project owner. The three levels and the rights matrix were confirmed, cell by cell, on 01/12/2026 (question 2 of the [V2 plan](../plan-v2.md)).
- **Partly supersedes:** [ADR 0042](0042-dog-linked-to-several-humans.md): decision 2 ("equal rights between owners") and the rejected alternative "primary owner and co-owners with reduced rights"; also refines its decisions 1, 3, 4, 5 and 6 and answers three of its open questions.
- **Refined by:** [ADR 0072](0072-invitations-revoked-on-removal-and-block-report-exception.md) (points 5, 6 and 8: removing a human or handing over the primary role revokes unused invitations they created).
- **Refined by:** [ADR 0074](0074-invitations-revoked-when-the-link-to-the-dog-ends.md) (points 5, 6 and 8: leaving the dog or deleting one's account also revokes the unused invitations one created).

## Context

ADR 0042 links a dog to several humans through `DogMember` links (`DogId`, `UserId`, `Role`, `CreatedAt`). A single role exists, `Owner`. All owners have the same rights: edit the dog, register it, invite. The ADR explicitly rejected a "primary owner": it would have had to be designated, its departure handled, and it would have been hard to explain why one owner had fewer rights than another. It announced a `Trusted` role (« Personne de confiance », registers the dog without editing it) for a phase 2, without detail. Deleting the dog is reserved to the last owner (`dog.has_other_owners`); nobody can remove another owner.

**History of the decision.** ADR 0042 recorded equal rights on 20/11/2026. Later, in the [open points](../open-questions.md) ("Retirer un autre propriétaire d'un chien"), the owner answered: have a primary owner, always the first to create the dog, then co-owners. That note contradicts decision 2 of ADR 0042. The [V2 scope](../scope-v2.md) and the V2 plan took it over. On 01/12/2026, the owner confirmed three levels and validated the matrix below cell by cell.

V2 also needs the announced role: a relative or a carer who walks the dog every week must be able to register it for a walk and publish a souvenir, without being able to edit it, entrust it to someone else or invite anyone. And a one-off care (ADR 0053) grants rights for a limited time.

## Decision

1. **Three levels.**
   - **Primary owner** (« Propriétaire »): an `Owner` link with `IsPrimary = true`. It is the dog's creator. One per dog.
   - **Co-owner** (« Copropriétaire »): an `Owner` link with `IsPrimary = false`.
   - **Regular carer** (« Gardien régulier »): a link with role `Carer`, which replaces `Trusted`. A lasting link, by invitation.
   The one-off carer of a care in progress (« Garde en cours ») has no link: their rights are computed from the care (point 7, ADR 0053). `Educator` stays postponed.
2. **Rights matrix.** Validated cell by cell by the owner; reproduced identically in the V2 specification and the API README.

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

3. **A single decision point.** `DogAccess` (`Features/Dogs/DogAccess.cs`) has one method per row: `CanEdit`, `CanRegisterAsync(dog, user, walkStartsAt)`, `CanTagAsync(dog, user, at)`, `CanCreateCareRequest`, `CanManageCarers`, `CanInviteOwner`, `CanRemoveOwner`, `CanDelete`, `CanHandOverPrimary`. `FindOwnedDogAsync`, registrations, souvenirs and cares go through it. A data-driven test checks each cell for each level (`DogRightsMatrixTests`).
4. **Error codes.** A carer attempting a reserved action receives 403 `dog.forbidden`, with one exception: creating a care or walk request answers 403 `care.forbidden` (ADR 0053). A co-owner attempting an action reserved to the primary owner receives 403 `dog.not_primary_owner`.
5. **The primary owner.**
   - The dog's creator is primary. The migration marks as primary the oldest `Owner` link of each dog.
   - **Hand over**: `POST /dogs/{id}/primary-owner { userId }`. The target must be a co-owner, otherwise 409 `dog.target_not_owner`. The target becomes primary, the former primary becomes co-owner, the target receives `dog_primary_changed`.
   - **Leave**: when the primary owner leaves the dog (`DELETE /dogs/{id}/members/me`), the role passes to the oldest co-owner (oldest link), who receives `dog_primary_changed`. If they are the only owner: 409 `dog.last_owner`, as in V1. They must then delete the dog.
   - **Delete their account**: same hand-over to the oldest co-owner. If there is no co-owner, the dog is deleted (V1 effects: upcoming registrations cancelled, photo erased); its carer links go with it and its carers receive `dog_deleted`.
6. **Remove, delete, leave.**
   - The primary owner removes a co-owner: `DELETE /dogs/{id}/members/{userId}`. Removing themselves through this route: 409 `dog.cannot_remove_primary`.
   - The primary owner and co-owners remove a carer through the same route.
   - `DELETE /dogs/{id}` is reserved to the primary owner, even if co-owners remain. The dog's other humans receive `dog_deleted`. The code `dog.has_other_owners` disappears in favor of `dog.not_primary_owner`.
   - A co-owner or a carer leaves on their own at any time (`DELETE /dogs/{id}/members/me`).
7. **One-off carer.** During a care (ADR 0053), the chosen carer has the rights of the right-hand column, within a window: they register the dog only for a walk that starts between the start and the end of the care, and tag it in a souvenir during the care and for 24 h after. No rights before, after, or on a cancelled care. `DogAccess` reads the care; no link is created.
8. **Invitations.** Still by link `uzu://invitation/{token}` (ADR 0042, decision 3). Inviting a co-owner (role `Owner`): primary owner only. Inviting a carer (role `Carer`): primary owner or co-owner. Listing and revoking follow the same matrix: only the primary owner revokes a co-owner invitation; the primary owner and co-owners list and revoke carer invitations. At most 10 pending invitations per dog, all roles combined: 409 `invitation.limit_reached`. Accepting an invitation while already linked to the dog, whatever the role: 409 `dog.already_member`, which replaces `dog.already_owner`.
9. **Caps.** The 20 dogs per human count `Owner` links only (ADR 0037, 0042). `Carer` links have their own cap: 30 per human, otherwise 409 `dog.carer_limit_reached`.
10. **Registration by a carer.** `Registration.BroughtAs` says in which capacity the dog comes: `Owner`, `RegularCarer` or `OneOffCarer`. `ParticipantResponse.broughtAs` exposes it (« Oslo y va avec Thomas · En garde »). A registration by a carer notifies the owners (`dog_registered_by_carer`). V1 rules apply unchanged: duplicate, size, places, block on the registration's human (ADR 0037). Cancelling a registration stays allowed to its author and to any owner, primary or co-owner (ADR 0042, decision 7).
11. **Contract.** `DogResponse.members[]` gains `isPrimary`; `DogResponse.myRole` ∈ `PrimaryOwner`, `CoOwner`, `Carer` (enum `DogMyRole`), null when the person is not linked. `GET /me/dogs` returns every linked dog, with `myRole`.

## Consequences

- **Migration.** `AddDogCarerRole` adds `dog_members.is_primary`, a partial unique index (one primary per dog) and marks the oldest `Owner` link. Rollback: the column goes, `Carer` links are deleted.
- **Locks.** Handing over, leaving, removing a member and deleting the dog lock the dog row (`FOR UPDATE`): the invariant "one primary, at least one owner" holds when two people act at the same time. One lock order everywhere: account, care request, dogs, then walks (ADR 0037, 0053). Deleting a dog, deleting an account and suspending an account lock the affected care requests before the dog rows, so that accepting an application (request, then dogs) cannot deadlock with them.
- **Account deletion (ADR 0023, 0042).** The primary owner hands over the role; otherwise the dog is deleted (point 5). The person's co-owner and carer links are deleted. Their registrations go as before.
- **Suspension.** Links are kept, primary role included: co-owners keep their rights, but nobody can delete the dog, invite a co-owner or hand over the role while the suspension lasts.
- **Blocking.** Unchanged: it targets the registration's human. A carer blocked by an organizer cannot register the dog; a non-blocked owner can (ADR 0042).
- **Notifications.** Three new types: `dog_registered_by_carer` (to the owners), `dog_primary_changed` (to the new primary owner), `dog_deleted` (to the dog's other humans). The V2 specification sets their preference.
- **V1 tests to adapt.** `DogInvitationTests` (the `Carer` role is no longer refused) and the dog deletion tests (`dog.has_other_owners`).
- **Mobile.** Badges « Propriétaire », « Copropriétaire », « Gardien régulier »; actions shown according to `myRole`; the « Copropriétaire » role is offered at invitation to the primary owner only.
- **Answers to the open questions of ADR 0042.** Removing another owner: the primary owner only. `Trusted` role: becomes `Carer`, rights of the matrix. Invitation limit: 10 pending per dog.
- **ADR 0042 partly superseded.** Decision 2 (equal rights) and the rejected alternative "primary owner": superseded. Decision 1: `Trusted` becomes `Carer`, `Educator` stays postponed. Decision 3: who invites depends on the role, cap of 10. Decision 4: deletion by the primary owner only, removal of a co-owner by the primary owner. Decision 5: role hand-over before any dog deletion. Decision 6: a carer also registers the dog.

## Open questions

- **Promoting a carer to co-owner.** The plan does not provide for it: the carer must leave, then accept a co-owner invitation (otherwise `dog.already_member`).
- **Suspended primary owner.** Their reserved rights are frozen with their account (see "Suspension"); to revisit if a dog gets stuck that way.
- **A carer's dogs on their public profile.** ADR 0042 only shows there the dogs the human owns; that rule is kept, the carer appears on the dog's page.

## Rejected alternatives

- **Keep equal rights (ADR 0042, decision 2).** Rejected by the owner: an owner could delete the other's dog, or invite a third one, without agreement. The case of a separation, or of an invitation sent to the wrong person, had no answer.
- **Designate the primary owner by vote or agreement between owners.** A process to build for a rare case; the creator is a simple rule, and the explicit hand-over covers a wanted change.
- **Delete the dog when the primary owner leaves.** Would deprive co-owners of a dog that is theirs too; the role therefore passes to the oldest.
- **One-off carer through a temporary `Carer` link.** A link to create and delete at the right time, with the risk that it outlives the care; computing rights from the care leaves nothing behind.
- **Count carer links in the 20 dogs.** A neighborhood carer would quickly reach the cap without owning any dog; a separate cap of 30 is enough against abuse (question 12 of the plan).
