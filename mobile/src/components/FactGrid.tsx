import { View } from 'react-native';

import { useTheme } from '@/theme';

import { Text } from './Text';

export interface Fact {
  label: string;
  value: string;
  /**
   * The cell stands out, on sand (`infoSoft`, its label in `info`): the value someone asks for, beside
   * today's (« Nom demandé »). The label must say it too, colour is never the only cue. Drawn in the
   * `quiet` variant only.
   */
  highlighted?: boolean;
  /**
   * The cell takes the whole line wherever it stands (« Nom (ne change pas) », before a pair). `quiet`
   * variant only; a lone last cell does it without being asked.
   */
  wide?: boolean;
}

/**
 * `quiet` (default): `surfaceMuted` cells of radius 12, padding 12, label `caption` (the dog page).
 * `tile` (the walk page, mock-ups « Balade »): cells of 52 (`factTile`), radius 16, padding 8 / 12,
 * label 12/16, the value on one line; `surface` in light and `surfaceMuted` in dark (one step lighter
 * than the walk's sheet); two columns of 1.2 and 1 shares of the width.
 */
export type FactGridVariant = 'quiet' | 'tile';

export interface FactGridProps {
  facts: readonly Fact[];
  /** Cells per line (2 by default): one per line for a long value (« Jouet préféré »). */
  columns?: 1 | 2;
  variant?: FactGridVariant;
  testID?: string;
}

/** The facts two by two (a lone last fact alone on its line), or one per line. */
function rowsOf(facts: readonly Fact[], columns: 1 | 2): Fact[][] {
  const rows: Fact[][] = [];
  for (let index = 0; index < facts.length; index += columns) {
    rows.push(facts.slice(index, index + columns));
  }
  return rows;
}

/**
 * The facts of a detail screen (charter 5.1, 6.2): a grid of quiet cells, not key / value cards.
 * Each cell holds the label over the value (`label`); it is one element for a screen reader
 * (« label : value »). Two cells share a line when they have the room, a lone last cell takes the
 * whole line. See `FactGridVariant` for the two looks.
 */
export function FactGrid({ facts, columns = 2, variant = 'quiet', testID }: FactGridProps) {
  const { dark, colors, radii, spacing, factTile } = useTheme();
  if (facts.length === 0) return null;

  if (variant === 'tile') {
    return (
      <View testID={testID} style={{ gap: spacing.sm }}>
        {rowsOf(facts, columns).map((row) => (
          <View key={row[0]!.label} style={{ flexDirection: 'row', gap: spacing.sm }}>
            {row.map(({ label, value }, index) => (
              <View
                key={label}
                testID="fact-tile"
                accessible
                accessibilityLabel={`${label} : ${value}`}
                style={{
                  flex: row.length === 1 ? 1 : factTile.columns[index],
                  minHeight: factTile.height,
                  justifyContent: 'center',
                  backgroundColor: dark ? colors.surfaceMuted : colors.surface,
                  borderRadius: factTile.radius,
                  paddingVertical: spacing.sm,
                  paddingHorizontal: spacing.md,
                }}
              >
                <Text color="textMuted" style={factTile.label}>
                  {label}
                </Text>
                <Text variant="label" numberOfLines={1}>
                  {value}
                </Text>
              </View>
            ))}
          </View>
        ))}
      </View>
    );
  }

  return (
    <View testID={testID} style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
      {facts.map(({ label, value, highlighted, wide }) => (
        <View
          key={label}
          accessible
          accessibilityLabel={`${label} : ${value}`}
          style={{
            flexBasis: columns === 2 && !wide ? '48%' : '100%',
            flexGrow: 1,
            backgroundColor: highlighted ? colors.infoSoft : colors.surfaceMuted,
            borderRadius: radii.md,
            padding: spacing.md,
          }}
        >
          <Text variant="caption" color={highlighted ? 'info' : 'textMuted'}>
            {label}
          </Text>
          <Text variant="label">{value}</Text>
        </View>
      ))}
    </View>
  );
}
