# ADR 0028 — Walks tab: two views to choose from, sliding panel by default

- **Status:** Accepted
- **Date:** 18/11/2026
- **Note:** decision made by the product owner after trying two prototypes on the simulator and on an iPhone. Both views were delivered by pull requests #15 and #16; still to do: testing on Android, listening with a screen reader and testing with real users. See the [plan](../plan-walks-panel.md). The choice of a single view is postponed until after the tests with real users.
- **Refined by:** [ADR 0054](0054-unified-map-and-typed-organizations.md) (the tab becomes the map of everything, both views kept) and [ADR 0055](0055-five-tab-navigation.md) (renamed « Carte »), and [ADR 0060](0060-map-refreshes-by-itself.md) (the map refreshes by itself: no refresh button and no count row in the panel).

## Context

The Walks tab stacks a map, over a good third of the screen, and the list of walks in the visible area. The map is pleasant, but it takes this space permanently: there is room to display only one and a half walks.

Two replacement views were prototyped and tried side by side, with the demo data around Seppois-le-Haut:

- **Panel**: the map in full screen, the list in a sliding panel with three heights.
- **List**: the list in full screen, a "Carte" ("Map") button that opens the map in full screen.

The app also targets Android and people who are not at ease with a phone. It is not yet known which of the two views suits them best.

## Decision

The app stays on Expo, with a single code base for iPhone and Android, and keeps both views.

- The **Panel** view is the default. It shows the map and the list together from the start.
- The **List** view stays available. The choice is made in the profile settings, under a simple label ("Affichage des balades", "Walks display"), and it is remembered on the device.
- The current layout, map and list stacked, is removed.
- In the Panel view, the panel header is a real button whose text announces the action: no gesture is required.
- The final rule (a single view, or a different default view depending on the audience) will be set after the tests with users.

## Consequences

- No irreversible decision is made before seeing people use the app.
- Two views are to be maintained. They share the search, the filters, the cards and the map; what is specific to each fits in two files of about 280 lines. The real cost is elsewhere: every change to the Walks tab is checked twice, on iPhone and on Android.
- The app depends on a panel library (`@gorhom/bottom-sheet`) and, directly, on `react-native-gesture-handler` and `react-native-reanimated`. Their compatibility must be rechecked at each Expo version upgrade.
- In the Panel view, the "pull to refresh" gesture disappears: in the high position, it prevented the panel from going back down. Another way to refresh is needed.
- Two people can have two different home screens, which makes explaining in a group a bit harder.
- The behavior on Android has never been observed.

## Rejected alternatives

- **Rewrite the iPhone app in Swift, with a simpler Android version.** The native iOS panel would be smoother, but each screen would have to be written, tested and published twice, by a single person. The same result, a different view depending on the device or on each person's taste, is obtained in the current code. To reconsider after the pilot if the rendering becomes the limit.
- **A single view right now.** Panel only: preferred by the product owner, more natural and more current. List only: recommended by the orchestrator and the subagent, more obvious. Deciding without users would be a gamble.
- **A view imposed per platform** (panel on iPhone, list on Android). Relies on an unverified assumption about the audience of each platform.
- **Two tabs, List and Map.** One more menu slot for two views of the same content.
