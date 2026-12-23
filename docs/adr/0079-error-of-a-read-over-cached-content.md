# ADR 0079 — When a failed read replaces cached content

- **Status:** Proposed
- **Date:** 23/12/2026
- **Note:** follows DEV-226. The rule was chosen during the correction, without the project owner: it waits for their acceptance.
- **Refines:** [ADR 0063](0063-persisted-query-cache-on-the-device.md) (what a screen does with cached content when its refresh fails).

## Context

Many screens showed their error state on `query.isError`. In TanStack Query this is also true when a background read fails while data is cached. The error then replaced the content, and what the person had typed or chosen was lost, typically right after a refused save: a 404 or 409 makes the data stale ([ADR 0040](0040-guarded-navigation-and-refresh-after-refusal.md)) and the new read can fail.

Keeping the content after every failure is not acceptable either. A read can be refused because the thing was deleted, because a block hides it, or because it is closed to me. The library keeps the old data in that case, and remembers only the latest error: a 429 after a 404 would bring the content back. So would a local write, since `setQueryData` clears the error of the query.

## Decision

**Refused for good** means a 4xx other than 408 and 429 (`isDefinitiveError`). Every other failure (429, 408, network, 5xx) is passing: it says nothing about access.

1. **A form** shows the error state when its data was never read. A form about one thing also shows it when the thing was already refused for good at its opening, or is refused by the read that opening it starts. After that the form stays, with what was typed, and the next save says why it is refused.
2. **A page on which something is written or chosen in place** keeps its content after a passing failure. After a refusal for good it shows the error state until the thing is received again.
3. **A refusal for good stays the error of its query** until the data is received again, by a read or by a write whose answer is the thing itself. The query cache of the app puts it back when a later read fails for a passing reason. A write that proves nothing about access (an optimistic write, its rollback, the friendship shown on a profile) changes the data and leaves the refusal.

The code is in `mobile/src/api/refusals.ts`.

## Consequences

- A page needs only its own query to decide, and it keeps the reason of the refusal: a thread closed to me still says so after a 429, instead of « Réessayer ».
- The refusal is kept in memory only: a query in error is left out of the next save of the cache (within about a second), so after a restart the page is read again. Until that read ends, a page opened from a list may still show what the saved lists hold (its row), and a discussion its saved messages, as ADR 0063 already accepts. With no network, that lasts until the network is back.
- **If the app has not yet learned of a block or a deletion, the old content stays for as long as reads fail for a passing reason.** Before, the first failed read hid it. ADR 0063 already accepts that cached content outlives a block until a refresh ends.
- **Known gap:** ADR 0063 asks for a sign that a refresh failed. The pages of rule 2 have none after a passing failure, their only sign was the error state. A notice needs a text and a mock-up accepted by the owner.
- What is typed while the opening read of a form is still under way is lost if that read is refused for good. The save could only have been refused.
- A form opened with no network counts as open at once, since its read waits for the network: what is typed offline stays if that read is later refused, and the next save says why.
- A write that does not prove access must not use `setQueryData` on such a query, but `writeOptimistically` or `setDataKeepingRefusal`. Nothing enforces it.
- `form-gates.test.tsx` and `page-gates.test.tsx` hold one table each: a new form or page is added to it.
- Sections 5.1 (page) and 5.2, point 6 (form) of the UI charter carry rules 1 and 2.

## Rejected alternatives

- **Drop the cached data when it is refused for good.** The gates would be simpler and nothing refused would stay in memory. But a form shares its query with the page under it, and would lose what was typed when its thing goes. Possible later, once each form keeps its own copy of what it was opened with.
- **Remember the refusal next to the data object.** This was the first version. An optimistic write and its rollback build other objects, and a write of the same object counts as data just received: in both cases the refusal was lost and the content came back.
- **Remember the refusal by query and look it up in each page.** Same result, but every page would need the key of its query as well as its result.
- **Keep the error state after any failure.** This is the defect being corrected.
