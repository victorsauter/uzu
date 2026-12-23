# Plan — Migration of the mobile app to the UI charter

- **Status:** done on 4 and 5 December 2026 (pull requests 41 to 78), see [the final report](design/ui-migration-report.md). The text below is the plan as it was proposed on 04/12/2026.
- **Reference:** [UI charter](design/charter.md), [ADR 0066](adr/0066-ui-charter.md), the `uzu-ui` skill (`.claude/skills/uzu-ui/SKILL.md`).
- **Relation to [plan-ui-charter.md](plan-ui-charter.md):** that plan holds the review findings and phases 2 to 7 as lists of tasks. This document splits them into pull requests, in order, with what changes on screen and how each one is checked. The check boxes of `plan-ui-charter.md` are ticked as the pull requests below land.

## Summary

- **Goal:** the app looks and behaves like the charter on iOS and Android, with no visual decision left to take while coding.
- **Key changes:**
  - the scales of the charter become tokens (control heights, rows, avatars, icons, radius 28, type roles, soft colours, motion, haptics);
  - one set of primitives (capsule buttons in five variants and three sizes, one chip, grouped lists, section header, coat block, docked action bar, mascot);
  - every screen rebuilt on one of the five templates, family by family;
  - the tab bar becomes the floating capsule with the round « + » at its right, drawn by the app on both platforms;
  - the profile cover photo is removed (API included) and the feed gets its greeting with a count.
- **Size:** 32 small pull requests in six phases. Each keeps `npm run typecheck`, `npm run lint`, `npm run format:check` and `npm test` green in `mobile/` (and `dotnet build`, `dotnet test` in `api/` when it is touched).
- **Validation:** iOS simulator and Android emulator, light and dark, text at 130 %, Reduce Motion, Reduce Transparency; before and after captures shown to the owner at the end of each phase.

```mermaid
flowchart TD
  A[Phase A — Foundations: lint guards, tokens, display typeface] --> B[Phase B — Primitives]
  B --> C[Phase C — Tab bar, specification lines, feed count in the API]
  C --> D[Phase D — Screens by family, profile cover removed]
  D --> E[Phase E — Moments]
  D --> F[Phase F — Rest of the navigation layer, final report]
```

## Owner decisions for this migration (04/12/2026)

| Subject | Decision |
|---|---|
| Tab bar on iOS | **One bar drawn by the app on both platforms** (glass on iOS, opaque on Android). No native tabs. Recorded in ADR 0068 (pull request C1). |
| Feed greeting | The last visit is kept **on the account** (server side): the count is the same on every device. |
| Merging | The orchestrator merges each pull request once its checks are green. At the end of each phase the owner gets the before and after captures and asks for corrections, done in a following pull request. |
| Profile cover, API side | **Everything goes:** `coverUrl`, `coverThumbnailUrl`, `coverPlaceholder`, `PUT /me/cover`, `DELETE /me/cover`, the three columns, the `cover:*` slots of the demo data. Files already uploaded are erased by the API itself, on every environment where the new version starts. |
| Feed greeting, wording | « Une nouvelle à renifler. », « Deux nouvelles à renifler. » (words up to nine, digits from 10), « Plus de 20 nouvelles à renifler. » beyond the cap, « Tu es à jour. » at zero. The word « aujourd'hui » is dropped, since the count covers more than the day. |
| Feed greeting, what counts | The cards of kind `Souvenir` and `NewWalk` (charter 6.1) only. |
| Dark mode of the new elements | **Not chosen yet.** The owner asked for mock-ups per theme first: the review session draws the dark versions of the mock-ups and writes the dark values in the charter, through its own pull request (asked on 04/12/2026). Until it is merged, the dark values of the coat blocks, of the sticker badge and of the soft pairs are not coded. |
| Mascot drawings | The app uses **the exact drawings of the mock-ups**: the review session adds the five expressions as SVG files to the repository in the same pull request. They are not redrawn from the logo. |
| Order of the navigation layer | The tab bar is rebuilt **right after the primitives** (phase C), before the tab screens, because the map panel and the docked bars are placed against it. The rest of the navigation layer (headers, sheets, Android back) stays last (phase F). |

Details of the feed count that follow from these decisions (written in the specification line of C2): the count uses the filter `All`, leaves out the reader's own cards, and counts from the start (capped) for a member who never opened the feed; a visit is recorded when the « Fil » tab is opened, at most once every 30 minutes.

## Waiting on the review session (mock-ups per theme and mascot)

A pull request of the review session (dark-theme mock-ups, dark values in the charter, the five mascot SVG files) blocks three steps only; everything else proceeds:

| Step | What waits |
|---|---|
| A2 | The dark values of `successSoft`, `warningSoft` and of the coat block roles. A2 shipped the light values. **Landed with A2b** (dark palette of the charter): every dark value is in `tokens.ts`; the coat block uses existing roles (charter 4.7), so it needs no new colour role. |
| B3 | `StickerBadge` (its dark drawing). **No longer waits** (A2b): the fill is `infoSoft`, the outline `info`. |
| B7 | `Mascot` (the SVG sources) and `CoatBlock` (dark values). **No longer waits** (A2b): the dark coat block uses `primarySoft` and `surfaceMuted`. `EmptyState` keeps its icon until the mascot lands. |

Phase D does not start before these three have landed, since its screens use the coat block and the mascot.

## What stays out

- Product ideas outside the specification: « Ta prochaine balade », weekly rhythm, « one year ago », weekly recap (charter section 13).
- Deployment: nothing is deployed. The hosted demo keeps the current API until the owner deploys; the app must work against both (see C3 and D4).
- The demo build on the iPhone: it shows the migration only after a rebuild (the current one expires on 10/12/2026).
- Bugs seen on the way that are not charter work (for example the four listed in `plan-ui-charter.md`, « Seen while capturing ») are listed in the phase report, not fixed, unless they block a check.

---

# Detailed section (for agents)

## Rules for every pull request

1. **Branch and merge.** One branch from an up-to-date `main` (`ui/<id>-<slug>`, for example `ui/a2-tokens`), one pull request, merged by the orchestrator when CI is green, branch deleted (remote and local). Task agents commit locally and do not push (repository `CLAUDE.md`).
2. **Read first:** repository `CLAUDE.md`, the charter sections named in the task, the `uzu-ui` skill, the mock-up of the nearest screen, `mobile/README.md`.
3. **Language:** code, comments, commits, pull requests in English; user-facing text in French in `mobile/src/strings/fr.ts`.
4. **Folders:** a mobile agent does not touch `api/`, and the reverse. A pull request that needs both is done by two agents on one branch. `docs/scope-*.md`, `docs/plan.md` and `docs/plan-v2.md` are never modified.
5. **Tests:** every token, component and rule added has a test in the matching `__tests__` folder. Tests are behaviour tests (React Native Testing Library); no snapshot tooling is added.
6. **Validation commands**, all with exit code 0:
   - `mobile/`: `npm run typecheck`, `npm run lint`, `npm run format:check`, `npm test`.
   - `api/` (only when touched): `dotnet build` with no new warning, `dotnet test`, `api/openapi.json` regenerated and committed; then in `mobile/`: `npm run api:generate` leaves no diff after commit.
7. **Charter kept in step.** In the same pull request: the status of each token or component that lands moves from « Proposed » to « In code » in `docs/design/charter.md` (tables and section 13), the « Existing token today » column of the `uzu-ui` skill, the check boxes of `docs/plan-ui-charter.md`, and `mobile/README.md` where it describes what changed.
8. **No drive-by change.** A screen is restyled in its own pull request of phase D. A primitive pull request changes screens only through the primitive (and the mechanical renames listed in its task).
9. **Report of the agent:** what is done, what is not, deviations from the charter, gaps, what was checked on which platform and what was not (skill, « What to put in the report »).

## Check protocol

Run by the orchestrator (or a dedicated agent) on the merged branch before the merge of every pull request marked « visible », and summarised in the pull request description.

- **iOS:** simulator iPhone 17 (iOS 27.2, to see Liquid Glass on the current system); one capture pass on an iOS 26.0 simulator at the end of each phase. Expo Go with the local API and the V2 demo data (`mobile/README.md`, « Run the app against the local API »), account `demo-marie-schmitt`.
- **Android:** emulator `Medium_Phone_API_37.0` with Expo Go (installed on the emulator by the Expo CLI), `adb reverse tcp:5080 tcp:5080` and `adb reverse tcp:8081 tcp:8081`. The app was never run on Android: the first run (step A0) records what already fails there, so that later reports tell old defects from new ones.
- **Variants, for each touched screen:** light and dark; text at 130 % (iOS: content size `extra-extra-extra-large`; Android: `font_scale 1.3`); Reduce Motion; Reduce Transparency (iOS). A variant that cannot be set from the command line is set in the system settings of the simulator; a variant that was not run is written as « not checked ».
- **Captures:** `xcrun simctl io booted screenshot` and `adb exec-out screencap -p`, saved **outside the repository** (the repository is public and the demo photos are not redistributable, ADR 0061), in the shared notes folder of the session under `captures/<phase>/<pr>/<platform>-<variant>-<screen>.png`. Pull request descriptions list what was checked; they carry no capture that shows a demo photo.
- **Never** write that something was checked on a platform where it was not run.

## Phase A — Foundations

### A0 — Baseline (no pull request)

- Run the app on both platforms as it is on `main`; capture the seven screens of the mock-ups (feed, walk, walk registered, map, profile, inbox, walk form), light and dark. These are the « before » captures of every later report.
- List what fails on Android today (first run ever). Blocking defects for the checks get their own small `fix:` pull request before A1; the others go to the phase report.
- **Done when:** captures saved, list written in the shared notes folder.

### A1 — Lint guards as warnings

- **Files:** `mobile/eslint.config.js`; new `mobile/src/__tests__/no-literal-colours.test.ts`; `mobile/README.md` (« Conventions »).
- **Guards** (`no-restricted-syntax`, severity `warn`, for `src/**` except `src/theme/**`, `src/components/**` primitives listed in the config, `**/__tests__/**`, `src/test/**`, `src/devtools/**`):
  - a numeric literal other than `0` as the value of `padding*`, `margin*`, `gap`, `rowGap`, `columnGap`, `fontSize`, `lineHeight`, `fontWeight` (string literal too), `borderRadius*`, `borderWidth*`, `minHeight`, `height`, `width`, `top`, `bottom`, `left`, `right` in an object expression;
  - a numeric literal in a JSX `size` attribute (icons, avatars).
- **Colour test:** fails on `#rgb`, `#rrggbb`, `#rrggbbaa`, `rgb(` or `rgba(` in `src/**` outside `src/theme/`, with an explicit allow list that starts with the three known lines (`CentreTabBar.tsx:76`, `PhotoViewer.tsx:26-27`) and must be empty at the end of phase D.
- **Tests:** the colour test itself; a unit test that feeds the ESLint config a sample with a literal and expects the warning (`ESLint` class, `lintText`).
- **On screen:** nothing.
- **Done when:** `npm run lint` exits 0 and prints the warnings; their number is written in the pull request (it is the starting count that phase D brings to zero).

### A2 — Tokens

- **Files:** `mobile/src/theme/tokens.ts`, `ThemeProvider.tsx`, `index.ts`, `src/theme/__tests__/theme.test.ts`, `mobile/src/lib/haptics.ts` and its test, every caller of `controlHeight` (mechanical rename).
- **Add** (charter section 3 and 7):
  - `radii.xl = 28`;
  - `controlHeights = { sm: 36, md: 44, lg: 52 }` replacing `controlHeight` (callers move to `controlHeights.md`); `rowHeights = { md: 56, lg: 68 }`; `createButtonSize = 56`;
  - `avatarSizes = { xs: 24, sm: 32, md: 44, lg: 64, xl: 96 }`; `iconSizes = { sm: 16, md: 20, lg: 24, xl: 32 }`;
  - `touchTarget` per platform (44 on iOS, 48 on Android); `minTouchSize` stays until phase B has moved its callers;
  - `borderWidths = { hairline: StyleSheet.hairlineWidth, thin: 1, control: 1.5 }`; `opacity = { disabled, pressed, veil }` (values set here, documented in the charter);
  - `typography.display` (34 / 40, 800) and `typography.captionStrong` (13 / 18, 600); button label sizes of charter 4.1 as `buttonLabels` (not text roles);
  - colours `successSoft`, `warningSoft` and the roles a coat block needs (`coatButton`, `onCoatButton` for the button on the warm-black block: light `#3A291B` with sand text). Light values from the charter; **dark values wait for the review session's pull request** (candidates sent to it: `#2A331C` and `#3F3116`, contrast 7.5 and 7.6 with `success` and `warning`) and land in A2b;
  - `shadows.card` (one shadow approximating the two layers of the charter, with its Android elevation);
  - `motion.durations.fast | base | slow = 140 | 220 | 320` (`menuOut` and `fade` kept), `motion.springs.pop`, `motion.springs.sheet`;
  - `lib/haptics.ts`: `selection`, `impactLight` (rename of `lightImpact`, callers updated), `impactMedium`, `success`, `warning`, `error`.
- **Tests:** contrast of every new pair in light and dark; the scales exported with the charter's values; haptics call the right `expo-haptics` function and stay silent on the web.
- **On screen:** nothing (checked by a capture of two screens before and after).
- **Done when:** validation commands green; charter tables updated.

### A3 — Display typeface and development gallery (ADR 0067)

- **ADR 0067 — Loading the display typeface:** Bricolage Grotesque 700 and 800 from `@expo-google-fonts/bricolage-grotesque` (static files), loaded at run time with `useFonts` in `AppProviders` while the splash screen is held (works in Expo Go, development builds and release builds, where the files are bundled assets); on a loading error or after 4 seconds the system font is used with the metrics and weights of the tokens. **Not embedded with the `expo-font` config plugin now** (it does not work in Expo Go, and an embedded font is named by file name on Android and by PostScript name on iOS): ADR 0067 keeps that for the production build.
- **Files:** `mobile/package.json` (`npx expo install`), `mobile/src/lib/displayFont.ts`, `mobile/src/lib/AppProviders.tsx`, `mobile/src/app/_layout.tsx` (splash screen), `mobile/src/app/gallery.tsx`, `mobile/src/theme/tokens.ts` (`fonts.display`), `mobile/src/components/Text.tsx` (the `display` role, and `title` in the display face at 800; a `face="display"` prop for the two other allowed places: coat block title and big number), `docs/adr/0067-*.md`, `docs/adr/README.md`, jest setup (font mock).
- **Gallery:** a development-only screen that renders the colour roles, the type roles and, from phase B, every primitive in its states. It lives in `mobile/src/devtools/` and is reachable only when `config.devLogin` is true. Its route must keep `navigation-order.test.ts` green (ADR 0026).
- **Tests:** `Text` picks the display family for `display` and `title`, the system face elsewhere, and the system face when the font failed to load; letter spacing −0.02 em on the display face.
- **On screen (visible):** every screen title in the `title` role switches to Bricolage Grotesque 800. Capture walk, dog and profile on both platforms; check that no title is clipped at 130 %.
- **Done when:** validation commands green; fonts render on the iOS simulator and the Android emulator in Expo Go.

## Phase B — Primitives

Each pull request: the component, its tests in `mobile/src/components/__tests__/`, its entry in the gallery, its status in the charter. Every interactive primitive goes through one press primitive (`PressableScale` extended: scale on iOS, ripple on Android, reduced motion honoured), so `PressableScale.tsx` is touched first, in B1.

| PR | Scope (charter section) | Main files | What changes on screen |
|---|---|---|---|
| **B1** | `Button` variants `primary`, `tonal`, `plain`, `dangerSoft`, `danger`, sizes `sm` `md` `lg`, icon slot, capsule, disabled as a muted fill, loading keeps the width (4.1); `TextLink` (4.3); `IconButton` tonal, on material, compact (4.2); press feedback per platform | `Button.tsx`, `PressableScale.tsx`, new `TextLink.tsx`, `IconButton.tsx`, `ActionMenu.tsx`, `AgendaButton.tsx`, `discover/shared.tsx` | Every button becomes a capsule; the outlined secondary button becomes the sand tonal one; round icon buttons share one drawing |
| **B2** | One `Chip` with kinds filter 36, form choice 44 with a check, floating on material 44, dog tag 28; fade at the edge of a chip row; `SegmentedControl` (4.4, 4.10) | `Chip.tsx`, `MapFilterChips.tsx`, `FeedFilterChips.tsx`, `InboxFilters.tsx`, `MenuPill.tsx`, `DogTagPicker.tsx`, `TagList.tsx`, new `SegmentedControl.tsx` | Selected chips are filled warm black; chip rows scroll to the edge with a fade instead of being clipped |
| **B3** | `Badge` at height 24 with `captionStrong`, tones `success` and `warning` on their soft pair; `CountBadge`; `StickerBadge`; `Banner` warning tone and icon 20 (4.5, 4.15) | `Badge.tsx`, `Banner.tsx`, `BirthdayBadge.tsx`, `LegalCategoryBadge.tsx`, new `CountBadge.tsx`, `StickerBadge.tsx` | Badges get one height; warning badges and banners turn amber soft |
| **B4** | `Card` variants `plain`, `list`, `media`, `tinted` with `shadows.card` and no border; `ListGroup` and `ListRow` (simple 56, avatar 68, conversation 68, switch 56) with inset hairlines; `SectionHeader` (4.6, 4.8, 4.9) | `Card.tsx`, `ListItem.tsx`, `ConversationRow.tsx`, `ParticipantRow.tsx`, `FriendRow.tsx`, new `ListGroup.tsx`, `SectionHeader.tsx` | Cards lose their border and get the soft shadow; rows get their two heights. Lists are regrouped screen by screen in phase D |
| **B5** | `TextField` at 52 with border 1.5, « Facultatif », helper and error rules; `DateField`, `DateTimeField` and a new `SelectField` drawn as fields; `Stepper` as a field with two 44 buttons; `SwitchRow` at 56 (4.10) | `TextField.tsx`, `DateField.tsx`, `DateTimeField.tsx`, `Stepper.tsx`, `SwitchRow.tsx`, new `SelectField.tsx` | Fields are 52 high; date and time look like fields; the stepper sits in a field |
| **B6** | `Avatar` takes a size name; fallbacks (initials on sand, paw on sand); `AvatarStack`; `Skeleton` shapes use the same sizes and row heights; `Icon` takes a size name; codemod of the literal `size={n}` to the nearest scale value (4.11, 3.5) | `Avatar.tsx`, `AvatarStack.tsx`, `Skeleton.tsx`, `Icon.tsx`, all callers | Avatars and icons snap to their scales (48 becomes 44, 120 becomes 96, and so on); skeletons match the real sizes |
| **B7** | `Mascot` with five expressions as inline vector, from the SVG files the review session adds (`react-native-svg`, to add with `npx expo install` after checking the SDK 58 documentation); `EmptyState` with the mascot and at most one primary button; `CoatBlock` fawn, warm black, sand, with its inner button and map strip slot (4.21, 4.14, 4.7) | new `Mascot.tsx`, `CoatBlock.tsx`, `EmptyState.tsx`, `ErrorState.tsx`, `LoadingState.tsx` | Empty states show the curious mascot. The coat block is visible in the gallery only until phase D |
| **B8** | Docked `ActionBar` (glass on iOS, opaque on Android, keyboard aware, reason of a disabled button above it); `Toast`; `DogSelector`; `SlotsSummary`; the templates `DetailScreen`, `FormScreen`, `ListScreen`, `SettingsScreen` built on `Screen` and `FormScroll` (4.12, 4.13, 4.16, 4.17, section 5) | new `ActionBar.tsx`, `Toast.tsx`, `DogSelector.tsx`, `SlotsSummary.tsx`, `src/components/templates/*`, `Screen.tsx`, `FormScroll.tsx`, `Material.tsx` | Nothing outside the gallery: screens adopt the templates in phase D |

- **Compatibility inside phase B:** a primitive keeps its old prop values as deprecated aliases only inside its own pull request when the rename is too wide to review (`Button` `secondary` maps to `tonal`); the alias is removed in the same pull request by a mechanical rename, or at the latest in the first pull request of phase D that touches the callers. No alias survives phase D.
- **Tests per primitive:** each variant and size renders its tokens (height, fill, label role); disabled and loading states; accessibility role, label and state; minimum target (44 on iOS, 48 on Android) through `hitSlop` or padding; large text (stacking, no clipped label) in `large-text.test.tsx`; reduced motion.
- **Checks (visible, B1 to B7):** the gallery and three real screens per pull request (feed, walk detail, one form), both platforms, light and dark, 130 %.
- **End of phase B, shown to the owner:** captures of the gallery (all primitives, light and dark, both platforms), the coat blocks and sticker badges in both themes, the five mascot expressions, and the seven baseline screens after the primitives.
- **Done when:** every component of charter section 4 except the tab bar, the map controls and the sheets is « In code »; the gallery shows each one.

## Phase C — Tab bar, specification lines, feed count

### C1 — Tab bar and create button (ADR 0068)

- **ADR 0068 — One app-drawn tab bar on both platforms:** owner decision. `Tabs` from `expo-router/js-tabs` keeps the routes; the `tabBar` is fully drawn by the app (the stock `BottomTabBar` is no longer rendered, which ADR 0058 had kept: say so). Capsule 64 high, radius 32, padding 4, 16 from the sides; active tab as a sand pill behind icon and label; round create button 56 at the right, gap 10; glass through `Material` on iOS, opaque `surface` with a 1 px border and a soft shadow on Android, 12 above the gesture zone. Partly supersedes ADR 0058 (implementation paragraph); the four tabs, the « Créer » sheet and the route order rule (ADR 0026) stand.
- **Files:** `mobile/src/components/CentreTabBar.tsx` (renamed `TabBar.tsx`), `src/app/(app)/(tabs)/_layout.tsx` (no more `CREATE_GAP` margins), `CreateMenu.tsx` (unchanged behaviour), `src/discover/PanelLayout.tsx` and `ListLayout.tsx` (low position of the panel and floating toggle against the new bar), every tab screen's bottom inset, `src/__tests__/tab-bar.test.tsx`, `navigation-order.test.ts` (must stay green untouched), `docs/adr/0068-*.md`, `docs/adr/0058-*.md` (« Partly superseded by » line), `docs/adr/README.md`, `docs/open-questions.md` (section 8, tick), `mobile/README.md` (« Navigation »).
- **Tests:** four tabs with their accessibility role, label, selected state and position (« n sur 4 »); the unread `CountBadge` on « Discussions »; the create button opens the sheet without changing the active tab; selection haptic; the bar at 320 pt width and at 130 % text.
- **On screen (visible):** the bar floats as a capsule, the « + » is at its right, content scrolls under it. Capture the four tabs on both platforms, light and dark, 130 %, Reduce Transparency (iOS), keyboard open on the map search, gesture and three-button navigation on Android.
- **Done when:** validation commands green; the map panel's low position shows the search field and the chip row exactly above the bar (charter 5.5).

### C2 — Specification lines (docs only)

- **Files:** `docs/specification-v2.md`, `docs/open-questions.md` (section 8), `docs/design/charter.md` (6.1, 6.4, sections 11 and 13).
- **Profile cover:** `User.coverPhotoFileName` and its variants removed from the data model; `coverUrl` and its variants removed from `MeResponse` and `PublicUserResponse`; `PUT /me/cover` and `DELETE /me/cover` removed (and `uploadMyCover` from `RateLimiting.SensitiveEndpoints`); the files already uploaded are erased when the version that removes the feature starts, with no action of the member; the lines of §4.1, the profile edit rule and the account deletion table are updated.
- **Feed greeting:** `User.feedSeenAt` (timestamp, null); `POST /feed/visit { lat, lng }` answers `{ newCount, capped }` computed against the previous `feedSeenAt`, then sets it to now; the cap as a setting (`Feed:NewCountCap`, 20); what counts; the 30-minute rule on the app side; the copy.
- **Done when:** the two open questions of section 8 are ticked with the date of the owner's answers (04/12/2026).

### C3 — API: feed visit count

- **API agent:** `api/src/Uzu.Api/Features/Feed/` (endpoint, query reusing the feed rules), `Features/Users/User.cs` (`FeedSeenAt`), one migration, `api/openapi.json`, `api/README.md`, tests (count per kind, own items excluded, cap, first visit, visibility rules of §4.7 respected, two calls in a row).
- **Mobile agent, same branch:** `npm run api:generate`, `mobile/src/api/` hook for the visit. The greeting itself is drawn in D1.
- **Compatibility:** the app treats a 404 on `POST /feed/visit` as « no count » (the hosted demo keeps the older API until the owner deploys).
- **On screen:** nothing.

## Phase D — Screens by family

One pull request per line. Each screen picks its template (charter section 5), uses the primitives of phase B, and loses its literal values (the A1 warnings of its files go to zero). Screens of different lines touch different files, so two or three lines can run in parallel in separate worktrees once phase C is merged.

| PR | Screens (`mobile/src/app/…`) and components | What changes on screen (charter) |
|---|---|---|
| **D1** | `(tabs)/feed.tsx`, `FeedCard.tsx`, `SouvenirCard.tsx`, `WalkCard.tsx`, `PawButton.tsx`, `SocialProof.tsx` | Greeting row with the happy mascot and the count; the header « Souvenir » button removed; a new walk as the fawn coat block; souvenir as a `media` card with edge-to-edge photos, fully tappable; 12 between cards; end of feed « Tu es à jour. » (6.1) |
| **D2** | `(tabs)/inbox.tsx`, `InboxFilters.tsx`, `ConversationRow.tsx`, `conversations/[id].tsx`, `walks/[id]/messages.tsx`, `MessageBubble.tsx`, `MessageComposer.tsx`, `MessageThread.tsx` | Title in `display`; one grouped card of rows of 68; unread in fawn with a `CountBadge`; friend requests at the top; composer as a docked bar (6.5) |
| **D3** | `(tabs)/profile.tsx`, `users/[id].tsx`, `ProfileHeader.tsx`, `ProfileStats.tsx`, `edit-profile.tsx` (cover picker removed), `PhotoPicker.tsx` (variant `cover` removed), `DogCard.tsx`, `CarerCard.tsx`, `reviews/[userId].tsx`, `ReviewRow.tsx` | No cover: avatar 96 and name on one row, round « Agenda » at the top right; « Mes chiens » as the sand coat block; activity and settings as grouped lists; « Supprimer mon compte » as plain red text (6.4) |
| **D4** | API: cover removal (API agent), then client regenerated and leftovers removed in `mobile/src/api/photo.ts`, `photos.ts`, `placeholders.ts`, `strings/fr.ts`, `test/fixtures.ts` (mobile agent, same branch) | Nothing more on screen. Uploaded covers are erased |
| **D5** | `(tabs)/index.tsx`, `src/discover/*` (`PanelLayout`, `ListLayout`, `MapSearch`, `FiltersSheet`, `LayoutSetting`, `shared`), `MapFilterChips.tsx`, `PlaceCard.tsx`, `OrganizationCard.tsx`, `CareCard.tsx`, `AgendaButton.tsx` | Round « Agenda » and « Ma position » on material at the top; panel with radius 28, search field, chip row with a fade; the selected walk as the fawn coat block; result count as a caption; the « Position non disponible » notice as a banner (5.5, 6.3). The search field and the chips stay in the panel (ADR 0054) |
| **D6** | `walks/[id]/index.tsx`, `WalkRegistrationPanel.tsx`, `ParticipantsCard.tsx`, `ParticipantRow.tsx`, `CandidateRow.tsx` | Map header with floating back and « … »; sheet with radius 28, sticker badge, title, organiser row; rendez-vous as the warm-black coat block; facts as a 2 × 2 grid; slots summary and member rows; registration docked on one line with the dog selector; organiser actions in the « … » menu (6.2). The registered state's animation comes in E2 |
| **D7** | `dogs/[id]/index.tsx`, `dogs/[id]/invite.tsx`, `invitation/[token].tsx`, `organizations/[id]/index.tsx`, `organizations/[id]/members.tsx`, `organizations/index.tsx`, `souvenirs/[id].tsx`, `DogBuddies.tsx`, `OrganizationPhotos.tsx`, `PhotoGrid.tsx`, `CommentRow.tsx`, `CommentComposer.tsx`, `SouvenirSections.tsx` | Detail template: one header block, fact cells, section headers, secondary and destructive actions in the « … » menu, primary action docked (5.1) |
| **D8** | `care-requests/[id]/index.tsx`, `cares/[id]/index.tsx`, `cares/[id]/journal.tsx`, `CareJournal.tsx`, `CareDisclaimer.tsx`, `agenda.tsx` | Detail template for care; the agenda as a list template with grouped rows; « Demander une garde » with a 44 target (5.1, 5.3) |
| **D9** | `walks/new.tsx`, `walks/[id]/edit.tsx`, `WalkForm.tsx`, `MeetingPointPicker.tsx`, `AudiencePicker.tsx` | Form template: header per platform, fawn preview block, sections, date, time and duration on one line, stepper, choice chips, two segmented controls, switch row, « Créer la balade » docked (6.6) |
| **D10** | `dogs/new.tsx`, `dogs/[id]/edit.tsx`, `DogForm.tsx`, `organizations/new.tsx`, `organizations/[id]/edit.tsx`, `OrganizationForm.tsx`, `souvenirs/new.tsx`, `PhotoPicker.tsx` | Form template; primary action docked with its reason above when disabled (5.2) |
| **D11** | `care-requests/new.tsx`, `CareRequestForm.tsx`, `care-requests/[id]/review.tsx`, `RatingInput.tsx`, `ReviewPrompt.tsx`, `report.tsx`, `carer-profile.tsx`, `home-area.tsx`, `HomeAreaMap.tsx` | Form template; « Retirer ma zone » as a soft danger button (5.2, 5.4) |
| **D12** | `friends.tsx`, `FriendRow.tsx`, `FriendButton.tsx`, `notifications.tsx`, `blocked.tsx`, `calendar-sync.tsx`, `delete-account.tsx`, `admin/reports/*`, `AdminReportRow.tsx`, `AdminGate.tsx`, `(legal)/*`, `LegalDocument.tsx` | List and settings templates: grouped cards, rows of 56 and 68, text links with a 44 target; filled red only on the final confirmation of the account deletion (5.3, 5.4) |
| **D13** | `(auth)/sign-in.tsx`, `welcome.tsx`, `+not-found.tsx`, `PhotoViewer.tsx`, `src/signing/*`; `mobile/eslint.config.js` | Sign-in with the logo and the neutral mascot; welcome with the wink. **The lint guards of A1 become errors and the colour allow list is empty** |

- **D4 detail (API agent):** `Features/Users/User.cs`, `UserResponses.cs`, `Features/Photos/PhotoEndpoints.cs`, `PhotoVariantBackfillJob.cs`, `Infrastructure/Http/RateLimiting.cs`, `Features/Users/AccountDeletion.cs`, `Features/DemoData/*` (the `cover:*` slots and their manifest entries), migrations, `api/openapi.json`, `api/README.md`, the tests of `Photos/`, `Users/` and `DemoData/`. The erasure must be proven by a test (original and variant files gone from the storage, no orphan, idempotent, works with the S3 provider). The agent reads how `PhotoVariantBackfillJob` and « file erased after commit » work today and proposes the mechanism before coding (a one-time job that erases then a migration that drops the columns, or a migration that queues the file names for erasure); a structural choice gets an ADR.
- **Tests per screen pull request:** the existing screen tests in `mobile/src/__tests__/` stay green or are updated with the reason in the pull request; new tests for what the template adds (docked primary present and reachable, reason of a disabled primary, the « … » menu holds the secondary and destructive actions, one `primary` button per screen, loading skeleton, empty and error states).
- **Checks (all visible):** every touched screen on both platforms, light and dark, 130 %, Reduce Motion, Reduce Transparency, with the keyboard open on forms; the loading, empty and error states at least once per template.
- **End of phase D, shown to the owner:** before and after of every family.
- **Done when:** `npm run lint` has no charter warning with the guards as errors; no screen imports a removed component; charter section 13 lists nothing under « Screens ».

## Phase E — Moments

| PR | Scope (charter 4.22, 6.2, 7) | What changes on screen |
|---|---|---|
| **E1** | Paw reaction: double tap on a photo, the paw stamps (`springs.pop`, tilted −12°), the count changes without a width jump, medium impact; photo viewer with pinch and double-tap zoom (`PawButton.tsx`, `SouvenirCard.tsx`, `PhotoViewer.tsx`) | The paw moment; zoom in the viewer |
| **E2** | Success moments: joining a walk turns the button into the « Inscrit » capsule in place with the happy mascot and the date line; `Toast` and success haptic after publishing a souvenir, a friend accepted, a review sent; error haptic and light shake of a field in error | Confirmations that are seen and felt |
| **E3** | Mascot in the remaining moments (offline, search without result, end of lists); evaluation of the zoom transition from a feed photo to the souvenir (`Link.AppleZoom` is alpha: tried on a branch, adopted only if stable, otherwise noted as not done) | Mascot in its five places |

- Every animation honours Reduce Motion (the state change still happens, haptics stay); each has a test for the reduced path.
- **Checks:** both platforms, with and without Reduce Motion; haptics cannot be felt on a simulator: written as « not checked on a device ».

## Phase F — Rest of the navigation layer, final report

| PR | Scope (charter 3.7, 4.20, section 9) | What changes on screen |
|---|---|---|
| **F1** | Stack headers per platform: compact glass header after scroll on iOS, opaque small top bar with a hairline on Android; back chevron or arrow; « … » horizontal or vertical; form header (« Annuler » and centred title on iOS, close icon and left title on Android); Android predictive back turned on in `app.config.ts` and tried | Headers and back follow each system |
| **F2** | Sheets: top radius 28, drag handle on Android, opaque surfaces; comparison of the system form sheet with detents against `@gorhom/bottom-sheet` for the « Créer » and filters sheets (kept unless clearly better; a change gets an ADR); final pass on the documents: charter section 13 emptied, `plan-ui-charter.md` fully ticked, `mobile/README.md` (« What is not verified ») | Sheets with the charter's shape |

- **Final report:** for each phase, what was checked on which platform and variant and what was not; deviations from the charter; defects found and not fixed; what needs a device (haptics, Liquid Glass on a real iPhone, VoiceOver, TalkBack).

## Agents and models (orchestrator rule)

| Work | Model |
|---|---|
| Mechanical renames, codemods, document updates (A1, parts of A2 and B6, C2) | Haiku with high effort, or Sonnet |
| Tokens, most primitives and screens (A2, A3, B1 to B7, D2, D3, D7 to D13, E, F) | Sonnet |
| `ActionBar` and templates (B8), tab bar (C1), map (D5), walk detail (D6), cover erasure in the API (D4), feed count in the API (C3) | Opus |

- One writing agent per set of files; parallel agents work in separate worktrees on disjoint files (for example C2 or C3 beside C1; two or three lines of phase D at a time).
- The orchestrator reviews each diff and runs the check protocol before merging.

## Completion criteria of the migration

- Every pull request above merged with CI green, its branch deleted.
- `docs/design/charter.md` has no « Proposed » status left except what the final report lists as not done, with the reason.
- Lint guards are errors; the colour allow list is empty.
- The final report exists, with the platforms and variants really checked.
