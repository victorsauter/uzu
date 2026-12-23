import { View } from 'react-native';

import { useTheme, type ColorTokens } from '@/theme';

import { Text } from './Text';

export interface BulletListProps {
  items: readonly string[];
  /** Colour of the text and of its bullets (`text` by default). */
  color?: keyof ColorTokens;
}

/**
 * Short sentences, one per bullet, inside a `Card`. The bullet has a column of its own, so that a
 * sentence on several lines stays aligned with its text; a screen reader reads the sentence only.
 */
export function BulletList({ items, color = 'text' }: BulletListProps) {
  const { spacing } = useTheme();
  return (
    <View style={{ gap: spacing.sm }}>
      {items.map((item) => (
        <View key={item} style={{ flexDirection: 'row', gap: spacing.sm }}>
          <Text color={color} accessibilityElementsHidden importantForAccessibility="no">
            •
          </Text>
          <Text color={color} style={{ flex: 1 }}>
            {item}
          </Text>
        </View>
      ))}
    </View>
  );
}
