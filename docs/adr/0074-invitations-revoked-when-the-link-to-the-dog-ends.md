# ADR 0074 — Dog invitations revoked as soon as their author is no longer linked to the dog

- **Status:** Accepted
- **Date:** 23/12/2026
- **Note:** decided by the project owner in chat on 23/12/2026, recorded on Linear DEV-185; implemented under DEV-226.
- **Refines:** [ADR 0042](0042-dog-linked-to-several-humans.md) (decision 3, lifetime of an invitation), [ADR 0050](0050-dog-roles-three-levels.md) (points 5, 6 and 8) and [ADR 0072](0072-invitations-revoked-on-removal-and-block-report-exception.md) (decision 4 and its open question).

## Context

ADR 0072 revokes the unused invitations of a person removed from a dog. It left the other departures open: someone who left by themselves, or deleted their account, kept valid links for up to 7 days (ADR 0042, decision 3). They could come back alone with their own link, and a person they had given it to could still join the dog, although nobody still linked to the dog had invited them.

## Decision

1. **One rule.** As soon as a person is no longer linked to a dog, whatever the reason, the unused invitations that person created for that dog are revoked, whatever the role. To come back, a new invitation is needed. A link they gave to someone else stops working too.
2. **Where it applies.** Leaving by oneself (`DELETE /dogs/{id}/members/me`, a primary owner whose role passes on included), being removed (`DELETE /dogs/{id}/members/{userId}`), deleting one's account when the dog survives (`DELETE /me`), and the removal of the demo accounts from a dog that a real account also owns.
3. **Where it does not apply**, because the link does not end:
   - **hand-over**: the former primary owner stays a co-owner; only their unused `Owner` invitations are revoked, as ADR 0072 (decision 2) says;
   - **suspension**: links, roles and invitations are kept;
   - **block**: it hides people from each other and changes no link to a dog;
   - **end of a care**: a one-off carer has no link, only rights computed from the care (ADR 0050, point 7), and can invite nobody.
   A deleted dog takes its invitations with it, as before.
4. **How.** One helper, `DogWrites.EndLinksAsync`, deletes the links and revokes the invitations, in the transaction of the caller and under the dog lock that an acceptance also takes. Same effect as an explicit revocation (`revokedAt`; the link answers 404 `invitation.not_found`). Invitations already used, those created by other people and those for the author's other dogs are untouched.

## Consequences

- No migration and no contract change: no new field, code or endpoint. Locks and their order are unchanged.
- An invitation always comes from someone still linked to the dog. A new way of ending a link must go through `EndLinksAsync`.
- Whoever holds a link from a person who has since left must ask another owner for a new one. The revoked invitations stop counting towards the 10 pending ones.
- After an account deletion, the revoked rows stay with the dog without author, as before.
- The rule is not retroactive: an invitation whose author left before this version stays valid until it expires, 7 days at most.

## Rejected alternatives

- **Keep the invitations of a person who leaves by themselves** (ADR 0042, decision 3). The dog's remaining owners would not expect someone to join, or come back, through a person who no longer looks after the dog.
- **Check the author's link at acceptance** instead of revoking. The list of pending invitations would show links that no longer work, and they would count towards the limit of 10.
