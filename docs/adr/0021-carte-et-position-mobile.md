# ADR 0021 — Map and location in the mobile application

- **Status:** Accepted
- **Date:** 18/11/2026
- **Note:** accepted by the orchestrator, by delegation, to start development; to be confirmed.
- **Refined by:** [ADR 0039](0039-profils-de-build-eas.md): the Android Google Maps key goes through the plugin option and the EAS environment variables.
- **Refined by:** [ADR 0047](0047-approximate-area-for-individuals.md) (a server-rounded home area is stored) and [ADR 0054](0054-unified-map-and-typed-organizations.md) (map of everything, circles for individuals).

## Context

Tasks 16 to 18 ask for a map of nearby walks, a small map of the meeting point on the walk page, and the choice of a point on the map at creation (specification §7: no address search). The application must stay usable in Expo Go and the iOS simulator. The Expo documentation (SDK 58) offers two libraries: `react-native-maps`, included in Expo Go, and `expo-maps`, whose setup goes through a development build.

## Decision

- The maps use `react-native-maps` (the version recommended by Expo for SDK 58), with the default provider: Apple Maps on iOS, Google Maps on Android.
- The location comes from `expo-location`, "while in use" authorization only, requested when the "Balades" tab and the walk form are opened (`src/lib/location.ts`). A refusal or a missing position centers the map on a default center (`DEFAULT_CENTER`: Seppois-le-Haut, adjustable with `EXPO_PUBLIC_DEFAULT_LATITUDE` and `EXPO_PUBLIC_DEFAULT_LONGITUDE`) with an explanatory sentence; the screen is never blocked.
- The search follows the visible area: center of the region and a radius covering the region (half-diagonal, capped at the 100 km of the API), with a 400 ms delay after the last move and the previous results kept during loading.

## Consequences

- Everything works in Expo Go on iOS without a key or configuration.
- A published Android version (EAS) will need a Google Maps key (`android.config.googleMaps.apiKey` in `app.config.ts`), with no code change; Expo Go Android uses its own key.
- The tests mock `react-native-maps` and `expo-location` (`jest.setup.ts`): a map there is a view that forwards `regionChangeComplete` and `press`.
- Map screens only know `MapRegion` (`src/lib/geo.ts`): changing library would only touch `WalksMap`, `MeetingPointPicker` and the walk page.

## Rejected alternatives

- **`expo-maps`.** A newer Expo library, but its documentation points to a development build for configuration, which would break use in Expo Go.
- **Google Maps on iOS too.** Needs a key right now for an equivalent rendering.
- **List only, no map.** Contrary to the scope (map of nearby walks).
