# ADR 0030 — "Uzu" graphic identity: off-white, tan and black, the colors of a Jack Russell's coat

- **Status:** Accepted
- **Date:** 18/11/2026
- **Refined by:** [ADR 0044](0044-uzu-logo-and-icon.md) (logo, icon and splash screen).
- **Refined by:** [ADR 0054](0054-unified-map-and-typed-organizations.md) (one color token per map pin type).
- **Refined by:** [ADR 0066](0066-ui-charter.md) (UI charter: usage rules of the palette, soft pairs, display typeface, dark surface values).

## Context

The product owner finds the app beautiful but bland, without character and not turned enough toward the dog world. The original palette (forest green as the main color, terracotta as the accent, warm neutrals) was also confused with the Apple Plans map, which is green, cannot be recolored and takes up most of the Walks tab. A logo will be drawn later from their dog, a Jack Russell; it is not the subject of this decision.

## Decision

The product owner picks the "Uzu" direction: the colors of a Jack Russell's coat, off-white, tan and black, with sand for the soft tones. The tokens of `mobile/src/theme/tokens.ts` carry the palette, in light and dark:

| Role | Light | Dark |
| --- | --- | --- |
| Background (`background`) | `#FBF6EC` off-white | `#14100D` warm black |
| Surfaces (`surface`, `surfaceMuted`) | `#FFFDF9`, `#F3EADC` | `#201914`, `#2C231C` |
| Text (`text`, `textMuted`) | `#1F1A17`, `#62564A` | `#F6EEE2`, `#BFAE9A` |
| Primary (`primary`, text on it `onPrimary`) | `#9C5626` tan, `#FFFFFF` | `#E0A06C` lightened tan, `#24140A` |
| Selected background (`primarySoft`) | `#F5E8D7` light sand | `#3A291B` |
| Information (`info` on `infoSoft`) | `#5C3A1C` on `#E9C9A0` sand | `#E9C9A0` on `#3B2E22` |
| Professionals' walks (`pro`, `onPro`) | `#1F1A17` warm black, `#FBF6EC` | `#F3EADB` off-white, `#1F1A17` |
| Danger (`danger`) | `#A8322A` brick | `#F2B3A8` |

- The tan of the mockup (`#A85F2A`) is slightly darkened to `#9C5626`: the first reached only 4.50:1 on the background and 3.8:1 on the light sand, too tight for a link or a selected pill; the second gives 5.6:1 with white text, 5.2:1 on the background and 4.6:1 on the light sand. The sand `#F1E2CF` of the mockup becomes `#F5E8D7` for the same reason.
- The dark theme is a separate palette: warm black background (not a bluish grey), lightened tan, off-white text.
- The professionals' walks, marked so far in terracotta (too close to the tan), go to warm black in light and off-white in dark: "Pro" badge, border of their card and pin. The "Pro" label stays: color is never the only cue. The `accent` token disappears in favor of `pro`.
- Tinted glass ("+" button, active filter pill) takes the tan; untinted glass carries a light tint of the background (`glassTint`) and the panel a veil of the background at its low and middle positions, to lean toward off-white rather than toward the green of the map.
- Two "dog" touches, with restraint: the map pins are circles marked with a paw (system symbol `pawprint.fill`), and the empty states of the walks show a paw.

## Consequences

- Every color goes through a token; the text/background pairs actually used are checked by `src/theme/__tests__/theme.test.ts` (4.5:1 for text, 3:1 for meaningful icons and borders), in light and dark.
- The pins are drawn by the app (`WalkPin`): the native pins of `react-native-maps` do not accept a glyph. They lose the system selection animation; the selected walk has a larger pin. On Android, a drawn pin costs more to display (not verified on a device).
- The contrast of text on glass cannot be computed (the system adapts the glass to the background): it was checked by eye in the simulator, in light and dark, on the map.
- The logo, the app icon and the splash screen are still to be redone, from photos of the product owner's dog; they are outside this decision.

## Rejected alternatives

- **"Undergrowth"**: keep the green while warming it with tan. Closer to the existing, but still confused with the map and without its own character.
- **"Nose"**: black and white with a bright orange. Strong, but colder and less tied to the dog; the bright orange tires the eye on large surfaces.
