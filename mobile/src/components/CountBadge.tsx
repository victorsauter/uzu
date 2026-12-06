import { View } from 'react-native';

import { useTheme, type ColorTokens } from '@/theme';
import type { ColorValue } from 'react-native';

import { Text } from './Text';

/** `danger` on a tab icon (« Discussions »), `primary` (fawn) on an unread conversation row. */
export type CountBadgeTone = 'danger' | 'primary';

/** Above this the badge reads « 99+ ». */
export const COUNT_BADGE_CAP = 99;

export interface CountBadgeProps {
  count: number;
  tone?: CountBadgeTone;
  /** What a screen reader says (« 3 messages non lus »): the caller knows what is counted. */
  accessibilityLabel: string;
  /**
   * The badge of a tab icon (mock-up): a 2 px ring in this colour, the colour of the bar under it,
   * 18 at least, the number in 11/14/700. Without it, the badge of a conversation row (20).
   */
  ring?: ColorValue;
  /**
   * `row`: the count of a conversation row of the Discussions tab (mock-up): 20 high, padded 6,
   * the number in 12/700. The default is the count of a chip.
   */
  variant?: 'default' | 'row';
}

const palette: Record<CountBadgeTone, { background: keyof ColorTokens; text: keyof ColorTokens }> =
  {
    danger: { background: 'danger', text: 'onDanger' },
    primary: { background: 'primary', text: 'onPrimary' },
  };

/** The text of the badge: the number, or « 99+ ». */
export function countBadgeText(count: number): string {
  return count > COUNT_BADGE_CAP ? `${COUNT_BADGE_CAP}+` : String(count);
}

/**
 * A count in a circle of 20 that grows into a capsule for two digits. Shows nothing at 0 (or
 * less). Not a button: the caller places it and gives its label.
 */
export function CountBadge({
  count,
  tone = 'danger',
  accessibilityLabel,
  ring,
  variant = 'default',
}: CountBadgeProps) {
  const { colors, radii, spacing, badgeSizes, tabBadge, conversationRow } = useTheme();
  if (!(count > 0)) return null;
  const { background, text } = palette[tone];
  if (ring !== undefined) {
    return (
      <View
        accessible
        accessibilityRole="text"
        accessibilityLabel={accessibilityLabel}
        style={{
          alignSelf: 'flex-start',
          alignItems: 'center',
          justifyContent: 'center',
          minWidth: tabBadge.size,
          minHeight: tabBadge.size,
          paddingHorizontal: tabBadge.paddingHorizontal,
          borderRadius: radii.pill,
          borderWidth: tabBadge.ring,
          borderColor: ring,
          backgroundColor: colors[background],
        }}
      >
        <Text variant="captionStrong" color={text} align="center" style={tabBadge.label}>
          {countBadgeText(count)}
        </Text>
      </View>
    );
  }
  return (
    <View
      accessible
      accessibilityRole="text"
      accessibilityLabel={accessibilityLabel}
      style={{
        alignSelf: 'flex-start',
        alignItems: 'center',
        justifyContent: 'center',
        minWidth: badgeSizes.count,
        minHeight: badgeSizes.count,
        paddingHorizontal: variant === 'row' ? conversationRow.badge.paddingHorizontal : spacing.xs,
        borderRadius: radii.pill,
        backgroundColor: colors[background],
      }}
    >
      <Text
        variant="captionStrong"
        color={text}
        align="center"
        style={variant === 'row' ? conversationRow.badge.label : undefined}
      >
        {countBadgeText(count)}
      </Text>
    </View>
  );
}
