import { HeaderHeightContext } from 'expo-router/build/react-navigation/elements/index';
import { createContext, useContext, useEffect } from 'react';
import { Platform, View } from 'react-native';

import { useTheme } from '@/theme';

/**
 * Lets a form header (`FormHeader`) tell the `Screen` that holds it to draw the edge of the iOS
 * header. A header is a screen option, drawn by the system: it cannot draw its own edge, and a view
 * rendered where `FormHeader` stands (often inside the scroll content) would scroll away.
 */
export const HeaderEdgeContext = createContext<((visible: boolean) => void) | null>(null);

/** While mounted, asks the surrounding `Screen` for the header edge (iOS only: see `HeaderEdge`). */
export function useHeaderEdge(): void {
  const request = useContext(HeaderEdgeContext);
  useEffect(() => {
    request?.(true);
    return () => request?.(false);
  }, [request]);
}

/**
 * The bottom edge of the iOS form header at rest (mock-ups « Formulaire »: a 1 px border at 8 %
 * of the text colour and a soft shadow `0 8px 24px` under the bar; dark: white at 14 %). The
 * system's Liquid Glass header draws neither until content scrolls under it, so a transparent
 * box of the header's height, over the content, draws them: `compactBarEdge` and
 * `boxShadows.compactBar`, the same two tokens as the compact bar of the detail screens. Not on
 * Android, whose form header is a flat bar of the page colour with no edge (charter 5.2).
 */
export function HeaderEdge() {
  const { colors, boxShadows, borderWidths } = useTheme();
  const headerHeight = useContext(HeaderHeightContext) ?? 0;
  if (Platform.OS !== 'ios' || headerHeight <= 0) return null;
  return (
    <View
      testID="header-edge"
      pointerEvents="none"
      style={{
        position: 'absolute',
        top: 0,
        left: 0,
        right: 0,
        height: headerHeight,
        borderBottomWidth: borderWidths.thin,
        borderBottomColor: colors.compactBarEdge,
        boxShadow: boxShadows.compactBar,
      }}
    />
  );
}
