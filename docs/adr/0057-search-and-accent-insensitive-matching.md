# ADR 0057 — Search and accent-insensitive matching

- **Status:** Proposed
- **Date:** 02/12/2026
- **Refines:** [ADR 0047](0047-approximate-area-for-individuals.md) (a search must not locate a private person) and [ADR 0054](0054-unified-map-and-typed-organizations.md) (the map gets a search bar and two more filters).

## Context

The map becomes « Google Maps for dogs »: a search bar, and a single filter sheet. The bar must find an organization by name or city, and a member by display name or by the name of one of their dogs, whatever the case or the accents typed (« education » must find « Éducation canine du Sundgau », « eclair » a dog called « Éclair »).

Constraints:

- search is a way to find a person: it must not become a way to locate one (ADR 0047), and a blocked person must be absent, as if they did not exist (ADR 0048);
- the database is PostgreSQL with PostGIS, extensions being created by migrations (`HasPostgresExtension`); production is a managed PostgreSQL where extensions may live in a schema of their own;
- the text comes from the user: it must never be concatenated into SQL, and `%`, `_` and `\` must not act as wildcards.

## Decision

1. **`GET /search?q&lat&lng&limit`** returns `{ organizations, members }`, each section cut to `limit` (10 by default, 20 at most). Organizations are those every member sees (`Approved`), found by name or city, nearest first when a position is sent, else by name. Members are found by display name or by the name of a dog they own (primary owner or co-owner, never a regular carer), friends first, then by mutual friends. A member item carries no position, area, distance or e-mail.
2. **The `unaccent` extension.** A migration (`AddUnaccentExtension`, from `HasPostgresExtension("unaccent")`) runs `CREATE EXTENSION IF NOT EXISTS unaccent`. Matching is `unaccent(column) ILIKE unaccent(pattern) ESCAPE '\'`, through `EF.Functions.Unaccent` and `EF.Functions.ILike` of the Npgsql provider. The function is always called **unqualified**, so it works wherever the extension lives as long as that schema is on the `search_path`.
3. **The text is a parameter, escaped.** `\`, `%` and `_` are escaped (`LikePattern`) before `%` is put around the text, and the pattern is sent as a query parameter.
4. **Everything is decided by the database.** The rules (blocks through `BlockQueries`, active accounts, friends through `FriendQueries`), the ranking and the limit are one query for the members, and one for their dogs (no N+1); the distance of an organization is computed by PostGIS.

## Consequences

- No new column, no shadow data to keep in sync: a renamed organization or dog is found under its new name at once.
- `unaccent` is not `IMMUTABLE`, and the pattern starts with `%`: no B-tree index can serve the search. It reads the approved organizations and the active members matching the filters; that is fine at the size of V2, and a trigram index (`pg_trgm`, on an immutable wrapper of `unaccent`) is the way out if it becomes slow.
- **Production needs** the `unaccent` extension, and its schema on the `search_path` of the application's role. `unaccent` is a trusted extension (PostgreSQL 13 and later): the role that applies the migrations can create it without being a superuser. On a managed service that keeps extensions in a dedicated schema (for example `extensions`), that schema must be on the `search_path` of the role (managed services usually do this); if the extension was already enabled there, `CREATE EXTENSION IF NOT EXISTS` does nothing and the function is found through the `search_path`. If it is not found, the search fails with a 500: it is the first thing to check after a deployment.
- A member found by the name of a dog is exposed only through what the public profile already shows (name, avatar, dogs): nothing new is made visible.
- **No dedicated rate-limiting policy.** `/search` has none today, only the global ones (reads are not limited). This is an accepted limitation, to revisit before publication; no policy is added here.
- The search does not read the reader's position beyond the request: it is used for the distance of organizations and never stored.

## Rejected alternatives

1. **A normalised shadow column** (lower-cased, accent-stripped, kept up to date by the application) on organizations, users and dogs: works without any extension, but adds three columns, a backfill, and a way for the data to drift when a write forgets to update it.
2. **Normalising in the application** (fetch candidates, compare in memory): the limit could not be applied in the database, and the ranking by friends and mutual friends would need the whole candidate set.
3. **A schema-qualified call** (`extensions.unaccent(...)`, `public.unaccent(...)`): ties the code to one hosting layout and breaks everywhere else, including the test database.
4. **Full-text search (`tsvector`)**: matches words, not « contained in the name », and stems in one language only.
