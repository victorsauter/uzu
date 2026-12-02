# ADR 0060 — The map refreshes by itself

- **Status:** Accepted
- **Date:** 02/12/2026
- **Note:** decision made by the product owner after trying the panel on a phone: the count row and its refresh button took about 48 pt of a panel whose low position is already tight.
- **Refines:** [ADR 0028](0028-walks-map-and-sliding-panel.md) (the Panel view: "another way to refresh is needed" is answered by automatic refreshes). [ADR 0008](0008-notifications-without-real-time.md) is not changed: this is a periodic read, not real time.

## Context

In the Panel view of the « Carte » tab, ADR 0028 removed pull-to-refresh (at the high position it captured the downward drag that lowers the panel) and the panel got a row under the chips: the count (« 3 balades dans cette zone »), a chevron that moves the panel, and a « Actualiser les balades » button. That row costs about 48 pt, in a panel whose low position shows only the search field and the chips, and the button is rarely needed: the search already follows the map, a filter change and the return to the tab.

What was still missing for a button to be useless is a refresh while the person simply looks at the map: a walk created or filled nearby does not appear until they move the map. Real time (ADR 0008) is out of scope.

## Decision

The map searches (`GET /walks` and `GET /places`) refresh by themselves: when the map moves, when a filter changes, when the tab is shown again after 30 seconds or more, and **silently every 60 seconds while the tab is shown** (paused while another screen has the focus, and by React Query while the app is in the background). The panel has no refresh button and no count row: the count stays as a discreet caption in the band under the chips, and the grabber is the accessible button that moves the panel. Pull-to-refresh stays in the « Liste » view.

## Consequences

- The panel's header is about 48 pt shorter: the low position and the list gain that room. The count is a short caption (« 12 résultats », « 3 balades », « 100+ balades »), no longer a button.
- A refresh of the same query is silent: no « Recherche… » pill (only a query with new parameters shows it), no spinner; the list is not rebuilt when nothing changed, so there is no scroll jump. The return to the tab is silent too.
- About two more requests per minute (walks and places) per person looking at the map, from the 60-second interval. The existing 30-second retry after a failed refresh over older data still takes priority, and the « Impossible d'actualiser » notice keeps its own « Réessayer ».
- Someone who wants to refresh right now moves the map a little, or switches tab and comes back (after 30 seconds). The « Liste » view keeps pull-to-refresh for that.
- The interval is one constant (`MAP_AUTO_REFRESH_MS`) passed by `useMapContent` only while the screen is focused.

## Rejected alternatives

- **Keeping the refresh button** (and the count row): the 48 pt are the problem, and a button nobody needs most of the time is noise.
- **No periodic refresh** (button removed, nothing else): the map would show old walks for as long as the person does not touch it.
- **Real time** (push or a socket for walks nearby): ADR 0008 chose against real time for the app; a one-minute read is enough for a map of walks planned hours or days ahead.
