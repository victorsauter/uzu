# ADR 0014 — Mobile session: secure storage and single token renewal

- **Status:** Accepted
- **Date:** 18/11/2026
- **Note:** accepted by the orchestrator, by delegation, to start development; to be confirmed.
- **Refined by:** [ADR 0022](0022-mobile-push-notifications.md) and [ADR 0033](0033-session-end-and-network-timeouts.md).

## Context

The API issues a 15-minute access token and a 30-day refresh token, renewed at each use (specification §1). If two simultaneous requests renew the session with the same refresh token, the second one presents an already consumed token. The person must stay signed in after a restart, and must not be signed out because they are offline.

## Decision

- The session (tokens, expiry, user) is kept in `expo-secure-store` (iOS keychain, Android Keystore), in a store independent of React (`src/auth/sessionStore.ts`), read by `SessionProvider` / `useSession()`.
- All requests go through a wrapped `fetch` (`src/api/authFetch.ts`) that adds the token, renews it one minute before expiry and after a 401 response, then replays the request once.
- Only one renewal at a time: concurrent requests wait for the same promise.
- The session is closed only when the API refuses the renewal (4xx). A network or 5xx error keeps the session.
- Sign-out first clears the session on the device, then revokes the token with the API without waiting, and empties the data cache.

## Consequences

- Screens never have to handle token expiry.
- The `/auth/*` endpoints never receive the access token and do not trigger a renewal.
- The renewal call and the sign-out call are written by hand, with local types (`src/api/types.ts`), because they must exist before the generated schema.
- The user kept in the session is the one from the last sign-in or the last renewal; profile screens read `GET /me` through a query.

## Rejected alternatives

- **AsyncStorage.** Not encrypted: unsuited to a token valid for 30 days.
- **Renewal in a per-request interceptor, without sharing.** Causes concurrent renewals that invalidate each other.
- **Sign out on any renewal failure.** Would sign people out in an area with no network, which is common on a walk.
