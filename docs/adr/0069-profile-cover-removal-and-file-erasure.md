# ADR 0069 — Profile cover removal: files queued by the migration, erased by a job, columns dropped one release later

- **Status:** Proposed
- **Date:** 04/12/2026
- **Note:** removing the cover is a decision of the project owner (04/12/2026, [V2 specification](../specification-v2.md) §4.1, [charter](../design/charter.md) section 13). This ADR records how the API removes it and erases the files already uploaded.
- **Refines:** [ADR 0046](0046-multiple-photos-and-object-storage.md) (the cover as a file name on the account row) and [ADR 0064](0064-photo-variants-and-blurred-previews.md) (its variant and placeholder).

## Context

The profile cover is removed: `users.cover_photo_file_name`, `cover_thumbnail_file_name` and `cover_placeholder`, `coverUrl`, `coverThumbnailUrl` and `coverPlaceholder` in `MeResponse` and `PublicUserResponse`, `PUT` and `DELETE /me/cover`. The files already uploaded (each original and its variant) must leave the storage on every environment, by the API itself, with no orphan.

Constraints:

- Both storage providers (local disk and S3 bucket) behind `IPhotoStorage`. `DeleteAsync` never reports a failure: it logs it and leaves the file (callers delete after their commit, ADR 0046).
- A file is erased only once nothing reaches it any more, or a failed erase can be retried.
- Idempotent: safe to run twice, safe if interrupted, safe with several instances.
- Safe deployment order. In production the old API is stopped before the migration bundle runs ([ADR 0038](0038-production-image-and-migrations.md)), but the hosted demo applies the migrations when the new instance starts, while the previous instance still serves until the new one is live ([ADR 0043](0043-hosted-demo.md)). During that window the previous version reads and writes the cover columns.

## Decision

**One migration queues the files and clears the columns; a job erases the files; the columns are dropped in a later release.**

1. Migration `RemoveProfileCover`, in one transaction: creates `cover_file_erasures (file_name)`, inserts every distinct non-null cover file name (original and variant) from `users`, then sets the three cover columns to null. The columns are **not dropped**: the model no longer maps them, but the previous version still running can read them. A file is queued exactly when the database stops naming it.
2. `CoverFileErasureJob`, run with the purges (`BackgroundJobsService`: at the first interval after a start, then every `BackgroundJobs:PurgeInterval`): for each queued name, deletes the file through `IPhotoStorage`, **reads it back**, and deletes the row only when the file is gone. A file still there (silent failure) or a storage error keeps its row for the next run. A name that is not a valid photo file name is just dropped (no storage can hold it).
3. A later migration, shipped in a release after this one is live everywhere, repeats the insert of step 1 (to catch a cover the previous version may have written during the deployment window), then drops the three columns. The queue table and the job stay until then, and can be removed in the release after that one, once the queue is empty.

## Consequences

- Deployment order for the owner: deploy this version as usual (migrations first, as each environment already does). Nothing else is needed: the files leave the storage within the first minute, the log says how many (counts only, never a name). Then, in a later release, ship the migration that drops the columns.
- The database keeps three unused, empty columns on `users` until that later release. The EF model snapshot does not know them; the drop is written by hand.
- Idempotent at every step: the insert skips names already queued, a cleared row gives nothing more, erasing a file twice is harmless, a row goes only after its file. Interrupted or run by two instances, the job ends with an empty queue and no file left.
- A cover uploaded by the previous version during the deployment window stays in its column (unreachable by the new version) until the later migration queues it: a bounded, visible delay, never an orphan.
- `Down` of the migration drops the queue and leaves the columns empty: covers are not restored by a rollback.
- The demo data no longer has covers (`cover:*` slots and their manifest entries removed); demo cover files already stored are queued and erased like any other.

## Rejected alternatives

- **One migration that drops the columns, then a job erasing from the queue.** Simplest, but on the hosted demo the previous instance would fail on every read of `users` until it stops.
- **A one-time job that erases the files first, then a migration that drops the columns.** The files would go while the database still names them (broken images, and a cover replaced in between leaves its new file behind), and the order between the job and the migration would rely on the operator.
- **Erase the files inside the migration.** The migration bundle has no storage configuration, and an erase cannot be rolled back with the transaction.
- **Trust `DeleteAsync` without reading back.** A silent failure would delete the row and leave the file as an orphan; changing the interface for one job is heavier than one read per file.
