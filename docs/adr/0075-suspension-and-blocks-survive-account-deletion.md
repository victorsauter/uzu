# ADR 0075 — A suspension or a block survives the deletion of the account, as a keyed hash kept for a limited time

- **Status:** Proposed
- **Date:** 23/12/2026
- **Note:** follows finding SEC-03 of the December 2026 security review; implemented under DEV-226. The project owner decided the principle on 23/12/2026 (keep the right to delete, keep a fingerprint). The status waits for one point only: the retention period (see the open question).
- **Refines:** [ADR 0023](0023-account-deletion.md) (signing in again creates a new account) and [ADR 0036](0036-suspension-and-reports.md) (a suspended account can delete itself).

## Context

Two decisions, each right on its own, cancel moderation when combined. ADR 0036 lets a suspended account delete itself, because erasure is a right. ADR 0023 says that signing in again with the same Apple or Google account creates a new account.

- A suspended person deletes their account, signs in again and is no longer suspended.
- A blocked person does the same: the person who blocked them no longer has a block, sees them again and can be contacted again.

Refusing the deletion is not an option. Something has to be remembered, and as little as possible.

## Decision

1. **What is kept.** When an account that is suspended, or blocked by at least one person, is deleted, one row per suspension or block is written in `identity_holds`, in the transaction of the deletion: the kind, an HMAC-SHA256 of the sign-in provider and its subject, an expiry date and, for a block, the id of the person who had blocked. No name, no e-mail, no former id, no provider in clear. For any other account, nothing is written.
2. **Suspension.** While a suspension is held, signing in with the same identity is refused with the existing `account.suspended` answer and no account is created. The holds are read only when an account is about to be created: an account that already exists for the identity (created while no key was set, or by the demo data tool) is not refused by a leftover hold.
3. **Block.** When a new account is created for the identity, each held block is recreated from the person who had blocked, in the transaction that creates the account, and its row is deleted. The two are therefore hidden from each other from the first request. It is then an ordinary block, which its author sees in their list and can lift.
4. **Every sign-in path.** The check is in `SessionService.SignInAsync`, which Apple, Google and the development sign-in all go through.
5. **Retention.** `Auth:IdentityHold:Retention`, 365 days by default for both kinds, counted from the deletion. Startup refuses more than 365 days, because the privacy text of the app says 12 months at most. A suspension has no end date of its own in the model; if it gets one, its hold must not outlive it. An expired row no longer applies, and `IdentityHoldPurgeJob` deletes it with the other hourly purges.
6. **Secret.** `Auth:IdentityHold:Key`, at least 32 bytes, used for nothing else. Production refuses to start without it. Elsewhere (Development, Testing, Demo, any other name) a missing key turns the feature off, with one warning at startup. The key and the hashes are never logged.

Particular cases:

| Case | Result |
| --- | --- |
| Several people had blocked the account | One row each; all the blocks come back |
| A person who had blocked deletes their own account | Their row goes with them (foreign key, cascade) |
| Suspended and blocked | Sign-in refused; the blocks stay held until their own expiry |
| The new account is deleted too | Its blocks are held again, for a new period |
| Someone who only blocked others, or whose suspension was lifted | Nothing is kept |
| Same person, other provider | Another identity, so another account: not covered (see Consequences) |

## Why this is compatible with the right to erasure

This is the technical reasoning, not legal advice: the legal texts are still to be validated ([open questions](../open-questions.md)).

- **Minimisation.** A keyed hash says nothing by itself. It only answers "is this the same identity?", when that identity comes back. Without the key, a list of known Apple or Google subjects cannot be compared with it. It remains pseudonymous data, not anonymous data: hence the limits below.
- **Purpose.** Only applying a safety measure already taken: a suspension by an administrator, or the block of a person who wants to be left alone. It is read at the creation of an account and nowhere else, and no endpoint shows it.
- **Limited time.** A fixed expiry written with the row, and a purge. A held block disappears earlier when it is used or when its author leaves.
- **Proportion.** An account that was neither suspended nor blocked leaves nothing. The deletion itself is never refused nor delayed.

## Consequences

- Migration `AddIdentityHolds` (one new table, nothing changed elsewhere). No contract change.
- Creating an account costs one more indexed read. An ordinary sign-in and an ordinary request cost nothing.
- The deletion also locks (`FOR KEY SHARE`) the accounts of the people who blocked this one, all by increasing id: two people who blocked each other can delete their accounts at the same time.
- **Losing or changing the key drops the holds**: the stored hashes match nothing any more, and expire. Keep a copy with the other secrets, and do not rotate it without a reason.
- A held suspension cannot be lifted from the administration: the account no longer exists, so `unsuspend` has no target. See the open questions.
- The person who had blocked sees the new account, with its current name, in their list of blocks: they can tell that the person came back.
- Not covered: someone who comes back with another Apple or Google account, or with the other provider. No e-mail is kept to compare, on purpose.
- Not retroactive: accounts deleted before this version, or while no key is set, left nothing.

## Rejected alternatives

- **Refuse the deletion while suspended.** Deprives the person of the right to erasure (ADR 0036).
- **Keep the account row, emptied.** Keeps the identity in clear and one more status to filter everywhere (rejected by ADR 0023).
- **A plain SHA-256 of the identity.** Whoever holds a list of subjects could compute the hashes and find who was suspended or blocked.
- **Derive the key from the access token signing key**, as the calendar feed does (ADR 0059). Changing the signing key is an ordinary security measure; it would silently lift every held suspension and block.
- **Keep the e-mail, hashed or not.** More data, unreliable: Apple relays addresses and people change them.
- **Keep the suspension only.** The person who blocked a harasser is the one who most needs it to last.
- **Hold without a time limit.** Out of proportion with the purpose.

## Open questions for the project owner

- **Retention.** 365 days is a proposal, for suspensions and blocks alike. A shorter period only needs the setting; a longer one also needs the privacy text and the startup limit to change.
- **Lifting a held suspension.** Should an administrator be able to do it, and from which information, since the account is gone? Until then, it ends at its expiry.
