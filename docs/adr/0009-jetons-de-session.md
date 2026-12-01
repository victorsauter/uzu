# ADR 0009 — Session tokens: short JWT access token and rotating refresh token

- **Status:** Accepted
- **Date:** 18/11/2026
- **Note:** accepted by the orchestrator, by delegation, to start development; to be confirmed.
- **Refined by:** [ADR 0035](0035-rotation-des-jetons-delai-de-grace.md): grace period and token families; the sentence "only one succeeds" no longer holds.

## Context

ADR 0006 lets the API issue "its own session token" after verifying the Apple or Google token, a mechanism to be detailed in batch 1. The mobile application keeps the session in the device's secure storage and renews it by itself. An administrator must be able to suspend an account with immediate effect on writes.

## Decision

- **Access token:** JWT signed with HMAC-SHA256 using a configuration key (`Auth:Jwt:SigningKey`, at least 32 bytes, an environment variable in deployment), valid for 15 minutes, whose `sub` is the user identifier.
- **Refresh token:** opaque random 256-bit value, stored hashed (SHA-256), valid for 30 days, replaced at each use. Presenting an already revoked token revokes all of the user's tokens. Revoking the old token is a conditional update: of two simultaneous renewals, only one succeeds.
- The validation of Apple and Google tokens (published JWKS keys, issuer, audience, expiration) sits behind the `IIdentityTokenValidator` interface, replaced by a fake in the tests.
- The suspended status is read from the database at each write (middleware), not carried by the token; sign-in and renewal are refused for a suspended account.

## Consequences

- No server-side session to look up for reads: a stolen access token stays valid for 15 minutes at most.
- A database leak does not yield a usable refresh token; a token theft is detected as soon as the thief or the holder reuses the old one.
- A write request costs one read of the user's status.
- Changing the signing key signs everyone out for 15 minutes at most, the time of the renewal.

## Rejected alternatives

- **Send the Apple or Google token on each call.** Their lifetime is short and their renewal depends on the provider; the test sign-in has none.
- **JWT signed with an asymmetric key (RS256).** Useful if other services verified the tokens; this is not the case, and a symmetric key is simpler to configure.
- **Unstored JWT refresh token.** Impossible to revoke at sign-out or suspension.
- **Cookie session.** Unsuited to a native mobile application.
