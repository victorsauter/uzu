# ADR 0034 — Screen robustness: cumulative thread cache, writes without waiting, navigation conditional on focus

- **Status:** Proposed
- **Date:** 18/11/2026
- **Note:** decided by the mobile agent of the "screen robustness" batch, by delegation; to be confirmed.

## Context

A review of the screens found flaws that only show up in real conditions (slow network, going back, permission refusal) and that the tests did not cover:

- on a thread of more than 50 messages, the last page read by polling slid, and the messages at the junction with the older pages disappeared;
- the mutations waited for the end of the reload of the lists they made stale: on a weak network, "Créer" ("Create") kept spinning although the walk already existed, and the person created it again;
- going back during a save popped one screen too many when the response arrived;
- a walk could be published on the default center of the map, without the pin having been touched.

## Decision

- **The message thread is a cumulative cache.** The key `['walks', id, 'messages']` keeps all the messages received. Each read of the last page is merged (deduplicated by identifier, sorted by date) with what the cache contains at the time of the response, not at the time the request was sent. If more than one page arrived between two reads, the intermediate pages are read again until they join what we had. `hasMore` stays that of the oldest end. Sending a message cancels the reads in progress before writing to the cache.
- **A successful write returns without waiting for the reload.** `walksChanged`, `organizationsChanged` and `invalidateDogs` launch the invalidations without awaiting them. They also cover what a walk displays about others (names and photos, dogs, organization name, upcoming walks of an organization).
- **After an `await`, a screen is left only if it still has focus.** The `useFocusedRouter` hook (`src/lib/hooks.ts`) gives `back()` and `replace()` that do nothing when the screen is no longer the person's. The save happened in every case; only the navigation is skipped. It is used by all the creation and edit forms.
- **A new walk requires a deliberately placed marker.** The map starts on the user's position (or on a default center, with a warning), but validation refuses as long as the person has not touched the map or moved the marker. When editing a walk, the saved point counts as placed.
- **Notification preferences are saved one after the other** (mutation `scope`), each request carrying the cache values at the time of its turn.

## Consequences

- The thread no longer loses messages and stays correct after a send, an invalidation or a return to the screen, at the price of a cache that grows with the session (the cache is emptied at sign-out).
- After a write, a screen can briefly show the old state of a list before its reload (a removed row stays visible until the response); a second tap on the same action then returns an API error, displayed like the others.
- Creating a walk takes one more gesture on the map, including when the position is known: the marker is never placed at the organizer's location by default.
- Any new screen that navigates after an `await` uses `useFocusedRouter`.

## Rejected alternatives

- **`useInfiniteQuery` for the thread.** It rereads all the pages at each reload, and its junction between the last page and the older ones suffers from the same sliding.
- **Prevent going back during the send** (`beforeRemove`). Traps the person on a slow network; not navigating is simpler and does not hold them back.
- **Keep waiting for the invalidations and add a timeout.** Does not fix the duplicate, only its frequency.
- **Count the marker as placed when the position is known.** Would publish the organizer's address if they create the walk at home without touching the map.
