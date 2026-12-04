import { View } from 'react-native';

import { useTheme, type ColorTokens } from '@/theme';

import { Icon, type IconName } from './Icon';
import { Text } from './Text';

/** `info` is the sand badge, `primary` the soft fawn one (charter 4.5). */
export type BadgeTone = 'neutral' | 'primary' | 'pro' | 'success' | 'warning' | 'danger' | 'info';

export interface BadgeProps {
  label: string;
  tone?: BadgeTone;
  icon?: IconName;
  /** Read by screen readers instead of `label` (e.g. a fuller sentence). */
  accessibilityLabel?: string;
}

const palette: Record<BadgeTone, { background: keyof ColorTokens; text: keyof ColorTokens }> = {
  neutral: { background: 'surfaceMuted', text: 'textMuted' },
  primary: { background: 'primarySoft', text: 'primary' },
  pro: { background: 'pro', text: 'onPro' },
  success: { background: 'successSoft', text: 'success' },
  warning: { background: 'warningSoft', text: 'warning' },
  danger: { background: 'dangerSoft', text: 'danger' },
  info: { background: 'infoSoft', text: 'info' },
};

/** Small status capsule, 24 high: « Complet », « Sur approbation », « Pro », « Annulée »… */
export function Badge({ label, tone = 'neutral', icon, accessibilityLabel }: BadgeProps) {
  const { colors, radii, spacing, badgeSizes, iconSizes } = useTheme();
  const { background, text } = palette[tone];
  return (
    <View
      accessible
      accessibilityLabel={accessibilityLabel ?? label}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: spacing.xs,
        alignSelf: 'flex-start',
        minHeight: badgeSizes.badge,
        paddingHorizontal: spacing.sm,
        borderRadius: radii.pill,
        backgroundColor: colors[background],
      }}
    >
      {icon ? <Icon name={icon} size={iconSizes.sm} color={text} /> : null}
      <Text variant="captionStrong" color={text} style={{ flexShrink: 1 }}>
        {label}
      </Text>
    </View>
  );
}
