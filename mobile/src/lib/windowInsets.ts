import { createContext, useContext } from 'react';
import { useSafeAreaInsets, type EdgeInsets } from 'react-native-safe-area-context';

/**
 * The insets of the window, set by a frame that takes a part of the screen for
 * itself and gives its content smaller insets (`SigningExpiryFrame`).
 */
export const WindowInsetsContext = createContext<EdgeInsets | null>(null);

/**
 * Safe-area insets of the whole window, for what covers it all (a React Native
 * `Modal`): such a frame does not apply there. Everything else keeps
 * `useSafeAreaInsets()`.
 */
export function useWindowInsets(): EdgeInsets {
  const insets = useSafeAreaInsets();
  return useContext(WindowInsetsContext) ?? insets;
}
