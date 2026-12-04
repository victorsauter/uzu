import type { ReactNode } from 'react';
import { Pressable, ScrollView, View, type ViewStyle } from 'react-native';

import {
  FAMILY_CHIPS,
  MAP_FAMILIES,
  showsFamily,
  toggleFamily,
  type MapFamily,
  type MapSelection,
} from '@/lib/mapKinds';
import { plural, t } from '@/strings';
import { useTheme } from '@/theme';

import { Icon } from './Icon';
import { KindMark } from './PlacePin';
import { Text } from './Text';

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
}: MapFilterChipsProps) {
  const { spacing } = useTheme();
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
  if (wrap) {
    return (
      <View
        testID="map-filter-chips"
        accessibilityLabel={t.map.filtersA11y}
        style={[
          { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
          style,
          contentContainerStyle,
        ]}
      >
        {chips}
      </View>
    );
  }
  return (
    <ScrollView
      testID="map-filter-chips"
      accessibilityLabel={t.map.filtersA11y}
      horizontal
      showsHorizontalScrollIndicator={false}
      style={[{ marginHorizontal: -spacing.lg, flexGrow: 0, overflow: 'visible' }, style]}
      contentContainerStyle={[
        { paddingHorizontal: spacing.lg, gap: spacing.sm },
        contentContainerStyle,
      ]}
    >
      {chips}
    </ScrollView>
  );
}

/** Height of a chip (its touch area reaches the minimum through `hitSlop`). */
const CHIP_HEIGHT = 36;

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
  const { colors, radii, spacing, shadows, minTouchSize } = useTheme();
  return (
    <Pressable
      testID={`map-chip-${id}`}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected }}
      onPress={onPress}
      hitSlop={(minTouchSize - CHIP_HEIGHT) / 2}
      style={({ pressed }) => [
        shadows.floating,
        {
          flexDirection: 'row',
          alignItems: 'center',
          gap: spacing.xs,
          minHeight: CHIP_HEIGHT,
          paddingLeft: family ? spacing.xs : spacing.md,
          paddingRight: spacing.md,
          borderRadius: radii.pill,
          borderWidth: 1.5,
          borderColor: selected ? colors.primary : colors.border,
          backgroundColor: selected
            ? colors.primarySoft
            : pressed
              ? colors.surfaceMuted
              : colors.surface,
        },
      ]}
    >
      {family ? <KindMark kind={FAMILY_CHIPS[family].style} size={26} /> : null}
      <Text variant="label" color={selected ? 'primary' : 'text'}>
        {label}
      </Text>
    </Pressable>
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
 * count badge when at least one filter differs from its default. It looks like
 * a chip (same height and edge); filled with the primary colour when filters
 * are active, so the state is not told by colour alone (the badge gives the number).
 */
export function FiltersPill({ count, onPress, expanded = false }: FiltersPillProps) {
  const { colors, radii, spacing, shadows, minTouchSize } = useTheme();
  const active = count > 0;
  return (
    <Pressable
      testID="filters-pill"
      accessibilityRole="button"
      accessibilityLabel={active ? plural(t.filters.pillActiveA11y, count) : t.filters.pill}
      accessibilityHint={t.filters.pillHint}
      accessibilityState={{ expanded }}
      onPress={onPress}
      hitSlop={(minTouchSize - CHIP_HEIGHT) / 2}
      style={({ pressed }) => [
        shadows.floating,
        {
          flexDirection: 'row',
          alignItems: 'center',
          gap: spacing.xs,
          minHeight: CHIP_HEIGHT,
          paddingLeft: spacing.md,
          paddingRight: active ? spacing.xs : spacing.md,
          borderRadius: radii.pill,
          borderWidth: 1.5,
          borderColor: active ? colors.primary : colors.border,
          backgroundColor: active ? colors.primary : pressed ? colors.surfaceMuted : colors.surface,
        },
      ]}
    >
      <Icon name="sliders" size="sm" color={active ? 'onPrimary' : 'text'} />
      <Text variant="label" style={{ color: active ? colors.onPrimary : colors.text }}>
        {t.filters.pill}
      </Text>
      {active ? (
        <View
          testID="filters-badge"
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          style={{
            minWidth: 22,
            height: 22,
            paddingHorizontal: spacing.xs,
            alignItems: 'center',
            justifyContent: 'center',
            borderRadius: radii.pill,
            backgroundColor: colors.onPrimary,
          }}
        >
          <Text variant="caption" style={{ color: colors.primary, fontWeight: '700' }}>
            {count}
          </Text>
        </View>
      ) : null}
    </Pressable>
  );
}
