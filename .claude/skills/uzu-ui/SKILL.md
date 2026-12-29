---
name: uzu-ui
description: Rules and checklist for any UI work in the Uzu mobile app (`mobile/`). Use it before creating or changing a screen, a component, a style, a piece of user-facing copy, an animation or a haptic, and when reviewing UI changes. Points to the UI charter `docs/design/charter.md`.
---

# Uzu UI

The reference is [`docs/design/charter.md`](../../../docs/design/charter.md) (ADR 0066). This skill
holds the rules that matter most and the checklist; the charter holds the detail.

**The charter is ahead of the code.** Many tokens and components it names are marked « proposed, not
in code yet » (for example the coat block).
The dark palette of the charter is in `tokens.ts`. The scales of the charter
(`controlHeights`, `avatarSizes`, `iconSizes`, `radii.xl`, `typography.display`, `successSoft`...) are
in `tokens.ts` now, but a component reads them only from its own migration step (`Button`, `IconButton`,
`TextLink` and `PressableScale` since B1; the fields of 4.10 since B5: `TextField`, `DateField`, `DateTimeField`, `SelectField`, `Stepper`, `SwitchRow`; `Chip`, `ChipRow` and `SegmentedControl` since B2, `Chip` has four kinds: filter 36, choice 44, floating 44, dog tag 28; `Mascot`, `CoatBlock` and the mascot of `EmptyState` and `ErrorState` since B7; `Avatar`, `AvatarStack`, `Skeleton` and `Icon` since B6: `size` is a name of the scale, never a number; since B8 the docked `ActionBar`, `Toast` (`useToast`, provider in the root layout), `DogSelector`, `SlotsSummary` and the templates `DetailScreen`, `FormScreen`, `ListScreen`, `SettingsScreen`, which the screens adopt in phase D). Until the migration of `docs/plan-ui-charter.md` adds them:

- use the existing tokens of `mobile/src/theme/tokens.ts` and the components of
  `mobile/src/components/`;
- do not invent a local value to imitate a proposed token (no literal `36`, no hex colour, no local
  constant named like a future token);
- flag the gap in your report: what the charter wants, what you used instead.

If your task is to add a proposed token or component, add it in `src/theme/` or `src/components/`
with its test, exactly as the charter describes it.

## Read first

1. `docs/design/charter.md`: sections 2 (principles), 5 (templates) and the components you touch.
2. The mock-up of the nearest screen in `docs/design/mockups/` (iOS and Android). The screens match
   their mock-ups (owner decision in issue #81: the mock-up wins); the charter holds the values and
   the accepted differences (section 13). A block no mock-up draws is drawn first and approved by
   the owner before it is coded.
3. The ADRs that fix the place of what you touch: 0029 (materials, menus), 0054 (map: search and
   chips in the bottom panel), 0058, 0066 and 0068 (tab bar, create button), 0030 and 0044 (palette, logo).

## Workflow

1. **Find the template.** Detail, form, list and feed, settings, or map (charter section 5). A new
   screen picks one; it invents no new layout.
2. **Reuse the primitives.** Search `mobile/src/components/` before writing a component. The charter
   names the existing file for each component (section 4).
3. **Tokens only.** Colours from `useTheme().colors`, spacing, radii, typography roles, motion and
   shadows from the theme. No literal colour, size, radius, weight or duration.
4. **Both platforms.** The content layer is identical on iOS and Android. The navigation layer
   follows the platform (charter section 9). Headers come from `stackScreenOptions`, `formHeaderOptions` and `backItemOptions` (`src/lib/stackHeader.tsx`): never a custom `headerLeft` view on iOS (iOS 26 puts it in a glass capsule that ignores the theme); use a native header item. Press feedback: scale on iOS, ripple on Android (both from `PressableScale`, the only press primitive).
5. **States.** Loading (skeleton of the real size), empty (mascot « curious », one sentence, at most
   one primary button), error, disabled (with its reason), and for lists the end « Tu es à jour. ».
6. **Accessibility.** Targets 44 on iOS and 48 on Android, French labels on icon buttons, 130 %
   text, Reduce Motion, Reduce Transparency, colour never the only cue.
7. **Copy.** French, « tu », in `src/strings/fr.ts`. Dog vocabulary at most once per screen, only in a
   greeting, caption or empty state.
8. **Check and report** (below).

## Hard rules

1. One primary (fawn filled) button per screen. On a form or a detail screen it is docked at the
   bottom; a disabled primary shows its reason just above it.
2. A pair of buttons is tonal + primary, never two primary.
3. Filled red only for an irreversible action, in its confirmation. Reversible: soft danger. In a
   list: plain red text.
4. Control heights 36, 44 or 52 only. Rows 56 or 68. Fields 52.
5. A card that only navigates has no button: the whole card is the target.
6. A list is one grouped card with inset hairlines, not one card per row.
7. Section title: `heading`, 24 above, 12 below, outside the card.
8. At most one coat block, two sticker badges (`StickerBadge`) and one mascot per screen. A count is a `CountBadge`.
9. A walk never shows a cover photo: it shows its map and pin. The profile has no cover photo in new
   designs (its removal from the app, with the erasure of the photos already uploaded, needs a
   specification line first).
10. Selected chip: warm-black fill in light, `pro` fill in dark (`Chip`; a row is a `ChipRow`, which scrolls with a fade at the edge, never clipped). A choice between two named options is a `SegmentedControl`.
11. Glass only on the floating navigation layer on iOS; never on content; never on Android.
12. Never move a control whose place an ADR fixes (tab bar, create button, map search and chips)
    without a new ADR.
13. Display typeface (Bricolage Grotesque, installed: ADR 0067) only for screen titles, coat
    block titles, big numbers and the name on a dog tile (`tileTitle`). `Text` is the only place that chooses it: the roles `display` and
    `title` use it, `face="display"` is for a coat block title and a big number, nowhere else.
14. Nothing outside the specification: product ideas seen in the mock-ups (weekly rhythm, memories, weekly recap) are not built. The feed greeting with a count (what is new
    since the member's last visit) is decided but waits for its specification line.

## Quick reference

| Scale | Values | Existing token today |
|---|---|---|
| Spacing | inset 16 · sections 24 · title to content 12 · cards 12 · card padding 16 · inside 8 | `spacing` |
| Radii | 8 thumbnail · 12 field, photo in card · 20 card · 28 coat block, sheet · capsule | `radii.xl` (28) |
| Control heights | 36 compact · 44 standard · 52 primary and fields | `controlHeights` (36 · 44 · 52) |
| Chips | filter 36 · form choice 44 with a check · floating 44 on `Material` · dog tag 28 (not a button) · segmented track 44, segments 36 | `Chip` `kind`, `ChipRow`, `SegmentedControl`, `dogTag` |
| Rows | 56 one line · 68 avatar and two lines | `rowHeights`; `ListGroup` and `ListRow` draw them, `SectionHeader` the titles, `Card` has the variants `plain`, `list`, `media`, `tinted` |
| Fields | 52 at least, radius 12, border 1.5; label above, `optional` prop for « Facultatif », placeholder = an example, helper = a rule (replaced by the error); date, time, select with an icon at the right; stepper = field + two 44 buttons; switch row 56 | `TextField`, `DateField`, `DateTimeField` (`FieldRow` for side by side), `SelectField`, `Stepper`, `SwitchRow` |
| Mascot | 44 small form · 56 next to a line of text · 96 empty state | `mascotSizes` (`Mascot` `size` `sm`, `md`, `lg`), `mascotColors`; `coatBlock` (strip 96) |
| Avatars | 24 `xs` · 32 `sm` · 44 `md` (default) · 64 `lg` · 96 `xl`; person = initials on sand, dog = paw on sand (`kind="dog"`); `AvatarStack` `xs` by default; skeletons use the same names | `avatarSizes`, `Avatar` (`size="md"`), `AvatarStack`, `SkeletonAvatar`, `SkeletonText` |
| Icons | 16 `sm` · 20 `md` · 24 `lg` (default) · 32 `xl` | `iconSizes`, `Icon` (`size="lg"`) |
| Tab bar | floating capsule 64, padding 4, 16 from the sides; « + » 56 at its right, 10 apart; 12 above the system navigation; tab screens scroll under it | `TabBar`, `tabBar`, `createButtonSize`; `useTabBarInset()` for a tab screen's bottom inset (`Screen` reads it), `useHideTabBar(open)` for a sheet inside a tab screen |
| Touch target | 44 iOS · 48 Android | `touchTarget` (44 iOS, 48 Android), read by `Button`, `TextLink`, `IconButton` through `lib/touchTarget.ts` |
| Buttons | primary, tonal, plain, dangerSoft, danger × 36 / 44 / 52; onBanner (44, only inside a `Banner`, which draws it); `icon`; `IconButton` tonal, on material, compact; `TextLink` | `Button` (`variant`, `size`, `icon`), `IconButton`, `TextLink`, `buttonLabels`, `buttonPaddings` |
| Type | display 34/40 (`displayCompact` 30/34 for the feed greeting only) · title 28/34 · heading 22/28 · subheading 17/24 · body 16/22 · label 15/20 · detail 15/20 regular (a row value, the commune) · caption 13/18 · captionStrong 13/18 · tileTitle 18/22 (dog tile name, display face) | `typography` (with `display` and `captionStrong`), `fonts`, `displayLetterSpacing` (the display face is chosen by `Text`), `buttonLabels` |
| Docked bar and templates | primary 52 docked, reason above it (`caption`), tonal + primary, stacks at 130 %; toast 4 s (7 s with an action: « Annuler », « Écrire »); dog selector avatars 44 with ring 2 and check 20; slots 32, at most 8 then « +N » | `ActionBar` (through `Screen` `footer` or a template's `actionBar`), `Toast`, `DogSelector`, `SlotsSummary`, `avatarMarks`, `templates/*` |
| Sheet | opaque `surface`, top radius 28, handle 32 × 4, dimmed backdrop; `@gorhom/bottom-sheet` kept (ADR 0070) | `sheetChrome` from `SheetChrome.tsx` (`{...sheetChrome}` on the `BottomSheet`), `sheet` tokens |
| Motion | press 0.96 · 140 selection · 220 menu, sheet · 320 success | `motion.durations` (`fast` 140 · `base` 220 · `slow` 320), `motion.springs` (`pop`, `sheet`) |
| Haptics | selection tick · medium impact (paw) · success · error | `haptics`: `selection`, `impactLight`, `impactMedium`, `success`, `warning`, `error` |

Colour roles: `primary` fawn for the one action and active states; `primarySoft` for tonal;
`text` warm black for selected chips; `infoSoft` sand for fallbacks and the sand coat block;
`danger` only as described above. White text only on `primary`, `danger` or a darkened photo.

Dark theme: the background is a warm dark grey (not black). Coat blocks stay dark (`primarySoft` or
`surfaceMuted`; the button and the accents carry the colour), cards have no shadow and no border, the
selected chip is `pro`. The mascot drawings are in `mobile/assets/brand/` (`mascot-*.svg`), drawn by `Mascot` (`npm run mascot:generate` after changing them). A coat block is `CoatBlock` (`coat` fawn, warmBlack or sand; its button colours are `coatButton` and `onCoatButton`).

## Checklist before reporting

- [ ] The screen follows one template; the components come from `src/components/` or the charter.
- [ ] No literal colour, size, radius, weight or duration added outside `src/theme/`: the lint guards are errors and no file is exempt (the allow list of the colour test is empty).
- [ ] One primary button, docked when the template says so; destructive actions as in rule 3.
- [ ] Heights, rows, avatars and icons on their scales (or the gap flagged).
- [ ] Loading, empty, error and disabled states present.
- [ ] Haptics and motion from the charter table; Reduce Motion honoured.
- [ ] Targets and labels; checked at 130 % text and in dark mode.
- [ ] Copy in French with « tu », in `src/strings/fr.ts`.
- [ ] Type check, lint and tests green in `mobile/` (`npm run typecheck`, `npm run lint`, `npm test`).
- [ ] Looked at on the iOS simulator and, when possible, an Android emulator.

## What to put in the report

- **Deviations from the charter:** each rule not followed, why, and whether it needs an ADR.
- **Gaps:** each proposed token or component you needed, and the existing one you used instead.
- **Not verified:** what you could not check (dark mode, large text, a platform, a state).
- **Where it ran:** iOS simulator, Android emulator, or not run at all. Never write that something
  was checked on a platform where it was not run.
