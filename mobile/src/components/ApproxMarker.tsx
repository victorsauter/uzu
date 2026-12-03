import { View } from 'react-native';
import { Marker } from 'react-native-maps';

import type { PlaceResponse } from '@/api/types';
import { approximatePoint } from '@/lib/approximatePoint';
import { PLACE_STYLES } from '@/lib/mapKinds';
import { t } from '@/strings';
import { useTheme } from '@/theme';

import { KindMark } from './PlacePin';

/** Size of the mark, and when selected. */
const MARK_SIZE = 26;
const MARK_SIZE_SELECTED = 34;
/** Dashed ring around the mark: its width, and the gap between it and the mark. */
const RING_WIDTH = 2;
const RING_GAP = 2;

export interface ApproxMarkerProps {
  place: PlaceResponse;
  selected?: boolean;
  onPress: () => void;
}

/**
 * A carer or a care request on the map: a plain marker, with no circle around
 * it (the map stays readable). It is not at the cell centre the API sends, but
 * at a pseudo-random point of the zone derived from the place's id
 * (`approximatePoint`), so nobody can tell where people live (ADR 0047, 0054).
 * The round mark with the kind's glyph carries a thin dashed ring, which tells
 * it from the solid pin of an exact place at a glance: approximate, not an address.
 */
export function ApproxMarker({ place, selected = false, onPress }: ApproxMarkerProps) {
  const { colors, radii } = useTheme();
  const kind = PLACE_STYLES[place.kind];
  const size = selected ? MARK_SIZE_SELECTED : MARK_SIZE;
  const outer = size + 2 * (RING_GAP + RING_WIDTH);
  return (
    <Marker
      testID="zone-marker"
      identifier={`place-${place.id}`}
      coordinate={approximatePoint(place)}
      anchor={{ x: 0.5, y: 0.5 }}
      accessibilityLabel={`${place.title}, ${kind.label}, ${t.map.approximate}`}
      zIndex={selected ? 1 : 0}
      onPress={onPress}
    >
      <View
        testID="zone-ring"
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        style={{
          width: outer,
          height: outer,
          alignItems: 'center',
          justifyContent: 'center',
          borderRadius: radii.pill,
          borderWidth: RING_WIDTH,
          borderStyle: 'dashed',
          borderColor: colors[kind.color],
        }}
      >
        <KindMark testID="zone-glyph" kind={kind} size={size} outlined />
      </View>
    </Marker>
  );
}
