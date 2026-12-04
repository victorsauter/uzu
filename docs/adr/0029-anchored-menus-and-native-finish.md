# ADR 0029 — Filters as anchored menu pills, native iOS menu through `@expo/ui`, materials and haptic feedback

- **Status:** Accepted
- **Date:** 18/11/2026
- **Refined by:** [ADR 0066](0066-ui-charter.md) (UI charter: materials and haptics become part of the charter).

## Context

The filters of the Walks tab opened in a modal sheet that rose from the bottom of the screen, on a greyed background, from a button at the top. The product owner finds this movement counter-intuitive and the whole thing not very "native": they expect an app that looks like an iOS app written in Swift (what you touch opens where you touch it, without a veil, with springs and haptic feedback). The app must keep running in Expo Go, without a development build.

## Decision

Each filter becomes a pill that opens a menu under itself. On iOS, this menu is the real system menu (SwiftUI `Menu`), provided by `@expo/ui` (`MenuView`, included in Expo Go for SDK 58); on Android, on the web and in the tests, it is an app menu anchored to the pill (`AnchoredMenu`), without a grey veil. `expo-haptics` gives the haptic feedback. Movements, shadows and materials are theme tokens.

On the map, there is no header strip: the map goes up to the top of the screen and only individual controls float over it, each a capsule of the same height (`controlHeight`), the same material and the same shadow: the pills on the left, "Créer" ("Create") on the right (round "+" button, tinted with the primary color), "Ma position" ("My location") on the edge of the panel. The title "Balades" ("Walks") is no longer displayed in the Panel view (the tab says it), a header stays for screen readers.

The whole floating layer (capsules, cards and messages on the map, panel, menus, bars) goes through a single component, `Material`:

- on iOS 26 and later, the **system liquid glass** (`GlassView` from `expo-glass-effect`, included in Expo Go for SDK 58), only if `isLiquidGlassAvailable()` and `isGlassEffectAPIAvailable()` confirm it; tinted with the primary color for the main action and the active filters;
- on an older iOS, the blur from `expo-blur` under a light tint, with a light edge line and a soft shadow;
- on Android and the web, an almost opaque theme background;
- with "Reduce transparency", an opaque background everywhere;
- the bars (under the status bar of the list) stay on the blur, like the iOS bars: glass is reserved for controls.

The panel is on this material at the low and middle positions and becomes opaque as it goes up to the high position, where it carries a long list. The map margin (`mapPadding`) follows the resting position of the panel, so that the "Plans" logo and the legal notice stay just above it; the searched area stays the whole map, so moving the panel triggers no search.

## Consequences

- On iOS, the menu has exactly the appearance and behavior of the system (Liquid Glass, accessibility, closing); it cannot be tested in Jest, where the app menu replaces it (`src/components/nativeMenu.ts` is mocked).
- Two implementations of the menu to keep consistent (same items, same checkmark); the app menu stays the one for Android.
- Four more dependencies, all included in Expo Go: `@expo/ui`, `expo-blur`, `expo-glass-effect`, `expo-haptics`.
- Three renderings of the material to keep consistent (glass, blur, opaque background); only `Material` knows them. Glass does not support a reduced opacity (it stops being displayed): to make it disappear, its style is changed (`hidden`), and nothing that contains it must be faded. A scrolling view that contains it must not clip its content (`overflow: 'visible'`), otherwise its light draws a rectangle.
- Text on glass follows the theme colors (main text, or `onPrimary` on tinted glass); the system adapts the brightness of the glass to the background, which is not verified by a contrast calculation but by eye, in light and dark.
- On Android, Google Maps recenters the camera when the margin changes: the bottom margin there stays that of the middle position of the panel (not verified on a device).
- In Jest, glass is mocked (unavailable by default); its renderings are tested in `Material.test.tsx`.
- Reanimated now also runs in the tests (on its JavaScript implementation, `resolver` of `jest.config.js`).

## Rejected alternatives

- **Keep the sheet and style it better**: the complaint is about the movement (touch at the top, open at the bottom) and the veil, not about the style.
- **App menu everywhere**: feasible, but an imitation stands out next to the system menus; the native menu is available without a development build.
- **Native menu on Android too (Compose `DropdownMenu` from `@expo/ui`)**: possible, but not verifiable here (no Android emulator in the loop); the app menu follows the theme and was verified.
- **`@react-native-menu/menu`**: requires native code absent from Expo Go.
- **Keep a translucent header strip on the map**: judged "crude"; iOS 26 (Plans) places isolated controls on the map.
- **Recompute the searched area according to the panel height**: the counter and the pins would change at every panel movement and every movement would trigger a request; the area stays the whole map.
