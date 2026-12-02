# ADR 0061 — Demo pictures from a curated manifest

- **Status:** Accepted
- **Date:** 02/12/2026
- **Note:** partly supersedes [ADR 0027](0027-demo-data.md) (where the demo photos come from). The project owner chose this route. Completed the same day: the manifest is filled (284 Pixabay pictures, none with an address) and the photo pack can also be read from the bucket of the S3 storage.

## Context

The demo set was looked at after a local generation with photos (2/12/2026). Breed photos looked up on Wikipedia and Commons gave 74 distinct pictures for 95 dogs; souvenirs copied the portrait of a tagged dog, so that 29 pictures showed on several cards; the pictures were show poses, never the scene told (snow, mushrooms, birthday cake); every one of the 72 members had a drawn avatar. No search at generation time can promise a picture that fits its text, adults only on member photos, or no repetition.

Constraints: the repository is public, so committing picture files would redistribute them; the generation must still work with no account and no key, and never fail because of a picture; requests carry no user data. Pixabay forbids permanent links to its pictures and systematic mass downloads; new Pexels API keys are paused (checked on 2/12/2026), so the source used to choose the pictures stays open.

## Decision

Pictures are **chosen by hand** and listed in a manifest, an embedded resource (`Features/DemoData/Assets/demo-photos.json`), one entry per **slot** of the set.

- **Slots** are computed from the built set: `dog:{owner}/{name}` (every dog), `member:{key}` (members expecting a photo), `cover:{key}`, `souvenir:{key}:{position}` (neither removed nor purged) and `page:{page}:{position}`. Each souvenir and page declares a scene per photo.
- **An entry** gives the slot, source (`pixabay`, `pexels`, `wikimedia`, `openverse`), identifier, address (or null), page, author, licence (Pixabay, Pexels, CC0, public domain, CC BY, CC BY-SA), breed and scene. Addresses are limited to an allow list of https hosts; a Pixabay entry never has one. Tests check the committed manifest against these rules and against the slots.
- **A local photo pack** (`DemoData:Photos:PackDirectory`, files `{source}-{sourceId}.jpg|.jpeg|.png|.webp`, outside the repository) comes before the address.
- **A photo pack in the bucket**, for a host without that folder (the hosted demo of [ADR 0043](0043-hosted-demo.md)): with `Storage:Provider=S3`, the same files are read as objects `{prefix}{source}-{sourceId}{extension}` of the photo bucket, with the same credentials (`DemoData:Photos:PackPrefix`, `demo-pack/` by default, so no setting is needed; empty disables it). The order for a slot is: folder, bucket, address, fallback.
  - The prefix ends with `/`, so no object of the pack can have the name of a stored photo (32 hex characters): the photo API cannot serve them and removing the demo data cannot delete them. They are read through a small interface of their own (`IDemoPackBucket`), and the name rule of `IPhotoStorage` is not widened.
  - The prefix is listed once per generation, and only listed objects are read: a missing picture costs no request. Listings and reads are retried like downloads (a passing failure of the storage, « Too many connections » included), at most four reads at a time, within the time budget of the downloads; when the listing keeps failing, the generation does without the pack.
  - `GET /dev/demo-data/photo-pack` says how many entries of the manifest the configured pack holds (folder or bucket), from names and listings only: a deployed service can be checked without replacing its demo data. It answers counts, and 503 without detail when the bucket cannot be listed.
  - `api/tools/upload-demo-pack.cs` uploads the files the manifest names from a local folder.
- **A generation belongs to the application, not to the request.** The app gives up on `POST /dev/demo-data` after 20 s, and a generation with the whole pack takes minutes on the hosted demo's size of server. A started generation is only stopped by a failure or the shutdown of the application, and stays all or nothing; a write of a file is never cut short, so that no file is left unnamed. **One at a time** in the process: another `POST` is refused with 409 `demo.generation_running`.
- **Eight minutes for the photos in the `Demo` environment** (`appsettings.Demo.json`, nothing to set on the host); 180 s elsewhere.
- **Fallbacks:** a member without a photo gets the DiceBear drawing, anything left gets the picture drawn by the API. 22 of the 72 members keep a drawing on purpose, among them everyone who plays a bad role (reported, blocked, author of removed content or spam): a real face is never attached to such a character.
- **Guarantees:** the checks and cleaning of uploaded photos apply to pack files, pack objects and downloads; the same bytes are never placed twice; no redirect is followed; two downloads at a time from Wikimedia and four from any other host, `Retry-After` honoured within a budget of 180 s.
- The Wikipedia and Commons lookups, the mixed-breed category, their cache and their options are removed, as is the reuse of dog portraits in souvenirs.

## Consequences

- Every picture can be looked at before it is used, and shows what its text says; no lookup, no rate-limited API at generation time.
- Choosing and replacing pictures is manual work; a change of the tables that moves a slot, a scene or a dog's breed requires the matching change of the manifest (tests say which).
- No Pixabay entry has an address: without a photo pack, only the drawn avatars are fetched, and dogs, covers, souvenirs and pages are drawn by the API.
- A picture that only lives in the photo pack is missing wherever the pack is not. On the hosted demo it has to be uploaded to the bucket once, and again when the manifest changes ([guide](../hosted-demo.md)); it takes part of the storage quota.
- Reading the pack from the bucket counts against the time of the downloads: on a slow host or storage, the pictures not read by then are drawn. Pictures are cleaned one at a time, so a small processor is the limit, and 180 s are not enough for it.
- Measured with the production image limited to 0.1 CPU and 512 MB, the real pack, a local S3 storage and database: two generations stored all 306 fetched pictures (284 of the pack, 22 drawn avatars) in 272 s and 282 s (238 s and 257 s of fetching), the health check never took more than 3.2 s, and memory peaked at 309 MiB. Not measured on the hosted service.
- The caller does not learn the result of a generation it left: it reads `GET /dev/demo-data` later, or the log.
- Author and licence are recorded in the manifest. No credits screen: a licence that requires a credit (CC BY, CC BY-SA) is not satisfied by a published screenshot, so these pictures stay in private demos.
- An address can disappear at its source; the slot then falls back and the API log says how many entries gave nothing.

## Rejected alternatives

- **Keep the breed lookups.** Repeats and show photos remain, and nothing matches the text of a souvenir.
- **Search an image bank at generation time.** Needs a key, results change from one day to the next, and nobody has looked at them.
- **Commit the picture files.** Redistributes them in a public repository, and grows it.
- **Put the pack in the image of the hosted demo.** The image is built from the repository, which does not hold the files.
- **Address the pack through `IPhotoStorage`.** Its rule on names is what keeps arbitrary objects from being served or deleted; widening it for the pack would lose that.
- **A required setting to enable the bucket pack.** One more value to set on the host; an absent pack costs one listing per generation.
- **Ask the bucket for each candidate name instead of listing.** Up to four requests per entry, for a storage that has already refused connections.
- **Make the app wait longer.** The installed app would have to be built and installed again.
- **Answer at once and generate in the background, with a status to poll.** A new contract, which the installed app does not know.
- **Generated (AI) pictures.** Realistic faces of people who do not exist, with artefacts to hunt down; not what the owner chose.
- **Real photos for every member.** A character who insults or spams would wear someone's face, and a real network has drawings too.
