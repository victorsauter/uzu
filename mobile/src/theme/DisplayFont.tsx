import { createContext, use, type PropsWithChildren } from 'react';

/**
 * Where the display typeface is (ADR 0067): `loading` until `useFonts` answers, then `ready`, or
 * `failed` (an error, or no answer after a while). Only `ready` puts text in the display face.
 */
export type DisplayFontState = 'loading' | 'ready' | 'failed';

// Outside a provider (a test, the error screen of the root layout) the face is not there: system font.
const DisplayFontContext = createContext<DisplayFontState>('loading');

/** Provided by `AppProviders`, which loads the font. */
export function DisplayFontProvider({
  state,
  children,
}: PropsWithChildren<{ state: DisplayFontState }>) {
  return <DisplayFontContext value={state}>{children}</DisplayFontContext>;
}

export function useDisplayFontState(): DisplayFontState {
  return use(DisplayFontContext);
}
