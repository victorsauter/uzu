# ADR 0015 — Walk capacity: lock on the walk row and partial unique index

- **Status:** Accepted
- **Date:** 18/11/2026
- **Note:** accepted by the orchestrator, by delegation, to start development; to be confirmed.

## Context

A walk has a number of places (`maxDogs`) and a dog can have only one active registration (`Pending` or `Accepted`) per walk (specification §4.3). Several people can register at the same moment, the organizer can accept several requests in a row, and lower `maxDogs` or remove a size in the meantime. Counting then inserting without care lets overruns through: two requests read "one free place" and both insert.

## Decision

- Any write that depends on the capacity or on accepted registrations (register, accept, edit or cancel the walk) opens a transaction and first locks the walk row with `SELECT … FOR UPDATE` (`WalkQueries.LockWalkAsync`). The checks and the write are done under this lock, in `READ COMMITTED` isolation.
- A partial unique index on `registrations (walk_id, dog_id)` filtered on `status IN ('Pending', 'Accepted')` guarantees in the database that a dog has only one active registration; its violation is translated into `registration.duplicate`.
- Cancelling or refusing a registration frees a place and does not need the lock for the capacity.

## Consequences

- Simultaneous requests on the same walk run one after the other; those on different walks do not interfere. The volume of a pilot makes the wait negligible.
- A test launches registrations and acceptances in parallel; without the lock, it fails.
- The next batches that add a registration rule (block, membership) place it in `RegistrationRules.CheckAsync`, under the same lock; the creation of the next walk of a series (batch 3) can reuse the same lock if it touches registrations.

## Rejected alternatives

- **`SERIALIZABLE` isolation.** Correct, but forces replaying transactions that fail on serialization, and extends the cost to all requests of the transaction.
- **Place counter in the walk, updated by a conditional query.** Duplicates data derived from registrations, to be kept up to date in every path (cancellation, refusal, deletion of a dog or an account).
- **In-memory application lock.** Does not hold with several API instances.
