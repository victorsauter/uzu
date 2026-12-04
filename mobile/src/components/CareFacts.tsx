import { View } from 'react-native';

import { useTheme } from '@/theme';

import { Text } from './Text';

export interface CareFact {
  label: string;
  value: string;
}

export interface CareFactsProps {
  facts: readonly CareFact[];
  testID?: string;
}

/**
 * The facts of a request or a care as a grid of quiet cells (charter 5.1, 6.2): a label in
 * `caption` over a value in `label`, two cells to a line, on `surfaceMuted` (no shadow, no border).
 * The cells share the width and drop to one per line when the text is enlarged.
 */
export function CareFacts({ facts, testID }: CareFactsProps) {
  const { colors, radii, spacing } = useTheme();
  if (facts.length === 0) return null;
  return (
    <View testID={testID} style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
      {facts.map((fact) => (
        <View
          key={fact.label}
          accessible
          accessibilityLabel={`${fact.label}, ${fact.value}`}
          style={{
            flexGrow: 1,
            flexBasis: '45%',
            gap: spacing.xs,
            padding: spacing.md,
            borderRadius: radii.md,
            backgroundColor: colors.surfaceMuted,
          }}
        >
          <Text variant="caption" color="textMuted">
            {fact.label}
          </Text>
          <Text variant="label">{fact.value}</Text>
        </View>
      ))}
    </View>
  );
}
