# ADR 0001 — Record architecture decisions in ADRs

- **Status:** Accepted
- **Date:** 18/11/2026

## Context

The project is developed by one person, in their free time, with the help of an assistant. Between two work sessions, the reasons for a technical choice are quickly lost.

## Decision

Each structuring technical decision is written in a short, numbered and dated file in the `docs/adr/` folder.

## Consequences

- A decision can be found without reading the whole history of the repository.
- Recommendations that are not yet validated stay visible, with the status "Proposed".
- A new file must be written each time we change our mind, instead of editing the old one.

## Rejected alternatives

- **Keep everything in the scope document.** It would mix product and technical content, and would become too long.
- **Write nothing.** The choices would be discussed again each time the project is picked up.
