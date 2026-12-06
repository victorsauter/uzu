import type { PlaceResponse } from '@/api/types';
import { approximatePoint } from '@/lib/approximatePoint';
import { PLACE_STYLES } from '@/lib/mapKinds';
import { t } from '@/strings';

import { PinMarker } from './MapPin';

export interface ApproxMarkerProps {
  place: PlaceResponse;
  selected?: boolean;
  onPress: () => void;
}

/**
 * A carer or a care request on the map: the pin of its kind, with no circle around it (the map
 * stays readable) and no ring (mock-ups « Carte »). It is not at the cell centre the API sends,
 * but at a pseudo-random point of the zone derived from the place's id (`approximatePoint`), so
 * nobody can tell where people live (ADR 0047, 0054). Its accessible name says it is approximate.
 */
export function ApproxMarker({ place, selected = false, onPress }: ApproxMarkerProps) {
  const kind = PLACE_STYLES[place.kind];
  return (
    <PinMarker
      testID="zone-marker"
      pinTestID="zone-glyph"
      kind={kind}
      selected={selected}
      identifier={`place-${place.id}`}
      coordinate={approximatePoint(place)}
      accessibilityLabel={`${place.title}, ${kind.label}, ${t.map.approximate}`}
      zIndex={selected ? 1 : 0}
      onPress={onPress}
    />
  );
}
