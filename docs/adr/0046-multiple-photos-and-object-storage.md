# ADR 0046 — Multiple photos, thumbnails and object storage in production

- **Status:** Proposed
- **Date:** 01/12/2026
- **Note:** S3-compatible object storage hosted in the European Union is a decision of the project owner (question 3 of the [V2 plan](../plan-v2.md)); only the hosting provider remains to be chosen, at publication.
- **Refines:** [ADR 0010](0010-photo-storage.md) (one photo per profile and per dog, local disk only), [ADR 0032](0032-photo-cleaning.md) (the thumbnail is produced in the same pass as the cleaning) and [ADR 0043](0043-hosted-demo.md) (S3 storage also serves production).
- **Partly superseded by:** [ADR 0069](0069-profile-cover-removal-and-file-erasure.md): the profile cover is removed and its files erased.

## Context

In V1, a human and a dog each have a single photo. The file name is a column of the row (`User.PhotoFileName`, `Dog.PhotoFileName`). The file is written through `IPhotoStorage`: `LocalPhotoStorage` on disk (ADR 0010), or `S3PhotoStorage` for the hosted demo (ADR 0043). The server cleans every image (ADR 0032) and serves it on `/photos/{file}`, without authentication.

V2 changes the scale:

- a souvenir carries 1 to 6 photos ([V2 scope](../scope-v2.md), block B); a human's profile and a dog's page show a gallery;
- a human has a cover photo in addition to the avatar;
- an organization has a showcase page with photos (ADR 0054);
- each photo must be deletable on its own (avatar, cover, dog photo, souvenir photo) and removable by moderation (ADR 0049);
- grids show many small images: serving the original (up to 2,048 px) everywhere costs traffic and memory on the phone.

A souvenir is composed in several steps in the app: pick the photos, write, tag the dogs, then publish. Photos must therefore be uploadable before the souvenir exists.

In production, the local disk forces a single instance and a backed-up volume (ADR 0010, consequences). S3 storage already exists and is tested against MinIO (ADR 0043).

## Decision

1. **`Photo` entity.** Table `photos`: `Id`, `UploaderId` (null once the account is deleted), `FileName`, `ThumbnailFileName`, `Width`, `Height`, `Position` (order within its attachment), `CreatedAt`, `RemovedAt` (removal by moderation, ADR 0049). Attachments are optional keys added by the tasks that need them: `SouvenirId` (ADR 0051, task 44) and `OrganizationId` (ADR 0054, task 58). A photo without an attachment is a **draft**.
2. **Drafts.** `POST /photos` (multipart) cleans the image, writes the original and the thumbnail, creates a draft and returns `PhotoResponse { id, url, thumbnailUrl, width, height }`. A draft is visible and usable by its uploader only. `DELETE /photos/{id}` deletes one of the uploader's drafts; someone else's draft answers 404 `photo.not_found`. At most 20 pending drafts per human (`Photos:MaxDraftsPerUser`): the 21st answers 409 `photo.draft_limit`.
3. **Purge.** A draft left unattached for more than 24 h (`Photos:DraftLifetime`) is deleted, row and files, by a periodic job (`DraftPhotoPurgeJob`, added to `BackgroundJobsService`). Files are erased after the database commit, as everywhere else (ADR 0032).
4. **Thumbnail.** `PhotoProcessor` produces the thumbnail in the same pass as the cleaning, from the already decoded bitmap, under the same limit of one processing at a time per process. It is at most 640 px on its long side (`Photos:ThumbnailSide`), keeps the aspect ratio, has no metadata and uses the format of the cleaned original. An image smaller than 640 px is not enlarged.
5. **Avatar and cover stay columns.** `User.PhotoFileName`, `User.CoverPhotoFileName` (new) and `Dog.PhotoFileName` keep a file name on the row, without a `Photo` entity: one image, replaced as a whole, with no gallery or attachment. `MeResponse` and `PublicUserResponse` gain `coverUrl`. Endpoints: `PUT /me/cover`, `DELETE /me/cover`, `DELETE /me/photo`, `DELETE /dogs/{id}/photo`. Deleting clears the column, then erases the file after the commit. `DELETE /dogs/{id}/photo` follows the "edit the dog's page and photos" right (ADR 0050); refusal: 403 `dog.forbidden`.
6. **Derived galleries.** A gallery is not a separate object: it is the list of photos of the souvenirs visible to the reader. `GET /users/{id}/photos` lists the photos of the author's souvenirs; `GET /dogs/{id}/photos` those of the souvenirs that tag the dog. Visibility rules are those of the souvenir (audience, blocking, removal, suspension: ADR 0051, 0048, 0049). Cursor pagination with `before`.
7. **Storage in production.** Production photos go to S3-compatible object storage hosted in the European Union, through `S3PhotoStorage` (`Storage:Provider=S3`, `Storage:S3:*` settings from ADR 0043). Local disk (`Storage:Provider=Local`) stays the default, for development and tests. The bucket is private. The owner chooses the hosting provider at publication; no task depends on it.
8. **Delivery unchanged.** Originals and thumbnails are served by the API on `/photos/{file}`, without authentication, with random 128-bit names, a one-day private cache and the headers of ADR 0032. The URL is relative to the API origin, whatever the storage. A removed photo, or one whose souvenir is no longer visible, is no longer listed anywhere; its file stays readable by whoever knows its name until it is erased (point accepted by ADR 0010).
9. **Rate limits.** `uploadDraftPhoto` and `uploadMyCover` are sensitive writes (`RateLimiting.SensitiveEndpoints`, ADR 0031).

## Consequences

- **Migration.** `AddPhotosAndCovers` creates `photos` and adds `users.cover_photo_file_name`. Existing photos (avatar, dog) do not move.
- **Account deletion.** Cover and drafts are deleted, files included. Souvenir photos go with the souvenirs (ADR 0051). Organization photos uploaded by the person stay with the organization, `UploaderId` set to null.
- **Suspension.** Nothing is erased. Photos of a suspended account's souvenirs disappear from galleries while the suspension lasts, because its souvenirs are hidden (ADR 0051).
- **Blocking.** Galleries go through `BlockQueries` like souvenirs (ADR 0048).
- **Reports.** A photo is a reportable type (`Photo`, ADR 0049). Removing it sets `RemovedAt`; files are erased when all the reports on that content are `Closed`, and at the latest 90 days after the removal.
- **Notifications.** None: uploading or deleting a photo notifies nobody.
- **Cost.** Each upload writes two files. The thumbnail adds a second encoding, of at most 640 × 640 pixels, to the memory peak measured by ADR 0032: a few MB more, with no new decoding.
- **Still a single instance.** Object storage lifts the disk constraint (ADR 0010). The notification queue and the scheduled jobs remain in memory (ADR 0019): running several instances will need another ADR.
- **Tests.** Draft and thumbnail cases also run on S3 (`S3PhotoApiTests`, against MinIO). The quirks of the chosen provider will only be checked at go-live.
- **Documentation.** `docs/deployment.md` and the `docker-compose.production.example.yml` example describe production S3 storage and the `Storage__*` variables.
- **Refined ADRs.** ADR 0010: several photos per content, object storage in production. ADR 0032: the same pass produces two images. ADR 0043: `S3PhotoStorage` is no longer reserved to the demo.

## Open questions

- **Object storage provider.** Chosen at publication, in the European Union; storage and traffic cost not measured.
- **Erasure delay for removed content.** 90 days at most, to be validated by the lawyer (question 15 of the plan).

## Rejected alternatives

- **A gallery separate from souvenirs** (uploading a photo "to the gallery" of a dog). Two publishing paths to moderate and hide, against the "one content object" principle of the scope (question 4 of the plan).
- **Avatar and cover as `Photo` rows.** One more table and more joins for a single image replaced as a whole, with no gain: the column is enough.
- **Create the souvenir first, then add photos.** A souvenir would exist without a photo during composition, against the "1 to 6 photos" rule; the app would have to delete it on abandonment.
- **Thumbnail produced on demand, at first display.** A full decode on the read path, without a concurrency limit, and a cache to maintain.
- **Local disk in production.** A single instance tied to a volume to back up; object storage is already written and tested.
- **Public bucket and direct URL to the provider.** Changes the contract (relative `photoUrl`) and makes files listable depending on bucket settings; relaying the bytes through the API changes nothing for the client (ADR 0043).
- **Provider outside the European Union.** Photos are personal data; hosting inside the Union simplifies the legal basis and the privacy policy.
