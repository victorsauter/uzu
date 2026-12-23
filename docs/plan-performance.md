# Performance plan

Goal: the app never makes the user wait. Screens show content at once from a local cache, photos
appear without delay, and the API answers fast enough that the background refresh is not noticed.

This plan complements `plan-v2.md`. It does not change the functional scope. Every difference from
the specifications is listed in "Differences from the specifications" and must be confirmed by the
owner before the task that introduces it starts.

## 1. Baseline (measured 2026-12-03)

Measured from a Mac on a fixed line against the hosted demo (`uzu-demo.onrender.com`, Render free,
instance awake), with a fresh test account that has no friends, dogs or conversations. A phone on a
mobile network and a real account will be slower. Server time per route is not known: the API logs
no duration today.

| Call | Warm, connection reused | First call |
|---|---|---|
| Any route, rejected at authentication (no database) | 45 ms | 90 ms with TLS |
| `GET /health` (one database round trip) | 65 ms | 110 ms |
| `GET /me` | 90 ms | 180 ms |
| `GET /walks` (20 km) | 90 ms | 240 ms |
| `GET /me/conversations` | 110 ms | 310 ms |
| `GET /places` (20 km) | 170 ms | 230 ms |
| `GET /search?q=se` | 165 ms | 490 ms |
| `GET /feed` (20 items) | 510 to 780 ms | 1030 ms |
| One photo | 190 to 300 ms | up to 640 ms |
| 24 photos, 6 at a time | 1.65 s in total, 4.3 MB | |

Findings:

- Each database round trip costs about 20 ms. The project notes say the Supabase project is in
  Ireland (eu-west-1) and `hosted-demo.md` says Frankfurt (eu-central-1). The API is in Frankfurt.
  The measured cost matches a cross-region hop. Confirmed by the owner on 2026-12-03: the Supabase
  project is in Ireland and the Render service in Frankfurt; `hosted-demo.md` is wrong on this
  point.
- `AccountStatusMiddleware` adds one query to every authenticated call.
- The feed runs about 11 queries one after the other (`FeedQueries.cs`), the map 3 to 5
  (`PlaceQueries.cs`).
- Photos weigh 37 to 370 KB each, are sent with `Cache-Control: private, max-age=86400` and no
  validator, and each one is copied from object storage into memory by the API
  (`S3PhotoStorage.OpenReadAsync`). Avatars, covers and dog photos have no thumbnail.
- The mobile query cache lives in memory only. Every launch starts empty and every screen shows a
  spinner. Feed and map wait for the location before sending anything. After 15 minutes the first
  call waits for a token refresh.
- Photos are displayed with React Native `Image`: no disk cache under our control, no placeholder.
- The free instance sleeps after 15 minutes without traffic (wake-up about one minute). The
  keep-alive ping described in `hosted-demo.md` was not checked.
- Not measured: cold start of the instance, server time per route, behaviour on a phone.

### Server time after phase 0 (measured 2026-12-03, `Server-Timing` on the demo)

Same test account, warm instance, median of the warm calls.

| Route | Server time | Database time | Queries |
|---|---|---|---|
| `GET /health` | 23 ms | 22 ms | 1 |
| `GET /me` | 46 ms | 44 ms | 2 |
| `GET /walks` | 50 to 70 ms | 46 ms | 2 |
| `GET /me/conversations/unread-count` | 49 ms | 46 ms | 2 |
| `GET /me/conversations` | 72 ms | 68 ms | 3 |
| `GET /me/dogs` | 69 ms | 67 ms | 3 |
| `GET /places` | 120 ms | 114 ms | 5 |
| `GET /search?q=se` | 120 ms | 115 ms | 5 |
| `GET /feed` | 470 to 1270 ms | 450 to 1240 ms | 19 |
| One photo (no database) | 135 ms | 0 | 0 |

- Every query costs about 22 ms whatever it does, and the server time is almost only database
  time: the cost is the network trip between the API and the database, not the queries or the
  CPU. The number of round trips is what matters (P3.0, P3.1, P3.3, P3.4).
- The feed runs 19 queries, not 11.
- About 90 ms are added outside the API on each call (TLS, Render proxy, network to the Mac).
- The first call of each route after a deployment is much slower (feed 5.6 s, photo 1.7 s,
  others 160 to 770 ms): start-up compilation, see P3.5.

### Progress (2026-12-03)

Done, and merged into `main` on 2026-12-04 (pull request #38, branch `feature/persisted-query-cache`). When this list was written, it was not measured on a phone or on the demo:

- Phase 0, P1.3: merged in `main` and deployed (measurement, location at launch).
- Phase 1: P1.1 (ADR 0063), P1.2, P1.4, P1.5, P1.6, P1.7.
- Phase 2: P2.1, P2.2, P2.3 (ADR 0064).
- Phase 3: P3.1, P3.2 (ADR 0065), P3.3, P3.4, P3.5. Commands per page, measured in tests, account check excluded: feed 18 to 2, places 4 to 1, search 4 to 2. The account check no longer costs a command on each request.
- The keep-awake call runs from Supabase since 2026-12-03 (`hosted-demo.md`, section 3).

Not done: P3.0 (moving the database next to the API: the owner's decision), P3.6 (indexes from real query plans), P3.7 (optional), phase 4. The inbox summaries still cost about five commands.

## 2. Targets

| Indicator | Target |
|---|---|
| Launch with a cache on the device: first screen with content | under 1 s, no spinner, no network needed |
| Tab change or return to a screen already seen | content at once, refresh in the background |
| Opening a detail from a list | header and known fields at once, the rest fills in |
| Photo already seen on this device | displayed from disk, no request |
| Photo never seen | blurred preview at once, sharp image under 300 ms on a good network |
| Photo weight in lists | 30 KB or less per avatar, 80 KB or less per card |
| API, list routes, warm, server time p95 | under 100 ms on the demo, under 50 ms in production |
| API, feed, warm, server time p95 | under 200 ms on the demo, under 100 ms in production |
| First launch after install, or after sign-in | skeletons, never a blank screen or a lone spinner |

The first launch after install and the first call after the free instance slept stay slow until
phase 4. The plan hides the second one for a user who has a cache.

## 3. Target architecture

```
Device                         Edge                 API (Render)              Data
------------------------------------------------------------------------------------------
Persisted query cache   --->   (phase 4) CDN  --->  HybridCache L1 memory -->  PostgreSQL
Image disk cache               for /photos          (phase 4) L2 Redis         Object storage
Last known location
```

Three cache levels, each with one job:

1. **Device** (phases 1 and 2): the persisted TanStack Query cache and the image disk cache. This
   is what makes the app feel instant. Data is shown from the device, then refreshed.
2. **API** (phase 3): `HybridCache` in the API process for data that is read on every call or is
   the same for everyone (account status, hidden-user lists, organizations, places). Memory only
   while there is one instance; a Redis second level is added by configuration when there are
   several (phase 4).
3. **Edge** (phase 4): a CDN in front of `/photos`, the only content that is identical for all
   users and never changes.

No distributed cache is added before phase 4: with one instance it brings nothing over the process
memory, and almost all JSON responses depend on the viewer (friends, blocks, position).

## 4. Phases

Order: 0, then 1 and 3 in parallel (different folders), then 2 (API part first), then 4 when the
owner decides to prepare production.

### Phase 0 — Measure

**P0.1 API: server time per request** (`api/`, Sonnet)

- Add a middleware in `Infrastructure/Http/` that measures each request and
  - adds a `Server-Timing: app;dur=<ms>` response header,
  - logs one line at Information: method, route **pattern** (never the raw path or query: calendar
    feed URLs carry a secret, see `Program.cs:39`), status, duration.
- Count database commands per request (an EF Core `DbCommandInterceptor` that increments a scoped
  counter) and add `db;dur=<ms>;desc="<n> queries"` to `Server-Timing`.
- Option `Diagnostics:RequestTiming` (default on in Development and Demo, off in Production until
  phase 4 decides).
- Tests: header present, no query string in the log line, counter equals the number of commands.
- Done: `dotnet build` with no new warning, `dotnet test` green, README section on how to read the
  header.

**P0.2 Mobile: timing in development** (`mobile/`, Haiku with high effort)

- In `src/api/authFetch.ts`, when `__DEV__` or demo mode: log method, path without query, total
  duration and the `Server-Timing` value.
- Log the time from launch to first content of the first tab (one mark in `app/_layout.tsx`, one in
  the first tab screen).
- Done: type check, lint, tests green.

**P0.3 Baseline on the phone** (orchestrator)

- Deploy to the demo, run the app on the iPhone, fill the table of section 1 with server time and
  query count per route. Re-run after each phase.

### Phase 1 — Mobile: content at once

**P1.1 ADR 0063: persisted query cache** (orchestrator writes, owner validates)

- Decision to record: the query cache is saved on the device and restored at launch; storage
  engine; what is excluded; lifetime; erased at sign-out and when the account changes; version key
  that discards the cache after an incompatible app update.
- Storage engine to choose after reading the current Expo SDK 58 documentation:
  `expo-sqlite/kv-store` (first party, works in Expo Go, synchronous read) is the default
  candidate; `react-native-mmkv` is the alternative (faster, but no Expo Go).
- Privacy: the cache holds profile data, conversations and messages in the app sandbox, not
  encrypted beyond the device's own protection. The session stays in SecureStore (ADR 0014).

**P1.2 Persist and restore the cache** (`mobile/`, Sonnet)

- Files: `src/api/queryClient.ts`, `src/lib/AppProviders.tsx`, new `src/api/persistence.ts`.
- `@tanstack/react-query-persist-client` with `PersistQueryClientProvider`. `gcTime` at least equal
  to the persistence `maxAge` (7 days). `buster` built from the app version and a schema number.
- `shouldDehydrateQuery`: only successful queries; exclude admin queries, search-as-you-type
  (`api/search.ts`), and anything whose key is marked `meta.persist === false`.
- Restore must not block the splash for more than the storage read. Queries render cached data
  first and refetch when stale.
- Sign-out and account change clear the stored cache as well as the memory cache
  (`AppProviders.tsx:35`).
- Tests: cache restored after a simulated restart; cleared at sign-out; discarded when the buster
  changes; excluded keys are not written.

**P1.3 Last known location** (`mobile/`, Sonnet)

- Files: `src/discover/shared.tsx` (lines 408-470), `src/app/(app)/(tabs)/feed.tsx:54`, the
  location hook they use.
- Store the last position (rounded as the API already expects) and use it at once at launch; start
  feed and map queries with it; replace it when the fresh position arrives, and refetch only if it
  moved more than a threshold (500 m to start).
- Tests: queries enabled at launch when a stored position exists; no refetch for a small move.

**P1.4 Prefetch at launch and on intent** (`mobile/`, Sonnet)

- After the session is restored, prefetch in parallel what the tabs need: `me`, feed first page,
  inbox first page, unread count, my dogs, my walks. Do not wait for them to render.
- Start the token refresh at launch when the token is expired, in parallel with the storage
  restore, so that prefetches do not queue behind it (`src/api/authFetch.ts`).
- Prefetch a detail when its row becomes visible for more than a short time or on press-in
  (walk, dog, user, conversation).
- Tests: prefetch list fired once per launch; no duplicate request when the screen mounts.

**P1.5 Details seeded from lists** (`mobile/`, Sonnet)

- `placeholderData` for walk, dog, user, organization and conversation details, built from the
  matching item already in a list cache, so the header renders at once
  (`src/app/(app)/walks/[id]/index.tsx:65-73` and the equivalent screens).
- Tests: a detail opened from a list renders the title without a pending state.

**P1.6 Skeletons** (`mobile/`, Sonnet)

- Replace full-screen `LoadingState` on feed, inbox, profile, walk detail and agenda with skeleton
  rows that match the final layout. Keep `LoadingState` for actions.
- Show a skeleton only when there is no cached data at all.

**P1.7 Fewer and narrower refreshes** (`mobile/`, Opus: touches correctness of displayed data)

- `staleTime` by family instead of 30 s everywhere: reference data (my dogs, my organizations, a
  user profile, an organization) 5 minutes; lists 60 s; unread count and threads unchanged.
- Replace the key-less `invalidateQueries()` on 404/409 (`queryClient.ts:46`) with the family of
  the failed mutation.
- `refreshAfterNotification` (`notifications/NotificationsEffects.tsx:20-35`) invalidates only the
  families that match the notification type.
- Review each `invalidateQueries(['users'])` (profile, reviews, friends) and narrow it to the user
  concerned.
- Optimistic updates for the frequent actions that still wait for the server: register or
  unregister for a walk, friend request answer, like. Roll back on error.
- Tests: one per narrowed invalidation and per optimistic update (success and rollback).

Done for phase 1: type check, lint, tests green; `mobile/README.md` explains the cache (what is
stored, how to reset it in development); the table of section 1 re-measured on the phone.

### Phase 2 — Photos

**P2.1 Mobile: `expo-image` everywhere** (`mobile/`, Sonnet)

- Replace React Native `Image` in `Avatar.tsx`, `PhotoGrid.tsx`, `SouvenirCard.tsx`, `PhotoViewer`,
  `ProfileHeader`, `SouvenirSections`, `OrganizationPhotos`, `PhotoPicker` previews.
- `cachePolicy="memory-disk"`, a short `transition`, `recyclingKey` in lists, initials or a neutral
  tile as placeholder until P2.3 provides a blurred preview.
- Prefetch the photos of the first feed page and of the visible list rows (`Image.prefetch`).
- Needs a new native build of the iPhone demo app.
- Tests: components render with the new image; the URL builder (`api/photo.ts`) unchanged.

**P2.2 API: cache headers for photos** (`api/`, Sonnet)

- Check first that a photo file is never rewritten under the same name (upload, replace, rotate).
  If confirmed: `Cache-Control: private, max-age=31536000, immutable` and an `ETag` equal to the
  file name (`PhotoEndpoints.cs:309-325`), with `304` on `If-None-Match`.
- Stream from storage instead of copying into a `MemoryStream` (`S3PhotoStorage.cs:73-90`).
- `private` stays until phase 4 decides on a CDN (ADR 0046 point 8).
- Tests: headers, `304`, a large file served without full buffering.

**P2.3 Sized variants and blurred previews** (`api/` then `mobile/`, Opus for the API part)

- Changes the contract: see "Differences from the specifications". Needs an ADR (0064) that
  amends ADR 0046.
- API: produce at upload a small variant for avatars, covers and dog photos (they have none
  today), and a list variant for souvenir photos if 640 px is still too heavy for cards. Store a
  ThumbHash or BlurHash per photo and return it in the DTOs that carry a photo URL.
- A one-off job produces the variants and hashes for existing photos.
- Mobile: request the variant that matches the displayed size; use the hash as placeholder.
- Tests: variant sizes, hash present in responses, backfill idempotent, mobile picks the right
  variant.

Done for phase 2: both folders green; `api/openapi.json` regenerated and the mobile types
regenerated; photo weights of section 2 reached on the demo.

### Phase 3 — API: short responses

**P3.0 Check the database region** (owner, 2 minutes)

- Supabase dashboard, project `uzu-demo`, Settings, General: region. If it is not Frankfurt, moving
  the project next to the API removes about 20 ms per query at no cost. Decide whether to move the
  demo now or only for production.

**P3.1 Account status without a query per call** (`api/`, Sonnet)

- `AccountStatusMiddleware.cs:26-60`: read the status through `HybridCache` with a short lifetime
  (60 s) and remove the entry when the account status changes (suspension, deletion, sign-out
  everywhere). The daily `LastActiveOn` update stays.
- Tests: no query on the second call; a suspended account is refused at once after the change.

**P3.2 ADR 0065: server-side cache** (orchestrator writes, owner validates)

- `HybridCache` (Microsoft.Extensions.Caching.Hybrid), memory only for now. What may be cached,
  with which lifetime, and which change removes it. Rule: nothing that decides visibility between
  two users (blocks, friendships) is cached without removal on change, and never for longer than
  60 s. Redis as second level when the API runs on more than one instance.

**P3.3 Feed in fewer round trips** (`api/`, Opus: visibility rules are subtle)

- `FeedQueries.cs:52-69` and `320-401`. Compute the viewer's hidden users, friends and buddies
  once per request (through the cache of P3.2) and pass them as parameters instead of repeating
  the subqueries in each of the 10 queries.
- Run the independent key queries at the same time (one context per query through
  `IDbContextFactory`, bounded by the pool size), or merge them into one query when it stays
  readable. Choose after reading the query plans.
- Keep results identical: every existing feed test stays green; add tests for a viewer with
  blocks and friends.
- Target: 4 round trips or fewer, server time under 200 ms on the demo.

**P3.4 Map and search in fewer round trips** (`api/`, Sonnet)

- `PlaceQueries.cs:53-191`: same treatment as the feed for the per-kind queries and the photo
  lookup (`:210`).
- `SearchQueries.cs:38-135`: one round trip for the follow-up lookups (photos, dogs).
- Tests: results unchanged.

**P3.5 Connection and context settings** (`api/`, Sonnet)

- `PersistenceSetup.cs:12-18`: `AddDbContextPool` (check that no scoped state lives in the
  context), connection string guidance in `hosted-demo.md` and `deployment.md`: `Maximum Pool Size`
  adapted to the Supabase pooler, `Minimum Pool Size` of 2 to 5 and `Keepalive` so that a call
  after a quiet period does not pay for a new connection.
- Warm-up at startup: one trivial query per hot query shape so that the first user does not pay
  for EF Core query compilation (first calls measured 2 to 3 times slower).
- Source-generated JSON serialization only if P0 shows serialization in the server time.

**P3.6 Indexes from real query plans** (`api/`, Sonnet, needs database access)

- Run `EXPLAIN (ANALYZE, BUFFERS)` on the hot queries against the demo database (needs the
  Supabase connector to be authorized, or a local copy with demo data).
- Candidates to confirm, not to add blindly: walks `(status, starts_at)`, walks `(created_at, id)`,
  trigram indexes for accent-insensitive search (ADR 0057), notifications by user.
- One migration per confirmed index, with the plan before and after in the commit message.

**P3.7 Lists that can answer "nothing changed"** (`api/` then `mobile/`, Sonnet, optional)

- Only if P0 shows that refreshes of unchanged lists are frequent: `ETag` on `me`, my dogs, my
  organizations, and `304` handling in the client. Skip otherwise.

Done for phase 3: `dotnet build` with no new warning, `dotnet test` green, `api/openapi.json`
regenerated if it changed, targets of section 2 reached on the demo, table of section 1 updated.

### Phase 4 — Production architecture (decisions, not started)

Each point is an ADR to write when the owner prepares the production hosting. Nothing here is
built or bought by this plan.

- **Always-on instance** with real CPU, in the same region as the database. Compare Render paid,
  Fly.io and Azure Container Apps on region, price, cold start and CDN.
- **Database** in the same region as the API, transaction pooler or direct connection, pool sized
  for the instance count.
- **CDN for photos**: either a CDN in front of the API route with `public, immutable`, or direct
  delivery from the storage CDN. Both change ADR 0046 point 8 (private cache, private bucket).
- **Redis as second cache level** when there is more than one API instance, so that removals reach
  every instance.
- **Migrations out of startup** (already decided for production by ADR 0038).
- **Monitoring**: OpenTelemetry traces and a p95 per route, with an alert on the targets of
  section 2.
- **Real-time delivery** for messages instead of polling stays out of scope (ADR 0008).

## 5. Work split for agents

| Stream | Tasks | Folder | Can run with |
|---|---|---|---|
| A | P0.1 | `api/` | B |
| B | P0.2 | `mobile/` | A |
| C | P1.2 to P1.7 | `mobile/` | D |
| D | P3.1, P3.3 to P3.5 | `api/` | C |
| E | P2.2, P2.3 API | `api/` | after D |
| F | P2.1, P2.3 mobile | `mobile/` | after C and E |

Each stream runs in its own worktree. Within a stream, tasks are sequential: they touch the same
files (`queryClient.ts`, `FeedQueries.cs`).

## 6. Differences from the specifications

To confirm before the task starts:

1. **Persisted cache on the device** (P1.1): not covered by the specifications or by ADR 0013 and
   ADR 0014. New ADR 0063.
2. **Photo variants and blurred previews** (P2.3): new fields in the photo DTOs and new variants
   for avatars, covers and dog photos. Amends ADR 0046. New ADR 0064.
3. **Photo cache lifetime** (P2.2): one year and immutable instead of one day. Amends ADR 0046
   point 8.
4. **Server-side cache** (P3.2): account status read from a cache for up to 60 s. New ADR 0065.

## 7. Validation

- After each phase: the table of section 1 re-measured on the iPhone demo build, on Wi-Fi and on
  mobile data, with the server time from `Server-Timing`.
- Manual scenario on the phone: kill the app, relaunch in airplane mode: the last content of each
  tab is displayed. Relaunch with network: content is displayed first, then updated without a
  spinner.
- Regression: all existing tests stay green; no visibility rule (blocks, friends, souvenir
  visibility) changes behaviour.

## 8. Not covered

- Rendering performance (list virtualization, re-renders, map markers): not profiled. To measure
  with the React Native profiler once network waits are gone; `FlashList` only if a list drops
  frames.
- App size and JavaScript start-up time.
- Cold start of the free instance: hidden for users with a cache, removed only by phase 4.
