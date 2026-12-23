# ADR 0020 — Administration: accounts designated by their e-mail in the configuration, `/admin` endpoints without a screen

- **Status:** Accepted
- **Date:** 18/11/2026
- **Note:** accepted by the orchestrator, by delegation, to start development; to be confirmed.
- **Refined by:** [ADR 0031](0031-api-hardening.md) and [ADR 0036](0036-suspension-and-reports.md).
- **Refined by:** [ADR 0049](0049-content-reports-and-moderation.md) (in-app moderation screen for administrators, content removal).
- **Refined by:** [ADR 0078](0078-name-and-kind-of-an-approved-organization.md) (organizations get administration screens too; approving covers the name and kind read).

## Context

The specification (§4.7, §7) entrusts administrators with validating organizations, handling reports and suspending accounts. The pilot has a handful of administrators, known in advance, who sign in with Apple or Google like everyone else (ADR 0006). There is no role in the database, no administration screen planned in V1, and no e-mail provider.

We must decide how to recognize an administrator, how they act, and how a tester can become one locally, where the test accounts (`/auth/dev`) have no e-mail.

## Decision

- **Who.** An administrator is the account whose e-mail is in `Admin:Emails` (case-insensitive comparison). The e-mail is stored only if it is verified by Apple or Google. It is reread from the database on each request: removing an address from the configuration, or changing an account's e-mail, takes effect immediately. `GET /me` exposes `isAdmin` so that the application can adapt its display.
- **How.** Endpoints under `/api/v1/admin` (organizations, reports, suspension), described in `openapi.json` like the others, without a screen. A filter set on the group answers 403 `admin.forbidden` to any other account, before the handler.
- **Safeguards.** An administrator cannot suspend themselves (`admin.self_suspension`). Suspending revokes the refresh tokens; the status, reread on each request, blocks writes right away.
- **Locally.** The test sign-in accepts an optional `email` field, treated as verified; `appsettings.Development.json` declares `admin@dogo.local`. The API refuses to start in Production with this sign-in active: an unverified e-mail therefore cannot be used there.
- **Reports.** An `IReportNotifier` interface informs the administration of each report; its V1 implementation logs the identifier and the type, never the facts or the people. The future address is `Admin:ReportEmail`.

## Consequences

- No table or migration for roles; adding or removing an administrator is a configuration change (environment variable `Admin__Emails__0`…), with no code redeployment.
- An Apple account that hides its e-mail (private relay) can be an administrator only with the relay address; to keep in mind when choosing the accounts.
- Administering needs an HTTP client (curl for example) and an access token; acceptable for a few actions a week. A screen can later rely on the same endpoints.
- One more query per `/admin` call (reading the e-mail); negligible.

## Rejected alternatives

- **Role stored in the database (`users.role`).** Needs a way to name the first administrator (script, data migration) and a screen or an endpoint for the following ones; heavier than the configuration list for a pilot.
- **`admin` claim in the access token.** Would take effect only when the token expires, and would depend on the state at sign-in time.
- **Shared administration API key.** Does not say who acted, is hard to share safely and leaks easily.
- **Administration screen in the application or web console.** Out of V1 scope (specification §7).
