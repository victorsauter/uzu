# ADR 0004 — API in .NET 10, code organized by feature

- **Status:** Accepted
- **Date:** 18/11/2026

## Context

The first development, in `DogoMeet`, is a .NET API using minimal API with EF Core. It relies on a generic layer: the same endpoints, the same service and the same data access serve all entities.

The V1 scope adds rules that are not simple reads and writes: registering for a walk according to capacity and size, approving a request, blocking a person, reserving a walk for the members of an organization.

## Decision

The API stays in .NET, version 10, using minimal API.

The code is organized by feature: one folder per domain (accounts, dogs, walks, registrations, organizations, reports), each with its endpoints, its rules and its tests.

## Consequences

- The stack stays the one from `DogoMeet`; only the organization of the code changes.
- A business rule is read and tested in a single place.
- More code to write per entity than in a generic layer.

## Rejected alternatives

- **Reuse the generic CRUD from `DogoMeet`.** Already written, and very little code per entity. However, the registration, approval and blocking rules would have to live outside the generic layer, which would make two styles coexist. Option rejected on 18/11/2026.
- **Change the server-side language.** No gain, and the experience gained in .NET would be lost.
