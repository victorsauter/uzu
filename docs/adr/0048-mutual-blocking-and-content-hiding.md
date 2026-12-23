# ADR 0048 — Mutual blocking and content hiding

- **Status:** Accepted
- **Date:** 01/12/2026
- **Refines:** [ADR 0037](0037-frozen-organizations-indistinguishable-block.md) (the indistinguishable block no longer targets walk registration only).
- **Refined by:** [ADR 0072](0072-invitations-revoked-on-removal-and-block-report-exception.md) (point 4: a sent friend request stays listed when its addressee blocked the sender; reporting a hidden person stays possible); [ADR 0075](0075-suspension-and-blocks-survive-account-deletion.md) (the blocks others put on an account survive its deletion, as a keyed hash of the sign-in identity).

## Context

In V1, blocking a person (`Block`: `BlockerId`, `BlockedId`) has a single effect: they can no longer register for the walks I organize, and the answer is that of a full walk (`walk.full`, ADR 0037). The walk page and list show `hasBlockedParticipant` when an organizer or an accepted registrant is among the people I blocked. `GET /users/{id}` and `GET /dogs/{id}` ignore blocks; so do the messages of a walk thread (V1 specification, §4.7).

V2 adds rich profiles, souvenirs, comments, private conversations, friend requests, care requests and a carer map. The stores require a block that really protects from this content. The owner wants blocking to hide, both ways, the profile, souvenirs, comments, conversations and map presence, and the blocked person must not be able to guess it ([V2 scope](../scope-v2.md), "Safety, trust and moderation").

One-way hiding is not enough: the blocked person could still read, comment or write, and the blocker would keep seeing them everywhere.

## Decision

1. **Hidden both ways.** If A blocked B, A no longer sees B and B no longer sees A, whatever the direction of the block. The word "hidden" names this relation in every V2 ADR.
2. **One mandatory path.** `BlockQueries` (`Features/Blocks/BlockQueries.cs`) exposes `IsBlockedEitherWayAsync(db, a, b)` and `HiddenUserIds(db, viewerId)`, an `IQueryable<Guid>` composed into queries. Every read of a member's content goes through it. `FriendQueries` (ADR 0056) already uses it and excludes hidden people.
3. **What is hidden.**
   - **Profile**: `GET /users/{id}` answers 404 `user.not_found`, exactly as for a deleted account.
   - **Dog**: hidden humans disappear from `members` in `GET /dogs/{id}`; if all its humans are hidden, 404. It also disappears from walk buddies (`GET /dogs/{id}/buddies`).
   - **Souvenirs, gallery photos, comments**: absent from lists and the feed; a hidden souvenir answers 404 (ADR 0051).
   - **Messages**: in a walk conversation, a hidden person's message stays in place, marked `hidden: true`, without text or author. A direct or care conversation with them leaves the inbox. `POST /conversations/direct` towards them answers 404 `user.not_found`; any read or write on an existing conversation id answers 404 `conversation.not_found` (ADR 0052).
   - **Care requests and applications**: a hidden person's request answers 404 and leaves lists; a request targeted at a hidden person creates nothing and answers like a success (ADR 0053).
   - **Map**: no carer pin and no care request of a hidden person (ADR 0054).
   - **Social lists and counts**: friends, friend count, mutual friends, suggestions, walk buddies, reviews (ADR 0056, 0053).
4. **Indistinguishable answers.** Wherever content is hidden, the answer is that of content that does not exist (404 with the same code, or absence from the list). No block-specific code. A write towards a hidden person that must stay silent answers like a success with no visible effect: friend request (created already ignored, ADR 0056) and targeted care request (ADR 0053).
5. **Walks keep the V1 rule.** A walk stays visible to everyone, with its organizer and participants, even hidden ones; `hasBlockedParticipant` and the `walk.full` answer at registration are unchanged (ADR 0037). Only the messages of its conversation are hidden (point 3). A walk is a collective event: hiding it from someone would deprive them of a public meeting, and hiding its participants would distort the displayed capacity. The feed's automatic cards are a recommendation: a "new walk" card whose organizer is hidden is not offered (ADR 0051).
6. **Blocking acts on friendship.** Blocking deletes the friendship and the requests sent by the blocker; requests from the blocked person to the blocker become ignored (ADR 0056).
7. **Unblocking restores everything.** Hiding deletes nothing by itself: unblocking restores profiles, souvenirs, comments, messages and pins. A deleted friendship does not come back.

## Consequences

- **No migration.** The `blocks` table is unchanged; only reads change.
- **Query cost.** Each content read adds a `NOT IN (HiddenUserIds)`. The existing indexes, unique on (`blocker_id`, `blocked_id`) and simple on `blocked_id`, cover both directions and are enough at pilot scale; to be measured with `EXPLAIN ANALYZE` on the feed (task 46).
- **Review rule.** Every new read of member content must go through `BlockQueries` (common rules of the [V2 plan](../plan-v2.md)). One test per content type checks it.
- **Account deletion.** The person's blocks are deleted (V1, ADR 0023).
- **Suspension.** Blocks stay. Hiding due to suspension is a separate rule (ADR 0049, 0051), cumulative with this one.
- **Notifications.** A hidden person triggers no notification towards the other: paws, comments, dog tags, friend requests, applications. Notifications of a shared walk stay those of V1.
- **Known limit.** A blocked person may notice that a profile "no longer exists" while still seeing its owner on a shared walk. That is the price of rule 5; the same trade-off already exists for displayed places (ADR 0037).
- **Shared dog.** If only one of a dog's humans is hidden, the dog stays visible with its other humans: a block targets a person, not a dog (ADR 0042).
- **ADR 0037 refined.** The principle "the blocked person cannot guess it" extends to all content; the indistinguishable answer becomes 404 for a read, and a success without effect for a silent write.

## Rejected alternatives

- **One-way hiding** (I no longer see the person, they still see me). They could still read my souvenirs, comment on them and write to me; that is exactly what blocking must protect from.
- **Explicit answer (403 `user.blocked`).** Tells the person they are blocked, against ADR 0037 and the scope.
- **Also hide walks and their participants.** A public walk would vanish for one person and its capacity would no longer match what they see; the V1 rule is enough to prevent registration.
- **Filter on the mobile side.** The blocked person would receive the data; any client could read it.
- **Delete exchanged content on block.** Irreversible, and would also erase other participants' messages in a walk conversation.
