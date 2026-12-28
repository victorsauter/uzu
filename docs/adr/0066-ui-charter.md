# ADR 0066 — UI charter « M — Verre et pelage »: one written reference for every screen and component

- **Status:** Accepted
- **Date:** 04/12/2026
- **Note:** the visual direction, the Android tab bar, the place of the create button, the registration bar, the participants summary, the map panel, the removal of the profile cover, the voice, the display typeface, the count of the feed greeting, the slots beyond eight places, the mascot, the body text size, the dark coat blocks and sticker badge, and the lighter dark background are decisions of the project owner (04/12/2026).
- **Refines:** [ADR 0029](0029-anchored-menus-and-native-finish.md) (materials and haptics become part of the charter), [ADR 0030](0030-uzu-visual-identity.md) (the palette gets usage rules, a display typeface, soft pairs and dark surface values) and [ADR 0044](0044-uzu-logo-and-icon.md) (a mascot drawn from the logo); partly supersedes [ADR 0058](0058-tab-bar-with-central-create-button.md) (position of the create button).
- **Refined by:** [ADR 0067](0067-display-typeface-loading.md) (how the display typeface is shipped and loaded, and the fallback).
- **Refined by:** [ADR 0080](0080-organization-screens-validated-on-28-december-2026.md) (button and paragraphs of a banner, highlighted fact, title on two lines, soft red main button, when an action asks again).

## Context

A UI/UX review of the app on 04/12/2026 (code audits, 43 screens captured in the simulator against the hosted demo) found the interface clean but inconsistent and without character:

- seven control heights (36 to 64) for controls of one family; one `Button` size used 166 times; three chip components;
- nine avatar sizes, twelve icon sizes, ten renderings of a section title, 21 inline weight overrides;
- the primary action never docked: it is the last element of every form's scroll;
- the same filled red for a reversible and an irreversible action; text links under 44 pt;
- weak feedback: joining a walk is confirmed by a green line, publishing a souvenir by nothing, one haptic type and none on a success;
- no brand character: the logo never appears in the app, cream bordered cards on a cream background, outlined tan buttons everywhere.

Three visual directions were mocked up on the feed and the walk detail: A « Verre clair » (calm, Liquid Glass), B « Pelage » (strong coat colours, display typeface, sticker badges, mascot) and C « Grand air » (large photos, cover photo on a walk). Each new screen today is designed case by case, so agents and humans need one written reference.

## Decision

The charter in [`docs/design/charter.md`](../design/charter.md) is the reference for every screen, component, style, animation and piece of copy of the mobile app. A new screen picks one of its templates (detail, form, list and feed, settings, map) and uses its components and scales. A UI change that departs from it needs a new ADR.

Decisions of the owner, 04/12/2026:

1. **Visual direction:** the mix « M — Verre et pelage »: the calm, airy frame of A, the character of B, one strong element per screen (at most one coat block, two sticker badges, one mascot).
2. **A walk never has a cover photo:** it always shows its map and pin.
3. **Android:** the tab bar has the same shape as on iPhone (floating capsule with the four tabs, separate round create button at its right), drawn opaque; no blur on Android. The rest of the navigation layer follows each platform: Liquid Glass through the system on iOS; opaque surfaces, back arrow, vertical three-dot menu and drag handle on sheets on Android.
4. **Create button:** the « + » sits at the right of the tab bar, apart from it, on both platforms. This supersedes the centre position of ADR 0058; the rest of ADR 0058 (four tabs, the « Créer » sheet, the Agenda behind a calendar button) stands.
5. **Walk registration bar:** one line: the member's dogs as round 44 avatars to select (selected: fawn ring and check; a dog without a photo: a paw on a sand circle), the primary button next to them.
6. **Participants of a walk:** one slot per place filled by the dogs' photos, as a summary; under it one row per member, the whole row tappable.
7. **Map:** the search field and the filter chips stay in the bottom panel within thumb reach; the top of the map keeps only the small round buttons (ADR 0054). General rule: the charter never moves a control whose place an ADR fixes without a new ADR.
8. **Profile:** no cover photo any more; the cover photos already uploaded are erased. The removal needs a specification line before code.
9. **Voice:** light dog vocabulary (« Deux nouvelles à renifler aujourd'hui. »), once per screen at most, in a greeting, caption or empty state; never in a button label, an error, a form field or legal text.
10. **Display typeface:** **Bricolage Grotesque**, shipped with the app (SIL Open Font License, `@expo-google-fonts/bricolage-grotesque`), only for screen titles, the title of a coat block and big numbers.
11. **Feed greeting:** the caption under the greeting carries a count of what appeared in the member's feed since their last visit (« Deux nouvelles à renifler aujourd'hui. »); with nothing new it reads « Tu es à jour. ». It needs a specification line before code.
12. **Slots beyond eight places:** the participants summary draws eight slots, then a « +N » marker for the places not drawn; it stays on one line. A walk without a place limit shows only the registered dogs.
13. **Mascot:** drawn from the logo, with five expressions (neutral, happy, wink, curious, asleep), at most once per screen; it never scolds.
14. **Body text:** stays 16 / 22 on both platforms (not the iOS default 17).
15. **Dark coat blocks and sticker badge:** in the dark theme the coat blocks stay dark and quiet, and the button and the small accents carry the colour: the fawn block is `primarySoft` with the `primary` button, the warm-black block is `surfaceMuted` with a `tonal` button outlined in `primary` at 40 %, the sand block is `surfaceMuted`. The sticker badge is `infoSoft` with a `text` label, a 1.5 px `info` outline and a hard `info` shadow at 55 %. Cards have no shadow and no border in dark, and the selected chip is `pro` with an `onPro` label.
16. **Dark background:** the dark theme uses a warm dark grey instead of the near-black of today, because a deep black next to a vivid colour tires the eye. `background` goes from `#14100D` to `#1E1A17` and `surface` from `#201914` to `#2A2420`; the whole dark surface scale moves with them, and `successSoft` and `warningSoft` get dark values. The full table is in section 3.1 of the charter.

Working default, proposed to the owner and not contradicted, open to change:

- the product ideas seen in the mock-ups and absent from the specification are set aside, except the feed greeting with a count (decision 11).

The scales of the charter: control heights 36 · 44 · 52; rows 56 · 68; avatars 24 · 32 · 44 · 64 · 96; icons 16 · 20 · 24 · 32; radii 8 · 12 · 20 · 28 · capsule; spacing 4 to 32 with fixed uses; eight type roles; button variants `primary`, `tonal`, `plain`, `dangerSoft`, `danger` in three sizes; motion durations 140 · 220 · 320 ms with one haptic per moment.

## Consequences

- **The code does not follow the charter yet.** The charter marks every token and component it adds as « proposed, not in code yet ». Until the migration adds them, screens use the existing tokens and components and reports flag the gap; no local value is invented.
- **Migration** in [`docs/plan-ui-charter.md`](../plan-ui-charter.md): tokens, primitives, screen templates and migration by family, moments and mascot, navigation layer per platform. Each phase keeps type check, lint and tests green.
- **Rule of change:** a UI change that departs from the charter needs an ADR, and the charter is edited in the same pull request. The `uzu-ui` agent skill (`.claude/skills/uzu-ui/SKILL.md`) and `CLAUDE.md` point to it.
- **Android tab bar drawn by the app.** The native tabs on Android render the Material bar with no slot for a create button, so the app draws the capsule and the round button. Whether iOS keeps one app-drawn bar or uses the native tabs is open ([open questions](../open-questions.md)); either way the create button moves to the right of the bar, which changes `CentreTabBar.tsx` and the low position of the map panel (ADR 0054 sized it clear of the raised centre button).
- **A shipped font:** a new dependency, loading before the first screen, a fallback to the system font with the same metrics.
- **Specification lines needed before code:** removal of the profile cover (`User.coverPhotoFileName`, `PUT /me/cover`, `DELETE /me/cover` in specification V2) and the erasure of the cover photos already uploaded; the feed greeting with a count (where the last visit is kept); any other product idea of the mock-ups (« Ta prochaine balade » in the inbox, weekly rhythm, « one year ago » memories, weekly recap).
- **The dark values of `tokens.ts` change during the migration** (decision 16), and the contrast test of the theme (`mobile/src/theme/__tests__/theme.test.ts`) must be updated with them. Until then the code keeps today's dark values and the mock-ups show the charter's.
- **Verification:** every migrated screen is checked on the iOS simulator and an Android emulator, in light and dark, at 130 % text, with Reduce Motion and Reduce Transparency. Nothing was run on Android for this decision: the Android rules come from the documentation and drawn mock-ups.

## Rejected alternatives

- **Direction A alone:** clean and native, but it keeps the flatness the owner wanted to leave; no brand moment.
- **Direction B alone:** strong character, but black tab bar, outlines and hard shadows on cards, full-screen colour backgrounds: too loud for every screen, and it fights the system navigation.
- **Direction C:** large photos and a cover photo on a walk; members will not add a cover, and a walk is better told by its map and pin.
- **Material navigation bar on Android** (native tabs with a square floating action button): native, but the two platforms would look like two apps; the owner chose one tab bar shape.
- **Imitating glass on Android with blur** (`expo-blur` with `BlurTargetView`): a frosted look that is not Liquid Glass, efficient only from Android 12, extra wrapping of the content; opaque tonal surfaces instead.
- **The system rounded typeface** for display text: nothing to ship, but no rounded system face was found on Android, so the two platforms would differ.
- **Coat blocks that turn light in dark mode** (bright fawn and cream blocks): more contrast than the owner wants in dark; the blocks stay dark and the button and accents carry the colour.
- **Keeping the near-black dark background:** a deep black next to a vivid colour tires the eye; the owner chose a warm dark grey.
- **Search field and chips at the top of the map:** drawn in a first mock-up by mistake; they leave thumb reach and contradict ADR 0054.
