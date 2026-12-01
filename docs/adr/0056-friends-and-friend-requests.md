# ADR 0056 — Friends and friend requests

- **Status:** Proposed
- **Date:** 01/12/2026
- **Note:** friends by mutual request, a single kind of request that also governs who can write to whom, and asymmetric "follow" postponed to V3 are decisions of the project owner ([V2 scope](../scope-v2.md), question 1 of the [V2 plan](../plan-v2.md)).
- **Refines:** [ADR 0037](0037-organisations-gelees-et-blocage-indiscernable.md) (blocking deletes the friendship and stays indistinguishable from an ignored request).

## Context

V1 has no relation between members outside walks: one meets on a walk, then nothing links two people. Blocking (ADR 0037) only acts on registration.

V2 wants a mutual link between members ([V2 scope](../scope-v2.md), block A): friends avoid spam, create ties and give trust (« vous avez 2 amis en commun », « il a fait 2 balades avec quelqu'un que je connais »). One does not "follow" an individual: the link is reciprocal. Friendship also governs who can write to whom (ADR 0052): a private conversation is open between friends and between people who share a walk or a care request; to write to anyone else, one sends a friend request, which can carry a short message.

Risks:

- a request can carry a message to a stranger: spam and harassment must stay bounded;
- ignoring must be silent, and a person who blocks or is blocked must be indistinguishable from an ignored request;
- the friend graph is shown to other members: privacy (« Relations entre membres » in the lawyer's points).

## Decision

1. **Entity `Friendship`.** Table `friendships`: `Id`, `RequesterId`, `AddresseeId`, `PairKey` (sorted pair, unique: a single row per pair), `Status` (`FriendshipStatus`: `Pending`, `Accepted`), `Message?` (≤ 300), `CreatedAt`, `AcceptedAt?`, `IgnoredAt?`. Indexes on the addressee and the requester by status.
2. **One kind of request.** It is the only request between members: it creates the friendship and, once accepted, opens the direct conversation with its message (ADR 0052). There is no separate "message request".
3. **Sending.** `POST /friend-requests { userId, message? }` → `{ friendshipId, state }`. One request per pair: 409 `friend.already_requested` if a request from me exists, 409 `friend.already_friends` if we are friends. Requesting myself: 409 `friend.self`. Unknown or deleted addressee: 404 `user.not_found`. If the addressee had already sent me a request, we become friends (`state = Friend`) and they are notified.
4. **Accepting, ignoring, cancelling, unfriending.**
   - `POST /friend-requests/{id}/accept`: addressee only (otherwise 404 `friend.not_found`).
   - `POST /friend-requests/{id}/ignore`: sets `IgnoredAt`, idempotent, notifies nobody. The request leaves the addressee's list; the requester still sees it « envoyée ». The requester cannot resend (409 `friend.already_requested`); the addressee can still accept an ignored request directly (`POST /friend-requests/{id}/accept`), or send a request in turn (crossing requests).
   - `DELETE /friend-requests/{id}`: the requester cancels (a third party: 404); a new request is possible afterwards.
   - `DELETE /friends/{userId}`: either one removes the friendship, silently; the row disappears.
5. **Limits.** At most 30 pending sent requests per person, ignored ones included: 409 `friend.pending_limit`; accepting or cancelling frees one. No expiry in V2. `sendFriendRequest` and `acceptFriendRequest` are sensitive writes (rate limit, ADR 0031).
6. **Blocking.**
   - A request sent to a person who blocked me, or whom I blocked, answers like a success: the row is created already ignored, nothing is notified. It is indistinguishable from an ignored request.
   - Blocking deletes the friendship and the blocker's requests; the blocked person's requests to the blocker become ignored.
   - Unblocking does not restore the friendship.
7. **State seen on a profile.** `PublicUserResponse` gains `friendCount`, `friendshipState` (`FriendshipState`: `None`, `RequestSent`, `RequestReceived`, `Friend`; a request I ignored counts as `None`), `friendshipId?` and `socialProof?` (null on one's own profile).
8. **Friend list.** `GET /me/friends?before&limit`; `GET /users/{id}/friends?before&limit` reserved to the person and their friends, otherwise 403 `friend.list_private`. `friendCount` is visible to every member. `GET /me/friend-requests?direction=Received|Sent&before&limit`: `Received` excludes ignored requests; `Sent` includes them, since the sender always sees their request as sent.
9. **Social proof.** `socialProof { mutualFriendCount, mutualFriends[≤ 3], walksTogether, friendsWhoWalkedWith { count, friends[≤ 3] } }`: my friends who are also theirs; walks done (a walk that has started and is not cancelled, specification §4.5) where we both were; my friends who did at least one walk with this person. Never a full list.
10. **Suggestions.** `GET /me/friend-suggestions?limit` → `[{ user, reason, walksTogether, mutualFriendCount }]`, `reason` ∈ `WalkedTogether`, `FriendsOfFriends`. People I walked with, then friends of friends; excluding me, friends, pending requests (sent or received, ignored included), hidden and suspended people; sorted by walks together then mutual friends; 20 by default, 50 at most. No dismissing a suggestion in V2.
11. **Mandatory path.** Every "is this a friend?" test and every « Amis seulement » audience goes through `FriendQueries` (`FriendIdsOf(db, userId)`, `AreFriendsAsync(db, a, b)`), which already excludes hidden people (ADR 0048).
12. **Notifications.** `friend_request` (« Nouvelle demande d'ami » / « {nom} veut devenir ton ami. ») to the addressee, never for a request created ignored; `friend_accepted` (« Demande acceptée » / « {nom} et toi êtes amis. ») to the requester. Preference `social`, also used by souvenir notifications (ADR 0051).
13. **"Follow" postponed to V3.** No asymmetric subscription in V2. To reconsider in V3 for professional pages; organizations keep their current membership system.

## Consequences

- **Migration.** `AddFriendships`.
- **Account deletion.** Friendships and requests deleted on both sides.
- **Suspension.** The account disappears from others' lists, counts, suggestions and social proofs; its requests are kept without notification; reinstatement restores everything.
- **Blocking.** See point 6; `BlockEndpoints` acts on the friendship in the same transaction as the block.
- **Reports.** A request's message is reportable by its addressee (`FriendRequest`, ADR 0049). Removing that message sets `Friendship.messageRemovedAt` and keeps the request, without its message: a removal neither creates nor destroys a relationship.
- **Messaging.** `ContactRules` and `canMessage` depend on friendship (ADR 0052); unfriending closes sending unless a walk or care is shared.
- **Care.** Candidate ranking puts friends first; `suggestWalkFirst` is never true for a friend (ADR 0053, question 29 of the plan).
- **Cost.** Social proof joins friendships and walks for each profile viewed; measured with `EXPLAIN ANALYZE` on the demo data set only (task 67).
- **Lawyer.** The friend graph, mutual friends and walks together are shown to other members: legal basis and privacy policy to settle.
- **ADR 0037 refined.** Blocking also acts on friendship, and a request towards a person who blocks or is blocked answers like a success.

## Open questions

- **Who sees the friend list.** Friends only, count public (question 25 of the plan); a setting (« tous » or « personne ») only if the owner asks.
- **Cancel then resend after an ignore.** The requester cannot know the request was ignored. Cancelling it, then sending again, creates a new notified request (task 67 allows a new request after cancelling). Kept in V2: bounded by the rate limit and the 30-request cap, and the addressee can block. To revisit if it becomes a spam vector.
- **Read side after a block.** A friend request to a person who blocked me answers like a success (point 6), while that person's profile answers 404 (ADR 0048). Each answer is indistinguishable on its own; the pair can surprise a determined person.

## Rejected alternatives

- **Asymmetric "follow" for everyone.** Lets a stranger watch an individual without consent; postponed to V3 for professional pages only (owner's decision).
- **A separate "message request" next to the friend request.** Two kinds of request to explain and moderate; one is enough (question 1 of the plan).
- **Visible decline.** Would tell the requester they were refused, and would make a block detectable.
- **Request expiry.** One more scheduled job, and an expired request that can be resent becomes a spam loop; the 30-request cap bounds the stock.
- **Public friend list.** Exposes the whole graph of a village; the count and a capped social proof give trust without that.
- **Two rows per friendship (one per direction).** Two rows to keep consistent; the sorted pair makes "one request per pair" a unique constraint.
