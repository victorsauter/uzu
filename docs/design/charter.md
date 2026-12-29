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

**The charter is in code since 05/12/2026, except what section 13 lists.** It was written on 04/12/2026
from a UI/UX review and from drawn mock-ups, and the migration of
[plan-ui-charter.md](../plan-ui-charter.md) is done. For what is still marked « proposed »:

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
| `panel` | `#FBF6EC` | `#2A2420` | The solid body of the map's results panel (section 5.5); in dark the same as `surface` | In code (#84) |
| `panelCard` | `#FFFDF9` | `#362F29` | A compact result row of the map's panel, and its search field | In code (#84) |
| `carerMark` | `#3B6B34` | `#B5CC8A` | The house glyph of the carer chip and rows (the carer pin's fill) | In code (#84) |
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
| `successSoft` | `#E4ECD3` (In code) | `#333D25` (Decided) | `success` on it | Success capsule of the `ActionBar` (`done`; the walk detail no longer uses it since #87), success badge | In code (light and dark) |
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
| `displayCompact` | 30 / 34 | 800 | Display | The feed greeting « Bonjour Marie » only (the mock-up draws it one step under `display`; « Discussions » keeps `display` 34 / 40) | In code (#82) |
| `detail` | 15 / 20 | 400 | System | The value of a settings row (« Altkirch », « 8 amis »), the commune line of a profile, the empty sentence of « Mes organisations » | In code (#90) |
| `tileTitle` | 18 / 22 | 800 | Display | The name on a dog tile of « Mes chiens » (mock-up M-Profil) | In code (#90) |

Where the display face is allowed, and nowhere else:

| Place | Metrics | Weight |
|---|---|---|
| Screen title (tab) | `display` 34 / 40 | 800 |
| Detail screen title | `title` 28 / 34 | 800 |
| Title of a coat block | 22 / 28 (`heading` metrics) | 800 |
| Big number (date and time in the rendez-vous block, a figure) | 28 / 34 (`title` metrics) | 800 |
| Name on a dog tile (« Mes chiens ») | `tileTitle` 18 / 22 | 800 |

Rules:

- Letter spacing of the display face: −0.02 em (about −0.7 at 34). **In code** (`Text` multiplies the size by `displayLetterSpacing`).
- No weight override case by case: pick the role. The review counted 21 inline `fontWeight` overrides.
- Button sizes have their own label sizes (section 4.1); they are not new roles.
- Every text scales with the system text size (section 10).
- If the display font fails to load (or has not answered after 4 seconds), the system font is used
  with the metrics and weights of the tokens (`title` falls back to 700), without the letter spacing.
  **In code.**
- `Text` is the only place that chooses the face: `display`, `displayCompact`, `title` and `tileTitle` use it,
  and `face="display"` puts another role in it for the two other places of the table above (the title
  of a coat block, a big number).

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
navigation, 2 between icon and label, icon stroke 1.8) are the token `tabBar` (**In code**, ADR 0068).
Its labels (`tabLabels`: iOS 10 / 12 / 600; Android 11 / 14 with 500 inactive and 700 active), its unread
badge (`tabBadge`: 18 minimum, 2 ring, 11 / 14 / 700) and the top radius of the docked bar on iOS
(`dockRadius` 24) come from the mock-ups, which win over the earlier charter values (owner decision of
#81, applied in #82); they are not text roles.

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
| `grabber.top`, `grabber.gap`, `grabber.opacity`, `grabber.darkOpacity`, `grabber.android` | 6, 5, 0.3, 0.4, 32 × 4 at 12 with 8 under | Where the grabber sits in the map panel: from its top edge, to the field under it, the `textMuted` fill, and the Material handle on Android. **In code** (#84) |
| `mapPanel.*` | see section 5.5 | The sizes of the map's panel the scales do not hold: field, chip glyph, count line, first result, compact row, small sticker. **In code** (#84) |
| `opacity.disabled` | 0.5 | A disabled control that keeps its look |
| `opacity.pressed` | 0.85 | A pressed row, card or image |
| `opacity.cancelled` | 0.75 | The card of a cancelled walk in a list: set back, still readable (`WalkCard`). **In code** (#112) |
| `opacity.sending` | 0.6 | My message while it is being sent (`PendingBubble`). **In code** |
| `opacity.ripple` | 0.12 | The tint of an Android ripple: the control's foreground colour at 12 % (Material). **In code** |
| `buttonPaddings` | `sm` 14, `md` 18, `lg` 24 | Horizontal padding of the three button sizes (section 4.1). **In code** |

The opacities are the values the app already used most (disabled 0.5 in `Button` and `Chip`,
pressed 0.85 in `Button` and `ParticipantsCard`), so that adopting them changes nothing. The veil of
the map panel's background layer is gone (#84): the panel is solid. There is no dark veil over a photo
in the app today.

### 3.6 Shadows

| Token | Use | Status |
|---|---|---|
| `shadows.floating` | Floating control drawn without Liquid Glass | In code |
| `shadows.menu` | Menu open under its pill | In code |
| `boxShadows.panel` | The map's solid panel, casting upwards: `0 -6px 24px` at `rgba(31,26,23,0.10)` (dark `rgba(0,0,0,0.4)`), written as a `boxShadow` string so it is identical on both platforms | In code (#84) |
| `boxShadows.mapButtonOpaque` | The round buttons floating over the map on Android: `0 2px 8px` at `rgba(31,26,23,0.16)` (dark `0 6px 18px` at `rgba(0,0,0,0.5)`) | In code (#84) |
| `shadows.pin`, `shadows.pinSelected`, `shadows.userDot` | Map pins and the « Ta position » dot (section 4.23): `#1F1A17` at 0.25 (radius 3, offset 0 / 2), 0.32 for a selected pin (radius 6, offset 0 / 4), 0.3 for the dot; in dark `#000` at 0.45, 0.5 and 0.5 | In code |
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
| Tab bar | Near-solid cream capsule: blur under `capsuleFill` (`rgba(251,246,236,0.72)`; dark `rgba(42,36,32,0.66)`), 1 px `capsuleEdge`, shadow `0 8 24` (#81, #82). Never Liquid Glass | Opaque `surface` capsule, 1 px `border`, shadow `0 6 18` |
| Floating controls over the map or a photo | Glass circle 44 | Opaque `surface` circle 48 with shadow |
| Compact header after scroll | Glass bar | Opaque small top app bar with a hairline |
| Docked action bar | Same cream material as the tab bar, top radius 24, 1 px edge at the top and sides, shadow `0 -8 24` | Opaque `surface`, square, 1 px top `border`, shadow `0 -2 12` (dark `0 -6 18`) |
| Sheets | System sheet material | Opaque `surface`, drag handle |
| Content (cards, blocks, lists) | Never glass | Never glass |

Rules:

- Glass only for the floating navigation and control layer. Never on content, never glass on glass.
- `mobile/src/components/Material.tsx` (**In code**) already chooses: Liquid Glass on iOS 26 and later,
  blur under a tint on older iOS, a nearly opaque background on Android and the web, opaque with
  Reduce Transparency. Its `cream` tint (the tab bar capsule, and the `dock` variant of the action
  bar) is never glass: the system blur under `capsuleFill` on iOS, the opaque `surface` on Android
  and with Reduce Transparency. Their shadows are the CSS `boxShadow` strings of `boxShadows`.
- No custom background behind system bars.
- Android: no `expo-blur`, no imitation of glass. Opaque tonal surfaces only.

## 4. Components

Each component lists the existing file it maps to (checked with a listing of `mobile/src/components/`
on 04/12/2026) or « new ».

### 4.1 Button

- **Purpose:** an action. Capsule, label in sentence case, verb first.
- **Maps to:** `Button.tsx`. **In code** (migration step B1): variants `primary`, `tonal`, `plain`,
  `dangerSoft`, `danger`, and `onBanner` (only `Banner` uses it); sizes `sm`, `md` (default), `lg`;
  capsule; `icon`; the former `secondary` is now `tonal`, with no alias.

| Variant | Fill | Label | Use |
|---|---|---|---|
| `primary` | `primary` | `onPrimary` | The one primary action of the screen |
| `tonal` | `primarySoft` | `primary` | Secondary action; replaces the former outlined button. Two buttons keep an outline, below: on a banner and, in dark, on a warm-black coat block |
| `plain` | none | `primary` | Low-emphasis action, text link in a row; target 44 |
| `dangerSoft` | `dangerSoft` | `danger` | Reversible destructive action (« Retirer ma zone ») |
| `danger` | `danger` | `onDanger` | Irreversible action, in its confirmation only (« Supprimer mon compte ») |
| On a coat block | Light: `background` on fawn; on warm black a dark tonal `#3A291B` (the `coatButton` token, in code). Dark: `primary` on fawn; `tonal` with a 1 px `primary` outline at 40 % on warm black | Light: `text` on fawn; sand on warm black. Dark: as the `primary` and `tonal` variants | The button inside a coat block (section 4.7) |
| `onBanner`, on a banner (**Decided**, 28/12/2026, **In code**) | `surface`, 1.5 outline (`borderWidths.control`) in the text colour of the banner | `primary` | The button inside a banner (section 4.15) |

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
| Plain | 44 | No circle, the three dots (`moreMark`) 22 in `textMuted`: the « … » of a post header (**In code, #85**) |
| On material | 44 on iOS, 48 on Android | Glass circle (iOS) or opaque `surface` circle with shadow (Android), over a map or photo |
| Map (`variant="map"`) | 44 on iOS, 48 on Android | The two round buttons over the « Carte » (« Agenda », « Ma position »): `Material` `tint="cream"`, never glass. iOS: cream capsule; Android: `#FFFDF9` with a 1 px `#E3D3BC` border and `boxShadows.mapButtonOpaque` (`0 2px 8px`, 16 %). Glyph `primary` in light, `text` (`#F6EEE2`) in dark, on `#2A2420` with `#4D4239`. **In code** (#84) |
| Compact | 36, target 44 | Quiet circle inside a card header (« … ») |
| Over media (`overMedia`, #86) | 44 on iOS, 48 on Android | iOS: dark glass circle (`overMediaFill` over a blur `overMediaBlur`, 1 px `overMediaEdge`, shadow `overMedia`), `onOverMedia` glyph 24. Android: opaque `surface` circle, `text` glyph 24, shadow `overMediaOpaque`; in dark a 1 px `border` edge. iOS with Reduce Transparency draws the Android circle |
| Bar (`bar`, #86) | target (44 iOS, 48 Android) | Bare glyph 24 in a compact title bar: `primary` on iOS, `text` on Android |

- Every icon button has an accessibility label in French (« Retour », « Plus d'actions », « Agenda »);
  the prop is required.
- The box that takes the press is at least `touchTarget` (44 iOS, 48 Android) whatever the circle
  drawn in it. The compact circle is `surfaceMuted` with a `text` icon 20 (the charter said only
  « quiet circle »). On Android the material circle is `Material`'s solid surface (`materialFallback`,
  nearly opaque) with the floating shadow.
- The back and « … » buttons over the hero map of a detail screen use `overMedia` (mock-ups « Balade »);
  the `material` and `map` variants are unchanged.

### 4.3 TextLink

- **Maps to:** `TextLink.tsx` (before: a `Pressable` around a `Text`). Role `link` by default, `button` for an action on the screen.
- **In code** (migration step B1), exported from the barrel and used by the screens.
- `label` metrics, `primary` colour, target at least 44 high. Used for « Annuler l'invitation »,
  « Signaler », legal links. The review found several under 44.

### 4.4 Chip

- **Maps to:** `Chip.tsx` (**In code**: one `Chip` with `kind` `filter`, `choice`, `floating`, `tag`, `interest` or `dog` (the dog tag of a post's reaction row, 32 high, thumbnail 24, 14 / 600, `surfaceMuted`: `postCard.tag`),
  an optional `icon`, `leading` element, `trailingIcon` and `count`; `ChipFace` is the same drawing
  without the touch, for a control that opens a menu of its own; `ChipRow` is the scrolling row with
  its fade). `MapFilterChips.tsx`, `FeedFilterChips.tsx`, `InboxFilters.tsx`, `ChoiceGroup` and
  `TagList.tsx` are built on it; `MenuPill.tsx` draws its pill with `ChipFace`.

| Kind | Height | Unselected | Selected |
|---|---|---|---|
| Filter | 36 | `surfaceMuted` fill, `text` label, no border | Light: `text` fill, `background` label. Dark: `pro` fill, `onPro` label |
| Form choice | 36 | same | same, plus a check icon 16 (`checkChip`, drawn at 2.4) |
| Floating (on the map material) | 44 | on `Material` | tinted |
| Dog tag | 28, not a button | `primarySoft` fill, round thumbnail 20 (an exception to the avatar scale, inside the 28 tag) and the name | — |
| Interest | 28, not a button | `surfaceMuted` fill, `text` label 13 / 600 (`captionStrong`), padding 10 either side (`profileLayout.interestTagPadding`): the interests of a member (`TagList`, the default; `kind="tag"` keeps the fawn tag for a candidate's highlights) | — |

Rules:

- A filter chip row scrolls horizontally to the screen edge and shows it with a fade at the edge.
  It is never clipped.
- Label 15 / 600; icon 20 when there is one. Padding 16 (12 before an icon, 4 before a leading mark),
  height a minimum so that large text grows it. A screen whose mock-up draws it otherwise passes
  `gap` and `paddingHorizontal` (the Discussions chips: 8 and 14; the map's: 6 and 14); `ChipRow`
  `longFade` draws the 48 fade of the Discussions mock-up, `fadeWidth` any other width (the map's 64).
- **Chips of the map panel (#84):** the glyph is a plain 20 mark, not a coloured disc: the paw
  (`pawMark`, `primary`) for « Balades », the house (`houseMark`, `carerMark`) for « Gardiens », and the
  marks of the other kinds; in a selected chip the glyph takes the label colour. The row fades into the
  panel's `panel` colour (`fadeColor`).
- Selection: state change in 140 ms (the fill; none with Reduce Motion) and a selection tick (a chip
  with a `selected` state; a chip that only opens something has none).
- Disabled: `surfaceMuted` fill and `textMuted` label, never a lowered opacity (**In code**).
- A 36 chip keeps a touch target of `touchTarget` through `hitSlop`.
- **Form choice (#89, mock-ups « Formulaire »):** 36 high, padding 14, gap 6 between the check and the label, label 14 / 600 (`walkForm.choiceChip`); a row of them is at least `controlHeights.md` high and centres its chips. It applies to every form that uses `kind="choice"` (walk, dog, care request, organizer choice).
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

**Badges of an organisation** (**Decided**, 28/12/2026, [ADR 0080](../adr/0080-organization-screens-validated-on-28-december-2026.md); **In code** in the administration, `src/lib/adminOrganizations.ts`; « Validation retirée » also on the cards of « Mes organisations », `OrganizationCard.tsx`), beside the four states that
have a label today (« En attente », « Validée », « Refusée », « Fermée »). They wrap, 4 apart:

| Badge | Tone | When |
|---|---|---|
| « Validation retirée » | Danger soft | The approval was withdrawn. It takes the place of « Refusée », which stays for an organisation never validated |
| « Changement demandé » | Warning | A change of name or type is waiting. Beside the state, never in its place |
| « Renvoyée après un refus » | Sand | Beside « En attente »: the owner corrected the page and asked for a new validation. After a withdrawal: « Renvoyée après un retrait » (not drawn, by delegation) |

A change request has its own states: « En attente » (warning), « Acceptée » (success), « Refusée » (danger soft),
« Annulée » (neutral).

**Sticker badge** (`StickerBadge.tsx`, **In code**: walk cards, the feed, the map result and the walk page; tokens `badgeSizes.sticker`, `stickerBadge`): the one badge with B's character. At most two per screen, for a small status
only (« Chaque semaine », « 8 places restantes »).

- Sand (`infoSoft`) or off-white (`background`) fill, 1.5 px warm-black (`text`) outline, hard shadow
  2 × 2 with no blur in warm black, capsule, height 28, `captionStrong`, padding 12, rotated −2°.
- **Dark (Decided, In code):** `infoSoft` fill, `text` label, 1.5 px outline in `info`
  (`#E9C9A0`), hard shadow 2 × 2 with no blur in `info` at 55 % opacity, same −2° rotation.

**CountBadge** (`CountBadge.tsx`, **In code**, on the unread conversation rows since D2; `badgeSizes.count`): circle of 20 (grows to a capsule for two digits), white `captionStrong`. On a conversation row (`variant="row"`, issue 88) it is padded 6 with the number in 12 / 20 / 700. On a tab icon (`ring` prop, #82) it is the mock-up's badge: 18 at least, `danger` fill, 2 px ring in the colour of the bar under it (iOS light `background`, otherwise `surface`), 11 / 14 / 700.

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
- **On the walk sheet (`onSheet`, #87).** The walk detail sheet is `surface` in dark (6.2), so a card
  on it would not read: with `onSheet` it takes `surfaceMuted` in dark (one step above the sheet, like
  the fact tiles) and its pressed rows go to `surface`; light is unchanged. `ListGroup` passes it on;
  the participant rows and the discussion card of the walk detail use it (`useCardFills`).

### 4.7 Coat block

- **Maps to:** `CoatBlock.tsx` (**In code** since B7: the feed, the walk cards, the walk page, the profile and
  the care request form). Props: `coat` (`fawn`, `warmBlack`, `sand`), `kicker`, `title`, `text`,
  `button`, `action` (a link with a plus in the header row, see below), `sticker` (a `StickerBadge`), `strip` (the map strip slot), `caption` (a line under the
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

- **Header action (In code, #90):** `action` draws a link at the right of the title on a row of 44 (« + Ajouter un chien » of « Mes chiens »): plus 20 (stroke 2) and a `label` 15 / 600 in the title colour (`primary` in dark), target 44 (48 on Android) reaching 8 past the block's padding; the block is then 12 from its top (the row makes up the 4), 16 at the sides and the bottom. Without `action` the padding is 16 all round.
- A map strip inside it: height about 96 (`coatBlock.stripHeight`, **In code**), radius 12, with the pin.
- **`layout="feed"` (In code, #85):** the roomier new walk of the feed (6.1): padding 20, groups 14 apart (`coatBlock.feed`), a paw before the kicker, the title in `blockTitle` (24 / 28), the date line in `detail`, the strip with radius 16 and the sticker laid over its top right corner (10 in), the place line in `captionMedium` under it, and the button across the block in 16 / 600 (`coatBlock.feed.buttonLabel`). The default layout is unchanged.
- The light button of the fawn block (light) and the tonal button of the warm-black block are drawn by
  `CoatBlock` itself (no `Button` variant has these colours); the fawn block in dark and the sand block
  use `Button` (`primary`, `tonal`). The kicker is `onPrimary` (fawn), sand `infoSoft` (warm black) or
  `info` (sand) in light; `primary` or `textMuted` in dark.
- **Split layout (In code, #86):** `layout="split"` draws the « Rendez-vous » block of the walk page
  in two rows 12 apart (the block's gap): the kicker over the title at the left (2 apart,
  `coatBlock.kickerGap`) and `titleEnd` at the right, both in the display face 26 / 30
  (`coatBlock.splitTitle`) and bottom-aligned; then the text (`detail`, it wraps) at the left and the
  button at the right. `button.icon` puts a glyph 20 before the label (the navigation arrow of
  « Itinéraire »; padding 14 before the icon, 16 after the label). The default `stacked` layout is
  unchanged.
- **At most one per screen.** Never two blocks of the same weight.
- When the block opens something, the whole block is the target; its light button repeats the same
  action and is read as one element by the screen reader.

### 4.8 ListGroup and ListRow

- **Maps to:** `ListGroup.tsx` and `ListRow.tsx` (**In code**; they replaced `ListItem.tsx`,
  removed in #112). `FriendRow.tsx` is a `ListRow`. `ParticipantRow.tsx` (6.2) and `ConversationRow.tsx`
  (since issue 88: see 6.5, it reads the `ListGroup` position for its hairline) draw their own row from
  their mock-ups.
- **Rule:** a list is **one grouped card** (`list` card) with inset hairlines (`border`, inset 16 from
  the left, or past the leading icon or avatar). Not one card per row.

| Row | Height | Content |
|---|---|---|
| Simple | 56 | Icon 24, title (`subheading`), optional value (`caption`), chevron |
| Profile list (#90) | 56 | Icon 24 in `primary`, title (`subheading`), value as a `figure` (17 / 600, `text`: « 5 ») or a `detail` (15, regular, `textMuted`: « 8 amis », « Altkirch »), chevron when it opens something |
| Avatar | 68 | Avatar 44, title, caption, trailing element |
| Conversation | 68 | Avatar 44, name, one-line preview, time and count aligned right |
| Switch | 56 | Label (`body`), switch at the right |

- The whole row is the target. Pressed state: `surfaceMuted` on iOS (`surface` in a dark group `onSheet`, 4.6), ripple on Android.
- A destructive row is plain `danger` text, no icon fill; it may keep its chevron when it opens a screen (« Supprimer mon compte »).
- **In code:** `ListRow` takes `icon` (`iconColor` `text` by default, `primary` for the fawn icons of the profile lists) or `avatar`, `title`, `subtitle`, `value` (`valueVariant` `caption` by default, `detail` or `figure`), then a trailing
  chevron (the default on a pressable row), `toggle` (a switch: the row is the `switch`) or a
  `trailing` slot. Heights are `rowHeights.md` and `rowHeights.lg` as minimums (the row grows at
  large text). The hairline sits above each row but the first, drawn by the row, inset 16 plus
  the width of its icon (24) or avatar (44) plus 12; `ListGroup` only tells the row whether it is
  the first.
- **Title on two lines (Decided, 28/12/2026, [ADR 0080](../adr/0080-organization-screens-validated-on-28-december-2026.md); In code, `titleLines={2}`):** in the administrator's lists of
  organisations the title takes up to two lines, then an ellipsis, because a name holds up to 80
  characters and its end can tell two organisations apart. One line stays the default of
  `ListRow`. Under the title, one line of `caption` per fact, then the badges (4.5).
- **Row of an earlier request (Decided, 28/12/2026; In code, `EarlierRequestRow`):** what was asked (`label`), its date
  (`caption`, `textMuted`), the reason when there is one (`detail`, « Motif : … »), then the badge of the
  answer. Padding 12 and 16, no icon, no chevron: the row is not pressable, all it knows is on it.

### 4.9 SectionHeader

- **Maps to:** `SectionHeader.tsx` (**In code**). The review found ten renderings.
- `heading` 22 / 28, 24 above, 12 below, always outside the card.
- Optional trailing action: `plain` button (« Tout voir ») with a 44 target, or a quiet figure
  (« 3 / 8 »).
- **In code:** `title`, `action` (`label`, `onPress`, optional `accessibilityLabel`) or `figure`,
  `first` for the first section of a screen (no 24 above). The title has the role `header`. The
  action is a `TextLink` (4.3, role `button`), pulled back so that the row keeps the height of its
  title.
- **Figure of the administration's lists (In code):** `figureVariant="label"` draws the figure in `label` on the
  baseline of a title of 22 (mock-up A2).
- **Compact (In code, #86):** `compact` draws the title 20 / 26 / 700 (`compactSectionTitle`) and the
  figure in `label` (15 / 600, `textMuted`) on the title's baseline, same 24 / 12 rhythm. Used by the
  sections of the walk page (Description, Règles, Participants, Discussion, Souvenir).

### 4.10 Fields

**Text field** (`TextField.tsx`, **In code**, aligned on 04/12/2026):

- Height 52 as a minimum (`controlHeights.lg`, it grows with enlarged text), radius 12, border 1.5 px `border` (`primary` on focus, `danger` on error), `surface` fill.
- Label above (`captionStrong`, 13 / 600, in `textMuted`: the label of every field, #89). Text inset 14 on each side (`fieldBox.paddingHorizontal`). « Facultatif » at the right of the label line, `caption` in `textMuted` (`optional` prop; the string is `t.common.optional`).
- **Placeholder = an example** (« Par exemple : Tour du lac tranquille. »).
- **Helper text under the field = a rule** (`caption`). The error replaces the helper, in `danger`.
- Multiline: same border and radius, grows with its text, minimum three lines. `lines={1}` keeps the 52 box with one line of text centred in it (the walk description and rules, #89).

**Date, time, duration and select** (`DateField.tsx`, `DateTimeField.tsx`, `DurationField.tsx`, `SelectField.tsx`, **In code**):
drawn exactly like a text field, 52 high, with a calendar, clock or chevron icon (20) at the right.
**Date row of the walk form (#89, `DateTimeField` with `shortDay` and `trailing`):** one row of three columns under two labels: the date takes the room left (« jeu. 10 déc. », calendar icon 20), the time is 96 wide with a chevron-down 16, the duration 84 wide at least with a chevron-down 16 (`walkForm.dateRow`, fields padded 12, 6 apart); « Date et heure » is over the date and the time, « Durée » over the duration. The duration column grows to its text when « 1 h 30 » does not fit 84. At enlarged text the three stack. **Duration (`DurationField`, decision of #81):** the one control for a duration ([ADR 0077](../adr/0077-screen-rules-of-23-december-2026.md)), a picker, not a stepper: it shows « 1 h » and opens a `SelectSheet` (4.20) of the values from 15 min to 8 h by 15 (32 values, same bounds as before), the chosen one checked and scrolled into view, the range (« Entre 15 min et 8 h. ») as its subtitle; choosing a value applies it and closes the sheet. On its own line (the care request form) it takes a `label`: it is then drawn like a `SelectField`, 52 high with a chevron 20 and its rule under it (« 3 h au maximum. »), and the list holds the values of that form (15 min to 3 h by 15 for a walk, 1 h to 14 h by 30 for a day).
Date and time may sit side by side on one line (`FieldRow`: each takes an equal share, they stack at
130 % text; `DateTimeField` uses it for its day and its time). `SelectField` shows a value or a
placeholder and calls `onPress`; the caller opens its menu or sheet. The existing `DateField` keeps its
clear button under the field.

**Stepper** (`Stepper.tsx`, **In code**): a 52 field holding the value, with « − » and « + » round
buttons at the right: each is a 44 touch target holding a 36 disc (`walkForm.stepperDisc`, #89) with the minus or the plus drawn at 12 long (`minusField`, `plusField`), disabled at the bounds. Each button has a
label built from the field label (« Diminuer nombre maximum de chiens »). The two buttons are built
locally from `PressableScale` and `Icon` and should move to `IconButton` (4.2).

**Segmented control** (`SegmentedControl.tsx`, **In code**, used by the walk form and the audience of a souvenir): for a choice between **two named options** (« Laisse obligatoire » /
« Liberté possible », « Ouverte » / « Sur approbation »). Track 44, `surfaceMuted`, capsule, padding 4;
two segments of 36 sharing the width; the selected one is warm black with a `background` label (in dark:
`pro` with an `onPro` label, as the chip of section 4.4).
Screen readers get a radio group (radios with their `selected` state). Two to four segments; choosing one gives a selection tick, and the selected segment slides to its place in 140 ms (at once with Reduce Motion). No shadow, no border, in light and in dark. On Android each segment has its own ripple, in its label colour, clipped to the segment's capsule.

**Switch row** (`SwitchRow.tsx`, **In code**): for a **true yes / no** (« Répéter chaque semaine »).
At least 56 high (`rowHeights.md`), the whole row toggles, label `body`, the platform switch at the right; helper text under it when the choice has a
consequence. The `field` variant (#89, the walk form) draws the row inside a bordered box like a field (radius 12, border 1.5, `surface`, inset 14) with the helper under the box and no section title of its own; the switch is the platform's on iOS (white thumb on the fawn track) and, on Android, a drawn 51 by 31 switch with a 27 thumb (`walkForm.switchTrack`), the shape of the mock-ups.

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
  (`WalkRegistrationPanel.tsx`) uses it.
- The member's dogs as round avatars of 44, in one line.
- Selected: a fawn ring and a check (18 since #86, `avatarMarks.check`). A dog without a photo: the
  paw on sand.
- Each avatar is a toggle with a label (« Filou, Moyen, choisi »).
- **Registered (#87, mock-ups « Balade, inscrit »):** a dog the member registered on the walk himself
  (accepted, still cancellable) is drawn chosen, ring and check, and stays enabled; it reads
  « Filou, inscrit » (`registered`). Pressing it asks to cancel that registration (the confirmation of
  6.2), it does not toggle a choice.

### 4.13 Slots summary

- **Maps to:** `SlotsSummary.tsx` (**In code**: slots of 34 since #87, `participantsBlock.slot`, the
  rule of eight in `slotsLayout`); `ParticipantsCard.tsx` draws it.
- One slot per place of the walk (eight for an eight-place walk), in one line, spread over the width
  (`space-between`, the mock-ups « Balade, inscrit »).
- **More than eight places (Decided):** eight slots, then a « +N » marker for the places not drawn
  (« +4 » for a twelve-place walk); the summary never wraps to a second line. A walk without a place
  limit shows only the registered dogs, with the same « +N » beyond eight.
- A filled slot shows the dog's photo; an empty slot is a dashed circle with an outline paw (since
  #86: edge `slotEmpty`, paw `rowPaw` 16 in `slotEmptyGlyph`, the mock-up values).
- The member's own dog gets a fawn ring: a 2 gap (`slotMineGap`, the colour under the slot), then a
  2 `primary` ring; the others a 2 ring of `surface`. The member's own dogs come first (#87).
- On the sand participants block (`onSand`, 6.2) the empty slots are darker: `slotEmptyOnSand`, paw
  `slotEmptyGlyphOnSand`.
- It is a summary: decorative for the screen reader, which reads the count (« 3 chiens sur 8 »).
- Under it, one row per member (section 4.8, avatar row 68, `ParticipantRow`), the whole row
  tappable: see 6.2.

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
- **A refused action outside a form is a danger banner** ([ADR 0077](../adr/0077-screen-rules-of-23-december-2026.md)): `live`, first element of the page,
  which scrolls back to it (`scrollToTopOn`). This includes a button placed in the page (the friend
  button of a profile, the actions of a moderation report): no red line next to the button. A form
  follows 4.17. The places that do not follow the rule yet are listed in the ADR (known gaps): do not
  copy them.
  On the page of an organisation this banner sits just under the photos, above the name.
- **Button of a banner (Decided, 28/12/2026, [ADR 0080](../adr/0080-organization-screens-validated-on-28-december-2026.md); In code, `Button` `onBanner`):** `surface` fill, `primary` label, 1.5
  outline in the text colour of the banner (`danger`, `warning` or `info`); 44 high, as wide as the
  text column of the banner, whatever its label, and 12 under the text. It applies to **every** banner that
  has a button, « Réessayer » included. The `tonal` button it replaced nearly vanished: its fill is too
  close to the banner's. While what it does is under way it shows the spinner of 4.1 (`action.loading`).
  Ratios (WCAG formula); `badges.test.tsx` asserts the outline and the label:

| Pair | On `dangerSoft`, light / dark | On `warningSoft`, light / dark | On `infoSoft`, light / dark |
|---|---|---|---|
| `primarySoft` fill (before) | 1.05 / 1.01 | 1.05 / 1.10 | 1.31 / 1.07 |
| `surface` fill alone | 1.24 / 1.25 | 1.25 / 1.39 | 1.55 / 1.36 |
| Outline on the banner | 5.28 / 6.87 | 5.63 / 6.64 | 6.42 / 7.16 |

  The label (`primary` on `surface`) reaches 5.48 in light and 6.86 in dark. The outline is what makes the
  button readable as a button: the fill alone is not enough.
- **Several paragraphs (Decided, 28/12/2026; In code, `message` as a list):** a banner may hold more than one paragraph,
  8 apart (`spacing.sm`), under one title: the fact or the reason first, then what to do about it, then
  what goes on meanwhile. The button closes it. The text of a banner is in `body` under a title, in
  `label` without one.
- **A reason written by an administrator** is shown exactly as it was typed, after « Motif : », without
  added quotation marks.

### 4.16 Toast

- **Maps to:** `Toast.tsx` (**In code**, B8: `ToastProvider` mounted once in the root layout,
  `useToast().show({ message, kind, action })`; one at a time; it stays `motion.durations.toast`
  (4 s), `toastWithAction` (7 s) with its single action, « Annuler », or « Écrire » after a friend
  request is accepted ([ADR 0077](../adr/0077-screen-rules-of-23-december-2026.md)); it rises in `slow` (320 ms),
  fades only under Reduce Motion; above the docked bar through `useToastClearance`).
- A floating capsule (glass on iOS, opaque on Android) with a check and a short message
  (« Souvenir publié »). Appears in 320 ms with the success haptic and leaves by itself. No close
  button. It is announced to the screen reader.
- « Valider » and « Accepter » in the administration (6.7) answer with a toast: « Organisation validée », « Changement
  accepté » (not drawn, by delegation).

### 4.17 Docked ActionBar

- **Maps to:** `ActionBar.tsx` (**In code**, B8: on `Material` `dock`; placed with `Screen`'s
  `footer`, which pads the scroll by its height plus 24 and leaves it the bottom safe area; it rides
  on the keyboard through the screen's keyboard padding; a `summary` line may replace the reason;
  two buttons stack at 130 % text).
- Docked at the bottom of a form or detail screen, over the content, inside the safe area.
- Holds the primary button (52) or one line: dog selector + primary button, 12 apart (`spacing.md`,
  since #86; it was 8).
- When the primary button is disabled, its reason shows just above it (`caption`), never under it.
- The refusal of a submit that no field of the form can show (`error`: no connection, a limit reached)
  takes that same line, in `danger`, announced politely; it comes before the reason and the summary.
- iOS: the cream material of the tab bar (4.18), top corners radius 24, 1 px edge at the top and sides,
  shadow `0 -8 24`. Android: opaque `surface`, square, 1 px top `border` and a soft upward shadow
  (`0 -2 12`; dark `0 -6 18`). The mock-up wins over the former « glass » and « hairline » (#81, #82).
- The last section title of the content must stay visible above it.
- **Soft red main button (Decided, 28/12/2026, [ADR 0080](../adr/0080-organization-screens-validated-on-28-december-2026.md); In code, `variant: 'dangerSoft'`):** the main action of a form that only
  takes something away, and that can be undone, is `dangerSoft` in the bar: « Retirer la validation ».
  It is the only button of the bar. Filled red stays for
  the irreversible (3.1).

### 4.18 Tab bar and create button

- **Maps to:** `TabBar.tsx` (**In code**, ADR 0068), `CreateMenu.tsx`.
- **Decided:** a floating capsule with the four tabs (« Carte », « Fil », « Discussions », « Profil ») and a separate
  round create button « + » of 56 **at its right**, apart from it, on both platforms.
  ADR 0058 placed it in the centre; ADR 0066 partly supersedes it.
- Capsule 64 high, radius 32, padding 4, 16 from the screen sides. Active tab: a pill behind its
  icon (24, stroke 1.8) and label, which differs by platform (below).
- Icons are drawn from the mock-up SVG paths (`iconGlyphs`, names `tabMap`, `tabFeed`, `tabInbox`,
  `tabProfile`, and, for the profile (6.4), `rowRoute`, `rowPaw` (stroke 1.6), `rowFriends`, `rowPhotos`,
  `rowSouvenirs`, `rowCarer`, `rowReviews`, `rowSearch`, `rowPlus`, `plusStrong` and `checkStrong` (stroke 2),
  `mapPin`, `editPencil`; a shape may carry its own `strokeWidth`; `react-native-svg`): a folded map, a rounded document with three lines, one round
  speech bubble, a person outline without a circle. Labels: iOS 10 / 12 / 600 for every tab; Android
  11 / 14, 700 active and 500 inactive (`tabLabels`).
- Create button: 56, `primary` fill, `onPrimary` plus icon, label « Créer »; gap about 10 from the
  capsule. Pressing it opens the « Créer » sheet; the active tab does not change.
- **Material (Decided in #81, in code since #82):** the near-solid cream capsule of the mock-ups, not
  glass. iOS: the system blur under `capsuleFill` (`rgba(251,246,236,0.72)` light, `rgba(42,36,32,0.66)`
  dark), 1 px `capsuleEdge` (white at 70 % light, 14 % dark), shadow `0 8 24` (`boxShadows.capsule`).
  Android: opaque `surface`, 1 px `border`, shadow `0 6 18`, 12 above the gesture zone, no blur. With
  Reduce Transparency iOS draws the Android capsule. This replaces the earlier « glass capsule ».
- **Active tab, by platform (the mock-up wins, #81):** iOS: pill `tabPillIos` (`rgba(156,86,38,0.14)`
  light, `#453222` dark), icon and label `primary`. Android: pill `tabPillAndroid` (sand `#E9C9A0`,
  `infoSoft`, in light; `#453222` in dark), icon and label `tabActiveAndroid` (`#1F1A17` in light,
  `#E0A06C` in dark). Inactive tabs: `tabInactive` (`#1F1A17` light, `textMuted` dark) on both. This
  replaces the earlier `primarySoft` pill with a `primary` label on both platforms.
- Create button: `primary` fill with an `onPrimary` plus; iOS 1 px `createEdge` and a fawn shadow
  `0 8 24` (`boxShadows.create`), Android a fawn shadow `0 6 18`.
- Unread count on « Discussions » with a `danger` CountBadge and a 2 px ring in the capsule colour
  (`ring`, 4.5). Android Fil keeps the floating capsule (« Unifié » variant, #81).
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
  `IconButton` `variant="map"` (44 iOS, 48 Android, section 4.2), with the glyphs `calendarMark` and
  `locateMark` (#84).
- The search field and the filter chips stay in the bottom panel (section 5.5).

### 4.20 Sheets

- **Maps to:** `@gorhom/bottom-sheet` in `CreateMenu.tsx` and `FiltersSheet.tsx`, with the map panel (`PanelLayout.tsx`). **In code** since F2: the shared shape is `SheetChrome.tsx` (`sheetChrome`: `SheetBackground`, `SheetHandle`, `SheetBackdrop`).
- Top radius 28 (`radii.xl`). Opens with a spring from its origin in 220 ms, no haptic.
- Opaque `surface` in both themes; a drag handle 32 × 4 (`sheet` tokens) in `border`, on iOS as well as on Android (iOS system sheets have a grabber too). The map panel keeps its floating material and its own grabber (5.5), at the same radius.
- **`SelectSheet` (#89, `SelectSheet.tsx`):** a list of values to choose one from (the duration of a walk). Same chrome as above (opaque `surface`, top radius 28, handle, dimmed backdrop `sheet.scrim`), drawn in a `Modal` so that any screen can open it from within its content, which `@gorhom/bottom-sheet` cannot (it needs a full-screen host). Rows of `touchTarget`, the chosen one in `primary` with a check; a touch on a row applies and closes, a touch on the backdrop or the Android back button closes without a choice.
- The system form sheet with detents was compared with the current component: kept, no change of library ([ADR 0070](../adr/0070-sheets-keep-gorhom-bottom-sheet.md)). The system sheet was compared on paper, not tried on a device.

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
| Neutral | Logo, sign-in screen, the top row of my profile |
| Happy | Success, registration confirmed, feed greeting |
| Wink | Tip, welcome |
| Curious | Empty state, search without result |
| Asleep | Offline, nothing new, end of feed |

- Size: 40–56 next to a line of text; 96 in an empty state; at most once per screen. **In code:**
  `size` `xs` 35 (the head drawn 32 wide: the top left of my profile, #90), `sm` 44 (small form), `md` 56 (next to a line of text), `lg` 96 (empty state, default;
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
- Paw glyph (`pawMark`, filled), fawn when given, the outline one (`rowPaw`) in `text` before, with its count; comment count next to it (the round bubble of the tab bar, `tabInbox`); glyphs 22, counts 15 / 600 (`postCard`), 44 targets, no pill behind. The count has
  tabular digits, so it does not shift when it changes. The two sit on one row with the dog tag (6.1).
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

### 4.23 Maps, pins and « Ta position »

**In code** since issue #83.

- **Maps to:** `StyledMapView.tsx` (every map, with `UserDot`), `MapPin.tsx` (`MapPin`,
  `PinMarker`, `MAP_LAYERS`), `theme/mapStyle.ts`, `lib/mapKinds.ts`. Every map of the app is a
  `StyledMapView`, never a bare `MapView`: the « Carte » tab, the walk hero, the feed and coat block
  strips, the meeting point picker, the home area and the organisation map.
- **Map colours** (`mapColors`, light and dark, from the mock-ups « Carte »): ground `#F1EADB` /
  `#272B25`, parks `#DCE5C8` / `#2B3828`, water `#CFE0E6` / `#202D39`, roads `#FFFDF9` on a
  `#E3D3BC` casing / `#525949` on `#343930`, names `#62564A` / `#8C8778` with a halo of the ground.
  The countryside stays the plain ground; only parks are green.
- **Android (Decided):** Google Maps with one `customMapStyle` built from those colours
  (`mapStyles.light`, `mapStyles.dark`): no point of interest, no road shield, no transit, no icon,
  no indoor plan. The style follows a theme switch at run time.
- **iOS (Decided, [ADR 0071](../adr/0071-ios-map-style.md)):** Apple Maps, which takes no custom
  style: its muted variant (`mapType="mutedStandard"`) with points of interest, buildings, compass
  and scale hidden. Each platform keeps its own map (owner decision): Apple's palette, road
  shields, logo and blue-green dark map are accepted differences from the mock-ups.
- **Pins:** a 36 disc (`mapPins.size`) in the kind's colour with a 2 edge (`mapPins.edge`; white in
  light, `#1E1A17` in dark), the `pin` shadow and an 18 glyph in the kind's `on*` colour. Glyphs are
  drawn in SVG on a 24 grid, never with the native symbols (Android markers are pictures of their
  view and lost them): the paw filled for a walk, a briefcase for a professional walk (`pro` fill),
  outlines for the others (house for a carer, building for a kennel or a professional, school for a
  club, hand for a care request). No ring, dashed or not, and no circle around a carer.
- **Selected pin:** a 44 disc (`mapPins.selected`) with a 22 glyph and a pointer tail (a 12 square
  turned 45°, `mapPins.tail`) under it; the tip of the tail points at the place (`pinPlacement`).
- **« Ta position »:** the app's dot, not the system's blue dot: 18 (`userDot.size`) with a 3 ring in
  a 36 halo; white ringed in fawn in light, blue `#6AA7F0` ringed in `#1E1A17` in dark. Drawn by
  `StyledMapView` when `showsUserLocation` is set and the location permission is already granted
  (it never asks), following the device. It takes no tap.
- **Stacking (`MAP_LAYERS`):** the dot under the pins, the selected pin over the others.
- **Theme switch:** a pin and the dot are drawn again when the theme or the selection changes
  (`useTracksViewChanges`); on Android each theme gets a fresh native marker.

### 4.24 FactGrid

- **Maps to:** `FactGrid.tsx` (**In code**, `variant` `quiet` and `tile`): the facts of a detail screen,
  the label (`caption`, `textMuted`) over the value (`label`). `quiet` (default): `surfaceMuted` cells,
  radius 12, padding 12, 8 apart, two by two; a lone last cell takes the whole line. `tile`: the walk
  page (6.2).
- **Highlighted cell (Decided, 28/12/2026, [ADR 0080](../adr/0080-organization-screens-validated-on-28-december-2026.md); In code, `highlighted`):** in a before / after grid, the
  requested value is on `infoSoft` (sand), its label in `info`, its value in `text`; the current value
  stays quiet at its left. The label says which is which (« Nom actuel », « Nom demandé »), so that the
  colour is not the only cue.
- A value that does not change takes the whole line in a quiet cell (`wide`), and says so: « Type (ne change pas) ».
- The highlight means « this waits for your answer »: once the request no longer waits, every cell is quiet.
- A value is never cut in this grid: two names of 80 characters wrap and stay readable side by side.

## 5. Screen templates

A new screen picks one template. It invents nothing.

**In code (B8):** `DetailScreen`, `FormScreen`, `ListScreen` and `SettingsScreen` in
`mobile/src/components/templates/`, built on `Screen` (and its `footer` for the `ActionBar`), with
`status` and the `loading`, `empty` and `error` slots and pull to refresh. The compact header after
scroll (the system glass header on iOS, a small opaque bar with a hairline on Android, set by
`stackScreenOptions` in `mobile/src/lib/stackHeader.tsx`, phase F1) is in the stack. The floating
back and « … » of 5.1 are not in the templates. The
end of a list draws the asleep mascot on its sand disc; the default empty and error slots are
`EmptyState` and `ErrorState`. The screens use the templates.

### 5.1 Detail

Order, top to bottom:

1. Media header: the map with its pin for a walk (never a cover photo), a photo otherwise; radius 28
   for a sheet rising over it.
2. Floating back and « … » (IconButton on material).
3. Sticker badge (optional), title (`title`, display face), metadata line.
4. Facts: a grid of quiet cells or fact chips, not key / value cards.
5. Sections, 24 apart, each with a SectionHeader.
6. Docked ActionBar with the primary action, when the page has one.

- Secondary actions in the « … » menu, delete included. **Editing is there too**, first and named
  after its object (« Modifier le chien », « Modifier la balade »), never a docked button
  ([ADR 0077](../adr/0077-screen-rules-of-23-december-2026.md)). A page whose only action would be editing docks nothing. A secondary action that must be visible is a
  `tonal` button in the content.
- After scroll, a compact header with the title (glass on iOS, opaque with hairline on Android).
  **In code (#86):** `DetailTopBar` (templates). Over the media, the round `overMedia` back and « … »
  float at the top inset plus 8, 16 from the sides. Once the sheet reaches the bar
  (`isTopBarCompact`), they fade into a bar under the status bar: iOS 48 high, glass (`Material` tint
  over a blur, `capsuleFill`, 1 px `compactBarEdge`, shadow `compactBar`), title 16 / 22 / 600 centred
  between `bar` icon buttons; Android 64 high, opaque (`background`, `surface` in dark), 1 px `border`,
  title 20 / 28 / 500 at the left after the back arrow (`detailTopBar`). With Reduce Transparency the
  iOS bar is opaque too.
- **Sheet (In code, #86):** `DetailScreen` `sheet` draws the body as a sheet rising 28 over the media
  (`detailMap.overlap`), top radius 28, `background` (`surface` in dark), padding top 20 on iOS and 24
  on Android, with the Android drag handle (32 × 4, `textMuted` at 40 %, 12 from the top). `sheetEdge`
  holds what sits astride its top edge (the sticker badge, 14 above it, 20 from the left on iOS and 16
  on Android).
- Strong element: one coat block (for a walk, the rendez-vous).
- A page on which something is written or chosen in place (a message, a comment, a reason) keeps its
  content when it is read again and that fails. When the page is gone, hidden or closed to me, the error
  state replaces it, until it can be read again ([ADR 0079](../adr/0079-error-of-a-read-over-cached-content.md)).

### 5.2 Form

1. Header: « Annuler » at the left and a centred title on iOS; a close icon at the left and a
   left-aligned title on Android. Nothing at the right. The iOS title is one line and stays centred: it
   shrinks down to 85 % when it does not fit beside « Annuler » (`headerMetrics`), and is cut with an
   ellipsis beyond that. **« Annuler » (#81, #89)** is plain `primary`
   text with no pill (a native header item with `variant: 'plain'` and `hidesSharedBackground`, label
   and tint `primary`); it was checked over the iOS 26 glass header in light and dark, at rest and over
   scrolled content, and is legible. The glass header itself is the system's (the mock-up draws a flat tinted bar), but its
   **bottom edge is drawn at rest** as in the mock-ups: a 1 px border (`compactBarEdge`, `rgba(31,26,23,0.08)`
   in light, white at 14 % in dark) and the soft shadow `0 8px 24px` under it (`boxShadows.compactBar`),
   the same two tokens as the compact bar of the detail screens. `FormHeader` asks the `Screen` that holds
   it for them (`useHeaderEdge`; `HeaderEdge` draws a transparent box of the header's height over the
   content), so every iOS form header has them: the walk form (new and edit), the dog, organisation,
   care request, souvenir, report, carer profile and home area forms, « Modifier mon profil » and the dog
   invitation. **Android:** a bare close glyph (no disc) and a 20 / 500 title on a bar of the page
   colour, no hairline.
2. Optional preview block (the strong element; `WalkPreview` for the walk form, a coat block elsewhere).
   On iOS it starts **8 under the header bar**, as the mock-up draws it (`formTopPadding`: the system
   already insets the content below the glass header, so only the 8 comes on top); without a preview the
   first section keeps the screen inset of 16, and so does Android. The system header is 116 high on an
   iPhone 17 (62 under the status bar and a 54 bar) where the mock-up draws 102, so in absolute terms the
   preview is 14 lower than in the picture: the gap under the bar is the mock-up's.
3. Sections in groups, with SectionHeaders; fields of 52, label above.
4. Docked ActionBar with the `primary` button (52); when it is disabled, the reason sits just above it.
5. A refused submit is explained once: on its field when the form draws that field (section 7), else in
   the ActionBar, just above the button (4.17). Never at the end of the scroll, where nobody sees it.
   `useFormSubmit` applies this for every form (ADR 0073).
6. The error state replaces a form only when there is nothing to edit: its data was never read, or its
   thing is gone, hidden or closed to me when the form opens. Once the form is open, a read that fails
   leaves it with what was typed and its refusal
   ([ADR 0079](../adr/0079-error-of-a-read-over-cached-content.md)).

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

**When an action asks again (Decided, 28/12/2026, [ADR 0080](../adr/0080-organization-screens-validated-on-28-december-2026.md)), in the administration of organisations:** a refusal
that has its own screen, with its reason to write, is sent without a second question: writing the reason is
the confirmation. A withdrawal of an approval asks again, because it also acts on the page, the
registrations and the weekly walks. « Valider » and « Accepter » act at once.

### 5.5 Map

The map is full bleed. Order:

1. Top of the map: only the round « Agenda » and « Ma position » buttons (ADR 0054). Nothing else.
2. Bottom panel (top radius 28), from top to bottom:
   1. grabber;
   2. search field « Rechercher sur Uzu » (searches in place, ADR 0054);
   3. chip row: « Filtres » pill, then « Tout » and the kind chips, scrolling with a fade;
   4. the count line, then the list of results: the first result is the fawn coat block (the strong
      element), the others are compact rows.
3. Tab bar and create button under the panel.

**In code** since #84, from the mock-ups « Carte » (`docs/design/mockups/map-*.png`), iOS and Android,
light and dark. The sizes the scales do not hold are the token group `mapPanel`.

- **Panel:** solid `panel` (`#FBF6EC`, dark `#2A2420`), top radius 28, no glass, no blur; a shadow
  `0 -6px 24px` at 10 % (`boxShadows.panel`, same on both platforms). The grabber is 36 × 5 on iOS
  (6 from the top edge, 5 above the field) and Material's 32 × 4 on Android (12 from the top, 8 above
  the field), a `textMuted` fill at 30 % (40 % in dark and on Android).
- **Search field:** 52 high (`controlHeights.lg`), radius 26, `panelCard` fill (`#FFFDF9`, dark
  `#2A2420`) and a border of 1 `border` (dark 1.5, `#4D4239`); the `searchMark` glyph and the input 10
  apart, padding 18, input 17 regular. Placeholder « Rechercher sur Uzu ».
- **Chips:** see section 4.4 (« Filtres » pill with `slidersMark`, plain glyphs, 15 / 600).
- **Count line:** 28 high, « **21** résultats à flairer autour de toi »: the number in the display face
  22 / 800 (`heading` role weight overridden by the display family), the words in `body` `textMuted`,
  6 apart. The plural rule applies (« 1 résultat », and « 1 balade à flairer… » in the walk wording);
  « Recherche… » and « Aucun résultat » have no number; `100+` when the walk search is capped. Strings in
  `fr.ts` (`map.resultCountLabel`, `discover.resultCountLabel`). Its accessibility label is the whole
  sentence.
- **First result (`ResultHero`):** a coat block of `primary` (dark: `primarySoft`, kicker `primary`,
  title `text`, text `textMuted`), radius 28, padding 16, gap 4. Kicker row: the kind's glyph and the
  kicker in `captionStrong` (« Balade », « Gardien », « Club »; the states of a walk join it:
  « Balade · Pro »), and on the right the rotated sticker « 8 places restantes » (`StickerBadge`
  `compact`: 26 high, 10 each side; « Complet » when full; none for a place). Title in the display
  face 20 / 24, one line (wraps with large text). Date line 15 (`detail`), then the place line 13 / 500
  (« à 200 m · Parking de la mairie, Seppois-le-Haut »). The whole block opens the result; no button.
- **Other results (`ResultRow`):** a raised row of `panelCard`, radius 20, padding 16, `shadows.card`,
  for every kind (walks, carers, kennels, clubs, care requests): a 44 disc in the soft colour of the
  kind (`markSoft`, or the kind's colour at 14 %) holding its 20 glyph, a title in `subheading` 17 / 600
  on one line, and under it one `caption` line: for a walk « dim. 13 déc. à 11:00 · à 280 m · **3 places** »
  (`formatShortWalkStart`; the places left in `primary`, « Complet » when none; states after), for a place
  the kind's short name, the subtitle and the distance (« Gardien · Seppois-le-Haut · à environ 470 m »).
  A cancelled walk is struck through and dimmed. The whole row opens the result.
- **Which result is first:** the list is sorted by distance; the walk or place touched on the map is
  brought to the top, so it becomes the coat block.
- **Middle position:** on iOS the panel is **408 high on the mock-up's 844 screen** (its top 51.7 % down,
  `mapPanel.middleIos`), a share of the container, under the two limits below. On Android it is half of
  the visible map (below the buttons), as the Android mock-up draws it. The shared « half the visible
  map » rule put the iOS panel 5 % of the screen too low (on an iPhone 17 the controls zone is 126: 62
  under the status bar and the buttons, so half the visible map is 43 % of the screen against the
  mock-up's 48 %). In both, the middle is never less than the low position plus one card's top (small
  screen, large text) and always leaves some map above.
- **Low position (collapsed):** the panel shows exactly the grabber, the search field and the chip row,
  above the tab bar. The count and the list are in a body that fades out (and is hidden from screen
  readers and touches) at that position, so nothing peeks out around the bar (defect M13); they come back
  when the panel is raised. While searching, the search content takes the panel as before.
- The result count is never a row with a button (ADR 0060).
- A walk card on the map shows no photo.
- `WalkCard` and `PlaceCard` keep their white card as the default (`variant="card"`: the « Liste » view,
  an organisation's page); `variant="hero"` and `variant="row"` are the two forms of the panel. The feed
  and the Agenda do not use them (the feed redesign is #85).
- The map itself, its pins and the « Ta position » dot follow section 4.23.

## 6. Patterns decided on real screens

The mock-ups of section 12 show each pattern on iOS and Android.

### 6.1 Feed (« Fil »)

1. Greeting row: mascot « happy » (the head drawn 48 wide, `mascotSizes.greeting` 52) and « Bonjour Marie » (`displayCompact`), a caption under it (`detail`, 15 / 20) in
   `textMuted`, and **the Agenda at the right** (**Decided, #81**, version B of the extra mock-ups, **In code, #85**): the same `AgendaButton` as the profile's flat disc (44, `primarySoft` / dark `#453222`, `primary` icon), centred on the row; on iOS the caption then takes two lines beside it, which the owner accepted. The caption carries a count (« Deux nouvelles à renifler. »).
   **Decided:** the figure counts the souvenir and new-walk cards that appeared in the member's feed
   (filter « Tout », their own cards left out) since their last visit, kept on the account; with
   nothing new the caption is « Tu es à jour. ». « Une nouvelle à renifler. » for one; words up to
   nine, digits from 10; « Plus de 20 nouvelles à renifler. » beyond the cap. The word « aujourd'hui »
   is dropped, since the count covers more than the day. A visit is recorded when the tab is opened,
   at most once every 30 minutes. Specified in V2 §4.8.
2. Filter chips « Autour de moi », « Mes amis »: **« Autour de moi » is lit when the tab opens** (`FEED_DEFAULT_FILTER`, **In code, #85**, the mock-up's state; the launch prefetch reads it too); touching the lit chip again shows everything (`All`).
3. A new walk near you as the fawn coat block in its `layout="feed"` (**In code, #85**): padding 20,
   three groups 14 apart. Kicker with a paw 16 « Nouvelle balade près de toi », title `blockTitle`
   (24 / 28, display face, may take two lines), date line (`detail`, 15 / 20); map strip (96, radius 16,
   the pin) with the sticker badge « 8 places restantes » **over its top right corner** (10 from the
   top and the right) and under it the place line, **place first, distance last** (`captionMedium`,
   13 / 500); then « Voir la balade » **across the block** (44, 16 / 600, the cream capsule in light,
   the `primary` one in dark). The next new walks are plain cards, whose place line follows the same order.
4. Souvenir card (`media`, **In code, #85**): header of 68 (avatar 40, name `bodyStrong` 16 / 22,
   « Il y a 2 jours », and **the « … » menu** as a bare 44 button with the three dots 22 in `textMuted`:
   `IconButton` variant `plain`, `ActionMenu` variant `plain`), photos edge to edge across the card
   width (a pair 180 high, 2 apart), text, then **one row of reactions** (the paw and the comments, 22
   glyphs with their count in 15 / 600, 10 padding, 4 apart; the paw filled in `primary` once given,
   the outline one in `text` before) with **the dog tag pushed to the right** (`Chip` kind `dog`: 32,
   thumbnail 24, 14 / 600, `surfaceMuted`; several dogs wrap, still at the right; each opens its
   dog). The « … » offers what the souvenir's own screen offers in its menu, no more: on mine « Modifier
   le souvenir » (opens the souvenir in edit mode, `edit=1`) and « Supprimer le souvenir » (asks to
   confirm), on someone else's « Signaler ». The souvenir's own screen keeps its menu above the card
   and the card has none there. Tokens: `postCard`, `coatBlock.feed`.
5. End of feed: the asleep mascot on its sand disc and « Tu es à jour. » (`ListEnd`, **In code**, as 5.3).
   The greeting's happy mascot is far above: at most one in view.

### 6.2 Walk detail

**In code** since D6; the happy-mascot line since E2.

Redrawn on the mock-ups « Balade » (iOS and Android, light and dark) in #86, and its registered state
on the mock-ups « Balade, inscrit » in #87.

1. The map at the top, full width, under the top inset (`detailMap.height`: 244 on iOS, 208 on
   Android), with the round `overMedia` back and « … » over it (section 4.2); once scrolled, the
   compact title bar (section 5.1). On Android the map is padded at the bottom by the sheet's
   overlap, plus `detailMap.stickerClearance` (20) on a weekly walk, so the Google logo shows whole
   above the sheet and the sticker (Google's terms); iOS keeps Apple's mark unpadded.
2. A sheet rising 28 over the map (section 5.1): sticker badge « Chaque semaine » astride its top edge
   (14 above, 20 from the left on iOS, 16 on Android, tilted -2°), title (`title`, line 30), date line
   (`detail`, `textMuted`), then the organiser as a plain row: avatar 44, « Organisée par » (`caption`)
   over the name (16 / 22 / 600), chevron; the whole row opens the profile.
3. Rendez-vous as the warm-black coat block in the split layout (section 4.7): kicker « Rendez-vous »
   over the long day (« jeudi 10 déc. ») at the left and the time at the right, both 26 / 30 in the
   display face; then the address and the dark tonal « Itinéraire » with the navigation arrow on one
   row (it opens the directions).
4. Facts as a 2 × 2 grid of tiles (`FactGrid` `variant="tile"`, `factTile`): height 52, radius 16,
   `surface` (`surfaceMuted` in dark), columns 1.2 : 1, label 12 / 16 `textMuted`, value `label` on one
   line: « Gabarits », « Laisse » (« Obligatoire » or « Facultative »), « Accès », « Durée ».
5. Description and Règles (when the walk has them), each a compact SectionHeader (section 4.9) and its
   text.
6. Participants (#87, mock-ups « Balade, inscrit »), with at least one dog in: a sand block
   (`participantsFill`, radius 20, padding 16; it is not a coat block: no pattern, no sticker, so rule 3
   still counts one coat block, the rendez-vous). In it the compact SectionHeader « Participants » with
   « 3 / 8 » in `participantsCount`, the slots summary (`onSand`, 4.13), then « 5 places restantes »
   (or « Complet ») in `participantsCaption`. Under the block, 12 apart, one grouped card of member
   rows (`ParticipantRow`, row 68): the person first (avatar 44, « Toi » or the name 16 / 22 / 600,
   « avec Filou · Moyen » 14 / 20 `textMuted`), the dog's small photo (32), a chevron; hairline
   `memberRowHairline` inset 72. No size chip and no « … » button: badges show only for a status other
   than accepted, a legal category, or a dog in care. Order: my accepted rows, my own pending or
   declined registrations (cancelled ones are not shown), then the others. Empty (no dog in): the plain
   compact header, the slots, the curious mascot (tilted -12°) and « Aucun chien inscrit pour
   l'instant. » in `detail` `textMuted`.
   **Row actions (where the former « … » menus and « Mes inscriptions » went):** pressing a row runs
   its only action, or opens the app's menu at the finger (`AnchoredMenu`, on both platforms) when it
   has several: « Voir {person} » (not on my own row), « Voir {dog} », « Annuler l'inscription » on a
   registration I may cancel (spec 4.3: its author or an owner of the dog, before the start; a regular
   carer only his own, ADR 0050), « Retirer » for the organiser (also by swipe). The organiser's
   requests keep their ✕ / ✓ buttons. Screen readers get the same actions as accessibility actions.
7. « Discussion de la balade » closes the page. For a member (organiser or a dog accepted): one card
   with one row of 68, a tonal disc of 44 (`primarySoft`) with the bubble (22, `primary`), « Ouvrir la
   discussion » over « Échange avec l'organisateur et les personnes inscrites. » (14 / 20 `textMuted`)
   and a chevron; the whole card opens `walks/[id]/messages`. For a walk not joined, only the muted
   sentence (no card). The souvenir section follows a finished walk.
8. Registration bar, docked, **one line**: the dog selector (44 avatars) and the `primary` button
   next to it, 12 apart. The first dog that may come is chosen beforehand (`defaultDogSelection`: the
   first choice without an unavailable reason, none once the member has a pending, accepted or declined
   registration on the walk or another owner registered one of the dogs; a cancelled registration
   does not count), so the button reads « Inscrire Filou » at once; the member
   can still change the choice, and the request is the same. Unchecked, the button is disabled and its
   reason « Choisis au moins un chien » shows just above the bar (`caption`), as section 4.17 requires.

**Registered state** (#87, mock-ups « Balade, inscrit », iOS and Android, light and dark):

- **Decided in #81, in code since #87:** once the member has a registration he may cancel, the docked
  bar keeps the dog selector (his registered dogs drawn chosen, 4.12) and its primary button becomes
  the `tonal` « Modifier mon inscription » (52 high; light `primarySoft` `#F5E8D7` with `primary`
  `#9C5626` 17 / 600, dark `#453222` with `#E0A06C`). It replaces the « Inscrit » success capsule,
  which the walk no longer shows. Choosing another dog gives back « Inscrire {chien} ». The bar with
  only that button also shows on a full walk, or when no other dog can come, as long as there is a
  registration to cancel; a pending request has it too.
- « Modifier mon inscription » opens the app's menu on the button, one option per registration the
  member may cancel (« Désinscrire Filou »), then the confirmation (« Annuler l'inscription de Filou ? »,
  « Garder » / « Annuler l'inscription »). The same confirmation follows « Annuler l'inscription » in a
  row's menu and the press on a registered dog in the bar.
- On success: the success haptic only (a request waiting for the organiser has none).
- At rest: under the rows, a line with the happy mascot (« Tu y es ! On se retrouve jeudi à 18:30. »:
  « aujourd'hui », « demain », the weekday within the coming week, then the day with its date; and the
  time). There is no « Mes inscriptions » section: my registrations, pending ones too, are rows of the
  participants block.
- The organiser's own bar is the same bar when he registered a dog of his; his other tools stay in the
  « … » menu and on the rows.
- The organiser's actions are in the « … » menu.

### 6.3 Map

See template 5.5. Results: the selected walk as the fawn coat block (sticker badge for the places
left), other results as quiet cards (title, date and distance line).

### 6.4 Profile

My own profile follows the mock-up M-Profil (iOS and Android, light and dark; the content layer is the
same on both). Top to bottom:

1. A top row of 44: the neutral mascot (`xs`, the head 32 by 33) at the left, the Agenda at the right as
   the flat tonal disc (`AgendaButton`, 44, `primarySoft` fill, `primary` icon), 8 above the header.
2. Header (no cover photo, **Decided**; the cover is removed from the API and the photos already
   uploaded are erased; specified in V2 §4.1): a row 108 high with the avatar 96 and a column of
   text, gap 4: the name alone (`title`, one line: « Marie Schmitt », no « Bonjour … ! »), the commune
   with a map pin 16 (`detail`, `text`), « Membre depuis … » (`caption`, `textMuted`) and the green
   « Actif récemment » badge (`success`, check drawn at 2). 12 below it: the bio (`body`), the interest
   tags (`interest` chip: 28, `surfaceMuted`, 13 / 600), then « Modifier mon profil » (`tonal`, 44, with
   a pencil 20).
3. « Mes chiens » as the sand coat block: « + Ajouter un chien » is the link of its header row (hidden
   at 20 owned dogs, where a sentence says why), then the dogs as a **grid of two columns** (gap 12) of
   centred tiles (`DogTile`: `surface`, radius 12, padding 12 and 8, picture 64, the name in the display
   face 18, the breed and the size on two lines, 13 `textMuted`). What a row card showed only when it
   applies stays under the size: « Gardien régulier », the legal category, « aussi avec … ». One column at
   large text. A member without a dog sees the invitation sentence and the same link.
4. « Mon activité » (`heading`, then one grouped list of 56 rows, icons 24 in `primary`, hairlines inset 52):
   « Balades faites » and « Compagnons de balade » with their figure (`figure`, not pressable), « Mes amis »
   with « N amis » (`detail`, plus « N demandes reçues » under it when some wait) and a chevron, « Avis reçus »
   when there are reviews, « Photos » and « Souvenirs », « Je peux garder des chiens » (first, before the
   figures, for a member without a dog). **Photos and Souvenirs have no list screen of their own:** both rows
   open my public profile (`/users/[id]`), which holds the gallery and the souvenirs with « + Souvenir »;
   a screen of their own would be a new screen and is not drawn.
5. « Mes organisations » (**Decided**, extra mock-up of 2026-12-06): the same look as « Mon activité » (22
   heading, grouped icon list). Without an organisation, a sentence (`detail`, `textMuted`) and the two
   rows « Trouver une organisation » (search) and « Créer une organisation » (plus); with some, their cards
   come first, then the same two rows.
6. « Administration » (administrators only; **Decided**, 28/12/2026, [ADR 0080](../adr/0080-organization-screens-validated-on-28-december-2026.md); **In code**): `heading`,
   then one grouped list of two rows without icons, 68 high because they hold a second line (`caption`):
   « Signalements » (« 3 signalements ouverts », « Aucun signalement ouvert ») and « Organisations »
   (« 3 à valider · 2 changements demandés », « Rien à traiter »). The rows stay when nothing waits. Each
   opens its own list, titled like its row: the list of reports is titled « Signalements ».
7. « Réglages »: one grouped list of 56 rows without icons: «
   Affichage des balades », « Ma zone » (its commune as a `detail` value), notifications, blocked people,
   the two legal texts. « Affichage des balades » is one row with a chevron that opens a menu of the two
   views, the chosen one ticked (the system menu on iOS, the app's `AnchoredMenu` elsewhere, as `MenuPill`);
   the setting and its storage are unchanged.
8. Below it, in the same section, **one** grouped card without a title: « Se déconnecter », then « Supprimer
   mon compte » as plain `danger` text with its chevron.

Another member's profile keeps its own layout (figures as cards, « À propos », dogs as row cards); it
shares `ProfileHeader`, so its header has the new row, pin and green badge, and its interests the quiet
`interest` tags. Its « … » menu stays at the right of the name. **My own profile seen this way speaks in
the first person** ([ADR 0077](../adr/0077-screen-rules-of-23-december-2026.md)): « Mes chiens », and « Mes amis » and « Avis reçus » as the hints of the
figures, never my name in a label.

### 6.5 Inbox (« Discussions »)

Drawn from the mock-up `M-Discussions` (issue 88, the mock-up wins, #81).

1. Title « Discussions » (`display`) and under it a caption, `screenCaption` 15 / 20 in `textMuted`, that
   says how many conversations hold unread messages in words, with the light dog vocabulary:
   « Trois discussions à renifler. » (`inboxCaption`: « Une discussion… », « Deux… » to « Dix… », then
   digits; « Rien de nouveau à renifler. » when all is read). The Agenda button sits at the right,
   centred on the title and caption block. Title block, chips and list are 16 apart.
2. Chips « Toutes », « Balades », « Privées », « Gardes »: filter chips (36) with a 20 glyph before
   the label of the last three (`pawMark` filled, `personMark`, `houseMark`, outlines), 8 between glyph and
   label, 14 of padding, and a fade of `chipFade` (48, opaque from 85 %) where the row runs past the edge
   (`ChipRow` `longFade`, `Chip` `gap` and `paddingHorizontal`).
3. « Ta prochaine balade » (`NextWalkCard`, **In code**, issue 88), the first block of the list on
   « Toutes » and « Balades »: the nearest walk that has not started, is not cancelled and whose
   discussion I can open (one I organise, or one with an accepted registration of mine; `useNextWalk`
   reads the Agenda's « Mes balades » queries, `nextWalk` picks it). Not drawn when there is none.
   96 high at least (`nextWalkCard`), radius 28, padding 14 16 10: the title in the display face 20 / 24,
   then the kicker (filled paw 16 and « Ta prochaine balade », `captionStrong`) and the date
   (« jeudi 10 déc. · 18:30 », « Aujourd’hui · 18:30 », `caption`) at the left of the pill
   « Ouvrir la discussion » (36 high, 14 / 600). Light: `pro` fill, `onPro` title and date, `infoSoft`
   kicker, `background` pill with a `text` label. Dark: `surfaceMuted` fill, `text` title, `primary`
   kicker, tonal pill (`coatButton`, `onCoatButton`, outlined `primary` at 40 %). The whole block opens
   the walk's discussion; the pill only repeats it.
4. One grouped card of conversation rows (68, `ConversationRow`): avatar 44, then two lines.
   Line 1: the title (16 / 22 / 600) and, on its baseline, the time (`caption`; unread: `captionStrong`
   in `primary`). Line 2: the preview (14 / 20, `textMuted`; unread: `text`, 600) and, at the right, the
   unread `CountBadge` (`variant="row"`: 20 high, padded 6, 12 / 700). Hairline `rowHairline` (lighter than
   `border`) inset 72. Tokens `conversationRow`.
5. Previews: « Toi : … » for my own last message, the author's first name in a walk or care
   conversation (« Julie : Bottes prêtes »), the bare text in a private one (the title already names
   the person). The API sends only the author's name, so my own message is recognised by my display
   name (`previewAuthor`).
6. Avatars: initials on sand (or the photo) for a person; a walk conversation is a filled white paw 22
   on a `primary` circle; a care conversation is a house 22 in `primary` on a `primarySoft` circle, with
   **no « Garde » tag** (the label read by a screen reader still says « Garde »).
7. Friend requests (« Demandes d'ami », a section header and a grouped card) come under the next-walk block
   and above the conversations, under the filters they belong to (« Toutes », « Privées »). The mock-up
   draws none; this is data, not a gap. A request shows the name, the message and « Accepter » /
   « Ignorer », without a caption, as in « Mes amis ». Accepting does not leave the tab: the toast says
   it, with « Écrire » to open the conversation ([ADR 0077](../adr/0077-screen-rules-of-23-december-2026.md)).
8. A conversation or a walk thread is a stack screen (no tab bar). Its composer is the docked bar
   (material `dock`, `Screen` `footer`, `footerGap="none"` so that the list ends on the bar), which
   rides on the keyboard; the reason why sending is closed takes its place in the same bar. Own
   messages are fawn bubbles with `onPrimary` text, the others `surfaceMuted` with no border; the
   time sits inside the bubble (`caption`), days are separated by a centred `captionStrong` line;
   loading is a skeleton of two bubbles, empty and error use `EmptyState` and `ErrorState`.
   **In code** since D2.

### 6.6 New walk form

1. Header per platform (template 5.2).
2. Preview block (`WalkPreview`, #89): the fawn block, the quiet `primarySoft` one in dark, 88 high at least,
   padding 20, radius 28; the title in the display face 20 / 24 on one line (« Ta balade » while it is
   empty), the long day, the time and the duration under it (« jeudi 10 décembre à 18:30 · 1 h », 14 / 20),
   and the « Aperçu » sticker (26 high) at the bottom right. Not a button, not a coat block.
3. « La balade » (section titles 20 / 26): « Titre », « Description » (« Facultatif », one 52 line,
   « Le parcours, le rythme, ce qu'il faut savoir »), then the date row of 4.10: date, time and duration
   on one line, the duration a picker.
4. « Point de rendez-vous »: « Repère du rendez-vous », then a small non-interactive map (92 high, radius
   16, the pin `MapPin`). Touching it opens the full map in a full-screen modal (the unchanged
   `MeetingPointPicker`: touch the map or drag the pin) closed by « Terminer ». Chosen because no sheet
   or pushed screen existed for it and the picker already did the job: only how it is reached changed.
5. « Chiens et règles »: stepper « Nombre maximum de chiens » (36 discs), 36 high form choice chips
   « Gabarits admis », segmented « Laisse », « Règles » (« Facultatif », « Règles supplémentaires »),
   segmented « Accès », then « Répéter chaque semaine » as a bordered switch row (no section title of its
   own) with its helper text under it.
6. Docked « Créer la balade » (`primary` 52).

### 6.7 Administration of organisations

**Decided** (28/12/2026, [ADR 0080](../adr/0080-organization-screens-validated-on-28-december-2026.md)), drawn in the mock-ups A1 to A7 of section 12. **In code.** The rules
behind the screens are in V2 §4.14.

1. **Entry:** the section « Administration » of the Profile tab (6.4).
2. **List** (template 5.3, title « Organisations » in the compact header): filter chips « À traiter » (with
   its count), « Toutes », « Validées », « Refusées », one `caption` that says the order (« Les demandes les
   plus anciennes sont en haut. », « Ce qui a bougé en dernier est en haut. »), then grouped rows (4.8): the
   icon of the kind, the name on two lines, the facts, the date, the badges.
   - « À traiter » holds two sections with their figure, « À valider » then « Changements demandés », each
     with the oldest first. A change row shows what is asked (« Nouveau nom : … », « Nouveau type : … »),
     who asked and when. Empty: the asleep mascot, « Rien à traiter » and one sentence, without a button.
   - « Toutes » is one list ordered by the last thing that happened to each organisation. The row shows that
     date and the state.
   - « Refusées » also holds the organisations whose approval was withdrawn.
3. **An organisation to decide on** (template 5.1): the page as a visitor will see it, then « Créée par »
   with the date, the address, the contacts. Bar: « Refuser » (`tonal`) and « Valider » (`primary`).
   - **« Ce qui manque sur la page »:** a section with one `textMuted` line that names what is absent
     (« Aucune photo, aucune adresse, aucun contact. »). Elsewhere an empty section is simply hidden; here
     the absence is what the administrator has to judge. No section when nothing is missing.
   - An organisation sent again shows the earlier refusal in a sand banner under the badges: its date as the
     title, its reason as the text.
   - When the name or the type changed since the page was opened, nothing is validated: a danger banner says
     so and the page shows the new values.
4. **A change to decide on** (template 5.1): the current name as the title, « Ce qui change » as a before /
   after grid (4.24), « Demandé par » (the person, then « Voir la page de l'organisation »), « Demandes
   précédentes » (rows of 4.8, or « Aucune demande précédente. »). Bar: « Refuser » and « Accepter ». When the
   name or the type in force is no longer the one the request recorded, « Accepter » is disabled with its
   reason just above it (4.17), and « Refuser » stays. When the
   request no longer waits: a danger banner at the top, no bar, no highlighted cell. The administrator who
   answered it sees the badge alone, without the banner (by delegation).
5. **Refusing** (template 5.2): a sand banner that says who will read the reason, what is refused as a quiet
   grid, the reason (3 to 500 characters), « Envoyer le refus ». **No second confirmation** (5.4).
6. **« Retirer la validation »** is in the « … » menu of a validated organisation, after « Voir la page
   publique ». It opens a form: « Ce qui va se passer » lists every effect in a card, then the reason, then
   the soft red button (4.17), then **a system confirmation** (« Annuler » / « Retirer »).
7. **« Valider » and « Accepter » act at once** and answer with a toast (4.16). « Valider » is accepted here
   although section 8 calls the word vague: it is the name of the act, and of the state it gives (« Validée »).
8. A refused organisation keeps « Valider », and one whose approval was withdrawn has « Valider à nouveau »,
   each under a sand banner with the date and the reason. A closed one has no button, no
   « Responsable », and usually no address or contact (section 12, known differences).

### 6.8 Name, type and validation on the organisation's side

**Decided** (28/12/2026, [ADR 0080](../adr/0080-organization-screens-validated-on-28-december-2026.md)), drawn in the mock-ups O1 to O5 of section 12. **In code**
(`organizationSituation`). Not looked at on a device.

1. **One place explains the situation:** a single banner under the name and its badges says what is going on,
   why, and what can be done about it. The docked « Membres » button never moves.
   **Two situations at once** (not drawn; decided on 29/12/2026 by delegation, to confirm with the owner):
   still one banner. The state of the organisation comes first, with its tone, its title and its button. A
   change that waits, or was refused, is its last paragraph: the title of its own banner, then its lines.
   « Annuler la demande de changement » is then in the « … » menu (5.1): while it is sent, a spinner stands
   under the banner and the entry leaves the menu. Another change is asked for in « Modifier l'organisation ».

| Situation | Tone | Title | Button |
|---|---|---|---|
| A change is waiting | Warning | « Changement en attente » | « Annuler la demande », then a system confirmation |
| The change was refused | Danger soft | « Changement refusé » | « Faire une autre demande » |
| The organisation was refused | Danger soft | « Organisation refusée » | « Demander une nouvelle validation » |
| The approval was withdrawn | Danger soft | « Validation retirée » | « Demander une nouvelle validation » |
| A new validation was asked for | Warning | « En attente de validation » | None |

2. An educator sees the waiting change and the state, **without the button and without the reason**. An
   ordinary member sees the state only. When the page opens from a list, the banner waits for the page,
   unless the organisation is closed: what the page takes from a list does not tell a refusal from a
   withdrawal, nor a first request from one sent again. An accepted change has no banner: the new name is in
   place.
3. **Asking for a change** starts in « Modifier l'organisation »: the name and the type are two quiet cells
   (4.24), then a sentence that says why they are locked, then « Demander un changement » (`tonal`, 44). While
   a request waits, the button is disabled and its reason sits just above it (« Une demande est déjà en
   attente. »).
4. **The request opens over the form.** What was typed in the form is still there on return, and
   « Enregistrer » still saves it: the two are independent.
5. **The request** (template 5.2): a sand banner (« Le nom et le type actuels restent affichés jusqu'à la réponse
   de l'équipe Uzu. »), the new name and the new type, each with today's value under it, « Envoyer la
   demande ». Nothing changed: the button is disabled and says why just above it (4.17).
6. A new validation that is refused because three organisations already wait is a danger banner under the
   photos (4.15); the banner of the situation stays.

## 7. Motion and haptics

| Moment | Animation | Haptic |
|---|---|---|
| Press on a control | Short spring, scale 0.96 (0.98 for a card); ripple on Android | None |
| Selection (chip, tab, menu item, segment) | State change in 140 ms | Selection tick |
| Paw reaction (double tap on a photo, or the button) | Spring with bounce, the paw stamps | Medium impact |
| Success (registration, publication, friend accepted) | Animated confirmation, 320 ms | Success notification |
| Error | Light shake of the field | Error notification |

**Success and error moments** (**In code** since E2):

- Registration: the success haptic from the panel; the bar turns to the tonal « Modifier mon inscription » (6.2, #87; no capsule any more).
- Publishing a souvenir, accepting a friend request, sending a review: a `Toast` (4.16) whose
  success kind asks for the success haptic; « Souvenir publié », « Demande d'ami acceptée »,
  « Avis envoyé » (`t.toast`). Accepting a friend request never moves the person: the toast holds
  « Écrire » ([ADR 0077](../adr/0077-screen-rules-of-23-december-2026.md)).
- A form submit that fails validation (client or server): once per submit, an error haptic (never one
  per field), the screen scrolls to the first field in error (the highest on screen) and that field
  shakes once. A refusal without a field gives the same single haptic and its message in the
  ActionBar (4.17), with no scroll. The scroll and the shake live in `FormScroll`
  (`useScrollToFirstError`, `FieldAnchor`), so every form gets them through the fields' `name`, with
  no per-screen code. Outside a scrolling `Screen` only the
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
| « Inscrire Filou » (verb + object) | « Valider » (vague), except to validate an organisation (6.7) |
| « Choisis au moins un chien » (reason of a disabled button) | A disabled button with no reason |
| « Par exemple : Tour du lac tranquille. » (placeholder) | A rule written as a placeholder |

Never in a button label, an error, a form field or legal text. Errors say what happened and what to
do (« Impossible d'envoyer le souvenir. Réessaie. »).

## 9. Platform rules

| Element | iOS | Android |
|---|---|---|
| Tab bar | Floating near-solid cream capsule (blur under a cream fill), four tabs, create « + » 56 at its right | Same shape, opaque, 12 above the gesture zone; no Material navigation bar |
| Create button | Round 56, fawn, right of the capsule | Same (not the square Material floating action button) |
| Header | Large title on tabs; compact glass header after scroll | Opaque small top app bar; hairline when scrolled |
| Back | Chevron | Arrow with a shaft; predictive back (enabled in `app.config.ts`; not visible in Expo Go, so not verified on a device) |
| More | Horizontal « … » | Vertical three dots |
| Floating controls | Glass circle 44 | Opaque circle 48 with shadow |
| Sheets | System material | Opaque, drag handle 32 × 4 |
| Docked action bar | Cream material, top radius 24 | Opaque, square, 1 px top border, upward shadow |
| Form header | « Annuler » left, centred title | Close icon left, left-aligned title |
| Press feedback | Scale 0.96 | Ripple |
| Body font | San Francisco | Roboto |
| Blur | System (Liquid Glass, blur on older iOS) | None |
| Touch target | 44 | 48 |

**Dark navigation layer (Decided; the tab bar is in code, ADR 0068, mock-up values since #82):** iOS cream
capsule in dark (`capsuleFill` `rgba(42,36,32,0.66)`, `capsuleEdge` white at 14 %); Android opaque
`surface` with a 1 px `border`; active tab a `#453222` pill with a `primary` icon and label on both;
inactive tabs `textMuted`; round create button `primary` with an `onPrimary` plus (section 4.18).

**Identical on both:** colours, display typeface, cards, coat blocks, sticker badges, mascot, photos,
buttons, chips, reactions, spacing, radii, copy. Android gains width (412 vs 390 in the mock-ups):
keep the 16 inset, let cards stretch, do not scale type.

The Android rules come from the platform documentation and drawn mock-ups. The screens of section 13
matched to their mock-ups, and the navigation layer, were seen on an Android emulator; nothing was run
on a real Android device.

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

- the weekly rhythm, « one year ago » memories, the weekly recap (« Ta prochaine balade » in the inbox was built from the mock-up in issue 88, from data the app already loads, and specified in `specification-v2.md` §Inbox);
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

**Organisations** (validated by the owner on 28/12/2026, [ADR 0080](../adr/0080-organization-screens-validated-on-28-december-2026.md); all in code). Light iOS screens, with a dark
or an Android version where the file name says so. The scripts that draw them are in
[mockups/src/organisation-changes](mockups/src/organisation-changes/README.md). A code is the name of the
screen in the specification and in the tickets.

What an administrator sees (6.7):

| Code | File | What it shows |
|---|---|---|
| A1 | [org-admin-A1-A-entry-ios.png](mockups/org-admin-A1-A-entry-ios.png) | Profile tab: the section « Administration », with something waiting |
| A1 | [org-admin-A1-A-entry-none-ios.png](mockups/org-admin-A1-A-entry-none-ios.png) | The same with nothing waiting: the two rows stay |
| A2 | [org-admin-A2-waiting-ios.png](mockups/org-admin-A2-waiting-ios.png)<br>[org-admin-A2-waiting-ios-dark.png](mockups/org-admin-A2-waiting-ios-dark.png)<br>[org-admin-A2-waiting-android.png](mockups/org-admin-A2-waiting-android.png) | « À traiter »: three organisations to validate, two changes asked for, oldest first; a name of 79 characters; one sent again |
| A2 | [org-admin-A2-empty-ios.png](mockups/org-admin-A2-empty-ios.png) | « À traiter » when nothing waits |
| A2 | [org-admin-A2-notifications-ios.png](mockups/org-admin-A2-notifications-ios.png) | The two notifications sent to administrators, without a name |
| A3 | [org-admin-A3-all-ios.png](mockups/org-admin-A3-all-ios.png) | « Toutes »: the state and the last date of each organisation. The list goes on past the bottom of the picture |
| A4 | [org-admin-A4-new-org-ios.png](mockups/org-admin-A4-new-org-ios.png) | A new organisation: photos, name, type, description, who created it and when |
| A4 | [org-admin-A4-new-org-scrolled-ios.png](mockups/org-admin-A4-new-org-scrolled-ios.png) | The same scrolled to the bottom: address and contacts |
| A4 | [org-admin-A4-sent-again-ios.png](mockups/org-admin-A4-sent-again-ios.png) | Sent again after a refusal: the earlier reason, and « Ce qui manque sur la page » |
| A4 | [org-admin-A4-changed-meanwhile-ios.png](mockups/org-admin-A4-changed-meanwhile-ios.png) | Nothing validated because the name changed after the page was opened |
| A5 | [org-admin-A5-change-ios.png](mockups/org-admin-A5-change-ios.png)<br>[org-admin-A5-change-ios-dark.png](mockups/org-admin-A5-change-ios-dark.png) | A change of name and type, before and after |
| A5 | [org-admin-A5-change-scrolled-ios.png](mockups/org-admin-A5-change-scrolled-ios.png) | The same scrolled to the bottom: who asked, the earlier requests and their answers |
| A5 | [org-admin-A5-change-long-names-ios.png](mockups/org-admin-A5-change-long-names-ios.png) | Two long names (80 and 78 characters); the type does not change |
| A5 | [org-admin-A5-change-type-only-ios.png](mockups/org-admin-A5-change-type-only-ios.png) | Only the type changes |
| A5 | [org-admin-A5-change-cancelled-ios.png](mockups/org-admin-A5-change-cancelled-ios.png) | The owner cancelled in the meantime: no button, no highlighted cell |
| A6 | [org-admin-A6-refuse-change-ios.png](mockups/org-admin-A6-refuse-change-ios.png) | Refusing a change, reason written |
| A6 | [org-admin-A6-refuse-org-error-ios.png](mockups/org-admin-A6-refuse-org-error-ios.png) | Refusing an organisation, reason missing: the error under the field |
| A7 | [org-admin-A7-validated-menu-ios.png](mockups/org-admin-A7-validated-menu-ios.png) | A validated organisation, « Retirer la validation » in the « … » menu |
| A7 | [org-admin-A7-withdraw-ios.png](mockups/org-admin-A7-withdraw-ios.png) | Withdrawing: the effects, the reason, the soft red button |
| A7 | [org-admin-A7-withdraw-confirm-ios.png](mockups/org-admin-A7-withdraw-confirm-ios.png) | The system confirmation of the withdrawal |
| A7 | [org-admin-A7-refused-ios.png](mockups/org-admin-A7-refused-ios.png) | A refused organisation: the recorded reason, « Valider » |
| A7 | [org-admin-A7-withdrawn-ios.png](mockups/org-admin-A7-withdrawn-ios.png) | An approval withdrawn: the recorded reason, « Valider à nouveau » |
| A7 | [org-admin-A7-closed-ios.png](mockups/org-admin-A7-closed-ios.png) | A closed organisation: nothing to decide |

What the owner and the educators of an organisation see (6.8):

| Code | File | What it shows |
|---|---|---|
| O1 | [org-owner-O1-B-edit-form-ios.png](mockups/org-owner-O1-B-edit-form-ios.png) | « Modifier l'organisation »: name and type locked, « Demander un changement » |
| O1 | [org-owner-O1-B-edit-form-waiting-ios.png](mockups/org-owner-O1-B-edit-form-waiting-ios.png) | The same while a request waits: button disabled, reason above it |
| O2 | [org-owner-O2-request-ios.png](mockups/org-owner-O2-request-ios.png) | The request: a new name, today's value under each field |
| O2 | [org-owner-O2-request-both-ios.png](mockups/org-owner-O2-request-both-ios.png) | A new name and a new type in one request |
| O2 | [org-owner-O2-request-unchanged-ios.png](mockups/org-owner-O2-request-unchanged-ios.png) | Nothing changed: button disabled, reason above it |
| O2 | [org-owner-O2-request-name-error-ios.png](mockups/org-owner-O2-request-name-error-ios.png) | Name too short: the error under the field |
| O2 | [org-owner-O2-request-not-sent-ios.png](mockups/org-owner-O2-request-not-sent-ios.png) | No connection: explained just above the button |
| O3 | [org-owner-O3-waiting-ios.png](mockups/org-owner-O3-waiting-ios.png)<br>[org-owner-O3-waiting-ios-dark.png](mockups/org-owner-O3-waiting-ios-dark.png)<br>[org-owner-O3-waiting-android.png](mockups/org-owner-O3-waiting-android.png) | The owner sees the waiting change and can cancel it |
| O3 | [org-owner-O3-waiting-both-ios.png](mockups/org-owner-O3-waiting-both-ios.png) | The same for a name and a type |
| O3 | [org-owner-O3-waiting-cancel-ios.png](mockups/org-owner-O3-waiting-cancel-ios.png) | The confirmation before cancelling |
| O3 | [org-owner-O3-educator-ios.png](mockups/org-owner-O3-educator-ios.png) | An educator: the same information, no button |
| O4 | [org-owner-O4-accepted-ios.png](mockups/org-owner-O4-accepted-ios.png) | Change accepted: the notification, the new name in place |
| O4 | [org-owner-O4-refused-ios.png](mockups/org-owner-O4-refused-ios.png) | Change refused: what was asked, the reason, « Faire une autre demande » |
| O4 | [org-owner-O4-notifications-A-ios.png](mockups/org-owner-O4-notifications-A-ios.png) | The three notifications of a refusal, with the reason (three examples, not one owner) |
| O5 | [org-owner-O5-refused-ios.png](mockups/org-owner-O5-refused-ios.png)<br>[org-owner-O5-refused-ios-dark.png](mockups/org-owner-O5-refused-ios-dark.png) | Organisation refused: the reason, what to do, « Demander une nouvelle validation » |
| O5 | [org-owner-O5-refused-no-reason-ios.png](mockups/org-owner-O5-refused-no-reason-ios.png) | Refused before reasons were recorded |
| O5 | [org-owner-O5-withdrawn-ios.png](mockups/org-owner-O5-withdrawn-ios.png) | Approval withdrawn: also what goes on and what stops |
| O5 | [org-owner-O5-withdrawn-educator-ios.png](mockups/org-owner-O5-withdrawn-educator-ios.png) | The same for an educator: the state only |
| O5 | [org-owner-O5-sent-again-ios.png](mockups/org-owner-O5-sent-again-ios.png) | Waiting again after a new validation was asked for |
| O5 | [org-owner-O5-too-many-ios.png](mockups/org-owner-O5-too-many-ios.png) | A new validation refused: three organisations already wait |

Not drawn: the loading and failed states (the skeleton and `ErrorState` of the app
apply), a list cut at 100, large text, the counts of the « Administration » rows when they are not loaded or
reach 100 (all in code, with texts written by delegation: V2 §4.14), the cards of « Mes organisations », and what V2 §4.14 lists under "Still to settle". A reason
refused by the server, or sent without a connection, is not drawn in A6 and A7 either: it uses the line above
the docked button, as in `org-owner-O2-request-not-sent`.

Known differences between the mock-ups and this document (the document wins):

- the map mock-up draws the result count as a line with a large figure; ADR 0060 keeps it as a
  discreet caption;
- some mock-ups use 40 or 34 avatars, 20 section titles and 13 field labels; the scales of section 3
  apply;
- the inbox mock-up shows « Ta prochaine balade », built in issue 88 (6.5); the feed mock-up a greeting
  with a count, built and specified in V2 §4.8 (6.1);
- the boards draw the form choice chip at 36 with a 16 check, and the mascot at 56 or 32; the scales
  of sections 4.4, 4.14 and 4.21 apply;
- the moments board draws the weekly rhythm idea, which is set aside;
- the map mock-ups write the count as « 21 résultats à flairer autour de toi »; the caption of
  section 5.5 applies, and the dog word is optional there (section 8);
- the four `charter-*` boards are drawn in the light theme only; the dark-mode panel of the foundations
  board shows the dark values of today's code, not the charter's (section 3.1);
- the organisation lists write the date of an organisation sent again as « Envoyée hier » in A2 and
  « Renvoyée hier à 19:05 » in A3: each list is built as it is drawn;
- the closed organisation of A7 shows « Responsable » with « Hugo Lang », and an address on a map. An
  organisation closes when it has no owner left, so « Responsable » is absent; the deletion of the owner's
  account also erases the address, the point and the contacts (V2 §4.16), so these sections usually are too.

## 13. What is not in code yet

On 05/12/2026, phases A to F of the migration are in code (tokens, primitives, templates, screens, moments, navigation layer, sheets). What is listed here is what is truly not done or not verified, each with its reason. A mark is removed in the pull request that resolves it.

On 06/12/2026 the seven mock-up screens (Carte, Fil, Balade, Balade inscrit, Discussions, Formulaire, Profil) were matched to their mock-ups on iOS and Android, light and dark (issues #81 to #91, pull requests #92 to #100), with the owner's decisions recorded in #81: the mock-up wins on every style point, the blocks the mock-ups did not draw were drawn in additional mock-ups and approved, and iOS keeps Apple Maps (ADR 0071).

**Accepted differences from the mock-ups (owner decision or platform limit):**

- **iOS map palette:** Apple Maps takes no custom style; iOS keeps muted Apple Maps with its own colours, road shields, logo and blue-green dark map (ADR 0071). Android draws the mock-up palette.
- **iOS stack header at rest** is the system glass header, clear at rest where the mock-up draws a flat tinted bar. The edge of the form header (border and shadow) is drawn (section 5.2); the bar's fill is not, and the system header is 116 high on an iPhone 17 against the 102 drawn.
- **Joined walk in dark:** the walk sheet keeps `#2A2420` (« Balade » mock-up) where the « Inscrit » mock-up draws a `#1E1A17` page; cards on the sheet are `surfaceMuted`.
- **Shadows and blur** are the platform's (system blur under the cream fill on iOS, `boxShadow` on Android): close to the CSS of the mock-ups, not pixel-identical.
- **Android touch targets** stay at least 48 where the mock-up draws 44; the drawn glyphs are the same.
- **Small sizes kept on the existing scales** where the mock-up uses an off-scale value (for example the organiser avatar 44, the « Itinéraire » icon 20), listed in the pull requests.

**Not done (design or code):**

- **Zoom transition from a feed photo to the souvenir (7.1).** Not done: `Link.AppleZoom` is alpha and was evaluated on paper only (7.1); the photo opens the souvenir with the normal push.
- **Other feed cards (new dog, birthday, care request)** keep their buttons; they are not moved to the one card pattern.
- **Floating back and « … » of 5.1 on the detail screens other than the walk detail.** Not done: the dog, organisation, souvenir and care screens use the stack header, with the « … » at the right of the title or in the content header. The compact header after scroll is the system header (F1).
- **Fawn block on the review and report forms** (only the care request form has one).
- **`OrganizationPhotos`** keeps its own tiles; it can move to the gallery variant of `PhotoPicker`.
- **The big number** of the display face waits for a component that uses it; the 700 weight is shipped and no text role uses it.
- **Dropping the profile cover columns.** The API clears the three cover columns and queues the files for erasure; a later migration, one release after this one is live everywhere, drops the columns (ADR 0069: not shipped).
- **Product ideas set aside (Default):** weekly rhythm, « one year ago » memories, weekly recap. Each needs a specification line.

**Not verified (seen nowhere, or not on a real device):**

- **Administration of organisations, change of name or type, and what they bring to the components** ([ADR 0080](../adr/0080-organization-screens-validated-on-28-december-2026.md)): in code, that is the administration (6.4, 6.7, A1 to A7), what the owner, the educators and the members see (6.8, O1 to O5), and the components (4.1, 4.5, 4.8, 4.15, 4.17, 4.24). The new banner button also changed the banners that existed. None of this was looked at on a simulator, an emulator or a device.
- **Android predictive back:** enabled in `app.config.ts` (`predictiveBackGestureEnabled`); Expo Go cannot show it.
- **Haptics, Liquid Glass on a real iPhone, VoiceOver and TalkBack:** not checked on a real device (the simulator and the emulator draw no haptic and no real glass; no screen reader was run).
- **Reduce Motion** is honoured in code and tested; its effect was not seen on a device.
- **The system form sheet** (ADR 0070): compared on paper, never run.
- **The mock-up screens at 130 % text and with Reduce Transparency** (#82 to #90): covered by tests where the layout changes, not looked at on a device.

**Open design points and known defects (from the device pass, `NOTES/phase-D-device-pass.md`):**

- **iOS tab bar transparency in light mode:** settled by #81 and #82: the capsule is the mock-up's near-solid cream (blur under `rgba(251,246,236,0.72)`), no longer Liquid Glass.
- **Walk detail action bar at 130 % text:** the bar stacks its lines and eats the viewport.
- **Android map pins and dark map:** fixed in #83 (pins redraw after a theme switch, the dark style follows at run time).
- **Photo viewer close button contrast:** fixed in F2 (a white veil and a white cross on the black, `viewerColors.control`), seen on iOS and Android in both themes.

The migration (tokens, primitives, templates, screens, moments, navigation layer) is planned in
[plan-ui-charter.md](../plan-ui-charter.md).
