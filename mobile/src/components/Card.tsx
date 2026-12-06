import type { PropsWithChildren } from 'react';
import { Platform, View, type StyleProp, type ViewStyle } from 'react-native';

import { useTheme, type ColorTokens } from '@/theme';

import { PressableScale } from './PressableScale';

/**
 * Charter 4.6. `plain` is the default card; `list` holds a `ListGroup` (no padding); `media` has its
 * photos edge to edge at the top and pads its own content below; `tinted` is the soft fawn
 * highlight (birthday).
 */
export type CardVariant = 'plain' | 'list' | 'media' | 'tinted';

export interface CardProps {
  variant?: CardVariant;
  /** Makes the whole card pressable. */
  onPress?: () => void;
  /** The finger goes down on a pressable card: the moment to start what `onPress` will need. */
  onPressIn?: () => void;
  accessibilityLabel?: string;
  /**
   * `false` on a pressable card that holds controls of its own (a souvenir with its paw and its
   * dogs): the card is then a touch target only, and a screen reader reaches the controls inside,
   * which a grouped button would hide on iOS. The card opens through one of them. Default: one
   * button for the whole card.
   */
  accessible?: boolean;
  testID?: string;
  /**
   * The card sits on the walk sheet, which is `surface` in dark (charter 5.1): it then takes
   * `surfaceMuted`, one step above the sheet like the fact tiles, so it still reads. Light: no change.
   */
  onSheet?: boolean;
  /**
   * For what is outside the card (margins, `alignSelf`, a `flex`) and, until the screens move to
   * the variants, the layout of what is inside (`flexDirection`, `gap`). Padding and `overflow`
   * overrides are what `list` and `media` replace; `overflow: 'hidden'` here cuts the iOS shadow.
   */
  style?: StyleProp<ViewStyle>;
}

/**
 * The fills of a card and of its pressed rows: `surface` and `surfaceMuted`, or, on the dark walk
 * sheet, `surfaceMuted` and `surface` (the pressed row goes one step down instead of up).
 */
export function useCardFills(onSheet = false): {
  fill: keyof ColorTokens;
  pressed: keyof ColorTokens;
} {
  const { dark } = useTheme();
  return onSheet && dark
    ? { fill: 'surfaceMuted', pressed: 'surface' }
    : { fill: 'surface', pressed: 'surfaceMuted' };
}

/**
 * The content card: `surface`, radius 20, no border, the soft `shadows.card` in light and nothing in
 * dark, where `surface` against the background is the only cue (charter 3.6). One card does not
 * hold another: a list is one `list` card with rows, not a card per row, and a card inside a card
 * is a `tinted` block or a plain group, never a second shadow.
 *
 * `list` and `media` clip their content to the rounded corners in an inner view: the clipping
 * stays off the outer view, because `overflow: hidden` would cut the iOS shadow.
 */
export function Card({
  variant = 'plain',
  children,
  onPress,
  onPressIn,
  accessibilityLabel,
  accessible,
  testID,
  onSheet,
  style,
}: PropsWithChildren<CardProps>) {
  const { colors, radii, spacing, shadows } = useTheme();
  const fills = useCardFills(onSheet);
  const tinted = variant === 'tinted';
  const clipped = variant === 'list' || variant === 'media';
  const base: ViewStyle = {
    backgroundColor: tinted ? colors.primarySoft : colors[fills.fill],
    borderRadius: radii.lg,
    ...(tinted ? undefined : shadows.card),
    ...(clipped ? undefined : { padding: spacing.lg, gap: spacing.sm }),
  };
  const content = clipped ? (
    <View style={{ borderRadius: radii.lg, overflow: 'hidden' }}>{children}</View>
  ) : (
    children
  );
  if (!onPress) {
    return (
      <View testID={testID} style={[base, style]}>
        {content}
      </View>
    );
  }
  return (
    <PressableScale
      testID={testID}
      size="large"
      accessible={accessible}
      accessibilityRole={accessible === false ? undefined : 'button'}
      accessibilityLabel={accessibilityLabel}
      onPress={onPress}
      onPressIn={onPressIn}
      style={({ pressed }) => [
        base,
        // One press feedback per platform: on iOS the scale of `PressableScale` and a fill (not on
        // the tinted card, which keeps its own); on Android the ripple of `PressableScale`, clipped
        // to the radius of the card, and no fill.
        pressed &&
          !tinted &&
          Platform.OS !== 'android' && { backgroundColor: colors[fills.pressed] },
        style,
      ]}
    >
      {content}
    </PressableScale>
  );
}
