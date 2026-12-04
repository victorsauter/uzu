import { View } from 'react-native';
import MapView, { Marker } from 'react-native-maps';

import type { GeoPoint } from '@/api/types';
import { useTheme } from '@/theme';

import { WalkPin } from './WalksMap';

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
 * Android it is a lite map, an image of the map, which is cheap in a list.
 */
export function WalkMapStrip({ location }: WalkMapStripProps) {
  const { dark } = useTheme();
  return (
    <View
      testID="walk-map-strip"
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{ flex: 1 }}
    >
      <MapView
        style={{ flex: 1 }}
        userInterfaceStyle={dark ? 'dark' : 'light'}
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
        toolbarEnabled={false}
        showsUserLocation={false}
      >
        <Marker coordinate={location} tracksViewChanges={false}>
          <WalkPin />
        </Marker>
      </MapView>
    </View>
  );
}
