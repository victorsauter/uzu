import { View } from 'react-native';
import MapView, { Circle } from 'react-native-maps';

import type { HomeArea } from '@/api/types';
import { formatDistance, regionForRadius } from '@/lib/geo';
import { format, t } from '@/strings';
import { useTheme } from '@/theme';

/** The circle is drawn with this much room around it. */
const MARGIN = 1.5;

export interface HomeAreaMapProps {
  area: HomeArea;
}

/**
 * The area as the server returns it: a circle around the centre of its grid
 * cell. It shows the approximate zone only, no pin and no point, and the map
 * is fixed (nothing to pan: the area is not edited here).
 */
export function HomeAreaMap({ area }: HomeAreaMapProps) {
  const { colors, radii, dark } = useTheme();
  const center = { latitude: area.latitude, longitude: area.longitude };
  return (
    <View
      style={{
        height: 240,
        borderRadius: radii.md,
        overflow: 'hidden',
        borderWidth: 1.5,
        borderColor: colors.border,
      }}
    >
      <MapView
        testID="home-area-map"
        // Remounted when the area changes: the initial region is only read once.
        key={`${area.latitude},${area.longitude},${area.radiusMeters}`}
        userInterfaceStyle={dark ? 'dark' : 'light'}
        accessibilityLabel={format(t.homeArea.savedMapA11y, {
          radius: formatDistance(area.radiusMeters),
        })}
        style={{ flex: 1 }}
        initialRegion={regionForRadius(center, (area.radiusMeters / 1000) * MARGIN)}
        scrollEnabled={false}
        zoomEnabled={false}
        rotateEnabled={false}
        pitchEnabled={false}
        toolbarEnabled={false}
      >
        <Circle
          center={center}
          radius={area.radiusMeters}
          strokeColor={colors.primary}
          strokeWidth={2}
          fillColor={`${colors.primary}33`}
        />
      </MapView>
    </View>
  );
}
