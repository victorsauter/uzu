# ADR 0070 — Sheets: `@gorhom/bottom-sheet` is kept, with one shared shape

- **Status:** Accepted
- **Date:** 05/12/2026
- **Note:** this is the comparison the migration plan asks for (phase F, line F2, charter 4.20): the system form sheet with detents against `@gorhom/bottom-sheet` for the « Créer » sheet and the filters sheet.
- **Refines:** [ADR 0066](0066-ui-charter.md) (sheets: top radius 28, drag handle, opaque on Android).

## Context

The app has three bottom sheets, all `@gorhom/bottom-sheet` (Reanimated, Gesture Handler): the « Créer » sheet (`CreateMenu`), the map filters sheet (`FiltersSheet`) and the map panel (`PanelLayout`, three snap positions over a live map). The charter asks for a top radius of 28, a 32 × 4 drag handle and an opaque `surface` (3.7, 4.20), and says phase F compares the system form sheet with detents against the current component.

The system option is Expo Router's `presentation: 'formSheet'` (`react-native-screens`), with `sheetAllowedDetents`, `sheetGrabberVisible`, `sheetCornerRadius` and `sheetLargestUndimmedDetentIndex` (Expo SDK 58 documentation, « Modals », « Form sheet presentation »).

## Decision

**Keep `@gorhom/bottom-sheet` for the three sheets. Do not change library.** The three sheets now share one shape (`SheetChrome.tsx`: `SheetBackground`, `SheetHandle`, `SheetBackdrop`, and the `sheetChrome` bundle): opaque `surface`, top radius `radii.xl` (28), a handle of `sheet.handleWidth` × `sheet.handleHeight` (32 × 4) in `border` colour, and the dimmed backdrop that closes the sheet. The map panel keeps its own floating material (charter 5.5) and its own grabber, at the same radius.

## Comparison

| | `@gorhom/bottom-sheet` (today) | System form sheet (`formSheet`) |
|---|---|---|
| Nature | A component in the screen that opens it; open state owned by the caller (the round « + », the « Filtres » pill) | A route: needs a file under `src/app`, a `Stack.Screen`, and navigation (`router.push` / `back`) to open and close |
| iOS | Drawn by the app: radius, handle and material are ours | The real UIKit sheet: system material and radius, native drag and detents (Liquid Glass look on iOS 26 and later). Closest to the platform |
| Android | Drawn by the app, identical to iOS | The platform bottom sheet; no native header and no nested stack inside (title and actions must be part of the content); at most 3 detents; the grabber option is iOS only; `unstable_sheetFooter` is experimental |
| Sizing | Dynamic sizing to the content up to 90 % of the screen | `fitToContents` needs explicit content sizes (no `flex: 1`); numeric detents allow `flex: 1` on iOS since SDK 55 |
| Corner radius | Any value (28 from the token) | `sheetCornerRadius` (a number), but the system may draw its own on a given OS version |
| Keyboard, inputs, lists | Own inputs and lists that cooperate with the drag (`BottomSheetTextInput`, `BottomSheetFlatList`); `keyboardBehavior` | Plain React Native inputs and lists; the system handles the keyboard |
| Map panel | Fits: three snap points, the map stays interactive and undimmed, content pinned at the top | Does not fit: a route over the map, no persistent non-modal panel with a live map behind it |
| State and tests | Behaviour tests with a small mock (`jest.setup.ts`); the sheets are tested without navigation | Would be tested through the router, one route per sheet |
| Known problems | Needs a mount-once pattern (a closed sheet does not follow its container on Android edge-to-edge, ADR 0068 era fix) | Routes are anchored: deep links to a sheet route need `unstable_settings.anchor` |

## What was tried, and what was not

- **Seen on both devices, today's component** (iOS 27.2 simulator, Android emulator, light and dark): the « Créer » sheet, the filters sheet and the map panel (half, expanded, low) before and after the shared shape. Captures: `NOTES/captures/F/`.
- **Not tried: the system form sheet.** No throwaway route was built. The comparison above is from the SDK 58 documentation only. Reasons: the map panel cannot move to it anyway, so the app would run two sheet libraries; and the decision rule is « kept unless clearly better », which nothing in the documentation shows for these two sheets.
- **Not verified:** the look of the system sheet on iOS 26 and later (Liquid Glass) and the Android bottom sheet's behaviour with the app's content; both would need a device pass if the question is reopened.

## Consequences

- Simpler: one library, one shape, one test seam; a new sheet takes `sheetChrome` and cannot drift from the charter.
- Harder: on iOS the sheet is drawn, not the system's, so it does not pick up a future system look by itself; the mount-once workaround stays.
- If the system sheet is wanted later for iOS only (for example for the iOS 26 Liquid Glass look), it needs a new ADR and a per-platform split; it is not ruled out, only not shown to be clearly better.

## Rejected alternatives

1. **Switch the « Créer » and filters sheets to `formSheet`.** Not clearly better: gains the system look on iOS, loses the same-on-both-platforms content layer, forces routes for two sheets that are plain components, and still leaves the map panel on gorhom.
2. **Switch everything, the panel included.** Not possible: `formSheet` is a modal route, not a panel over a live map.
3. **`@expo/ui` `BottomSheet`.** Not evaluated here (a new dependency; the plan forbids adding one in this line).
