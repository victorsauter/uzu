import { Circle, Marker } from 'react-native-maps';

import type { PlaceResponse } from '@/api/types';
import { PLACE_STYLES } from '@/lib/mapKinds';
import { t } from '@/strings';
import { useTheme } from '@/theme';

import { KindMark } from './PlacePin';

/**
 * Radius used if the API ever sent an approximate place without one: half the
 * diagonal of the default 2 km cell (ADR 0047). The API always sends it.
 */
const FALLBACK_RADIUS_M = 1415;

/** Size of the glyph at the centre of the zone, and when selected. */
const GLYPH_SIZE = 26;
const GLYPH_SIZE_SELECTED = 34;

export interface ApproxZoneProps {
  place: PlaceResponse;
  selected?: boolean;
  onPress: () => void;
}

/**
 * A carer or a care request on the map: a translucent circle of `radiusMeters`
 * around the centre of its grid cell, as the API sends it, with the kind's
 * glyph in the middle (ADR 0047, 0054). Never a pin at an address: the glyph
 * is a round mark centred on the cell, the only part that can be touched.
 */
export function ApproxZone({ place, selected = false, onPress }: ApproxZoneProps) {
  const { colors } = useTheme();
  const kind = PLACE_STYLES[place.kind];
  const color = colors[kind.color];
  const center = { latitude: place.latitude, longitude: place.longitude };
  return (
    <>
      <Circle
        center={center}
        radius={place.radiusMeters ?? FALLBACK_RADIUS_M}
        strokeColor={color}
        strokeWidth={selected ? 3 : 1.5}
        fillColor={`${color}${selected ? '40' : '26'}`}
        zIndex={selected ? 1 : 0}
      />
      <Marker
        testID="zone-marker"
        identifier={`place-${place.id}`}
        coordinate={center}
        anchor={{ x: 0.5, y: 0.5 }}
        accessibilityLabel={`${place.title}, ${kind.label}, ${t.map.approximate}`}
        zIndex={selected ? 1 : 0}
        onPress={onPress}
      >
        <KindMark
          testID="zone-glyph"
          kind={kind}
          size={selected ? GLYPH_SIZE_SELECTED : GLYPH_SIZE}
          outlined
        />
      </Marker>
    </>
  );
}
