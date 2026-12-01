# ADR 0002 — Develop the application in the `dogo` repository

- **Status:** Accepted
- **Date:** 18/11/2026
- **Refined by:** [ADR 0041](0041-nom-de-l-application-uzu.md): the product is now called Uzu; the repository keeps the name `dogo`.
- **Partly superseded by:** [ADR 0045](0045-renommage-du-code-en-uzu.md): the repository, the folders, the code and the namespaces are also called Uzu.
- **Refined by:** the proposed layout (`api/`, `mobile/`, `docs/`) has been in place since 18/11/2026.

## Context

A first development exists in the `DogoMeet` repository: a .NET API with users, dogs and walks. The name chosen for the application is dogo, which is easier to remember.

## Decision

The application is developed in the `dogo` repository. The `DogoMeet` repository is kept as it is, without modification or move.

The API, the mobile application and the documentation share this repository, in the `api/`, `mobile/` and `docs/` folders. This layout is a proposal, detailed in the plan.

## Consequences

- The name of the repository, the name of the application and the name in the stores are aligned.
- A change that touches both the API and the mobile app fits in a single pull request.
- The CI must tell the two parts apart so as not to rebuild everything each time.
- What is taken over from `DogoMeet` is decided case by case; see ADR 0004.

## Rejected alternatives

- **Keep working in `DogoMeet`.** The repository would keep the old name, and its existing code must stay intact.
- **One repository per part (API, mobile).** More coordination for a single person, with no benefit at this size.
