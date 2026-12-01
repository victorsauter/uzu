# ADR 0007 — Mobile client generated from the OpenAPI description

- **Status:** Accepted
- **Date:** 18/11/2026
- **Note:** accepted by the orchestrator, by delegation, to start development; to be confirmed.
- **Refined by:** [ADR 0013](0013-api-client-and-data-cache.md): the tool that generates the client is chosen.

## Context

The API is in C# and the mobile application in TypeScript. The models cannot be shared directly, and copying them by hand ends up making them diverge.

## Decision

The API publishes an OpenAPI description. The TypeScript client of the mobile application, with its types, is generated from this description. The generation tool is to be chosen in lot 1.

## Consequences

- An API change that breaks the mobile app shows up in the type check, in the CI.
- The generated client is regenerated each time the API changes.
- The OpenAPI description must stay accurate: it becomes part of the contract.

## Rejected alternatives

- **Write the client by hand.** Simple at first, but each omission becomes a runtime error.
- **Share code between server and mobile.** Not possible between C# and TypeScript.
