# ADR 0058 — Tab bar with a central create button

- **Status:** Accepted
- **Date:** 02/12/2026
- **Note:** the navigation modelled on Instagram (four tabs, a raised « + », the Agenda behind a calendar icon) is a decision of the project owner.
- **Refines:** [ADR 0055](0055-five-tab-navigation.md) (the tab list: four tabs instead of five) and [ADR 0026](0026-screen-declaration-order.md) (same rule, fewer tab files).
- **Partly superseded by:** [ADR 0066](0066-ui-charter.md) (position of the create button: at the right of the tab bar, apart from it, on both platforms).
- **Partly superseded by:** [ADR 0068](0068-one-app-drawn-tab-bar.md) (implementation, decision 2: one bar drawn by the app on both platforms; the stock `BottomTabBar` is no longer rendered).

## Context

ADR 0055 set five tabs: Carte, Fil, Agenda, Discussions, Profil. Creating things was scattered: a « + » in the header of the map, « + Souvenir » on Fil, « Demander une garde » in the Agenda, « Ajouter un chien » on the profile. The Agenda is useful but less often opened than the other tabs, and a member who wants to create something has to know which tab holds the button.

## Decision

1. **Four tabs and a centre button**, in this order: Carte (`index`), Fil (`feed`), « + », Discussions (`inbox`), Profil (`profile`). The « + » is a raised round button filled with the primary colour, named « Créer », 56 pt wide. It is **not a route**: pressing it opens the « Créer » sheet over the current tab and the active tab does not change.
2. **Implementation.** `Tabs` from `expo-router/js-tabs` gets a custom `tabBar` (`CentreTabBar`) that renders the stock `BottomTabBar`, so the labels, icons, unread badge and accessibility labels of the tabs stay those of the library. The layout leaves a hole between Fil and Discussions with `tabBarItemStyle` (`marginRight` on Fil, `marginLeft` on Discussions, half of `CREATE_GAP` each): the hole is symmetrical, so the button stays at the exact centre whatever the screen width, and the four tabs share the rest equally. The button is drawn over the hole, rising 16 pt above the bar; its wrapper reaches up to the button's top (negative margin, `box-none`) so the whole button lies inside its parent, which Android requires for touches. The layout owns the sheet's state and renders `CreateMenu` around `<Tabs>`, so the sheet covers the whole screen.
3. **The « Créer » sheet** (`CreateMenu`, a `@gorhom/bottom-sheet` like the filters sheet): « Proposer une balade », « Demander une garde » (only for someone who owns or co-owns a dog), « Publier un souvenir », « Ajouter un chien », « Créer une fiche ». The action of the tab the member is on comes first (Fil: souvenir, Profil: dog; Carte and Discussions keep the default order), by a pure function (`createActionsFor`). A row closes the sheet, then navigates; swipe down, backdrop and the Android back button close it.
4. **The Agenda leaves the bar.** `mine` becomes the stack screen `src/app/(app)/agenda.tsx` (title and back button from the stack header), declared right after `(tabs)`: with `report`, it is one of the 6-letter routes, and ties keep the alphabetical order of the files (`agenda` before `report`). A calendar button at the top right of every tab opens it (`AgendaButton`; floating on the map and on the profile cover). A dot says a walk or a care starts within the next 24 hours (`startsWithin24Hours`), read from the Agenda's own queries.
5. **Order rule (ADR 0026).** The tab files are `index`, `feed`, `inbox`, `profile`, declared in that order, which is Expo Router's sort order (static routes by name length). `navigation-order.test.ts` checks it, and that `agenda` follows `(tabs)` in the `(app)` layout.

## Consequences

- The « + » of the map header is removed; the other entry points (Agenda, profile, dog page, empty states) stay.
- Every route that pointed at `/mine` now points at `/agenda`; no deep link or notification used it.
- Accessibility labels of the tabs read « n of 4 ».
- Nothing was verified on a device: the raised button over the bar, its shadow and its touch area on Android, and the bar at 320 pt width and with large text must be looked at on a simulator.

## Rejected alternatives

- **A fifth route for the « + » (a placeholder tab).** A route that is never shown, whose press has to be intercepted; it also breaks the tab count and the sort-order test.
- **A floating button over the content instead of the bar.** Hides content on every screen and does not read as a tab-bar action.
- **A fully custom tab bar.** Re-implements badges, labels and accessibility that the stock bar already gives.
- **Keeping the Agenda as a tab.** Five slots, one of them rarely used, and no room for the centre button.
