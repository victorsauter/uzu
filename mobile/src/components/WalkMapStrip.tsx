import { View } from 'react-native';
import type { GeoPoint } from '@/api/types';
import { WALK_STYLE } from '@/lib/mapKinds';

import { PinMarker } from './MapPin';
import { StyledMapView } from './StyledMapView';

/** How much of the map the strip shows around the meeting point, in degrees (about 1 km). */
const STRIP_DELTA = 0.01;

export interface WalkMapStripProps {
  /** The meeting point, where the pin is. */
  location: GeoPoint;
}

/**
 * The map strip of a coat block (charter 4.7, 6.1): a small map centred on the meeting point with
 * the pin of the walk. It only shows: it cannot be moved or zoomed, ignores touches (the block it
 * sits in is the target) and is hidden from screen readers (the block's label says the place). On
 * Android it is a lite map, an image of the map, which is cheap in a list. Drawn in the app's map
 * style (`StyledMapView`).
 */
export function WalkMapStrip({ location }: WalkMapStripProps) {
  return (
    <View
      testID="walk-map-strip"
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{ flex: 1 }}
    >
      <StyledMapView
        style={{ flex: 1 }}
        initialRegion={{
          latitude: location.latitude,
          longitude: location.longitude,
          latitudeDelta: STRIP_DELTA,
          longitudeDelta: STRIP_DELTA,
        }}
        liteMode
        scrollEnabled={false}
        zoomEnabled={false}
        rotateEnabled={false}
        pitchEnabled={false}
      >
        <PinMarker kind={WALK_STYLE} pinTestID="walk-pin" coordinate={location} />
      </StyledMapView>
    </View>
  );
}
