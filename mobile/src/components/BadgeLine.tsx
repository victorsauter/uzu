import { View } from 'react-native';

import { useTheme } from '@/theme';

import { Badge, type BadgeProps } from './Badge';

/** One badge of a line: what `Badge` takes. */
export type BadgeText = Pick<BadgeProps, 'label' | 'tone' | 'icon'>;

/** Badges side by side, 4 apart, on as many lines as they need (charter 4.5). */
export function BadgeLine({ badges }: { badges: readonly BadgeText[] }) {
  const { spacing } = useTheme();
  if (badges.length === 0) return null;
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs }}>
      {badges.map((badge, index) => (
        // Two badges may read the same: « Éducateur » is a kind of organisation and a role.
        <Badge key={`${index}-${badge.label}`} {...badge} />
      ))}
    </View>
  );
}
