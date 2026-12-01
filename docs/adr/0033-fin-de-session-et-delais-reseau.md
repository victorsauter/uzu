# ADR 0033 — Explained end of session, safe persistence and network timeouts on mobile

- **Status:** Proposed
- **Date:** 18/11/2026
- **Note:** decided by the mobile agent, by delegation, after a review of the session and the network; to be confirmed. Refines [ADR 0014](0014-session-mobile.md) (end of session, sign-out) and [ADR 0022](0022-notifications-push-mobile.md) (order of the sign-out).

## Context

ADR 0014 closed the session as soon as `POST /auth/refresh` answered 4xx. A proxy or rate limiting (429) therefore signed the person out without a word, while the API only really refuses the renewal with 401 (invalid or revoked token) or 403 `account.suspended`. An end of session was never explained, and a 401 that persisted after a renewal left an unusable session.

On the storage side, a write failure of the renewed token left the old token in the keychain: presenting it at the next launch revokes all the user's sessions (ADR 0009). On sign-out, a local erasure failure skipped the revocation and the session came back at the next launch. Finally, no request had a timeout.

## Decision

- **End of session.** Only a 401 on `/auth/refresh`, a 403 `account.suspended` on `/auth/refresh`, or a 401 on the request replayed after a successful renewal close the session. Everything else (network, timeout, 5xx, 429, 404, 408, 413…) is transient: the session is kept. An imposed end carries a reason (`expired` or `suspended`) that the sign-in screen displays through the same mechanism as account deletion (`setSignInNotice`). A 429 has its French message.
- **Persistence.** The in-memory state is the reference and is published right away; the secure storage operations are then applied one by one, in the order of the calls, so that the storage always ends up in the same state as the memory. A write is retried (3 attempts); if it still fails, the stored entry is erased (or overwritten with an empty value) so that an old token is never presented, the session staying in memory for this launch. The store never rejects.
- **Sign-out.** After the device is removed (ADR 0022), the revocation is always sent, in the background, whatever the outcome of the local erasure, and the state goes to "signed out". This replaces the "erase, then revoke" order of ADR 0014.
- **Timeouts.** Every request, including `/auth/refresh` and `/auth/logout`, has a 20 s timeout (60 s for a photo upload) until the headers are received, combined with the caller's cancellation signal. An exceeded timeout gives a network `ApiError` marked `timedOut`, with its message; a timed-out request is retried only once by TanStack Query.
- **Distribution configuration.** Outside development (`__DEV__`), a missing API address or one that is not `https` displays a configuration error screen at startup; the test sign-in and the demo data require `__DEV__` in addition to `EXPO_PUBLIC_DEV_LOGIN=true`.

## Consequences

- Rate limiting, a capricious proxy or a slow network no longer sign anyone out; the person sees why they must sign in again.
- A lasting keychain failure costs at worst a sign-in at the next launch, never the revocation of all sessions.
- A 400 on `/auth/refresh` (invalid body) is treated as transient: it only happens with an empty stored token, which `parseSession` does not discard.
- The timeout does not cover the reading of the body, which is short for the API's responses.

## Rejected alternatives

- **Keep "any 4xx closes the session".** Signs out on a proxy error or a 429.
- **Write to storage before publishing the state.** Concurrent requests would use the old token during the write, and a sign-out during the write would still leave the session on the disk without a queue; it is the order of the storage operations that guarantees consistency, not the publish/write order.
- **`AbortSignal.timeout` and `AbortSignal.any`.** Present in React Native 0.88, but a timer and an `AbortController` tell a timeout from a cancellation with certainty, whatever error `expo/fetch` throws (a `FetchError` "fetch failed: …").
- **Honor `Retry-After` by queuing the requests.** More complex; the message is enough for V1.
