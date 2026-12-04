import { View } from 'react-native';

import { useTheme } from '@/theme';

import { Text } from './Text';

export interface Fact {
  label: string;
  value: string;
}

export interface FactGridProps {
  facts: readonly Fact[];
  /** Cells per line (2 by default): one per line for a long value (« Jouet préféré »). */
  columns?: 1 | 2;
  testID?: string;
}

/**
 * The facts of a detail screen (charter 5.1, 6.2): a grid of quiet cells, not key / value cards.
 * Each cell is a `surfaceMuted` block of radius 12 holding the label (`caption`, `textMuted`) over
 * the value (`label`); it is one element for a screen reader (« label : value »). Two cells share
 * a line when they have the room, a lone last cell takes the whole line.
 */
export function FactGrid({ facts, columns = 2, testID }: FactGridProps) {
  const { colors, radii, spacing } = useTheme();
  if (facts.length === 0) return null;
  return (
    <View testID={testID} style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
      {facts.map(({ label, value }) => (
        <View
          key={label}
          accessible
          accessibilityLabel={`${label} : ${value}`}
          style={{
            flexBasis: columns === 2 ? '48%' : '100%',
            flexGrow: 1,
            backgroundColor: colors.surfaceMuted,
            borderRadius: radii.md,
            padding: spacing.md,
          }}
        >
          <Text variant="caption" color="textMuted">
            {label}
          </Text>
          <Text variant="label">{value}</Text>
        </View>
      ))}
    </View>
  );
}
