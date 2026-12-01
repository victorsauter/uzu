# Uzu — V2 scope (v0.3)

**Version:** 0.3 · 01/12/2026

## What changes since V1

V1 stays frozen as it is built: its documents ([scope](perimetre-v1.md), [specification](specification-v1.md), [plan](plan.md)) are the record of what exists. Everything below is **V2**, and the first published version of the app will be V2.

- **A single public release, complete.** The project owner wants an app that is visually stable from day one: no navigation to relearn after a few weeks.
- **Six blocks added**: rich profiles and friends, souvenirs and news feed, care and walks between members, unified messaging, unified map, and moderation sized for this content.
- **Care enters the product.** V1 put it under "later"; the project owner decided to include it from the start so that people see the potential of the app immediately ([open points](points-ouverts.md), section 4).
- **V3 = payment** and everything that depends on it (booking, calendars, insurance).
- **Five tabs** instead of three: Map, Feed, Agenda, Discussions, Profile.

## V2 promise and target

V2 fits in one sentence: find trustworthy people around you to walk, go out with and look after your dog, and stay in touch with them.

- **Audience:** dog owners in the pilot area, members **without a dog** who like dogs and can look after them, and professionals of the sector (clubs, educators, kennels).
- **Pilot area:** Seppois-le-Haut and its surroundings (Haut-Rhin), unchanged.
- **First partner:** the company Energy Dog, on Android and iPhone at the same time ([open points](points-ouverts.md)).
- **Success criterion:** one organization with 3 educators and at least 20 active clients in the app (project owner's decision). Additional indicators tracked: souvenirs published per week, cares agreed, share of discussions that stayed in Uzu.
- **Free of charge:** all of V2 is free. Care between members is **unpaid**; no money goes through the app.

## Guiding principles

- **The walk first.** The walk remains the core: it is the meeting that comes before care. For a stranger, the app suggests a walk before entrusting a dog.
- **A single content object.** The "souvenir" serves the profile, the dog page, the feed and the care journal. No second publishing circuit to moderate.
- **Show everything, then filter.** One map, one feed, one discussion inbox, with filter chips.
- **An individual is never shown at home.** Only an approximate area is stored and displayed; only professionals have an exact point.
- **Uzu connects people, nothing more.** The app guarantees neither the people nor the dogs, and says so clearly at each step of a care.
- **No real time.** Refresh and push notifications, as in V1 ([ADR 0008](adr/0008-notifications-sans-temps-reel.md)).
- **Friends, not followers.** One becomes a friend through a request that the other person accepts or silently ignores: the link is mutual. Friends prevent spam, create bonds and build trust ("we have 2 friends in common", "he did 2 walks with someone I know"). One does not "follow" an individual.

## V2 scope

| Block | What it does in V2 |
| --- | --- |
| A. Rich profiles and friends | **Human:** cover photo, « À propos », interests, approximate commune, member since, "recently active", walks done and walk buddies, a "I can look after dogs" block (accepted sizes, housing, enclosed garden, other animals, usual days), reviews received, gallery, friend count (visible to all members; the friend list is visible only to friends, by default). **Friends:** friend request with an optional short message, accepted or silently ignored (a person who blocks or is blocked cannot be told apart from an ignored request); cancel a sent request, remove a friend; on another member's profile, the **social proof**: friends in common (a few names and avatars), walks done together, « a marché avec {friend} » (my friends who walked with them, with their count); suggestions: people I walked with and friends of friends. **Dog:** gallery, « Il adore » (favorite toy, treat and terrain), walk buddies with the number of shared walks, highlighted birthday, souvenirs, its humans and their roles (« Propriétaire », « Copropriétaire », « Gardien régulier ») |
| B. Souvenirs and feed | A souvenir = text, 1 to 6 photos, tagged dogs, optional linked walk or care. **Audience chosen by the author:** « Tous les membres » (default) or « Amis seulement ». Visible on the author's profile, on the page of each tagged dog and in the feed. "Paw" reaction and comments. Feed: souvenirs of my friends (at any distance), nearby souvenirs and those of people I walked with, plus automatic cards (new walk near me, new dog in the area, a dog's birthday, public care request); chips « Autour de moi » and « Mes amis » |
| C. Care and walks | Three kinds of request: **walk** (a one-off outing of about an hour), **day care** (a few hours, no night), **overnight care**. Place: at the carer's home or at the owner's home (for a walk: start from the owner's home). A request is targeted at one person and/or published. Optional weekly repetition. **Three levels of rights on a dog** (primary owner, co-owner, regular carer: see below). **One-off care**: temporary rights that expire on their own. Ranked candidates: friends first, then friends in common, walks done together, rating, distance. Care journal. Review after a completed care |
| D. Discussions | A separate tab: a single inbox that gathers walk discussions, private conversations and conversations about care requests. Filters « Toutes » / « Balades » / « Privées » / « Gardes », unread counters. **Who can write to whom:** a private conversation is open between friends and between people who share a walk or a care request (to coordinate); to write to anyone else, one sends a friend request, which can carry a short message, and accepting it opens the conversation. There is only one kind of request. The « Demandes » section of the inbox shows received friend requests |
| E. Unified map | The first tab shows everything: paw = walks, house = members available to look after dogs, building = kennels and other professionals, school = clubs and educators, plus published care requests. Filter chips, « Tout » by default. A simple showcase page for each kind |
| F. Moderation and trust | Reporting a souvenir, a comment, a message, a review, a care request; removal of content by the administrator; blocking that also hides profile, souvenirs, messages and presence on the map; deletion of a single photo; rate limits on new writes (friend requests included); photo storage decided for production; moderation screen for administrators |

**Members without a dog.** They sign up, fill in their profile, declare themselves available to look after dogs and come to walks with a dog they look after. The welcome screen no longer pushes them with « Ajoute ton premier chien ».

**Navigation.** Five tabs: **Map**, **Feed**, **Agenda** (my walks and my cares), **Discussions**, **Profile**.

**Decisions already noted by the project owner and carried over to V2** ([open points](points-ouverts.md)): primary owner of a dog (its creator) then co-owners, at most 10 pending invitations per dog, mention of a dog's category 1 or 2 with a muzzle reminder, administration screen. They contradict or refine existing ADRs: see "Differences from V1".

**Rights on a dog: three levels.** The project owner does not want equal rights between owners: the note in the open points (primary owner, always the creator of the dog, then co-owners) takes precedence over ADR 0042. Displayed labels: « Propriétaire », « Copropriétaire », « Gardien régulier » (and « Garde en cours » for a one-off care).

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

- The creator of the dog is the primary owner. If they leave the dog or delete their account, the role passes to the oldest co-owner; the dog is deleted only if no co-owner remains.
- The three levels and the matrix, cell by cell, are validated by the project owner.

## Out of V2

Nothing is abandoned: each subject is filed, with the reason for the postponement.

| Subject | Postponed to | Reason |
| --- | --- | --- |
| Payment (care, professional walks, commission) | V3 | Provider, refunds, disputes and taxation to be scoped |
| Availability calendars, places, booking (kennels, professionals, individuals) | V3 | Only useful with payment and the commitment that comes with it; V2 is limited to a showcase page |
| Insurance or guarantee during a care | V3 | Needs an insurance partner and a business model |
| Identity verification by a third-party service | V3, **open question** | Cost per verification, provider choice, sensitive data; to reconsider if trust blocks cares during the pilot |
| Asymmetric subscription ("follow") | V3, **to reconsider for professional pages** | Friends (a mutual link) cover individuals; organizations keep their current membership system |
| Mini-evaluation after a walk, community badges | After V2 | Care reviews cover the need for trust; anonymity needs volume |
| Real time in discussions | After V2 | ADR 0008 maintained; to review if refreshing gets in the way in use |
| Photos in private messages | After V2 | Photos go through souvenirs, which are already moderated; avoids a second circuit |
| Educator certification, coaching, AI assistance | Later | Verification process not defined |
| Tablet view, foldables, web version (administration, organizations) | After V2 | Noted in the [open points](points-ouverts.md); V2 stays usable on these screens without a dedicated layout |
| Equine app | Off the roadmap | Separate app (project owner's decision) |

## Bootstrapping

The feed and the map must not be empty on the first day.

1. **Energy Dog first**: its educators create the organization, its walks and their pages; their clients arrive with their dogs.
2. **Automatic cards in the feed**: new walks, new dogs, birthdays and care requests fill the feed before souvenirs take over.
3. **Professionals on the map**: kennels, clubs and educators of the area, validated by hand, give pins from the opening.
4. **Carers without a dog**: members' relatives are invited to declare themselves available; they are the first houses on the map.
5. **Retention**: the Discussions inbox gathers everything said around walks and cares, so that the group does not leave for WhatsApp once formed.

## Safety, trust and moderation

V2 multiplies the content published by members (photos, comments, private messages, reviews). The stores require reporting, blocking, filtering and a published contact for this.

- **Report** a souvenir, a comment, a message, a review, a care request, in addition to a person, a dog or a walk. The report keeps a copy of the content at the time of reporting.
- **Remove**: the administrator hides content at once; the author is told, with the reason.
- **Block** hides, both ways, the profile, souvenirs, comments, conversations and presence on the map. The blocked person is not told and cannot guess (same principle as [ADR 0037](adr/0037-organisations-gelees-et-blocage-indiscernable.md)).
- **Delete a single photo**: avatar, cover, a dog's photo, a souvenir's photo.
- **Friend requests**: ignoring is silent; a person who blocks or is blocked cannot be told apart from an ignored request; blocking deletes the friendship; at most 30 pending sent requests per person, plus a rate limit as for any sensitive write (against spam).
- **Care**: a clear warning before the first request (« Uzu met en relation… »), a walk suggested before entrusting a dog to a stranger (neither a friend nor a walk buddy), reviews only after a completed care.
- **Categories 1 and 2**: optional mention on the dog's page, a leash and muzzle reminder on the walks and care requests where it appears.
- **Moderation screen** in the app, reserved for administrators: open reports, reported content, removal, suspension.

## Privacy and location

- **What is stored**: a commune (label) and a point **rounded by the server** on a grid of about 2 km. The raw position sent by the phone is neither recorded nor logged.
- **What is shown**: an area (a circle of about 2 km) for an individual, never a pin at the address; an exact point only for a professional, who entered it themselves.
- **Consent**: the area is optional; appearing on the map as a carer is an explicit choice, off by default; "recently active" can be hidden.
- **A care at the owner's home**: the address only goes through the care conversation, once the carer is accepted; the app does not store it in a field.
- **Friends**: the friend count is visible to all members, the list only to friends (by default). The social proof shows another member the friends we have in common and the walks done together, never a complete list.
- **Erasure**: deleting the account erases the area, the carer profile, the souvenirs and their photos, the friendships and the friend requests.

## Points for the lawyer

To be scoped before publication, in addition to the three points of the [V1 scope](perimetre-v1.md):

- **Liability during a care**: bite, escape, accident, veterinary costs. Who is responsible for the animal during the care (owner or carer) and what the terms of use must say so that Uzu remains a simple intermediary.
- **Category 1 and 2 dogs**: who may walk or look after them (conditions imposed on the person who holds or walks them), and whether the optional mention of the category on the page is allowed and sufficient.
- **Unpaid care**: the line between mutual help and undeclared professional activity (compensation, weekly repetition), rules specific to kennels.
- **Image rights**: photos showing people, in particular children; consent of the people visible; removal deadline.
- **Published content and the European Digital Services Act (DSA)**: reporting mechanism, reasons for removals sent to the author, point of contact, retention of removed content.
- **Reviews**: named reviews, risk of disparagement, right of reply, display duration.
- **Location**: legal basis for storing the area, information in the privacy policy, store declarations (data safety form, App Store labels).
- **Private messages**: retention period, administrator access to a reported message only.
- **Relations between members**: the friend graph, friends in common and walks done together are shown to other members; legal basis, information in the privacy policy, option to hide the friend list.

## Decisions

| Decision taken by the project owner | Choice |
| --- | --- |
| Versions | V1 frozen; first publication = V2; V3 = payment |
| V2 content | The six blocks A to F above |
| Navigation | Five tabs: Map, Feed, Agenda, Discussions, Profile |
| Care | Free, between members; walk, day, nights; at the carer's home or at the owner's home; targeted and/or published; weekly repetition |
| Friends | Mutual link created by a request that the other person accepts or silently ignores; social proof on the profile (friends in common, walks together, « a marché avec {friend} »); suggestions; public friend count; no "follow" for an individual |
| Who can write to whom | Conversation open between friends and between people who share a walk or a care request; otherwise a friend request with an optional short message (a single kind of request) |
| Rights on a dog | Three levels: primary owner (the creator), co-owner, regular carer; the equal right between owners of ADR 0042 is dropped |
| Regular carer | Lasting link to the dog, by invitation from an owner; registers the dog for walks and publishes souvenirs, without editing the dog, creating a care request or inviting anyone |
| Feed | Souvenirs of friends (at any distance), local souvenirs and those of walk buddies, no subscription; chips « Autour de moi » and « Mes amis »; reactions and comments; automatic cards |
| Audience of a souvenir | Two levels chosen by the author: « Tous les membres » (default) or « Amis seulement » |
| Individual available to look after dogs on the map | Visible only if they chose it, off by default |
| Photo storage | S3-compatible object storage hosted in the European Union, retained by default (already written for the demo); local disk only in development; the hosting provider remains to be chosen, at publication time |
| Map | Show everything then filter; individuals as an approximate area, professionals at the exact point; showcase page without booking |

| Decision to confirm | Proposal | What it blocks |
| --- | --- | --- |
| Friend list | Visible to friends only, by default; the friend count is public | Profiles lot |
| No real time | ADR 0008 maintained: refresh on open, every 15 s in an open conversation, push for the rest | Discussions lot |
| Identity verification | V3; no verification in V2 beyond Apple or Google sign-in | Nothing in V2 |

The other open questions, with the proposed default value, are in the [V2 plan](plan-v2.md), section "Open questions".

## Differences from V1

V2 changes rules written in ADRs. Each difference gives rise to a new ADR (lot 0 of the [plan](plan-v2.md)); no existing ADR is rewritten.

| Difference | ADR affected | Proposed resolution |
| --- | --- | --- |
| Galleries and thumbnails; object storage in production | [0010](adr/0010-stockage-des-photos.md), [0032](adr/0032-nettoyage-des-photos.md), [0043](adr/0043-demo-hebergee.md) | [ADR 0046](adr/0046-multiple-photos-and-object-storage.md) |
| A home area is stored (V1 kept no position) | [0021](adr/0021-carte-et-position-mobile.md) | [ADR 0047](adr/0047-approximate-area-for-individuals.md) |
| Blocking also hides profiles, content and map, both ways | [0037](adr/0037-organisations-gelees-et-blocage-indiscernable.md), specification §4.7 | [ADR 0048](adr/0048-mutual-blocking-and-content-hiding.md) |
| Content reports, removal, moderation screen | [0020](adr/0020-administration-par-e-mails-configures.md), [0036](adr/0036-suspension-et-signalements.md) | [ADR 0049](adr/0049-content-reports-and-moderation.md) |
| Role `Trusted` renamed regular carer; three levels of rights (primary, co-owner, carer), whereas ADR 0042 gives owners equal rights and rejects a "primary"; only the primary invites or removes a co-owner, deletes the dog and hands over their role | [0042](adr/0042-chien-relie-a-plusieurs-humains.md) | [ADR 0050](adr/0050-dog-roles-three-levels.md) |
| Souvenirs and a feed computed on read; audience « Tous les membres » or « Amis seulement »; friends' souvenirs in the feed | — | [ADR 0051](adr/0051-souvenirs-and-feed.md) |
| Messages attached to a conversation, no longer only to a walk; a private conversation opens between friends or between people who share a walk or a care | [0008](adr/0008-notifications-sans-temps-reel.md) (confirmed), specification §4.4 | [ADR 0052](adr/0052-unified-messaging.md) |
| Cares, temporary rights, reviews | specification §4.3 (registration by a non-owner) | [ADR 0053](adr/0053-care-between-members.md) |
| A map of everything; typed organizations with an exact point | [0021](adr/0021-carte-et-position-mobile.md), [0028](adr/0028-balades-carte-et-panneau-coulissant.md), [0030](adr/0030-charte-graphique-uzu.md) | [ADR 0054](adr/0054-unified-map-and-typed-organizations.md) |
| Five tabs; the "walk thread" becomes "walk discussion" so as not to be confused with the Feed tab | [0026](adr/0026-ordre-de-declaration-des-ecrans.md), [0028](adr/0028-balades-carte-et-panneau-coulissant.md) | [ADR 0055](adr/0055-five-tab-navigation.md) |
| A mutual relation between members (friends), requests silently ignored, social proof; blocking deletes the friendship and stays indistinguishable | [0037](adr/0037-organisations-gelees-et-blocage-indiscernable.md), specification §4.7 | [ADR 0056](adr/0056-friends-and-friend-requests.md) |

## Risks

- **Size.** V2 adds more than all of V1. Mitigation: lots that each leave the app usable; if time runs short, block E (unified map) can come out last without breaking the rest.
- **Empty feed.** Mitigation: automatic cards, professionals and Energy Dog before opening.
- **Privacy in a village.** A 2 km area can point to a hamlet. Mitigation: optional area, appearance on the map off by default, adjustable grid size.
- **Moderation by a single person.** More content, a single administrator. Mitigation: moderation screen, report notification, immediate removal.
- **Store validation.** Content published by members and meetings between strangers: reporting, blocking and contact must be visible from the first submission.
- **Incident during a care.** A single serious incident can kill trust. Mitigation: walk suggested first, warning, reviews, legal scoping before opening.
- **Friend request spam.** A request can carry a message to a stranger. Mitigation: request silently ignored, at most 30 pending sent requests, rate limit, blocking that deletes the friendship.
- **Photo cost.** Galleries multiply the volume. Mitigation: thumbnails, 6 photos per souvenir, object storage.

## Roadmap

1. **Lot 0 — Scoping**: V2 specification and ADRs 0046 to 0056.
2. **Lot 1 — Foundations**: multiple photos, approximate area, extended reports and blocking.
3. **Lot 2 — Rich profiles and friends.**
4. **Lot 3 — Souvenirs and feed.**
5. **Lot 4 — Care and regular carers.**
6. **Lot 5 — Discussions.**
7. **Lot 6 — Unified map.**
8. **Lot 7 — Finishing**: onboarding without a dog, moderation screen, demo data, acceptance testing, texts.
9. **Publication** on the stores and opening of the pilot with Energy Dog.
10. **V3**: payment, booking, calendars, insurance, identity verification.

The detail of the tasks is in the [V2 plan](plan-v2.md).
