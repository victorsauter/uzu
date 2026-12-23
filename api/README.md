# Uzu — API

.NET 10 API (minimal API) of the Uzu app. The code (`Uzu.Api`) is called Uzu (ADR 0045); the database, the containers, the configuration variables and the tokens keep the name `dogo`. The contract is in [`docs/specification-v1.md`](../docs/specification-v1.md) and [`docs/specification-v2.md`](../docs/specification-v2.md), which complements it and overrides the sections it rewrites; the technical decisions are in [`docs/adr/`](../docs/adr/).

## Prerequisites

- .NET 10 SDK (`global.json`: 10.0.400 or newer in the same band).
- Docker (local database and integration tests). The `postgis/postgis` image only exists for amd64: on an Apple silicon Mac it runs under emulation, which is slower but works.

## Start locally

```bash
cd api
docker compose up -d --wait        # PostgreSQL + PostGIS on localhost:54329 (compose project « dogo »)
dotnet run --project src/Uzu.Api  # API on http://localhost:5080, Development environment
```

In Development, migrations are applied at startup, the test sign-in `POST /api/v1/auth/dev` is active, the address `admin@dogo.local` is an administrator (see « Acting as an administrator locally »), the demo data is available (see « Demo data ») and the OpenAPI description is served at `http://localhost:5080/openapi/v1.json`.

Stop the database without losing the data: `docker compose -p dogo down` (the volume `dogo_dogo-db` is kept; `down -v` deletes it).

Quick try:

```bash
curl -s -X POST http://localhost:5080/api/v1/auth/dev \
  -H 'Content-Type: application/json' -d '{"subject":"alice","displayName":"Alice"}'
# then: -H "Authorization: Bearer <accessToken>" on the other routes
```

## Tests

```bash
cd api
dotnet test
```

The integration tests start a PostGIS container with Testcontainers (a single one for the whole run; each test starts from an empty database). They run in the `Testing` environment, which, like `Development`, allows the test sign-in and the demo data; rate limiting is switched off there, except in `RateLimitingTests` and `HttpHardeningTests`, which start their own host. Only Docker is needed (a second container, MinIO, starts only for the S3 photo storage and bucket photo pack tests: image `chainguard/minio`, see « Troubleshooting »): Apple and Google tokens are validated by a fake validator, notifications and reports are recorded by fakes, the photo sources of the demo data are simulated (`FakeDemoPhotoServer`), and no test calls the network. Scheduled jobs are switched off in the tests, which call them with a controlled clock.

## Code layout

```
api/
├── Uzu.slnx, Directory.Build.props, Directory.Packages.props (centralized versions), global.json
├── openapi.json                      # generated at build time, committed
├── tools/                            # developer scripts (upload of the demo photo pack), outside the solution and the image
├── src/Uzu.Api/
│   ├── Program.cs                    # composition: services, middlewares, route groups
│   ├── Common/                       # errors (Problems, ErrorCodes), validation, OpenAPI
│   ├── Infrastructure/               # Persistence (DbContext, migrations), Auth, Storage, Push, Jobs
│   └── Features/<Feature>/           # entities, endpoints, requests/responses, rules
└── tests/Uzu.Api.Tests/              # integration tests, one folder per feature
```

Adding a feature: see [ADR 0011](../docs/adr/0011-api-conventions.md). In short, a folder under `Features/` with the entity and its EF configuration, an `XxxEndpoints.MapXxxEndpoints()` class called from `Program.cs`, responses built by `Problems` with a code from `ErrorCodes`, and its tests under `tests/Uzu.Api.Tests/<Feature>/`, inheriting from `ApiTestBase`.

## API conventions

- **Development routes.** `POST /auth/dev` and the `/dev/demo-data` routes are declared only in the environments of `UzuEnvironments.DevToolEnvironments` (`Development`, `Testing` and `Demo`, the [hosted demo](../docs/hosted-demo.md)), and only if their option is true: `Auth:AllowDevLogin` for the first, `DemoData:Enabled` for the others. Both options are `false` by default and `true` in `appsettings.Development.json`; the hosted demo sets them through environment variables. The application refuses to start if one of them is true in any other environment, or if `DemoData:Enabled` is true without `Auth:AllowDevLogin`. When they are not declared, the response is identical to that of any unknown route (401 without a token, 404 with a token), whatever the body, never a validation 400.
- All routes are under `/api/v1`. Everything requires an access token (`Authorization: Bearer …`) except `/api/v1/auth/*`, `/api/v1/health`, the photos and the calendar feed `/api/v1/calendar/{token}.ics` (its address is the secret).
- JSON in camelCase, enumerations as strings, dates in ISO 8601 UTC (`+00:00`), `birthDate` in the format `YYYY-MM-DD`.
- **Dates with offset.** A date in a query parameter follows the same rule as bodies: without an explicit offset, 400 `validation.failed` on the parameter. Only the walk search (`from`, `to`) takes one; filter: `ExplicitOffsetQueryValidation` in `Common/StrictValues.cs`, applied to all of `/api/v1`.
- **Enumerations by name only.** In a body, an integer (`"size": 1`) or a numeric string is refused (400 `validation.failed` on the field); in a query parameter, only a named value is accepted (`size=7` or `size=Small,Large`: 400 `validation.failed`; wrong case or empty value: 400 `request.invalid`, as before). Filter: `Common/StrictValues.cs`, applied to all of `/api/v1`.
- **No NUL character.** PostgreSQL refuses U+0000 in `text`, so the API refuses it first, with 400 `validation.failed`: in any string of a JSON body, items and keys included (on the field), and in any query value, `q=a%00b` (on the parameter). Only the decoded character counts: the six characters `\u0000` written as text are accepted. Code: `NoNulStringConverter`, registered in the JSON options, and the filter `RequireNoNulQueryValues`, applied to all of `/api/v1`, both in `Common/StrictValues.cs`; tests: `NulCharacterTests`.
- **Limits.** 20 dogs per human, shared dogs included, counted on their `Owner` links (409 `dog.limit_reached` on creation and on accepting an owner invitation, constant `Dog.MaxPerOwner`), which also bounds the dogs of the public profile `GET /users/{id}`; regular-carer links have their own cap of 30 (409 `dog.carer_limit_reached`, `Dog.MaxCarerLinksPerUser`). Lists take `limit` (50 by default, 100 at most).
- Errors in `application/problem+json` format (RFC 9457) with a stable `code` extension (`dog.not_found`, `validation.failed`, `account.suspended`, `auth.invalid_token`…). Validation errors list the faulty fields in `errors`, by JSON name. Full list: `src/Uzu.Api/Common/ErrorCodes.cs`.
- `PATCH` changes only the properties sent; `null` leaves a required field unchanged but clears `birthDate`, `breed` and the « Il adore » fields; an empty string clears `bio`, `description` and `rules`.
- Too many requests: 429 `rate_limit.exceeded`, with the `Retry-After` header (whole seconds). See « Hardening ».
- Request body limited to 256 KB (413 `request.too_large`), except photo upload (6 MB).
- Every write by a suspended account returns 403 `account.suspended`, except `DELETE /me` (right to erasure, ADR 0036), and every request from an account that no longer exists (deleted, with an access token still valid) returns 401 `auth.invalid_token`: a global middleware (`AccountStatusMiddleware`) checks the account on every authenticated request. A route is opened to suspended accounts by `.AllowWhileSuspended()`; only `DELETE /me` uses it.
- **Account status cache.** The check does not query the database on every request: `AccountStatusCache` keeps the status of each account in memory for 60 s (`HybridCache`, memory only, no second level; keys and durations in `Infrastructure/Caching/CachingSetup.cs`). The entry is removed after the commit by every code path that suspends, reinstates or deletes an account (`AccountSuspension`, `AccountDeletion`, the demo data removal), so a suspended or deleted account is refused on the very next request of this instance. A change made by hand in the database, or by another instance, is seen after 60 s at most; with several instances, a shared invalidation (Redis as second level) has to be added first. The day of last activity is written when the entry is loaded, so at most once a day and never on a cached request; that write returns the status (`RETURNING`), so a load that waited for a suspension's row lock keeps the suspended status. A load that read the status just before a change committed and stores it just after the removal can still keep the old status for 60 s at most. The loader opens its own scope and database context (the cache shares one load between concurrent requests and it may outlive an aborted one); the request timing still counts its commands through `RequestTimingInterceptor.CountInto`. Tests that change an account row directly call `ForgetAccountsAsync()`.
- **Sessions** (ADR 0009, clarified by ADR 0035). `POST /auth/refresh` replaces the refresh token on each use; tokens issued from the same sign-in form a family. Presenting a token replaced less than `Auth:Jwt:RefreshTokenGracePeriod` (60 s) ago returns a new session of the same family, without revoking anything: lost response, or two simultaneous renewals (both succeed). After this delay, it is an alert (warning in the log): the whole family is revoked, and the person's other devices stay signed in. `POST /auth/logout` revokes the token's whole family. Tokens expired or revoked for more than `Auth:Jwt:RefreshTokenRetention` (30 days) are purged (see « Scheduled jobs »).
- **Signing in again after a deletion** (V2 spec §4.16, [ADR 0075](../docs/adr/0075-suspension-and-blocks-survive-account-deletion.md)). A new account starts afresh, unless the deleted one was suspended or blocked: `AccountDeletion` then writes `identity_holds` rows (kind, `HMAC-SHA256(key, provider + line feed + subject)`, expiry, and for a block the blocker's id; nothing else, never logged) in its transaction. `SessionService.SignInAsync`, common to Apple, Google and the dev sign-in, refuses with 403 `account.suspended` while a suspension is held; otherwise it recreates the held blocks and deletes their rows in the transaction that creates the account. Everything goes through `IdentityHolds` (`Features/Auth/`); keep the table to these columns. Settings `Auth:IdentityHold:*`: without a key (never in Production), nothing is written nor applied and one warning is logged at startup. To try it locally: suspend « alice » as an administrator, `DELETE /me` with her token, then sign in as « alice » again. Migration `AddIdentityHolds`. Tests: `Auth/IdentityHoldTests.cs`, `Auth/IdentityHashTests.cs` (no database query), `Common/StartupConfigurationTests.cs`.

### Dog roles, shared dogs and invitations (ADR 0042, refined by ADR 0050)

A dog is linked to its humans by `DogMember` links (table `dog_members`): an `Owner` link is the **primary owner** (`is_primary`, the dog's creator, exactly one per dog: partial unique index `ix_dog_members_dog_id_primary`) or a **co-owner**; a `Carer` link is a **regular carer**. `DogResponse.members` lists `{ user, role, isPrimary }` from the oldest link to the newest, and `DogResponse.myRole` (`DogMyRole`: `PrimaryOwner`, `CoOwner`, `Carer`, `null` when not linked) is the reader's level. `GET /me/dogs` returns every dog the human is linked to, whatever the role (a one-off carer's dogs are not there: they are in `GET /me/cares`); `GET /users/{id}` keeps listing the dogs the person owns (primary or co-owner), not those they look after. Both load the humans in the same query (no N+1).

**Rights matrix** (V2 spec §4.9, validated cell by cell by the project owner). `Features/Dogs/DogAccess.cs` has one method per row and every endpoint goes through it:

| Action | `DogAccess` | Primary owner | Co-owner | Regular carer, or one-off carer during the care |
| --- | --- | --- | --- | --- |
| Edit the dog's page and photos | `CanEdit` | yes | yes | no |
| Register the dog for walks | `CanRegisterAsync(dog, user, walkStartsAt)` | yes | yes | yes |
| Publish souvenirs tagging the dog | `CanTagAsync(dog, user, at)` | yes | yes | yes |
| Create a care or walk request | `CanCreateCareRequest` | yes | yes | no |
| Invite or remove a carer | `CanManageCarers` | yes | yes | no |
| Invite a co-owner | `CanInviteOwner` | yes | no | no |
| Remove a co-owner | `CanRemoveOwner` | yes | no | no |
| Delete the dog | `CanDelete` | yes | no | no |
| Hand over the primary role | `CanHandOverPrimary` | yes | no | no |

- **Refusals** (`DogAccess.Refusal`): a carer or an unlinked person gets 403 `dog.forbidden`; a co-owner attempting an action reserved to the primary owner gets 403 `dog.not_primary_owner`; an unknown dog, or one all of whose humans are hidden for an unlinked person, is 404 `dog.not_found`. Care requests answer 403 `care.forbidden` when `CanCreateCareRequest` refuses. The synchronous rows take the user's link (`DogAccess.LinkOf`); the two rows a one-off carer also holds are asynchronous and take the instant that matters (`RegistrableAmongAsync`, `TaggableAmongAsync`), which also grant them to the carer of an accepted care covering that instant (see « Life of a care »). Removing a tag stays with the owners (`CanRemoveTagAsync`).
- **Edit.** `PATCH /dogs/{id}` (« Il adore » and `legalCategory` included), `PUT` and `DELETE /dogs/{id}/photo`: `CanEdit`.
- **Invite.** `POST /dogs/{id}/invitations` `{ "role": "Owner" | "Carer" }` → 201 `{ id, dogId, role, token, link, expiresAt, createdAt }`, with `link` = `uzu://invitation/{token}`. `Owner` (co-owner) by the primary owner only, `Carer` by the primary owner or a co-owner; any other role: 400 `validation.failed` on `role`. The token (32 random bytes, base64url, 43 characters) is returned only here: only its SHA-256 hash is stored. Single use, valid for 7 days. At most 10 pending invitations per dog, all roles combined (409 `invitation.limit_reached`; the dog row is locked so that simultaneous creations cannot pass it). `GET /dogs/{id}/invitations` → pending invitations `[{ id, role, createdBy, expiresAt, createdAt }]`, without a token: all of them for the primary owner, `Carer` ones only for a co-owner. `DELETE /dogs/{id}/invitations/{invitationId}` → 204 (idempotent), 409 `invitation.already_used`, 404 `invitation.not_found`; revoking a co-owner invitation is the primary owner's (`dog.not_primary_owner` for a co-owner).
- **View, accept.** `GET /dog-invitations/{token}` → `{ dog, invitedBy, role, expiresAt }` (grants no right); `POST /dog-invitations/{token}/accept` → 200 with the dog. Checks in order: 404 `invitation.not_found` (unknown, malformed or revoked), 409 `invitation.already_used`, 410 `invitation.expired`, then on acceptance only 409 `dog.already_member` (already linked to the dog, whatever the role: a carer is never promoted in place, they leave and then accept an owner invitation), then 409 `dog.limit_reached` (owner invitation) or `dog.carer_limit_reached` (carer invitation). **One rule for the end of a link** ([ADR 0074](../docs/adr/0074-invitations-revoked-when-the-link-to-the-dog-ends.md)): as soon as a person is no longer linked to a dog (they leave, are removed or delete their account), the unused invitations for that dog that they created are revoked, whatever the role; coming back takes a new invitation. Every case goes through `DogWrites.EndLinksAsync`, in the caller's transaction and under the dog lock. A hand-over keeps the link and revokes less (see « Hand over »).
- **Leave.** `DELETE /dogs/{id}/members/me` → 204, for any linked human. A primary owner who leaves hands the role to the oldest co-owner (oldest link), who receives `dog_primary_changed`; if they are the only owner: 409 `dog.last_owner`, even if carers remain (they can only delete the dog). Registrations already made by the person leaving stay; their `Open` care requests that include the dog are cancelled (see « Care requests and applications ») and their unused invitations for this dog are revoked (ADR 0074).
- **Remove.** `DELETE /dogs/{id}/members/{userId}` → 204: the primary owner removes a co-owner or a carer, a co-owner removes a carer (a carer or an unlinked person: 403 `dog.forbidden` before anything else; a co-owner removing an owner: 403 `dog.not_primary_owner`). 404 `dog.member_not_found` for a human not linked to the dog, 409 `dog.cannot_remove_primary` for the primary owner. Registrations already made by the removed human stay; their `Open` care requests that include the dog are cancelled, and the unused invitations for this dog that they created are revoked (ADR 0074).
- **Hand over.** `POST /dogs/{id}/primary-owner` `{ "userId" }` → 200 with the dog: the target must be a co-owner (otherwise 409 `dog.target_not_owner`, the author themselves and a carer included); they become the primary owner and receive `dog_primary_changed`, the former primary owner becomes a co-owner, and the unused `Owner` invitations for this dog that they created are revoked, not their `Carer` ones (ADR 0072). Rate-limited as a sensitive write (`handOverDogPrimaryOwner`).
- **Delete.** `DELETE /dogs/{id}` → 204, reserved to the primary owner even if co-owners remain: upcoming registrations (whoever made them) cancelled, photo erased, links (carers included), invitations, souvenir tags and its place in care requests deleted (cascade; the dog's care requests are locked before the dog); the dog's other humans, carers included, receive `dog_deleted`. An open or confirmed care request left without any dog is cancelled with its upcoming cares (its pending candidates and carer receive `care_request_cancelled`); a request that keeps other dogs goes on without this one.
- **Suspension.** A suspended primary owner keeps the role: every write of the account is refused (`account.suspended`), so the reserved actions are frozen, nothing is handed over, and the co-owners keep their own rights.
- **Concurrency.** Creating a dog and accepting an invitation lock the account row (limits); hand-over, leave, remove, delete, invitation creation and acceptance lock the dog (`FOR UPDATE`), so that « one primary owner, at least one owner » holds; lock order: account, care requests, dogs, walks (V2 spec §4.11; see « Care requests and applications »). The partial unique index is the last guard.
- Migration `AddDogCarerRole`: `dog_members.is_primary` (the oldest `Owner` link of each dog becomes primary) with its partial unique index, `registrations.brought_as` (`Owner` for existing rows), `notification_preferences.care` (true). `Down` deletes the carer links and carer invitations, then drops the three columns and the index (run by `PrimaryOwnerTests.Creator_is_primary`).
- Tests: `dotnet test --filter "FullyQualifiedName~Dogs|FullyQualifiedName~Registration"` (`DogRightsMatrixTests` checks every cell for every level from the table's data; `DogCarerTests`, `PrimaryOwnerTests`, `DogInvitationLimitTests`, `CarerRegistrationTests`, and the V1 `SharedDogTests`, `DogInvitationTests`, `DogLimitTests`).

```bash
# Victor invites Camille to his dog, Camille accepts
curl -s -X POST http://localhost:5080/api/v1/dogs/<dogId>/invitations \
  -H "Authorization: Bearer <Victor's token>" -H 'Content-Type: application/json' -d '{"role":"Owner"}' | jq -r .token
curl -s -X POST http://localhost:5080/api/v1/dog-invitations/<token>/accept -H "Authorization: Bearer <Camille's token>"
# Camille invites Thomas as a regular carer ({"role":"Owner"} would be 403 dog.not_primary_owner for her)
curl -s -X POST http://localhost:5080/api/v1/dogs/<dogId>/invitations \
  -H "Authorization: Bearer <Camille's token>" -H 'Content-Type: application/json' -d '{"role":"Carer"}' | jq -r .token
# Victor hands the primary role over to Camille
curl -s -X POST http://localhost:5080/api/v1/dogs/<dogId>/primary-owner \
  -H "Authorization: Bearer <Victor's token>" -H 'Content-Type: application/json' -d '{"userId":"<Camille id>"}'
```

### Photos

`PUT /api/v1/me/photo` and `PUT /api/v1/dogs/{id}/photo` receive a multipart form with a `file` field: JPEG, PNG or WebP, 5 MB at most, format checked on the content. **HEIC is refused** (the mobile app always sends JPEG). Errors: 413 `photo.too_large` (over 5 MB, or over 25 megapixels), 415 `photo.unsupported_type` (unknown format, HEIC, file that does not decode or is truncated), 400 `validation.failed` if the file is missing.

**Cleaning** ([ADR 0032](../docs/adr/0032-photo-cleaning.md)). The server decodes each photo then rewrites it from its pixels with SkiaSharp: no metadata survives (EXIF including the GPS position, XMP, IPTC, comments) and no content hidden behind a valid header. The original color profile is removed; SkiaSharp does, however, write a standard sRGB profile into the served file (about 470 bytes, no personal data) behind a valid header. The EXIF orientation is applied to the pixels, the image is reduced if its long side exceeds 2,048 px, the format stays that of the file (JPEG quality 90, WebP quality 85, lossless PNG; animated images: first frame). The same processing applies to the photos of the demo data. Optional settings, through configuration or environment variables: `Photos:MaxPixels` (25,000,000), `Photos:MaxSide` (2048), `Photos:JpegQuality` (90), `Photos:WebpQuality` (85). They are read at startup (`PhotoProcessingOptions`, registered with the other options): an out-of-range value is brought back into range, an unreadable value (`Photos__MaxSide=grand`) prevents startup. **Memory**: only one cleaning at a time; JPEG and WebP are decoded at reduced size (the full resolution is never allocated), PNG is decoded in full (4 bytes per pixel, hence the 25 Mpx limit). Peak measured per 5,000 × 5,000 px upload on Linux arm64 (container limited to 512 MB, runtime included): JPEG 66 MB, WebP 51 MB, PNG 157 MB; the worst case is a 25 Mpx PNG, about 160 MB. Code: `Features/Photos/PhotoProcessor.cs`. On Linux, `SkiaSharp.NativeAssets.Linux.NoDependencies` only needs libc: the `mcr.microsoft.com/dotnet/aspnet` image is enough, with no system package (without this variant, `libfontconfig1` would be needed).

**Deletions and drafts (V2, [ADR 0046](../docs/adr/0046-multiple-photos-and-object-storage.md)).**

- The avatar and a dog's photo are file names on their row: no `Photo` row, no 640 px thumbnail (their small variant: see below). The new file is stored first, then swapped under the row lock (the account for the avatar, the dog for its photo, `FOR UPDATE`): of two uploads at once each erases the file it replaced, an upload racing the dog's deletion or the loss of the right erases its own file and answers like the dog's absence (404 `dog.not_found`) or the refusal (403), and the previous file is erased after the commit.
- **No profile cover** (V2 spec §4.1, [ADR 0069](../docs/adr/0069-profile-cover-removal-and-file-erasure.md)): `PUT` and `DELETE /api/v1/me/cover` no longer exist (404), and `coverUrl`, `coverThumbnailUrl`, `coverPlaceholder` left `MeResponse` and `PublicUserResponse`. The covers already uploaded are erased by `CoverFileErasureJob` (see « Scheduled jobs »).
- `DELETE /api/v1/me/photo` → 204: clear the field, then erase the file after the commit; idempotent (nothing to delete is a 204 too). `DELETE /api/v1/dogs/{id}/photo` → 204, same, reserved like `PUT` to the primary owner and the co-owners (`DogAccess.CanEdit`; 403 `dog.forbidden` for a carer, 404 `dog.not_found`).
- `POST /api/v1/photos` (multipart `file`) → 201 `PhotoResponse { id, url, thumbnailUrl, width, height }`: a **draft**, i.e. a `Photo` row (table `photos`) not attached to any content yet (`souvenir_id` null); publishing a souvenir attaches drafts (below), and so does an organisation page (« Typed organizations and showcase pages »). A photo attached to either is no longer a draft: `PhotoQueries.Drafts()` and the filter of the partial index `ix_photos_created_at_drafts` both require `souvenir_id IS NULL AND organization_id IS NULL`. `width` and `height` are those of the cleaned original. At most 20 pending drafts per person (`Photos:MaxDraftsPerUser`): the 21st gets 409 `photo.draft_limit`; the count is taken under the account row lock, so simultaneous uploads cannot go past it, and the files of a refused upload are erased.
- `DELETE /api/v1/photos/{id}` → 204: deletes one of my drafts, row then its files. Someone else's draft, an attached photo or an unknown id: 404 `photo.not_found`.
- **Thumbnail.** Produced by `PhotoProcessor` in the same pass as the cleaning, from the cleaned bitmap (no second decoding, same one-at-a-time limit): at most `Photos:ThumbnailSide` (640) px on the long side, same proportions, same format as the original, no metadata. An image that already fits is not enlarged: its thumbnail is a copy of the cleaned original, stored under its own name. Extra memory: one bitmap of at most 640 × 640 (1.6 MB).
- **Small variants and placeholders (V2 P2.3).** Every photo also gets, in the same cleaning pass (same one-at-a-time limit), a small **variant** for lists and a blurred **placeholder**, exposed next to the full URL in every response that carries the photo. The contract change is additive: new nullable fields only.

  | Photo | Stored in | Variant (lossy WebP, never enlarged, proportions kept) | Response fields |
  | --- | --- | --- | --- |
  | Avatar | `users.photo_thumbnail_file_name`, `users.photo_placeholder` | covers a 256 px square (`Photos:AvatarVariantSide`), long side ≤ 512, quality 75 | `photoThumbnailUrl`, `photoPlaceholder` in `MeResponse`, `PublicUserResponse`, `UserSummaryResponse` (members, authors, participants…), `SearchMemberResponse`, `DemoAccountResponse` |
  | Dog photo | `dogs.photo_thumbnail_file_name`, `dogs.photo_placeholder` | as the avatar | `photoThumbnailUrl`, `photoPlaceholder` in `DogResponse`, `DogSummaryResponse` (feed, souvenirs, care requests…) |
  | `Photo` row (souvenirs, pages, drafts) | `photos.small_thumbnail_file_name`, `photos.placeholder` | **small thumbnail**: covers a 384 px square (`Photos:SmallThumbnailSide`), long side ≤ `Photos:ThumbnailSide` (640), quality 75; the 640 px thumbnail stays | `smallThumbnailUrl`, `placeholder` in `PhotoResponse`; the first photo of a page as `photoThumbnailUrl`, `photoPlaceholder` in `SearchOrganizationResponse` and `PlaceResponse` (null for carers and care requests) |

  The variant name sits on the row next to the original (like the thumbnail of a `Photo`), so a read path takes it in the same command as the original: no extra database round trip (the feed, `/places` and `/search` command counts are unchanged). Measured on the 334 photos of the demo pack (originals cleaned at 2,048 px, JPEG 90): avatars and dog photos 245 KB median → about 11 KB (p90 22 KB); souvenir and page photos, 640 px thumbnail 75–97 KB → small thumbnail 24–32 KB (p90 49–57 KB). **WebP** is about a third lighter than JPEG at the same quality, keeps transparency, and is displayed by `expo-image` on iOS and Android.

  The **placeholder** is a [ThumbHash](https://evanw.github.io/thumbhash/) (`Features/Photos/ThumbHash.cs`, a port of the MIT reference encoder): the image reduced to at most 100 × 100, then hashed (alpha and proportions included), stored as the **standard Base64 of the hash bytes, with padding** (at most 25 bytes, 36 characters, column `varchar(64)`). The app passes it as is: `<Image placeholder={{ thumbhash: photo.placeholder }} source={…} />`. A placeholder never makes an upload fail: if it cannot be computed it is null; a variant that cannot be produced is null too.

  A variant is null for a photo stored before variants existed, until the backfill fills it (see « Scheduled jobs »). When the backfill finds no usable original (missing or undecodable), it writes the original's own name as the variant (the thumbnail's for a `Photo` row) and leaves the placeholder null, so that the photo is not tried again. **Deletion**: the variant is erased with its original on every path (replacement, `DELETE`, dog deletion, account deletion, draft purge, purge of removed content, demo data removal), after the commit like the others; a name listed twice is erased twice, harmlessly. Every path reads the names under the lock of the row that holds them (`FOR UPDATE`, inside the transaction of the deletion; `PhotoQueries.LockFileNamesAsync` for `Photo` rows), so a variant the backfill commits while the deletion runs is read and erased too, and a backfill that waited for the deletion finds the row gone and erases the file it stored.
- **Purge** (`DraftPhotoPurgeJob`, see « Scheduled jobs »): a draft older than `Photos:DraftLifetime` (24 h) is deleted, row and files.
- **Removed content** (`RemovedContentPurgeJob`, see « Scheduled jobs »): the files of the photos of a souvenir, a photo of a souvenir or a photo of an organisation page that an administrator removed are erased once every report on it is `Closed`, and at the latest `Photos:RemovedRetention` (90 days) after the removal; `Photo.PurgedAt` is set, the row stays, the copy kept with the report stays, and restoring is then 409 `report.content_purged`.
- **Files after the commit.** Every file is erased only after the transaction that drops its reference has committed (replacement, deletion, purge, account deletion).
- Every draft rule goes through `PhotoQueries.Drafts()` (`souvenir_id` and `organization_id` both null): a new kind of attachment adds its condition there, and to the filter of the partial index `ix_photos_created_at_drafts` that serves the purge. An attached photo is no longer a draft: `DELETE /photos/{id}` answers 404 `photo.not_found`, it does not count towards the 20 drafts and the purge never touches it.
- `POST /photos` (`uploadDraftPhoto`) is a sensitive write (rate limit below); the deletions are ordinary writes.

```bash
curl -s -X POST http://localhost:5080/api/v1/photos -H "Authorization: Bearer $TOKEN" -F file=@dog.jpg
# 201 {"id":"…","url":"/photos/….jpg","thumbnailUrl":"/photos/….jpg","width":2048,"height":1536}
curl -s -X DELETE http://localhost:5080/api/v1/photos/<id> -H "Authorization: Bearer $TOKEN"   # 204
```

Tests: `dotnet test --filter "FullyQualifiedName~Photos"` (`PhotoDraftTests`, `PhotoThumbnailTests`, `PhotoRemovalTests`, the S3 cases of `S3PhotoApiTests`, and for the variants `PhotoVariantProcessingTests` (sizes, weights, orientation, transparency), `ThumbHashTests` (header bytes, rounding, round trips through the reference decoder `ThumbHashDecoder`), `PhotoVariantApiTests` (fields in every response, null for older photos, account deletion), `PhotoVariantBackfillTests` and, for the removed cover, `CoverFileErasureTests`).

### Approximate area (V2, [ADR 0047](../docs/adr/0047-approximate-area-for-individuals.md))

A human may set an area: a commune (label) and a point. **The server never keeps the point it receives**: it snaps it to the centre of a cell of a fixed grid before anything is written, and only that centre is stored (`users.home_area`, `geography(Point, 4326)`), returned or used later (feed, map, care requests).

- `PUT /api/v1/me/home-area` `{ "latitude", "longitude", "label" }` → 200 `HomeAreaResponse { label, latitude, longitude, radiusMeters }`: the cell centre, and the radius of the circle to draw around it. Latitude in [-90, 90], longitude in [-180, 180], label of 2 to 80 characters once trimmed (stored trimmed; the API does not check it is a real commune). Otherwise 400 `validation.failed`, whose messages never contain the value sent. Setting it again replaces both.
- `DELETE /api/v1/me/home-area` → 204: clears the point and the label and, in the same transaction, turns the carer profile's « show me on the map » off (`showOnMap: false`); idempotent.
- `MeResponse.homeArea` (null without an area) gives the person their centre and radius; `PublicUserResponse.homeAreaLabel` gives others **the label only**, never a coordinate.
- The point and the label are set together or not at all: both are written by one `UPDATE`, and a database check (`ck_users_home_area_label_with_point`) refuses one without the other.
- Suspended account: the area is kept, changes get 403 `account.suspended`. Account deletion: the area goes with the `users` row.
- **Nothing raw in the logs.** No code logs the request; validation and JSON errors name the field without its value; EF Core runs without sensitive data logging. `HomeAreaTests` captures every log entry (Trace level, all categories) around accepted, refused and unreadable requests and looks for the digits of the sent position, as it does in the responses and in the database.

**Grid** (`Features/Users/HomeArea.cs`, `HomeAreaGrid`). Rows: latitude step = `HomeArea:CellSizeKm / 111.32` degrees, counted from the equator; the rows touching a pole stop at the pole. Columns: longitude step = `size / (111.32 × cos φ)` computed on the row's centre latitude, then widened just enough for a whole number of columns to fill the 360° of the row (at most +0.01 % at the pilot's latitude): columns meet exactly at the antimeridian, so 180° and -180° fall in the same cell, and a row near a pole is a single cell. The centre depends only on the row and column numbers: every point of a cell gives exactly the same centre, and two points of the same cell cannot be told apart. `radiusMeters` is half the cell diagonal, measured on the WGS 84 ellipsoid with the largest metres-per-degree found in the cell and rounded up to the metre, so the circle always contains the cell, hence the true position: about 1,414 m for 2 km (1,415 m at Seppois-le-Haut, 1,410 m at the equator).

**Settings**, read and brought back into range at startup (an unreadable value prevents the start):

| Key | Default | Purpose |
| --- | --- | --- |
| `HomeArea:CellSizeKm` | 2 (1 to 10, clamped) | Side of a cell. Changing it only affects later writes: stored centres stay those of the old grid, and their `radiusMeters` is computed with the current size |
| `Map:DefaultLatitude`, `Map:DefaultLongitude` | 47.5339, 7.1844 (Seppois-le-Haut) | Reader's point without a position or an area; read by the feed when the reader has no area, and by the map (`GET /places`) whenever the request has no position |

```bash
curl -s -X PUT http://localhost:5080/api/v1/me/home-area -H "Authorization: Bearer $TOKEN" \
  -H 'Content-Type: application/json' -d '{"latitude":47.5312,"longitude":7.1859,"label":"Seppois-le-Haut"}'
# 200 {"label":"Seppois-le-Haut","latitude":47.5296…,"longitude":7.1845…,"radiusMeters":1415}  (cell centre, not the point sent)
curl -s -X DELETE http://localhost:5080/api/v1/me/home-area -H "Authorization: Bearer $TOKEN"   # 204
```

Tests: `dotnet test --filter "FullyQualifiedName~HomeArea"` (`HomeAreaTests`: endpoints, storage, logs, deletion, suspension, settings, migration; `HomeAreaGridTests`: the grid, with distances measured by PostGIS on the ellipsoid).

Photos are served without authentication at `/photos/{fileName}` (outside `/api/v1`, random names impossible to guess) with `Cache-Control: private, max-age=31536000, immutable`, a strong `ETag` (the file name in quotes; a matching `If-None-Match` is answered `304 Not Modified` without a body, and a name that does not exist stays 404 whatever the validator), `X-Content-Type-Options: nosniff` and `Content-Security-Policy: default-src 'none'; sandbox`. The cache can last a year because **a file is never rewritten under its name**: every write of the storage (upload, replacement, thumbnail, demo data) goes through `IPhotoStorage.SaveAsync`, which creates a new random 128-bit name (`FileMode.CreateNew` on disk, a new key in a bucket); a replaced photo has a new name and the old address answers 404. The cache stays `private` ([ADR 0046](../docs/adr/0046-multiple-photos-and-object-storage.md) point 8: no shared cache or CDN yet); a device that already holds a photo that was removed since may keep it until its own cache is cleared. `Range` requests are not supported (the whole file is sent, as before). **`photoUrl` is a path relative to the API origin**, for example `/photos/3f2a….jpg`: the app prefixes it with the API base URL (`http://localhost:5080` + `photoUrl`). Files are written to `Storage:Local:Path` (`./data/photos` by default, relative to `src/Uzu.Api/`, ignored by git), or to an S3 bucket with `Storage:Provider=S3` (see « S3 photo storage »). Deleting a file never throws an exception (`IPhotoStorage.DeleteAsync`): a failure is logged as a warning and the file stays on disk, without making the request fail.

### Rich profile, carer profile and walk buddies (V2)

A human's profile (spec V2 §4.5) gains an « À propos » of up to 1,000 characters, interests, « Membre depuis », « Actif récemment », statistics and a « Je peux garder des chiens » block.

- `PATCH /api/v1/me`: V1 + `bio` (1,000 characters at most), `interestTags` (`InterestTag`, at most 8, no duplicates, kept in the order sent; an empty list clears them) and `showLastActive` (true by default). Beyond: 400 `validation.failed`. `MeResponse` gains `interestTags` and `showLastActive`.
- `GET /api/v1/users/{id}` → `PublicUserResponse`: V1 + `homeAreaLabel`, `interestTags`, `memberSince` (date of account creation, Paris), `activeRecently`, `stats { walksDone, walkBuddies }`, `carerProfile` (null when absent, not available, or while the account is suspended) and `dogs`. Never the e-mail, the point of the area or the last active date. A hidden person (block either way) answers 404 `user.not_found`, like an unknown one. Friends and social proof: see « Friends, friend requests and social proof » below. `reviews { count, average }` (see « Reviews after a care ») is always present (`count` 0 and `average` null without a published review); `canMessage`: whether the viewer can open a direct conversation with the person (`ContactRules`, see « Conversations »), false on one's own profile.
- **« Actif récemment ».** `AccountStatusMiddleware` writes `users.last_active_on` (a Paris date, never a time) on the first authenticated request of the day; the `UPDATE` repeats the condition, so the row is written at most once a day. `activeRecently` is true when that date is at most 7 days old **and** `showLastActive` is true; the date itself is never exposed (`UserActivity`).
- **Walk done and walk buddies** (`Features/Users/UserStats.cs`, the single definition, to reuse): a walk is done when it has started (`startsAt <= now`) and is not `Cancelled`; a person did it when they are its organizer or the human of an `Accepted` registration (one presence per walk and person, whatever the number of dogs). A walk buddy is another person present on a walk done, with no date limit; deleted accounts drop out (their registrations go, their walks lose their organizer) and people hidden for the person are excluded through `BlockQueries`. Composable queries: `UserStats.WhereDone(walks, now)`, `PresencesOnWalksDone(db, now)` (`WalkPresence { walkId, userId, startsAt }`), `WalkIdsDoneBy(db, userId, now)`, `WalkBuddiesOf(db, userId, now)` (`WalkBuddyRow { userId, sharedWalks, lastSharedWalk }`), and the two counts. The buddy count on a profile is the one its owner sees in their own list, whoever looks.
- `GET /api/v1/me/walk-buddies?limit` (20 by default, 1 to 50) → `[WalkBuddyResponse { user, sharedWalks }]`, most shared walks first, then most recent shared walk. For oneself only.
- **Carer profile** (`carer_profiles`, one row per human, deleted with them; ADR 0053, 0054):
  - `GET /api/v1/me/carer-profile` → `CarerProfileResponse { isAvailable, showOnMap, careKinds, places, acceptedSizes, housing, hasEnclosedGarden, otherAnimals, usualDays, note, updatedAt }`; without a profile, an empty one (`isAvailable: false`, empty lists and texts, `updatedAt: null`), no error.
  - `PUT /api/v1/me/carer-profile` replaces it entirely (omitted lists and texts become empty, `housing` null) and returns it. `careKinds` (`CareKind`), `places` (`CarePlace`), `acceptedSizes` (`DogSize`) and `usualDays` (.NET `DayOfWeek` names, `Monday` … `Sunday`) refuse duplicates and are stored in a stable order (enum order; days from Monday). `otherAnimals` ≤ 200 and `note` ≤ 500 characters, trimmed. `isAvailable: true` without a care kind or an accepted size: 400 `validation.failed`. `showOnMap: true` without an area: 409 `carer.home_area_required` (the user row is locked first, so a concurrent `DELETE /me/home-area` cannot leave a carer on the map without an area).
  - `DELETE /api/v1/me/carer-profile` → 204, idempotent.
  - `showOnMap` is off by default; the map is `GET /places` (below), which requires an available profile, `showOnMap`, an area, an active account and no block.
- **Suspension and deletion** (spec V2 §4.16): a suspended account keeps everything (writes refused with 403 `account.suspended`); its public profile stays visible, without `carerProfile`, which comes back on reinstatement. Account deletion deletes the carer profile; interests, last activity and `showLastActive` go with the `users` row.
- Migration `AddRichProfiles`: `users.interest_tags` (`text[]`), `users.last_active_on` (`date`), `users.show_last_active` (true for existing members), `users.bio` widened to 1,000, table `carer_profiles`. Its `Down` cuts longer bios to 500 characters before narrowing the column.

```bash
curl -s -X PATCH http://localhost:5080/api/v1/me -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' \
  -d '{"bio":"Deux chiens, un vélo.","interestTags":["Hiking","Canicross"],"showLastActive":true}'
curl -s -X PUT http://localhost:5080/api/v1/me/carer-profile -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' \
  -d '{"isAvailable":true,"careKinds":["OneOffWalk","DayCare"],"acceptedSizes":["Small","Medium"],"usualDays":["Saturday","Sunday"],"housing":"House","hasEnclosedGarden":true}'
curl -s http://localhost:5080/api/v1/me/walk-buddies?limit=5 -H "Authorization: Bearer $TOKEN"
curl -s http://localhost:5080/api/v1/users/<id> -H "Authorization: Bearer $TOKEN"   # stats, activeRecently, carerProfile…
```

Tests: `dotnet test --filter "FullyQualifiedName~Users"` (`RichProfileTests`, `CarerProfileTests`, `UserStatsTests`, `LastActiveTests`, plus the earlier profile and area tests).

### Rich dog profile and dog buddies (V2)

A dog (spec V2 §4.9) gains « Il adore » fields, a legal category and a list of buddies.

- **Fields** (`dogs.favorite_toy`, `favorite_treat`, `favorite_terrain`, `legal_category`): `DogResponse` gains `favoriteToy`, `favoriteTreat`, `favoriteTerrain` (null when not filled in) and `legalCategory` (`DogLegalCategory`: `None` by default, `Category1`, `Category2`). `myRole` and `members[].isPrimary` are described in « Dog roles » above.
- **Edit.** `PATCH /api/v1/dogs/{id}` accepts them, as the V1 fields: an omitted field is left unchanged; `null` or a blank string clears a favourite (stored trimmed, 60 characters at most each, otherwise 400 `validation.failed` on the field, and nothing is saved); `legalCategory` has no empty value (`null` leaves it unchanged, `None` resets it). `POST /dogs` does not take them (spec §5 lists only `PATCH`). Editing is reserved to the owners, primary or co-owner (`DogAccess.CanEdit`; 403 `dog.forbidden` otherwise, a regular carer included, which is also what the category rule « only an owner sets it » gives).
- **`DogSummaryResponse { id, name, photoUrl, size, legalCategory }`** (`DogSummaryResponse.From(dog)`), the compact dog to reuse in souvenirs, the feed and the map. The category drives the « Laisse et muselière obligatoires » reminder shown by the app.
- **Buddies.** `GET /api/v1/dogs/{id}/buddies?limit` (6 by default, 1 to 20) → `[DogBuddyResponse { dog: DogSummaryResponse, sharedWalks }]`: the other dogs with an `Accepted` registration on a walk done where this dog also had one, with no date limit, most shared walks first, then the most recent shared walk (`Features/Dogs/DogBuddies.cs`). « Walk done » is `UserStats.WhereDone` (started and not cancelled), not a second definition. Readable by any member.
- **Blocking** (ADR 0048). Through `BlockQueries.HiddenUserIds`: a buddy dog all of whose humans are hidden for the viewer (a block in either direction) is left out; a dog with at least one visible human stays, as in `GET /dogs/{id}`. A dog that is itself hidden for the viewer answers 404 `dog.not_found`, exactly like an unknown dog.
- Migration `AddDogFavorites`: four columns on `dogs`; existing dogs get no favourite and the category `None`; `Down` drops them.

```bash
curl -s -X PATCH http://localhost:5080/api/v1/dogs/<dogId> -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' \
  -d '{"favoriteToy":"Balle verte","favoriteTreat":"Fromage","favoriteTerrain":"Forêt","legalCategory":"Category2"}'
curl -s "http://localhost:5080/api/v1/dogs/<dogId>/buddies?limit=6" -H "Authorization: Bearer $TOKEN"
```

Tests: `dotnet test --filter "FullyQualifiedName~Dogs"` (`DogFavoritesTests`, including the migration round trip; `DogBuddiesTests`).

### Friends, friend requests and social proof (V2)

Friendship is mutual and starts with a request ([ADR 0056](../docs/adr/0056-friends-and-friend-requests.md), spec V2 §4.6). A friend request is the **only** request between members: it carries an optional short message, and accepting it makes the two people friends (there is no separate "message request"); accepting also opens the pair's direct conversation (see « Conversations »).

- **Table `friendships`** (`Features/Friends/Friendship.cs`): one row per pair, whatever the direction (`pair_key` = both ids sorted, `{smaller}_{larger}` in `N` format, unique). `status` is `Pending` then `Accepted`; `message` (300 characters at most), `message_removed_at` (removed by an administrator), `created_at`, `accepted_at`, `ignored_at` (ignored by its addressee, or created already ignored because of a block). Indexes on (`addressee_id`, `status`) and (`requester_id`, `status`); deleted with either person.
- **Send** `POST /friend-requests { userId, message? }` → 200 `FriendRequestResultResponse { friendshipId, state }`, `state` = `RequestSent`, or `Friend` when the other person had already asked me (pending or ignored: a crossing request accepts theirs, and they get `friend_accepted`; their request's message then mine open the direct conversation). Errors: 409 `friend.self`, 404 `user.not_found` (unknown or deleted; a hidden person is **not** an error), 400 `validation.failed` (message over 300 characters; a blank message is stored as none), 409 `friend.already_requested` (my request to them exists, ignored included), 409 `friend.already_friends`, 409 `friend.pending_limit` (at most `Friends:MaxPendingSent` = 30 pending sent requests, ignored included; accepting or cancelling frees one).
- **Accept** `POST /friend-requests/{id}/accept` → 200 `{ friendshipId, state: "Friend" }`, by the addressee only, even for a request they ignored. **Ignore** `POST /friend-requests/{id}/ignore` → 204, silent and idempotent. **Cancel** `DELETE /friend-requests/{id}` → 204, by the sender, while pending (ignored included); a new request is possible afterwards (a new row, notified again). **Remove** `DELETE /friends/{userId}` → 204, by either, silent, the row disappears. Anything else (not the addressee, not the sender, not pending, not friends, unknown id): 404 `friend.not_found`.
- **Lists** (opaque cursor: `before` and `limit`, 50 by default, 1 to 100 → `{ items, next }`; send `next` back unchanged; a malformed cursor or one from another list: 400 `request.invalid`; `Common/PageCursor.cs`, reusable by the next V2 lists):
  - `GET /me/friends` and `GET /users/{id}/friends` → `FriendPageResponse { items: [FriendResponse { friendshipId, user, friendsSince }], next }`, most recent friendship first. Another person's list is reserved to that person and their friends: 403 `friend.list_private` otherwise; 404 `user.not_found` for an unknown, deleted or hidden person.
  - `GET /me/friend-requests?direction=Received|Sent` → `FriendRequestPageResponse { items: [FriendRequestResponse { id, direction, user, message, createdAt }], next }`, most recent first. **`Received` excludes the requests I ignored; `Sent` includes the requests others ignored**, so a sender never sees an ignore. For the same reason `Sent` keeps the requests to people who blocked the sender, and leaves out the people the sender blocked (ADR 0072). `message` is null when there is none or once removed. `direction` is required.
  - `GET /me/friend-suggestions?limit` (20 by default, 1 to 50) → `[FriendSuggestionResponse { user, reason, walksTogether, mutualFriendCount }]`: people I walked with (`WalkedTogether`), then friends of friends (`FriendsOfFriends`); sorted by walks together, then friends in common; never me, my friends, anyone with a request in either direction (ignored included), hidden or suspended people (`FriendSuggestions.cs`). No way to dismiss a suggestion in V2.
- **Profile** `GET /users/{id}` gains `friendCount` (visible to every member; suspended accounts and people hidden for the viewer are not counted), `friendshipState` (`None`, `RequestSent`, `RequestReceived`, `Friend`; a request I ignored counts as `None`, while its sender still sees `RequestSent`), `friendshipId` (null with `None`) and `socialProof` (null on one's own profile): `{ mutualFriendCount, mutualFriends (≤ 3), walksTogether, friendsWhoWalkedWith { count, friends (≤ 3) } }` (`SocialProof.cs`). Names are sorted by display name. Walks together are the intersection of `UserStats.WalkIdsDoneBy` for both people; "walked with" are my friends among the person's `UserStats.WalkBuddiesOf`.
- **Blocking never shows** (ADR 0048). A request to someone who blocked me, or whom I blocked, answers exactly like a success (`RequestSent`), creates a row already ignored and notifies nobody; if they had asked me, their request stays ignored and no friendship is created. Asking again (409 `friend.already_requested`) and cancelling (204) answer as for any ignored request. Accepting or ignoring between two people one of whom blocked the other: 404 `friend.not_found`. **`POST /blocks`** deletes the friendship and the blocker's request, and turns the blocked person's request into an ignored one, in the block's transaction; unblocking recreates nothing. Hidden people never appear in friend lists, request lists (except, in `Sent`, someone who blocked the sender: ADR 0072), counts shown to the viewer, suggestions or social proof.
- **Concurrency.** Every friend write (and `POST /blocks`) first locks both account rows, in id order, `FOR NO KEY UPDATE` (`FriendshipWrites.LockPairAsync`), then reads and changes the pair's row. That serialises everything on one pair (two crossing requests give one request then one friendship; accept, cancel, ignore, remove and block racing each other leave the state of the one that ran first) and every request sent by one person (the cap holds under concurrent sends); the unique `pair_key` is the backstop. Account rows are always taken first and in the same order: no deadlock with the account, dog and walk locks (ADR 0037).
- **Rate limits.** `sendFriendRequest` and `acceptFriendRequest` are sensitive writes (see « Hardening »): cancelling then resending is bounded by them and by the cap.
- **Notifications** `friend_request` (to the addressee, link `uzu://friends`; never for a request created ignored) and `friend_accepted` (to the sender, link `uzu://users/{id}` of who accepted; also for a crossing request), preference `social`.
- **Reports.** The message of a request is reportable by its addressee (`contentKind: "FriendRequest"`, `contentId` = the friendship id; `FriendRequestReportableContent`); removal sets `message_removed_at` and keeps the request, or the friendship, without its message; restore clears it. A request without message, or one whose sender is hidden, answers 404 `friend.not_found`.
- **Suspension and deletion** (spec V2 §4.16). A suspended account keeps its friendships and requests, but disappears from others' lists, counts, suggestions and social proof (its profile stays visible, with the real `friendshipState`), and receives nothing (its devices are removed); reinstatement brings everything back. Account deletion deletes its friendships and requests on both sides.
- Migration `AddFriendships`: table `friendships` and `notification_preferences.social` (true for existing rows); `Down` drops both.

**`FriendQueries` is the mandatory path** (`Features/Friends/FriendQueries.cs`) for every "is this a friend?" test and every « Amis seulement » audience (souvenirs, feed, care ranking, conversations). A friend is the other person of an `Accepted` row whose account is active and who is not hidden; suspended people and blocks are already applied. Never read `db.Friendships` for that: a pending or ignored request is not a friendship.

| You have | Use |
| --- | --- |
| Two known people (can this reader see a « Amis seulement » souvenir, may these two write to each other, may I read this friend list) | `await FriendQueries.AreFriendsAsync(db, a, b, ct)`: symmetric; false while either account is suspended or either blocked the other |
| A query (souvenirs of my friends, the « Mes amis » feed filter, friends first in a ranking) | `var friends = FriendQueries.FriendIdsOf(db, me);` then `query.Where(x => friends.Contains(x.AuthorId))` (an `IQueryable<Guid>`, evaluated by the database; keep it in a local variable, EF Core cannot translate the method call inside a lambda) |
| Someone else's friends shown to a viewer (their list, their count, mutual friends) | `FriendQueries.FriendIdsOf(db, userId, viewerId)` (also removes the people hidden for the viewer), `FriendQueries.MutualFriendIds(db, viewerId, otherId)` |
| Aggregates over the graph (mutual friend counts per person) | `FriendQueries.AcceptedEdges(db)`: both directions of every accepted row, no rule applied; combine with `FriendIdsOf` |
| The state shown on a profile | `await FriendQueries.ViewAsync(db, viewerId, otherId, ct)` → `FriendshipView { State, FriendshipId }` |

Conversations: an accepted friendship is one of the three links of `ContactRules` (decided by its status alone, so a friend's suspension keeps the contact, as for a shared walk or care); accepting a request (`AcceptFriendRequest`, and the crossing branch of `SendFriendRequest`) opens the direct conversation and places the request message in it (if any and not removed, authored by the requester, dated at acceptance; in a crossing, the waiting request's message then the new one); removing a friend closes sending unless a walk or a care is shared.

```bash
curl -s -X POST http://localhost:5080/api/v1/friend-requests -H "Authorization: Bearer $ALICE" -H 'Content-Type: application/json' \
  -d '{"userId":"<bobId>","message":"On se balade samedi ?"}'          # {"friendshipId":"…","state":"RequestSent"}
curl -s "http://localhost:5080/api/v1/me/friend-requests?direction=Received" -H "Authorization: Bearer $BOB"
curl -s -X POST http://localhost:5080/api/v1/friend-requests/<friendshipId>/accept -H "Authorization: Bearer $BOB"
curl -s "http://localhost:5080/api/v1/me/friends?limit=20" -H "Authorization: Bearer $ALICE"
curl -s "http://localhost:5080/api/v1/me/friend-suggestions" -H "Authorization: Bearer $ALICE"
curl -s http://localhost:5080/api/v1/users/<bobId> -H "Authorization: Bearer $CAROL"   # friendCount, friendshipState, socialProof
```

Tests: `dotnet test --filter "FullyQualifiedName~Friends|FullyQualifiedName~Block"` (`FriendRequestTests` with the races and the migration round trip, `FriendRemovalTests`, `FriendBlockTests`, `FriendSuggestionTests`, `SocialProofTests`, `FriendNotificationTests`, `FriendAccountTests`).

### Souvenirs and galleries (V2)

A souvenir is the single content object of V2 ([ADR 0051](../docs/adr/0051-souvenirs-and-feed.md), spec V2 §4.7): a text, 1 to 6 photos and up to 10 tagged dogs. It shows on its author's profile, on the page of each tagged dog, and in the feed and in the care journal. Galleries are not a separate upload: they are derived from souvenir photos ([ADR 0046](../docs/adr/0046-multiple-photos-and-object-storage.md)).

- **Tables** (`Features/Souvenirs/Souvenir.cs`, migration `AddSouvenirs`): `souvenirs` (`author_id` deleted with the author, `text` ≤ 1,000, `walk_id` set to null if the walk goes, `show_in_feed`, `audience`, `area` cell centre with a GiST index, `created_at`, `edited_at`, `removed_at`, `paw_notified_at` (last paw notification); indexes on `created_at` and (`author_id`, `created_at`)), `souvenir_dogs` (key (`souvenir_id`, `dog_id`), deleted with the souvenir or the dog, `tagged_by_id` set to null when that account is deleted), and `photos.souvenir_id` (deleted with the souvenir; index (`souvenir_id`, `position`)). `care_id` (the care journal) comes from `AddCareLifecycle`. The migration's `Down` turns attached photos back into drafts (the purge then erases them, files included).
- **Publish** `POST /souvenirs { text?, photoIds, dogIds?, walkId?, showInFeed?, audience? }` → 201 `SouvenirResponse`.
  - `photoIds`: 1 to 6 of my drafts, no duplicates; each photo takes its `position` from its index (otherwise 400 `validation.failed`). A photo that is not one of my drafts (someone else's, unknown, already attached): 404 `photo.not_found`, and nothing is attached.
  - `dogIds`: at most 10, no duplicates (400). A dog I may not tag: 403 `dog.forbidden`; an unknown dog, or one all of whose humans are hidden for me: 404 `dog.not_found`. Who may tag is `DogAccess.CanTagAsync` (`Features/Dogs/DogAccess.cs`, the rights matrix): an owner or a regular carer of the dog, or its one-off carer from the start of a care that is not cancelled until 24 h after its end.
  - `walkId`: a walk I attended (organizer or human of an `Accepted` registration) that has started and is not cancelled (« walk done », `UserStats`); otherwise, unknown walk included, 409 `souvenir.walk_not_attended`.
  - **Area** (`souvenirs.area`, never returned): the cell (`HomeAreaGrid`) of the linked walk's meeting point, otherwise the author's area at publication (already a cell centre), otherwise null. The feed uses it.
  - `audience`: `Members` (« Tous les membres », default) or `Friends` (« Amis seulement »); `showInFeed` true by default.
  - Concurrency: the account row is locked (`FOR NO KEY UPDATE`, as account deletion and suspension take it), then the photo rows (`FOR UPDATE`, by id), which are read again as drafts of the author under the lock: the draft purge, a draft deletion or a second publication with the same photo either finished first (404) or waits and finds the photo attached.
- **Read** `GET /souvenirs/{id}` → `SouvenirResponse { id, author, text, photos[], dogs[] (DogSummaryResponse), walk { id, title, startsAt } | null, careId (the care whose journal it belongs to, or null), createdAt, editedAt, showInFeed, audience }`. Photos are in order, without those removed by an administrator; a tagged dog all of whose humans are hidden for the reader is left out. The response ends with `pawCount`, `pawedByMe` and `commentCount` (below).
- **Edit** `PATCH /souvenirs/{id} { text?, showInFeed?, audience? }` (omitted or null: unchanged; `""` clears the text; changing the text sets `editedAt`), **delete** `DELETE /souvenirs/{id}` → 204, **remove a photo** `DELETE /souvenirs/{id}/photos/{photoId}` → 204: the author only, otherwise 403 `souvenir.forbidden` (a souvenir the caller cannot see is 404 first). The last photo cannot be removed: 409 `souvenir.last_photo` (the souvenir row is locked, so two removals at once cannot both pass); a photo of another souvenir, or one removed by an administrator: 404 `photo.not_found`. **Deleting is immediate and complete**: photos and tags go by cascade (paws and comments too) and the files are erased right after the commit; a report on it keeps its copy and answers 409 `report.no_content` to removal and restore. The 90-day retention only concerns content removed by an administrator.
- **Remove a tag** `DELETE /souvenirs/{id}/dogs/{dogId}` → 204: the author, or an owner (primary or co-owner, not a carer) of that dog (`DogAccess.CanRemoveTagAsync`); anyone else 403 `souvenir.forbidden`; a dog not tagged in it: 404 `dog.not_found`.
- **Lists** (opaque cursor, `before` and `limit` 50 by default, 1 to 100 → `{ items, next }`; a malformed cursor or one from another list: 400 `request.invalid`):
  - `GET /users/{id}/souvenirs`, `GET /dogs/{id}/souvenirs` → `SouvenirPageResponse`, newest first (key (`createdAt`, `id`)).
  - `GET /users/{id}/photos` (the photos of the person's souvenirs), `GET /dogs/{id}/photos` (the photos of the souvenirs that tag the dog) → `GalleryPageResponse { items: [GalleryPhotoResponse { photo, souvenirId }], next }`: newest souvenir first, then each souvenir's photos in their order; the cursor (`PageCursor.Encode(list, position, rank)`) can stop in the middle of a souvenir. A removed photo is left out.
  - The person or the dog must be visible: 404 `user.not_found` (unknown, deleted, hidden) or `dog.not_found` (unknown, or all its humans hidden). A suspended person exists (their profile stays visible) but shows no souvenir.
- **Who sees a souvenir** (`Features/Souvenirs/SouvenirQueries.cs`, the mandatory path): not removed, author active (not suspended) and not hidden for the reader (`BlockQueries`), and the audience allows it: `Members`, anyone; `Friends`, the author, their friends (`FriendQueries`) and the humans of the tagged dogs, whatever their role (they are told by `dog_tagged`). An invisible souvenir answers 404 `souvenir.not_found`, byte for byte like an unknown id, and is absent from every list and gallery. Unfriending, blocking, suspending, removing or changing the audience takes effect on the next read.
- **Reports** (spec §4.3): kinds `Souvenir` (`SouvenirReportableContent`) and `Photo` (`PhotoReportableContent`, souvenir case). Removing a souvenir hides it at once from everyone, its author included (lists, galleries, lookups); removing a photo takes it out of its souvenir and of the galleries, and it no longer counts for « last photo ». Restoring brings them back, unless the files were erased (`RemovedContentPurgeJob` sets `photos.purged_at`; a souvenir is then purged as soon as one of its photos is).
- **Suspension and deletion** (spec §4.16): a suspended author's souvenirs and photos are hidden (404, absent from lists and galleries) and come back on reinstatement; nothing is deleted. Account deletion deletes the souvenirs and their photos, files included.
- `createSouvenir` is a sensitive write (« Hardening »). Publishing sends `dog_tagged` (below).

| You need | Use |
| --- | --- |
| Can this viewer read this souvenir (paws, comments, journal, a report) | `await SouvenirQueries.CanReadAsync(db, souvenirId, viewerId, ct)` |
| A list of souvenirs (feed, journal, a profile) | `SouvenirQueries.VisibleTo(db, viewerId).Where(…)`, then `SouvenirQueries.LoadAsync(db, viewerId, orderedQuery, ct)` for the responses |
| Photos of visible souvenirs | `SouvenirQueries.VisiblePhotos(db, viewerId)` |
| May this person tag this dog | `DogAccess.CanTagAsync(db, dogId, userId, at, ct)` (or `TaggableAmongAsync` for several) |

```bash
P1=$(curl -s -X POST http://localhost:5080/api/v1/photos -H "Authorization: Bearer $ALICE" -F file=@lac.jpg | jq -r .id)
curl -s -X POST http://localhost:5080/api/v1/souvenirs -H "Authorization: Bearer $ALICE" -H 'Content-Type: application/json' \
  -d '{"text":"Tour du lac avec Oslo","photoIds":["'$P1'"],"dogIds":["<dogId>"],"walkId":"<walkId>","audience":"Friends"}'
curl -s "http://localhost:5080/api/v1/users/<aliceId>/souvenirs?limit=20" -H "Authorization: Bearer $BOB"
curl -s "http://localhost:5080/api/v1/dogs/<dogId>/photos" -H "Authorization: Bearer $BOB"
curl -s -X PATCH http://localhost:5080/api/v1/souvenirs/<id> -H "Authorization: Bearer $ALICE" -H 'Content-Type: application/json' -d '{"audience":"Members"}'
```

Tests: `dotnet test --filter "FullyQualifiedName~Souvenirs"` (`SouvenirTests` with the migration round trip, `SouvenirTagTests`, `SouvenirVisibilityTests`, `GalleryTests`, and for paws and comments `ReactionTests`, `CommentTests`).

### Paws and comments on souvenirs (V2)

Specification §4.7, §4.15, ADR 0051. A paw or a comment always goes through `SouvenirQueries.CanReadAsync`: a souvenir the caller cannot read answers 404 `souvenir.not_found`, byte for byte like an unknown id, for every call below.

- **Tables** (migration `AddReactionsAndComments`; `Down` drops both): `souvenir_reactions` (`Features/Souvenirs/SouvenirReaction.cs`; key (`souvenir_id`, `user_id`), so one paw per person and souvenir; deleted with the souvenir or the account; index on `user_id`) and `comments` (`Comment.cs`; `author_id` set to null when the account is deleted, `text` 1 to 500, `created_at`, `removed_at`; index (`souvenir_id`, `created_at`), deleted with the souvenir).
- **Paws** (`ReactionEndpoints.cs`): `PUT /souvenirs/{id}/paw` and `DELETE /souvenirs/{id}/paw` → 204, both idempotent (a second `PUT` neither changes nor notifies anything; `DELETE` without a paw is not an error). `GET /souvenirs/{id}/paws?limit` → `UserSummaryResponse[]`, newest paw first, not paged (`limit` 1 to 100, 50 by default, otherwise 400 `validation.failed`).
- **Comments** (`CommentEndpoints.cs`): `POST /souvenirs/{id}/comments { text }` → 201 `CommentResponse { id, author, text, createdAt, isMine }` (1 to 500 characters once trimmed, else 400 `validation.failed`; `author` is null when the account is gone). `GET /souvenirs/{id}/comments?before&limit` → `{ items, next }`: the most recent comments are loaded first and returned **oldest first**; `next` (null on the last page) is sent back as `before` to get the older ones; a malformed cursor, or one of another souvenir or list, is 400 `request.invalid`. `DELETE /souvenirs/{id}/comments/{commentId}` → 204 for the comment's author or the souvenir's author (403 `comment.forbidden` otherwise; unknown, removed or hidden comment: 404 `comment.not_found`); the comment is erased at once.
- **Counts** in `SouvenirResponse` (`SouvenirQueries.LoadAsync`, three grouped queries whatever the number of souvenirs): `pawCount` and `commentCount` are what the reader sees, `pawedByMe` is their own paw. They exclude, through `SouvenirQueries.VisiblePaws` and `VisibleComments` (the mandatory path for paws and comments, like `VisibleTo` for souvenirs): people hidden for the reader (a block in either direction; two readers may therefore see different counts, which is the specification's rule), suspended accounts (their paws and comments are kept and come back on reinstatement), and removed comments. A comment without author (deleted account) stays visible and counted.
- **Account deletion**: the person's paws are deleted; their comments on other souvenirs stay without author (foreign key `SET NULL`); their souvenirs take their paws and comments with them.
- **Reports**: kind `Comment` (`CommentReportableContent`), readable by the readers of the souvenir who can see the comment; the copy is its text. Removal sets `removed_at` and hides it at once (list and `commentCount`), restoring brings it back. A comment deleted by its author keeps only the report's copy (409 `report.no_content`).
- **Notifications** (`SouvenirSocial.cs`, preference `social`, never to the person who acted, sent after the commit, link `uzu://souvenirs/{id}`, `data.souvenirId`):

| `type` | Recipients | Title | Text |
| --- | --- | --- | --- |
| `souvenir_pawed` | Souvenir author | Nouvelle patte | « {nom} a mis une patte à ton souvenir. » or « {nom} et {n} autres ont mis une patte à ton souvenir. » (« 1 autre » for one) |
| `souvenir_commented` | Souvenir author | Nouveau commentaire | « {nom} : {début du commentaire, 120 caractères} » |
| `dog_tagged` | Humans (all roles) of the tagged dogs, except the author, people hidden for the author and suspended accounts; once per person | Nouveau souvenir | « {nom} a identifié {chien} dans un souvenir. » (« Oslo et Nala », « Oslo, Nala et Fido » when several of their dogs are tagged) |

  Paws are grouped by the hour: a new paw notifies only if `souvenirs.paw_notified_at` is null or at least an hour old; the date is claimed with a conditional `UPDATE`, so two paws at once notify once. `{n}` counts the other people (visible to the author) whose paw is newer than the previous notification. Taking a paw back and giving it again counts as a new paw, still grouped.
- **Locks**: a paw or a comment locks the account row (`FOR NO KEY UPDATE`, like publishing a souvenir) then the souvenir row (`FOR KEY SHARE`), so a concurrent account or souvenir deletion cannot make the insert fail on a foreign key.
- `pawSouvenir` and `createComment` are sensitive writes (« Hardening »).

| You need | Use |
| --- | --- |
| The paws / comments a viewer may see (list, count) | `SouvenirQueries.VisiblePaws(db, viewerId)` / `VisibleComments(db, viewerId)`, on a souvenir already checked with `CanReadAsync` or `VisibleTo` |

```bash
curl -s -X PUT http://localhost:5080/api/v1/souvenirs/<id>/paw -H "Authorization: Bearer $BOB"
curl -s http://localhost:5080/api/v1/souvenirs/<id>/paws -H "Authorization: Bearer $ALICE"
curl -s -X POST http://localhost:5080/api/v1/souvenirs/<id>/comments -H "Authorization: Bearer $BOB" -H 'Content-Type: application/json' -d '{"text":"Quelle belle balade"}'
curl -s "http://localhost:5080/api/v1/souvenirs/<id>/comments?limit=20" -H "Authorization: Bearer $ALICE"
```

Tests: `dotnet test --filter "FullyQualifiedName~Reaction|FullyQualifiedName~Comment|FullyQualifiedName~Social"`.

### News feed (V2)

Specification §4.8, ADR 0051. `Features/Feed/`: the feed is computed on read (`FeedQueries`), with no copy per reader.

- **Endpoint**: `GET /feed?lat&lng&filter&before&limit` → `FeedPageResponse { items, next }`, newest first. `filter` is `All` (default), `Nearby` (« Autour de moi ») or `Friends` (« Mes amis »); `limit` 20 by default, 50 at most (400 `validation.failed` beyond). `next` (null on the last page) is sent back unchanged as `before`; a malformed cursor, one of another list or with an unknown kind is 400 `request.invalid`.
- **Item**: `FeedItemResponse { kind, occurredAt, souvenir, walk, dog, areaLabel, careRequest }`; only the field of the `kind` is set: `Souvenir` → `souvenir` (`SouvenirResponse`, with paws and comment counts), `NewWalk` → `walk` (the shape of a `GET /walks` item, `distanceMeters` from the reader's point), `NewDog` → `dog` (`DogSummaryResponse`) and `areaLabel` (a human's commune, never a point or a distance), `DogBirthday` → `dog`, `CareRequest` → `careRequest` (`CareRequestSummaryResponse`, whose only place is the creator's commune `areaLabel`).
- **Reader's point**: `lat` and `lng` when both are given (only one: 400 `validation.failed`, without echoing the value), used for this request only, never stored or logged; otherwise the centre of the reader's area; otherwise `Map:DefaultLatitude` / `Map:DefaultLongitude` (Seppois-le-Haut). Radius `Feed:RadiusKm` (15 km).
- **Souvenirs** (always through `SouvenirQueries.VisibleTo`, and `showInFeed`): with `All`, area within the radius, or author is a walk buddy (`UserStats`, walk done), or a friend (`FriendQueries`) at any distance; with `Nearby`, area within the radius only; with `Friends`, friends' souvenirs at any distance. A « Amis seulement » souvenir appears only when its author is a friend (or the reader): never for a buddy or a neighbour, even one who can open it as the human of a tagged dog.
- **Automatic cards**, with `All` and `Nearby` only:

| `kind` | Shown when | `occurredAt` |
| --- | --- | --- |
| `NewWalk` | `Scheduled`, not started, created at most `Feed:NewWalkDays` (7) days ago, meeting point within the radius, organizer active and not hidden for the reader (a block either way; `GET /walks` and the map keep the V1 rule) | Walk creation |
| `NewDog` | Created at most `Feed:NewDogDays` (14) days ago, one of its humans active, not hidden and with an area within the radius; `areaLabel` is the commune of the nearest such human | Dog creation |
| `DogBirthday` | Born on today's month and day, Paris time (born on 29 February: the 28th in a non-leap year), before today; reachable through an active, not hidden human whose area is within the radius, or who is a walk buddy or a friend (with `Nearby`: within the radius only) | Midnight, Paris time |
| `CareRequest` | Published, `Open`, not started, copied cell within the radius, creator active and not hidden for the reader, read through `CareRules.VisibleTo` | Request creation |

- **Order and cursor**: one stream ordered by (`occurredAt`, `kind`, `id`), all descending (for the same instant: `CareRequest`, `DogBirthday`, `NewDog`, `NewWalk`, `Souvenir`; ids in PostgreSQL's `uuid` order). Each kind is one keyset query returning at most `limit + 1` keys after the cursor; the database merges them (`UNION ALL`), orders and cuts them to the page, and joins each key to its item (one single-row subquery per kind). New items arriving between two pages are above the cursor: no duplicate, no gap.
- **Round trips**: a page is two database commands whatever its content (one when it has neither souvenir nor care request), plus one to read the reader's area when no position is sent: the page with its items, then the lists inside them (photos and tagged dogs of souvenirs, dogs of care requests) in one `UNION ALL` (EF Core cannot nest a list under a row of a `UNION`). The reader's hidden people, friends and buddies are subqueries of these commands, evaluated on every request: nothing about visibility is kept between requests. Souvenir items are built by the same code as `GET /souvenirs/{id}` (`SouvenirQueries.ToResponse`), care request items by `CareRequestViews.Summary`. `FeedWorldTests` counts the commands through `Server-Timing` (`DatabaseRoundTrips`). The cursor (`FeedCursor`) is the key of the last item (`PageCursor` with the kind as rank).
- **Hidden content**: a removed souvenir, a hidden or suspended author or organizer, and a dog all of whose humans are hidden (or whose only reachable human is suspended) are absent from every item. Unblocking, reinstating or becoming friends shows them again on the next read.
- **Privacy**: humans' areas and souvenir areas are cell centres (ADR 0047): the radius test cannot place a person more precisely than their cell, and no item carries a person's point.
- **Visit count** (feed greeting): `POST /feed/visit` `{ "lat", "lng" }` → 200 `FeedVisitResponse { newCount, capped }`. `lat` and `lng` have the meaning they have in `GET /feed` (both or neither, ranges -90 to 90 and -180 to 180, otherwise 400 `validation.failed` without echoing the value; without them, the centre of the reader's area, otherwise the default point; never stored); the body itself is required (`{}` is enough). The count is taken against the previous visit `users.feed_seen_at`, then the visit is set to now: the cards of kinds `Souvenir` and `NewWalk` of the « Tout » (`All`) feed created after the previous visit, the reader's own souvenirs and walks left out. It reuses the feed's own sources (`FeedQueries.NewCountAsync` over the same souvenir and new walk queries as the page), so every visibility rule of the feed applies, the `Feed:NewWalkDays` window included. Above `Feed:NewCountCap` (20), `newCount` is the cap and `capped` is true; the database counts at most cap + 1 items, in one command. **First visit** (`feed_seen_at` null): `{ newCount: 0, capped: false }`, and the visit is recorded. The account row is locked (`FOR NO KEY UPDATE`) from the read of the previous visit to the commit, so two visits at once are serialised: one gets the count, the other 0. An ordinary write: `RateLimiting:Writes`, refused to a suspended account (403 `account.suspended`). Migration `AddUserFeedSeenAt` (`Down` drops the column).
- **Indexes** (migration `AddFeedIndexes`, `Down` drops it): `ix_dogs_created_at` for the "new dog" cards. The GiST index on `souvenirs.area` and the index on `souvenirs.created_at` already come from `AddSouvenirs`.
- **Cost** (`EXPLAIN ANALYZE`, reviewed once on the demo set and on a synthetic set of 20,000 users, 25,000 dogs, 50,000 souvenirs, 10,000 walks): originally 5 to 14 queries per page (18 measured with every kind on the page), each under 5 ms, about 30 ms per request; the page is now 2 commands, about 15 ms on the test database with the demo set. Souvenirs walk `ix_souvenirs_created_at` backwards and filter row by row (the `All` condition is an `OR`, so the GiST index serves `Nearby` only); new walks use the GiST index on `walks.location`; new dogs use `ix_dogs_created_at`; birthdays scan `dogs` (a month/day filter; an expression index is the next step if it grows).

```bash
curl -s "http://localhost:5080/api/v1/feed" -H "Authorization: Bearer $ALICE"
curl -s "http://localhost:5080/api/v1/feed?lat=47.5339&lng=7.1844&filter=Nearby&limit=20" -H "Authorization: Bearer $ALICE"
curl -s "http://localhost:5080/api/v1/feed?filter=Friends&before=<next>" -H "Authorization: Bearer $ALICE"
curl -s -X POST http://localhost:5080/api/v1/feed/visit -H "Authorization: Bearer $ALICE" \
  -H 'Content-Type: application/json' -d '{"lat":47.5339,"lng":7.1844}'   # {"newCount":0,"capped":false} the first time
```

Tests: `dotnet test --filter "FullyQualifiedName~Feed"` (the visit count: `FeedVisitTests`).

### Care requests and applications (V2, [ADR 0053](../docs/adr/0053-care-between-members.md))

Specification §4.11. `Features/Care/`: a member asks for unpaid help with their dogs (a walk, day care, a care with nights); other members are invited or apply; the creator (or the invited person) accepts one, which creates the care. The life of a care (temporary rights, weekly occurrences, end, reminder, journal, cancelling one care) is described in « Life of a care » below; reviews after a care are described in « Reviews after a care » below , the care conversation in « Conversations ».

- **Entities** (migration `AddCareRequests`, `Down` drops the four tables, run by `CareRequestTests.Migration_rolls_back`): `CareRequest` (`care_requests`: kind, place, dates, `repeatWeekly`, `repeatUntil`, `seriesStoppedAt`, note ≤ 1,000, target, `isPublished`, `area`/`areaLabel`, status `Open` → `Confirmed`/`Cancelled`/`Expired`/`Completed`, `removedAt`), `CareRequestDog` (1 to 5 dogs; deleted with the request or the dog), `CareApplication` (`Invited` or `Applied`, message ≤ 500, `Pending` → `Accepted`/`Declined`/`Withdrawn`; unique per request and person), `Care` (`cares`: one row per occurrence, `Scheduled` → `Completed`/`Cancelled`, `cancelledById`, `cancelReason`, `reminderSentAt`). `CareKind` and `CarePlace` are the carer profile's. Creator, target and carer are `SetNull` when their account goes; applications go with the candidate.
- **Create** `POST /care-requests { kind, place, startsAt, endsAt, dogIds, repeatWeekly, repeatUntil?, note, targetUserId?, isPublished }` → 201 `CareRequestResponse`. Checks, in order: 400 `validation.failed` (body; neither target nor publication; oneself as target; a walk not at `OwnerHome`; `repeatUntil` without `repeatWeekly`; 1 to 5 distinct dogs), 400 `care.invalid_period` (`CareRules.PeriodError`, Paris time: end after start, start in the future and within 6 months, walk ≤ 3 h, day care on one local date and ≤ 14 h, 1 to 30 nights, a repeating request lasts less than 7 days, `repeatUntil` after the start), 404 `dog.not_found`, 403 `care.forbidden` unless the caller owns each dog (`DogAccess.CanCreateCareRequest`: a regular or one-off carer cannot), 404 `user.not_found` (target unknown or deleted), 400 `validation.failed` (target owns one of the dogs), 409 `care.home_area_required` (publishing without an area). Publishing copies the creator's cell centre and commune (ADR 0047); unpublishing forgets them. A target receives an `Invited` application and `care_invited`; **if either blocked the other, the request is created and answered exactly the same, but no invitation exists and nothing is sent** (known limit: the creator's candidate list then has no invitation, as for a target who deleted their account).
- **Read** `GET /care-requests/{id}` → `CareRequestResponse` (the summary fields `{ id, createdBy, kind, place, startsAt, endsAt, repeatWeekly, dogs, areaLabel, status }` plus `note, repeatUntil, seriesStopped, isPublished, target, myApplication, currentCareId, myReview, reviewDeadline, createdAt`). `areaLabel` is set while published; no coordinate is ever returned (the map draws the copied cell). `target` is shown to the creator, the dogs' owners and the target only; `currentCareId` (the upcoming or ongoing care) to the creator, the dogs' owners and its carer; `myReview` (the reader's own review of the request, published or not) and `reviewDeadline` (end of the review window, for the creator and the carer once a care is completed) are described in « Reviews after a care ».
- **Who sees a request** (`CareRules.VisibleTo`, the single filter of every read): never a removed one; always its creator (while they own every dog of it, see « A creator who no longer owns a dog » below) and the owners (primary and co-owners) of its dogs; anyone else only when the creator is neither hidden for them (`BlockQueries`, both ways) nor suspended, and the request is published, or targets them, or they applied. Otherwise 404 `care.not_found`, the same answer as for an unknown id, and absent from lists.
- **A creator who no longer owns a dog** (rule added by the review, not in the specification yet; `CareRules.IsActiveCreator`): managing a request (edit, cancel, stop the series, list candidates, accept or decline applications) as its creator requires being its creator **and** still having `DogAccess.CanCreateCareRequest` (primary or co-owner) on **every** dog of the request. A creator who left one of its dogs or was removed from it is treated as an unlinked person for that request: no read through the creator branch (an unpublished request answers 404 `care.not_found`, a published one is shown as to a stranger, without `target` nor `currentCareId`), absent from their `GET /me/care-requests?role=Owner` and, for its cares, from `GET /cares/{id}` and `GET /me/cares?role=Owner` unless another role gives them access (owner of another of its dogs, carer); management answers 403 `care.forbidden`. **When a person leaves a dog (`DELETE /dogs/{id}/members/me`) or is removed from it (`DELETE /dogs/{id}/members/{userId}`)**, every `Open` request they created that includes that dog is cancelled in the same transaction (pending applications `Declined`, candidates and target told with `care_request_cancelled`); their `Confirmed` requests stay, and the remaining owners keep their right to cancel them and their cares. Handing over the primary role (`POST /dogs/{id}/primary-owner`) changes no one's ownership and cancels nothing. Locks: the leaving or removed person's account (`FOR UPDATE`, so no request is created meanwhile), then those requests, then the dog.
- **Edit** `PATCH /care-requests/{id} { note, startsAt, endsAt, place, repeatWeekly, repeatUntil, isPublished }` (creator only, while they own every dog: 403 `care.forbidden`; while `Open`: 409 `care.not_open`); the whole result is checked again (same codes as creation). `repeatUntil: null` clears it; `repeatWeekly: false` clears it too. Dogs, kind and target do not change.
- **Cancel** `POST /care-requests/{id}/cancel` (creator or an owner of one of the dogs, otherwise 403 `care.forbidden`) → the request: an `Open` or `Confirmed` request becomes `Cancelled`, its pending applications `Declined`, its upcoming cares (`Scheduled`, not ended) `Cancelled` with `cancelledById`; pending candidates and carers receive `care_request_cancelled`. On a request already cancelled it changes nothing (200, no notification); on an expired or completed one: 403 `care.forbidden`.
- **Search** `GET /care-requests?lat&lng&radiusKm&from&to&kind&limit` (`lat`, `lng` required; `radiusKm` 15 by default, 100 at most; `from`/`to` with an explicit offset) → `CareRequestSummaryResponse[]`: published, `Open`, upcoming, visible requests whose copied cell is within the radius, soonest first then nearest. The point sent is neither stored nor logged.
- **Mine** `GET /me/care-requests?role&when&limit` → `CareRequestResponse[]`: `role=Owner` (`MyCareRole`) the requests I created or that concern a dog I own, `role=Carer` those I applied or was invited to; `when=Upcoming` (not ended yet, soonest first) or `Past` (most recent first). Cancelled and expired requests are listed with their status.
- **Apply** `POST /care-requests/{id}/applications { message }` → 201 `CareApplicationResponse { id, carer, origin, message, status, createdAt, conversationId }` (`conversationId`: the care conversation created with the application; null for the dogs' other owners, who have no access to it): 403 `care.forbidden` for the creator and the dogs' owners, 409 `care.already_applied` (the target included, who already has their invitation), 409 `care.not_open` (not open, not published, or already started even if the job has not marked it `Expired` yet). The creator receives `care_application`. A regular carer of the dog may apply.
- **Candidates** `GET /care-requests/{id}/applications` (creator and owners of the dogs, otherwise 403 `care.forbidden`) → `CandidateResponse[] { application, carer, isFriend, mutualFriendCount, walksTogether, suggestWalkFirst, reviews }`, every application except those of people hidden for the reader, ranked by `CareCandidates.Rank`, **always relative to the creator**: friends first (`FriendQueries`), then more friends in common, then more walks done together (`UserStats.WalkBuddiesOf`), then a higher average rating (`CareCandidates.RatingsAsync`: the average of the published reviews the candidate received, as the reader may count them, also given as `reviews { count, average }`, null without review), then a shorter distance between the request's cell (or the creator's area) and the candidate's area (none: last), then the oldest application. `suggestWalkFirst` is true for a candidate who is neither a friend of the creator nor has done a walk with them.
- **Accept** `POST /care-requests/{id}/applications/{applicationId}/accept` and **decline** `…/decline` → the application. An invitation is answered by its target, an application by the creator (a co-owner cannot): otherwise 403 `care.forbidden`. Accepting a request that is no longer `Open`, or whose start has passed (before the job marks it `Expired`): 409 `care.not_open` (checked first); an application no longer `Pending`: 409 `care.application_not_pending`. Accepting creates the `Care` (`Scheduled`, the request's dates), confirms the request, declines the other pending applications (`care_declined` to them) and sends `care_accepted` (link `uzu://cares/{id}`) to the other party. Declining sends `care_declined` to the other party (the creator's text when the target declines).
- **Withdraw** `DELETE /care-requests/{id}/applications/{applicationId}` → the application, `Withdrawn`, without notification; the candidate only (403 `care.forbidden`), while `Pending` (409 `care.application_not_pending`).
- **Concurrency and lock order** (account, care request, dogs, walks; `CareRules`): accepting takes `FOR KEY SHARE` on the candidate's account (which the care references), then locks the request (`FOR UPDATE`, so of two simultaneous acceptances one gets 409 `care.not_open`), then share-locks the dogs. Creating takes the creator's and target's accounts, then the dogs; applying the candidate's account, then the request. Deleting a dog locks its requests before the dog; deleting or suspending an account locks the person's requests (created, applied to, cared for, and for a deletion those of their dogs) right after the account row and before the dogs. `CareAcceptConcurrencyTests` races acceptances with each other and with these changes (a deadlock would be a 500).
- **Reports**: `CareRequestReportableContent` (kind `CareRequest`): readable by whoever sees the request, copy = its note, author = its creator. Removing hides it from everyone and, if it was `Open`, cancels it (pending candidates told with `care_request_cancelled`). **Rule added by the review (not in the specification yet): removing a `Confirmed` request cancels it too**, with its upcoming (or ongoing) cares through the usual path: the cares become `Cancelled` (no `cancelledBy`), the carer's temporary rights end with them, their `OneOffCarer` registrations of those dogs are cancelled, no next occurrence is created and no reminder sent; each cancelled care sends the ordinary `care_cancelled` (without actor: « Quelqu'un a annulé … ») to its carer, the request's creator and the owners of its dogs. Completed cares and their reviews are untouched. Restoring clears the removal only: the request and its cares stay cancelled.
- **Suspension** (spec §4.16): the person's `Open` and `Confirmed` requests are cancelled (candidates and carers told), their upcoming cares as carer cancelled (the request's creator and the dogs' owners receive `care_cancelled`), their pending applications `Withdrawn` without notification; nothing is restored on reinstatement. **Account deletion**: the same cancellations, then their requests stay without creator (their note, commune and cell are erased), their cares without carer, and their applications are deleted. A confirmed request whose care was cancelled this way is settled (`Cancelled`, or `Completed` if one of its cares was completed; a series cannot go on without its carer).
- **Conversations**: each application, invited or applied, opens one care conversation, created where the application is created: the invitation in `CareRequestEndpoints.CreateCareRequest`, the application in `CareApplicationEndpoints.ApplyToCareRequest`. The owner's address only ever goes through that conversation; no field stores it.
- Sensitive writes (rate limit): `createCareRequest`, `applyToCareRequest`.

```bash
curl -s -X POST http://localhost:5080/api/v1/care-requests -H "Authorization: Bearer $VICTOR" -H 'Content-Type: application/json' \
  -d '{"kind":"OneOffWalk","place":"OwnerHome","startsAt":"2027-01-14T11:00:00+01:00","endsAt":"2027-01-14T12:30:00+01:00",
       "dogIds":["<dogId>"],"repeatWeekly":true,"note":"Oslo tire un peu en laisse.","isPublished":true}'
curl -s "http://localhost:5080/api/v1/care-requests?lat=47.5339&lng=7.1844" -H "Authorization: Bearer $LEA"
curl -s -X POST http://localhost:5080/api/v1/care-requests/<id>/applications -H "Authorization: Bearer $LEA" \
  -H 'Content-Type: application/json' -d '{"message":"Je passe devant chez toi tous les jeudis."}'
curl -s http://localhost:5080/api/v1/care-requests/<id>/applications -H "Authorization: Bearer $VICTOR"
curl -s -X POST http://localhost:5080/api/v1/care-requests/<id>/applications/<applicationId>/accept -H "Authorization: Bearer $VICTOR"
```

Tests: `dotnet test --filter "FullyQualifiedName~Uzu.Api.Tests.Care"` (`CareRequestTests`, `CareApplicationTests`, `CareAcceptConcurrencyTests`, `CareCandidatesTests`).

### Life of a care (V2, [ADR 0053](../docs/adr/0053-care-between-members.md))

Specification §4.11. `Features/Care/CareEndpoints.cs`, `CareCancellation.cs`, `CareJob.cs`: what happens once a request is confirmed.

- **Temporary rights** (`DogAccess.RegistrableAmongAsync`, `TaggableAmongAsync`; nothing is stored, no link is created): the carer of a care may **register** the request's dogs for a walk that **starts** between the care's `startsAt` and `endsAt` (both included) while the care is `Scheduled` (`Registration.broughtAs = OneOffCarer`; the owners receive `dog_registered_by_carer`), and **tag** them in a souvenir from the care's start until 24 h after its end (both included) unless it is cancelled. Nothing before, after, or on a cancelled care; a link to the dog (owner, regular carer) wins over a care. The one-off carer's dogs are not in `GET /me/dogs`.
- **Who sees a care** (`CareQueries.VisibleTo`): its carer, the request's creator (while they own every dog of it) and the humans, whatever their role, of the request's dogs, unless the request was removed by an administrator or the care's counterpart is hidden for the reader (block either way: the creator for the carer, the carer for everyone else; see « Blocks »); anyone else gets 404 `care.not_found`.
- **Read** `GET /cares/{id}` → `CareResponse { id, careRequestId, kind, place, carer, createdBy, dogs, startsAt, endsAt, status, cancelledBy, cancelReason }` (`carer`, `createdBy`, `cancelledBy` null once the account is gone). « En cours » is `Scheduled` and started. **Mine** `GET /me/cares?role&when&limit` → `CareResponse[]`: `role=Owner` (requests I created or for dogs I own, primary or co-owner) or `Carer`; `when=Upcoming` (not ended, ongoing included, soonest first) or `Past` (most recent first), whatever the status.
- **Cancel a care** `POST /cares/{id}/cancel { reason }` (`reason` optional, 500 characters at most, trimmed) → `CareResponse`: the carer, the request's creator or an owner (primary or co-owner) of one of its dogs (otherwise 403 `care.forbidden`, e.g. a regular carer of the dog), before its end (a care completed, cancelled, or whose end has passed: 409 `care.not_cancellable`). The care becomes `Cancelled` with `cancelledById` and `cancelReason`; the carer's upcoming `OneOffCarer` registrations of those dogs for walks starting during that care are cancelled (organizers are not told); the other party receives `care_cancelled` (the carer when the owner side cancels; the creator and the dogs' owners when the carer cancels). Locks: the actor's account (`FOR KEY SHARE`), then the request (`FOR UPDATE`); a registration by a one-off carer share-locks the care that gives the right (after the dogs, before the walk), so a cancellation either commits first or cancels that registration once it is written.
- **What the request becomes** (`CareCancellation.SettleLockedRequestsAsync`): a `Confirmed` request with no `Scheduled` care left and no occurrence to come (not weekly, series stopped, `repeatUntil` reached, carer no longer active) becomes `Completed` if one of its cares was completed, otherwise `Cancelled`. So cancelling the only care of a one-off request cancels the request; cancelling one occurrence of a series that goes on leaves the request `Confirmed`, and the next occurrence comes at the cancelled one's start. The suspension or deletion of the carer settles their requests the same way (a series cannot go on without its carer). Cancelling the request itself (`POST /care-requests/{id}/cancel`) also cancels the one-off registrations of its upcoming cares.
- **Weekly series** (`CareSeries.NextOccurrence`, the logic of `WeeklyRecurrence` reused unchanged): when the latest care of a weekly `Confirmed` request has started (cancelled or not), the job creates the next one 7 days later (after a long interruption, the first future week), same local `Europe/Paris` start **and** end times across clock changes, same carer, as long as its start is not after `repeatUntil` (the last date of the series), the series is not stopped and the carer's account is active. The carer's account (`FOR KEY SHARE`) then the request (`FOR UPDATE`) are locked and the condition checked again: never two upcoming occurrences, even with two instances.
- **Stop a series** `POST /care-requests/{id}/stop-series` → `CareRequestResponse` (`seriesStopped: true`): the creator, an owner of one of the dogs or the request's carer (anyone else who sees the request: 403 `care.forbidden`); a request that does not repeat, whose series is already stopped, or that is no longer `Open` or `Confirmed`: 409 `care.not_in_series`. Sets `seriesStoppedAt`; the upcoming care stays; stopped between two occurrences, the request is settled at once.
- **Scheduled job** (`CareJob`, every `BackgroundJobs:Interval`; each step also callable alone by the tests): next occurrences; **end**: `UPDATE cares SET status = 'Completed' WHERE status = 'Scheduled' AND ends_at <= now RETURNING id`, then `care_completed` to the carer and the creator; settling of the requests left with nothing to happen (`Completed` after their last completed care); **expiry**: an `Open` request whose start has passed becomes `Expired` (one conditional `UPDATE`, which waits for an acceptance in progress and then skips the request); **reminder** 2 h before the start (`UPDATE … SET reminder_sent_at … WHERE reminder_sent_at IS NULL … RETURNING`), `care_starting` to the carer and the creator. Every effect is applied at most once, even after a restart or with several instances (ADR 0019). **Publication of reviews** at the deadline: see « Reviews after a care ».
- **Journal** `GET /cares/{id}/journal?before&limit` (opaque cursor, list `care-journal`) → `SouvenirPageResponse`: the souvenirs linked to the care (`souvenirs.care_id`), newest first, for whoever sees the care. Read through `SouvenirQueries.VisibleTo`, which shows a souvenir linked to a care to its carer and to the humans of its dogs **whatever its audience** (« Amis seulement » between non-friends included), but never a removed one, nor one whose author is suspended or hidden (block). It never reaches their feed as a « Amis seulement » souvenir of a non-friend. **Linking**: `POST /souvenirs { …, careId }`: the care's carer or an owner (primary or co-owner) of one of its dogs, whatever the care's status (otherwise 403 `care.forbidden`; unknown care: 404 `care.not_found`); `walkId` and `careId` together: 400 `validation.failed` on `careId`, also enforced by the check constraint `ck_souvenirs_walk_or_care`. The souvenir takes the author's area.
- **Dog deleted**: removed from its requests (cascade); a request left without any dog is cancelled with its upcoming cares (candidates and carer told); others go on.
- **Notifications**: `care_starting` (« Garde bientôt » / « {Type} commence à {heure}. », preference `reminders`), `care_cancelled` (« Garde annulée » / « {nom} a annulé {type} le {date}. », preference `care`), `care_completed` (« Garde terminée » / « {Type} est terminé. Tu peux laisser un avis pendant 14 jours. », preference `care`); all link to `uzu://cares/{id}`.
- **Errors**: 404 `care.not_found`, 403 `care.forbidden`, 409 `care.not_cancellable`, 409 `care.not_in_series`, 400 `validation.failed`, 400 `request.invalid` (journal cursor).
- Migration `AddCareLifecycle`: `souvenirs.care_id` (foreign key to `cares`, `SetNull`), index (`care_id`, `created_at`) and the check constraint; `Down` drops them (run by `CareJournalTests.Migration_rolls_back`).

```bash
curl -s http://localhost:5080/api/v1/me/cares?role=Carer -H "Authorization: Bearer $LEA"
curl -s -X POST http://localhost:5080/api/v1/cares/<careId>/cancel -H "Authorization: Bearer $VICTOR" \
  -H 'Content-Type: application/json' -d '{"reason":"Oslo est malade."}'
curl -s -X POST http://localhost:5080/api/v1/care-requests/<id>/stop-series -H "Authorization: Bearer $LEA"
curl -s "http://localhost:5080/api/v1/cares/<careId>/journal?limit=20" -H "Authorization: Bearer $VICTOR"
```

Tests: `dotnet test --filter "FullyQualifiedName~Care|FullyQualifiedName~Feed"` (`CareRightsTests`, `CareLifecycleTests`, `CareSeriesTests`, `CareJournalTests`, `FeedCardsTests.Care_request_card`).

### Reviews after a care (V2, [ADR 0053](../docs/adr/0053-care-between-members.md))

Specification §4.12. `Features/Care/CareReview*.cs`: the creator of a request reviews its carer and the carer reviews the creator, once one care of the request is `Completed`. **Double blind**: a review is private to its author until both parties have written, or until the window closes.

- **Entity** `CareReview` (`care_reviews`, migration `AddCareReviews`, `Down` drops the table, run by `CareReviewMigrationTests.Migration_goes_up_and_down`): `rating` (1 to 5, check constraint), `text` (10 to 500, stored trimmed), `authorId` (null once their account is deleted), `subjectUserId`, `createdAt`, `publishedAt` (null while private), `removedAt`. Unique (`careRequestId`, `authorId`) (nulls are distinct in SQL, so authorless reviews never collide); deleted with the request and with the reviewed person; `authorId` set to null with the author's account.
- **Write** `POST /care-requests/{id}/reviews { rating, text }` → 201 `CareReviewResponse { id, careRequestId, author, subject, rating, text, createdAt, publishedAt }` (`publishedAt` null unless this review completed the pair). The accounts involved and then the request are locked (`CareRules` lock order) and everything is decided under the lock. Checks, in order: 400 `validation.failed` (rating, text); 404 `care.not_found` (unknown or removed request, or neither party and the request is invisible to the caller); 403 `review.forbidden` (visible, but neither the creator nor a carer of the request: a co-owner, a candidate, anyone); 409 `review.not_open` (no `Completed` care: eligibility looks at the **cares**, never at the request's status, so a request cancelled after a completed care can still be reviewed); 404 `user.not_found` (the person to review deleted their account, or is hidden by a block in either direction: the same answer as a deleted account); 409 `review.window_closed`; 409 `review.duplicate`. A suspended account cannot write (`account.suspended`), a suspended counterpart can be reviewed. `createCareReview` is a sensitive write (429 beyond the limit).
- **Window** `CareReviews.Window` = 14 days after the end of the **latest** `Completed` care of the request (`reviewDeadline`): in a weekly series it follows each completed care.
- **Publication**: when the second review is written, every pending review of the request is published at once (one conditional `UPDATE … RETURNING`, in the same transaction); otherwise `CareJob.PublishDueReviewsAsync` (last step of `RunAsync`) publishes at the deadline the private reviews whose latest completed care ended 14 days ago or more, once even after a restart or with several instances (conditional update on `published_at IS NULL`). Each reviewed person receives `review_published` (« Nouvel avis » / « Un avis sur toi vient d'être publié. », preference `care`, link `uzu://reviews/{userId}`, no author in the text) once, after the commit; nobody is told of a review they cannot read (author suspended or hidden for them).
- **What is visible** (`CareReviews.VisibleTo`, the single path of the list, the summaries and the reports): published, not removed, author neither suspended nor hidden for the reader (`BlockQueries`); a review without author (deleted account) stays. Until publication the author is the only one to see their review, through `myReview` of `GET /care-requests/{id}` (and the answer of their `POST`); the other party sees `myReview: null` and nothing in the response tells whether the other wrote. `reviewDeadline` is shown to the creator and the carer only, once a care of the request is completed. A removed review is hidden at once, also from its author's `myReview` (they cannot write another: 409 `review.duplicate`).
- **List** `GET /users/{id}/reviews?before&limit` (opaque cursor, list `reviews:{userId}`, newest published first, ties on the id) → `CareReviewPageResponse { items, next }`; 404 `user.not_found` for an unknown, deleted or hidden person (a suspended one stays visible as in V1); 400 `request.invalid` for a bad cursor.
- **Summaries** `reviews { count, average }` on `PublicUserResponse` (always present: `count` 0 and `average` null without review) and on `CandidateResponse` (null without review), computed by `CareReviews.SummariesAsync`: one `GROUP BY` query whatever the number of people, with the rules of `VisibleTo` for the reader (the average is rounded to two decimals). The ranking of candidates sorts on this average (missing last).
- **Account deletion and suspension** (spec §4.16): the reviews a person wrote stay without author (still private ones are published at the deadline as usual); the reviews about them are deleted. A suspended author's reviews are hidden while the suspension lasts and come back after; the reviews about a suspended person stay. Nothing is hidden by code: the foreign keys and `VisibleTo` do it.
- **Reports** (`CareReviewReportableContent`): kind `Review`; removal sets `removedAt`, restoring clears it.
- **Errors**: 403 `review.forbidden`, 409 `review.not_open`, 409 `review.duplicate`, 409 `review.window_closed`, 404 `review.not_found` (reports), 404 `care.not_found`, 404 `user.not_found`, 400 `validation.failed`, 400 `request.invalid`.

```bash
curl -s -X POST http://localhost:5080/api/v1/care-requests/<id>/reviews -H "Authorization: Bearer $VICTOR" \
  -H 'Content-Type: application/json' -d '{"rating":5,"text":"Très sérieuse et ponctuelle, je recommande."}'
curl -s "http://localhost:5080/api/v1/users/<userId>/reviews?limit=20" -H "Authorization: Bearer $VICTOR"
```

Tests: `dotnet test --filter "FullyQualifiedName~CareReview"` (`CareReviewTests`, `CareReviewMigrationTests`).

### Conversations (V2, [ADR 0052](../docs/adr/0052-unified-messaging.md))

Specification §4.13. `Features/Conversations/`: one inbox for walk discussions, direct (private) conversations and care conversations. No real time (ADR 0008): the app refreshes, and new messages are pushed.

- **Entities** (migration `AddConversations`): `Conversation` (`conversations`: `kind` `Walk`/`Direct`/`Care`, `walkId` unique and set if and only if `Walk`, `careApplicationId` unique (`Care`, set to null when the application is deleted: the conversation stays), `directKey` unique (`Direct`: the sorted pair, like `Friendship.pairKey`), `createdAt`, `lastMessageAt` indexed; check constraints tie each key to its kind) and `ConversationMember` (`conversation_members`: (`conversationId`, `userId`) key, `lastReadAt`; deleted with the conversation or the person). `Message.conversationId` replaces `walkId` (deleted with the conversation; a walk conversation goes with its walk).
- **A walk conversation has its walk's id.** So a client that only knows the walk (the discussion screen) can open it, mark it read or follow the `message_posted` link. It is created with the first message, when the inbox first shows it, or on the first `GET /conversations/{walkId}`; access follows the V1 rule (organizer and owners of `Accepted` registrations whose dog still exists), and its member rows are only read markers. `GET/POST /walks/{id}/messages` are unchanged (403 `message.forbidden`, 409 `walk.not_open`, same pagination) and delegate to it.
- **Migration.** `AddConversations` renames `messages.walk_id` to `conversation_id` (values unchanged: ids, authors and order are kept), creates one conversation per walk that has messages (dated by its first and last messages) and one care conversation per existing application (creator and candidate as members). `Down` puts `walk_id` back and deletes the messages of direct and care conversations (they cannot go back; no production data). Run up, down and up again by `ConversationMigrationTests.Messages_are_moved`.
- **Who can write to whom** (`ContactRules.AreInContactAsync`, the single place): both accounts exist, no block either way, and they are friends (an accepted friendship, whatever the accounts' status; `FriendQueries.AreFriendsAsync`, which hides suspended accounts, is not used here), or shared a walk not cancelled (organizer or human of an `Accepted` registration, past or upcoming, no date limit), or share a care request (one created it, the other has an application to it, any status). There is no "message request": to write to anyone else, one sends a friend request. Behind `POST /conversations/direct`, `canSend` (direct and care) and `PublicUserResponse.canMessage`.
- **Endpoints.**
  - `GET /me/conversations?filter=All|Walks|Direct|Care&before&limit` → `ConversationPageResponse { items: [ConversationSummaryResponse], next }`, most recent activity first (`lastMessageAt`, else `createdAt`), opaque cursor per filter (400 `request.invalid` for a malformed one or one of another filter). A walk conversation is listed for its members while the walk is upcoming or ended less than 7 days ago (`startsAt` + duration), and afterwards if it has messages; a direct or care conversation for its members, unless another member is hidden (block either way).
  - `ConversationSummaryResponse { id, kind, title, avatars[], lastMessage { text, authorName, createdAt }?, unreadCount, walkId?, careRequestId? }`: `title` is the walk's title, the other person's name (direct), or « {Kind} avec {name} » (care, e.g. « Promenade avec Julie »); « Ancien membre » once the other account is deleted. `avatars` (`UserSummaryResponse`): the walk's organizer, or the other person. `lastMessage` is masked (empty `text`, null `authorName`) when removed or written by a hidden person.
  - `GET /me/conversations/unread-count` → `UnreadCountResponse { total, walks, direct, care }` (one query).
  - `POST /conversations/direct { userId, text }` → 201 `ConversationResponse`: creates the pair's conversation or reuses it (`INSERT … ON CONFLICT` on `direct_key`: two people opening it at once share one row) and posts the message. 404 `user.not_found` for an unknown, deleted or hidden person (like the profile); 403 `conversation.not_allowed` without contact (oneself included); 400 `validation.failed`.
  - `GET /conversations/{id}` → `ConversationResponse` = summary + `members[]` (the two people still on Uzu, or the walk's organizer and accepted owners) + `canSend` (false once the contact is lost, the other account deleted, or the walk cancelled).
  - `GET /conversations/{id}/messages?before&limit` → `MessagePageResponse { items, hasMore }`, the V1 contract (`before` is a message id; most recent loaded first, returned oldest first; `MessageResponse` with `removed` and `hidden`).
  - `POST /conversations/{id}/messages { text }` → 201 `MessageResponse` (1 to 1,000 characters once trimmed). 403 `conversation.not_allowed` (contact lost, other account deleted), 409 `walk.not_open`, 403 `account.suspended`.
  - `POST /conversations/{id}/read` → 204: `lastReadAt` = now, never moved backwards; idempotent; creates the marker of a walk member.
  - Any read or write on an id that is unknown, that one is not a member of, or that a block hides: 404 `conversation.not_found` (the same answer for the three). An administrator has no other access to private messages than a report.
- **Unread** (`InboxQueries.UnreadBy`): messages created after the reader's `lastReadAt` (all without a marker), excluding the reader's own, removed ones and those of a hidden author. Posting does not move the author's marker. The inbox computes summaries, last messages and counts for a page in a fixed number of queries.
- **Friends.** Accepting a friend request (crossing requests included) opens the direct conversation and places the request message in it (see « Friends »). Removing a friend with nothing else shared closes sending; reading stays (the app shows « Tu n'es plus en contact avec cette personne : ajoute-la en ami pour lui réécrire. »).
- **Care.** Each application, `Invited` (created with the request, not when the target is hidden) or `Applied`, is created with its care conversation, whose members are the request's creator and the candidate; the dogs' other owners have no access and see `conversationId: null`. The address of a care at the owner's home goes only through this conversation.
- **Concurrency.** Sending in a direct or care conversation share-locks the members' accounts (`FOR SHARE`, by id) and checks the contact again under the lock: removing a friend or blocking (`FOR NO KEY UPDATE` on the pair), deleting or suspending an account either happens first (the send is refused) or waits for the message.
- **Notifications.** `message_posted` (preference `messages`) to the other members, never the author nor the people hidden for the author; link `uzu://conversations/{id}` (`data.conversationId`) for every kind; title = the conversation title as the recipient sees it (walk title; the author's name; « {Kind} avec {author} »). Accepting a friend request notifies nobody of the placed message.
- **Account deletion and suspension** (spec §4.16): deletion removes the person's member rows; messages stay without author; direct and care conversations stay for the other person, sending closed. Suspension keeps memberships and messages (still displayed); writing is refused (`account.suspended`). Note: a friendship with a suspended account does not count (`FriendQueries`), so a direct conversation that rests only on that friendship has `canSend` false while the suspension lasts.
- **Rate limits.** `startDirectConversation` and `postConversationMessage` are sensitive writes (429 `rate_limit.exceeded`), like `postMessage`.
- **Errors**: 404 `conversation.not_found`, 403 `conversation.not_allowed`, 404 `user.not_found`, 403 `message.forbidden` (walk endpoint), 409 `walk.not_open`, 403 `account.suspended`, 400 `validation.failed`, 400 `request.invalid`.

```bash
curl -s -X POST http://localhost:5080/api/v1/conversations/direct -H "Authorization: Bearer $ALICE" \
  -H 'Content-Type: application/json' -d '{"userId":"<bobId>","text":"On se balade samedi ?"}'
curl -s "http://localhost:5080/api/v1/me/conversations?filter=Direct&limit=20" -H "Authorization: Bearer $BOB"
curl -s http://localhost:5080/api/v1/me/conversations/unread-count -H "Authorization: Bearer $BOB"
curl -s -X POST http://localhost:5080/api/v1/conversations/<id>/read -H "Authorization: Bearer $BOB"
```

Tests: `dotnet test --filter "FullyQualifiedName~Conversation|FullyQualifiedName~Message|FullyQualifiedName~Friends"` (`InboxTests`, `DirectConversationTests` with the concurrency of one conversation per pair and a send racing an account deletion, `ContactRulesTests`, `UnreadCountTests`, `ConversationMigrationTests`).

### Typed organizations and showcase pages (V2, [ADR 0054](../docs/adr/0054-unified-map-and-typed-organizations.md))

An organisation is a club, an educator, a kennel or another professional with a simple showcase page: an exact point, an address, contacts and up to 10 photos. No booking and no calendar. Validation stays manual (V1): only an `Approved` organisation is visible to others, and its point is public. Only professionals have an exact point, and they enter it themselves; nothing here gives a private individual a pin (individuals stay on the approximate area, ADR 0047). `GET /places` (below) reads these fields.

- **Fields** (migration `AddOrganizationShowcase`), sent by `POST /organizations` and `PATCH /organizations/{id}` and returned by `GET /organizations/{id}` (`OrganizationDetailResponse`; the list responses are unchanged):

| Field | Rule |
| --- | --- |
| `kind` | `Club`, `Educator`, `Kennel`, `OtherProfessional`. Required at creation (400 `validation.failed` on `kind` when missing or unknown), optional on update, locked once approved (below). Existing organisations became `Club`; the column keeps no default |
| `latitude`, `longitude` | The exact point (`organizations.location`, `geography(Point, 4326)`, gist index), sent as a pair (one alone: 400 on the other field), ranges -90 to 90 and -180 to 180. Null without a point. The point is replaced when both are sent; there is no way to clear it |
| `addressLabel` | 160 characters at most, displayed as is (no geocoding) |
| `phone` | 30 characters at most; digits, spaces, `.`, `-`, `(`, `)` and an optional leading `+`, with 6 to 15 digits |
| `website` | 200 characters at most; an absolute `https://` address with a host, without credentials or spaces (`http` and anything else: 400). Stored as sent |
| `publicEmail` | 320 characters at most; a plain `name@domain.tld` address (no display name, no spaces, a dot in the domain) |
| `photos` | `PhotoResponse[]` in order (`position`), without the photos removed by an administrator |

  Texts are trimmed; on update, an omitted or null property is left unchanged and an empty (or blank) string clears `addressLabel`, `phone`, `website` and `publicEmail`. A blank text is also null on creation. Formats are checked by `[ContactPhone]`, `[HttpsWebsite]` and `[ContactEmail]` (`ShowcaseValidation.cs`); a value is never echoed in an error beyond what the standard validation does for any field.
- **Name and kind of an approved organization** ([ADR 0078](../docs/adr/0078-name-and-kind-of-an-approved-organization.md)). The first approval sets `organizations.approved_at`, which nothing clears, a withdrawal of the approval included. Once it is set, or while the status is `Approved`, `PATCH` refuses a different `name` or `kind` (409 `organization.review_required`) and saves nothing of the request; the current values are accepted, or left out, because the app versions already installed send them on every save (`Organization.HasNameAndKind`, also used by the approval; spaces around a name do not count). An organization never approved, rejected or not, stays freely editable. No endpoint changes the name or kind of an approved organization yet: the administrator corrects a name or a kind in the database ([deployment guide](../docs/deployment.md#5-minimal-monitoring), section 5). `approved_at` is not in any response yet.
  - Migration `AddOrganizationApprovedAt` dates the existing organizations that were approved: the `Approved` ones, and the `Rejected` ones with a walk or a membership other than the owner's, whatever its status (only an approved organization can be asked to join). The real date is not known, so their creation date stands for it. `Down` drops the column.
  - Code that writes the `Approved` status directly (demo data, a script) must set `ApprovedAt` too. If it does not, the name and kind are locked all the same (`Organization.IsNameAndKindLocked`), and the next approval or withdrawal through the API sets the date to the creation date. A withdrawal written directly without the date unlocks them.
- **Photos.** `POST /organizations/{id}/photos { photoId }` → 201 `PhotoResponse`: attaches a draft of the caller (rate-limited as `addOrganizationPhoto`, so beyond the limit 429 `rate_limit.exceeded`). The photo goes last (`position` = highest + 1). `DELETE /organizations/{id}/photos/{photoId}` → 204: row, then both files after the commit. Both are for the owner only, like `PATCH`: 404 `organization.not_found` for an organisation the caller cannot see (not approved and not a member), 403 `organization.forbidden` for anyone else (an educator included), 409 `organization.closed`. A draft of someone else, an attached photo or an unknown id: 404 `photo.not_found`. The 11th photo: 409 `organization.photo_limit`; a photo removed by an administrator does not count, and the owner cannot delete it (404, its files are evidence until the reports are closed).
- **Locks.** An attachment locks, in this order, the account row (`FOR NO KEY UPDATE`, the lock account deletion takes, so an account deletion running at the same time either finishes first or finds the photo attached and does not erase its files), the organisation row (`FOR UPDATE`: the limit and the position hold under concurrency) and the draft row (`FOR UPDATE`, then read again through `PhotoQueries.Drafts()`, so the purge, a draft deletion and another attachment cannot take it). A deletion locks the organisation row, and so do the update of the page, the approval and the rejection, which read the status after the lock.
- **Photo rows.** `photos.organization_id` (foreign key, `Cascade`: deleting an organisation row deletes its photo rows; no endpoint deletes an organisation, they are closed) with the check `ck_photos_single_attachment` (a photo belongs to a souvenir or to an organisation, not both) and the index (`organization_id`, `position`).
- **Reports.** A photo of an `Approved` organisation is reportable as kind `Photo` by any member (`PhotoReportableContent.CanReadAsync`; blocking plays no part, the page is public). A draft, or a photo of a page that is pending, rejected or closed, is 404 `photo.not_found`. Removal hides it from the page at once; restoring shows it again.
- **Account deletion** (V2 spec §4.16): the organisation follows the V1 rule (closed when its only owner leaves) and its photos stay with `uploader_id` null, files included; the owner's drafts go with their files.
- **Rollback.** `Down` removes the columns and the index filter returns to the earlier one; the photos of pages become drafts (the purge erases them).

```sh
curl -s -X POST http://localhost:5080/api/v1/organizations -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" \
  -d '{"name":"Pension du Lac","kind":"Kennel","latitude":45.8992,"longitude":6.1294,"addressLabel":"12 chemin des Prés, Annecy","website":"https://www.pension-du-lac.fr"}'
DRAFT=$(curl -s -X POST http://localhost:5080/api/v1/photos -H "Authorization: Bearer $TOKEN" -F file=@pension.jpg | jq -r .id)
curl -s -X POST http://localhost:5080/api/v1/organizations/<id>/photos -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" -d "{\"photoId\":\"$DRAFT\"}"
```

Tests: `dotnet test --filter "FullyQualifiedName~Organization"` (`OrganizationShowcaseTests`, `OrganizationApprovalTests` and `OrganizationLockTests` for the lock of the name and kind, `OrganizationApprovedAtMigrationTests`, plus the V1 `OrganizationTests`); the race between a rename and an approval is in `WriteRaceTests`.

### Map: `GET /places` (V2, [ADR 0054](../docs/adr/0054-unified-map-and-typed-organizations.md))

Specification §4.14. `Features/Places/`: the pins of the unified map other than walks (the map keeps reading walks through `GET /walks`, unchanged). **A private individual is never a pin at an address** ([ADR 0047](../docs/adr/0047-approximate-area-for-individuals.md)): a carer and a care request come from a stored grid cell centre and leave with `approximate: true` and the `radiusMeters` of that cell, to be drawn as a circle; only an approved organisation, whose point its manager entered, has an exact point.

- **Endpoint**: `GET /places?lat&lng&radiusKm&kinds&limit` → `PlaceResponse[]`, nearest first (ties: kind in the order below, then id), at most `limit`.
  - `lat`, `lng`: both or neither (one alone: 400 `validation.failed`); ranges -90 to 90 and -180 to 180. Without them, the default point `Map:DefaultLatitude`, `Map:DefaultLongitude` (the feed prefers the centre of the reader's own area; the map follows the specification and does not). The point is used for this request only: never stored, never logged, never echoed in an error.
  - `radiusKm`: 15 by default, more than 0 and 100 at most (400 `validation.failed` beyond). `limit`: 50 by default, 1 to 200 (400 `validation.failed` beyond); the app should ask for `limit=200`. Each source is cut to `limit` by distance before the merge, so the result is exactly the `limit` nearest pins.
  - `kinds`: `Carer`, `Kennel`, `Professional`, `Club`, `CareRequest`, comma-separated and/or repeated (`kinds=Carer,Kennel` or `kinds=Carer&kinds=Kennel`), case-insensitive; every kind when absent or empty; an unknown value (a number or `Walk` included): 400 `validation.failed` on `kinds`. The OpenAPI type is a plain `string[]`: the app builds the list itself.
  - `size` (optional, one `DogSize`: `Small`, `Medium`, `Large`): the size of the reader's dog; only the `Carer` pins whose profile accepts it remain. Organisations and care requests are not affected. A name only (a number or an unknown value: 400 `validation.failed` on `size`).
  - `careKinds` (optional, `OneOffWalk`, `DayCare`, `OvernightCare`, comma-separated and/or repeated, case-insensitive, like `kinds`): only the carers who offer at least one of these kinds and the care requests of one of them remain; organisations are not affected. Absent or empty: no filter; an unknown value: 400 `validation.failed` on `careKinds`. Both filters are applied by the database before the limit, so `limit` still returns the nearest pins that match.
- **`PlaceResponse { kind, id, title, subtitle, latitude, longitude, approximate, radiusMeters, photoUrl, userId, organizationId, careRequestId }`**; only the identifier of the kind is set (`userId` for a carer, `organizationId`, `careRequestId`), `id` is always that identifier.

| `kind` | What it shows | `title`, `subtitle` | Point | `photoUrl` |
| --- | --- | --- | --- | --- |
| `Carer` | A member whose carer profile is available with `showOnMap`, who has an area, whose account is `Active` and who is not hidden for the reader (block in either direction). Never the reader themselves | name, commune (`homeAreaLabel`) | Cell centre, `approximate: true`, `radiusMeters` (half the cell diagonal, about 1,414 m for 2 km) | null |
| `CareRequest` | A published request, `Open`, not started, not removed, readable through `CareRules.VisibleTo`, whose creator is `Active` and not hidden. The creator sees their own | the kind of care in French (« Promenade », « Garde à la journée », « Garde avec nuits »), « creator name · commune » | The cell copied when the request was published (it does not follow a later change of area), `approximate: true`, `radiusMeters` | null |
| `Club` | An `Approved` organisation with a point, of kind `Club` or `Educator` | name, city (else the displayed address, else null) | Exact point as entered, `approximate: false`, `radiusMeters` null | thumbnail of the first photo of the page (not a removed one), else null |
| `Kennel` | Same, kind `Kennel` | same | same | same |
| `Professional` | Same, kind `OtherProfessional` | same | same | same |

- **Not on the map**: a carer who turned `showOnMap` off, cleared their area (which also turns it off), became unavailable or deleted the profile; a suspended account (its carer pin and its requests, back after reinstatement for the carer; the requests the suspension cancelled stay cancelled); anyone hidden by a block either way; a pending, rejected or closed organisation or one without a point; a request that is not published (even one targeted at the reader), no longer `Open`, started, cancelled or removed. `BlockQueries` does not look at the suspension: `PlaceQueries` adds `Status == Active` itself, and uses `BlockQueries.HiddenUserIds` (the extension method does not translate inside a nested subquery).
- **Queries**: one distance-ordered query per source (`carer_profiles` joined to `users`, `care_requests`, `organizations` with the thumbnail of its first photo), `ST_DWithin` / `ST_Distance` on geography (metres), sent as one database command (`UNION ALL`, `PlacesWorldTests` counts it) and merged in memory by distance (ties: kind, then id in .NET `Guid` order). `radiusMeters` is `HomeAreaGrid.Snap(centre).RadiusMeters` with the current `HomeArea:CellSizeKm`. Titles and subtitles are composed by the API (French, `NotificationTexts.CareRequestPlaceTitle`, like care conversation titles).
- **Cost** (the map is read on every pan). `EXPLAIN ANALYZE` on a synthetic set (100,000 and 400,000 accounts, 70 % with an area, 20 % of them available carers on the map, 5 % as many organisations, care requests for 30 % of the areas; about 270 carers, 135 requests and 80 organisations in a 15 km circle): care requests and organisations use their existing GiST indexes (2 to 3 ms and under 1 ms). Carers had no index on the area: the plan read every carer profile and looked its user up (a whole `GET /places` took 56 ms at 100,000 accounts and **445 ms at 400,000**, linear in the number of carers). Migration `AddUsersHomeAreaIndex` adds the GiST index `ix_users_home_area` on `users.home_area` (the feed's "within the radius" tests use it too): 75 ms at 400,000 accounts, 64 ms at 100,000. `Down` drops it.

```sh
curl -s "http://localhost:5080/api/v1/places?lat=47.5339&lng=7.1844&radiusKm=15&kinds=Carer,Kennel&limit=200" -H "Authorization: Bearer $TOKEN"
```

Tests: `dotnet test --filter "FullyQualifiedName~Places"` (`PlacesTests`, `PlacesPrivacyTests`, `PlacesFilterTests`).

### Search: `GET /search` (V2, [ADR 0057](../docs/adr/0057-search-and-accent-insensitive-matching.md))

Specification §4.17. `Features/Search/`: the search bar of the map.

- **Endpoint**: `GET /search?q&lat&lng&limit` → `{ organizations, members }`. `q` is required, trimmed, 2 to 50 characters (400 `validation.failed` on `q` otherwise). `lat`, `lng`: both or neither, only used to order and measure organisations, never stored. `limit`: per section, 10 by default, 1 to 20.
- **Organisations** (`SearchOrganizationResponse { id, name, kind, city, photoUrl, latitude, longitude, distanceMeters }`): approved ones only (`OrganizationQueries.VisibleToEveryone`), name or city contains the text. Nearest first with a position (those without a point last), else by name, then id.
- **Members** (`SearchMemberResponse { id, displayName, photoUrl, isFriend, mutualFriendsCount, dogs: [{ id, name }] }`): display name, or the name of a dog they own (primary or co-owner, not a regular carer), contains the text. Friends first, then more mutual friends, then name, then id. Never the viewer, anyone hidden by a block in either direction, nor a suspended or deleted account. **No position, area, distance or e-mail**, ever (a test reads the raw JSON property names).
- **Matching**: case- and accent-insensitive (`unaccent(column) ILIKE unaccent(pattern)`), the text escaped so that `%`, `_` and `\` are literal, passed as a parameter. Needs the PostgreSQL `unaccent` extension, created by the migration `AddUnaccentExtension` (`CREATE EXTENSION IF NOT EXISTS unaccent`, called unqualified): in production its schema must be on the role's `search_path`.
- **Rate limiting**: `/search` has no dedicated policy today, only the global ones (reads are not limited). Accepted limitation, to revisit before publication.
- **Queries**: two database commands per call (`SearchRoundTripTests` counts them): the organisations with the thumbnail of their first photo, then the page of members (rules, ranking and limit in SQL, the mutual friends counted as in the friend suggestions) with the dogs they own. No N+1.

```sh
curl -s "http://localhost:5080/api/v1/search?q=education&lat=47.5339&lng=7.1844&limit=10" -H "Authorization: Bearer $TOKEN"
```

Tests: `dotnet test --filter "FullyQualifiedName~Search"` (`SearchTests`).

### Calendar feed (V2 spec §4.18, [ADR 0059](../docs/adr/0059-calendar-subscription-feed.md))

A member subscribes their phone's calendar to a personal iCalendar feed instead of the app writing into the device calendar.

- `GET /calendar-feed` → `{ enabled, url, webcalUrl, createdAt }` (the three nullable fields are `null` while off); `POST /calendar-feed` turns it on (idempotent); `POST /calendar-feed/reset` replaces the secret (409 `calendar_feed.not_enabled` while off); `DELETE /calendar-feed` turns it off (204, idempotent). The last three are sensitive writes (« Hardening »).
- `GET /calendar/{token}.ics` is anonymous (the address is the secret): `200 text/calendar` with `ETag` (`304` on a matching `If-None-Match`), or the same `404` for any unusable address (unknown, rotated, disabled, malformed, deleted or suspended account). Limited per client address by `RateLimiting:CalendarFeed` (300 per 10 minutes).
- **Token.** `base64url(feedId) + base64url(HMAC-SHA256(feedKey, feedId)[..16])`: the database holds only the random `users.calendar_feed_id`; `feedKey` is derived (HKDF, label `uzu/calendar-feed/v1`) from `Auth:Jwt:SigningKey`, so nothing new is configured and a database leak alone gives no address. Changing the signing key invalidates every feed address. Code: `Features/Calendar/` (`CalendarFeedTokens`, `CalendarFeedBuilder`, `IcsWriter`, `CalendarFeedEndpoints`).
- **Public address.** `url` is `https://{Host}/api/v1/calendar/{token}.ics`, from the request after forwarded headers (`Proxy__Enabled` behind a proxy, `AllowedHosts` set), with the request's scheme kept on `localhost`; `Calendar:PublicBaseUrl` (optional, e.g. `https://api.example.com`) overrides the origin. `webcalUrl` swaps the scheme.
- **Logs.** The token is in the path, so the hosting request lines and their `RequestPath` scope are switched off (`Microsoft.AspNetCore.Hosting.Diagnostics` at `None`, `Program.cs`). The access logs of a reverse proxy or of the hosting platform are outside the API: they contain the path.
- **Content.** The member's walks (organised, or with a pending or accepted registration) and cares (owner side or carer), without the cancelled ones, from 30 days ago to the last upcoming one, 500 at most. A cancelled event is simply absent.

Try it locally:

```bash
TOKEN=$(curl -s -X POST http://localhost:5080/api/v1/auth/dev -H 'Content-Type: application/json' \
  -d '{"subject":"alice","displayName":"Alice"}' | python3 -c 'import sys,json;print(json.load(sys.stdin)["accessToken"])')
URL=$(curl -s -X POST http://localhost:5080/api/v1/calendar-feed -H "Authorization: Bearer $TOKEN" \
  | python3 -c 'import sys,json;print(json.load(sys.stdin)["url"])')
curl -si "$URL"                                  # the feed, no Authorization header
curl -si "$URL" -H 'If-None-Match: "<etag>"'     # 304 when the ETag matches
```

Calendar apps decide when to refresh a subscribed calendar (hours, often); the feed only suggests one hour (`REFRESH-INTERVAL`, `X-PUBLISHED-TTL`), so a new walk can take that long to show, and a cancelled one to disappear.

### Walks and registrations

- **Location.** `location` is `{ "latitude": …, "longitude": … }` in WGS 84 degrees; stored as `geography(Point, 4326)` with a GiST index. The search filters and sorts in PostGIS (`ST_DWithin`, `ST_Distance`, in meters).
- **Search** `GET /walks?lat&lng` (required) `&radiusKm` (10 by default, 100 at most) `&from&to` (ISO 8601 **with an explicit offset**, `Z` or `±hh:mm`, `+` encoded as `%2B`; without an offset: 400 `validation.failed` on the parameter, as for `startsAt`) `&size&limit`: `Scheduled` walks that have not started yet, sorted by start then by distance, with `distanceMeters` and `acceptedDogsCount`.
- **My walks** `GET /me/walks?role=Organizer|Participant&when=Upcoming|Past`: enumeration values in PascalCase as everywhere; cancelled walks included; `myRegistrations` gives the status of my registrations on each walk.
- **Detail** `GET /walks/{id}`: `participants` (`Accepted` registrations), `myRegistrations` (mine, any status), `pendingRegistrations` (filled for the organizer only). A cancelled or past walk stays readable.
- **Fields from the features around walks**: `repeatsWeekly` (weekly series), `isProfessional` and `organization` (organizations) and `hasBlockedParticipant` (blocks) are filled by `WalkContextFields.For`, whatever the response. `organizer` is `null` when the organizer's account has been deleted (ADR 0023).
- **Creation and update.** `title`: 3 to 80 characters excluding leading and trailing spaces (same rule as an organization's name). `startsAt`: ISO 8601 **with an explicit offset** (`Z` or `±hh:mm`, otherwise 400 `validation.failed`), in the future, **and at most one year ahead** (a limit outside the specification).
- **Registrations** `POST /walks/{id}/registrations` `{ "dogIds": [...] }` (1 to 10): all or nothing, 201 with the registrations created. Checks in the order of the table in §4.3: walk open (`walk.not_open`, also for a walk whose organization is no longer approved), dogs (404), size, duplicate, places **and blocking** (`walk.full` in both cases), membership. Any owner of the dog registers it, and becomes the human of the registration (`userId`). `DELETE …/registrations/{registrationId}` (its author or any owner of the dog, 204; cancelled by someone other than the author, it notifies the author: `registration_cancelled_by_owner`), `…/accept` and `…/decline` (organizer, 200). Acceptance re-checks the organization, the size, the capacity and the author's membership.
- **Registered dogs.** `PATCH /dogs/{id}` refuses a size change (409 `dog.size_in_use`) while the dog has a `Pending` or `Accepted` registration for a scheduled, upcoming walk that does not allow the new size.
- **Concurrency.** Any write that depends on capacity locks the walk row (`SELECT … FOR UPDATE`, ADR 0015); a partial unique index forbids two active registrations of the same dog. Status changes (accept, decline, cancel a registration; accept, decline a membership) are `UPDATE`s conditional on the expected status: none overwrites another (ADR 0037). The dog is locked to be edited or deleted, and shared during a registration or an acceptance; lock order: **dogs, then walk** (suspending an account takes its row with `FOR NO KEY UPDATE`, ADR 0037). Tests: `RegistrationConcurrencyTests`, `WriteRaceTests`, `DogSizeTests`, `DogLimitTests`.
- **Deleting a dog** (last owner only) cancels its upcoming registrations, whichever human made them; those of past walks are kept with `dogId` set to `null`.
- **Walk detail.** `GET /walks/{id}` returns, in addition to `myRegistrations` (my registrations, any status), `myDogsRegistrations`: the `Pending` and `Accepted` registrations of the dogs I am linked to, whatever my role (V2 §4.10), whichever human made them, `[{ id, dogId, status, registeredBy: { id, displayName, photoUrl } }]`, from oldest to newest. This is what allows showing « Déjà inscrit par Camille » (Already registered by Camille) and cancelling that registration. A `Pending` registration is visible to the organizer, to its author and to the dog's humans.
- **Carers** (V2 spec §4.10). Whoever `DogAccess.RegistrableAmongAsync` allows registers the dog: an owner, a regular carer, or the one-off carer for a walk starting during a `Scheduled` care; anyone else gets 404 `dog.not_found`, as for a missing dog. `Registration.broughtAs` (`BroughtAs`: `Owner`, `RegularCarer`, `OneOffCarer`) records the right used and `ParticipantResponse.broughtAs` exposes it (« Oslo y va avec Thomas · En garde »). A registration by a carer notifies the dog's owners (`dog_registered_by_carer`, one per dog). The V1 rules apply unchanged (duplicate, size, capacity, block of the registration's human, membership). Cancelling: the registration's author or an owner (primary or co-owner) of the dog; a carer cancels only their own. Tests: `CarerRegistrationTests`.
- **Errors** (409 unless noted): `walk.not_found` (404), `walk.forbidden` (403), `walk.not_open`, `walk.full`, `walk.size_not_allowed`, `walk.capacity_below_registered`, `walk.size_in_use`, `registration.not_found` (404), `registration.forbidden` (403), `registration.duplicate`, `registration.not_active`, `dog.size_in_use`, `dog.limit_reached`, and `dog.not_found` (404) for an unknown dog or one the user may not register (neither owner nor carer of it).

Quick try (after the test sign-in of two accounts):

```bash
curl -s -X POST http://localhost:5080/api/v1/walks -H "Authorization: Bearer $ALICE" -H 'Content-Type: application/json' \
  -d '{"title":"Tour du lac","startsAt":"2030-05-01T09:00:00Z","location":{"latitude":47.5324,"longitude":7.1858},
       "locationLabel":"Parking de la mairie","maxDogs":5,"allowedSizes":["Small","Medium"],"leashRule":"LeashRequired","access":"Open"}'
curl -s "http://localhost:5080/api/v1/walks?lat=47.5339&lng=7.1844&radiusKm=5" -H "Authorization: Bearer $BOB"
curl -s -X POST http://localhost:5080/api/v1/walks/<walkId>/registrations -H "Authorization: Bearer $BOB" \
  -H 'Content-Type: application/json' -d '{"dogIds":["<dogId>"]}'
```

### Feed, notifications and series

- **Feed** (V2: the walk's conversation, see « Conversations »; contract unchanged) `GET /walks/{id}/messages?before&limit` and `POST /walks/{id}/messages` `{ "text": "…" }` (1 to 1,000 characters once leading and trailing spaces are removed). Reserved for the organizer and the owners of an `Accepted` registration (a registration whose dog has been deleted does not count): otherwise 403 `message.forbidden`. Writing on a cancelled walk: 409 `walk.not_open`; reading stays allowed, including after the walk.
- **Feed pagination.** Response `{ "items": [...], "hasMore": bool }`: the `limit` (50 by default, 100 at most) most recent messages, or those older than the message with id `before`, ordered from oldest to newest. `hasMore` is true if older ones exist: call again with `before=<id of the first item>`. An unknown `before`, or one from another walk: 400 `validation.failed`. Each message: `id`, `text`, `createdAt`, `author` (`{ id, displayName, photoUrl }`, `null` if the account no longer exists), `isMine`, `removed` (V2: `true` once an administrator removed the message; `text` is then empty and `author` null, for everyone, see « Content reports and removal »).
- **Devices** `PUT /me/devices` `{ "expoPushToken": "ExponentPushToken[…]", "platform": "Ios" | "Android" }` → 200 `{ expoPushToken, platform, updatedAt }`. The token must have the Expo format (same rule as `Expo.isExpoPushToken` of the server SDK): `ExponentPushToken[…]` or `ExpoPushToken[…]`, with no space or bracket inside, or the old UUID form; otherwise 400 `validation.failed` on `expoPushToken`. A token belongs to a single account: registering it from another account moves it. Ten devices at most per account: registering one more deletes the one with the oldest registration (a reinstall or a new phone gives a new token, and the app never removes the old one). `DELETE /me/devices/{token}` (token encoded in the URL) → 204, always, and removes only its own devices.
- **Preferences** `GET /me/notification-preferences` and `PUT`: `{ "registrations", "walkChanges", "messages", "reminders", "social", "care" }`, all true until the user changes them (no row in the database before). The four V1 fields are required in `PUT`; `social` (V2: friend and souvenir notifications) and `care` (V2: registrations of my dogs by a carer, care requests and cares) are optional so that older clients keep working: omitted, they keep their value.
- **Series.** `POST /walks` accepts `"repeatWeekly": true` (false by default): the walk belongs to a series (`Europe/Paris`) and `repeatsWeekly` is true in responses while the series is active. `POST /walks/{id}/stop-series` (organizer, from any walk of the series, idempotent) stops it: 403 `walk.forbidden`, 404 `walk.not_found`, 409 `walk.not_in_series`. Cancelling a walk does not stop the series.

#### Notifications

Each event is put in an in-memory queue **after** the transaction is committed; a background service sends it (ADR 0019). The request never waits for the sending and never fails because of it; failures are logged. The service removes the author of the action and duplicates, applies the preferences, then sends one notification per device. `data` is `{ "type": "<type>", "walkId": "<id>", "url": "uzu://walks/<id>" }` for a walk, `{ "type": "<type>", "organizationId": "<id>", "url": "uzu://organizations/<id>" }` for an organization, `{ "type": "report_created", "reportId": "<id>", "url": "uzu://admin/reports/<id>" }` for a report (V2, ADR 0049: the link opens the moderation screen), `{ "type": "content_removed", "contentId": "<id>" }` for removed content (without `url`: removed content no longer opens, and nothing names the report or the reporter).

| `type` | Recipients | Preference | Title | Text |
| --- | --- | --- | --- | --- |
| `registration_created` | Organizer (`Open` walk) | `registrations` | Nouvelle inscription | « {nom} participera à « {titre} ». » |
| `registration_requested` | Organizer (`Approval` walk) | `registrations` | Nouvelle demande | « {nom} demande à participer à « {titre} ». » |
| `registration_accepted` | Registration author | `registrations` | Inscription acceptée | « Ta participation à « {titre} » est confirmée. » |
| `registration_declined` | Author (refusal or withdrawal) | `registrations` | Inscription refusée | « Ton inscription à « {titre} » n'a pas été retenue. » |
| `registration_cancelled_by_owner` | Registration author, when another owner of the dog cancels it | `registrations` | Inscription annulée | « {nom} a annulé l'inscription de {chien} à « {titre} ». » |
| `walk_updated` | `Accepted` and `Pending` registrants | `walkChanges` | Balade modifiée | « « {titre} » a changé : prévue le {jour date à HH:MM}. » |
| `walk_cancelled` | `Accepted` and `Pending` registrants | `walkChanges` | Balade annulée | « « {titre} », prévue le {…}, est annulée. » |
| `message_posted` | Members of the conversation except the author and the people hidden for the author (walk: organizer and owners of `Accepted` registrations); link `uzu://conversations/{id}` | `messages` | {conversation title as the recipient sees it} | « {nom} : {début du message, 120 caractères} » |
| `walk_reminder` | Organizer and `Accepted` registrants | `reminders` | Balade bientôt | « « {titre} » commence à {HH:MM}. » |
| `series_walk_created` | `Accepted` registrants of the previous walk | `walkChanges` | Nouvelle date | « « {titre} » revient le {…}. Inscris-toi à nouveau pour y participer. » |
| `membership_requested` | Owner and educators of the organization | `registrations` | Nouvelle demande d'adhésion | « {nom} demande à rejoindre « {organisation} ». » |
| `membership_accepted` | Author of the request | `registrations` | Adhésion acceptée | « Tu fais maintenant partie de « {organisation} ». » |
| `organization_approved` | Owner of the organization | `registrations` | Organisation validée | « « {organisation} » est validée : tu peux y proposer des balades. » |
| `report_created` | Administrators, except the reporter | none (always sent) | Nouveau signalement | « Un signalement « {catégorie} » attend d'être examiné. » |
| `content_removed` | Author of content removed by an administrator (V2) | none (always sent) | Contenu retiré | « Un de tes contenus a été retiré : {motif}. » |
| `friend_request` | Addressee of a friend request (V2; never for a request created ignored), link `uzu://friends` | `social` | Nouvelle demande d'ami | « {nom} veut devenir ton ami. » |
| `friend_accepted` | Sender of a request accepted, or crossed (V2), link `uzu://users/{id}` | `social` | Demande acceptée | « {nom} et toi êtes amis. » |
| `souvenir_pawed` | Souvenir author, at most once an hour per souvenir (V2), link `uzu://souvenirs/{id}` | `social` | Nouvelle patte | « {nom} a mis une patte à ton souvenir. » / « {nom} et {n} autres ont mis une patte à ton souvenir. » |
| `souvenir_commented` | Souvenir author (V2), same link | `social` | Nouveau commentaire | « {nom} : {début du commentaire, 120 caractères} » |
| `dog_tagged` | Humans of the tagged dogs, except the author, once per person (V2), same link | `social` | Nouveau souvenir | « {nom} a identifié {chien} dans un souvenir. » |
| `dog_registered_by_carer` | Owners (primary and co-owners) of a dog a carer registered (V2), link `uzu://walks/{id}` | `care` | Inscription par un gardien | « {nom} a inscrit {chien} à « {balade} ». » |
| `dog_primary_changed` | New primary owner, after an explicit or automatic hand-over (V2), link `uzu://dogs/{id}` | none (always sent) | Tu es propriétaire de {chien} | « Tu es maintenant le propriétaire principal de {chien}. » |
| `dog_deleted` | The dog's other humans, carers included (V2), no link | none (always sent) | Chien supprimé | « {nom} a supprimé la fiche de {chien}. » (« Quelqu'un » when the dog goes with its primary owner's account) |
| `care_invited` | Target of a targeted care request (V2), link `uzu://care-requests/{id}` | `care` | Demande de garde | « {nom} te demande : {type}, le {date}. » |
| `care_application` | Creator of the request, someone applied (V2), same link | `care` | Nouvelle candidature | « {nom} se propose pour {type}, le {date}. » |
| `care_accepted` | The other party of an accepted application (V2), link `uzu://cares/{id}` | `care` | Garde confirmée | « {Type} le {date} : c'est confirmé avec {nom}. » |
| `care_declined` | Candidate declined or set aside; creator when the target declines (V2), link `uzu://care-requests/{id}` | `care` | Demande non retenue | « {Type} le {date} ne se fera pas avec toi. » / to the creator: « {nom} ne peut pas assurer {type} le {date}. » |
| `care_request_cancelled` | Pending candidates and carer of a cancelled (or removed) request (V2), same link | `care` | Demande annulée | « {Type} le {date} est annulé. » |
| `care_cancelled` | The other party when someone cancels a care (the carer: the request's creator and the dogs' owners; the creator or an owner: the carer); the request's creator and the dogs' owners when the carer's account is suspended or deleted (V2), link `uzu://cares/{id}` | `care` | Garde annulée | « {nom} a annulé {type} le {date}. » |
| `review_published` | The reviewed person, when a review about them is published (both parties wrote, or the window closed; V2), link `uzu://reviews/{userId}` | `care` | Nouvel avis | « Un avis sur toi vient d'être publié. » |

An account deletion and a suspension also send `walk_cancelled` to the registrants of the person's upcoming walks, and the care notifications of « Care requests and applications » (`{type}` is the lower-case kind: « promenade », « garde à la journée », « garde avec nuits », capitalised at the start of a sentence; `data` carries `careRequestId` or `careId`). `report_created` gives only the category (French label of `ReportType`): neither the facts nor the people, since the text is shown on the lock screen. A refused membership request is not notified. Times are given in the `Europe/Paris` time zone. All the texts are in `Features/Notifications/NotificationTexts.cs`: adding a type means one value of `NotificationType` and one line in this file. An update (`PATCH`) notifies only if a value actually changes.

**Sending.** `Notifications:Provider` is `Log` (default: the title and data are written to the log at Information level, the text only at Debug level, never the token; refused in Production) or `Expo` (sending through `https://exp.host/--/api/v2/push/send`, in batches of 100, one message per device; a device reported as `DeviceNotRegistered` is deleted). To enable real sending: `Notifications__Provider=Expo`, and `Notifications__Expo__AccessToken=<token>` only if « enhanced push security » is enabled in the Expo project. Expo's delivery receipts are not checked; an HTTP failure (429, 5xx) or an unreadable response (a proxy's error page) is logged with no retry. The tokens quoted by Expo in its responses are masked in the log (`ExponentPushToken[***]`). The tests replace sending with a fake that records the messages: no test sends a notification.

#### Scheduled jobs

`BackgroundJobsService` calls the walk reminder, the walk series the care job (`CareJob`, see « Life of a care ») and the photo variant backfill (until it is done) every `BackgroundJobs:Interval` (one minute by default) and the purges of tokens, identity holds, photo drafts and the files of removed content every `BackgroundJobs:PurgeInterval` (one hour), each in its own scope; an exception is logged and the loop continues. Each run lasts at most `BackgroundJobs:JobTimeout` (2 minutes): beyond that, its cancellation token is triggered and the loop stops waiting for it, even if it ignores it (error logged). `BackgroundJobs:Enabled=false` switches it off (this is the case in the tests, which call the services directly with a `FakeTimeProvider` clock).

- **Token purge** (`RefreshTokenPurgeJob`): deletes, in batches of 1,000, the refresh tokens expired or revoked for more than `Auth:Jwt:RefreshTokenRetention`. Rows are taken with `FOR UPDATE SKIP LOCKED`: several instances share the work without waiting for each other (ADR 0035).

- **Purge of identity holds** (`IdentityHoldPurgeJob`, ADR 0075): deletes, in the same way, the suspensions and blocks held after an account deletion once they have expired, also when no key is set any more.

- **Draft purge** (`DraftPhotoPurgeJob`): deletes, in batches of 200, the photo drafts created more than `Photos:DraftLifetime` (24 h) ago, rows first, files after the commit. Candidates are locked with `FOR UPDATE SKIP LOCKED` and read again through `PhotoQueries.Drafts()` under the lock: several instances share the work, a draft being deleted by its uploader is skipped, and a photo attached in the meantime is never purged (publishing a souvenir locks its drafts `FOR UPDATE` and reads them again as drafts before attaching them).

- **Photo variant backfill** (`PhotoVariantBackfillJob`, V2 P2.3, section `Photos:Backfill`): produces the variant and the placeholder of the photos stored before they existed (avatars and dog photos whose variant column is null, then `Photo` rows neither removed nor purged without a small thumbnail). Called every `BackgroundJobs:Interval` until a run finds nothing left (then not again until the next start). Each run takes at most `Photos:Backfill:PhotosPerRun` (10) photos, ordered by id, one at a time through the upload gate, with `Photos:Backfill:Pause` (1 s) after each; an avatar or a dog photo is decoded from its original at the smallest size that covers the variant, a `Photo` from its 640 px thumbnail. The variant file is stored first, then written by a conditional `UPDATE` (the row must still name the same original and still have no variant): a photo replaced or deleted meanwhile, or done by another instance, changes nothing and the file just stored is erased. No lock is held while an image is processed; interrupted at any point, the photo is done at a later run. A storage error leaves the photo aside for the rest of the pass (in memory, `PhotoBackfillState`), so that the next runs reach the photos after it; it is tried again in the next pass, and when two passes in a row end with only such photos and nothing done, the job stops with a warning giving their count and tries them again after the next start (no schema change). A missing or undecodable original is marked once (see « Photos »). The log gives counts only. `Photos:Backfill:Enabled=false` switches it off. Tests: `Photos/PhotoVariantBackfillTests.cs`.

- **Purge of removed content** (`RemovedContentPurgeJob`, V2 spec §4.3, `Photos:RemovedRetention`): erases the files (original, thumbnail, small thumbnail) of each photo of content an administrator removed, when **every report on that content is `Closed`** (for a souvenir: its own reports and those on its photos; a photo: its own), or **at the latest `Photos:RemovedRetention` (90 days) after the removal**, whatever its reports say. It covers three cases: the photos of a removed souvenir (found through `souvenirs.removed_at`), a removed photo of a souvenir and a removed photo of an organisation page (`organization_id`). Rows stay with `purged_at` set (the copy of the report keeps the text and the file names); content its author deleted never reaches the job, its files go at once. Once per file: batches of 100, candidates locked with `FOR UPDATE SKIP LOCKED` (the souvenir rows, then their photo rows; the photo rows otherwise), read again under the lock, marked and committed, **files erased only after the commit**. Two instances share the work, a second run finds nothing to do. Restoring takes the same locks (`RestoreAsync` of souvenir and photo): it either wins before the purge or answers 409 `report.content_purged`. Partial indexes `ix_souvenirs_removed_at` and `ix_photos_removed_at` (migration `AddRemovedContentIndexes`) keep the read to the removed rows. Tests: `Photos/RemovedContentPurgeTests.cs`.
- **Erasure of the former profile covers** (`CoverFileErasureJob`, V2 spec §4.1, [ADR 0069](../docs/adr/0069-profile-cover-removal-and-file-erasure.md)), with the purges (at the first interval after a start, then every `BackgroundJobs:PurgeInterval`): erases each file listed in `cover_file_erasures` from the storage (disk or bucket), reads it back, and deletes the row only once the file is gone; a file still there or a storage error keeps its row for the next run. The migration `RemoveProfileCover` filled that table with every cover file (original and variant) and cleared the cover columns of `users` in the same transaction; the columns themselves stay, empty and unmapped, so that the version still running during a deployment keeps working, and a migration of a later release queues what that version may have written meanwhile and drops them. Idempotent and safe with several instances. The log gives counts only. Tests: `Photos/CoverFileErasureTests.cs` (migration and erasure against MinIO, retry after a failed erase, batches).
- **Reminder** (`WalkReminderJob`): two hours before the start, for `Scheduled` walks that have not started yet. Each reminder is reserved in the database before sending (`UPDATE … SET reminder_sent_at … WHERE reminder_sent_at IS NULL … RETURNING`): at most one sending, even with several instances or after a restart. Changing a walk's start time makes its reminder due again: a second reminder goes out for the new time, even if the first has already gone out. A walk created less than two hours before its start gets its reminder on the next run.
- **Series** (`WalkSeriesJob`): when the last walk of an active series has started (cancelled or not), creates the next one seven days later at the same local `Europe/Paris` time (10:00 stays 10:00 across clock changes; a non-existent time is moved forward by one hour, an ambiguous time takes its first occurrence). After a long interruption, only the first future occurrence is created. Fields are copied, not registrations; the `Accepted` registrants of the previous walk are notified. The series row is locked (`FOR UPDATE`) and the condition re-checked: never more than one upcoming walk per series. For a professional walk, the job also checks, under this lock, that the organization is `Approved` and that the organizer is still its owner or an accepted educator; otherwise the series stops (inactive) without creating a walk (ADR 0037).

Quick try (weekly walk and feed):

```bash
curl -s -X PUT http://localhost:5080/api/v1/me/devices -H "Authorization: Bearer $ALICE" \
  -H 'Content-Type: application/json' -d '{"expoPushToken":"ExponentPushToken[essai-alice]","platform":"Ios"}'
curl -s -X POST http://localhost:5080/api/v1/walks -H "Authorization: Bearer $ALICE" -H 'Content-Type: application/json' \
  -d '{"title":"Tour du lac","startsAt":"2030-05-04T08:00:00Z","location":{"latitude":47.5324,"longitude":7.1858},
       "locationLabel":"Parking de la mairie","maxDogs":5,"allowedSizes":["Small","Medium"],"leashRule":"LeashRequired","access":"Open","repeatWeekly":true}'
# after one of Bob's dogs is registered:
curl -s -X POST http://localhost:5080/api/v1/walks/<walkId>/messages -H "Authorization: Bearer $BOB" \
  -H 'Content-Type: application/json' -d '{"text":"On se retrouve au portail ?"}'
# the API log shows: Push notification (not sent, log provider) to user <Alice's id>: …
```

### Organizations, blocks, reports, administration and account deletion

#### Organizations and memberships

- **Create** `POST /organizations` `{ "name" (3 to 80), "kind" (required, V2), "description"? (2,000 at most), "city"? (80 at most), … showcase fields }` → 201, `Pending` organization, the creator is its `Owner` (`Accepted` membership). Three `Pending` organizations at most per person: 409 `organization.too_many_pending`.
- **Search** `GET /organizations?query&limit`: `Approved` organizations only, `query` on the name or city, case-insensitive (`%` and `_` taken literally), sorted by name. Each item: `{ id, name, description, city, status, memberCount, createdAt }` (`memberCount`: `Accepted` memberships, all roles).
- **Read** `GET /organizations/{id}`: `{ id, name, description, city, status, createdAt, memberCount, educators: [{ user, role }], myMembership: { id, role, status } | null, upcomingWalks: [...], kind, latitude, longitude, addressLabel, phone, website, publicEmail, photos: [...] }` (the last eight fields are the V2 showcase, see below). `educators`: the owner then the educators; `upcomingWalks`: its next 20 `Scheduled` walks, same fields as a search result without `distanceMeters`. An organization that is not `Approved` is visible only to its accepted members and to administrators: 404 `organization.not_found` for everyone else, as if it did not exist.
- **Update** `PATCH /organizations/{id}` (owner only; empty string to clear `description`, `city` or a showcase text): 403 `organization.forbidden`, 409 `organization.closed`, 409 `organization.review_required` for a different `name` or `kind` once the organization has been approved (see « Name and kind of an approved organization »).
- **My organizations** `GET /me/organizations`: `[{ organization: {…summary}, membership: { id, role, status } }]`, all my memberships whatever their status, including my pending organizations.
- **Memberships** under `/organizations/{id}/memberships`:
  - `POST`: `Pending` request (role `Member`) on an `Approved` organization → 201 `{ id, organizationId, user, role, status, createdAt }`. 409 `membership.duplicate` if a membership or a request is in progress (a refused request can be made again), 409 `organization.not_approved` for an administrator or a member on an organization that is not approved.
  - `GET ?limit` (owner and educators): `{ members: [...], requests: [...] }`, `limit` (50 by default, 100 at most) applied to each of the two lists; 403 `organization.forbidden` for the others.
  - `POST /{membershipId}/accept` and `/decline` (owner or educator, idempotent): 409 `membership.not_pending` on a membership already decided the other way, 404 `membership.not_found` if it was removed in the meantime.
  - `PATCH /{membershipId}` `{ "role": "Member" | "Educator" }` (owner only): 400 if `Owner`, 409 `membership.owner_role` on the owner, 409 `membership.not_accepted` on a request.
  - `DELETE /{membershipId}` → 204: leave or withdraw one's request (whatever the organization's status); the owner or an educator removes a `Member`; only the owner removes an `Educator`; nobody removes the owner; the sole owner cannot leave (409 `membership.sole_owner`); two simultaneous removals: the second gets 404 `membership.not_found`. **Leaving or being removed cancels** the `Pending` and `Accepted` registrations of this person to the organization's upcoming walks (except those they organize), which frees the places; no notification.
- **Professional walks.** `POST /walks` accepts `"organizationId"`: only the owner and the educators of an `Approved` organization can provide it (otherwise 403 `walk.organization_forbidden`, including for an unknown organization). The walk then has `isProfessional: true` and `organization: { id, name }` everywhere. Registering for it requires an `Accepted` membership (any role; the organizer registers their dogs freely): otherwise 403 `walk.members_only`. `PATCH /walks/{id}` ignores `organizationId`; the next walk of a series keeps the organization.
- **Frozen organization** (ADR 0037). If the organization is no longer `Approved` (closed when the account of its sole owner is deleted, or rejected by an administrator), its walks stay as they are with their accepted registrations, but take no new ones (409 `walk.not_open`, acceptance included); their series stop at the next due date; the organizer can cancel them.

#### Blocks

- `POST /blocks` `{ "userId" }` → 200 `{ user, createdAt }`, idempotent; 400 `block.self`, 404 `user.not_found`. Since V2 it also deletes the friendship and the blocker's friend request, and makes the blocked person's request ignored, in the same transaction. **Rule added by the review (not in the specification yet): blocking ends the care relationship between the two people**, in the same transaction (`CareRules.EndCareBetweenAsync`, after the pair lock, then the care requests concerned, by increasing id): their `Pending` applications (one the request's creator, the other the candidate, invitations included) become `Withdrawn` when the candidate is the blocker and `Declined` otherwise, with no notification; their upcoming or ongoing `Scheduled` cares (one the request's creator, the other the carer) are cancelled by the blocker through the usual path (`cancelledBy` the blocker, the carer's `OneOffCarer` registrations of those dogs cancelled, the request settled) and the other party receives the ordinary `care_cancelled`, which does not mention a block; an `Open` request targeted at the other person loses its target, and is cancelled (`care_request_cancelled` to its remaining candidates) if it is not published either. Afterwards a care whose counterpart is hidden (the creator for its carer, the carer for everyone else) answers 404 `care.not_found` exactly like an unknown one on `GET /cares/{id}`, `POST /cares/{id}/cancel` and `GET /cares/{id}/journal`, and is absent from `GET /me/cares`; accepting or declining an application whose other party is hidden answers 404 `care.not_found` like an unknown application. Unblocking restores nothing (the cares stay cancelled, the applications closed, the target removed); it only makes the cancelled cares visible again. `GET /me/blocks` → `[{ user, createdAt }]`, most recent first. `DELETE /blocks/{userId}` → 204, idempotent.
- A blocked person can no longer register for the walks of the person who blocked them: they get **exactly the response of a full walk** (409 `walk.full`, same title, same place in the order of checks; ADR 0037). The code `walk.not_allowed` no longer exists. Their existing registrations stay; the organizer can still accept a pending request. Known limit: the detail shows the free places, so the person may notice that a « full » walk is not.
- `hasBlockedParticipant` (search, detail, my walks) is true when the organizer or the owner of an `Accepted` dog is among the people **I** have blocked; computed in SQL (subquery on `blocks`).
- The blocked person is not told: no response says that a block exists. What they can observe is what they would observe for a deleted account or content that does not exist (next section), plus the registration refusal above, identical to that of a full walk.

##### Mutual hiding and `BlockQueries` (V2, [ADR 0048](../docs/adr/0048-mutual-blocking-and-content-hiding.md))

A block hides, **both ways**, one person from the other: a person is **hidden** for a viewer when either of them blocked the other (never from themselves, and unblocking restores everything). Hidden content is answered as content that does not exist: 404 with the code of that content, or absence from the list; there is no block-specific code.

- `GET /users/{id}` of a hidden person: 404 `user.not_found`, byte for byte the answer for an unknown or deleted account (one lookup serves the three cases).
- `GET /dogs/{id}`, `GET /me/dogs`, the dogs of `GET /users/{id}`, the invitation preview and acceptance, and the dog responses of the dog and photo endpoints: hidden humans disappear from `members` (the dog stays visible with its other humans); `GET /dogs/{id}` answers 404 `dog.not_found` if every human is hidden. The inviter of an invitation preview is `null` when hidden.
- `GET /users/{id}/reviews`, the `reviews` summary of profiles and candidates, and the reports of reviews (V2): a review whose author is hidden is absent from the list and from the count and average; the reviews of a hidden person answer 404 `user.not_found`; writing a review about a hidden person answers 404 `user.not_found` too.
- `GET /walks/{id}/messages`: a message whose author is hidden has `hidden: true`, an empty `text` and a `null` `author`, in its place in the thread (`removed` and `hidden` are independent; both give the same empty message). `isMine` is never true for it. It cannot be reported (404 `conversation.not_found`: what cannot be read cannot be reported).
- **Walks keep the V1 rule** (spec §4.4): a walk stays visible with its organizer and participants, hidden ones included (`ParticipantResponse` keeps all the humans of a dog: `DogResponse.FromAllMembers`); `hasBlockedParticipant`, the `walk.full` refusal and the thread being readable and writable by its members are unchanged. Only the messages of a hidden person are masked. Notifications of a walk stay those of V1, except that `message_posted` skips the members hidden for the author.

**Mandatory path.** Every read of a member's content goes through `Features/Blocks/BlockQueries.cs`; never read `db.Blocks` for visibility, never hide on the client. Which method:

| You have | Use |
| --- | --- |
| A list or a lookup by id read from the database (souvenirs, comments, friends, requests, pins…) | `query.WhereNotHidden(db, viewerId, x => x.AuthorId)`. Hidden rows are absent from lists, counts and lookups by id, so a lookup answers 404 exactly like an unknown id. The `Guid?` overload keeps rows whose author is gone (deleted account) |
| A graph already loaded, or a person nested in a response (humans of a dog, author of a message) | `await BlockQueries.HiddenUserIdSetAsync(db, viewerId, ct)` once per request, then `hidden.Contains(id)` in memory |
| Two known people and no content to filter (opening a profile, writing to someone, sending a request) | `await BlockQueries.IsBlockedEitherWayAsync(db, a, b, ct)` |
| A custom query that needs the subquery itself (join, aggregate) | `!BlockQueries.HiddenUserIds(db, viewerId).Contains(x)` (`IQueryable<Guid>`, evaluated by the database) |

A new endpoint that returns another person's content answers a hidden one with the same code and body as a missing one, and ships with a test that blocks in each direction and compares both answers (see `Blocks/BlockVisibilityTests.cs`; the helper itself is tested in `Blocks/BlockQueriesTests.cs`). When a response must show every human (an exception to the rule, such as walks and the administration), the code says so by name (`DogResponse.FromAllMembers`) instead of omitting the filter.

Known limits (specification): `POST /blocks` and `POST /reports` towards an existing account that blocked the caller still succeed, as in V1, whereas they answer 404 for an unknown account; and a walk's participants remain visible to a person who cannot open their profile (ADR 0048, "Known limit").

#### Reports

- `POST /reports` `{ "type", "facts" (10 to 4,000), "targetUserId"?, "targetDogId"?, "walkId"? }` → 201 `{ id, createdAt }`. `type` is `IncidentNoInjury`, `Altercation`, `BiteOrInjury`, `HumanBehavior` or, since V2, `InappropriateContent`, `Spam`, `Harassment`, `PrivacyViolation` (every type with every target). At least one target (400 `validation.failed` on `target`), each must exist (404 `user.not_found`, `dog.not_found`, `walk.not_found`), not oneself (400 `report.self`). V2 adds the content form, see « Content reports and removal » below.
- A report is readable only by administrators. Once recorded, `IReportNotifier` informs the administration (ADR 0036): `AdminReportNotifier` logs the identifier and the type, and sends the `report_created` notification to each administrator (same rule as the `/admin` routes), except the reporter, whatever their preferences. Neither the log nor the notification contains the facts or the people. No email is sent: `Admin:ReportEmail` stays unused (no email provider has been chosen). An administrator with no registered device sees reports only through `GET /admin/reports`.

#### Administration

Administrators are the active accounts whose email (verified by Apple or Google) is in `Admin:Emails` (ADR 0020). A suspended account is no longer an administrator; a test sign-in account is one only in Development and Testing (ADR 0031). The `isAdmin` field of `GET /me` and of sessions follows the same rule. Every `/admin/*` answers 403 `admin.forbidden` to the others. Reports have their screens in the app (« Profil », « Modération », ADR 0049); organizations have none yet (ADR 0078), so their routes are called with curl.

- `GET /admin/organizations?status&limit` (`Pending` by default, oldest first) → `[{ id, name, description, city, status, createdBy, memberCount, createdAt }]`.
- `POST /admin/organizations/{id}/approve` `{ "name", "kind" }` (notifies the owner) and `/reject` (no body; also to withdraw an approved organization), idempotent; 409 `organization.closed`. The two values are those the administrator read, both required (400 `validation.failed`): if they are no longer the current ones, 409 `organization.changed_since_review` and nothing is approved. The list does not return the kind: `GET /organizations/{id}`, open to administrators whatever the status, gives both.
- `GET /admin/reports?status&limit` (`Open` by default) → `[{ id, type, facts, status, adminNote, createdAt, reporter, targetUser, targetDog: { id, name, members }, walk: { id, title, startsAt }, contentKind, contentId, contentSnapshot, content }]` (null references if absent or deleted; the four content fields are described in « Content reports and removal »). `GET /admin/reports/{id}` (V2) returns one report. `PATCH /admin/reports/{id}` `{ "status"?, "adminNote"? }` (empty string to clear the note); 404 `report.not_found`.
- `POST /admin/reports/{id}/remove-content` and `/restore-content` (V2): see below.
- `POST /admin/users/{id}/suspend` and `/unsuspend` → `{ id, displayName, status }`, idempotent; 409 `admin.self_suspension`, 404 `user.not_found`.
- **Suspending** (ADR 0036, « freeze, cancel, let go ») does, in one transaction (`AccountSuspension`): the account becomes `Suspended` (writes refused immediately, except `DELETE /me`) and its refresh tokens are revoked; its open and confirmed care requests are cancelled, its upcoming cares as carer cancelled and its pending applications withdrawn; its weekly series stop (`active = false`); its upcoming walks become `Cancelled`, `Accepted` and `Pending` registrants notified (`walk_cancelled`) after the commit, as for a cancellation by the organizer; its notification devices are deleted; its `Pending` and `Accepted` registrations to other people's walks that have not started become `Cancelled`, which frees the places (no notification, like a cancellation by the person). Its past walks, its dogs (its links with them: the other owners of a shared dog can keep registering it), its messages, its conversation memberships (it can read them, writing is refused with `account.suspended`), its memberships and the reports stay.
- **Restoring** only puts the account back to `Active`: nothing is restored (series stopped, walks and registrations cancelled, devices and sessions deleted). The person signs in again and the app re-registers their device.

#### Content reports and removal (V2, [ADR 0049](../docs/adr/0049-content-reports-and-moderation.md))

- **Reporting content.** `POST /reports` `{ "type", "facts", "contentKind", "contentId" }`, exclusive of `targetUserId`, `targetDogId` and `walkId` (both forms, or only one of `contentKind` and `contentId`: 400 `validation.failed` on `content`). `contentKind` is a `ReportContentKind`: `Message`, `Souvenir`, `Photo`, `Comment`, `CareRequest`, `Review`, `FriendRequest`. The server sets `targetUserId` to the content's author and keeps a copy, `contentSnapshot` (the text, and for a photo its two file names; 2,000 characters at most), which never changes afterwards.
- **Rules.** Content one cannot read (unknown, removed, outside one's threads) answers 404 with the code of its kind: `conversation.not_found` (`Message`), `souvenir.not_found`, `photo.not_found`, `comment.not_found`, `care.not_found` (`CareRequest`), `review.not_found`, `friend.not_found` (`FriendRequest`). One's own content: 409 `report.self` (the V1 targets keep 400 `report.self`). A second report by the same person on the same content while the first is `Open` or `Reviewed`: 409 `report.duplicate` (checked under a lock on the reporter's row, so two simultaneous identical reports store one).
- **Reportable kinds today.** `Message`: a message of any conversation, readable by those who read the conversation (`ConversationAccess`: a walk's organizer and owners of accepted dogs; the members of a direct or care conversation no block hides), unless its author is hidden for the reporter. `Souvenir`: readable by the readers of the souvenir (`SouvenirQueries`); the copy is its text then the file names of its photos. `Comment`: readable by the readers of the souvenir who can see the comment; the copy is its text. `Photo`: a photo of a souvenir the reporter can read, not removed or a photo of the page of an `Approved` organisation (a draft is never reportable). `FriendRequest`: the message of a friend request, readable by its addressee, **while the request is `Pending` only**: once accepted, the message lives in the direct conversation and is reported as a `Message`, and reporting, removing or restoring it as a `FriendRequest` answers like content that no longer exists (404 `friend.not_found`, 409 `report.no_content`). Removal takes the pair lock, like an acceptance, so a message removed first is never copied and a removal after the acceptance changes nothing and notifies nobody. `CareRequest`: the note of a care request, readable by whoever sees it; removing an open or confirmed request also cancels it (a confirmed one with its upcoming cares, see « Care requests and applications »). `Review`: a published review, readable by every member who does not have its author or its subject hidden (a private review, a removed one or one by a suspended author is unreadable, so 404 `review.not_found`); the copy is its text; removing it hides it at once from the list and the summaries. Every kind has an implementation; one without would answer 404 with its code, like unknown content.
- **Administrator's view.** `contentKind`, `contentId`, `contentSnapshot`, and `content { exists, removedAt, purged, currentText, photos[] }`: the content as it is now (`exists` false once it was deleted; `purged` true once the files of removed content are erased; `photos` empty then). All four are null for a V1 report. An administrator reads a private message only through a report that targets it.
- **Removal.** `POST /admin/reports/{id}/remove-content` `{ "reason" }` (3 to 500 characters) → the report as above. Sets `removedAt` on the content: a removed message stays in its thread with `removed: true`, an empty `text` and a null `author`, for every member (administrators included: they read it through the report). Its author receives `content_removed` with the reason, never the reporter's name. Removing again is a no-op that notifies no one (the update is conditional on `removed_at IS NULL`, so two simultaneous removals notify once). `adminRemoveReportContent` is a sensitive write (it notifies someone).
- **Restore.** `POST /admin/reports/{id}/restore-content` clears `removedAt`; idempotent; notifies no one. 409 `report.content_purged` once the files of the removed content are erased (`Photo.PurgedAt`, set by `RemovedContentPurgeJob`, see « Scheduled jobs »).
- Both answer 409 `report.no_content` for a report without content (V1), content deleted since, or a kind with no implementation yet; 404 `report.not_found` for an unknown report.
- **Adding a reportable kind**: implement `IReportableContent` (`Features/Reports/ReportableContent.cs`: `Kind`, `FindAsync` for the author, the copy and the current state, `CanReadAsync` for the reporter's visibility, `RemoveAsync` and `RestoreAsync` as conditional updates), register it in `Program.cs` with `AddSingleton<IReportableContent, …>()`, and test reporting, the 404 of unreadable content, removal and restoration through the API. `MessageReportableContent` is the example. The 404 code of every kind is already in `ReportableContentRegistry.NotFoundCode`.
- Tests: `dotnet test --filter "FullyQualifiedName~Report|FullyQualifiedName~ContentRemoval"` (`Reports/ContentReportTests.cs`, `Admin/ContentRemovalTests.cs`).

Quick try (as an administrator, see below; `$ALICE` is a member of the walk thread, not the author):

```bash
curl -s -X POST http://localhost:5080/api/v1/reports -H "Authorization: Bearer $ALICE" -H 'Content-Type: application/json' \
  -d '{"type":"Harassment","facts":"Ce message est insultant.","contentKind":"Message","contentId":"<messageId>"}'
curl -s http://localhost:5080/api/v1/admin/reports/<reportId> -H "Authorization: Bearer $ADMIN"
curl -s -X POST http://localhost:5080/api/v1/admin/reports/<reportId>/remove-content -H "Authorization: Bearer $ADMIN" \
  -H 'Content-Type: application/json' -d '{"reason":"Propos injurieux"}'
curl -s -X POST http://localhost:5080/api/v1/admin/reports/<reportId>/restore-content -H "Authorization: Bearer $ADMIN"
```

#### Acting as an administrator locally

`appsettings.Development.json` declares `admin@dogo.local` in `Admin:Emails`. The test sign-in accepts an optional `email` field (only on `/auth/dev`, treated as verified):

```bash
ADMIN=$(curl -s -X POST http://localhost:5080/api/v1/auth/dev -H 'Content-Type: application/json' \
  -d '{"subject":"admin","displayName":"Admin","email":"admin@dogo.local"}' | jq -r .accessToken)
curl -s http://localhost:5080/api/v1/admin/organizations -H "Authorization: Bearer $ADMIN"
curl -s http://localhost:5080/api/v1/organizations/<id> -H "Authorization: Bearer $ADMIN"   # read the page, its name and kind included
curl -s -X POST http://localhost:5080/api/v1/admin/organizations/<id>/approve -H "Authorization: Bearer $ADMIN" \
  -H 'Content-Type: application/json' -d '{"name":"<name read>","kind":"<kind read>"}'
```

#### Account deletion

`DELETE /me` → 204, in one transaction (specification §4.8, ADR 0023): its upcoming walks become `Cancelled` (`Accepted` and `Pending` registrants notified after the commit) and all its walks stay, with `organizer: null`; its series stop; its links with its dogs are deleted; for each dog it was the primary owner of, the role passes to the oldest co-owner (`dog_primary_changed`), and the dog is deleted (upcoming registrations cancelled, photo erased, carer links with it, its carers told with `dog_deleted`) only if no co-owner remains; its registrations, devices, preferences, memberships, blocks (in both directions) and tokens are deleted, as well as its photo drafts and its photo files (avatar, drafts; spec V2 §4.16; a suspension keeps them), its paws, its souvenirs with their photos, tags, paws and comments (files included; its comments on other souvenirs stay without an author; the tags it put stay with `taggedById` null, the tags of the dogs deleted with it go with them), its carer profile, its reviews (those it wrote stay without author, `care_reviews.author_id` set to null; those about it are deleted), its care applications (its open and confirmed care requests and its upcoming cares as carer are cancelled first, then kept without creator or carer), and its friendships and friend requests on both sides (its interests, area and last activity go with the account row); the dog invitations it created or accepted stay, without an author, and the unused ones it created for its dogs are revoked (ADR 0074); the organizations of which it was the sole owner become `Closed`, and their phone, public e-mail, website, address label and point are erased; its conversation memberships and read markers are deleted (its direct and care conversations stay for the other person, sending closed; a care conversation whose application is deleted keeps its messages, `care_application_id` null); its messages and its reports stay without an author, and the reports that targeted it lose this target. After that, its still-valid access token gets 401 `auth.invalid_token` everywhere. A suspended account can delete itself: it is the only write that remains to it (right to erasure, ADR 0036); the reports that target it are kept, without this target.

Quick try (test accounts, `$ADMIN` as above):

```bash
OWNER=$(curl -s -X POST http://localhost:5080/api/v1/auth/dev -H 'Content-Type: application/json' -d '{"subject":"olga","displayName":"Olga"}' | jq -r .accessToken)
ORG=$(curl -s -X POST http://localhost:5080/api/v1/organizations -H "Authorization: Bearer $OWNER" -H 'Content-Type: application/json' \
  -d '{"name":"Club canin du lac","kind":"Club","city":"Annecy"}' | jq -r .id)
curl -s -X POST http://localhost:5080/api/v1/admin/organizations/$ORG/approve -H "Authorization: Bearer $ADMIN" \
  -H 'Content-Type: application/json' -d '{"name":"Club canin du lac","kind":"Club"}'
curl -s -X POST http://localhost:5080/api/v1/organizations/$ORG/memberships -H "Authorization: Bearer $BOB"   # then accept by $OWNER
curl -s -X POST http://localhost:5080/api/v1/walks -H "Authorization: Bearer $OWNER" -H 'Content-Type: application/json' \
  -d '{"title":"Cours collectif","startsAt":"2030-05-01T09:00:00Z","location":{"latitude":45.9,"longitude":6.13},
       "locationLabel":"Pâquier","maxDogs":8,"allowedSizes":["Small","Medium","Large"],"leashRule":"LeashRequired","access":"Open","organizationId":"'$ORG'"}'
curl -s -X POST http://localhost:5080/api/v1/blocks -H "Authorization: Bearer $OWNER" -H 'Content-Type: application/json' -d '{"userId":"<id>"}'
curl -s -X DELETE http://localhost:5080/api/v1/me -H "Authorization: Bearer $BOB"
```

#### What a suspended and a deleted account leave behind (V2 spec §4.16)

The access token of a suspended or deleted account stops working at once. A suspension hides, a deletion erases; what a suspension cancelled is not restored when it is lifted. Tests: `Users/AccountDeletionV2Tests.cs` (`Nothing_personal_remains` scans every foreign key to `users` and the stored files) and `Users/AccountSuspensionV2Tests.cs`, on the demo set.

| Data | Suspension | Deletion |
| --- | --- | --- |
| Avatar | Kept | Erased (files after the commit) |
| Photo drafts | Kept (purged at 24 h) | Deleted with their files |
| Area, interests, last activity | Kept; absent from the map | Erased |
| Carer profile | Kept; absent from the map and from the public profile | Deleted |
| Public profile | Visible as in V1 | 404 `user.not_found` |
| Friendships, friend requests | Kept; the person leaves others' lists, counts, suggestions and social proof; no notification | Deleted on both sides |
| Souvenirs and their photos | Hidden (404, lists, galleries, feed); files kept | Deleted, files erased |
| Paws, comments | Kept, hidden and left out of the counts | Paws deleted; comments kept without author |
| Tags made by the person | Kept | Kept, `taggedById` null |
| Links to dogs | Kept, the primary role too (nothing handed over) | Primary role to the oldest co-owner, or the dog deleted with its carer links; co-owner and carer links deleted |
| Care requests created | `Open` and `Confirmed` cancelled with their upcoming (or ongoing) cares, candidates and carer told | Same, then kept without creator, note, commune and cell |
| Applications as carer | `Pending` withdrawn, silently | Deleted (their care conversation stays, without application) |
| Cares to give | Upcoming ones cancelled, owners told | Same, `carerId` null |
| Reviews written, received | Written ones hidden; received ones kept | Written ones kept without author; received ones deleted |
| Conversation memberships | Kept; writing refused (`account.suspended`) | Deleted |
| Messages | Kept and displayed | Kept without author |
| Direct and care conversations | Kept | Kept for the other person, sending closed |
| Reports made and received | Kept | Kept, `reporterId` or `targetUserId` null |
| Photos of organisation pages | Kept | Kept, `uploaderId` null; a page left without owner is closed, its contact details and point erased |
| Devices | Deleted | Deleted (preferences too) |

## Demo data (development)

To try the app with a realistic community, the API can create a fictional data set around Seppois-le-Haut (Haut-Rhin). See [ADR 0027](../docs/adr/0027-demo-data.md). **V1 set**: 50 owners and 95 dogs, 10 dog educators, 45 walks within a 12 km radius (25 upcoming over three weeks, 20 past over six weeks, including 5 weekly series, one full walk and one cancelled), their registrations, about twenty discussion threads, 3 blocks and 4 reports. **V2 set**, so that a new account finds a living app on every tab:

| Feature | What the set contains |
| --- | --- |
| Profiles | 72 accounts: the 60 above and 12 members **without a dog** (carers, newcomers, the owners of a kennel and of a grooming salon). 61 have an area (a **cell centre** snapped by `HomeAreaGrid`, with its commune), 35 interests, all have a bio, a few hide their last activity |
| Carers | 14 carer profiles: 10 shown on the map, 3 available but hidden, 1 unavailable; house, apartment or other, enclosed garden or not, every size, varied kinds, places and days |
| Friends | 73 friendships (groups and bridges, so that mutual friends and friends of friends show), 9 pending requests (received, sent, with a message) and 1 ignored request (its sender still sees it sent) |
| Dogs | A description on every dog, « Il adore » on about thirty, a category 1 and a category 2 dog, 3 co-owned dogs, 5 regular-carer links, dogs created in the last days (« Nouveau chien » cards), birthdays today and within the week |
| Souvenirs | 43: linked to past walks or to a care journal, free-standing (recent ones in autumn and winter, older ones from the summer), both audiences, 1 to 6 photos (80 photo rows), tagged dogs, 94 paws, 23 comments, one hidden from the feed, one removed by an administrator, one whose files were erased |
| Feed | Souvenirs, new walks, new dogs, a birthday today and published care requests, for any new account |
| Care | 13 requests: open and published (3 applications, one withdrawn), targeted with a pending invitation, confirmed with a care to come, a care **in progress** (always, whatever the hour), 3 completed (one with its journal and two published reviews, one with a review still waiting for the other side, one older with two), cancelled, a weekly series, expired, one removed by an administrator; 14 applications, each with its care conversation |
| Conversations | 20 walk threads (with read markers: some unread), 8 private conversations between friends, 14 care conversations; Marie Schmitt has some of each, with unread messages |
| Organisations | 6 approved pages with an exact point, an address, contacts (fictional `example.org` and `01 99 00` numbers) and photos: 1 club, 2 educators, 1 kennel, 2 other professionals; 1 page still pending |
| Reports | 4 V1 reports and 8 about content (a message, a souvenir, a photo, a comment, a care request, a review, a friend request message): the eight `ReportType` values and the three states; the removed souvenir and care request, and the souvenir whose files were erased (`purged`) |

**Activation.** `DemoData:Enabled` is `true` in `appsettings.Development.json`, `false` everywhere else (the hosted demo sets it to `true` through an environment variable, see « Demo environment »). When disabled, the routes answer 404 like the test sign-in. The API refuses to start if `DemoData:Enabled` is true outside Development, Testing and Demo (allowlist, ADR 0031 and 0043), or if the test sign-in (`Auth:AllowDevLogin`) is off: the demo accounts sign in through it.

| Route (anonymous) | Role |
| --- | --- |
| `POST /api/v1/dev/demo-data` `{ "photos": true }` | Deletes the existing demo data then recreates the full set, in one transaction; answers `{ counts, photosRequested, photosStored, photosFailed }`. `photos` is `true` by default (optional body): it chooses whether pictures are downloaded; everyone has one either way. |
| `GET /api/v1/dev/demo-data` | `{ exists, counts, accounts }`: each account has `subject`, `displayName`, `photoUrl`, `kind` (`Educator` for whoever runs an organisation, otherwise `Owner`, members without a dog included), `dogNames` (the dogs of which the person is an owner), `organizationName` (the organization an educator runs or leads, otherwise `null`) and `showcaseTag` (see « Accounts to show the app with », otherwise `null`). The showcase accounts come first, in their order, then every other account by name. |
| `DELETE /api/v1/dev/demo-data` | Deletes the demo accounts and everything that belongs to them, **every row and every photo file** (avatars, dog photos, souvenir photos and their thumbnails, photos of organisation pages, drafts) → 204. A dog a real account is also linked to stays: a demo primary owner hands the role to the oldest remaining co-owner (as after an account deletion); a dog left with regular carers only is deleted with its photo. |

```bash
curl -s -X POST http://localhost:5080/api/v1/dev/demo-data -H 'Content-Type: application/json' -d '{"photos":true}'
curl -s http://localhost:5080/api/v1/dev/demo-data | jq '.accounts[] | {subject, displayName, kind}'
# sign in as a demo account: test sign-in with its subject
curl -s -X POST http://localhost:5080/api/v1/auth/dev -H 'Content-Type: application/json' \
  -d '{"subject":"demo-marie-schmitt","displayName":"Marie Schmitt"}' | jq -r .accessToken
curl -s -X DELETE http://localhost:5080/api/v1/dev/demo-data
```

**Accounts to show the app with.** `GET /dev/demo-data` lists these five first, each with a French `showcaseTag` that the app prints on the account row (`DemoShowcaseAccounts`, derived from the `subject` when the list is read: nothing is stored, so data generated earlier gets them too; `DemoShowcaseAccountTests` checks each tag against the generated set):

| Account | `showcaseTag` |
| --- | --- |
| `demo-marie-schmitt` | « Démo complète : discussions, amis, garde » |
| `demo-julie-bernard` | « Nouvelle venue : balades et souvenirs » |
| `demo-leonie-muller` | « Garde confiée, avec son journal » |
| `demo-camille-aubry` | « Gardienne sans chien » |
| `demo-manon-wagner` | « Pro : cani-rando et photos » |

Interesting accounts: **`demo-marie-schmitt` shows everything** (friends and friends of friends, requests received, sent and ignored, souvenirs, a confirmed care to come with its journal-to-be, Camille Aubry as a regular carer of Filou, private, care and walk conversations with unread messages, the full walk and a series), `demo-julie-bernard` (new in the village: a published request with applications, a friend request to answer, Câline looked after by Théo Lang), `demo-camille-aubry` (a member without a dog: carer on the map, accepted for a care, applications, a regular carer), `demo-celine-fischer` and `demo-pierre-obrecht` (a care in progress, with its journal; Biscotte's birthday is today), `demo-leonie-muller` and `demo-melanie-roth` (a completed care, its journal and two published reviews), `demo-joseph-ehret` and `demo-dylan-pfister` (a review waiting for the other side), `demo-thomas-haas` (has blocked two people: the « Participant bloqué » warning appears on several walks; an invitation to answer), `demo-sandrine-gutzwiller` (owner of the Club canin du Sundgau), `demo-eugenie-walch` (the kennel's page and its six photos), `demo-lucie-reinhard` (organization awaiting approval), `demo-romain-gasser` and `demo-laura-petit` (co-owners of Oscar; Laura registered him for « Cani-balade au lever du soleil »), `demo-monique-biehler` and `demo-louis-fournier` (co-owners of Kiki). A **new account** (any other test sign-in) sees the map with every kind of pin, the feed with every kind of card and the souvenirs open to all members. For reports, sign in as an administrator (`admin@dogo.local`) and read `GET /admin/reports` (open, reviewed and closed reports on content, one of them purged).

**One generation at a time, to the end.** With photos, a generation takes minutes on a small server, longer than the app waits (20 s). `POST /dev/demo-data` therefore ties it to the application and not to the request: a client that leaves does not stop it, and the new set replaces the previous one when it ends. A second `POST` meanwhile is refused with 409 `demo.generation_running` (two at once would hold twice the pictures in memory); `GET` keeps answering with the previous set. It stays all or nothing: a failure, or a shutdown of the application, keeps the previous data and erases the new files. A failure after the client has left is only in the log. The place is held by the process: it is not shared between several instances.

**What is touched.** A demo account is a `Dev` account whose `providerSubject` starts with `demo-` (reserved prefix). Generating or deleting never changes another account, nor its dogs, walks, organizations or messages: a demo walk where another account registered or wrote is kept like that of a deleted account (cancelled if upcoming, without an organizer), as is a demo organization that has another member. A demo dog that another account also owns stays too; the unused invitations the demo accounts created for it are revoked (ADR 0074). Only the blocks of a demo account placed by another account disappear, as on any account deletion. Dates are relative to the time of generation: regenerating puts the « upcoming » walks back in the future. A walk named after a weekday takes place on it (« Balade du dimanche » is the next Sunday), a walk planned earlier today moves to the next day at the same time, and no message points at a given weekday (`DemoDataContentTests`, which builds the set for a whole week at several hours). The texts speak of autumn and winter for recent content and of summer for the older one: they fit a generation in the cold months. The content is deterministic (same names, same walks, same threads at each generation). The generator (`Features/DemoData/`) separates the tables (`DemoPeople`, `DemoBreeds`, `DemoPlaces`, `DemoCommunity`, `DemoWalks`, `DemoConversations`, and for V2 `DemoFriends`, `DemoSouvenirs`, `DemoCare`, `DemoProfessionals`) from the logic (`DemoDataBuilder`, in partial files next to each table); it writes directly through the `DbContext` (past walks, backdated messages), respecting all the rules of the specification (`DemoDataInvariantTests`: `Covers_v2_content` for the coverage, `V2_data_follows_the_rules_of_the_api` for the rules). **Removal** (`DELETE`, or the next generation) goes through `DemoDataService.RemoveAllAsync`: it collects every file before deleting (the cascade of a souvenir, of a page or of a conversation would leave the files behind), then deletes in one transaction: requests the demo accounts created (kept and cancelled, like the request of a deleted account, when another account applied), conversations only demo accounts belong to, the comments and reviews they wrote on other people's content; what other accounts created is never touched.

**Pictures** ([ADR 0061](../docs/adr/0061-demo-pictures-from-a-curated-manifest.md)). They are chosen by hand and listed in a manifest, the embedded resource `Features/DemoData/Assets/demo-photos.json`, holding 284 entries, one per slot, all from Pixabay and therefore without an address: **their files only come from a photo pack**. The generator computes the **slots** of the set it builds, and an entry fills exactly its slot:

| Slot | What it is | Without a picture |
| --- | --- | --- |
| `dog:{ownerKey}/{dogName}` (95) | The picture of every dog (owner: its primary owner) | Drawn by the API |
| `member:{key}` (50) | The avatar of a person who expects a real photo | DiceBear drawing, then drawn by the API |
| `souvenir:{key}:{position}` (77) | A photo of a souvenir that is neither removed nor erased | Drawn by the API |
| `page:{pageKey}:{position}` (22) | A photo of an organisation's page | Drawn by the API |

The other **22 people keep a drawn avatar** (`DemoPeople.DrawnAvatars`, each with an optional seed of its own, default the demo `subject`): everyone who plays a bad role (reported, blocked, author of removed content or spam) is among them, so that a real face is never attached to such a character. They have no `member:` slot.

An entry:

```json
{ "slot": "souvenir:julie-snow:0", "source": "wikimedia", "sourceId": "12345",
  "url": "https://upload.wikimedia.org/…/photo.jpg", "page": "https://commons.wikimedia.org/wiki/File:…",
  "author": "…", "licence": "CC BY-SA 4.0", "breed": "Golden retriever", "scene": "dog-snow" }
```

`source` is `pixabay`, `pexels`, `wikimedia` or `openverse`; `sourceId` is letters, digits, `_` and `-`; `url` is null or https on `upload.wikimedia.org`, `thumb.wikimedia.org`, `live.staticflickr.com`, `cdn.stocksnap.io` or `images.pexels.com` (**always null for `pixabay`**, which forbids permanent links); `licence` is `Pixabay`, `Pexels`, `CC0`, `Public domain`, `CC BY x` or `CC BY-SA x`; `breed` is the dog's breed for a dog slot, null or a breed of the dogs tagged on the souvenir otherwise, and null for a person or a page; `scene` is the scene of the slot (each souvenir and page declares one per photo). All fields are required (`url` and `breed` may be null). `DemoPhotoManifestTests` checks the committed manifest against these rules (unique slot, unique source and identifier, unique address, known slot); and that **every** slot is filled. An entry that breaks a rule of its own is ignored at generation.

**The list of slots to curate**, with their kind, scene, breeds, who or what they are about, the text they illustrate and, for a souvenir, its age in days:

```bash
cd api
dotnet build
UZU_DEMO_SLOTS_FILE=/tmp/demo-slots.json tests/Uzu.Api.Tests/bin/Debug/net10.0/Uzu.Api.Tests -class Uzu.Api.Tests.DemoData.DemoPhotoManifestTests
```

**Photo pack.** The pack holds files `{source}-{sourceId}.jpg` (or `.jpeg`, `.png`, `.webp`) named after the entries of the manifest. It can be in two places, and for each entry the order is: file of the folder, otherwise object of the bucket, otherwise the `url` of the entry, otherwise the fallback. No picture file is ever committed.

- **Local folder**: `DemoData:Photos:PackDirectory` (empty by default), **outside the repository**, relative to the application folder if the path is not absolute.
- **Bucket** (`Storage:Provider=S3` only): objects `{prefix}{source}-{sourceId}{extension}` of `Storage:S3:Bucket`, read with the same `Storage:S3` credentials. `DemoData:Photos:PackPrefix` is `demo-pack/` by default (nothing to set on a host); empty disables it; otherwise folder names (letters, digits, `.`, `_`, `-`, no leading dot) each followed by `/`, or startup is refused. The prefix is listed once per generation (page after page) and only listed objects are read, four at a time at most; listings and reads that fail for a passing reason (network, timeout, 429, 408, 5xx, « Too many connections ») are tried `DownloadAttempts` times with `RetryDelay`, each attempt within `Timeout`; reading counts against `TotalTimeout`. The photo API never serves these objects and removing the demo data never deletes them: their keys contain a `/`, which no stored photo name does.

**Checking the pack** without generating anything (nothing is downloaded, and the content of the files is not checked):

```bash
curl -s http://localhost:5080/api/v1/dev/demo-data/photo-pack   # {"entries":284,"found":284}
```

`found` counts the entries whose file is in the folder or in the bucket; a bucket that cannot be listed answers 503 `demo.photo_pack_unavailable`, the detail staying in the log. The route exists like the other `/dev/demo-data` routes.

**Uploading the pack to the bucket**, with the files of a local folder (a [file-based app](https://learn.microsoft.com/dotnet/core/sdk/file-based-apps), `tools/upload-demo-pack.cs`):

```bash
cd api
# Storage__S3__ServiceUrl, Storage__S3__Region, Storage__S3__AccessKeyId and Storage__S3__SecretAccessKey set in the
# environment; Storage__S3__Bucket is "photos" if unset, DemoData__Photos__PackPrefix "demo-pack/".
dotnet run tools/upload-demo-pack.cs -- <folder of the photo pack>
```

It uploads the files the manifest names (and nothing else of the folder), leaves the objects already there with the same size, retries passing failures, uploads four files at a time at most, and ends with `uploaded`, `skipped`, `missing locally` and `failed` counts. Exit code 0 when the bucket has every picture of the manifest, 1 when one is missing locally or failed, 2 when nothing could be tried. It never prints a secret or the address of the storage.

**What every fetched picture goes through**: the checks and cleaning of an uploaded photo (5 MB at most, real format JPEG, PNG or WebP, decoded and re-encoded without metadata, thumbnail for souvenir and page photos), whether it comes from the folder, from the bucket or from a download. **The same bytes are never placed twice** in one generation (SHA-256: the second slot falls back). **A failed picture never fails the generation** and never borrows another one's: it falls back.

**Downloads.** The requests carry no user data: a generic user agent (`DemoData:Photos:UserAgent`), no cookie, the avatar seed is a fictional `subject`; redirects are not followed. At most **2 at a time from the Wikimedia servers** and 4 from each other host, avatars 150 ms apart (DiceBear allows 10 PNG avatars per second; style « Notionists », CC0 1.0), 10 s per request, 5 attempts when the network fails or the server answers 429, 408 or 5xx; a `Retry-After` header is waited for as long as it fits in the time left. **180 s for all the downloads** (`TotalTimeout`; **8 minutes in the `Demo` environment**, `appsettings.Demo.json`); what is not downloaded by then falls back. The pack folder does not count against that time; the pack of the bucket does. `photosStored` counts the pictures fetched and stored, `photosFailed` those that had a source and got nothing from it; `counts.photos` counts every person and dog with a picture. With `{"photos":false}` nothing is requested or read from a pack: everything is drawn, offline.

**Without a photo pack**, a generation with photos downloads the 72 drawn avatars (50 as the stand-in of a photo, 22 on purpose) and draws everything else.

**Drawn pictures.** A landscape drawn with SkiaSharp from a fixed seed (`DemoImages`: sky, sun, two hills, in a hue of its own), with a silhouette for a person and a paw print for a dog; written by the API itself (nothing to download, nothing to license, no metadata), always the same for the same seed.

**Licences.** Author and licence of each curated picture are recorded in the manifest; there is no credits screen. Pictures under CC BY or CC BY-SA require a credit when distributed: they stay in private demos.

## Hardening (ADR 0031)

**Environments.** The test sign-in (`Auth:AllowDevLogin`) and the demo data (`DemoData:Enabled`) are allowed only in `Development`, `Testing` (environment of the automated tests) and `Demo` (hosted demo, ADR 0043): in any other environment (`Staging`, `Production`, a typo…), the API refuses to start if either is active. Never deploy a server in `Development` or `Testing`; `Demo` is only for a demo with fictional data (see « Demo environment »).

**Startup checks.** Outside Development (so also in Demo), the API refuses to start if:
- `Auth:Jwt:SigningKey` or `Auth:IdentityHold:Key` is the development key committed in `appsettings.Development.json`;
- `ConnectionStrings:Dogo` is empty;
- the `Europe/Paris` time zone cannot be found (image without `tzdata`: install the package); series and notification texts depend on it.

In Production only (not in Demo), it also refuses `Notifications:Provider=Log` (no notification would go out), Apple and Google audiences that are both empty (every sign-in would be refused), `AllowedHosts` that is missing, empty or accepts any host (`*`, `[::]`, `0.0.0.0`, alone or among names), and `Proxy:Enabled` that is not set, `true` or `false` (behind an undeclared proxy, every client would share its address and its rate limits), and `Auth:IdentityHold:Key` that is not set (a suspended or blocked person could delete their account and start again). These checks run only under the exact name `Production`: `Demo`, `Testing` and any other name (`Staging`…) skip them.

**Rate limiting.** In-memory counters, per instance, fixed windows, no queue:

| Limit | Scope | Key | Default |
| --- | --- | --- | --- |
| `RateLimiting:Auth` | `/api/v1/auth/*` (all methods) | client IP address (IPv6: per /64) | 60 per minute |
| `RateLimiting:Writes` | any write (POST, PUT, PATCH, DELETE) outside `/auth` | signed-in user, otherwise IP address | 60 per minute |
| `RateLimiting:SensitiveWrites` | in addition: registrations, messages, membership requests, friend requests and their acceptance (`sendFriendRequest`, `acceptFriendRequest`), publishing a souvenir (`createSouvenir`), putting a paw (`pawSouvenir`), commenting (`createComment`), reports, removal of reported content, photo uploads (avatar, dog, draft), attaching a photo to an organisation page (`addOrganizationPhoto`), device registration, dog invitation creation, turning the calendar feed on, off or replacing its address (`enableCalendarFeed`, `disableCalendarFeed`, `resetCalendarFeed`), and viewing and accepting an invitation by its token (including the `GET`) | signed-in user, otherwise IP address | 30 per 10 minutes |
| `RateLimiting:CalendarFeed` | the anonymous calendar feed `GET /calendar/{token}.ics` | client IP address (IPv6: per /64) | 300 per 10 minutes |
| `RateLimiting:Reads` | every `GET` of a signed-in user, search included, `/health` and photo files excepted | signed-in user | 600 per minute |
| `RateLimiting:Search` | in addition: `GET /search` | signed-in user, otherwise IP address | 180 per minute |
| `RateLimiting:Photos` | photo files, `/photos/{fileName}`, requested without a token | client IP address (IPv6: per /64) | 3,000 per minute |

Beyond that: 429 `application/problem+json` with `code` = `rate_limit.exceeded` and the `Retry-After` header (seconds). Sensitive requests are recognized by the name of their endpoint, whatever the method (`RateLimiting.SensitiveEndpoints`, a test checks that every name exists): a new write that notifies someone or stores a file, or a route that takes a token, must be added to it. `RateLimiting:Enabled=false` switches everything off (this is the case in the test suite).

**Reverse proxy.** By default, the API ignores `X-Forwarded-For` and `X-Forwarded-Proto`: without a proxy, a client could write any address it likes there. Behind a proxy, set `Proxy__Enabled=true` and the proxy's address (`Proxy__KnownProxies__0=10.0.0.2`) or its network (`Proxy__KnownNetworks__0=10.0.0.0/24`); only these senders (and the loopback) are trusted, and only the rightmost entry is read (`Proxy:ForwardLimit`, 1 by default, to be raised only for a chain of trusted proxies). Do not use the `ASPNETCORE_FORWARDEDHEADERS_ENABLED` variable: it trusts any sender.

**Headers and size.** `X-Content-Type-Options: nosniff` on all responses; `Strict-Transport-Security` (one year, no subdomains) on HTTPS responses outside Development. Request body limited to 256 KB (413 `request.too_large`), except photos, which keep their 6 MB limit.

**`AllowedHosts`.** Is `*` in `appsettings.json`, which Production refuses at startup. In production, set it to the public name of the API, for example `AllowedHosts=api.example.com` (several names separated by `;`): a request with another `Host` header gets 400.

**Logs.** The `Log` provider writes the text of notifications (an excerpt of feed messages) only at Debug level; sending through Expo masks device tokens and truncates logged responses to 500 characters.

**Displayed administrator.** The `isAdmin` field returned by `GET /me` and by sessions follows the full rule (active account, test account only in Development and Testing), like the `/admin` routes.

**Identity tokens.** Only RS256 is accepted for Apple and Google tokens (`ValidAlgorithms`), the only algorithm their OpenID configurations publish.

## Server time per request

The app feels slow: this tells how much of a request is spent on the server and in the database. `Diagnostics:RequestTiming:Enabled` (`Diagnostics__RequestTiming__Enabled`) switches it on; it is `true` in Development and in the hosted Demo (their `appsettings.*.json`), `false` everywhere else (Production, and the `Testing` environment unless a test turns it on). When it is off, no middleware is installed: no header, no log line, and the database interceptor finds no request to record into.

- **Header.** Every response carries `Server-Timing: app;dur=12.3, db;dur=4.5;desc="3 queries"`. `app` is the time, in ms, from the start of the middleware (right after the exception handler: authentication, the account check and the endpoint are inside) until the response headers are sent; `db` is the time EF Core measured for the database commands of the request, and `desc` their number. Read it with `curl -si ... | grep -i server-timing`, in the browser developer tools (Network, Timing) or in the app's network inspector. The time of a query is that of the command execution (up to the first row), not of materialising the rows, which is counted in `app`. `app` minus `db` is roughly the time spent outside the database.
- **Log line.** One `Information` line per request, when it ends: `GET /api/v1/walks/{id:guid} responded 200 in 18.4 ms, 3 database commands in 6.2 ms` (method, **route pattern**, status, total ms, number of database commands, database ms). `(unmatched)` stands for the pattern of a request that matched no endpoint (404, 405). A request that ends in an unhandled exception is logged with status 500. The raw path and the query string are **never** logged, because the address of a calendar feed carries a secret ([ADR 0059](../docs/adr/0059-calendar-subscription-feed.md)); that is also why the hosting request logs stay off (`Microsoft.AspNetCore.Hosting.Diagnostics`, `Program.cs`). Look for a high command count first (an N+1 shows as dozens of commands), then for a large gap between `app` and `db`.
- **Database commands.** `RequestTimingInterceptor` (an EF Core `DbCommandInterceptor`, registered on `UzuDbContext` in `PersistenceSetup`) adds every command (reader, scalar, non-query, sync, async, failed) to the counters of the current request, found through `IHttpContextAccessor`. A command run outside a request (scheduled jobs, startup migrations) finds no request and is ignored.
- Code: `Infrastructure/Http/RequestTiming.cs`; tests: `dotnet test --filter "FullyQualifiedName~RequestTimingTests"`. The header is added by middleware, so `openapi.json` does not change.

## Database connections, context pool and warm-up

Every database command costs one round trip (about 22 ms from the API in Frankfurt to the database in Ireland), so what matters is how many commands a request runs and whether it waits for a connection to open.

- **Context pool.** `UzuDbContext` is registered with `AddDbContextPool` (`Infrastructure/Persistence/PersistenceSetup.cs`): a context is taken from a pool and reset at the end of the request instead of being built each time. This is safe because the context holds no state of its own (its only dependencies are the options and the singleton `TimeProvider`); do not add a field or a scoped dependency to it. The `RequestTimingInterceptor` is a singleton that finds the request through `IHttpContextAccessor`, so it works with pooling. A code that needs several contexts at the same time (`IDbContextFactory`) must register `AddPooledDbContextFactory`, not `AddDbContextFactory`.
- **Connection pool (Npgsql).** The API takes the **whole connection string from configuration** (`ConnectionStrings__Dogo`); nothing is built in code, so the pool is tuned by keywords appended to that string (Npgsql [connection string parameters](https://www.npgsql.org/doc/connection-string-parameters.html), [keepalive](https://www.npgsql.org/doc/keepalive.html)):

  | Keyword | Default | Recommended for the hosted demo | Why |
  | --- | --- | --- | --- |
  | `Minimum Pool Size` | 0 | `2` | Two physical connections stay open (and are opened at startup by the warm-up), so a call after a quiet period does not pay for TLS and authentication. |
  | `Maximum Pool Size` | 100 | `7` | With the Supabase **session pooler** (port 5432) each Npgsql connection holds one pooler client, and the number of clients is capped by the project's pooler "Pool Size" (15 by default; check Database settings, Connection pooling). A deploy briefly runs two instances: 2 x 7 = 14 stays under 15. Lower the value rather than raise it. |
  | `Keepalive` | 0 (off) | `30` | Seconds of inactivity before Npgsql pings the connection, so a connection dropped by the pooler or the network is noticed and replaced instead of failing the next request. |
  | `Connection Idle Lifetime` | 300 | `300` (default, may be written out) | Seconds after which idle connections **above** `Minimum Pool Size` are closed; the minimum ones stay. |

  Example: `Host=...;Port=5432;Database=postgres;Username=postgres.<ref>;Password=...;SSL Mode=Require;Trust Server Certificate=true;Minimum Pool Size=2;Maximum Pool Size=7;Keepalive=30;Connection Idle Lifetime=300`. Not verified against the hosted Supabase project: whether the pooler closes idle client connections on its side (the keepalive is there for that case).
- **Warm-up at startup** (`Infrastructure/Hosting/StartupWarmUp.cs`). The first call of each route after a start is 2 to 10 times slower than the following ones (EF Core compiles the query, the JIT compiles the code, the first connection is opened). When `Startup:WarmUp:Enabled` is true (`appsettings.Demo.json` and `appsettings.Production.json`; off in Development and in tests), a hosted service waits for `ApplicationStarted` (the port is already listening, readiness is not delayed), opens the `Minimum Pool Size` connections (at least one) at the same time, then runs once each hot read query for an account and a position that do not exist, so that nothing is read or written: account status, `me`, walk search, feed (every filter), places, search (with and without a position) and the inbox. A step that fails is logged as a warning and skipped, the whole run is cut after `Startup:WarmUp:Budget` (20 s by default) and at shutdown. The log tells what was done: `Warm-up: 7 steps done, 0 failed, in ... ms`. A new hot query is added by registering a `WarmUpStep` in `StartupWarmUp.HotQueries`.

## S3 photo storage

`Storage:Provider` chooses the implementation of `IPhotoStorage`: `Local` (default, a folder on the server, [ADR 0010](../docs/adr/0010-photo-storage.md)) or `S3` (objects in a bucket of an S3-compatible service: Supabase Storage, MinIO, AWS S3; [ADR 0043](../docs/adr/0043-hosted-demo.md)). This is what makes a host with an ephemeral disk possible, such as the hosted demo.

- **Settings**: `Storage:S3:ServiceUrl`, `Bucket`, `Region`, `AccessKeyId`, `SecretAccessKey`, all required with `Provider=S3`: otherwise the API refuses to start, naming each missing value (`Storage:S3:Bucket is empty but Storage:Provider is S3…`). A `ServiceUrl` that is not an http or https URL is refused too. The values are not tried on the network at startup: a missing bucket or wrong keys show up at the first photo (500), in the logs. The secret is never written in a file of the repository (`Storage__S3__SecretAccessKey`).
- **Nothing changes for the client**: `/photos/{fileName}` and `photoUrl` are unchanged, the API relays the bytes and the bucket stays private. An invalid name or a missing object answers 404 as with the disk; an error from the storage service (network, permissions) answers 500, it does not pose as a missing photo.
- **Names**: the same as on disk (32 hexadecimal characters and the extension), validated by the same function (`PhotoFileNames`) before any call to the bucket. The object's content type follows the extension.
- **Deletion**: idempotent and without exception (S3 answers success for a missing key); a failure is logged as a warning and the object stays in the bucket.
- **Client** (`S3PhotoStorage.CreateClient`): AWSSDK.S3, explicit service address, path-style addressing (`ForcePathStyle`: the bucket is in the path and not in the host name), adjustable signing region, and checksums only when the protocol requires them (`RequestChecksumCalculation` and `ResponseChecksumValidation` set to `WHEN_REQUIRED`): since version 4 of the SDK, it adds them by default to every upload, and several S3-compatible services refuse them. The names of these properties are those of SDK 4.1.2 (the project compiles with it); only MinIO has been tried, not Supabase.
- **Memory**: a photo is **streamed** from the bucket to the client, never loaded in memory (`IPhotoStorage.OpenReadAsync` returns a `PhotoContent`: a forward-only stream over the response of the storage service, and the size from the object metadata, sent as `Content-Length`). The storage connection is held until the last byte is sent or the client goes away, then released with the response; the local storage streams a `FileStream` the same way. The content type is taken from the extension of the name (the only formats ever stored), not from the object metadata, which a bucket may report as `application/octet-stream`.
- **Trying it locally**: a MinIO is enough (container `server /data` with `MINIO_ROOT_USER` and `MINIO_ROOT_PASSWORD`, port 9000), a bucket created with `mc` or the AWS SDK, then `Storage__Provider=S3`, `Storage__S3__ServiceUrl=http://localhost:9000`, `Storage__S3__Region=us-east-1` and the container's keys. The tests (`S3PhotoStorageTests`, `S3PhotoApiTests`, `DemoPhotoS3PackTests`) do the same with Testcontainers; `DemoPhotoBucketPackTests` covers the failures of the bucket photo pack with a fake.

## Demo environment (hosted demo)

`ASPNETCORE_ENVIRONMENT=Demo` (with its settings file `appsettings.Demo.json`, shipped in the image: 8 minutes for the photos of a generation) opens the development tools (test sign-in, demo data) on an online server: a free demo to show the app without the developer's computer running. [ADR 0043](../docs/adr/0043-hosted-demo.md); step-by-step guide: [`docs/hosted-demo.md`](../docs/hosted-demo.md).

- **Open**: `Demo` is in the allowlist of development tools (`UzuEnvironments.DevToolEnvironments`), like `Development` and `Testing`: `Auth:AllowDevLogin` and `DemoData:Enabled` can be true there, the `/auth/dev` and `/dev/demo-data` routes are declared if their option is true (otherwise 404 as elsewhere), and a test account can be an administrator there if its email is in `Admin:Emails`. **Do not fill in `Admin:Emails` in the demo**: anyone could then sign in through the test sign-in with this email and be an administrator.
- **Unchanged, as in production**: the committed development signing key stays refused (a real key is required), the connection string and the `Europe/Paris` time zone are required, HSTS is sent on HTTPS responses, `AllowedHosts` and rate limiting apply.
- **Other difference**: migrations are applied at startup, as in Development (the free host has no step before deployment). Elsewhere, it is the migrations bundle (see « Migrations »).
- **Not required**: the checks specific to `Production` (a notification provider other than `Log`, Apple or Google audiences, `AllowedHosts`, `Proxy:Enabled`) do not apply: notifications stay in the logs.
- **Good to know**: the demo API is open to anyone who knows its address; it must contain only fictional, disposable data.

## Migrations

```bash
cd api
dotnet tool restore
dotnet ef migrations add <Name> --project src/Uzu.Api --output-dir Infrastructure/Persistence/Migrations
```

Outside Development and Demo, migrations are not applied at startup. **In production, use the migrations bundle** contained in the image (`/app/efbundle`, [ADR 0038](../docs/adr/0038-production-image-and-migrations.md)):

```bash
docker run --rm --entrypoint ./efbundle -e "ConnectionStrings__Dogo=Host=…;Database=dogo;Username=…;Password=…" dogo-api:<tag>
```

For a development database or to review the SQL, either of these:

```bash
# directly on a database
ConnectionStrings__Dogo="Host=…;Database=dogo;Username=…;Password=…" \
  dotnet ef database update --project src/Uzu.Api

# or an idempotent SQL script to review then run
dotnet ef migrations script --idempotent --project src/Uzu.Api --output migrate.sql
```

## Image and deployment

```bash
cd api
docker build -t dogo-api:local .   # production image: user « app », port 8080, volume /data/photos
```

Free online demo (Render and Supabase, `Demo` environment): [guide](../docs/hosted-demo.md). The image contains the API and the migrations bundle. Building the image does not write `openapi.json` (`OpenApiGenerateDocuments=false` in the `Dockerfile` only). Full procedure (architecture, variables, backups, hosts, checklist): [deployment guide](../docs/deployment.md). Production Docker Compose example: [`deploy/docker-compose.production.example.yml`](deploy/docker-compose.production.example.yml).

## OpenAPI description

`api/openapi.json` is regenerated on every `dotnet build` (package `Microsoft.Extensions.ApiDescription.Server`) and must be committed: CI fails if it is not up to date. The mobile TypeScript client is generated from this file. Each endpoint declares an `operationId` (`WithName`), a tag, a summary and all its responses, including errors.

## Configuration

| Key | Environment variable | Default | Role |
| --- | --- | --- | --- |
| `ConnectionStrings:Dogo` | `ConnectionStrings__Dogo` | — (Development: Docker database) | PostgreSQL + PostGIS database |
| `Auth:Jwt:SigningKey` | `Auth__Jwt__SigningKey` | — (Development: dev value) | HMAC key of the access tokens, 32 bytes at least; startup refused otherwise, or if it is the development key outside Development |
| `Auth:Jwt:Issuer`, `Auth:Jwt:Audience` | `Auth__Jwt__Issuer`, `Auth__Jwt__Audience` | `dogo-api`, `dogo-app` | Issuer and audience of the access tokens |
| `Auth:AllowDevLogin` | `Auth__AllowDevLogin` | `false` (Development: `true`) | Enables `POST /auth/dev`; startup refused if true outside Development, Testing and Demo |
| `Auth:Apple:Audiences` | `Auth__Apple__Audiences__0`, … | empty | Identifiers accepted as the audience of Apple tokens (bundle id) |
| `Auth:Google:Audiences` | `Auth__Google__Audiences__0`, … | empty | OAuth client identifiers accepted for Google; in Production, startup refused if Apple and Google are both empty |
| `Admin:Emails` | `Admin__Emails__0`, … | empty (Development: `admin@dogo.local`) | Emails of the administrators (`isAdmin`, `/admin` routes), ADR 0020 |
| `Admin:ReportEmail` | `Admin__ReportEmail` | empty | Address to notify of each report; not used yet (reports are logged and notified to administrators by push) |
| `Auth:Jwt:RefreshTokenGracePeriod` | `Auth__Jwt__RefreshTokenGracePeriod` | `00:01:00` | Time during which a replaced refresh token is still accepted (ADR 0035); between 0 (disabled) and 5 minutes, startup refused otherwise |
| `Auth:Jwt:RefreshTokenRetention` | `Auth__Jwt__RefreshTokenRetention` | `30.00:00:00` | How long expired or revoked tokens are kept before the purge |
| `Auth:IdentityHold:Key` | `Auth__IdentityHold__Key` | — (Development: dev value) | HMAC key of the identity holds (ADR 0075), 32 bytes at least; required in Production, feature off with a warning elsewhere; startup refused if it is too short, or if it is the development key outside Development |
| `Auth:IdentityHold:Retention` | `Auth__IdentityHold__Retention` | `365.00:00:00` | How long a suspension or a block is held after an account deletion; positive and at most 365 days, startup refused otherwise |
| `Storage:Provider` | `Storage__Provider` | `Local` | `Local` (folder) or `S3` (S3-compatible bucket); ADR 0043 |
| `Storage:Local:Path` | `Storage__Local__Path` | `./data/photos` | Photo folder with `Local` |
| `Storage:S3:ServiceUrl` | `Storage__S3__ServiceUrl` | empty | With `S3`: address of the S3 API (http or https URL), required |
| `Storage:S3:Bucket` | `Storage__S3__Bucket` | empty | With `S3`: bucket name (private), required |
| `Storage:S3:Region` | `Storage__S3__Region` | empty | With `S3`: signing region, for example `eu-central-1`; required |
| `Storage:S3:AccessKeyId`, `Storage:S3:SecretAccessKey` | `Storage__S3__AccessKeyId`, `Storage__S3__SecretAccessKey` | empty | With `S3`: access keys, required; the secret never in a file of the repository |
| `Photos:MaxPixels` | `Photos__MaxPixels` | `25000000` | Decoded pixels at most per photo (413 `photo.too_large` beyond); ADR 0032 |
| `Photos:MaxSide` | `Photos__MaxSide` | `2048` | Long side kept, in pixels (reduction beyond); brought back between 16 and 16,384 |
| `Photos:JpegQuality`, `Photos:WebpQuality` | `Photos__JpegQuality`, `Photos__WebpQuality` | `90`, `85` | Quality of rewritten JPEGs and WebPs; brought back between 1 and 100 |
| `Friends:MaxPendingSent` | `Friends__MaxPendingSent` | `30` | Pending sent friend requests per person, ignored ones included (409 `friend.pending_limit` beyond); at least 1, startup refused otherwise |
| `Feed:RadiusKm` | `Feed__RadiusKm` | `15` | Feed radius around the reader's point, in kilometres; positive, startup refused otherwise |
| `Feed:NewWalkDays` | `Feed__NewWalkDays` | `7` | Maximum age of a "new walk" card, in days; at least 1 |
| `Feed:NewDogDays` | `Feed__NewDogDays` | `14` | Maximum age of a "new dog" card, in days; at least 1 |
| `Feed:NewCountCap` | `Feed__NewCountCap` | `20` | Highest count of `POST /feed/visit` (above it: the cap and `capped: true`); at least 1 |
| `Photos:ThumbnailSide` | `Photos__ThumbnailSide` | `640` | Long side of a draft's thumbnail, in pixels; brought back between 16 and `Photos:MaxSide` (ADR 0046) |
| `Photos:AvatarVariantSide`, `Photos:AvatarVariantQuality` | `Photos__AvatarVariantSide`, … | `256`, `75` | Square the variant of an avatar or a dog photo covers, in pixels (brought back between 16 and `Photos:MaxSide`), and its WebP quality (brought back between 1 and 99) |
| `Photos:SmallThumbnailSide`, `Photos:SmallThumbnailQuality` | `Photos__SmallThumbnailSide`, … | `384`, `75` | Square the small thumbnail of a `Photo` covers (16 to `Photos:ThumbnailSide`), and its WebP quality (1 to 99) |
| `Photos:Backfill:Enabled` | `Photos__Backfill__Enabled` | `true` | Runs the variant backfill of older photos (needs `BackgroundJobs:Enabled`) |
| `Photos:Backfill:PhotosPerRun`, `Photos:Backfill:Pause` | `Photos__Backfill__PhotosPerRun`, … | `10`, `00:00:01` | Photos handled per run (one run per `BackgroundJobs:Interval`; brought back between 1 and 1,000) and the pause after each (0 or more) |
| `Photos:DraftLifetime` | `Photos__DraftLifetime` | `1.00:00:00` | Age after which an unattached draft is purged; at least one minute |
| `Photos:MaxDraftsPerUser` | `Photos__MaxDraftsPerUser` | `20` | Pending drafts per person (409 `photo.draft_limit` beyond); at least 1 |
| `Photos:RemovedRetention` | `Photos__RemovedRetention` | `90.00:00:00` | Longest retention of the files of content removed by moderation: `RemovedContentPurgeJob` erases them at the latest this long after the removal, sooner when every report on the content is closed (`0` erases at the next run) |
| `Notifications:Provider` | `Notifications__Provider` | `Log` | `Log` (log only) or `Expo` (real sending); `Log` refused in Production |
| `Notifications:Expo:AccessToken` | `Notifications__Expo__AccessToken` | empty | Expo access token, only if enhanced push security is enabled |
| `DemoData:Enabled` | `DemoData__Enabled` | `false` (Development: `true`) | Enables `/dev/demo-data`; startup refused if true outside Development, Testing and Demo or without `Auth:AllowDevLogin` (ADR 0027, 0031, 0043) |
| `DemoData:Photos:PackDirectory` | `DemoData__Photos__PackDirectory` | empty | Local photo pack of the demo data (ADR 0061); relative to the application folder if not absolute |
| `DemoData:Photos:PackPrefix` | `DemoData__Photos__PackPrefix` | `demo-pack/` | With `Storage:Provider=S3`: prefix of the photo pack in the bucket; empty disables it, otherwise it ends with `/` (startup refused) |
| `DemoData:Photos:UserAgent` | `DemoData__Photos__UserAgent` | `uzu-demo-data/1.0 (development seed data)` | User agent of the demo photo downloads |
| `DemoData:Photos:Timeout`, `TotalTimeout` | `DemoData__Photos__Timeout`, … | `00:00:10`, `00:03:00` | Timeout per request and for all the downloads and bucket pack reads (what is not fetched by then falls back); `TotalTimeout` is `00:08:00` in `Demo` (`appsettings.Demo.json`) |
| `DemoData:Photos:MaxParallelDownloads` | `DemoData__Photos__MaxParallelDownloads` | `4` | Simultaneous downloads from each host (2 at most from the Wikimedia servers) |
| `DemoData:Photos:DownloadAttempts`, `RetryDelay`, `AvatarInterval` | `DemoData__Photos__DownloadAttempts`, … | `5`, `00:00:00.500`, `00:00:00.150` | Attempts per download or bucket pack read, wait between attempts (multiplied by the attempt number), spacing of the avatar requests |
| `RateLimiting:Enabled` | `RateLimiting__Enabled` | `true` | Rate limiting (see « Hardening ») |
| `RateLimiting:Auth:PermitLimit`, `Window` | `RateLimiting__Auth__PermitLimit`, … | `60`, `00:01:00` | `/auth` requests per IP address and per window |
| `RateLimiting:Writes:PermitLimit`, `Window` | `RateLimiting__Writes__PermitLimit`, … | `60`, `00:01:00` | Writes per user and per window |
| `RateLimiting:SensitiveWrites:PermitLimit`, `Window` | `RateLimiting__SensitiveWrites__PermitLimit`, … | `30`, `00:10:00` | Sensitive writes per user and per window |
| `RateLimiting:CalendarFeed:PermitLimit`, `Window` | `RateLimiting__CalendarFeed__PermitLimit`, … | `300`, `00:10:00` | Calendar feed requests per client address and per window |
| `RateLimiting:Reads:PermitLimit`, `Window` | `RateLimiting__Reads__PermitLimit`, … | `600`, `00:01:00` | `GET` requests per signed-in user and per window |
| `RateLimiting:Search:PermitLimit`, `Window` | `RateLimiting__Search__PermitLimit`, … | `180`, `00:01:00` | `GET /search` requests per user and per window |
| `RateLimiting:Photos:PermitLimit`, `Window` | `RateLimiting__Photos__PermitLimit`, … | `3000`, `00:01:00` | Photo files per client address and per window |
| `Calendar:PublicBaseUrl` | `Calendar__PublicBaseUrl` | empty | Optional public origin of the API for the feed address (absolute http or https, no query); empty derives it from the request |
| `Startup:WarmUp:Enabled` | `Startup__WarmUp__Enabled` | `false` (Demo and Production: `true`) | Warm-up of the connection pool and of the hot queries after the start (see « Database connections, context pool and warm-up ») |
| `Startup:WarmUp:Budget` | `Startup__WarmUp__Budget` | `00:00:20` | Longest duration of the whole warm-up; what is not done by then is skipped |
| `Diagnostics:RequestTiming:Enabled` | `Diagnostics__RequestTiming__Enabled` | `false` (Development and Demo: `true`) | `Server-Timing` header and one log line per request (see « Server time per request ») |
| `Proxy:Enabled` | `Proxy__Enabled` | not set, which counts as `false`; no default in Production | Reads `X-Forwarded-For` and `X-Forwarded-Proto` from trusted proxies; in Production, startup refused if it is not set |
| `Proxy:KnownProxies`, `Proxy:KnownNetworks` | `Proxy__KnownProxies__0`, `Proxy__KnownNetworks__0`, … | empty (loopback only) | IP addresses and CIDR networks of trusted proxies; startup refused if a value is invalid |
| `Proxy:ForwardLimit` | `Proxy__ForwardLimit` | `1` | Number of proxies between the client and the API |
| `AllowedHosts` | `AllowedHosts` | `*` | Accepted host names (separated by `;`); required in Production, the public name of the API: startup refused if it is missing or accepts any host |
| `BackgroundJobs:Enabled` | `BackgroundJobs__Enabled` | `true` | Runs reminders, series, the care job and the purges in this instance |
| `BackgroundJobs:Interval` | `BackgroundJobs__Interval` | `00:01:00` | Interval between two runs of the jobs |
| `BackgroundJobs:PurgeInterval` | `BackgroundJobs__PurgeInterval` | `01:00:00` | Interval between two purges (refresh tokens, identity holds, photo drafts, files of removed content) |
| `BackgroundJobs:JobTimeout` | `BackgroundJobs__JobTimeout` | `00:02:00` | Maximum duration of one run of a job; beyond that, it is cancelled and the loop continues |

Full example: [`.env.example`](.env.example). Default durations: access token 15 minutes, refresh token 30 days, renewed on each use (ADR 0009), replay accepted for 60 seconds (ADR 0035).

## Troubleshooting

- **Testcontainers cannot find Docker or hangs on the image download**: check `docker info`. In an environment where Docker's credentials helper (`credsStore`) is not reachable, download the image once with `docker pull --platform linux/amd64 postgis/postgis:18-3.6`.
- **The S3 storage tests fail when the MinIO container starts**: they use the `chainguard/minio:latest` image (MinIO no longer publishes a usable image on Docker Hub or Quay; this one exists for amd64 and arm64 and only `latest` is kept there). Check `docker pull chainguard/minio:latest`. The `Testcontainers.Minio` module is not used: it stops at version 4.15.0 and does not run with the 4.17.0 core that `Testcontainers.PostgreSql` requires (`MissingMethodException`).
- **The first start of the database is slow** on Apple silicon (amd64 emulation): `--wait` waits until it is ready.
