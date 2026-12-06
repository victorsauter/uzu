import { forwardRef } from 'react';
import { Platform, View } from 'react-native';
import MapView, { Marker, type MapViewProps } from 'react-native-maps';

import type { GeoPoint } from '@/api/types';
import { useLivePosition } from '@/lib/location';
import { t } from '@/strings';
import { mapStyles, useTheme } from '@/theme';

import { MAP_LAYERS, useTracksViewChanges } from './MapPin';

/**
 * How the map is drawn, by platform (ADR 0071, proposed). Android: Google Maps with the quiet
 * warm style of the mock-ups (`mapStyles`), light or dark. iOS: Apple Maps, which takes no custom
 * style: its muted variant, with the points of interest, buildings and traffic hidden, so that the
 * app's pins and dot carry the colour. Both follow the app's theme at run time.
 */
function platformLook(dark: boolean): Partial<MapViewProps> {
  if (Platform.OS === 'android') {
    return { customMapStyle: dark ? mapStyles.dark : mapStyles.light, showsIndoors: false };
  }
  return {
    mapType: 'mutedStandard',
    showsPointsOfInterests: false,
    showsBuildings: false,
    showsCompass: false,
    showsScale: false,
  };
}

/**
 * Every map of the app (charter 4.17): `MapView` drawn in the app's map style, following the
 * theme, without traffic, the Google toolbar or the native « my location » button. With
 * `showsUserLocation` it draws the app's « Ta position » dot (`UserDot`), following the device,
 * instead of the system's blue dot.
 */
export const StyledMapView = forwardRef<MapView, MapViewProps>(function StyledMapView(
  { showsUserLocation = false, children, ...props },
  ref,
) {
  const { dark } = useTheme();
  const position = useLivePosition(showsUserLocation);
  return (
    <MapView
      ref={ref}
      // Read by Google Maps when the map is created only; the style below follows a switch.
      userInterfaceStyle={dark ? 'dark' : 'light'}
      showsTraffic={false}
      showsMyLocationButton={false}
      toolbarEnabled={false}
      {...platformLook(dark)}
      {...props}
      showsUserLocation={false}
    >
      {children}
      {position ? <UserDot coordinate={position} /> : null}
    </MapView>
  );
});

/**
 * « Ta position » (mock-ups « Carte »): an 18 dot with a 3 ring in a 36 halo, white ringed in
 * fawn in light, blue ringed in the background in dark. It sits under the pins and takes no tap.
 */
export function UserDot({ coordinate }: { coordinate: GeoPoint }) {
  const { dark, radii, mapColors, userDot, shadows } = useTheme();
  const tracksViewChanges = useTracksViewChanges(dark ? 'dark' : 'light');
  return (
    <Marker
      key={Platform.OS === 'android' ? (dark ? 'dark' : 'light') : undefined}
      testID="user-dot"
      coordinate={coordinate}
      anchor={{ x: 0.5, y: 0.5 }}
      tracksViewChanges={tracksViewChanges}
      zIndex={MAP_LAYERS.userDot}
      accessibilityLabel={t.map.yourPosition}
    >
      <View
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        pointerEvents="none"
        style={{
          width: userDot.halo,
          height: userDot.halo,
          borderRadius: radii.pill,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: mapColors.userDotHalo,
        }}
      >
        <View
          testID="user-dot-core"
          style={[
            shadows.userDot,
            {
              width: userDot.size,
              height: userDot.size,
              borderRadius: radii.pill,
              borderWidth: userDot.ring,
              borderColor: mapColors.userDotRing,
              backgroundColor: mapColors.userDot,
            },
          ]}
        />
      </View>
    </Marker>
  );
}
