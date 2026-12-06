import { View } from 'react-native';

import type { MapKindStyle } from '@/lib/mapKinds';
import { useTheme } from '@/theme';

import { Icon, nearestIconSize } from './Icon';
import { MapPin } from './MapPin';

export interface KindMarkProps {
  kind: MapKindStyle;
  /** Diameter, in points. */
  size?: number;
  /** A light edge, to stand out on the map. */
  outlined?: boolean;
  testID?: string;
}

/**
 * The round mark of a kind: its glyph on its colour (ADR 0054). Used on the
 * cards and in the chips (the map draws `MapPin`), so a kind is told apart by its shape as
 * well as its colour. Decorative: the surrounding element carries the name.
 */
export function KindMark({ kind, size = 24, outlined = false, testID }: KindMarkProps) {
  const { colors, radii } = useTheme();
  return (
    <View
      testID={testID}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{
        width: size,
        height: size,
        borderRadius: radii.pill,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: colors[kind.color],
        borderWidth: outlined ? Math.max(2, Math.round(size / 15)) : 0,
        borderColor: colors.surface,
      }}
    >
      <Icon name={kind.glyph} size={nearestIconSize(size / 2)} color={kind.onColor} />
    </View>
  );
}

/**
 * The pin of an exact place (kennel, professional, club, educator): a `MapPin` of its kind,
 * centred on the address the organisation entered.
 */
export function PlacePin({ kind, selected = false }: { kind: MapKindStyle; selected?: boolean }) {
  return <MapPin kind={kind} selected={selected} testID="place-pin" />;
}
