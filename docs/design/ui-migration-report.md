# UI migration: final report

Migration of the mobile app to the UI charter (`docs/design/charter.md`, ADR 0066), following `docs/plan-ui-migration.md`. Carried out on 4 and 5 December 2026, phases A to F, through pull requests 41 to 78, each merged with its checks green and its branch deleted.

This report says, for each phase, what was checked on which platform and variant, what was not, the deviations from the charter, the defects found and not fixed, and what needs a real device. Captures are kept outside the repository (the demo photos are not redistributable, ADR 0061).

## State at the end

- Lint: the charter guards are errors, the exemption list and the colour allow list are empty, 0 problems.
- Tests: 179 suites, 3446 tests, green. API: unchanged since the cover removal (pull request 64).
- Charter section 13 lists only what is not done or not verified.
- Nothing was deployed. No build was made: every device check ran in Expo Go on the iOS simulator (iPhone 17, iOS 27.2) and the Android emulator (API 37).

## What was checked, phase by phase

Legend: yes = seen without defect or with the defect fixed; partly = seen on some screens or with an open defect; no = not seen.

| Phase | Scope | Pull requests | iOS light | iOS dark | Android light | Android dark | Text 130 % | Keyboard | Reduce Transparency | Reduce Motion |
|---|---|---|---|---|---|---|---|---|---|---|
| A | Lint guards, tokens, dark palette, display typeface, gallery | 41 to 45 | yes | yes | yes | partly (gallery not seen) | yes (iOS) | no | no | no |
| B | Primitives and templates | 46 to 55 | yes | yes | yes | partly (gallery not seen) | partly (iOS) | no (dark with keyboard not seen) | no | no |
| C | Tab bar, specification, feed visit count | 56 to 58 | yes | yes | yes | yes | no | no | no | no |
| D | Every screen, by family | 59 to 72, 76 | yes | partly | yes | yes | partly | partly | yes (iOS tab bar) | not verifiable |
| E | Moments | 73 to 75 | partly | no | partly | no | no | no | no | not verifiable |
| F | Headers, back, sheets | 77, 78 | yes | yes | yes | yes | partly (one form header, iOS) | no | no | not verifiable |

Phase D, family by family (device pass, about 120 captures): feed, care screens and agenda were seen without defect on both platforms and both themes; profile, notification settings, Android switches, Android legal pages and the keyboard reveal of a focused field had defects that were fixed (pull request 76); the iOS header defects were fixed in phase F (pull request 77); the remaining ones are listed below. `mobile/README.md` (« What is not verified ») keeps the standing list.

### Phase E, precisely

- Seen: on Android, a double tap on a feed photo gives the paw (count and button state) without opening the viewer; on iOS, a single tap opens the viewer, pinch zooms, the paw button works, a walk already joined shows the « Inscrit » capsule at rest.
- Not seen: the paw stamp animation itself, the double tap on iOS, double-tap zoom, the button turning into the capsule at the moment of joining, the field shake, the success toasts, the asleep mascot at the end of the feed, every haptic.

## Not seen at all

- Sign-in screen (no device was signed out), review form and reviews list with content, moderation screens with content, organization members list as a manager, private conversation, the confirmation area of account deletion, dog invitation screen after the header change.
- Android: keyboard on the walk and dog forms, 130 % text on the profile, the map and the dog forms, the photo viewer before the close button change.
- Android predictive back: set in `app.config.ts`, not visible in Expo Go.
- The system form sheet with detents: compared from the documentation only (ADR 0070).

## Deviations from the charter

- iOS header « Annuler » uses the system label colour, not fawn; iOS legal pages show a back chevron without the word « Retour ». Reason: native header items are the only way to stay legible in dark under the iOS 26 glass.
- Sheet handle shown on iOS too (required on Android only).
- Paw stamp drawn white, not fawn, to stay visible on brown photos; a double tap on a photo already pawed stamps again and never removes the paw.
- Field shake values (6 points, 240 ms) and the reading width of legal pages (640) were chosen during the migration: the charter gave no number. Both are recorded in the charter.
- Care request kinds and people are grouped rows, not chips. Review and report forms have no preview block (no mock-up).
- Walk form: duration stays a stepper. Legal links on the sign-in stay inline in their sentence.
- The feed shows two mascots far apart (greeting and end of feed).

## Not done

- Zoom transition from a feed photo to the souvenir (`Link.AppleZoom`, alpha): evaluated, not adopted (charter 7.1).
- Tonal « Modifier mon inscription » bar (charter 6.2).
- Compact « … » menu of a souvenir header.
- Every interactive primitive through `PressableScale` (about twenty files still use `Pressable`).
- Later API migration dropping the profile cover columns (ADR 0069, Proposed).
- The privacy text still mentions the cover photo (legal wording left untouched; owner decision pending).

## Defects found and not fixed

- iOS: glass tab bar very transparent in light mode; the « + » blends into a fawn block behind it. Reduce Transparency makes it opaque.
- iOS: with the map panel collapsed, the tab bar covers part of the panel.
- Walk detail at 130 % text: the stacked action bar takes much of the screen.
- Android emulator: map pins sometimes drawn without their glyph; Google map tiles stay light in dark mode.
- iOS: the development gallery deep link is ignored on a cold start when signed in.
- Local development API on port 5080 was not restarted after the cover removal: it still runs the earlier build.

## Fragile points to recheck on an SDK upgrade

- `unstable_headerLeftItems` (Expo Router) and the internal import path of `HeaderHeightContext`, both used by `src/lib/stackHeader.tsx`.
- The `react-native-gesture-handler` mock added to `jest.setup.ts` for gesture detectors.

## Needs a real device

- Haptics (paw, success, error), Liquid Glass on a real iPhone, VoiceOver and TalkBack on every screen, Reduce Motion paths, Android predictive back in a development build, the system form sheet if it is reconsidered.
