# ADR 0065 — Server-side cache in the API process

- **Status:** Accepted
- **Date:** 03/12/2026
- **Note:** accepted by the orchestrator, by delegation, while the owner was away; to be confirmed.

## Context

The API of the hosted demo is in Frankfurt and its database in Ireland: every database command costs about 22 ms whatever it does (`docs/plan-performance.md`, section 1). The account check of `AccountStatusMiddleware` ran one command on every authenticated request, to apply a suspension or a deletion at once rather than when the 15-minute access token expires.

The owner asked for a cache "at the architecture level", possibly distributed. The API runs on one instance. Almost every response depends on the viewer (friends, blocks, position).

## Decision

- The API uses `HybridCache` (`Microsoft.Extensions.Caching.Hybrid`), **in the memory of the process only**: no distributed second level is registered. Keys and lifetimes live in one place (`Infrastructure/Caching/`).
- **First use: the account status**, one entry per user id, kept **60 seconds**, and removed after the commit wherever an account is suspended, reinstated or deleted. A missing account is never kept.
- **Rule for any later use.** Nothing that decides what one person may see or do about another (blocks, friendships, visibility of a souvenir, registrations) is kept from one request to the next. Anything that decides whether an account may act is kept at most 60 seconds and removed when it changes. Data that is the same for everyone and changes rarely may be kept longer, with a removal on change.
- **Several instances.** When the API runs on more than one instance, a distributed second level (Redis) is added by configuration so that removals reach every instance; until then the 60 seconds bound what another instance, or a change made by hand in the database, can leave out of date.

## Consequences

- An authenticated request no longer pays a database command for the account check, except once a minute per active user.
- A suspension or a deletion applies on the next request on the instance that made it. A load that read the account just before the change committed and stores its result just after the removal, another instance, or a change made by hand in the database can leave the old state for up to 60 seconds. A load that writes the day of last activity waits for the change's row lock and keeps the status returned by that write, so it never stores the state from before a change it waited for.
- The loader owns its scope and database context: the cache shares one load between concurrent requests for the same user and runs it under its own token, so it may outlive the request that started it.
- The day of last activity is written when the entry is loaded, at most once a day per user.
- A rolling deployment runs two instances for a moment: the same 60-second bound applies.
- Tests that write a user row directly must clear the cache (`ForgetAccountsAsync`).

## Rejected alternatives

- **Redis now.** One instance: it would add a network hop and an account to manage for no gain over the process memory.
- **Cache the lists of blocked or hidden users per viewer.** It would save subqueries, not round trips, since they already run inside the same commands; and a block must apply on the next request.
- **Cache whole responses (output cache).** Responses depend on the viewer and on their position; the hit rate would be close to zero and the removal rules complex.
- **Put the status in the access token.** A suspension would wait up to 15 minutes, which the middleware exists to avoid.
