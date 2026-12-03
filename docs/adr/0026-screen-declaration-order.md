# ADR 0026 — Screens declared in the Expo Router sort order

- **Status:** Accepted
- **Date:** 18/11/2026
- **Note:** decided by the mobile agent M5, by delegation; to be confirmed.
- **Refined by:** [ADR 0055](0055-five-tab-navigation.md) (five tab files: `index`, `feed`, `mine`, `inbox`, `profile`) and [ADR 0058](0058-tab-bar-with-central-create-button.md) (four tab files, the Agenda becomes a stack screen).

## Context

When launching in development, a red window displayed "The action 'ROUTE_NAMES_CHANGED' with payload … was not handled by any navigator", once for the tabs and once for the `(app)` stack. Expo Router 58 builds the initial state of a navigator with the routes sorted its own way (`index` and groups first, then static routes by name length, then dynamic routes in alphabetical order). When the `Screen`s declared in the layout are in another order, the mounted navigator notices that the route names changed order, queues a `ROUTE_NAMES_CHANGED` action and reports it as not handled. Nothing breaks, but the warning hides the real problems.

## Decision

- The `Stack.Screen` and `Tabs.Screen` of a layout are declared **in the Expo Router sort order**. A comment above the layout reminds of it.
- For the tabs, the declared order is also the displayed order: the "Mes balades" ("My walks") tab goes from `my-walks` to `mine` (4 letters, before `profile`) to stay between "Balades" ("Walks") and "Profil" ("Profile"). The internal address goes from `/my-walks` to `/mine`; no deep link or notification targeted it.
- A test compares, for each layout, the declared order with the sort order computed from the files of `src/app/`; it also fails if a screen is not declared. The test rendering does not reproduce the warning, hence this static check of the rule observed on the simulator.

## Consequences

- Adding a screen requires placing it at the right rank; the test says right away when it is not.
- If a version of Expo Router handles this order change without a warning, the ADR can be replaced.

## Rejected alternatives

- **Do not declare the screens.** Titles and options (modal, hidden header) would be declared in each screen.
- **Reorder the tabs to follow the sort.** Would change the displayed order for a technical reason.
- **Ignore the warning.** A red error at every launch teaches people to stop reading them.
