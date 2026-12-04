# Plan — UI charter and interface polish

- **Status:** owner decisions of 04/12/2026 recorded in phase 0; only the product ideas outside the specification stay open (working default: set aside). Nothing here is implemented.
- **Date:** 04/12/2026
- **Source:** UI/UX review of 04/12/2026 (three code audits, a capture of 43 screens in the simulator
  against the hosted demo, research on Liquid Glass and on comparable apps).
- **Mock-ups:** the screens of the chosen direction and the four charter boards are images in
  [`docs/design/mockups/`](design/mockups/). The owner's private design canvas « Uzu — Revue UI/UX et
  directions visuelles » (not published, ADR 0061) also holds the earlier directions and the sources
  of the mock-ups.

## Summary

- **Goal:** one written charter that every new screen follows, so that a component is right the first
  time; then bring the existing screens to it; then add character in a few chosen moments.
- **Key changes:** three control heights instead of seven, five avatar sizes instead of nine, capsule
  buttons with five variants and three sizes, one section title, four card variants, five screen
  templates with the primary action docked at the bottom, a haptics and motion table, a mascot drawn
  from the logo.
- **Validation:** type check, lint and tests green in `mobile/` after each phase; screenshots of the
  touched screens in light, dark, large text (130 %), Reduce Motion and Reduce Transparency.

```mermaid
flowchart TD
  P0[Phase 0 — owner decisions] --> P1[Phase 1 — charter, ADR, agent skill, lint guards]
  P1 --> P2[Phase 2 — tokens]
  P2 --> P3[Phase 3 — primitives]
  P3 --> P4[Phase 4 — screen templates and migration by family]
  P4 --> P5[Phase 5 — moments and mascot]
  P3 --> P6[Phase 6 — navigation layer per platform]
  P0 --> P7[Phase 7 — visual direction layer]
  P4 --> P7
```

## What the review found (the facts the plan answers)

| Area                | Finding                                                                                                                                                                                                             | Where                                                                                                                                          |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| Control heights     | 36, 40, 44, 48, 52, 56 and 64 for controls of the same family; `Button` has one size and is used 166 times                                                                                                          | `MapFilterChips.tsx:101`, `Chip.tsx:27`, `tokens.ts:165`, `Button.tsx:43`, `discover/shared.tsx`, `CentreTabBar.tsx`, `ConversationRow.tsx:69` |
| Chips               | three separate chip components; on the map a 36 px surface chip sits next to 44 px glass pills, against ADR 0029                                                                                                    | `Chip.tsx`, `MapFilterChips.tsx`, `MenuPill.tsx`                                                                                               |
| Pressed feedback    | 16 files use `PressableScale`, about 30 a plain `Pressable` (50 uses); `AvatarStack` has none                                                                                                                       | `components/`                                                                                                                                  |
| Avatars             | at least nine sizes (20 to 96, and 120 on the dog screen); skeletons do not match the real sizes (44 vs 48, 40 vs 44, 56 vs 64)                                                                                     | `Skeleton.tsx:166,182,199`                                                                                                                     |
| Icons               | twelve literal sizes, no token                                                                                                                                                                                      | `components/`, `app/`                                                                                                                          |
| Section titles      | ten renderings, with 8, 12 or 16 below, inside or outside the card, sometimes on one screen                                                                                                                         | `dogs/[id]/index.tsx:358-414`, `walks/[id]/index.tsx:262-330`                                                                                  |
| Primary action      | never docked: last child of the scroll in every form (walk form: about 14 fields); the reason of a disabled button is under it                                                                                      | `WalkForm.tsx:313`, `souvenirs/new.tsx:304-316`                                                                                                |
| Destructive actions | same filled red for a reversible « Retirer ma zone » and « Supprimer mon compte »                                                                                                                                   | `home-area.tsx:125`, `delete-account.tsx:69`                                                                                                   |
| Text links          | under 44 pt: « Annuler l'invitation », « Signaler », agenda « Demander une garde », sign-in legal links                                                                                                             | `dogs/[id]/index.tsx:506`, `FriendRow.tsx:55`, `agenda.tsx:246`, `sign-in.tsx:173-195`                                                         |
| Feed                | 32 px between the chips and the first card against 12 between cards; three avatar sizes; a borderless birthday card among bordered cards; photos inset (about 324 pt wide); three entry points to create a souvenir | `feed.tsx:119-143`, `FeedCard.tsx`, `SouvenirCard.tsx`                                                                                         |
| Profile             | avatar at x=32 while the name is at x=16; stat tiles of different heights; agenda button placed three different ways across tabs                                                                                    | `ProfileHeader.tsx:75-81`, `ProfileStats.tsx`, `AgendaButton.tsx`                                                                              |
| Selection states    | selected and unselected chips are hard to tell apart (sand fill and tan border only)                                                                                                                                | `Chip.tsx`                                                                                                                                     |
| Emotional moments   | no logo in the app (only the icon); sign-in is text; joining a walk is confirmed by a green line; publishing a souvenir by nothing; one haptic type, never on a success                                             | `sign-in.tsx:57`, `WalkRegistrationPanel.tsx:325`, `souvenirs/new.tsx:164`, `lib/haptics.ts`                                                   |
| Colours             | clean: every colour is a token (only the photo viewer and one shadow use a literal)                                                                                                                                 | `tokens.ts`                                                                                                                                    |

Seen while capturing, to triage as bugs rather than design work (Expo Go on iOS 26.0, hosted demo):
the map panel list drawing only its first card after a scroll or a tab change; the create sheet opening
over a focused map search with the keyboard up; the « Position non disponible » notice, three lines
tall, never dismissed; filter chips clipped at the right edge on the map and in the inbox.

## Phase 0 — Questions for the owner (asked on 04/12/2026; answers below)

1. **Visual direction:** A « Verre clair », B « Pelage », C « Grand air », or a mix (which parts of which).
2. **Display typeface** for the `display` and `title` roles: the system rounded face (no font to ship),
   or a shipped face (Bricolage Grotesque in direction B).
3. **Tab bar:** native tabs with a separate trailing create button (minimises on scroll, real glass), or
   the current custom bar with its raised centre button redrawn on the material. ADR 0058 is affected.
4. **Product proposals outside the specification** (each needs a line in `docs/specification-v2.md` or
   `docs/open-questions.md` before any code): weekly walk rhythm, « one year ago » memories, weekly
   recap card, optional cover photo on a walk, a greeting line on the feed.
5. **Body text size:** keep 16/22 or move to the iOS default 17/22.
6. **Mascot:** accept the five expressions drawn from the logo, and the rule that it never scolds.
7. **Android navigation:** the system's Material 3 navigation (recommended, see « Cross-platform
   principle »), or one bar drawn by the app with the same shape on both platforms.

The seven questions above keep the review's numbering, which is not the numbering of the decisions in ADR 0066.

Owner feedback and decisions of 2026-12-04:

- **Direction (question 1):** the mix « M — Verre et pelage » is liked and is the working direction:
  A's frame, B's character, one strong element per screen. C's cover photo on a walk is not wanted
  (members will not add one): a walk always shows its map and pin.
- **Android tab bar (question 7, decision 3 of ADR 0066): decided.** The owner chose the bar that looks like the iPhone one on
  Android: the floating capsule with the four tabs and the separate round create button, drawn opaque
  (mock-up « Android — Fil, barre comme sur iPhone »). The Material navigation bar is set aside.
- **Registration bar of a walk:** one line — the member's dogs as round avatars to select, the
  button next to them. A dog without a photo shows a paw on a sand circle.
- **Participants of a walk:** the eight slots (one per place, filled by the dogs' photos) as a
  summary, then one clear row per member, tappable as a whole.
- **Voice:** the owner likes the dog vocabulary on the feed greeting (« Deux nouvelles à renifler
  aujourd'hui. »). Keep it for the charter's voice section: light, once per screen at most, never in
  errors or legal text.
- **Map:** the search field and the filter chips stay in the bottom panel, within thumb reach, and the
  top of the map keeps only the small round buttons (ADR 0054). A first mock-up moved them to the top
  by mistake; the owner had it corrected. The charter must not move a control whose place an ADR
  fixes without saying so.
- **Create button (question 3, decision 4 of ADR 0066): decided.** The « + » sits at the right of the tab bar, apart from it,
  on both platforms, as in the mock-ups of the mix. ADR 0058 put it in the centre: ADR 0066
  supersedes that position.
- **Profile cover photo: decided, removed.** The profile header has no cover photo any more, as in the
  mock-up of the mix (avatar and text on one row). It is a feature of the app today: the removal needs
  its line in `docs/specification-v2.md` (or `docs/open-questions.md`) before any code, and says what
  happens to the cover photos already uploaded.
- **Display typeface (question 2): decided.** Bricolage Grotesque, shipped with the app.
- **Cover photos already uploaded: decided, erased** when the profile cover is removed.
- **Feed greeting (part of question 4): decided.** The caption counts what appeared in the member's
  feed since their last visit; with nothing new it reads « Tu es à jour. ». It needs its
  specification line before code.
- **Dark background (decision 16 of ADR 0066): decided.** The dark theme uses a warm dark grey instead
  of the near-black of today (`background` `#1E1A17`, `surface` `#2A2420`, the whole surface scale
  lifted), because a deep black next to a vivid colour tires the eye. The full table, with
  `successSoft` and `warningSoft` in dark, is in section 3.1 of the charter. The dark values of
  `tokens.ts` and `theme.test.ts` change in phase 2.
- **Dark coat blocks and sticker badge (decision 15 of ADR 0066): decided.** Coat blocks stay dark and
  quiet in dark mode; the button and the accents carry the colour (fawn block `primarySoft` with the
  `primary` button, warm-black block `surfaceMuted` with an outlined `tonal` button). The sticker
  badge is `infoSoft` with an `info` outline and shadow. Cards have no shadow in dark; the selected
  chip is `pro`. Details in sections 3.6, 4.4, 4.5, 4.7 and 4.11 of the charter.
- **Mascot drawings: done.** The five expressions exist as SVG files in `mobile/assets/brand/`
  (`mascot-neutral.svg`, `-happy`, `-wink`, `-curious`, `-asleep`), the exact drawings of the mock-ups.
  The inline vector component of phase 3 is built from them; no bitmap.
- **Slots beyond eight places: decided.** Eight slots, then a « +N » marker; one line. A walk without
  a place limit shows only the registered dogs.
- **Mascot (question 6): decided.** Five expressions, at most once per screen; it never scolds.
- **Body text (question 5): decided.** It stays 16 / 22.
- The rest of question 4 is not confirmed by the owner. Working default: the other product proposals
  are set aside.

## Cross-platform principle (iOS and Android)

Rule: **the brand lives in the content layer and is identical on both platforms; the navigation layer
follows each system, except the tab bar, which keeps one shape on both (question 7).**

Consequence of question 7: the Android tab bar is drawn by the app (opaque capsule and round create
button), not by the native tabs. To settle in phase 6, in code: either one app-drawn bar on both
platforms (glass material on iOS, as `CentreTabBar` does today, without the system's minimise on
scroll), or the native tabs on iOS and the app-drawn bar on Android (two implementations to keep in
step). The table and the facts below still describe what the system offers.

| Layer                   | What it holds                                                                                                    | iOS                                        | Android                                                                                                  |
| ----------------------- | ---------------------------------------------------------------------------------------------------------------- | ------------------------------------------ | -------------------------------------------------------------------------------------------------------- |
| Content (the brand)     | Colours, display typeface, cards, coat block, sticker badges, mascot, photos, buttons, chips, reactions, spacing | Identical                                  | Identical                                                                                                |
| Navigation (the system) | Tab bar, headers, back, floating controls, sheets, docked action bar                                             | Liquid Glass through the native components | Opaque, tinted with the Uzu palette, system conventions; the tab bar keeps the iPhone shape (question 7) |

Facts checked on 2026-12-04 (Expo SDK 58 documentation, Material components documentation):

- `expo-glass-effect`: `GlassView` and `GlassContainer` are iOS and tvOS only and fall back to a plain
  `View` elsewhere. `mobile/src/components/Material.tsx` already checks availability; Android gets no
  blur today (no `BlurTargetView`).
- Native tabs are stable in SDK 58. On Android they render the platform's Material tabs: five tabs at
  most, icons through `md` (Material Symbols) or `src`, `sf` ignored. No slot for a create button:
  on Android the create action is a separate floating action button. Floating or minimising tabs, the
  search tab and the bottom accessory are iOS 26 features.
- `expo-blur` on Android is stable since SDK 55 but needs a `BlurTargetView` around the blurred content
  and an explicit `blurMethod`; it is efficient only on Android 12 and later. The result is a frosted
  look, not Liquid Glass. Not planned: opaque tonal surfaces instead.
- Material 3 Expressive navigation bar: 64dp high (80dp in Material 3), active indicator 56×32dp,
  three to five destinations. Floating action button: 56dp.
- `@expo/ui` ships Jetpack Compose Material 3 components (sheets, pickers, switches, chips, floating
  action button) to evaluate where the app uses a native control.
- No rounded system typeface was found on Android: the display typeface must be shipped to look the
  same on both platforms. Bricolage Grotesque is under the SIL Open Font License and available as
  `@expo-google-fonts/bricolage-grotesque`.
- Edge-to-edge is enforced from target SDK 35 on Android 15 and cannot be opted out of on Android 16
  with target SDK 36. `android.predictiveBackGestureEnabled` is `false` in `app.config.ts` today.

Consequences for the phases below:

- Phase 2: no platform-specific colour or type token; the navigation tint tokens stay.
- Phase 3: every primitive is drawn by the app and identical on both platforms. Press feedback is the
  scale on iOS and the ripple on Android.
- Phase 6 becomes « Navigation layer per platform »: Liquid Glass on iOS; on Android opaque surfaces
  and the system conventions (back arrow, three-dot menu, sheet handle), with the tab bar keeping the
  iPhone shape.
- Every screen migrated in phase 4 is checked on an Android emulator as well as on the iOS simulator.

## Phase 1 — Charter in the repository

- [x] `docs/adr/0066-ui-charter.md` (template `0000-template.md`) and its line in `docs/adr/README.md`:
      the decision to have one charter, the scales, the rule « a new screen picks a template ».
      Refines ADR 0029, 0030 and 0044; partly supersedes ADR 0058.
- [x] `docs/design/charter.md`: foundations, components, screen templates, action placement, moments,
      do and do not, with the numbers of the charter boards.
- [x] `.claude/skills/uzu-ui/SKILL.md` (project skill, committed): the checklist an agent follows before
      writing or changing a screen or component — pick one of the five templates; tokens only; the three
      control heights; one primary action; the states (loading skeleton of the real size, empty with the
      mascot, error); haptic from the table; large text and reduced motion; screenshots light and dark.
- [x] `CLAUDE.md` « Read before coding »: add the charter. `mobile/README.md`: a « UI » section.
- [x] Lint guards in `mobile/eslint.config.js` (`no-restricted-syntax`): numeric literals for
      `padding*`, `margin*`, `gap`, `fontSize`, `fontWeight`, `borderRadius`, `minHeight` in style
      objects outside `src/theme/` and the primitives; a test that fails on a hex colour outside
      `src/theme/`. Start as warnings, switch to errors at the end of phase 4. Done as warnings;
      errors at the end of phase 4.
- **Done when:** the three documents exist, lint runs with the new rules as warnings, nothing else changes.

## Phase 2 — Tokens (`mobile/src/theme/tokens.ts`, `lib/haptics.ts`)

- [x] `radii.xl = 28`.
- [x] `controlHeights = { sm: 36, md: 44, lg: 52 }` (replaces `controlHeight`); `rowHeights = { md: 56, lg: 68 }`.
- [x] `avatarSizes = { xs: 24, sm: 32, md: 44, lg: 64, xl: 96 }`; `iconSizes = { sm: 16, md: 20, lg: 24, xl: 32 }`.
- [x] `borderWidths = { hairline, thin: 1, control: 1.5 }`; `opacity = { disabled, pressed, veil }`.
- [x] `typography.display` (34/40, 800) and `typography.captionStrong` (13/18, 600).
- [ ] Remove the 21 inline `fontWeight` overrides as the primitives move (phases B and D of the migration plan).
- [x] Colours: `successSoft`, `warningSoft` (light and dark) with their pairs in `theme.test.ts`.
      Dark values landed with A2b (next item).
- [x] Dark values of the charter (section 3.1 of the charter: lighter `background`, `surface`,
      `surfaceMuted`, `border`, `primarySoft`, `infoSoft`, `dangerSoft`, `materialTint`,
      `materialFallback`, `glassTint`) in `darkColors`; the contrast pairs of `theme.test.ts` updated.
- [x] `motion.springs.pop`, `motion.springs.sheet`; `motion.durations = { fast: 140, base: 220, slow: 320 }`.
- [x] `lib/haptics.ts`: `selection`, `impactLight`, `impactMedium`, `success`, `warning`, `error`.
- **Tests:** `src/theme/__tests__/theme.test.ts` extended (contrast of the new pairs, scales exported).
- **Done when:** `npm run typecheck`, `npm run lint`, `npm test` green; no visual change yet.

## Phase 3 — Primitives (`mobile/src/components/`)

Each item: the component, its tests in `components/__tests__/`, its entry in the charter.

- [ ] `Button`: variants `primary`, `tonal`, `plain`, `dangerSoft`, `danger`; sizes `sm`/`md`/`lg`;
      `icon` slot; capsule; disabled as a muted fill instead of an opacity; loading keeps the width.
      The current `secondary` maps to `tonal`.
- [ ] `IconButton` (44 tonal, 44 on material on iOS and 48 on Android, 36 compact) replacing the hand-built round buttons
      (`ActionMenu`, `AgendaButton`, `LocateButton`, `RoundButton`, remove-photo badges).
- [x] `Chip`: one component with `kind` (filter 36, choice 44, floating 44 on `Material`, dog tag 28);
      selected is a filled warm black; `MapChip` removed, `FiltersPill` is now a thin `Chip`;
      `ChipRow` fades at the edge; `SegmentedControl` (gallery only).
- [x] `Badge` tones (`success`, `warning` on their soft pair), `CountBadge`, `StickerBadge` and the `Banner` icons.
- [ ] `Card` variants `plain`, `list`, `media`, `tinted`; `ListGroup` and `ListRow` draw the hairlines
      (replaces 22 `padding: 0` overrides and 9 hand-drawn separators).
- [ ] `SectionHeader` (heading, 24 above, 12 below, optional action).
- [ ] `TextLink` with a 44 pt target.
- [ ] `TextField` at 52; `DateField` and a `SelectField` drawn as fields.
- [ ] `Avatar` takes a size name; `Skeleton` shapes use the same sizes.
- [ ] `EmptyState`: mascot, one primary action; used for every empty list that is a muted line today.
- [ ] `Toast` (confirmation capsule) and `ActionBar` (docked bar on `Material`, keyboard aware).
- [ ] `Mascot`: the five expressions, built from the SVG files of `mobile/assets/brand/`. `react-native-svg` is not a dependency today and is to be added
      (check the Expo SDK 58 documentation), because the charter requires an inline vector mascot,
      never a bitmap.
- [ ] Every interactive primitive goes through `PressableScale`.
- **Done when:** the primitives render in the development-only gallery screen (`mobile/src/devtools/gallery/`, in code since A3 of the migration plan: one file per section, each primitive adds its own), tests green.

## Phase 4 — Screen templates and migration

- [ ] Templates: `DetailScreen`, `FormScreen` (docked primary, blocker reason above it), `ListScreen`,
      `SettingsScreen`. Loading, error and loaded states share the same edges.
- [ ] 4a Tabs: feed (remove the header « Souvenir » button, spacing, one card pattern, full-bleed photos,
      whole card pressable), inbox (friend requests at the top, chips scroll to the edge, count aligned
      with the time), profile (avatar alignment, equal stat tiles, one agenda button placement),
      discover (chip heights, material, notice).
- [ ] 4b Detail: walk, dog, user, organisation, souvenir, care request, care — one header block, fact
      chips instead of key/value cards, actions per the table of the charter (secondary and destructive
      in the « … » menu).
- [ ] 4c Forms: walk, dog, organisation, care request, souvenir, edit profile, carer profile, home area,
      report, review.
- [ ] 4d Lists and settings: friends, agenda, notifications, blocked, members, calendar sync,
      delete account (soft danger for the reversible, filled danger only on the final confirmation).
- [ ] 4e First run: sign-in with the logo, welcome.
- One family per branch and pull request, split by files so that agents can work in parallel.
- **Done when:** lint guards are errors; screenshots of every touched screen in light and dark.

## Phase 5 — Moments and mascot

- [ ] Paw reaction: double tap on a photo, the paw stamps (spring `pop`), the count rolls, medium impact.
- [ ] Joining a walk: the button becomes the success state, success haptic, the date line.
- [ ] Publishing a souvenir, friend accepted, review sent: confirmation capsule and success haptic.
- [ ] Empty states and end of feed with the mascot.
- [ ] Photo viewer: pinch and double-tap zoom.
- [ ] Zoom transition from a feed photo to the souvenir (`Link.AppleZoom` is alpha: evaluate first).
- Every animation honours Reduce Motion.

## Phase 6 — Navigation layer per platform (Liquid Glass on iOS 26 and later, opaque on Android)

- [ ] Tab bar per the decision of phase 0.
- [ ] Stack headers: transparent with the scroll edge effect; header actions through the toolbar API.
- [ ] Sheets: form sheet with detents for the create menu and the filters, to compare with the current
      `@gorhom/bottom-sheet`.
- [ ] No custom background behind bars; no glass on glass; one tinted control per view.
- [ ] Fallbacks: Reduce Transparency and iOS before 26 (solid surface).
- [ ] Android: the app-drawn opaque tab bar (capsule and round create button, question 7), opaque
      sheets and docked bars, the back arrow and predictive back; no blur.
- Check each API in the Expo SDK 58 documentation before use; several are marked alpha.

## Phase 7 — Visual direction layer

The direction is chosen (the mix M, ADR 0066) and the charter describes it: display typeface, coat
blocks, sticker badges, mascot, the paw reaction. The display typeface is installed (ADR 0067,
step A3 of the migration plan); this phase applies what phases 2 to 5 did not cover. Its tasks are written when phase 4
starts.

## Not verified in the review

- The mock-ups of the first round (directions A, B and C) were written to measure and not rendered by
  the reviewer. The images in `docs/design/mockups/` were rendered and looked at one by one.
- The capture ran in Expo Go on iOS 26.0, not iOS 27: Liquid Glass was not seen on the current system.
- Not captured: organisation detail, friends, carer profile, a walk's messages, an anchored menu,
  a true empty state; dark mode for the detail screens.
- Control heights of iOS in points are not published by Apple; the 36/44/52 scale is a choice.
- The app was not run on Android: the Android mock-ups are drawn from the documentation, not from a
  device or an emulator.
- Not found in the documentation: indicator colour, label visibility and badge colour of the native
  tabs on Android; how far the Material bar can be tinted must be tried in code.
