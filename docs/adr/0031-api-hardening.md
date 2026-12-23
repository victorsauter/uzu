# ADR 0031 — API hardening: environment allowlist, rate limiting, forwarded headers

- **Status:** Proposed
- **Date:** 18/11/2026
- **Refined by:** [ADR 0043](0043-hosted-demo.md) (`Demo`, third environment allowed for the development tools).
- **Amended:** 2026-12-23, see the last section (limits on reads, two more startup refusals in Production).

## Context

A security review found that the API had no hardening at all. The safeguards of the test sign-in and the demo data only refused the `Production` environment: a server named `Staging` accepted `POST /auth/dev` with any e-mail, including an administrator's (ADR 0020), and `DELETE /dev/demo-data`, anonymous. The development signing key is versioned. Nothing limited the rate, while the sign-in calls Apple and Google and several writes notify other people or fill the disk. The API will be deployed behind a reverse proxy, which raises the question of the client address.

## Decision

**Environment allowlist.** The development tools (test sign-in, demo data, administrator test accounts) are allowed only in `Development` and `Testing` (environment of the automated tests). Any other name is treated as production: startup refused if one is enabled, and an account of the `Dev` provider is never an administrator there. The routes `POST /auth/dev` and `/dev/demo-data` are not declared when the environment or the option forbids them: they answer like an unknown route, without parsing the body or revealing their existence (`openapi.json`, generated in Development, always describes them). A suspended account is not an administrator. Outside Development, the known development key, an empty connection string or the absence of the `Europe/Paris` time zone prevent startup; in Production, the `Log` notification provider and the absence of any Apple and Google audience do too.

**Rate limiting.** A global limiter (`Microsoft.AspNetCore.RateLimiting`), placed after authentication and chained in three fixed windows: `/api/v1/auth/*` per IP address (IPv6 grouped by /64); all writes per user (per IP without a session); and, in addition, the sensitive writes (registrations, messages, membership requests, reports, photos, devices) per user, more strictly. The sensitive writes are recognized by the name of their endpoint, in a single file, so that features have nothing to declare. The refusal is a 429 `rate_limit.exceeded` in problem+json format with `Retry-After`. The limits are configurable (`RateLimiting` section); the test suite turns them off.

**Forwarded headers.** `X-Forwarded-For` and `X-Forwarded-Proto` are read only if `Proxy:Enabled` is true, and only from the configured proxies or networks (in addition to the loopback, middleware default), with a single entry read by default (`ForwardLimit` = 1). Added to this are HSTS outside Development, `X-Content-Type-Options: nosniff` everywhere and a request body limited to 256 KB, except for photos.

## Consequences

- A staging environment can be named as one wishes without opening a door; it just must not be called `Development` or `Testing`.
- The counters are in memory and per instance: with several instances, the effective limit is multiplied. Enough for V1; a shared limit would require a common store or the gateway.
- A new write that notifies someone or stores a file must be added to `RateLimiting.SensitiveEndpoints`; a test checks that every listed name exists.
- Several users behind the same address (mobile carrier NAT) share the `/auth` limit: the default value (60 per minute) takes it into account.
- The mobile app must handle the 429: wait `Retry-After` seconds and display a message, without retrying in a loop.
- The `isAdmin` field of `GET /me` still looks only at the e-mail (`MeResponse`, outside the scope of this change); the real authorization checks the full account.

## Rejected alternatives

- **Keep a blocklist (`IsProduction`).** Any unexpected environment name opens the test sign-in.
- **Limits set endpoint by endpoint** (`RequireRateLimiting`). Scatters the policy across each feature and lets forgotten new routes through.
- **Limit only at the proxy.** Depends on the hosting, does not know the user and leaves the API bare locally or if the proxy changes.
- **Trust any `X-Forwarded-For`** (`ASPNETCORE_FORWARDEDHEADERS_ENABLED`). A client would choose its address and get around the per-IP limit.
- **Sliding window or token bucket.** Smoother, but the fixed window is enough for these volumes and gives a simple `Retry-After`.

## Amendment, 2026-12-23: limits on reads, two more startup refusals

The decision above stands; the December 2026 security review (findings SEC-04 and SEC-07) added to it.

- **Rate limiting.** The three windows above covered sign-in and writes; [ADR 0059](0059-calendar-subscription-feed.md) had added one for the calendar feed. Three more, configurable in the same way, now cover reads: `Reads` (every `GET` of a signed-in user, except `/health` and photo files, 600 per minute per user), `Search` (`GET /search`, in addition, 180 per minute per user) and `Photos` (photo files, 3,000 per minute per client address). The values were estimated from the code of the app, not measured.
- **Startup.** In Production, the API also refuses to start when `AllowedHosts` is missing, empty or accepts any host, and when `Proxy:Enabled` is not set. Like the other checks reserved to Production, they do not apply to `Demo`, `Development`, `Testing` or any other environment name.
