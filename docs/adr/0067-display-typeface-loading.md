# ADR 0067 — Display typeface: Bricolage Grotesque loaded at run time, with the splash screen held

- **Status:** Accepted
- **Date:** 04/12/2026
- **Note:** the typeface itself, and its use for screen titles, the title of a coat block and big numbers only, are decisions of the project owner (04/12/2026, [ADR 0066](0066-ui-charter.md) decision 10). This ADR records how it is shipped and loaded.
- **Refines:** [ADR 0066](0066-ui-charter.md) (the consequence « a shipped font … loading before the first screen, a fallback to the system font with the same metrics »).

## Context

The charter ([section 3.2](../design/charter.md)) gives the `display` and `title` roles, the title of a coat block and big numbers a display face, **Bricolage Grotesque** (SIL Open Font License), in weights 700 and 800. Everything else stays in the system font. The font is not a system font on either platform, so it has to be shipped with the app, loaded before a title is drawn, and replaced by the system font if it cannot be loaded.

Constraints:

- the app is run and checked today in **Expo Go** (it cannot embed a custom font), and also in development builds and, later, release builds;
- Expo SDK 58 offers two ways to ship a font: `useFonts` from `expo-font` at run time (works everywhere, including Expo Go), and the `expo-font` config plugin that embeds the files in the native project (development and release builds only);
- the root layout already holds the splash screen while the stored session is read and the saved cache is restored (`src/app/_layout.tsx`), and a second blank moment after that would be visible;
- the app has no other custom font, and no component other than `Text` should know about faces (`Text` is the only file that imports React Native's `Text`).

## Decision

- **Package and files.** `@expo-google-fonts/bricolage-grotesque` (static TrueType files; license `MIT AND OFL-1.1`, the font itself under the SIL OFL 1.1). Two files, imported by weight so that Metro bundles only these (the package's root import would pull every weight):
  - `BricolageGrotesque_800ExtraBold` (91 056 bytes): `display`, `title`, `face="display"`;
  - `BricolageGrotesque_700Bold` (90 952 bytes): loaded as the charter decided, but no text role uses it yet.

  Together 182 008 bytes (about 178 KiB) added to the app, as bundled assets. The other seven files of the package are not imported and not bundled.
- **Loaded at run time.** `useDisplayFont()` (`src/lib/displayFont.ts`) calls `useFonts` from `expo-font` in `AppProviders`, at the root of the app. Each file is registered under its own family name (`fonts.display`, `fonts.displayBold` in `src/theme/tokens.ts`, equal to the package's export names), and a weight is chosen by the family, never by `fontWeight`: no synthetic bold, and nothing to configure per platform. In a release build the files are assets inside the app: no network. In Expo Go they come from the development server.
- **Splash screen held, no second blank moment.** The font loads in parallel with the session. `AppProviders` provides its state (`loading`, `ready`, `failed`) in a context (`DisplayFontProvider`, read with `useDisplayFontState()`); the root layout hides the splash screen when the session is read, the saved cache is restored **and** the font is no longer `loading`. The configuration error screen waits for the font the same way. The screens are not held back: they mount under the splash screen.
- **Fallback, never blocked.** If `useFonts` reports an error, the state is `failed`. If it reports nothing for 4 seconds (a slow development server), the state is also `failed`, the splash screen goes and the app starts in the system font; if the files arrive later, the state becomes `ready` and the titles switch. In every state other than `ready`, `Text` draws the **system font with the metrics and weights of the tokens** (`display` 34 / 40 at 800, `title` 28 / 34 at 700), without the letter spacing.
- **Where the face is allowed.** Only where [charter 3.2](../design/charter.md) allows it: the `display` role, the `title` role, the title of a coat block (`heading` metrics) and big numbers (`title` metrics), all at 800, with a letter spacing of −0.02 em (`fontSize × −0.02`, `displayLetterSpacing`).
- **One place chooses the face: `Text`** (`src/components/Text.tsx`). `display` and `title` use the display face; a prop `face="display"` puts another role in it, for the coat block title and big numbers only. No other file names a font family.
- **Tests.** `useFonts` is replaced in `jest.setup.ts` by a function that answers « failed »: tests run in the system font with the token weights, as before the typeface. A test that needs the font mocks `useFonts` or renders inside `<DisplayFontProvider state="ready">`.

## Consequences

- **Every `title` and `display` text changes face** (on screen: the title of each detail screen, the name on the sign-in screen). The line heights of the charter (40 for 34, 34 for 28) are kept: they were checked against the vertical metrics of the font (ascent 0.93 em, descent 0.27 em; the tallest accented capital reaches 0.914 em above the baseline and the deepest descender, the cedilla, 0.230 em below), so no accented or descending letter leaves the font's own line box.
- **Size:** about 178 KiB more in the app (about 91 KiB if the unused 700 weight is dropped).
- **A single component to review** for the face; the rest of the code keeps asking for roles.
- **A brief delay of the splash screen** at most as long as the files take to load (local assets: tens of milliseconds), in parallel with the session, never longer than the 4 seconds of the timeout.
- **Expo Go keeps working.** Nothing here needs a native rebuild.
- **To reconsider when a production build is made:** embedding the files with the `expo-font` config plugin (`app.config.ts`) avoids loading them at run time. It was not done now because the plugin does not work in Expo Go, and because an embedded font is named by its **file name on Android** and by its **PostScript name on iOS** (`BricolageGrotesque_800ExtraBold` and `BricolageGrotesque-ExtraBold`): `Text` would need a second naming scheme per platform, and the run-time registration would have to stay for Expo Go anyway.
- The 700 weight is shipped without a role. If the charter never uses it, drop `fonts.displayBold` and its import to save the file.

## Rejected alternatives

- **Embedding with the `expo-font` config plugin now.** Does not work in Expo Go, which is how the app is run and checked; needs a native rebuild for every change of the list; two family names to maintain (file name on Android, PostScript name on iOS). Worth reconsidering for the production build, as above.
- **A variable font file.** One file instead of two, but `useFonts` reads only the weight axis, Android applies variable weights from Android 10 only (earlier versions use the default weight and synthesise a bold), and iOS reaches only the named instances of the file; the static files give the same result on every version. The Google Fonts package ships static files.
- **The system rounded face** for display text: nothing to ship, but no rounded system face was found on Android, so the two platforms would differ (already rejected in [ADR 0066](0066-ui-charter.md)).
- **Blocking the app until the font is loaded** (rendering nothing, without a time limit): a slow or failing load would leave the app blank. The state and the timeout keep the splash screen as the only wait and always end it.
- **Choosing a weight with `fontWeight` on one family.** With a family registered per file, `fontWeight` would let Android or iOS add a synthetic bold on top of an already bold file.
