# ADR 0064 — Small photo variants and blurred previews

- **Status:** Accepted
- **Date:** 03/12/2026
- **Note:** accepted by the orchestrator, by delegation, while the owner was away; to be confirmed. It adds fields to the contract of the specifications.
- **Refines:** [ADR 0046](0046-multiple-photos-and-object-storage.md) (points 3 and 8).
- **Partly superseded by:** [ADR 0069](0069-profile-cover-removal-and-file-erasure.md): the profile cover, and so its variant, is removed.

## Context

Photos are the slowest part of a screen. Measured on the demo: 37 to 370 KB per photo and 200 to 600 ms each. Avatars, covers and dog photos are a single file with no thumbnail (ADR 0046): a 40-point avatar downloads the original, about 245 KB at the median. Gallery photos have one 640 px thumbnail of 75 to 97 KB, also used in grids that show three photos per row. Nothing is shown while a photo loads. Photos were sent with a one-day cache although a file never changes under its name.

## Decision

- **Variants produced at upload**, in lossy WebP whatever the format of the original, never enlarged, proportions kept:
  - avatar and dog photo: fits a 256 px box, quality 75 (about 11 KB at the median);
  - cover: fits 828×466, quality 65 (about 80 KB at the median);
  - gallery photo: a second, small thumbnail that fits a 384 px box, quality 75 (24 to 32 KB), next to the 640 px one.
- **Blurred preview**: a ThumbHash computed at upload from the image reduced to 100 px at most, stored as standard Base64 (36 characters at most) and sent next to each photo address. The encoder is a port of the public reference kept in the repository. A failure leaves the preview empty and never fails the upload.
- **Contract, additions only.** New nullable fields: `photoThumbnailUrl`, `photoPlaceholder`, `coverThumbnailUrl`, `coverPlaceholder` on users; `photoThumbnailUrl`, `photoPlaceholder` on user summaries, dogs, searched members and organisations, and places; `smallThumbnailUrl`, `placeholder` on photos. No existing field changes: an app that does not know them works as before, and the app falls back to the previous addresses when a field is empty.
- **Storage.** The file name of a variant and the preview are columns of the row that already holds the original, so that no read gains a database command. Variants follow the rules of the originals: random names, private bucket, deleted with their original on every deletion path. A deletion path reads the file names under the row lock, so a variant written by the background job meanwhile is deleted too.
- **Existing photos** are completed by a background job (`Photos:Backfill`): ten photos per run, one at a time with a pause, idempotent, safe with several instances. The demo data produce their variants directly.
- **Cache.** A photo is served with `Cache-Control: private, max-age=31536000, immutable` and an `ETag`, instead of one day. `private` stays: delivery through a CDN is a later decision (ADR 0046 point 8).

## Consequences

- An avatar weighs about twenty times less and a grid photo about three times less; a blurred preview is on screen before the first byte of the photo.
- Each photo writes one or two more files in the bucket: more storage, and more work at upload, within the same one-at-a-time gate.
- A photo that was removed can stay in the private cache of a device that already downloaded it for up to a year. It is no longer listed anywhere, and its address stops answering once the file is erased (already accepted by ADR 0010 for whoever knows the name).
- When an original is missing or cannot be decoded during the completion of old photos, the variant column takes the name of the original and the preview stays empty.
- Covers above the median can exceed the 80 KB target (about 145 KB at the 90th percentile).
- A variant that failed at upload is produced again by the background job only after a restart.

## Rejected alternatives

- **Resize on demand through address parameters.** A decode on the read path with no bound on concurrency, and a cache to maintain (already rejected by ADR 0046).
- **An image service or a CDN that resizes.** A paid dependency and a new account; to reconsider with the production hosting.
- **A name for the variant derived from the name of the original, without a column.** A reader could not know whether the variant of an older photo exists.
- **BlurHash.** Longer strings and no transparency; ThumbHash keeps the proportions and the average colour in fewer characters, and the app's image component reads both.
- **A package for the hash.** Little used; about 150 lines ported from the reference, covered by tests, avoid the dependency.
- **AVIF.** Lighter, but slower to encode on a small instance, and not needed to reach the weights above.
