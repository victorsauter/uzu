# ADR 0072 — Dog invitations revoked on removal and hand-over; reporting stays possible through a block

- **Status:** Accepted
- **Date:** 23/12/2026
- **Note:** follows findings SEC-02 and SEC-09 of the December 2026 security review (DEV-177).
- **Refines:** [ADR 0042](0042-dog-linked-to-several-humans.md) (decision 3, lifetime of an invitation), [ADR 0050](0050-dog-roles-three-levels.md) (points 5, 6 and 8) and [ADR 0048](0048-mutual-blocking-and-content-hiding.md) (point 4, indistinguishable answers).
- **Refined by:** [ADR 0074](0074-invitations-revoked-when-the-link-to-the-dog-ends.md) (decision 4 and the open question: leaving by oneself or deleting one's account also revokes one's unused invitations).

## Context

**Invitations.** ADR 0042 says that an invitation belongs to the dog: it stays valid when its author leaves the dog or deletes their account. ADR 0050 later added the removal of a human and the hand-over of the primary role, without saying what happens to the invitations that person created. As the code stood, a removed co-owner could open a carer link they had kept and be back on the dog within its 7 days. A former primary owner could do the same with a co-owner link, although inviting a co-owner is no longer their right.

**Blocks.** ADR 0048 wants a blocked person to be unable to tell. Two answers gave the block away:

- the list of sent friend requests left out the people who had blocked the sender, while sending again answered `friend.already_requested`;
- a report about a hidden person is accepted (201), while an unknown id answers 404 `user.not_found`.

## Decision

1. **Removal.** Removing a human from a dog (`DELETE /dogs/{id}/members/{userId}`) revokes every unused invitation of that dog that this person created, whatever its role.
2. **Hand-over.** Handing over the primary role (`POST /dogs/{id}/primary-owner`) revokes the unused `Owner` invitations of that dog that the former primary owner created. Their `Carer` invitations stay: a co-owner may create those.
3. **How.** Same effect as an explicit revocation (`revokedAt`; the link answers 404 `invitation.not_found`), in the same transaction and under the dog lock that an acceptance also takes. Invitations created by other people, and those already used, are untouched.
4. **Leaving by oneself is unchanged.** When a human leaves the dog or deletes their account, their invitations stay valid (ADR 0042, decision 3), including when a primary owner leaves and the role passes on. See the open question.
5. **Sent friend requests.** `GET /me/friend-requests?direction=Sent` keeps the requests sent to people who blocked the sender, with the usual summary (id, display name, avatar). A walk in common already shows the same summary despite a block (ADR 0048, point 5); the profile stays 404. People the sender blocked stay out of the list: that is the sender's own choice and tells them nothing.
6. **Accepted exception: reports.** `POST /reports` keeps accepting a report about a person hidden by a block, in either direction. Someone who already holds the id of a hidden person can therefore tell that the account still exists. Being able to report a harasser who blocked you matters more.

## Consequences

- No migration and no contract change: no new field, code or endpoint.
- Whoever received a link from a person since removed must ask another owner for a new one. The revoked invitations also stop counting towards the 10 pending ones.
- The summary in the sent list is read live: a new name or avatar shows there despite the block, as on a shared walk.
- `Sent` no longer goes through `BlockQueries.WhereNotHidden`: a documented exception to point 2 of ADR 0048, covered by a test.

## Rejected alternatives

- **Check the author's rights at acceptance** instead of revoking. It would also change the case where the author left by themselves or deleted their account, and the list of pending invitations would show links that no longer work.
- **Revoke all the invitations of the former primary owner at hand-over.** They keep the right to invite carers.
- **Answer 404 to a report about a hidden person.** The block would protect the person being reported.
- **Answer 201 to a report about an unknown id, storing nothing.** Hides the difference, but a mistaken report would be lost without its author knowing.

## Open questions

- **Leaving by oneself.** Should the unused invitations of a human who leaves also be revoked? It would be one rule for all cases, but it changes decision 3 of ADR 0042: the project owner decides.
