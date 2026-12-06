import { darkMapColors, lightMapColors, mapPins, type MapColorTokens } from './tokens';

/** One rule of a Google Maps style (the `customMapStyle` of react-native-maps). */
export interface MapStyleRule {
  featureType?: string;
  elementType?: string;
  stylers: Record<string, string | number>[];
}

/**
 * The quiet warm map of the mock-ups as a Google Maps style (charter 4.17): plain ground, soft
 * green parks, pale water, light roads drawn over a darker casing, small muted names,
 * and nothing else: no points of interest, no road shields, no transit, no icons. Read by every
 * map on Android (and by Google Maps on iOS, should the app use it: ADR 0071).
 */
export function googleMapStyle(colors: MapColorTokens): MapStyleRule[] {
  return [
    { elementType: 'geometry', stylers: [{ color: colors.land }] },
    // No icons anywhere: points of interest, road shields, transit stations.
    { elementType: 'labels.icon', stylers: [{ visibility: 'off' }] },
    { elementType: 'labels.text.fill', stylers: [{ color: colors.label }] },
    {
      elementType: 'labels.text.stroke',
      stylers: [{ color: colors.land }, { weight: mapPins.labelHalo }],
    },
    { featureType: 'administrative', elementType: 'geometry', stylers: [{ visibility: 'off' }] },
    {
      featureType: 'administrative.locality',
      elementType: 'labels',
      stylers: [{ visibility: 'on' }],
    },
    { featureType: 'administrative.neighborhood', stylers: [{ visibility: 'off' }] },
    { featureType: 'administrative.land_parcel', stylers: [{ visibility: 'off' }] },
    { featureType: 'landscape', elementType: 'geometry', stylers: [{ color: colors.land }] },
    // The vegetation cover of the countryside stays the plain ground (the mock-ups keep green for
    // parks only): painting it green turned whole rural areas green.
    {
      featureType: 'landscape.natural.landcover',
      elementType: 'geometry',
      stylers: [{ color: colors.land }],
    },
    { featureType: 'poi', stylers: [{ visibility: 'off' }] },
    {
      featureType: 'poi.park',
      elementType: 'geometry',
      stylers: [{ visibility: 'on' }, { color: colors.park }],
    },
    { featureType: 'road', elementType: 'geometry.fill', stylers: [{ color: colors.roadMinor }] },
    {
      featureType: 'road',
      elementType: 'geometry.stroke',
      stylers: [{ color: colors.roadCasing }],
    },
    {
      featureType: 'road.highway',
      elementType: 'geometry.fill',
      stylers: [{ color: colors.road }],
    },
    {
      featureType: 'road.arterial',
      elementType: 'geometry.fill',
      stylers: [{ color: colors.road }],
    },
    { featureType: 'road', elementType: 'labels.icon', stylers: [{ visibility: 'off' }] },
    { featureType: 'transit', stylers: [{ visibility: 'off' }] },
    { featureType: 'water', elementType: 'geometry', stylers: [{ color: colors.water }] },
    { featureType: 'water', elementType: 'labels', stylers: [{ visibility: 'off' }] },
  ];
}

/** The two styles, built once: the light and the dark map. */
export const mapStyles = {
  light: googleMapStyle(lightMapColors),
  dark: googleMapStyle(darkMapColors),
} as const;
