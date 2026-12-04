# ADR 0044 — Logo, icon and splash screen: Uzu's head in flat shapes, on a sand background

- **Status:** Accepted
- **Date:** 22/11/2026
- **Note:** decision of the project owner, from sketches.
- **Refines:** [ADR 0030](0030-uzu-visual-identity.md) (the logo was postponed there).
- **Refined by:** [ADR 0066](0066-ui-charter.md) (UI charter: a mascot drawn from the logo).

## Context

The app still shipped the icon and splash screen of the Expo template. ADR 0030 planned a logo drawn from the product owner's dog, a Jack Russell, from photos. An iOS icon (1024 px, without transparency), an Android adaptive icon (foreground in a safe circle, monochrome layer for themed icons), a splash screen image readable in light and dark, and a favicon are needed, in the "Uzu" palette.

## Decision

The logo is the dog's head, seen from the front, drawn in **geometric flat shapes** from a photo: her real markings (black cap, white blaze from the forehead to the nose, tan cheeks, drooping left ear and raised right ear), a rounded face that narrows toward the muzzle, eyes with a highlight and a small smile. It is placed on the **sand** of the palette (`#E9C9A0`, token `infoSoft`), the only color on which the white, the tan and the black of the head all stand out. No text in the icon, no collar.

- The source is a versioned SVG (`mobile/assets/brand/uzu-head.svg`). All the images are exported from it by a script (`npm run brand:export`, `@resvg/resvg-js` as a development dependency), which checks the platform rules before writing: iOS icon without alpha channel, drawing within the 66 dp circle out of 108 of the adaptive icon, drawing within the central two thirds of the splash image.
- The Android adaptive icon takes sand as its background color (`BRAND.iconBackground`); its monochrome layer is the silhouette of the head and ears, with eyes, nose and mouth cut out.
- The splash screen shows a sand disc with the head, on the off-white background in light and warm black in dark: a single image for both themes, width 200.

## Consequences

- Changing the logo means editing the SVG then rerunning the export; a test checks the size and transparency of each image and the presence of the SVG parts used by the script.
- The word "Uzu" does not appear on the splash screen: Android 12 and later shows only the central circle of the image, the text would be cut there.
- The splash screen is faithful only on a distribution build; Expo Go shows the icon instead (`expo-splash-screen` documentation). The rendering on a real Android launcher was not verified.
- The Android notification icon (`notification-icon.png`, white silhouette) is not derived from the logo in this decision.

## Rejected alternatives

- **Side-view silhouette** and **"u" monogram with ears**: more sober, but less tied to the dog.
- **Drawing faithful to the photo** (first draft): lifelike, but too close not to disappoint ("it looks like my dog, but it is not my dog").
- **More abstract variants**: perfectly round head, or reduced to the markings without eyes; judged less likable. The rounded-square head, cuter, was refined toward the muzzle at the product owner's request.
- **Off-white, tan or black backgrounds**: the white head, the tan cheeks or the black cap got lost in them.
