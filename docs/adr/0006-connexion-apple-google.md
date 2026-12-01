# ADR 0006 — Sign-in with Apple or Google only

- **Status:** Accepted
- **Date:** 18/11/2026
- **Refined by:** [ADR 0009](0009-jetons-de-session.md) and [ADR 0035](0035-rotation-des-jetons-delai-de-grace.md): session mechanism (rotating token, families, grace period).

## Context

Each user has an account, with a profile and one or more dogs. The application is native, on iOS and Android.

## Decision

Sign-in is done only with an Apple account or a Google account. There is no password and no link sent by e-mail.

The application obtains an identity token from Apple or Google; the API verifies it, creates the account on the first sign-in and issues its own session token. This mechanism is to be detailed in batch 1.

## Consequences

- No password to store, reset or protect.
- A person without an Apple or Google account cannot register.
- Apple sign-in requires an Apple Developer account; Google sign-in requires a Google Cloud project.
- The App Store requires offering Apple sign-in as soon as another third-party sign-in exists: this is the case here.
- The App Store also requires that users can delete their account from the application; the task is in batch 4.

## Rejected alternatives

- **E-mail link in addition to Apple and Google.** Covers everyone, but needs reliable e-mail sending from day one.
- **E-mail and password.** Familiar, but adds the handling of forgotten passwords and their security.
