import { Pressable } from 'react-native';

import { t } from '@/strings';
import { useTheme } from '@/theme';

import { Icon } from './Icon';
import { Text } from './Text';

export interface SearchFieldProps {
  /** Opens the search screen. */
  onPress: () => void;
}

/**
 * The search field of the map's panel and list: it looks like a search input
 * (magnifying glass, placeholder) but is one pressable that opens the search
 * screen, where the real text field lives. One button for screen readers, with
 * a hint saying what it opens. At least 44 pt tall, taller with large text.
 */
export function SearchField({ onPress }: SearchFieldProps) {
  const { colors, radii, spacing, minTouchSize } = useTheme();
  return (
    <Pressable
      testID="search-field"
      accessibilityRole="button"
      accessibilityLabel={t.search.placeholder}
      accessibilityHint={t.search.fieldHint}
      onPress={onPress}
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        gap: spacing.sm,
        minHeight: minTouchSize,
        paddingHorizontal: spacing.md,
        borderRadius: radii.pill,
        backgroundColor: pressed ? colors.border : colors.surfaceMuted,
      })}
    >
      <Icon name="search" size={18} color="textMuted" />
      <Text color="textMuted" style={{ flex: 1 }} numberOfLines={1}>
        {t.search.placeholder}
      </Text>
    </Pressable>
  );
}
