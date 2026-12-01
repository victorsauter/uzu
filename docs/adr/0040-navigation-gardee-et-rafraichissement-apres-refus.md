# ADR 0040 — Navigation guarded against repeated taps, refresh after a 404 or 409 refusal, layout that follows the text size

- **Status:** Proposed
- **Date:** 19/11/2026
- **Note:** decided by the mobile agent of the "synchronization with the API" batch, by delegation; to be confirmed.

## Context

The simulator acceptance test and the review of the API (ADR 0031 to 0037) brought out three deep flaws in the app:

- quick taps on a walk card or on "+" opened the screen two or three times: Expo Router queues a `push` and applies it only a moment later;
- the API's rules change the state of things without the screen knowing (frozen organization, request whose author left, full walk, membership removed): the screen displayed the refusal but kept stale data;
- with the maximum text size, fixed heights and line limits cut titles, covered cards and clipped buttons.

## Decision

- **A single guard for navigations triggered by a tap.** `useGuardedRouter` (`src/lib/navigation.ts`) replaces `useRouter`: `push`, `navigate` and `replace` ignore the same destination (path and parameters) as long as the claimed navigation is in progress (see "Revision after the final acceptance test": the original fixed 800 ms window is replaced). Going back then reopening the same walk is never hindered, and another destination is not either. An ESLint rule forbids `useRouter` outside this file.
- **A 404 or 409 refusal of a write refreshes the data.** The `MutationCache` of the query client invalidates all the queries (those on screen reload, the others are marked stale), without waiting: the refusal message is displayed right away and the screen updates behind it. A single mechanism covers registration, acceptance, membership, dog.
- **A definitive error (4xx except 408 and 429) offers "Retour" ("Back"), not "Réessayer" ("Retry").** `ErrorState` leaves the screen (back, or home when no screen precedes, like for a deep link).
- **The layout follows the text size.** `useLargeText` (font factor of 1.3 or more) removes the line limits of titles, stacks the rows of buttons and makes the minimum heights grow (`scaledSize`), capped at twice (three times for the message area). The initials of an avatar do not follow the factor (they live in a fixed-size circle). Fixed bounds are replaced by measurements (real height of the "Carte" ("Map") button under the list).

## Consequences

- A double tap produces only one navigation; any new navigation by tap goes through `useGuardedRouter`.
- After a 404 or a 409, one more reload goes to the API (cheap, rare).
- The tests run at the normal text size; `setFontScale` (`src/test/fontScale.ts`) sets a precise factor.
- Verified since on a device (final acceptance test): the keyboard on Android (fixed, see the revision), very large font sizes on iOS (`accessibility-extra-large`) and at 130% and 200% on Android.

## Rejected alternatives

- **Disable the button during the navigation.** Each card and each button would need a state; the guard is centralized.
- **A delay alone, without lifting at the screen change.** It would hinder a back followed by a quick reopening.
- **Lift the guard when the origin screen regains focus.** Each `useGuardedRouter` would need the navigation context of its screen; it is also used outside screens (root, notifications). The current path, observed once at the root, is enough.
- **Targeted refresh screen by screen after each refusal.** Scattered and forgotten at the first new write.
- **Cap `maxFontSizeMultiplier` everywhere.** Would deprive the people who need it of their accessibility setting; the cap applies only where the layout cannot follow.

## Revision after the final acceptance test (19/11/2026)

**Finding.** On Expo Go in development, loaded machine, three taps on "+" (or on a walk card) about one second apart, before the new screen was displayed, stacked two screens: the fixed 800 ms window had elapsed at the second tap. Lifting the guard at the first path change did not help either: a tap arriving on the old screen just after this change got through.

**Decision.** The guard follows the navigation, plus a clock:

- a navigation let through is "in progress"; another one to the **same** destination is ignored as long as it is;
- `useNavigationGuardReset`, mounted at the root, passes each change of `usePathname()` (`notePathname`). The **first** change after the claim is the navigation itself: the guard still holds (taps left on the old screen are ignored, however late). The **second** (return to the origin screen, or departure elsewhere) ends it: the same destination reopens right away;
- as long as the path has not changed at all (navigation that does not complete, or destination already displayed), the guard drops after 5 s (`PENDING_NAVIGATION_TIMEOUT_MS`), so as never to block definitively;
- a different destination is never held back (notification link, session redirect, another card): it replaces the navigation in progress.

**Why the path rather than the focus.** The current path is global and observed at a single point; the focus would require the navigation context of each screen, absent where the guarded router is also used (root, notifications). The ESLint rule and the interface of `useGuardedRouter` do not change.

**Known limit.** A second tap that lands, on the new screen, on another touchable element (on the emulator: the organizer's card, at the place of the touched card) opens this other destination: it is a real, different navigation, which the guard cannot tell from a deliberate choice.

**Android, keyboard and message thread.** `measureInWindow` does not count the status bar on edge-to-edge Android (56 instead of 80 under a header, measured on the emulator): the offset given to `KeyboardAvoidingView` was too short and half of the thread field stayed under the keyboard. `Screen` now takes `measure` (`pageY`) on Android and keeps `measureInWindow` on iOS (`measureScreenTop`). The scroll to the last message is relaunched at the next frame: on Android, `contentSizeChange` arrives before the native view knows the new height, and a sent message stayed under the field.

**Text size.** Android announces its "130%" setting as 1.2999999: the threshold of `useLargeText` has a tolerance of 0.001. With a large text, the filter pills of the list wrap instead of a row cut at the screen edge. The word of the floating "Carte" button is capped at 1.5 times (`maxFontSizeMultiplier`): floating above the cards, it hid most of them, which is the case planned above of a cap "where the layout cannot follow".
