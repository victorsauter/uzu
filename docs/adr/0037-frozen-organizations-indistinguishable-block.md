# ADR 0037 — Frozen organizations, indistinguishable block on a full walk, concurrent writes without overwriting

- **Status:** Accepted
- **Date:** 19/11/2026
- **Note:** rules 1 and 2 are decisions of the project owner; the anti-race mechanism is a choice of the API agent.
- **Refined by:** [ADR 0042](0042-dog-linked-to-several-humans.md) (the 20-dog cap is counted on the human's links, shared dogs included).
- **Refined by:** [ADR 0048](0048-mutual-blocking-and-content-hiding.md) (blocking hides profiles and content both ways) and [ADR 0056](0056-friends-and-friend-requests.md) (blocking deletes friendship, indistinguishable from an ignored request).
- **Refined by:** [ADR 0078](0078-name-and-kind-of-an-approved-organization.md) (name and kind stay locked after an approval is withdrawn; the lock order goes on with organizations, then change requests).

## Context

A review of the business rules found three flaws:

1. **Organization that is no longer approved.** The specification (§4.6) says only an `Approved` organization carries walks, but registration only looked at the membership and the series task copied `organizationId` without rechecking anything. When the only manager deletes their account (organization `Closed`) or an administrator rejects an approved organization, the walks of its educators stayed open and their series created a new one every week. A member who left kept their registrations.
2. **Detectable block.** The refusal `walk.not_allowed` was produced only by a block: the blocked person knew they were blocked, which §4.7 forbids.
3. **Races.** Cancelling a registration, deleting a dog and leaving an organization did not take the walk lock (ADR 0015): a concurrent acceptance could rewrite `Accepted` on a registration its author had just cancelled, or leave an accepted registration without a dog. A membership acceptance that crossed a removal answered 500.

## Decision

**Frozen organization, without cancellation.**
- A walk whose organization is no longer `Approved` takes no more registrations: `walk.not_open` (409), like a cancelled or started walk. This code already says "this walk does not accept registrations"; `walk.members_only` would be wrong for a member and `organization.not_approved` concerns membership. Accepting a request replays this check and the membership rule (`walk.members_only`).
- Before creating the next walk, under the series lock, the task checks that the organization is `Approved` and that the organizer is still its manager or an accepted educator. Otherwise the series becomes inactive, without creating a walk. This also stops the series of a demoted or removed educator.
- Walks already created and their accepted registrations stay; the organizer can cancel them.
- Leaving an organization or being removed from it cancels (`Cancelled`) their `Pending` and `Accepted` registrations to the upcoming walks of this organization, except on the walks they organize themselves (an organizer registers their dogs freely). No notification is sent.

**Indistinguishable block.** A person blocked by the organizer receives exactly the response of a full walk: `walk.full`, 409, same title, no detail. The check is done in place of the capacity, in the order of the §4.3 table (open walk, dog, template, duplicate, spots and block, membership), and both queries always run, so that neither the order of the errors nor the response time depends on the block. The code `walk.not_allowed` is removed.

**Concurrent writes: conditions on the status and row locks, without an extra walk lock.**
- Any status change of a registration (accept, refuse, cancel) and of a membership (accept, refuse) is an `UPDATE … WHERE id = … AND status IN (expected statuses)`. In `READ COMMITTED`, PostgreSQL waits for the concurrent writer of the row then reevaluates the condition on the committed version: an acceptance never overwrites a cancellation, a refusal never a cancellation, a cancellation never a refusal. Zero rows modified gives a clean response (`registration.not_active`, `membership.not_found` or `membership.not_pending`).
- The dog is locked: `FOR UPDATE` to modify or delete it, `FOR SHARE` to register it or accept its registration. Lock order: the dogs, then the walk. Deleting a dog locks the dog then touches the walks' rows (foreign key checks); the reverse order produced deadlocks, observed in tests.
- Registration to a professional walk shares (`FOR SHARE`) the row of the organization and that of the membership; leaving first deletes the membership, then cancels the registrations. A simultaneous closure, refusal or departure therefore waits for the registration, or is seen by it.
- Creating a dog locks the account row, so that the 20-dog cap holds.
- Suspending an account (ADR 0036) locks the account row with `FOR NO KEY UPDATE`, not `FOR UPDATE`: the foreign key check of a registration of the same account takes `FOR KEY SHARE` on this row, and `FOR UPDATE` made it wait while it already held the walk that the suspension then claims (deadlock found, integration review). It stays serialized with the account deletion and the creation of a dog, which take `FOR UPDATE`. Full order: account row, dogs, then walks (by increasing identifier when there are several). Account deletion keeps `FOR UPDATE` (the row disappears): a registration of the same account started at the same time can still fail with a 500, known limit.

## Consequences

- No more 500 on the races found; concurrency tests launch the pairs of requests together and check the invariants.
- The blocked person can still notice an inconsistency: the card shows free spots (`acceptedDogsCount` and `maxDogs`) while the registration answers "full". Hiding the spot on the card would make the card depend on others' blocks; this is not done.
- A frozen walk stays visible and marked professional, with the organization's name, as long as the organizer does not cancel it.
- The mobile app has no more message to display for `walk.not_allowed`; the `walk.full` message covers both cases.
- Any new write that locks a dog and a walk must respect the "dogs, then walk" order.

## Rejected alternatives

- **Cancel the walks of a closed or rejected organization.** Rejected by the owner: an involuntary closure (account deletion) must not undo the educators' walks.
- **Generic error code for the block, shared with other refusals.** No other refusal would have produced this code: it stayed specific to the block.
- **Walk lock in the cancellation, the deletion of a dog and the departure.** Deleting a dog and leaving touch several walks: all of them would have had to be locked, in a fixed order, with more risk of deadlock, while only the status of the row is contested. Cancellation only frees a spot (ADR 0015).
- **Concurrency token (`xmin`) on registrations.** Turns each race into an error to replay on the server or client side; the condition on the status directly gives the right response.
