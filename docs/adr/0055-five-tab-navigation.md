# ADR 0055 — Five-tab navigation

- **Status:** Proposed
- **Date:** 01/12/2026
- **Note:** five tabs (Carte, Fil, Agenda, Discussions, Profil) are a decision of the project owner ([V2 scope](../scope-v2.md)).
- **Refined by:** [ADR 0058](0058-tab-bar-with-central-create-button.md) (four tabs and a centre « + »; the Agenda becomes a screen pushed above the tabs, `mine` becomes `/agenda`).
- **Refines:** [ADR 0026](0026-screen-declaration-order.md) (new tab files, still declared in Expo Router's sort order) and [ADR 0028](0028-walks-map-and-sliding-panel.md) (the « Balades » tab becomes « Carte »).

## Context

V1 has three tabs, in `mobile/src/app/(app)/(tabs)/`: `index` (« Balades »), `mine` (« Mes balades ») and `profile` (« Profil »). Expo Router 58 sorts routes in its own way (`index` and groups first, then static routes by name length, then dynamic routes alphabetically); `Tabs.Screen` must be declared in that order, otherwise the navigator reports an unhandled `ROUTE_NAMES_CHANGED` action at start-up (ADR 0026). For tabs, the declared order is also the displayed order: that is why « Mes balades » became `mine`. `src/__tests__/navigation-order.test.ts` compares the declared order with the computed one.

V2 wants five tabs from the first public release, so that nobody has to relearn the navigation a few weeks later ([V2 scope](../scope-v2.md)): **Carte**, **Fil**, **Agenda** (my walks and my cares), **Discussions**, **Profil**. The new Fil tab collides with the V1 wording « Fil de la balade ».

## Decision

1. **Files and order.** `index` (« Carte »), `feed` (« Fil »), `mine` (« Agenda »), `inbox` (« Discussions »), `profile` (« Profil »). By Expo Router's rule: `index` first, then by length `feed` and `mine` (4 letters), `inbox` (5), `profile` (7). The displayed order is the wanted one, provided `feed` comes before `mine`.
2. **Tie between `feed` and `mine`.** How Expo Router breaks a tie between two names of the same length is not verified. `navigation-order.test.ts` decides when the Fil tab is added (task 48). If the tie does not give `feed` before `mine`, fallback without any tie: `feed` (4), `agenda` (6), `messages` (8), `my-profile` (10), updating the links to `/mine` and `/profile` (notification routing, profile entries) in the same change.
3. **Existing files kept.** `index` stays the first tab and becomes the map of everything (ADR 0054); `mine` becomes Agenda (segments « Balades » and « Gardes », upcoming and past); `profile` does not change. Internal addresses `/`, `/mine` and `/profile` stay valid.
4. **Tab by tab.** Each lot leaves a usable app: Fil in lot 3 (« Balades », « Fil », « Mes balades », « Profil »), Agenda in lot 4 (renaming of `mine`), Discussions in lot 5 (`inbox`, with the unread badge, ADR 0052), Carte in lot 6 (renaming of `index`, `tabs.discover` becomes « Carte »).
5. **Icons.** One icon per tab in `src/components/Icon.tsx` (map, feed, calendar, conversations, person); the labels live in `t.tabs` (`src/strings/fr.ts`).
6. **Wording.** « Fil de la balade » becomes « Discussion de la balade » everywhere in the app, so that it is not confused with the Fil tab.
7. **Every new route** under `mobile/src/app/` is declared in Expo Router's sort order and checked by the same test (common rule of the [V2 plan](../plan-v2.md)).

## Consequences

- **No API change.** Only the mobile app's navigation changes.
- **Notification routing.** `message_posted` carries `uzu://conversations/{id}` for every conversation. For a walk conversation, this route redirects to the existing screen `walks/[id]/messages`; direct and care conversations open in the inbox tab (ADR 0052).
- **Empty states.** The five tabs need an empty state that does not push a member without a dog to create one (task 63).
- **Fallback cost.** If the fallback is needed, `mine` and `profile` are renamed: every link to `/mine` or `/profile` must be updated in the same change, and the test fails otherwise.
- **Account deletion, suspension, blocking, notifications.** No effect of their own.
- **Refined ADRs.** ADR 0026: five tab files, same rule and same test. ADR 0028: the tab keeps its two views under the name « Carte ».

## Open questions

- **Expo Router tie-break between `feed` and `mine`.** Settled by the test at task 48; fallback described in point 2.

## Rejected alternatives

- **Rename all tabs now to avoid any tie** (`feed`, `agenda`, `messages`, `my-profile`). Breaks the links to `/mine` and `/profile` without proof that it is needed; kept as the fallback.
- **Four tabs, with discussions inside Profile.** Hides the place where groups talk, while keeping groups in Uzu is a V2 goal (retention).
- **Separate Map and Walks tabs.** One more slot for two views of the same content (ADR 0028).
- **Keeping « Fil de la balade ».** Two different things called « Fil » on the same screen.
- **Not declaring the screens.** Titles and options would be declared in each screen (ADR 0026).
