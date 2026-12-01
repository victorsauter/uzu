# ADR 0005 — PostgreSQL and PostGIS for the data

- **Status:** Accepted
- **Date:** 18/11/2026
- **Note:** accepted by the orchestrator, by delegation, to start development; to be confirmed.

## Context

The central function of the application is to find the walks near a point, on a map and in a list. `DogoMeet` used SQLite, with no geographic data.

## Decision

The data is stored in PostgreSQL, with the PostGIS extension for meeting points and proximity search. The schema evolves through EF Core migrations.

## Consequences

- The "walks around me" search is done in the database, with a geographic index.
- Local development needs a PostgreSQL database, started with Docker Compose.
- The chosen hosting must offer PostGIS.

## Rejected alternatives

- **SQLite.** The simplest to run, but a single-file database suits a hosted API poorly, and geographic search needs a separate extension.
- **Latitude and longitude in plain columns.** Enough for a single city. Rejected because PostGIS costs little to install from the start and avoids a migration later.
