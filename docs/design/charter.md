# Uzu UI charter

- **Version:** 1.0, 04/12/2026
- **Decision record:** [ADR 0066](../adr/0066-ui-charter.md)
- **Migration plan:** [plan-ui-charter.md](../plan-ui-charter.md)
- **Agent skill:** [`.claude/skills/uzu-ui/SKILL.md`](../../.claude/skills/uzu-ui/SKILL.md)

## 1. Purpose, status and how to use it

This document is the reference for every screen, component, style, animation and piece of copy of the
mobile app (`mobile/`). A new screen picks one of the templates of section 5 and builds it from the
components of section 4, with the numbers of section 3. It should need no back-and-forth on sizes,
weights or placement.

**The charter is ahead of the code.** It was written on 04/12/2026 from a UI/UX review and from drawn
mock-ups. The app does not implement it yet. Many tokens and components named here do not exist.
Until the migration of [plan-ui-charter.md](../plan-ui-charter.md) adds them:

- use the existing tokens of `mobile/src/theme/tokens.ts` and the existing components of
  `mobile/src/components/`;
- never invent a local value to match a proposed token (no literal `36`, no hex colour);
- flag the gap in your report: which proposed token or component you needed and what you used instead.

**Who reads it.**

- Humans: sections 2, 5 and 6 give the picture; section 11 is the checklist.
- Agents: follow the `uzu-ui` skill, which points here for detail.

**How a rule changes.** A rule of this charter changes through a new ADR that names the rule and the
reason, then an edit of this file in the same pull request. A screen that departs from the charter
without an ADR is a defect. A control whose place an ADR fixes is never moved by the charter alone.

**Legend used in the tables.**

| Mark | Meaning |
|---|---|
| **Decided** | Decision of the owner (04/12/2026) or of an accepted ADR. Changing it needs an ADR. |
| **Default** | Working default proposed to the owner and not contradicted. Open to change; see [open questions](../open-questions.md). |
| **In code** | Exists today in `tokens.ts` or `mobile/src/components/` (checked on 04/12/2026). |
| **Proposed** | Part of the charter, **not in code yet**. Added by the migration plan. |

## 2. Principles

1. **The mix « M — Verre et pelage ».** The calm, airy frame of direction A, the character of
   direction B, in a controlled dose: one strong element per screen. **Decided.**
2. **Two layers.**
   - The **content layer** is the brand: colours, display typeface, cards, coat block, sticker badges,
     mascot, photos, buttons, chips, reactions, spacing. It is drawn by the app and is **identical on
     iOS and Android**.
   - The **navigation layer** is the system's: headers, back, floating controls, sheets, docked action
     bar. Its shape follows each platform, its tint stays warm. **One exception:** the tab bar keeps
     the same shape on both platforms (section 9). **Decided.**
3. **One strong element per screen.** At most one coat block, at most two sticker badges, the mascot
   at most once. Everything else stays quiet: cream cards, system body text, soft shadows.
4. **One primary action per screen.** One fawn filled button. On a form or a detail screen it is
   docked at the bottom.
5. **Never move a control whose place an ADR fixes without a new ADR.** Example: the map search field
   and filter chips stay in the bottom panel (ADR 0054).
6. **A walk never has a cover photo.** It always shows its map and pin. **Decided.**
7. **Tokens only.** No literal colour, size, radius, weight or duration outside `src/theme/` and the
   primitives.

## 3. Foundations

### 3.1 Colour roles

Existing roles. Light values are copied from `tokens.ts`. The **dark values are the charter's**
(**Decided**, 04/12/2026): the dark theme uses a warm dark grey instead of the near-black of today,
because a deep black next to a vivid colour tires the eye. The whole dark surface scale moves together.
These dark values are **in code** since the pull request A2b (`tokens.ts`, `darkColors`).

| Token | Light | Dark | Use | Status |
|---|---|---|---|---|
| `background` | `#FBF6EC` | `#1E1A17` | Screen background | In code |
| `surface` | `#FFFDF9` | `#2A2420` | Cards, fields, sheets, opaque bars on Android | In code |
| `surfaceMuted` | `#F3EADC` | `#362F29` | Unselected filter chip, segmented track, disabled button fill, quiet cells | In code |
| `border` | `#E3D3BC` | `#4D4239` | Field border, hairlines inside a grouped card | In code |
| `text` | `#1F1A17` | `#F6EEE2` | Body text; selected chip fill in light (warm black) | In code |
| `textMuted` | `#62564A` | `#BFAE9A` | Captions, labels of secondary information, disabled label | In code |
| `primary` | `#9C5626` | `#E0A06C` | Fawn: the one primary button, links, active states, fawn coat block | In code |
| `onPrimary` | `#FFFFFF` | `#24140A` | Text and icons on `primary` | In code |
| `primarySoft` | `#F5E8D7` | `#453222` | Tonal button, tinted card, dog tag; in dark also the fawn coat block and the active tab pill | In code |
| `pro` | `#1F1A17` | `#F3EADB` | Warm-black coat block, « Pro » badge; in dark also the selected chip fill | In code |
| `onPro` | `#FBF6EC` | `#1F1A17` | Text on `pro` | In code |
| `danger` | `#A8322A` | `#F2B3A8` | Destructive text, filled danger button (irreversible only), tab bar count badge | In code |
| `onDanger` | `#FFFFFF` | `#5A1610` | Text on `danger` | In code |
| `dangerSoft` | `#F8E0D9` | `#542922` | Soft danger button and banner | In code |
| `success` | `#4A6326` | `#B5CC8A` | Success text and icons | In code |
| `warning` | `#7A4F00` | `#EEC36E` | Warning text and icons | In code |
| `info` | `#5C3A1C` | `#E9C9A0` | Text on `infoSoft` | In code |
| `infoSoft` | `#E9C9A0` | `#46382B` | Sand: information banner, sand coat block, avatar fallback, logo background; in dark also the sticker badge fill | In code |
| `coatButton`, `onCoatButton` | `#3A291B`, `#E9C9A0` (sand) | `#453222` (= `primarySoft`), `#E0A06C` (= `primary`) | Fill and label of the button inside a warm-black coat block (section 4.7); contrast 8.8 in light and 5.4 in dark, asserted in the test file | In code |
| `materialTint`, `materialFallback`, `glassTint`, `glassEdge`, `separator` | see `tokens.ts` | see `tokens.ts`; `materialTint`, `materialFallback` and `glassTint` change with the dark surfaces (table below) | Navigation layer only (section 3.7) | In code |
| `pinCarer`, `pinBusiness`, `pinClub`, `pinRequest` and their `on*` | see `tokens.ts` | see `tokens.ts` | Map markers (ADR 0054) | In code |

Soft pairs:

| Token | Light | Dark | Pair | Use | Status |
|---|---|---|---|---|---|
| `successSoft` | `#E4ECD3` (In code) | `#333D25` (Decided) | `success` on it | « Inscrit » capsule, success badge | In code (light and dark) |
| `warningSoft` | `#F6E3B8` (In code) | `#493A1E` (Decided) | `warning` on it | « Bientôt complet » badge, warning banner | In code (light and dark) |

**Dark palette of the charter** (**Decided**, 04/12/2026; **in code** since A2b). The owner looked at dark
mock-ups and asked for a lighter background: a deep black next to a vivid colour tires the eye. The value
before A2b on the left, the charter's value (now in `tokens.ts`) on the right:

| Token | Before A2b | Charter (dark), in code |
|---|---|---|
| `background` | `#14100D` | `#1E1A17` |
| `surface` | `#201914` | `#2A2420` |
| `surfaceMuted` | `#2C231C` | `#362F29` |
| `border` | `#43372D` | `#4D4239` |
| `primarySoft` | `#3A291B` | `#453222` |
| `infoSoft` | `#3B2E22` | `#46382B` |
| `dangerSoft` | `#4A201A` | `#542922` |
| `materialTint` | `#201914A6` | `#2A2420A6` |
| `materialFallback` | `#201914F2` | `#2A2420F2` |
| `glassTint` | `#14100D40` | `#1E1A1740` |
| `successSoft` | `#2C231C` (provisional) | `#333D25` |
| `warningSoft` | `#2C231C` (provisional) | `#493A1E` |

Unchanged in dark: `text` `#F6EEE2`, `textMuted` `#BFAE9A`, `primary` `#E0A06C`, `onPrimary` `#24140A`,
`pro` `#F3EADB`, `onPro` `#1F1A17`, `danger` `#F2B3A8`, `onDanger` `#5A1610`, `success` `#B5CC8A`,
`warning` `#EEC36E`, `info` `#E9C9A0`, `separator`, `glassEdge`, the pin colours. A2b (phase 2 of
[plan-ui-charter.md](../plan-ui-charter.md)) changed the dark values of `tokens.ts` and the contrast
checks of `src/theme/__tests__/theme.test.ts` with them.

**Contrast rules.**

- Text reaches 4.5:1 on its background; text of 24 pt and more, and meaningful icons, reach 3:1.
  `__tests__/theme.test.ts` checks them.
- `textMuted` is the lightest grey allowed for text on the light backgrounds.
- White text only on `primary`, `danger`, or a darkened photo; off-white only on `pro`.
- Ratios computed while writing this charter (WCAG formula, light theme; all of them are now asserted in the test file, in light and dark):

| Pair | Ratio |
|---|---|
| `onPrimary` on `primary` | 5.57 |
| `primary` on `primarySoft` (tonal button) | 4.61 |
| `textMuted` on `background` | 6.61 |
| `textMuted` on `surfaceMuted` | 5.97 |
| `onPro` on `pro` | 16.0 |
| `text` on `infoSoft` | 10.94 |
| `danger` on `dangerSoft` | 5.28 |
| `success` on `successSoft` | 5.55 |
| `warning` on `warningSoft` | 5.63 |

Dark theme, with the dark values of the charter (WCAG formula; asserted in the test file since A2b). Every text
pair meets 4.5:1:

| Pair | Ratio |
|---|---|
| `text` on `background` | 15.0 |
| `text` on `surface` | 13.3 |
| `text` on `surfaceMuted` | 11.4 |
| `textMuted` on `background` | 8.0 |
| `textMuted` on `surface` | 7.1 |
| `textMuted` on `surfaceMuted` | 6.1 |
| `primary` on `background` | 7.8 |
| `primary` on `surface` | 6.9 |
| `primary` on `surfaceMuted` | 5.9 |
| `primary` on `primarySoft` | 5.4 |
| `text` on `primarySoft` | 10.5 |
| `textMuted` on `primarySoft` | 5.6 |
| `onPrimary` on `primary` | 8.0 |
| `onPro` on `pro` | 14.5 |
| `text` on `infoSoft` | 9.8 |
| `info` on `infoSoft` | 7.2 |
| `success` on `successSoft` | 6.5 |
| `warning` on `warningSoft` | 6.6 |
| `danger` on `dangerSoft` | 6.9 |
| `onDanger` on `danger` | 7.6 |

**Colour rules.**

1. One filled fawn action per screen.
2. Filled red is reserved for the irreversible (delete an account, a dog), and appears only in the
   confirmation step. The reversible uses soft danger or plain danger text.
3. A selected chip is filled warm black in light (`text` fill, `background` label) and `pro` in dark
   (`pro` fill, `onPro` label): it must not read as a simple outline.
4. Colour is never the only cue: a selected state also has a fill change or a check, a status has a
   label, a pin has a glyph.

### 3.2 Typography

Body text uses the system font (San Francisco on iOS, Roboto on Android). The display typeface is
**Bricolage Grotesque** (**Decided**), shipped with the app (SIL Open Font License,
`@expo-google-fonts/bricolage-grotesque`, weights 700 and 800). It is **in code**: loaded at run time
with the splash screen held, and chosen in one place, `Text` ([ADR 0067](../adr/0067-display-typeface-loading.md)).

| Role | Size / line height | Weight | Face | Use | Status |
|---|---|---|---|---|---|
| `display` | 34 / 40 | 800 | Display | Title of a tab screen (feed greeting, « Discussions »), big numbers | In code |
| `title` | 28 / 34 | 700 (800 in the display face) | Display | Title of a detail screen (walk, dog, profile name) | In code |
| `heading` | 22 / 28 | 700 | System | Section title | In code |
| `subheading` | 17 / 24 | 600 | System | Card title, person or dog name, row title | In code |
| `body` | 16 / 22 | 400 | System | Running text (**Decided**: 16, not 17) | In code |
| `label` | 15 / 20 | 600 | System | Button label (44), field label | In code |
| `caption` | 13 / 18 | 400 | System | Metadata, helper text, time | In code |
| `captionStrong` | 13 / 18 | 600 | System | Badge, overline (kicker), « Facultatif » | In code |

Where the display face is allowed, and nowhere else:

| Place | Metrics | Weight |
|---|---|---|
| Screen title (tab) | `display` 34 / 40 | 800 |
| Detail screen title | `title` 28 / 34 | 800 |
| Title of a coat block | 22 / 28 (`heading` metrics) | 800 |
| Big number (date and time in the rendez-vous block, a figure) | 28 / 34 (`title` metrics) | 800 |

Rules:

- Letter spacing of the display face: −0.02 em (about −0.7 at 34). **In code** (`Text` multiplies the size by `displayLetterSpacing`).
- No weight override case by case: pick the role. The review counted 21 inline `fontWeight` overrides.
- Button sizes have their own label sizes (section 4.1); they are not new roles.
- Every text scales with the system text size (section 10).
- If the display font fails to load (or has not answered after 4 seconds), the system font is used
  with the metrics and weights of the tokens (`title` falls back to 700), without the letter spacing.
  **In code.**
- `Text` is the only place that chooses the face: `display` and `title` use it, and `face="display"`
  puts another role in it for the two other places of the table above.

### 3.3 Spacing and layout

The scale is unchanged: `spacing` = 4 · 8 · 12 · 16 · 24 · 32 (**In code**). Usage is fixed:

| Gap | Value | Token |
|---|---|---|
| Screen inset (left and right) | 16 | `spacing.lg` |
| Between two sections | 24 | `spacing.xl` |
| Section title to its content | 12 | `spacing.md` |
| Between two cards | 12 | `spacing.md` |
| Card padding | 16 | `spacing.lg` |
| Between elements inside a card | 8 | `spacing.sm` |
| Icon to text | 8 | `spacing.sm` |
| 4 and 32 | no fixed use | `spacing.xs`, `spacing.xxl` |

Today the review measured 16 between sections, and 8, 12 or 16 between a title and its content
depending on the screen.

### 3.4 Radii

| Token | Value | Use | Status |
|---|---|---|---|
| `radii.sm` | 8 | Thumbnails, inner elements | In code |
| `radii.md` | 12 | Fields, photos and map strips inside a card or block | In code |
| `radii.lg` | 20 | Cards, grouped list cards | In code |
| `radii.xl` | 28 | Coat blocks, sheets, the sheet rising over a map | In code |
| `radii.pill` | 999 | Every button, chip, badge, segmented control, tab bar capsule | In code |

**Concentric rule:** inner radius = outer radius − inner padding. A card of 20 with an 8 padding holds
an element of 12; a coat block of 28 with a 16 padding holds a map strip of 12.

### 3.5 Sizes

Control heights, three only:

| Token | Value | Use | Status |
|---|---|---|---|
| `controlHeights.sm` | 36 | Filter chips, actions inside a row or a card, segments of a segmented control | In code |
| `controlHeights.md` | 44 | Secondary buttons, icon buttons, floating controls, form choice chips, segmented track | In code |
| `controlHeights.lg` | 52 | The primary action, fields | In code |

`controlHeights` replaces the former single `controlHeight = 44`: its callers now read
`controlHeights.md`. The review measured 36, 40, 44, 48, 52, 56 and 64 for controls of the same family.

Exception: the round create button is 56 (section 4.18), the token `createButtonSize` (**In code**).
The tab bar's own measures (capsule 64, padding 4, gap 10 to the create button, 12 above the system
navigation) are the token `tabBar` (**In code**, ADR 0068).

Row heights:

| Token | Value | Use | Status |
|---|---|---|---|
| `rowHeights.md` | 56 | One line of text (settings row, switch row) | In code |
| `rowHeights.lg` | 68 | Avatar 44 and two lines (person, dog, conversation) | In code |

Avatar sizes:

| Token | Value | Use | Status |
|---|---|---|---|
| `avatarSizes.xs` | 24 | Stack, label | In code |
| `avatarSizes.sm` | 32 | Message bubble, comment, participant slot | In code |
| `avatarSizes.md` | 44 | List row, author of a souvenir, organiser, dog selector | In code |
| `avatarSizes.lg` | 64 | Dog card | In code |
| `avatarSizes.xl` | 96 | Profile header | In code |

`Avatar` and `AvatarStack` take the size as a name of `avatarSizes` (`md` by default, `xs` for a
stack) and `Icon` takes a name of `iconSizes` (`lg` by default): no numeric size is passed any more
(**In code**, B6). The sizes in use before (20 to 120) were moved to the nearest value of the scale.

Icon sizes (stroke icons, 24 grid, stroke 1.8, round caps; never an emoji or an icon font):

| Token | Value | Use | Status |
|---|---|---|---|
| `iconSizes.sm` | 16 | In a caption or a badge | In code |
| `iconSizes.md` | 20 | In a button or a chip | In code |
| `iconSizes.lg` | 24 | Navigation, tabs, row icon | In code |
| `iconSizes.xl` | 32 | Highlight | In code |

Touch targets:

| Platform | Minimum target | Note |
|---|---|---|
| iOS | 44 × 44 | Apple HIG |
| Android | 48 × 48 | Material |
| Tokens | `touchTargets = { ios: 44, android: 48 }` and `touchTarget` (the value of the running platform) | **In code**; `Button`, `TextLink` and `IconButton` read the platform when they render (`lib/touchTarget.ts`) |
| Token today | `minTouchSize = 48` | **In code**, applied on both platforms; `touchTarget` replaces it once its callers have moved (phase B) |

A control drawn at 36 keeps a target of at least 44 (48 on Android) through `hitSlop` or padding.

Other scales (**In code**; `Button`, `IconButton` and `PressableScale` read `opacity` and `buttonPaddings`, `Chip` reads `dogTag`, nothing else reads them yet):

| Token | Value | Use |
|---|---|---|
| `dogTag.height`, `dogTag.thumbnail` | 28, 20 | The dog tag chip (section 4.4) and its thumbnail |
| `avatarMarks.ring`, `avatarMarks.check` | 2, 20 | Fawn ring of a chosen dog (dog selector) or of the member's own dog (slots summary); check disc of a chosen dog. **In code** (B8) |
| `borderWidths.hairline` | `StyleSheet.hairlineWidth` | Hairline between rows, under a bar |
| `borderWidths.thin` | 1 | Border of a card, a chip, an opaque Android capsule |
| `borderWidths.control` | 1.5 | Border of a field or a control that must read as a control |
| `statusDot.size`, `statusDot.inset` | 10, 6 | The red dot on the round « Agenda » button (a walk or a care within 24 hours), drawn with a `borderWidths.control` ring in `background`. **In code** (D5) |
| `grabber.width`, `grabber.height`, `grabber.sideSlop` | 36, 5, 80 | The grabber of a bottom panel (section 5.5) and how far its touch area stretches sideways. **In code** (D5) |
| `opacity.disabled` | 0.5 | A disabled control that keeps its look |
| `opacity.pressed` | 0.85 | A pressed row, card or image |
| `opacity.veil` | 0.5 | A veil over a surface |
| `opacity.ripple` | 0.12 | The tint of an Android ripple: the control's foreground colour at 12 % (Material). **In code** |
| `buttonPaddings` | `sm` 14, `md` 18, `lg` 24 | Horizontal padding of the three button sizes (section 4.1). **In code** |

The three opacities are the values the app already used most (disabled 0.5 in `Button` and `Chip`,
pressed 0.85 in `Button` and `ParticipantsCard`, veil 0.5 for the panel's background layer), so that
adopting them changes nothing. There is no dark veil over a photo in the app today: `veil` has no
photo-specific value yet.

### 3.6 Shadows

| Token | Use | Status |
|---|---|---|
| `shadows.floating` | Floating control drawn without Liquid Glass | In code |
| `shadows.menu` | Menu open under its pill | In code |
| `shadows.panel` | Sliding panel, docked bar (casts upwards) | In code |
| `shadows.card` | Content cards: very soft, two layers in the mock-ups (`0 1px 2px` at 6 %, `0 6px 16px` at 5 %, warm black). One React Native shadow approximates them: `#1F1A17`, opacity 0.08, radius 8, offset 0 / 4, Android elevation 2 | In code (`Card` reads it; `darkShadows.card` is none) |

Rules:

- In light, content cards have no border and the soft `card` shadow. One React Native shadow
  approximates the two layers (values in the table above).
- Hard shadows exist only on sticker badges (section 4.5). Nothing else gets a hard shadow or an
  outline.
- **Dark mode (Decided):** the soft card shadow is a light-theme rule only. In dark a card has no
  shadow and no border: it is read by its lighter `surface` on the `background`.
- **Dark materials (Decided, in code since A2b):** `materialTint` `#2A2420A6`, `materialFallback`
  `#2A2420F2` and `glassTint` `#1E1A1740` follow the lifted dark surfaces (section 3.1). The navigation
  layer in dark is described in section 4.18.

### 3.7 Materials

| Context | iOS | Android |
|---|---|---|
| Tab bar | Glass capsule (Liquid Glass on iOS 26 and later) | Opaque `surface` capsule, 1 px `border`, soft shadow; no blur |
| Floating controls over the map or a photo | Glass circle 44 | Opaque `surface` circle 48 with shadow |
| Compact header after scroll | Glass bar | Opaque small top app bar with a hairline |
| Docked action bar | Glass bar | Opaque `surface`, 1 px top hairline, upward shadow |
| Sheets | System sheet material | Opaque `surface`, drag handle |
| Content (cards, blocks, lists) | Never glass | Never glass |

Rules:

- Glass only for the floating navigation and control layer. Never on content, never glass on glass.
- `mobile/src/components/Material.tsx` (**In code**) already chooses: Liquid Glass on iOS 26 and later,
  blur under a tint on older iOS, a nearly opaque background on Android and the web, opaque with
  Reduce Transparency.
- No custom background behind system bars.
- Android: no `expo-blur`, no imitation of glass. Opaque tonal surfaces only.

## 4. Components

Each component lists the existing file it maps to (checked with a listing of `mobile/src/components/`
on 04/12/2026) or « new ».

### 4.1 Button

- **Purpose:** an action. Capsule, label in sentence case, verb first.
- **Maps to:** `Button.tsx`. **In code** (migration step B1): variants `primary`, `tonal`, `plain`,
  `dangerSoft`, `danger`; sizes `sm`, `md` (default), `lg`; capsule; `icon`; the former `secondary` is
  now `tonal`, with no alias.

| Variant | Fill | Label | Use |
|---|---|---|---|
| `primary` | `primary` | `onPrimary` | The one primary action of the screen |
| `tonal` | `primarySoft` | `primary` | Secondary action; replaces the outlined button |
| `plain` | none | `primary` | Low-emphasis action, text link in a row; target 44 |
| `dangerSoft` | `dangerSoft` | `danger` | Reversible destructive action (« Retirer ma zone ») |
| `danger` | `danger` | `onDanger` | Irreversible action, in its confirmation only (« Supprimer mon compte ») |
| On a coat block | Light: `background` on fawn; on warm black a dark tonal `#3A291B` (needs a token, Proposed). Dark: `primary` on fawn; `tonal` with a 1 px `primary` outline at 40 % on warm black | Light: `text` on fawn; sand on warm black. Dark: as the `primary` and `tonal` variants | The button inside a coat block (section 4.7) |

| Size | Height | Label | Horizontal padding |
|---|---|---|---|
| `sm` | 36 | 14 / 600 | 14 |
| `md` | 44 | 15 / 600 | 18 |
| `lg` | 52 | 17 / 600 | 24 |

- **States:** normal; pressed (scale 0.96 on iOS, ripple on Android); disabled (`surfaceMuted` fill,
  `textMuted` label, no transparency); loading (spinner in place of the label, width unchanged).
- **Icon:** 20, left of the label, gap 8.
- **Touch target:** `sm` (36) and `md` (44, 48 on Android) are lifted to `touchTarget` with `hitSlop`,
  without moving the layout; the width is at least `touchTarget`.
- **Loading:** the label stays in the layout, invisible and hidden from the screen reader, under the
  spinner, so the width does not change; the button reports `busy` and keeps its own fill.
- **Do:** one `primary` per screen; a pair is `tonal` + `primary`.
- **Do not:** two `primary` buttons; a filled red button in a list; a button inside a card that only
  navigates (the whole card is the target).

### 4.2 IconButton

- **Maps to:** `IconButton.tsx`. **In code** (migration step B1). Replaces the hand-built round
  buttons in `ActionMenu.tsx`, `AgendaButton.tsx` (both variants, since D5: tonal in a header, on
  material over a map) and `discover/shared.tsx` (`LocateButton`); the remove-photo badges are not
  moved yet.

| Variant | Size | Look |
|---|---|---|
| Tonal | 44 | `primarySoft` circle, `primary` icon 20 |
| On material | 44 on iOS, 48 on Android | Glass circle (iOS) or opaque `surface` circle with shadow (Android), over a map or photo |
| Compact | 36, target 44 | Quiet circle inside a card header (« … ») |

- Every icon button has an accessibility label in French (« Retour », « Plus d'actions », « Agenda »);
  the prop is required.
- The box that takes the press is at least `touchTarget` (44 iOS, 48 Android) whatever the circle
  drawn in it. The compact circle is `surfaceMuted` with a `text` icon 20 (the charter said only
  « quiet circle »). On Android the material circle is `Material`'s solid surface (`materialFallback`,
  nearly opaque) with the floating shadow.

### 4.3 TextLink

- **Maps to:** `TextLink.tsx` (before: a `Pressable` around a `Text`). Role `link` by default, `button` for an action on the screen.
- **In code** (migration step B1), exported from the barrel; the hand-made text links of the screens
  move to it in phase D.
- `label` metrics, `primary` colour, target at least 44 high. Used for « Annuler l'invitation »,
  « Signaler », legal links. The review found several under 44.

### 4.4 Chip

- **Maps to:** `Chip.tsx` (**In code**: one `Chip` with `kind` `filter`, `choice`, `floating` or `tag`,
  an optional `icon`, `leading` element, `trailingIcon` and `count`; `ChipFace` is the same drawing
  without the touch, for a control that opens a menu of its own; `ChipRow` is the scrolling row with
  its fade). `MapFilterChips.tsx`, `FeedFilterChips.tsx`, `InboxFilters.tsx`, `ChoiceGroup` and
  `TagList.tsx` are built on it; `MenuPill.tsx` draws its pill with `ChipFace`.

| Kind | Height | Unselected | Selected |
|---|---|---|---|
| Filter | 36 | `surfaceMuted` fill, `text` label, no border | Light: `text` fill, `background` label. Dark: `pro` fill, `onPro` label |
| Form choice | 44 | same | same, plus a check icon 20 |
| Floating (on the map material) | 44 | on `Material` | tinted |
| Dog tag | 28, not a button | `primarySoft` fill, round thumbnail 20 (an exception to the avatar scale, inside the 28 tag) and the name | — |

Rules:

- A filter chip row scrolls horizontally to the screen edge and shows it with a fade at the edge.
  It is never clipped.
- Label 15 / 600; icon 20 when there is one. Padding 16 (12 before an icon, 4 before a leading mark),
  height a minimum so that large text grows it.
- Selection: state change in 140 ms (the fill; none with Reduce Motion) and a selection tick (a chip
  with a `selected` state; a chip that only opens something has none).
- Disabled: `surfaceMuted` fill and `textMuted` label, never a lowered opacity (**In code**).
- A 36 chip keeps a touch target of `touchTarget` through `hitSlop`.
- Press feedback is `PressableScale`'s: a scale on iOS, on Android a ripple in the label colour,
  clipped to the capsule (a floating chip is not clipped, so as not to cut the shadow of its
  material). A dog tag has none: it is not pressable.
- Roles: `radio` in a single choice, `checkbox` in a multiple choice, `button` otherwise, with the
  `selected` state; a dog tag is a label, not a button. The `choice` check is the second cue besides
  the fill.
- The dog tag's 28 and its thumbnail 20 are the token `dogTag` (**In code**).
- **Dark (Decided):** the selected chip is the inverse of light: `pro` (`#F3EADB`) fill with an `onPro`
  label. The unselected chip stays `surfaceMuted` with a `text` label and no border. The selected
  segment of a segmented control (section 4.10) uses the same pair.

### 4.5 Badge, sticker badge and CountBadge

**Badge** (`Badge.tsx`, **In code** with tones `neutral`, `primary`, `pro`, `warning`, `danger`,
`info`, `success`): **In code**: capsule, height 24 (a minimum, `badgeSizes.badge`), `captionStrong`, padding 8, icon at `iconSizes.sm`.

| Tone | Fill | Text | Status |
|---|---|---|---|
| Neutral | `surfaceMuted` | `textMuted` | In code |
| Sand | `infoSoft` | `info` | In code (`info`) |
| Fawn soft | `primarySoft` | `primary` | In code (`primary`) |
| Pro | `pro` | `onPro` | In code |
| Success | `successSoft` | `success` | In code |
| Warning | `warningSoft` | `warning` | In code |
| Danger soft | `dangerSoft` | `danger` | In code |

**Sticker badge** (`StickerBadge.tsx`, **In code**, used nowhere yet but the gallery; tokens `badgeSizes.sticker`, `stickerBadge`): the one badge with B's character. At most two per screen, for a small status
only (« Chaque semaine », « 8 places restantes »).

- Sand (`infoSoft`) or off-white (`background`) fill, 1.5 px warm-black (`text`) outline, hard shadow
  2 × 2 with no blur in warm black, capsule, height 28, `captionStrong`, padding 12, rotated −2°.
- **Dark (Decided, In code):** `infoSoft` fill, `text` label, 1.5 px outline in `info`
  (`#E9C9A0`), hard shadow 2 × 2 with no blur in `info` at 55 % opacity, same −2° rotation.

**CountBadge** (`CountBadge.tsx`, **In code**, on the unread conversation rows since D2; `badgeSizes.count`): circle of 20 (grows to a capsule for two digits), white `captionStrong`.

| Use | Fill |
|---|---|
| On a tab icon (« Discussions ») | `danger` |
| Unread conversation row | `primary` (fawn) |

### 4.6 Card

- **Maps to:** `Card.tsx` (**In code**: `variant` `plain`, `list`, `media`, `tinted`); media cards
  `SouvenirCard.tsx`, `WalkCard.tsx`, `FeedCard.tsx`.

| Variant | Look | Use |
|---|---|---|
| `plain` | `surface`, radius 20, no border, soft shadow in light and none in dark (section 3.6), padding 16, gap 8 | Default card; the whole card is the target when it navigates |
| `list` | Same, padding 0 | Holds a `ListGroup` |
| `media` | Photos edge to edge at the top, content padded 16 below | Souvenir |
| `tinted` | `primarySoft`, no border, no shadow | Birthday, a highlight |

- Cards are 12 apart. A card that only navigates has no button inside it. A pressable card that holds
  controls of its own (a souvenir with its paw) takes `accessible={false}`: a touch target, not one
  grouped button, so that the controls inside stay reachable by a screen reader.
- **In code:** fill, radius, padding, gap and `shadows.card` come from the tokens (`darkShadows.card`
  in dark: none, no border). `list` and `media` clip their content to the corners in an inner view,
  so that the outer view keeps its iOS shadow (`overflow: 'hidden'` on it would cut the shadow). A
  pressable card is one `button` through `PressableScale` (scale 0.98 on iOS, ripple clipped to
  the radius on Android) and takes `accessibilityLabel`; on iOS its fill also goes to `surfaceMuted`
  while pressed, except `tinted`.
- **No nested cards.** A card never holds another card: inside a card, a group is a plain `View`
  or a `tinted` block (no second shadow, no border).

### 4.7 Coat block

- **Maps to:** `CoatBlock.tsx` (**In code** since B7; shown in the development gallery only, the screens
  adopt it in phase D). Props: `coat` (`fawn`, `warmBlack`, `sand`), `kicker`, `title`, `text`,
  `button`, `sticker` (a `StickerBadge`), `strip` (the map strip slot), `caption` (a line under the
  strip, the place of a walk), `children` (content between the text and the strip: the dog cards of
  the profile's sand block), `onPress` and `onPressIn` (the whole block is the target; the inner button
  is then only drawn and hidden from the screen reader).
- **Purpose:** the one strong element of a screen. A solid block in a colour of the dog's coat.

| Coat | Fill | Text | Button inside |
|---|---|---|---|
| Fawn | `primary` | `onPrimary` | Light: `background` fill, `text` label, 44 |
| Warm black | `pro` | `onPro` | Tonal: `coatButton` fill (`#3A291B`), `onCoatButton` label (sand). **In code** (the two colour roles of section 3.1) |
| Sand | `infoSoft` | `text` | Tonal or plain |

- Radius 28, padding 16, gap 8. Kicker in `captionStrong`; title in the display face (section 3.2).
- **Dark (Decided, In code):** coat blocks stay dark and quiet; the button and the small
  accents carry the colour. The owner preferred this to blocks that turn light.

| Coat | Fill | Text | Small accents | Button inside |
|---|---|---|---|---|
| Fawn | `primarySoft` | title `text`, secondary text `textMuted` | over-title and small accents `primary` | The `primary` button (in light the button on a fawn block is the light one) |
| Warm black (the « Rendez-vous » block) | `surfaceMuted` | figures and text `text` | small label `primary` | `tonal` (`coatButton`, which is `primarySoft` in dark, `onCoatButton` label) with a 1 px `primary` outline at 40 % opacity (`coatBlock.darkButtonOutlineOpacity`) |
| Sand | `surfaceMuted` | title `text` | none | Tonal or plain; cards inside it use `surface` |

- A map strip inside it: height about 96 (`coatBlock.stripHeight`, **In code**), radius 12, with the pin.
- The light button of the fawn block (light) and the tonal button of the warm-black block are drawn by
  `CoatBlock` itself (no `Button` variant has these colours); the fawn block in dark and the sand block
  use `Button` (`primary`, `tonal`). The kicker is `onPrimary` (fawn), sand `infoSoft` (warm black) or
  `info` (sand) in light; `primary` or `textMuted` in dark.
- **At most one per screen.** Never two blocks of the same weight.
- When the block opens something, the whole block is the target; its light button repeats the same
  action and is read as one element by the screen reader.

### 4.8 ListGroup and ListRow

- **Maps to:** `ListGroup.tsx` and `ListRow.tsx` (**In code**). `ListItem.tsx`,
  `ParticipantRow.tsx` and `FriendRow.tsx` move onto them with their screens
  (phase D; `ConversationRow.tsx` has, with D2: a `ListRow` with an avatar, `subtitleLines={1}`,
  `emphasized` when unread, and a trailing slot with the time and the `CountBadge`); until then they only take their row height from `rowHeights`.
- **Rule:** a list is **one grouped card** (`list` card) with inset hairlines (`border`, inset 16 from
  the left, or past the leading icon or avatar). Not one card per row.

| Row | Height | Content |
|---|---|---|
| Simple | 56 | Icon 24, title (`subheading`), optional value (`caption`), chevron |
| Avatar | 68 | Avatar 44, title, caption, trailing element |
| Conversation | 68 | Avatar 44, name, one-line preview, time and count aligned right |
| Switch | 56 | Label (`body`), switch at the right |

- The whole row is the target. Pressed state: `surfaceMuted` on iOS, ripple on Android.
- A destructive row is plain `danger` text, no icon fill.
- **In code:** `ListRow` takes `icon` or `avatar`, `title`, `subtitle`, `value`, then a trailing
  chevron (the default on a pressable row), `toggle` (a switch: the row is the `switch`) or a
  `trailing` slot. Heights are `rowHeights.md` and `rowHeights.lg` as minimums (the row grows at
  large text). The hairline sits above each row but the first, drawn by the row, inset 16 plus
  the width of its icon (24) or avatar (44) plus 12; `ListGroup` only tells the row whether it is
  the first.

### 4.9 SectionHeader

- **Maps to:** `SectionHeader.tsx` (**In code**). The review found ten renderings.
- `heading` 22 / 28, 24 above, 12 below, always outside the card.
- Optional trailing action: `plain` button (« Tout voir ») with a 44 target, or a quiet figure
  (« 3 / 8 »).
- **In code:** `title`, `action` (`label`, `onPress`, optional `accessibilityLabel`) or `figure`,
  `first` for the first section of a screen (no 24 above). The title has the role `header`. The
  action is a `TextLink` (4.3, role `button`), pulled back so that the row keeps the height of its
  title.

### 4.10 Fields

**Text field** (`TextField.tsx`, **In code**, aligned on 04/12/2026):

- Height 52 as a minimum (`controlHeights.lg`, it grows with enlarged text), radius 12, border 1.5 px `border` (`primary` on focus, `danger` on error), `surface` fill.
- Label above (`label`, in `textMuted`). « Facultatif » at the right of the label line, `caption` in `textMuted` (`optional` prop; the string is `t.common.optional`).
- **Placeholder = an example** (« Par exemple : Tour du lac tranquille. »).
- **Helper text under the field = a rule** (`caption`). The error replaces the helper, in `danger`.
- Multiline: same border and radius, grows with its text, minimum three lines.

**Date, time, duration and select** (`DateField.tsx`, `DateTimeField.tsx`, `SelectField.tsx`, **In code**):
drawn exactly like a text field, 52 high, with a calendar, clock or chevron icon (20) at the right.
Date and time may sit side by side on one line (`FieldRow`: each takes an equal share, they stack at
130 % text; `DateTimeField` uses it for its day and its time). `SelectField` shows a value or a
placeholder and calls `onPress`; the caller opens its menu or sheet. The existing `DateField` keeps its
clear button under the field.

**Stepper** (`Stepper.tsx`, **In code**): a 52 field holding the value, with « − » and « + » round
buttons of 44 at the right (touch target `touchTarget`), disabled at the bounds. Each button has a
label built from the field label (« Diminuer nombre maximum de chiens »). The two buttons are built
locally from `PressableScale` and `Icon` and should move to `IconButton` (4.2) once it is in code.

**Segmented control** (`SegmentedControl.tsx`, **In code**, used by the walk form and the audience of a souvenir): for a choice between **two named options** (« Laisse obligatoire » /
« Liberté possible », « Ouverte » / « Sur approbation »). Track 44, `surfaceMuted`, capsule, padding 4;
two segments of 36 sharing the width; the selected one is warm black with a `background` label (in dark:
`pro` with an `onPro` label, as the chip of section 4.4).
Screen readers get a radio group (radios with their `selected` state). Two to four segments; choosing one gives a selection tick, and the selected segment slides to its place in 140 ms (at once with Reduce Motion). No shadow, no border, in light and in dark. On Android each segment has its own ripple, in its label colour, clipped to the segment's capsule.

**Switch row** (`SwitchRow.tsx`, **In code**): for a **true yes / no** (« Répéter chaque semaine »).
At least 56 high (`rowHeights.md`), the whole row toggles, label `body`, the platform switch at the right; helper text under it when the choice has a
consequence.

### 4.11 Avatar and its fallbacks

- **Maps to:** `Avatar.tsx`, `AvatarStack.tsx`, `Skeleton.tsx`, `Icon.tsx` (**In code**, B6).
- Sizes from section 3.5 only. Skeletons match the real size (the review found 44 vs 48, 40 vs 44,
  56 vs 64): `SkeletonAvatar` takes the same size names, `SkeletonText` takes a type role, and the
  row shapes use `rowHeights` (**In code**; shimmer off with « Réduire les animations », hidden from
  screen readers behind one « Chargement en cours »).
- **`AvatarStack`:** pictures of `xs` by default, overlapping by `avatarStack.overlap` (30 % of a
  diameter), a ring of `avatarStack.ring` in the colour behind the stack (`ringColor`, `surface` by
  default), then a « +N » bubble (`surfaceMuted`); one accessibility label for the whole group.
- **Size `tag`:** `Avatar` also takes `size="tag"` for the 20 thumbnail of the dog tag and the owner badge
  on a dog's picture (`dogTag.thumbnail`, the charter's exception to the scale).
- **Prop `kind`:** `Avatar` shows the paw for `kind="dog"` and the initials for a person; the initials
  and glyph sizes come from `avatarInitials` and `avatarGlyphs`.

| Subject | Without a photo |
|---|---|
| A person | Initials (one or two letters) in `text` on a sand (`infoSoft`) circle |
| A dog | A paw glyph in `info` on a sand circle |

**Dark (In code):** the fallback circle is `infoSoft`, and the glyph or the initials
are `info`. The mascot keeps its own colours in dark.

### 4.12 Dog selector

- **Maps to:** `DogSelector.tsx` (**In code**, B8: controlled `selected` and `onToggle`, an
  unavailable dog is a disabled toggle that reads its reason, names under the avatars or hidden in
  the action bar; the circle is `Avatar` `kind="dog"`, so the paw on sand is the shared fallback; ring and check from `avatarMarks`); the walk registration panel
  (`WalkRegistrationPanel.tsx`) moves onto it in phase D.
- The member's dogs as round avatars of 44, in one line.
- Selected: a fawn ring and a check. A dog without a photo: the paw on sand.
- Each avatar is a toggle with a label (« Filou, Moyen, choisi »).

### 4.13 Slots summary

- **Maps to:** `SlotsSummary.tsx` (**In code**, B8: slots of `avatarSizes.sm`, the rule of eight
  in `slotsLayout`); `ParticipantsCard.tsx` is redrawn on it in phase D.
- One slot per place of the walk (eight for an eight-place walk), in one line, sharing the width.
- **More than eight places (Decided):** eight slots, then a « +N » marker for the places not drawn
  (« +4 » for a twelve-place walk); the summary never wraps to a second line. A walk without a place
  limit shows only the registered dogs, with the same « +N » beyond eight.
- A filled slot shows the dog's photo; an empty slot is a dashed circle with an outline paw.
- The member's own dog gets a fawn ring.
- It is a summary: decorative for the screen reader, which reads the count (« 3 chiens sur 8 »).
- Under it, one row per member (section 4.8, avatar row 68), the whole row tappable.

### 4.14 EmptyState

- **Maps to:** `EmptyState.tsx` (**In code**, with the mascot since B7); `ErrorState.tsx` and
  `LoadingState.tsx` beside it.
- Mascot 96, expression « curieux »; title `heading`; one sentence `body`; at most ONE `primary` button.
  **In code:** `EmptyState` takes `expression` (default `curious`) and `compact` (the small form below);
  `icon` is still accepted and ignored until the screens are migrated. A second way forward
  (`secondaryAction`) is a tonal button under the primary one. `ErrorState` draws an `EmptyState`: the
  sleeping mascot (« asleep ») when the request did not reach the server, the curious one for any other
  error; its one button is « Réessayer » or « Retour ». `LoadingState` keeps its spinner: loading is not
  one of the moments of the mascot table (section 4.21).
- Example: « Pas encore de souvenir par ici » / « Les photos de tes balades apparaîtront ici. » /
  « Publier un souvenir ».
- Inside a section (participants), a small form: mascot 44 and one sentence (`compact`, **In code**).

### 4.15 Banner

- **Maps to:** `Banner.tsx` (**In code**, tones `danger`, `warning`, `info`).
- Information (sand), warning (`warningSoft`, **In code**), soft danger; each with an icon at `iconSizes.md` (20).

### 4.16 Toast

- **Maps to:** `Toast.tsx` (**In code**, B8: `ToastProvider` mounted once in the root layout,
  `useToast().show({ message, kind, action })`; one at a time; it stays `motion.durations.toast`
  (4 s), `toastWithAction` (7 s) with its single action « Annuler »; it rises in `slow` (320 ms),
  fades only under Reduce Motion; above the docked bar through `useToastClearance`).
- A floating capsule (glass on iOS, opaque on Android) with a check and a short message
  (« Souvenir publié »). Appears in 320 ms with the success haptic and leaves by itself. No close
  button. It is announced to the screen reader.

### 4.17 Docked ActionBar

- **Maps to:** `ActionBar.tsx` (**In code**, B8: on `Material` `dock`; placed with `Screen`'s
  `footer`, which pads the scroll by its height plus 24 and leaves it the bottom safe area; it rides
  on the keyboard through the screen's keyboard padding; a `summary` line may replace the reason;
  two buttons stack at 130 % text).
- Docked at the bottom of a form or detail screen, over the content, inside the safe area.
- Holds the primary button (52) or one line: dog selector + primary button.
- When the primary button is disabled, its reason shows just above it (`caption`), never under it.
- iOS: glass. Android: opaque `surface`, 1 px top hairline, upward shadow.
- The last section title of the content must stay visible above it.

### 4.18 Tab bar and create button

- **Maps to:** `TabBar.tsx` (**In code**, ADR 0068), `CreateMenu.tsx`.
- **Decided:** a floating capsule with the four tabs (« Carte », « Fil », « Discussions », « Profil ») and a separate
  round create button « + » of 56 **at its right**, apart from it, on both platforms.
  ADR 0058 placed it in the centre; ADR 0066 partly supersedes it.
- Capsule 64 high, radius 32, padding 4, 16 from the screen sides. Active tab: a sand pill behind its
  icon (24) and label.
- Create button: 56, `primary` fill, `onPrimary` plus icon, label « Créer »; gap about 10 from the
  capsule. Pressing it opens the « Créer » sheet; the active tab does not change.
- iOS: glass capsule. Android: opaque, 12 above the gesture zone, no blur.
- **Dark (Decided, in code):** iPhone glass tinted with `materialTint` (dark); Android opaque
  `surface` with a 1 px `border`. Active tab: a `primarySoft` pill with a `primary` icon and label.
  Create button: `primary` fill with an `onPrimary` plus. The light theme uses the same roles: the
  « sand » pill is `primarySoft` with a `primary` icon and label (`primary` on `infoSoft` stays under
  4.5:1 for a 13 label).
- Unread count on « Discussions » with a `danger` CountBadge.
- **Built (Decided, ADR 0068):** one bar drawn by the app on both platforms, no native tabs. It floats
  over the tab screens, which scroll under it and keep its height at their end (`useTabBarInset`).
  iOS: on the home indicator's inset (12 above the edge without one). It steps aside while the
  keyboard is up, while a sheet of a tab screen is open and on a tab screen with a docked ActionBar
  (which takes its place). A toast floats above it (`useToastClearance`). The pill slides in 140 ms (none with
  Reduce Motion). Labels grow up to 130 %; where the four do not fit (320 pt, larger text on a narrow
  phone) the tabs show their icons only, their names stay for screen readers (« Carte, 1 sur 4 »).

### 4.19 Floating map controls

- **Maps to:** `Material.tsx`, `AgendaButton.tsx`, `discover/shared.tsx`.
- The top of the map holds only small round buttons: « Agenda » and « Ma position » (ADR 0054),
  IconButton on material (44 iOS, 48 Android).
- The search field and the filter chips stay in the bottom panel (section 5.5).

### 4.20 Sheets

- **Maps to:** `@gorhom/bottom-sheet` in `CreateMenu.tsx` and the filters sheet.
- Top radius 28. Opens with a spring from its origin in 220 ms, no haptic.
- Android: a drag handle 32 × 4 at the top, opaque `surface`.
- Phase 6 compares the system form sheet with detents on iOS against the current component.

### 4.21 Mascot

- **Maps to:** `Mascot.tsx` (**In code** since B7). Drawn from the logo (ADR 0044), inline vector, never a bitmap.
- **Decided:** five expressions, and the rule that it never scolds.
- **Source drawings:** the five expressions exist as standalone SVG files in `mobile/assets/brand/`:
  `mascot-neutral.svg`, `mascot-happy.svg`, `mascot-wink.svg`, `mascot-curious.svg` and
  `mascot-asleep.svg`. They share one geometry, with the group ids `ears`, `head`, `markings`,
  `features` and `eye-lights` (« curious » wraps them in a tilt group). They are the exact drawings of
  the mock-ups. `npm run mascot:generate` (`scripts/generate-mascot.mjs`) turns them into
  `src/components/mascotDrawings.ts`, which `Mascot` draws with `react-native-svg` (included in Expo Go);
  a test fails when the file and the SVG files drift apart.
- **Dark:** the mascot keeps its own colours in dark (`mascotColors`, not theme roles).

| Expression | Where |
|---|---|
| Neutral | Logo, sign-in screen |
| Happy | Success, registration confirmed, feed greeting |
| Wink | Tip, welcome |
| Curious | Empty state, search without result |
| Asleep | Offline, nothing new, end of feed |

- Size: 40–56 next to a line of text; 96 in an empty state; at most once per screen. **In code:**
  `size` `sm` 44 (small form), `md` 56 (next to a line of text), `lg` 96 (empty state, default;
  `mascotSizes`); the drawing is square.
- **In code (E3), by place:** neutral at sign-in; happy in the feed greeting; wink on the welcome
  screen; curious in `EmptyState` (default) and for a search without result (map search, panel and list
  layouts); asleep in `ErrorState` for a request that did not reach the server (offline) and in
  `ListEnd` (end of the feed and of `ListScreen`). The offline moment is the failed request on the
  screen that needed it: there is no global offline banner. The « Success » and « Tip » places belong to
  the registration moment (E2) and to no screen yet.
- Only in the moments of this table, never as decoration.
- It encourages: « Pas encore de souvenir par ici » rather than « Tu n'as encore rien publié ».
- Accessibility: decorative when the sentence next to it says it all; otherwise labelled « Uzu ».
  **In code:** hidden from screen readers by default; `accessibilityLabel` makes it an image with that
  label (`t.a11y.mascot` is « Uzu »).

### 4.22 Reactions

**In code** since E1.

- **Maps to:** `PawButton.tsx` (`PawButton`, `PawStamp`, the `usePaw` hook), `PhotoTarget.tsx`,
  `SouvenirCard.tsx`, `PhotoViewer.tsx`.
- Paw glyph, fawn when given, with its count; comment count next to it; 44 targets. The count has
  tabular digits, so it does not shift when it changes.
- Double tap on a photo of a souvenir (the single photo and the photos of the grid): the paw stamps
  on that photo (spring with bounce, `motion.springs.pop`, tilted −12°, token `motion.pawStamp`),
  medium impact, the count changes without a width jump. With Reduce Motion: fade in and out, the
  count still changes, the haptic stays.
- The paw button does the same for a tap and is the accessible control: a double tap is never the
  only way. The button gives the medium impact when it puts the paw on and a selection tick when it
  takes it back.
- A double tap on a photo of a souvenir already pawed stamps again and gives the haptic, and does
  not take the paw back (taking it back is the button's job).
- A single tap on a photo opens the viewer as before, after `motion.doubleTapWindow` (250 ms): that
  is how a double tap is told from a single one. A photo grid without a paw (organisation photos,
  reports) opens at once.
- **Photo viewer:** a pinch zooms about the fingers up to 4× (`photoZoom.max`); a double tap zooms to
  2.5× about the tap (`photoZoom.doubleTap`, 220 ms) and back to fit. One finger moves the photo
  while it is zoomed, never past its edges; paging between photos waits until it is back to fit.
  It is back to fit when the photo changes and when the viewer closes. With Reduce Motion the double
  tap changes the zoom at once. Swiping between photos and closing work when not zoomed.

## 5. Screen templates

A new screen picks one template. It invents nothing.

**In code (B8):** `DetailScreen`, `FormScreen`, `ListScreen` and `SettingsScreen` in
`mobile/src/components/templates/`, built on `Screen` (and its `footer` for the `ActionBar`), with
`status` and the `loading`, `empty` and `error` slots and pull to refresh. The compact header after
scroll (the system glass header on iOS, a small opaque bar with a hairline on Android, set by
`stackScreenOptions` in `mobile/src/lib/stackHeader.tsx`, phase F1) is in the stack. The floating
back and « … » of 5.1 are not in the templates. The
end of a list draws the asleep mascot on its sand disc; the default empty and error slots are
`EmptyState` and `ErrorState`. The screens adopt the templates in phase D.

### 5.1 Detail

Order, top to bottom:

1. Media header: the map with its pin for a walk (never a cover photo), a photo otherwise; radius 28
   for a sheet rising over it.
2. Floating back and « … » (IconButton on material).
3. Sticker badge (optional), title (`title`, display face), metadata line.
4. Facts: a grid of quiet cells or fact chips, not key / value cards.
5. Sections, 24 apart, each with a SectionHeader.
6. Docked ActionBar with the primary action.

- Secondary actions in the « … » menu, delete included. A secondary action that must be visible is a
  `tonal` button in the content.
- After scroll, a compact header with the title (glass on iOS, opaque with hairline on Android).
- Strong element: one coat block (for a walk, the rendez-vous).

### 5.2 Form

1. Header: « Annuler » at the left and a centred title on iOS; a close icon at the left and a
   left-aligned title on Android. Nothing at the right.
2. Optional preview coat block (the strong element).
3. Sections in groups, with SectionHeaders; fields of 52, label above.
4. Docked ActionBar with the `primary` button (52); when it is disabled, the reason sits just above it.

Today the primary action is the last element of every form's scroll (the walk form has about 14
fields).

### 5.3 List and feed

1. Large title (`display` 34) or the greeting row.
2. Filter chips of 36, scrolling to the screen edge with a fade.
3. Cards 12 apart, each fully tappable.
4. End of list: the asleep mascot (44 on a sand disc of 56), « Tu es à jour. », 24 under the last card.

- Strong element: one coat block among the cards (feed) or a small one (plain lists may have none).

### 5.4 Settings

1. Groups (one `list` card each), SectionHeaders outside the cards.
2. Rows of 56 (switch rows of 56).
3. Destructive action at the bottom as plain `danger` text. Filled red appears only in the
   confirmation step of an irreversible action.

Where actions go (all templates):

| Action | Where it goes | Drawing |
|---|---|---|
| Primary | Docked bar at the bottom | `primary` 52 |
| Secondary | `tonal` in the content, or the « … » menu | `tonal` |
| Navigation from a card | The whole card | No button |
| Reversible destructive | « … » menu or `dangerSoft` button | « Retirer ma zone » |
| Irreversible destructive | Bottom of settings as plain red text, then a confirmation with a `danger` button | « Supprimer mon compte » |

### 5.5 Map

The map is full bleed. Order:

1. Top of the map: only the round « Agenda » and « Ma position » buttons (ADR 0054). Nothing else.
2. Bottom panel (top radius 28), from top to bottom:
   1. grabber;
   2. search field « Rechercher sur Uzu » (searches in place, ADR 0054);
   3. chip row: « Filtres » pill, then « Tout » and the kind chips, scrolling with a fade;
   4. the list of results; the selected walk is the fawn coat block (the strong element).
3. Tab bar and create button under the panel.

- The panel's low position shows exactly the search field and the chip row, above the tab bar.
- The result count is a discreet caption above the list (« 21 résultats »), never a row with a button
  (ADR 0060). The map mock-up draws it larger, with the figure in the display typeface: tone it down
  to a caption when building.
- A walk card on the map shows no photo.

## 6. Patterns decided on real screens

The mock-ups of section 12 show each pattern on iOS and Android.

### 6.1 Feed (« Fil »)

1. Greeting row: mascot « happy » (48) and « Bonjour Marie » (`display`), a caption under it in
   `textMuted`. The caption carries a count (« Deux nouvelles à renifler. »).
   **Decided:** the figure counts the souvenir and new-walk cards that appeared in the member's feed
   (filter « Tout », their own cards left out) since their last visit, kept on the account; with
   nothing new the caption is « Tu es à jour. ». « Une nouvelle à renifler. » for one; words up to
   nine, digits from 10; « Plus de 20 nouvelles à renifler. » beyond the cap. The word « aujourd'hui »
   is dropped, since the count covers more than the day. A visit is recorded when the tab is opened,
   at most once every 30 minutes. Specified in V2 §4.8.
2. Filter chips « Autour de moi », « Mes amis ».
3. A new walk near you as the fawn coat block: kicker « Nouvelle balade près de toi », title, date
   line, map strip with the pin, sticker badge « 8 places restantes », place line, light button
   « Voir la balade ».
4. Souvenir card (`media`): header (avatar 44, name, « Il y a 2 jours », compact « … »), photos edge to
   edge across the card width, text, dog tag, reaction row (paw, comments).
5. End of feed: the asleep mascot on its sand disc and « Tu es à jour. » (`ListEnd`, **In code**, as 5.3).
   The greeting's happy mascot is far above: at most one in view.

### 6.2 Walk detail

**In code** since D6; the registered state's moment (the capsule, the happy-mascot line) since E2.

1. The map at the top, full width (about 250), under the top inset, with floating back and « … ».
2. A sheet rising over the map (`background`, top radius 28): sticker badge « Chaque semaine »,
   title, date line, organiser row (avatar 44, « Organisée par »).
3. Rendez-vous as the warm-black coat block: kicker « Rendez-vous », big date and time in the display
   face, address, dark tonal button « Itinéraire ».
4. Facts as a 2 × 2 grid of quiet cells: « Gabarits », « Laisse », « Accès », « Durée » (label `caption`, value
   `label`).
5. Participants: SectionHeader with « 0 / 8 »; slots summary; one row per member (« Toi », « avec
   Filou · Moyen »). Empty: mascot « curious » 44 and « Aucun chien inscrit pour l'instant. »
6. Registration bar, docked, **one line**: the dog selector (44 avatars) and the `primary` button
   next to it. With no dog chosen the button is disabled and its reason « Choisis au moins un chien »
   shows just above the bar (`caption`), as section 4.17 requires; with a dog chosen the button reads
   « Inscrire Filou ».

**Registered state:**

- On success, the button turns into the « Inscrit » success capsule in place (320 ms, success
  haptic, nothing jumps), with the happy mascot. **In code** since E2 (`SuccessCapsule` in the
  `ActionBar` through its `done` prop): the fill turns from `primary` to `successSoft` and the check
  comes in over `motion.durations.slow`; Reduce Motion draws it at rest at once. Only a registration
  that is in (every dog accepted) has the moment: a request waiting for the organiser keeps its message
  and has no haptic. The capsule stays while no other dog is chosen (also when the screen opens on a
  registered walk, drawn at rest, without a haptic); choosing another dog gives the button back.
- At rest: a line with the happy mascot (« Tu y es ! On se retrouve jeudi à 18:30. », day and time
  of the walk). **In code** since E2. The docked bar shows the registered dogs and a `tonal`
  « Modifier mon inscription ». **Not in code:** that tonal button (the capsule takes the place of the
  primary one, the dogs stay in the bar, disabled).
- The organiser's actions are in the « … » menu.

### 6.3 Map

See template 5.5. Results: the selected walk as the fawn coat block (sticker badge for the places
left), other results as quiet cards (title, date and distance line).

### 6.4 Profile

1. Header: no cover photo (**Decided**; the cover is removed from the API and the photos already
   uploaded are erased; specified in V2 §4.1). Avatar 96 and the
   name (`title`) with « Membre depuis … » on one row; the round « Agenda » button at the top right.
2. Bio (`body`), interest tags (28).
3. « Modifier mon profil » (`tonal`).
4. « Mes chiens » as the sand coat block, holding the dog cards (avatar 64, name, breed, size) and
   « Ajouter un chien ».
5. « Mon activité »: a grouped list (walks done, walk companions, friends, souvenirs, « Je peux
   garder des chiens »).
6. « Réglages »: a grouped list of rows of 56.
7. « Compte »: « Se déconnecter », then « Supprimer mon compte » as plain `danger` text.

### 6.5 Inbox (« Discussions »)

1. Title « Discussions » (`display`) and, optionally, a caption with the light dog vocabulary.
2. Chips « Toutes », « Balades », « Privées », « Gardes ».
3. One grouped card of conversation rows (68): avatar 44 (initials on sand without a photo), name,
   one-line preview, time at the right; a walk conversation shows a paw on a fawn circle as its avatar.
4. Unread: stronger text (name and preview in `text`, weight 600), time in fawn, fawn CountBadge.
5. Friend requests (« Demandes d'ami », a section header and a grouped card) come first, above the
   conversations, under the filters they belong to (« Toutes », « Privées »).
6. A conversation or a walk thread is a stack screen (no tab bar). Its composer is the docked bar
   (material `dock`, `Screen` `footer`, `footerGap="none"` so that the list ends on the bar), which
   rides on the keyboard; the reason why sending is closed takes its place in the same bar. Own
   messages are fawn bubbles with `onPrimary` text, the others `surfaceMuted` with no border; the
   time sits inside the bubble (`caption`), days are separated by a centred `captionStrong` line;
   loading is a skeleton of two bubbles, empty and error use `EmptyState` and `ErrorState`.
   **In code** since D2.

The « Ta prochaine balade » block at the top, drawn in the mock-ups, is outside the specification
(section 13).

### 6.6 New walk form

1. Header per platform (template 5.2).
2. Fawn preview coat block « Aperçu »: the title and date as typed.
3. « La balade »: « Titre », « Description » (« Facultatif »), date and time and duration as 52 fields on one
   line.
4. « Point de rendez-vous »: the map picker (tap to move the pin) and « Repère du rendez-vous ».
5. « Chiens et règles »: stepper « Nombre maximum de chiens », form choice chips « Gabarits admis »,
   segmented « Laisse », « Règles » (« Facultatif »), segmented « Accès ».
6. Switch row « Répéter chaque semaine » with its helper text.
7. Docked « Créer la balade » (`primary` 52).

## 7. Motion and haptics

| Moment | Animation | Haptic |
|---|---|---|
| Press on a control | Short spring, scale 0.96 (0.98 for a card); ripple on Android | None |
| Selection (chip, tab, menu item, segment) | State change in 140 ms | Selection tick |
| Paw reaction (double tap on a photo, or the button) | Spring with bounce, the paw stamps | Medium impact |
| Success (registration, publication, friend accepted) | Animated confirmation, 320 ms | Success notification |
| Error | Light shake of the field | Error notification |

**Success and error moments** (**In code** since E2):

- Registration: the button turns into the « Inscrit » capsule (6.2), success haptic from the panel.
- Publishing a souvenir, accepting a friend request, sending a review: a `Toast` (4.16) whose
  success kind asks for the success haptic; « Souvenir publié », « Demande d'ami acceptée »,
  « Avis envoyé » (`t.toast`).
- A form submit that fails validation (client or server): once per submit, an error haptic (never one
  per field), the screen scrolls to the first field in error (the highest on screen) and that field
  shakes once. All of it lives in `FormScroll` (`useScrollToFirstError`, `FieldAnchor`), so every form
  gets it through the fields' `name`, with no per-screen code. Outside a scrolling `Screen` only the
  haptic is requested. Reduce Motion: no shake, the haptic, the error message and the scroll stay.
| Menu, sheet | Spring from its origin, 220 ms | None |

| Token | Value | Status |
|---|---|---|
| `motion.pressedScale` | 0.96 | In code; read by `PressableScale` on iOS only (Android: ripple, no scale) |
| `motion.pressedScaleLarge` | 0.98 | In code |
| `motion.springs.press`, `motion.springs.menu` | see `tokens.ts` | In code |
| `motion.durations.menuOut`, `motion.durations.fade` | 140, 180 | In code |
| `motion.durations.fast`, `base`, `slow` | 140, 220, 320 | In code |
| `motion.durations.toast`, `toastWithAction` | 4000, 7000 | In code (B8): how long a toast stays, longer with its action |
| `motion.shake` | `distance` 6 points each side, `duration` 240 ms in four moves (left, right, back halfway, at rest) | In code (E2). **Decided** here: the charter only said « light shake » |
| `motion.pawStamp`, `motion.doubleTapWindow` | tilt −12°, from 0.3 to 3 times an `xl` icon, held 500 ms; a second tap within 250 ms is a double tap | In code (E1) |
| `photoZoom` | `max` 4, `doubleTap` 2.5 (photo viewer) | In code (E1) |
| `motion.springs.pop` (paw) | damping 14, stiffness 300, mass 0.7 (damping ratio 0.48, about 18 % overshoot, settles in about 400 ms) | In code |
| `motion.springs.sheet` | damping 37, stiffness 480, mass 0.7 (critically damped: no bounce, settles in about 220 ms) | In code |
| `haptics.selection`, `haptics.impactLight` (renamed from `lightImpact`) | `lib/haptics.ts` | In code |
| `haptics.impactMedium`, `success`, `warning`, `error` | `lib/haptics.ts` | In code |

**Reduce Motion:** every animation honours it. Springs and shakes become a fade or an instant change;
the state change itself (a count, a capsule) still happens. Haptics stay.

### 7.1 Zoom transition from a feed photo to the souvenir

**Status: not done.** Evaluated on paper against the Expo documentation for SDK 58 (« Zoom transition »,
`docs.expo.dev/router/advanced/zoom-transition/`) on 05/12/2026. No code was added, not even behind a
flag: nothing could be tried on a device, and the constraints below touch the default path.

What `Link.AppleZoom` needs:

- **Status and versions:** an alpha API, iOS only, Expo SDK 55 and later (the app is on SDK 58, so no
  new dependency), and iOS 18 or later for the animation. On iOS 17 and Android it renders as the
  normal push, so the default path stays valid. The documentation says the API may break.
- **Wiring:** `Link.AppleZoom` wraps the single child that is the source (the photo), inside a
  `Link asChild`; `Link.AppleZoomTarget` marks the element that lands on the destination; the size of
  the image is passed in the route params so the target can be measured on its first render. No
  config flag is needed.
- **Stack only:** it works within the router's own Stack navigator. `souvenirs/[id]` is a screen of the
  `(app)` Stack, so this holds.

Why it is not adopted:

- **Header:** the documentation recommends avoiding it between screens that have a header, because of
  known visual glitches. `souvenirs/[id]` shows the navigation header (`t.souvenir.detailTitle`), now the
  platform header of `stackScreenOptions` (phase F1).
- **Navigation today:** a feed card is a `Pressable` that calls `router.push`, not a `Link`. Using the
  component means turning it into `Link asChild`, which changes the card's accessibility and press
  behaviour (`SouvenirCard.tsx`, a file of line E1).
- **Double tap of line E1:** the photo takes a single tap (open the souvenir, or the viewer) and a
  double tap (the paw stamps). A zoom source wraps the same view: the single-tap delay and the
  gesture race between the two are untested together, and the photo viewer of E1 is another
  full-screen transition from the same photo.
- **Known latency:** about one second when opening or dismissing, worse on quick open and close,
  caused upstream in `react-native-screens` (expo/expo issue 42797).
- **Reduce Motion:** the documentation says nothing about it; the system zoom transition follows the
  system setting, which was not checked.

Not tried on a device: stability, the delay, the interactive swipe to dismiss against the feed's
scroll, `usePreventZoomTransitionDismissal`, the double tap and the zoom together. Revisit once phase F
has settled the headers, once the API leaves alpha, and once E1 is merged and can be tried on a device.

## 8. Voice and copy

French, « tu », short sentences, no emoji. User-facing text lives in `src/strings/fr.ts`.

**Dog vocabulary (Decided):** light (« renifler », « flairer », « truffe »), once per screen at most,
only in a greeting, a caption or an empty state.

| Do | Do not |
|---|---|
| « Deux nouvelles à renifler. » (caption) | « Renifler la balade » (button label) |
| « Trois discussions à renifler. » (caption) | « Oups, ta truffe s'est trompée » (error) |
| « Pas encore de souvenir par ici » (empty state) | « Tu n'as encore rien publié » (scolds) |
| « Inscrire Filou » (verb + object) | « Valider » (vague) |
| « Choisis au moins un chien » (reason of a disabled button) | A disabled button with no reason |
| « Par exemple : Tour du lac tranquille. » (placeholder) | A rule written as a placeholder |

Never in a button label, an error, a form field or legal text. Errors say what happened and what to
do (« Impossible d'envoyer le souvenir. Réessaie. »).

## 9. Platform rules

| Element | iOS | Android |
|---|---|---|
| Tab bar | Floating glass capsule, four tabs, create « + » 56 at its right | Same shape, opaque, 12 above the gesture zone; no Material navigation bar |
| Create button | Round 56, fawn, right of the capsule | Same (not the square Material floating action button) |
| Header | Large title on tabs; compact glass header after scroll | Opaque small top app bar; hairline when scrolled |
| Back | Chevron | Arrow with a shaft; predictive back (enabled in `app.config.ts`; not visible in Expo Go, so not verified on a device) |
| More | Horizontal « … » | Vertical three dots |
| Floating controls | Glass circle 44 | Opaque circle 48 with shadow |
| Sheets | System material | Opaque, drag handle 32 × 4 |
| Docked action bar | Glass | Opaque, top hairline, upward shadow |
| Form header | « Annuler » left, centred title | Close icon left, left-aligned title |
| Press feedback | Scale 0.96 | Ripple |
| Body font | San Francisco | Roboto |
| Blur | System (Liquid Glass, blur on older iOS) | None |
| Touch target | 44 | 48 |

**Dark navigation layer (Decided; the tab bar is in code, ADR 0068):** iOS glass tinted with
`materialTint` (dark); Android opaque `surface` with a 1 px `border`; active tab `primarySoft` pill with
a `primary` icon and label; round create button `primary` with an `onPrimary` plus (section 4.18).

**Identical on both:** colours, display typeface, cards, coat blocks, sticker badges, mascot, photos,
buttons, chips, reactions, spacing, radii, copy. Android gains width (412 vs 390 in the mock-ups):
keep the 16 inset, let cards stretch, do not scale type.

Nothing in this charter was run on an Android device or emulator: the Android rules come from the
platform documentation and drawn mock-ups.

## 10. Accessibility

- **Contrast:** section 3.1; new pairs get a test in `theme.test.ts`.
- **Targets:** 44 on iOS, 48 on Android, including text links and compact controls.
- **Text scaling:** layouts hold at 130 % (`LARGE_TEXT_SCALE` in `src/theme/textScale.ts`) and beyond:
  a line of two buttons stacks, rows grow in height instead of clipping. Fixed heights are minimums.
- **Reduce Motion:** section 7.
- **Reduce Transparency:** every glass surface becomes opaque (`Material.tsx` does it today).
- **Colour is never the only cue:** selected chips change fill and may carry a check; statuses carry a
  label; pins carry a glyph.
- **Labels:** every icon button and avatar toggle has a French accessibility label; decorative images
  (mascot next to a sentence, slots summary) are hidden from the screen reader.
- **Grouping:** a tappable card or row is one element for the screen reader, with one label.

## 11. Checklist and what needs an ADR

**Before a screen or component is done:**

- [ ] It follows one template of section 5.
- [ ] It uses tokens only: no literal colour, size, radius, weight or duration.
- [ ] Control heights are 36, 44 or 52; rows 56 or 68; avatars and icons from their scales.
- [ ] One `primary` button; docked at the bottom on a form or detail screen.
- [ ] At most one coat block, two sticker badges, one mascot.
- [ ] Section titles: `heading`, 24 above, 12 below, outside the card.
- [ ] Lists are one grouped card with inset hairlines; whole rows tappable.
- [ ] Destructive actions follow the action table (5.4).
- [ ] Loading skeleton of the real size, empty state, error state.
- [ ] Haptic and motion from section 7; Reduce Motion honoured.
- [ ] Targets 44 / 48; labels on icon buttons.
- [ ] Checked at 130 % text and in dark mode.
- [ ] Copy in French with « tu »; dog vocabulary only where section 8 allows it.
- [ ] Looked at on iOS and Android, or the report says which platform was not checked.
- [ ] Deviations from the charter listed in the report.

**Needs a new ADR:**

- changing a rule or a number of this charter;
- moving a control whose place an ADR fixes (tab bar, create button, map search and chips);
- adding a component that no section covers;
- building the tab bar (native tabs on iOS or one app-drawn bar);
- changing the display typeface or how it is loaded (shipping it is [ADR 0067](../adr/0067-display-typeface-loading.md)).

**Needs a specification line first** (`docs/specification-v2.md` or `docs/open-questions.md`):

- the « Ta prochaine balade » block, the weekly rhythm, « one year ago » memories, the weekly recap;
- any new data shown on a screen.

## 12. Mock-ups

The images in `docs/design/mockups/` are **drawn mock-ups, not screenshots of the app**. Photos are
replaced by placeholders because the demo pictures are not published (ADR 0061). Where an image and
this document disagree, **this document wins**. The four `charter-*` boards were redrawn after the
mix was chosen; their text is in French, like the app.

| Screen | iOS | Android |
|---|---|---|
| Feed | [feed-ios.png](mockups/feed-ios.png) | [feed-android.png](mockups/feed-android.png) |
| Walk detail | [walk-ios.png](mockups/walk-ios.png) | [walk-android.png](mockups/walk-android.png) |
| Walk detail, registered | [walk-registered-ios.png](mockups/walk-registered-ios.png) | [walk-registered-android.png](mockups/walk-registered-android.png) |
| Map | [map-ios.png](mockups/map-ios.png) | [map-android.png](mockups/map-android.png) |
| Profile | [profile-ios.png](mockups/profile-ios.png) | [profile-android.png](mockups/profile-android.png) |
| Inbox | [inbox-ios.png](mockups/inbox-ios.png) | [inbox-android.png](mockups/inbox-android.png) |
| New walk form | [walk-form-ios.png](mockups/walk-form-ios.png) | [walk-form-android.png](mockups/walk-form-android.png) |

The same screens in the dark theme, drawn with the dark values of the charter (section 3.1):

| Screen | iOS dark | Android dark |
|---|---|---|
| Feed | [feed-ios-dark.png](mockups/feed-ios-dark.png) | [feed-android-dark.png](mockups/feed-android-dark.png) |
| Walk detail | [walk-ios-dark.png](mockups/walk-ios-dark.png) | [walk-android-dark.png](mockups/walk-android-dark.png) |
| Walk detail, registered | [walk-registered-ios-dark.png](mockups/walk-registered-ios-dark.png) | [walk-registered-android-dark.png](mockups/walk-registered-android-dark.png) |
| Map | [map-ios-dark.png](mockups/map-ios-dark.png) | [map-android-dark.png](mockups/map-android-dark.png) |
| Profile | [profile-ios-dark.png](mockups/profile-ios-dark.png) | [profile-android-dark.png](mockups/profile-android-dark.png) |
| Inbox | [inbox-ios-dark.png](mockups/inbox-ios-dark.png) | [inbox-android-dark.png](mockups/inbox-android-dark.png) |
| New walk form | [walk-form-ios-dark.png](mockups/walk-form-ios-dark.png) | [walk-form-android-dark.png](mockups/walk-form-android-dark.png) |

| Board | File |
|---|---|
| Foundations | [charter-foundations.png](mockups/charter-foundations.png) |
| Components | [charter-components.png](mockups/charter-components.png) |
| Screen templates | [charter-templates.png](mockups/charter-templates.png) |
| Moments and mascot | [charter-moments.png](mockups/charter-moments.png) |

Known differences between the mock-ups and this document (the document wins):

- the map mock-up draws the result count as a line with a large figure; ADR 0060 keeps it as a
  discreet caption;
- some mock-ups use 40 or 34 avatars, 20 section titles and 13 field labels; the scales of section 3
  apply;
- the inbox mock-up shows « Ta prochaine balade » and the feed mock-up a greeting with a count; both
  are outside the specification (the owner wants the feed greeting, see 6.1);
- the registered-state mock-ups draw the participants summary on a sand block; the charter has only
  one coat block there, the rendez-vous (6.2);
- the boards draw the form choice chip at 36 with a 16 check, and the mascot at 56 or 32; the scales
  of sections 4.4, 4.14 and 4.21 apply;
- the moments board draws the weekly rhythm idea, which is set aside;
- the map mock-ups write the count as « 21 résultats à flairer autour de toi »; the caption of
  section 5.5 applies, and the dog word is optional there (section 8);
- the four `charter-*` boards are drawn in the light theme only; the dark-mode panel of the foundations
  board shows the dark values of today's code, not the charter's (section 3.1).

## 13. What is not in code yet

On 04/12/2026, the app does not follow this charter. Not in code:

- **Tokens:** the dark palette is in code (A2b), with `darkShadows.card`, the dark theme's card shadow
  (none). The roles `coatButton` and `onCoatButton` (the button inside a warm-black coat block) are in
  code since B7, with `mascotSizes`, `mascotColors` and `coatBlock`. The scales of sections 3
  and 7, the two type roles, the card shadow, the springs and the haptics map are in code; `Button`,
  `IconButton`, `TextLink`, `PressableScale`, the fields, `Avatar`, `AvatarStack`, `Skeleton` and `Icon`
  read them so far.
- **Font:** none: Bricolage Grotesque is installed (ADR 0067). The coat block title
  (`face="display"`) is in code since B7; the big number waits for its component; the 700 weight is shipped and no role uses it.
- **Components:** none of section 4 besides the navigation layer. (The dog selector, Toast, docked
  ActionBar, slots summary and the four screen templates are in code since B8, in the gallery only
  until phase D.)
  (`Button` variants and sizes, `IconButton`, `TextLink` and the press feedback of `PressableScale`
  are in code since B1; the screens adopt `dangerSoft`, `plain` and `TextLink` in phase D. `Avatar`,
  `AvatarStack`, `Skeleton` and `Icon` take their size names since B6.)
- **Mascot and coat block:** in code since B7 (`Mascot`, `CoatBlock`, `EmptyState` with the mascot,
  `react-native-svg`). The feed uses the coat block (the first new walk, with a map strip and a caption
  line under it) and the happy mascot of its greeting; the other screens do not yet (phase D).
- **Reactions (E1):** the paw stamp on a double tap of a photo, the haptic and the photo viewer's
  zoom are in code (4.22, 7); the gallery has a « Paw reaction » section.
- **Navigation:** the tab bar and its create button are in code (`TabBar.tsx`, ADR 0068). **Headers
  (F1):** `stackScreenOptions` gives the stack the glass header on iOS (no background of our own, the
  content scrolls under it) and an opaque `surface` bar with a hairline and a left-aligned title on
  Android; back is a chevron on iOS and an arrow on Android, « … » is horizontal on iOS and vertical
  on Android; the form header is « Annuler » (a native header item, so it reads in light and dark)
  with a centred, one-line title on iOS, and a close icon with a left-aligned title on Android;
  `edit-profile`, `dogs/[id]/invite` and the legal pages use it. Predictive back is enabled in
  `app.config.ts` (not verifiable in Expo Go). The sheets of phase F are not in code.
- **Screens:** migrated family by family (phase D); the families not listed here are not migrated.
  - Feed (« Fil », step D1): greeting row, coat block, `media` souvenir card, end of the feed with the
    asleep mascot (E3, `ListEnd`). Not in code:
    the compact « … » menu of a souvenir header and
    the zoom transition from a photo to the souvenir (7.1, not done); the other cards (new dog, birthday, care request) keep their buttons for now.
  - Discussions (step D2): inbox, conversation and walk thread.
  - Profile (step D3): own profile, another member's profile, edit profile, reviews; no cover photo,
    « Mes chiens » as the sand coat block, grouped lists, the « … » menu of another member's profile.
    The cover is gone from the API and the client (V2 §4.1, ADR 0069).
  - Map and discovery (step D5): the « Carte » tab: round « Agenda » and « Ma position » buttons on
    material (the native Google « my location » button is turned off), panel at radius 28 with the
    search field, the chip row and the count caption, the selected walk as the fawn coat block (the
    selected place as the tinted card), the « Position non disponible » notice as a warning banner,
    the whole place card as one target, the « Liste » view on the same rules.
  - Detail screens (step D7): dog page (facts as quiet cells in `FactGrid`, « Ses humains » and
    « Ses copains de balade » as grouped lists, « Modifier » docked, « Ne plus m'occuper de »,
    « Supprimer » and « Signaler » in the « … » menu), the dog invitation (landing screen with the
    docked pair, role sheet as a grouped list), the organisation page, its members and its search
    (list template), the souvenir page (the « … » menu of the author, comments with their own menu,
    the composer docked like the message composer). Not in code: the floating back and « … » of 5.1
    (the « … » sits in the content header) and the compact header after scroll.
  - Walk detail (step D6): the map edge to edge with the floating « Retour » and « … » buttons (no
    navigation header), the sheet at radius 28 with the sticker badge, title and organiser row, the
    rendez-vous as the one warm-black coat block (date and time in one line, « Itinéraire »), the facts
    as a 2 × 2 grid, « Participants » with the slots summary and member rows in a grouped list, and the
    registration docked on one line (dog selector and the `primary` button, the reason above it). The
    organiser's actions (edit, cancel, stop the series) and « Signaler » are in the « … » menu, the
    destructive ones still confirm. The registered state's moment is in code since E2 (capsule and
    « Tu y es ! » line, 6.2). Not in code: the tonal « Modifier mon inscription » bar (the capsule takes
    the place of the primary button, the dogs already registered shown disabled in the bar), and the date and the time on two sides of the coat
    block (one line of the display face).
  - Walk form (step D9): `walks/new`, `walks/[id]/edit` on the form template: the fawn « Aperçu »
    block (title, date and duration, place, as typed), three sections, « Chiens et règles » with the
    stepper, the size chips and two segmented controls (« Laisse », « Accès », and the audience of a
    souvenir), « Facultatif » on the optional fields, the map in the style of a field, the submit button
    docked. Gap: the duration stays a stepper on its own line (15 minutes to 8 h, by 15), not a select
    on the line of the date and time, because the app's menu cannot hold its 32 values and there is no
    sheet to choose from yet. The placeholder of a multiline field is drawn by the field so that it wraps.
  - Care details and agenda (step D8): the care request, the care and its journal on the detail
    template (header block, `CareFacts` cells, section headers, secondary and destructive actions
    in the « … » menu, the one primary action docked with `ActionBar`), `CareDisclaimer` as a
    `tinted` card, the journal with its entries as souvenir cards under a section header and its
    compact empty state, and the Agenda on the list template: one `ListGroup` per day under a
    `SectionHeader`, rows (`AgendaEntryRow`) with the mascot empty state, « Demander une garde » as
    a `TextLink` of 44. Not in code: the floating « … » of the navigation layer (the menu sits at
    the right of the title for now) and the compact header after scroll.
  - Care forms (step D11): the care request form (`care-requests/new`), the review form
    (`care-requests/[id]/review`), `report`, `carer-profile` and `home-area` on the form template: the
    header per platform, sections with `SectionHeader`, fields from the primitives (« Facultatif » on the
    optional ones, never in a label or a helper), the one `primary` button docked. « Envoyer la demande » is
    disabled, with its reason above it, until a kind is chosen; every other form keeps its validation on
    press. The kinds and the people of a care request are `ListRow` radios in a grouped card; « Plus
    tard » is the `secondary` of the bar; « Supprimer ma zone » and « Supprimer ce bloc » are `dangerSoft`
    buttons (the confirmations are unchanged). `RatingInput` keeps its five radios, at `touchTarget`;
    `ReviewPrompt` is the tinted card with a tonal button; `HomeAreaMap` is drawn like `MeetingPointPicker`
    (`mapPicker`). Not in code: a fawn block on the review and report forms (only the care request has one).
  - Dog, organisation and souvenir forms (step D10): `dogs/new`, `dogs/[id]/edit`, `organizations/new`,
    `organizations/[id]/edit`, `souvenirs/new` on the form template, like the walk form: sections with
    their headers, « Facultatif » on the optional fields (examples as placeholders), the submit button
    docked as the only `primary`. The dog and organisation forms check the required fields when the
    button is pressed (it is never disabled for that), as before; the organisation form (photos on
    their way) and the souvenir composer (no photo yet, upload under way) disable it with the reason
    above. `PhotoPicker` has two variants: `avatar` (person or dog; « Supprimer la photo » is a soft red
    button) and `gallery` (the souvenir's grid of up to six photos); there is no cover variant. The
    welcome's « Plus tard » on the first dog is the `tonal` secondary of the bar. Gap: the photo grid
    of the organisation form (`OrganizationPhotos`) keeps its own tiles; it can move to the gallery variant.
  - Lists and settings (step D12): « Mes amis » (and the friends of another member), « Personnes
    bloquées » and the moderation list on the list template, « Notifications », « Calendrier » and
    « Supprimer mon compte » on the settings template; one grouped card per list, `FriendRow` and
    `AdminReportRow` on `ListRow` (68), switch rows of 56, text links with a 44 target. Friend requests
    answer with a tonal « Accepter » and a plain « Ignorer » (the Discussions tab too); a profile holds
    one `primary` at a time, whether the friend message or the « Écrire » message is being written
    (both open: none). Filled red is only the button of the account deletion; « Arrêter la
    synchronisation » is a red text row, the moderation actions are `dangerSoft`. Legal texts keep a
    reading width of 640 (`readingWidth`, not a charter number). Not in code: the row « Supprimer mon
    compte » at the bottom of the settings (that screen is in the profile family).
  - Last screens (step D13): the sign-in screen (the neutral mascot over the name and the tagline, the
    Apple and Google buttons, errors as a danger banner, the legal sentence with its two inline links), the
    welcome (the wink mascot, the four choices as one `ListGroup` of `ListRow`s), the not-found screen
    (`EmptyState`), `PhotoViewer` (on `viewerColors`, the close button an `IconButton` `material`) and the
    signing reminders. Components that no screen imports any more are deleted (`CareCard`). Gap: the legal
    links of the sign-in stay inline in their sentence (a `TextLink` is a block of 44, not a word).
- **Lint guards** against literal values: errors since step D13 (`mobile/eslint.config.js`,
  `no-restricted-syntax`, and a test for colour literals). No screen or component is exempt, the primitives
  included; only `src/theme/` (the token files), tests, test helpers and the development tools are outside
  the guards, and the colour test's allow list is empty. The photo viewer's black and white are the
  `viewerColors` token.
- **Feed greeting with a count:** in code (step D1): the endpoint, `useVisitFeed()` and the caption of
  `newCountCaption()` (V2 §4.8).
- **Product ideas set aside (Default):** « Ta prochaine balade » in the inbox, weekly rhythm, « one
  year ago » memories, weekly recap. Each needs a specification line.

The migration (tokens, primitives, templates, screens, moments, navigation layer) is planned in
[plan-ui-charter.md](../plan-ui-charter.md).
