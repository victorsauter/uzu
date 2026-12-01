# ADR 0035 — Refresh token rotation: families, grace period, revocation by family and purge; refines ADR 0009

- **Status:** Proposed
- **Date:** 19/11/2026

## Context

ADR 0009 revokes all of a user's tokens as soon as an already revoked token is presented, and lets only one of two simultaneous renewals succeed. A security review found two undesirable effects. On a mobile network, the response of `POST /auth/refresh` is sometimes lost after the server has done the rotation: at the next launch, the app sends the old token again, and the person is signed out of all their devices. Two renewals sent at the same time (two screens, a return from the background) revoke each other in the same way. Also, no token is ever deleted: the table grows endlessly.

Tokens are stored hashed: the server cannot return "the same successor" without keeping its value in clear, which we refuse.

## Decision

- **Families.** Each token carries `family_id`: the identifier of the first token issued by the sign-in, copied at each rotation. A rotation marks the old token `revoked_at` and `replaced_at` (same instant); a revocation for another reason (sign-out, suspension, alert) fills only `revoked_at`.
- **Grace period.** A token replaced less than `Auth:Jwt:RefreshTokenGracePeriod` ago (60 s by default, between 0 and 5 minutes, startup refused otherwise) gives a **new** session of the same family, provided the family still has a live token (neither signed out nor revoked) and the account is not suspended. The successor already issued stays valid: the client keeps the response it read, whichever it is. Two simultaneous renewals therefore both succeed.
- **Alert outside the period.** Beyond the period, presenting a revoked token is still an alert (warning in the log) but revokes only **its family**: the session of this device, not those of the person's other devices.
- **Serialization.** Rotation, replay within the period, family revocation and sign-out take a PostgreSQL transaction advisory lock on the family (`pg_advisory_xact_lock`, key taken from the random half of the identifier) and reread the token state under this lock. A family revocation therefore cannot miss a token issued at the same time.
- **Sign-out.** `POST /auth/logout` revokes the whole family of the presented token, including the tokens issued during a grace period.
- **Purge.** `RefreshTokenPurgeJob`, in the background task loop (every `BackgroundJobs:PurgeInterval`, one hour), deletes the tokens expired or revoked for more than `Auth:Jwt:RefreshTokenRetention` (30 days), in batches of 1,000 taken with `FOR UPDATE SKIP LOCKED`: several instances share the work without waiting for each other or blocking a renewal. With the default value, a revoked token has always expired before being deleted: the reuse detection is not weakened.
- **Migration.** `AddRefreshTokenFamilies` adds `family_id` (existing tokens each become their own family) and `replaced_at`, with indexes on `family_id` and `expires_at`.

## Consequences

- A lost response or two simultaneous renewals no longer sign anyone out, as long as the replay arrives within the period.
- A replay after the period (app relaunched hours later with the old token) signs out only the device concerned. The period does not cover this case; revocation by family limits the damage.
- A thief who presents a token within the 60 seconds after its rotation gets a session, like the holder; it falls with the family at the next alert or sign-out. This is the price of the tolerance, bounded by the length of the period and by the rate limiting of `/auth` (ADR 0031).
- During a grace period, a family can have several live tokens.
- An alert no longer revokes the other devices: a theft detected on one does not cut the sessions of the others, which were not exposed by this token.
- The token table stays bounded; the purge has no visible effect for the app.

## Rejected alternatives

- **Return the same successor during the period.** Requires keeping its value in clear (or reversibly encrypted): a database leak would give back usable tokens.
- **Revoke the previous successor at each replay.** Of two simultaneous responses, the client may keep the one whose token has just been revoked; it would be signed out at the next renewal.
- **Keep the revocation of all the user's tokens.** Signs out all devices for a network incident on one.
- **Long grace period (several hours).** Would cover the app relaunched late, but would leave a stolen token usable for too long.
- **Row lock (`SELECT … FOR UPDATE`) on the family's live tokens.** Does not see rows inserted during the wait; the advisory lock covers the whole family.
- **Purge with a single `DELETE` query without batches.** Simpler, but a first purge on a large table would hold long locks.
