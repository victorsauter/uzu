# ADR 0012 — File-based navigation with Expo Router

- **Status:** Accepted
- **Date:** 18/11/2026
- **Note:** accepted by the orchestrator, by delegation, to start development; to be confirmed.
- **Refined by:** [ADR 0041](0041-nom-de-l-application-uzu.md): the link scheme is `uzu://`.
- **Refined by:** [ADR 0017](0017-ecrans-empiles-sur-les-onglets.md), [ADR 0025](0025-pages-legales-hors-garde.md) and [ADR 0026](0026-ordre-de-declaration-des-ecrans.md): screen structure, `/mine` address.

## Context

The application has about ten screens in V1, split between a part reserved for signed-in people and a sign-in screen. Notifications (batch 3) must open the right walk directly, which requires deep links (`dogo://`). Several agents will add screens following the same model.

## Decision

Navigation uses Expo Router (SDK 58): each file in `mobile/src/app/` is a screen. The `(auth)` group holds the sign-in, the `(app)` group the tabs "Balades", "Mes balades" and "Profil". The root layout guards access with `Stack.Protected` according to the session state, and redirects explicitly (`redirectTo`) to `/sign-in` or `/`. The tabs are those of `expo-router/js-tabs`; the icons come from `expo-symbols` (SF Symbols on iOS, Material Symbols on Android).

## Consequences

- Adding a screen amounts to adding a file; the URL and the deep link follow with no configuration.
- The `dogo://` scheme is declared in `app.config.ts`; a notification will be able to open `dogo://walks/{id}` as soon as the route exists.
- Typed routes (`experiments.typedRoutes`) flag a broken link at type check time.
- Expo Router changes with each SDK (JavaScript tabs moved to `expo-router/js-tabs` in SDK 58, `redirectTo` appeared in SDK 58): version upgrades require rereading the migration guide.
- Navigation tests use `renderRouter` on the real `src/app` tree.

## Rejected alternatives

- **React Navigation configured by hand.** Same engine, but the screen tree and the deep links are declared by hand, twice.
- **Native tabs (`NativeTabs`).** Closer to each platform, but still presented as unstable and harder to style with the theme.
- **Guard by redirection in each screen.** Works, but scatters the rule; `Stack.Protected` keeps it in a single place.
