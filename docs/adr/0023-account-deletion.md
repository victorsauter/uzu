# ADR 0023 — Account deletion: real deletion in one transaction, walks kept without an organizer

- **Status:** Accepted
- **Date:** 18/11/2026
- **Note:** accepted by the orchestrator, by delegation, to start development; to be confirmed.
- **Refined by:** [ADR 0036](0036-suspension-and-reports.md) (a suspended account can delete itself); [ADR 0042](0042-dog-linked-to-several-humans.md) (a dog is deleted only if the user was its last owner); [ADR 0075](0075-suspension-and-blocks-survive-account-deletion.md) (a suspension or a block survives the deletion, as a keyed hash of the sign-in identity).

## Context

The specification (§4.8) requires that deleting an account cancels the person's upcoming walks and notifies the people registered, deletes their dogs, registrations, devices, memberships, blocks and tokens, closes the organizations they were the only manager of, and keeps their messages and reports without an author (`authorId`, `reporterId` set to null).

Until lot 3, a walk depended on its organizer through a cascading foreign key: deleting the user erased all their walks, past ones included, with the registrations of the other participants and the whole message thread. This contradicts "cancels" and "keeps their messages". Also, an access token stays valid for 15 minutes (ADR 0009): after the deletion, a request authenticated by this token targeted a nonexistent account.

## Decision

- **Real deletion.** The `users` row is deleted, with its personal data; no anonymized "ghost" account.
- **One transaction.** `AccountDeletion` locks the user's row, sets their upcoming `Scheduled` walks to `Cancelled` with a single `UPDATE … RETURNING` (which locks their rows like ADR 0015), then deletes or detaches everything else, explicitly, in the order of the specification. The `walk_cancelled` notifications (`Accepted` and `Pending` registrations) and the erasure of the photo files follow the commit (ADR 0019).
- **Walks kept.** `walks.organizer_id` becomes optional (`ON DELETE SET NULL`): all the person's walks stay, without an organizer, for the history and the message thread of the other participants. The person's weekly series are deleted, which stops them. In the responses, `organizer` can therefore be `null`.
- **References detached rather than deleted.** Messages (`author_id`), reports (`reporter_id`, `target_user_id`, and `target_dog_id` through the deletion of the dogs), organizations (`created_by_id`) are set to `null`.
- **Tokens still valid.** The middleware that already checked suspension (`AccountStatusMiddleware`) rereads the account on every authenticated request: a missing account receives 401 `auth.invalid_token` everywhere, instead of a 500 error or an orphan write.

## Consequences

- The contract changes: `organizer` is nullable in the three walk shapes. The app must display a missing organizer (« Compte supprimé », "Deleted account"), as it already does for the author of a message.
- One read of the `users` table per authenticated request, reads included; negligible at pilot scale, and it is what makes suspension and deletion immediate.
- Organizers whose participant deletes their account see the spot freed without a notification (the specification does not provide one).
- A suspended account cannot delete itself (every write is refused, §1); to review if an erasure request must go through the administration.
- Signing in again with the same Apple or Google account creates a new account.

## Rejected alternatives

- **Let the cascade delete the walks.** Erases the history and the messages of the other participants, contrary to the specification.
- **Anonymize the `users` row instead of deleting it.** Avoids a nullable `organizer`, but keeps one record per deleted account, contradicts the null authors of the specification and requires one more status to filter everywhere (sign-in, profiles, searches).
- **Revoke access tokens with a blocklist.** One more table and one more cleanup, while the account is reread anyway for suspension.
