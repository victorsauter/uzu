# ADR 0010 — Photos stored on the server disk, behind an interface

- **Status:** Accepted
- **Date:** 18/11/2026
- **Note:** accepted by the orchestrator, by delegation, to start development; to be confirmed.
- **Refined by:** [ADR 0032](0032-nettoyage-des-photos.md) and [ADR 0038](0038-image-et-migrations-en-production.md): HEIC refused, image cleanup, private cache (0032), disk volume in production (0038).
- **Refined by:** [ADR 0043](0043-demo-hebergee.md) (S3 storage of photos, chosen by configuration).
- **Refined by:** [ADR 0046](0046-multiple-photos-and-object-storage.md) (several photos per content, thumbnails, S3 object storage in production).

## Context

Profiles and dogs have a photo. Hosting is not chosen (specification, section 7); so no object storage service is available. Photos come from phones: JPEG, PNG, WebP and HEIC for iPhones.

## Decision

- Photos are stored through the `IPhotoStorage` interface; the only implementation, `LocalPhotoStorage`, writes to a local folder (`Storage:Local:Path`, `./data/photos` by default).
- Each file gets a random name (128 bits) with the extension of the detected format; the old file is deleted on replacement and when the dog is deleted.
- The format is recognized from the content (signature bytes), never from the declared type; 5 MB at most. No image transformation is done.
- Photos are served without authentication at `/photos/{fichier}`, with a long cache. The database keeps the file name; responses expose `photoUrl`, a path relative to the origin of the API (`/photos/…`).

## Consequences

- No external account or service is needed to develop and test.
- The API is not stateless: in production, the folder must be on a persistent, backed-up volume, and only one instance can write. Moving to object storage amounts to writing another implementation of `IPhotoStorage` and possibly changing how `photoUrl` is computed.
- Photos are accessible to anyone who knows the URL. This is an accepted deviation from "everything requires authentication" (specification, section 1): the mobile image components load plain URLs, and the names cannot be guessed.
- HEIC photos do not display everywhere (older Android); a conversion on the mobile or server side can be added.

## Rejected alternatives

- **Object storage (S3 or equivalent) right now.** Needs an account and a choice of host, out of scope.
- **Photos in the database.** Makes backups and queries heavier for no gain at this scale.
- **Photos served with authentication.** Forces the mobile app to attach the `Authorization` header to each image and prevents shared caching.
