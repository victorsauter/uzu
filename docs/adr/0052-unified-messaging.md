# ADR 0052 — Unified messaging

- **Status:** Proposed
- **Date:** 01/12/2026
- **Note:** "who can write to whom" is a decision of the project owner (question 1 of the [V2 plan](../plan-v2.md)). ADR 0008 (no real time) is confirmed.
- **Refines:** [ADR 0008](0008-notifications-without-real-time.md) (confirmed; the 15-second refresh and the inbox are specified).

## Context

In V1, a message belongs to a walk (`Message.WalkId`). Only the organizer and the humans of `Accepted` registrations read and write in a walk's thread (V1 specification, §4.4). There is no private conversation. The app loads the thread on opening and refreshes it every 15 seconds while it is open (`MESSAGES_POLL_MS` in `src/api/messages.ts`); news arrives by push notification, without a permanent connection (ADR 0008).

V2 adds three needs ([V2 scope](../scope-v2.md), block D):

- private conversations between two members, so that a group formed on a walk does not leave for WhatsApp;
- a conversation per care application, to agree on the details (and, for a care at the owner's home, pass the address without storing it in a field);
- a single Discussions tab that gathers everything, with filters and unread counts.

Opening private messages to everyone invites spam and harassment. The owner decided: a private conversation is open between friends and between people who share a walk or a care request; to write to anyone else, one sends a friend request, which can carry a short message (ADR 0056). There is only one kind of request.

The V1 discussion is called « Fil de la balade », which collides with the new Fil tab (ADR 0055).

## Decision

1. **Entities.** `Conversation`: `Id`, `Kind` (`Walk`, `Direct`, `Care`), `WalkId?` (unique), `CareApplicationId?` (unique), `DirectKey?` (sorted pair of user ids, unique), `CreatedAt`, `LastMessageAt?`. `ConversationMember`: `ConversationId`, `UserId`, `LastReadAt?`. `Message.ConversationId` replaces `Message.WalkId`.
2. **Walk conversation.** One per walk, created with the first message. Access follows the V1 rule unchanged: the organizer and the humans of `Accepted` registrations read and write; writing in a cancelled walk is refused (`walk.not_open`). The `ConversationMember` row only serves as a read marker. The V1 endpoints `/walks/{id}/messages` are kept and delegate to the walk's conversation: the client does not change.
3. **Care conversation.** One per care application, `Invited` as well as `Applied` (`CareApplicationId`), between the request's creator and that candidate only (ADR 0053).
4. **Direct conversation: who can write to whom (`ContactRules`).** `POST /conversations/direct { userId, text }` opens or reuses the single conversation of the pair. It is allowed if the two people:
   - are friends (`FriendQueries`, ADR 0056), **or**
   - shared a non-cancelled walk (each one organizer or human of an `Accepted` registration), with no date limit, **or**
   - share a care request (creator and candidate).
   Otherwise 403 `conversation.not_allowed`. There is **no** separate "message request": to write to anyone else, one sends a friend request (ADR 0056).
5. **Accepting a friend request opens the conversation.** Accepting creates (or reuses) the direct conversation and places in it the request's message, if there was one, authored by the requester.
6. **Losing the contact.** Unfriending someone with no walk or care in common closes sending (403 `conversation.not_allowed`); reading stays. The app replaces the input with « Tu n'es plus en contact avec cette personne : ajoute-la en ami pour lui réécrire. ».
7. **Blocking.** If one blocked the other, `POST /conversations/direct` towards the hidden person answers 404 `user.not_found`, like the profile; any read or write on an existing conversation id answers 404 `conversation.not_found`; the conversation leaves the inbox. In a walk conversation, the hidden person's messages stay in place, marked `hidden: true` (ADR 0048).
8. **Profile flag.** `PublicUserResponse.canMessage` follows `ContactRules`. The app shows « Écrire » when it is true, otherwise the « Ajouter en ami » button.
9. **Inbox.** `GET /me/conversations?filter=All|Walks|Direct|Care&before&limit` returns `ConversationSummaryResponse { id, kind, title, avatars[], lastMessage?, unreadCount, walkId?, careRequestId? }`, ordered by last message. A walk conversation shows up as soon as one is a member, for walks that are upcoming or ended less than 7 days ago, or that have messages. `GET /me/conversations/unread-count` gives the totals per filter. The « Demandes » section of the inbox is served by `GET /me/friend-requests?direction=Received` (ADR 0056).
10. **Other endpoints.** `GET /conversations/{id}`, `GET /conversations/{id}/messages?before&limit`, `POST /conversations/{id}/messages`, `POST /conversations/{id}/read` (sets `LastReadAt`).
11. **Unread.** Messages after `LastReadAt`, excluding mine, hidden ones and removed ones.
12. **No real time: ADR 0008 confirmed.** No permanent connection. An open conversation refreshes every 15 seconds; the inbox and the unread badge refresh on return to the tab and on opening; anything else arrives by push (`message_posted`, preference `messages`, now carrying the link `uzu://conversations/{id}` for every conversation).
13. **No photos in private messages** in V2: photos go through souvenirs, which are already moderated.
14. **Wording.** « Fil de la balade » becomes « Discussion de la balade » (ADR 0055).

## Consequences

- **Migration.** `AddConversations` creates the tables, creates one conversation per walk that has messages, attaches each message to it in the same order, then removes `messages.walk_id`. Rollback puts `walk_id` back from the walk conversation (only walk messages can be rolled back; direct and care messages are lost on rollback, acceptable without production data).
- **Authorization.** `ConversationAccess` decides reading and writing per kind; `ContactRules` decides opening a direct conversation and sending in it.
- **Account deletion.** Member rows deleted, messages kept without author (V1 rule, ADR 0023). The other person keeps the history.
- **Suspension.** A suspended account cannot write (ADR 0036); its messages stay displayed, as in V1. Its care conversations follow the cancellation of its care requests (ADR 0053).
- **Blocking.** See point 7; through `BlockQueries`.
- **Reports.** A message of any conversation is reportable (`Message`, ADR 0049); the administrator reads a private message only through a report.
- **Notifications.** `message_posted` to the conversation's members except the author, preference `messages` (V1), with a link to the conversation.
- **Rate limits.** `startDirectConversation` and `postConversationMessage` are sensitive writes.
- **Mobile.** Inbox tab with filters « Toutes », « Balades », « Privées », « Gardes » and unread badge (ADR 0055); `walks/[id]/messages` opens the walk conversation, and the route `uzu://conversations/{id}` of a walk conversation redirects to that existing screen.
- **ADR 0008 refined.** The decision stands; it now covers three kinds of conversation, a 15-second refresh in an open conversation and a refresh of the inbox on return to the tab.

## Open questions

- **Real time.** Postponed after V2; to revisit if the refresh bothers users during the pilot.
- **Other owners of the dog in a care conversation.** The plan limits it to creator and candidate (task 56) while the other owners see the request and can cancel it (question 21); to revisit if they need to talk to the carer.

## Rejected alternatives

- **Separate "message request" for strangers.** Two kinds of request to explain, to moderate and to rate-limit; the friend request with a message covers the need (owner's decision, question 1).
- **Private messages open to everyone.** Invites spam and harassment towards members without a dog or new members.
- **Real time (WebSocket, SignalR).** A permanent connection to host and monitor, against ADR 0008, for a pilot where a 15-second delay is acceptable.
- **Separate tables per kind (walk messages, direct messages, care messages).** Three message paths to report, hide and count; a single `Message` attached to a `Conversation` keeps one path.
- **Rewriting the walk endpoints.** Would force the current client to change in the same release; delegation keeps the contract.
