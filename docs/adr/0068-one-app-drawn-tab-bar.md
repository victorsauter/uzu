# ADR 0068 — One app-drawn tab bar on both platforms

- **Status:** Accepted
- **Date:** 04/12/2026
- **Note:** building one bar drawn by the app on both platforms, with no native tabs, is a decision of the project owner (04/12/2026).
- **Partly supersedes:** [ADR 0058](0058-tab-bar-with-central-create-button.md) (its implementation paragraph, decision 2).
- **Refines:** [ADR 0066](0066-ui-charter.md) (the tab bar of charter 4.18, whose construction it left open).

## Context

The charter (4.18, 9) gives the tab bar one shape on both platforms: a floating capsule with the four tabs and, apart from it at its right, a round create button « + » of 56. How to build it was an open question: one bar drawn by the app everywhere, or the native tabs on iOS (real Liquid Glass, minimise on scroll) and an app-drawn bar on Android, where the native tabs give the Material bar with no slot for a create button. ADR 0058 drew the stock `BottomTabBar` of the library with a raised « + » over a hole in its middle; it cannot draw a capsule, nor put the button outside it.

## Decision

1. **One bar drawn by the app on both platforms** (`mobile/src/components/TabBar.tsx`, renamed from `CentreTabBar.tsx`). `Tabs` from `expo-router/js-tabs` keeps the routes, their order (ADR 0026) and the tab state; its `tabBar` is the app's own component. The stock `BottomTabBar`, which ADR 0058 kept for its labels, badge and accessibility, is no longer rendered: the app draws the tabs, the badge (`CountBadge`) and the accessibility itself.
2. **Shape** (charter 4.18): capsule 64 high, radius 32, padding 4, 16 from the screen sides; the active tab on a `primarySoft` pill with its icon and label in `primary`; the round create button of 56 (`primary`, an `onPrimary` plus, labelled « Créer ») at the right, 10 from the capsule. The measures are the `tabBar` token.
3. **Material:** iOS draws the capsule with `Material` (Liquid Glass on iOS 26 and later, blur before, opaque with « Réduire la transparence »), its glass tinted with `materialTint` as charter 4.18 says (`tint="material"`; in light it equals `glassTint`, in dark it is denser). Android draws an opaque `surface` capsule with a 1 px `border` and the soft floating shadow, no blur.
4. **Place:** the bar floats over the tab screens (absolutely positioned at the bottom of the navigator). Android: 12 above the gesture zone or the three buttons (the bottom inset, edge-to-edge). iOS: on the home indicator's inset, or 12 above the edge on a phone without one. Tab screens scroll under it and keep its height at the end of their content: `useTabBarInset()` (0 outside the tabs) is read by `Screen`, the feed, the inbox, both map views, the map panel's low position and the map search; the bar also reports this height to `BottomTabBarHeightContext`, so `useBottomTabBarHeight()` gives the same value.
5. **Behaviour:** pressing a tab other than the active one gives a selection haptic and navigates (`tabPress` is still emitted and can be prevented); the « + » opens the « Créer » sheet without changing the tab (ADR 0058). The pill slides to the new tab in 140 ms (`motion.durations.fast`); with « Réduire les animations » it does not slide, the active tab draws it at once. The bar steps aside while the keyboard is up and while a sheet rendered inside a tab screen is open (the map filters, `useHideTabBar`), since it is drawn above the screens. A tab screen with a docked `ActionBar` (`Screen`'s `footer`) hides the bar while it is shown: the bottom of a screen holds one bar, and the content pads for the action bar only. While visible, the bar registers its height with `useToastClearance`, so a toast floats above it; once it has stepped aside, it registers nothing.
6. **Accessibility:** a tab list (« Onglets ») of four tabs, each with the role tab, its selected state and its place (« Carte, 1 sur 4 »; Discussions reads its unread count before it). Labels grow with the text up to 130 % and may shrink a little to fit; where the four labels do not fit (a narrow screen such as 320 pt, or larger text on a phone narrower than about 390 pt), the tabs show their icons only and keep their names for screen readers.
7. **What stands:** the four tabs and their order, the « Créer » sheet and its rows (ADR 0058), the route order rule (ADR 0026).

## Consequences

- One component to keep in step instead of two, and the same behaviour on both platforms.
- No system minimise on scroll on iOS, and the glass of the capsule is the app's `Material`, not the system tab bar's.
- The labels, badge and accessibility of the tabs are the app's own code and tests (`src/__tests__/tab-bar.test.tsx`), no longer the library's.
- Every tab screen must keep the bar's height at the end of its content; a new tab screen uses `Screen` (which does it) or reads `useTabBarInset()`.
- A sheet rendered inside a tab screen must call `useHideTabBar(open)`, or render around the tabs as `CreateMenu` does.
- Not verified on a device: the glass on iOS 26, the shadow and ripple on Android, the gesture and three-button insets, the keyboard on the map search, VoiceOver and TalkBack reading the tabs.

## Rejected alternatives

- **Native tabs on iOS, app-drawn bar on Android.** Real Liquid Glass and minimise on scroll, but two implementations to keep in step, a create button that native tabs place inside the bar or not at all, and a different behaviour on each platform for the same shape.
- **Keeping the stock `BottomTabBar` and styling it.** It draws an edge-to-edge bar; the capsule, the pill and a button outside the bar would need to fight its layout.
- **Headless tabs of `expo-router/ui`.** A different navigator to adopt for no gain here: `js-tabs` already lets the app draw the whole bar and keeps the tested route order.
