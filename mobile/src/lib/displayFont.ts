import { BricolageGrotesque_700Bold } from '@expo-google-fonts/bricolage-grotesque/700Bold';
import { BricolageGrotesque_800ExtraBold } from '@expo-google-fonts/bricolage-grotesque/800ExtraBold';
import { useFonts } from 'expo-font';
import { useEffect, useState } from 'react';

import { fonts, type DisplayFontState } from '@/theme';

/**
 * How long the splash screen waits for the font, at most. The files are bundled assets (no network
 * in a release build), but in Expo Go they come from the dev server: a slow one must not hold the
 * app for ever. After this, the app starts in the system font and switches if the font arrives.
 */
export const DISPLAY_FONT_TIMEOUT_MS = 4000;

// One file per family name, imported by weight: the package's root import would bundle every weight.
const displayFontFiles = {
  [fonts.displayBold]: BricolageGrotesque_700Bold,
  [fonts.display]: BricolageGrotesque_800ExtraBold,
};

/**
 * Loads the display typeface at run time (ADR 0067), in parallel with the stored session: the root
 * layout keeps the splash screen up until the answer is `ready` or `failed`, so there is no second
 * blank moment and a failure falls back to the system font instead of blocking the app.
 */
export function useDisplayFont(): DisplayFontState {
  const [loaded, error] = useFonts(displayFontFiles);
  const [timedOut, setTimedOut] = useState(false);
  const waiting = !loaded && !error;

  useEffect(() => {
    if (!waiting) return;
    const timer = setTimeout(() => setTimedOut(true), DISPLAY_FONT_TIMEOUT_MS);
    return () => clearTimeout(timer);
  }, [waiting]);

  if (loaded) return 'ready';
  return error || timedOut ? 'failed' : 'loading';
}
