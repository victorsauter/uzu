# ADR 0061 — Demo pictures from a curated manifest

- **Status:** Accepted
- **Date:** 02/12/2026
- **Note:** partly supersedes [ADR 0027](0027-demo-data.md) (where the demo photos come from). The project owner chose this route; the manifest is committed empty until the pictures are chosen.

## Context

The demo set was looked at after a local generation with photos (2/12/2026). Breed photos looked up on Wikipedia and Commons gave 74 distinct pictures for 95 dogs; souvenirs copied the portrait of a tagged dog, so that 29 pictures showed on several cards; the pictures were show poses, never the scene told (snow, mushrooms, birthday cake); every one of the 72 members had a drawn avatar. No search at generation time can promise a picture that fits its text, adults only on member photos, or no repetition.

Constraints: the repository is public, so committing picture files would redistribute them; the generation must still work with no account and no key, and never fail because of a picture; requests carry no user data. Pixabay forbids permanent links to its pictures and systematic mass downloads; new Pexels API keys are paused (checked on 2/12/2026), so the source used to choose the pictures stays open.

## Decision

Pictures are **chosen by hand** and listed in a manifest, an embedded resource (`Features/DemoData/Assets/demo-photos.json`), one entry per **slot** of the set.

- **Slots** are computed from the built set: `dog:{owner}/{name}` (every dog), `member:{key}` (members expecting a photo), `cover:{key}`, `souvenir:{key}:{position}` (neither removed nor purged) and `page:{page}:{position}`. Each souvenir and page declares a scene per photo.
- **An entry** gives the slot, source (`pixabay`, `pexels`, `wikimedia`, `openverse`), identifier, address (or null), page, author, licence (Pixabay, Pexels, CC0, public domain, CC BY, CC BY-SA), breed and scene. Addresses are limited to an allow list of https hosts; a Pixabay entry never has one. Tests check the committed manifest against these rules and against the slots.
- **A local photo pack** (`DemoData:Photos:PackDirectory`, files `{source}-{sourceId}.jpg|.jpeg|.png|.webp`, outside the repository) comes before the address.
- **Fallbacks:** a member without a photo gets the DiceBear drawing, anything left gets the picture drawn by the API. 22 of the 72 members keep a drawing on purpose, among them everyone who plays a bad role (reported, blocked, author of removed content or spam): a real face is never attached to such a character.
- **Guarantees:** the checks and cleaning of uploaded photos apply to pack files and downloads; the same bytes are never placed twice; no redirect is followed; two downloads at a time from Wikimedia and four from any other host, `Retry-After` honoured within a budget of 180 s.
- The Wikipedia and Commons lookups, the mixed-breed category, their cache and their options are removed, as is the reuse of dog portraits in souvenirs.

## Consequences

- Every picture can be looked at before it is used, and shows what its text says; no lookup, no rate-limited API at generation time.
- Choosing and replacing pictures is manual work; a change of the tables that moves a slot, a scene or a dog's breed requires the matching change of the manifest (tests say which).
- While the manifest is empty, only the drawn avatars are fetched: dogs, covers, souvenirs and pages are drawn by the API.
- A picture that only lives in the photo pack is missing wherever the pack is not (the hosted demo has none yet).
- Author and licence are recorded in the manifest. No credits screen: a licence that requires a credit (CC BY, CC BY-SA) is not satisfied by a published screenshot, so these pictures stay in private demos.
- An address can disappear at its source; the slot then falls back and the API log says how many entries gave nothing.

## Rejected alternatives

- **Keep the breed lookups.** Repeats and show photos remain, and nothing matches the text of a souvenir.
- **Search an image bank at generation time.** Needs a key, results change from one day to the next, and nobody has looked at them.
- **Commit the picture files.** Redistributes them in a public repository, and grows it.
- **Generated (AI) pictures.** Realistic faces of people who do not exist, with artefacts to hunt down; not what the owner chose.
- **Real photos for every member.** A character who insults or spams would wear someone's face, and a real network has drawings too.
