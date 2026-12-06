import type { ReactNode } from 'react';
import type { ViewStyle } from 'react-native';

import {
  FAMILY_CHIPS,
  MAP_FAMILIES,
  showsFamily,
  toggleFamily,
  type MapFamily,
  type MapSelection,
} from '@/lib/mapKinds';
import { plural, t } from '@/strings';
import { useTheme, type ColorTokens } from '@/theme';

import { Chip, ChipRow } from './Chip';
import { Icon } from './Icon';

export interface MapFilterChipsProps {
  value: MapSelection;
  onChange: (selection: MapSelection) => void;
  /** Overrides of the row (by default it bleeds to the screen's edges from a margin). */
  style?: ViewStyle;
  contentContainerStyle?: ViewStyle;
  /** The chips go to the next line instead of scrolling sideways (large text). */
  wrap?: boolean;
  /** Control placed before « Tout » in the same row (the « Filtres » pill). */
  leading?: ReactNode;
  /** The colour behind the row, that its fade runs into (the panel's, over the panel). */
  fadeColor?: keyof ColorTokens;
}

/**
 * What the map shows (spec V2 §4.14): « Tout », lit by default, then one chip
 * per family with its glyph: walks, carers, kennels and other professionals,
 * clubs and educators, care requests. Several families can be lit together;
 * « Tout » goes back to everything. A `leading` control (the « Filtres » pill)
 * shares the row, so nothing in it ever goes away when the chips change.
 */
export function MapFilterChips({
  value,
  onChange,
  style,
  contentContainerStyle,
  wrap = false,
  leading,
  fadeColor,
}: MapFilterChipsProps) {
  const { mapPanel } = useTheme();
  const chips = (
    <>
      {leading}
      <MapChip
        id="all"
        label={t.map.all}
        selected={value === 'all'}
        onPress={() => onChange(toggleFamily(value, 'all'))}
      />
      {MAP_FAMILIES.map((family) => (
        <MapChip
          key={family}
          id={family}
          label={FAMILY_CHIPS[family].label}
          family={family}
          selected={value !== 'all' && showsFamily(value, family)}
          onPress={() => onChange(toggleFamily(value, family))}
        />
      ))}
    </>
  );
  return (
    <ChipRow
      testID="map-filter-chips"
      accessibilityLabel={t.map.filtersA11y}
      wrap={wrap}
      fadeColor={fadeColor}
      fadeWidth={mapPanel.chipFade}
      style={style}
      contentContainerStyle={contentContainerStyle}
    >
      {chips}
    </ChipRow>
  );
}

function MapChip({
  id,
  label,
  family,
  selected,
  onPress,
}: {
  id: MapFamily | 'all';
  label: string;
  family?: MapFamily;
  selected: boolean;
  onPress: () => void;
}) {
  const { mapPanel } = useTheme();
  const mark = family ? FAMILY_CHIPS[family].style : undefined;
  return (
    <Chip
      testID={`map-chip-${id}`}
      label={label}
      selected={selected}
      onPress={onPress}
      // The bare glyph of the family before the label, no disc (mock-up « Carte »); on the filled
      // chip it takes the label's colour, so that it stays readable.
      leading={
        mark ? (
          <Icon name={mark.markGlyph} size="md" color={selected ? 'onPro' : mark.markColor} />
        ) : undefined
      }
      gap={mapPanel.chip.gap}
      paddingHorizontal={family ? mapPanel.chip.paddingHorizontal : undefined}
    />
  );
}

export interface FiltersPillProps {
  /** How many filters differ from their default: shown as a badge when above 0. */
  count: number;
  onPress: () => void;
  /** The sheet it opens is shown. */
  expanded?: boolean;
}

/**
 * The « Filtres » pill, first of the row of chips: a sliders icon and a small
 * count badge when at least one filter differs from its default. It is a
 * filter chip (36); selected, so filled warm black, when filters are active,
 * and the badge gives the number, so the state is not told by colour alone.
 * Opening a sheet is not a selection: no tick.
 */
export function FiltersPill({ count, onPress, expanded = false }: FiltersPillProps) {
  const { mapPanel } = useTheme();
  const active = count > 0;
  return (
    <Chip
      testID="filters-pill"
      label={t.filters.pill}
      accessibilityLabel={active ? plural(t.filters.pillActiveA11y, count) : t.filters.pill}
      accessibilityHint={t.filters.pillHint}
      icon="slidersMark"
      gap={mapPanel.chip.gap}
      paddingHorizontal={mapPanel.chip.paddingHorizontal}
      count={count}
      countTestID="filters-badge"
      selected={active}
      expanded={expanded}
      haptic={false}
      onPress={onPress}
    />
  );
}
