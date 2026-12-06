import { useEffect, useState, type ReactNode } from 'react';
import { Platform, View } from 'react-native';
import { Marker, type MapMarkerProps } from 'react-native-maps';
import Svg, { Ellipse, Path, Rect } from 'react-native-svg';

import type { MapKindStyle, PinGlyphName } from '@/lib/mapKinds';
import { useTheme } from '@/theme';

/**
 * The glyphs of the map pins, drawn in SVG on a 24 grid as in the mock-ups (« Carte »): the paw
 * is filled, the others are outlines. Not the native symbols of `Icon`: a marker on Android is a
 * picture of its view, and a native symbol was sometimes missing from that picture (issue #83).
 */
function GlyphPaths({ name, color }: { name: PinGlyphName; color: string }): ReactNode {
  const stroke = {
    fill: 'none',
    stroke: color,
    strokeWidth: 2,
    strokeLinecap: 'round',
    strokeLinejoin: 'round',
  } as const;
  switch (name) {
    case 'paw':
      return (
        <>
          <Ellipse cx={6} cy={10} rx={2} ry={2.6} fill={color} />
          <Ellipse cx={10} cy={6} rx={2} ry={2.7} fill={color} />
          <Ellipse cx={14} cy={6} rx={2} ry={2.7} fill={color} />
          <Ellipse cx={18} cy={10} rx={2} ry={2.6} fill={color} />
          <Path
            d="M12 11c-3 0-5.5 3-5.5 5.6 0 1.6 1.2 2.4 2.6 2.4 1.1 0 1.9-.5 2.9-.5s1.8.5 2.9.5c1.4 0 2.6-.8 2.6-2.4C17.5 14 15 11 12 11z"
            fill={color}
          />
        </>
      );
    case 'house':
      return <Path d="M4 11 12 4l8 7M6 10v9h12v-9M10 19v-5h4v5" {...stroke} />;
    case 'briefcase':
      return (
        <>
          <Rect x={3.5} y={7.5} width={17} height={12} rx={2.5} {...stroke} />
          <Path d="M9 7.5V6a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v1.5M3.5 13h17" {...stroke} />
        </>
      );
    case 'building':
      return (
        <>
          <Rect x={5} y={3.5} width={10} height={17} rx={1.5} {...stroke} />
          <Path d="M15 9.5h3.5a1 1 0 0 1 1 1v10M3 20.5h18M8.5 8h3M8.5 12h3M8.5 16h3" {...stroke} />
        </>
      );
    case 'school':
      return (
        <Path
          d="M2.5 9.5 12 5l9.5 4.5L12 14zM6.5 12v4.5c0 1.4 2.5 2.5 5.5 2.5s5.5-1.1 5.5-2.5V12M21.5 9.5v5"
          {...stroke}
        />
      );
    case 'hand':
      return (
        <Path
          d="M8 13V5.5a1.5 1.5 0 0 1 3 0V11M11 10.5v-6a1.5 1.5 0 0 1 3 0v6M14 10.5V6a1.5 1.5 0 0 1 3 0v7.5c0 4-2.5 7-6.5 7-2.6 0-4.2-1.3-5.6-3.4L3.4 13.3a1.5 1.5 0 0 1 2.4-1.8L8 14"
          {...stroke}
        />
      );
  }
}

export interface MapPinProps {
  kind: MapKindStyle;
  /** Drawn larger, with a pointer tail under it. */
  selected?: boolean;
  /** On the disc, for the tests (the disc carries the kind's colour). */
  testID?: string;
}

/**
 * A pin of the map (mock-ups « Carte », charter 4.17): a 36 disc in the kind's colour with a 2
 * edge (white in light, the dark background in dark), a soft shadow and its 18 glyph. Selected,
 * the disc is 44 with a 22 glyph, and a pointer tail under it points at the place. Decorative:
 * the marker carries the accessible name.
 */
export function MapPin({ kind, selected = false, testID }: MapPinProps) {
  const { colors, radii, mapColors, mapPins, shadows } = useTheme();
  const size = selected ? mapPins.selected : mapPins.size;
  const glyph = selected ? mapPins.selectedGlyph : mapPins.glyph;
  const fill = colors[kind.color];
  const disc = (
    <View
      testID={testID}
      style={[
        selected ? shadows.pinSelected : shadows.pin,
        {
          width: size,
          height: size,
          borderRadius: radii.pill,
          alignItems: 'center',
          justifyContent: 'center',
          borderWidth: mapPins.edge,
          borderColor: mapColors.pinEdge,
          backgroundColor: fill,
        },
      ]}
    >
      <Svg testID="pin-glyph" width={glyph} height={glyph} viewBox="0 0 24 24">
        <GlyphPaths name={kind.pinGlyph} color={colors[kind.onColor]} />
      </Svg>
    </View>
  );
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={selected ? { width: mapPins.selected, height: mapPins.selectedBox } : undefined}
    >
      {selected ? (
        <View
          testID="pin-tail"
          style={[
            shadows.pin,
            {
              position: 'absolute',
              left: (mapPins.selected - mapPins.tail) / 2,
              top: mapPins.tailTop,
              width: mapPins.tail,
              height: mapPins.tail,
              backgroundColor: fill,
              borderRightWidth: mapPins.edge,
              borderBottomWidth: mapPins.edge,
              borderColor: mapColors.pinEdge,
              transform: [{ rotate: '45deg' }],
            },
          ]}
        />
      ) : null}
      {disc}
    </View>
  );
}

/**
 * Where a pin meets its place: the centre of the disc, or the tip of the tail of a selected pin.
 * `anchor` is read by Google Maps (Android), `centerOffset` by Apple Maps (iOS).
 */
export function pinPlacement(
  selected: boolean,
  pins: { selected: number; selectedBox: number; tail: number; tailTop: number },
): Pick<MapMarkerProps, 'anchor' | 'centerOffset'> {
  if (!selected) return { anchor: { x: 0.5, y: 0.5 }, centerOffset: { x: 0, y: 0 } };
  // The tail is a square turned 45°: its tip is half a diagonal below its centre.
  const tip = pins.tailTop + pins.tail / 2 + pins.tail * Math.SQRT1_2;
  return {
    anchor: { x: 0.5, y: tip / pins.selectedBox },
    centerOffset: { x: 0, y: pins.selectedBox / 2 - tip },
  };
}

/**
 * Stacking of the markers: the « Ta position » dot under the pins, the selected pin over the
 * others. Apple Maps and Google Maps both read `zIndex`.
 */
export const MAP_LAYERS = { userDot: 0, pin: 1, selectedPin: 2 } as const;

/** How long a marker keeps redrawing its view after a change, on Android (ms). */
export const MARKER_REDRAW_MS = 500;

/**
 * Whether a marker should follow the changes of its view (`tracksViewChanges`). On Android a
 * marker is a picture of its view: it must follow the view while it is drawn (the glyph arrives a
 * frame later) and after each change (`revision`: theme, selection), then stop, as following
 * every frame costs a lot on a map with many pins. Apple Maps ignores the prop.
 */
export function useTracksViewChanges(revision: string): boolean {
  const [tracking, setTracking] = useState(true);
  const [drawn, setDrawn] = useState(revision);
  if (drawn !== revision) {
    setDrawn(revision);
    setTracking(true);
  }
  useEffect(() => {
    if (!tracking) return;
    const timer = setTimeout(() => setTracking(false), MARKER_REDRAW_MS);
    return () => clearTimeout(timer);
  }, [tracking, revision]);
  return tracking;
}

export interface PinMarkerProps extends Omit<
  MapMarkerProps,
  'children' | 'anchor' | 'centerOffset' | 'tracksViewChanges' | 'zIndex'
> {
  kind: MapKindStyle;
  selected?: boolean;
  /** On the pin's disc. */
  pinTestID?: string;
}

/**
 * A marker drawn as a `MapPin`, placed by the centre of its disc (or the tip of its tail when
 * selected), over the « Ta position » dot, the selected one over the others. It is drawn again
 * whenever the theme or the selection changes: without that, Android kept the old colours after a
 * switch to dark or light (issue #83).
 */
export function PinMarker({ kind, selected = false, pinTestID, ...marker }: PinMarkerProps) {
  const { dark, mapPins } = useTheme();
  const revision = `${dark ? 'dark' : 'light'}-${selected ? 'selected' : 'plain'}-${kind.pinGlyph}`;
  const tracksViewChanges = useTracksViewChanges(revision);
  return (
    <Marker
      // A new native marker for each theme: the surest way to get a fresh picture on Android.
      key={Platform.OS === 'android' ? (dark ? 'dark' : 'light') : undefined}
      {...marker}
      {...pinPlacement(selected, mapPins)}
      zIndex={selected ? MAP_LAYERS.selectedPin : MAP_LAYERS.pin}
      tracksViewChanges={tracksViewChanges}
    >
      <MapPin kind={kind} selected={selected} testID={pinTestID} />
    </Marker>
  );
}
