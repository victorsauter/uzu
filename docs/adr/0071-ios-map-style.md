# ADR 0071 — iOS map style

- **Status:** Proposed
- **Date:** 06/12/2026
- **Note:** draft written for issue #83. The three options were built far enough to be seen on the iOS simulator (iPhone 17, iOS 27.2, Expo Go) on the « Carte » tab and the walk hero, in light and dark. The owner chooses; until then iOS uses option (b).
- **Refines:** [ADR 0021](0021-map-and-mobile-location.md) (Apple Maps on iOS, Google Maps on Android), [ADR 0066](0066-ui-charter.md) (charter 4.23).

## Context

The mock-ups « Carte » draw every map in one quiet warm palette: a sand ground, soft green parks, pale blue water, white roads on a beige casing, small muted names, no point of interest and no road shield, and a green-grey version in dark (charter 4.23, `mapColors`). The app's pins and « Ta position » dot carry the colour.

On Android the maps are Google Maps, which take a style: issue #83 gives every map one `customMapStyle` built from `mapColors` (`theme/mapStyle.ts`), light and dark, and it matches the mock-ups.

On iOS `react-native-maps` (1.29) draws Apple Maps by default. Apple Maps take no custom style: `customMapStyle` is read only by the Google provider. The levers Apple Maps offer are `mapType` (`standard`, `mutedStandard`, …), `showsPointsOfInterests`, `showsBuildings`, `showsCompass`, `showsScale`, `tintColor` and the light or dark interface style.

The app runs in Expo Go during development (SDK 58). Expo Go on iOS is built without the Google Maps SDK: a map with `provider={PROVIDER_GOOGLE}` is a blank placeholder there (`PlaceHolderGoogleMapView`).

A published Android build already needs a Google Maps key (`GOOGLE_MAPS_ANDROID_API_KEY`, ADR 0021).

## Options

### (a) Google Maps on iOS, with the same style as Android

- **What it looks like:** exactly the Android maps, so exactly the mock-ups, light and dark, on both platforms. Seen on the Android emulator; on iOS in Expo Go it is a blank map.
- **What it needs:**
  - a development build or a production build (not Expo Go);
  - a Google Cloud API key with « Maps SDK for iOS » enabled (it can live in the same Google Cloud project as the Android key, restricted to the iOS bundle identifier `com.victorsauter.uzu`);
  - the `react-native-maps` config plugin in `app.config.ts` with `iosGoogleMapsApiKey` (read from an environment variable, never committed), then a native rebuild;
  - `provider={PROVIDER_GOOGLE}` on iOS in `StyledMapView`, with Apple Maps kept in Expo Go so that development still works (one test of the run environment).
- **For:** one look on both platforms, no second design to maintain; the style is already written and tested.
- **Against:** no map in Expo Go on iOS without the fallback; a Google key and its quota on iOS too (billing must be enabled on the Google Cloud project; the current price of « Maps SDK for iOS » loads is to be checked on Google's pricing page before deciding); Google's logo and attribution instead of Apple's; a larger app (the Google Maps SDK); the iOS map feels less native (gestures and labels are Google's).

### (b) Apple Maps, muted, without points of interest (provisional default)

- **What it looks like:** `mapType="mutedStandard"`, with points of interest, buildings, compass and scale hidden. A quiet, pale map close to the mock-ups in light. Remaining differences: Apple's own greens and greys, road shields (« D 463 », « D 10 BIS ») and the Apple « Maps » and « Legal » marks stay; in dark the map is a teal blue-green, not the mock-ups' green-grey `#272B25`.
- **What it needs:** nothing more: no account, no key, no native change. Works in Expo Go.
- **For:** free, native, already in place; follows the theme at run time.
- **Against:** the closest it gets is « muted », not the mock-ups' palette; dark is visibly different from Android.

### (c) Apple Maps for the « Carte » tab, a styled picture for the small maps

- **What it looks like:** the « Carte » tab as in (b); the small maps (feed and coat block strips, walk hero) replaced by a picture drawn in the mock-ups' colours with the pin on it. The small maps then match the mock-ups exactly, light and dark.
- **What it needs:** either a drawn placeholder (seen on the simulator: it does not show the real place, only a generic landscape of roads and a park), or a real picture of the place: `takeSnapshot` of an Apple map (still Apple's colours), or the Google Static Maps API with the same style (needs a key and a request per picture, cached).
- **For:** the small maps, the most seen, look like the mock-ups without a native build.
- **Against:** two kinds of map in the app; a drawn placeholder lies about the place (a walk's map should show where it is, charter principle 6); a real styled picture needs a Google key anyway, like (a); the walk hero would lose panning and zoom.

## Comparison

| | (a) Google on iOS | (b) Apple muted | (c) Apple + pictures |
|---|---|---|---|
| Matches the mock-ups | Yes, everywhere | Close in light, different in dark | Small maps yes, « Carte » as (b) |
| Same look as Android | Yes | No | Partly |
| Works in Expo Go (iOS) | No (Apple fallback needed) | Yes | Yes (placeholder) |
| Account or key | Google Cloud key, Maps SDK for iOS | None | None for a placeholder; Google key for real pictures |
| Native change | Config plugin, rebuild | None | None |
| Shows the real place | Yes | Yes | Only with a real picture |

## Decision

**Recommended (to be confirmed by the owner): (a) in the development and production builds, with (b) as the fallback when the Google provider is not available (Expo Go).** The project already depends on a Google Cloud project for the Android key; enabling « Maps SDK for iOS » on it gives one look on both platforms and the exact mock-ups, and the style is already written and tested. The fallback keeps Expo Go usable.

If the owner prefers no Google key on iOS: **(b)**, as it is in code today, accepting the dark difference. (c) is not recommended: it splits the maps in two and needs a key anyway to show the real place.

## Consequences

- With (a): add the config plugin and the `GOOGLE_MAPS_IOS_API_KEY` variable (example file, README), switch `platformLook` in `StyledMapView.tsx` to the Google provider on iOS outside Expo Go, and verify a development build on a simulator and a phone. Google attribution must stay visible.
- With (b): nothing to change; the charter's iOS line moves from « Default » to « Decided ».
- Either way, the pins, the « Ta position » dot and their stacking are the app's own and identical on both platforms (charter 4.23).

## Rejected alternatives

- **A custom tile overlay (`UrlTile`) on Apple Maps:** needs a tile server or a paid tile provider with the style, and draws over Apple's own labels.
- **Hiding more of Apple Maps:** Apple Maps offer no control of road shields, colours or the dark palette beyond what (b) already sets.
