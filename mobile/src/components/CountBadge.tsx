import { View } from 'react-native';

import { useTheme, type ColorTokens } from '@/theme';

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
export function CountBadge({ count, tone = 'danger', accessibilityLabel }: CountBadgeProps) {
  const { colors, radii, spacing, badgeSizes } = useTheme();
  if (!(count > 0)) return null;
  const { background, text } = palette[tone];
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
        paddingHorizontal: spacing.xs,
        borderRadius: radii.pill,
        backgroundColor: colors[background],
      }}
    >
      <Text variant="captionStrong" color={text} align="center">
        {countBadgeText(count)}
      </Text>
    </View>
  );
}
