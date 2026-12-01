# ADR 0011 — API code conventions: features, errors, OpenAPI and tests

- **Status:** Accepted
- **Date:** 18/11/2026
- **Note:** accepted by the orchestrator, by delegation, to start development; to be confirmed.

## Context

Batch 1 lays the foundation that batches 2 to 4 will copy, written by other agents. ADR 0004 sets the organization by feature; ADR 0007 makes the OpenAPI description part of the contract with the mobile app. The rules must be simple enough to be followed without rereading all the code.

## Decision

- **Features.** One folder per domain under `src/Dogo.Api/Features/`: entity and its EF configuration, `XxxEndpoints.MapXxxEndpoints()` called from `Program.cs`, requests and responses as `record`, rules. Handlers use `DogoDbContext` directly; a feature service (`SessionService`) only if the logic is shared. No generic layer, no AutoMapper, no MediatR.
- **Cross-cutting.** `Infrastructure/` for persistence, authentication and storage; `Common/` for errors, validation and OpenAPI.
- **Errors.** All in problem details format (RFC 9457) with a stable `code` extension `{domaine}.{raison}`, built by `Problems` with a constant from `ErrorCodes`. Framework errors (validation, 401, 404, exception) get a default code. Validation by DataAnnotations attributes (built-in validation of .NET 10), error keys in camelCase.
- **Data.** Version 7 GUIDs created by the code, `CreatedAt` set at save time (`IHasCreatedAt`), table and column names in snake_case, enumerations stored as text. Versioned EF migrations, applied at startup in Development only.
- **OpenAPI.** Generated at build time into `api/openapi.json` (version 3.1) and versioned. Each endpoint declares `WithName` (operationId in camelCase), one tag per feature, a summary and all its responses (`Produces…`); the 401 codes are declared on the authenticated group.
- **Tests.** Integration tests with `WebApplicationFactory` against a real PostGIS database started by Testcontainers: one container for the whole suite, tables emptied before each test, tests run serially. External dependencies (identity providers, later notifications and e-mails) are replaced by fakes.

## Consequences

- Adding a feature touches its folder, `Program.cs`, `ErrorCodes`, a migration and `openapi.json`.
- The TypeScript client gets exact types (required fields, nullables, enumerations as strings, error responses).
- The tests are slow on first run (image download, amd64 emulation on Apple silicon) but verify the real SQL; running them serially stays fast (about a hundred tests in ten seconds).

## Rejected alternatives

- **In-memory or SQLite database for tests.** Verifies neither PostGIS nor the behavior of PostgreSQL.
- **One database per test class.** Would allow parallelism, at the cost of one migration per class; useless at this volume.
- **FluentValidation.** One more dependency while the built-in validation of .NET 10 covers the need and feeds the OpenAPI description.
- **Hand-written OpenAPI description.** Drifts from the code.
