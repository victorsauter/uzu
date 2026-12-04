import { forwardRef } from 'react';
import { ActivityIndicator, View } from 'react-native';
import MapView, { Marker } from 'react-native-maps';

import type { PlaceResponse, WalkSummary } from '@/api/types';
import { formatWalkStart } from '@/lib/dates';
import type { MapRegion } from '@/lib/geo';
import { isApproximate, PLACE_STYLES } from '@/lib/mapKinds';
import { t } from '@/strings';
import { useTheme } from '@/theme';

import { ApproxMarker } from './ApproxMarker';
import { Icon, nearestIconSize } from './Icon';
import { Material } from './Material';
import { PlacePin } from './PlacePin';
import { Text } from './Text';

export interface WalksMapProps {
  initialRegion: MapRegion;
  walks: readonly WalkSummary[];
  onRegionChange: (region: MapRegion) => void;
  /**
   * The person moved the map with a finger (a drag, or a gesture on Google Maps,
   * the only one to flag its gestures). Not called for the map's own animations.
   */
  onUserMove?: () => void;
  onOpenWalk: (id: string) => void;
  /**
   * When given, tapping a pin selects its walk (no native callout): the screen
   * shows the walk itself. Tapping the map elsewhere selects nothing (`null`).
   */
  onSelectWalk?: (id: string | null) => void;
  /** The selected walk's pin is drawn larger. */
  selectedId?: string | null;
  /**
   * The other kinds of the map (`GET /places`): an exact place is a pin, a
   * carer or a care request a plain marker at a pseudo-random point of its
   * zone, with no circle (ADR 0047, 0054).
   */
  places?: readonly PlaceResponse[];
  /** Tapping a place selects it; tapping the map elsewhere selects nothing (`null`). */
  onSelectPlace?: (id: string | null) => void;
  /** The selected place is drawn larger. */
  selectedPlaceId?: string | null;
  /** Shows a « Recherche… » pill over the map. */
  searching?: boolean;
  showsUserLocation?: boolean;
  /** Height (pt) covered at the bottom by a panel: centring and the map's logo stay above it. */
  bottomInset?: number;
  /** Height (pt) covered at the top by a floating header: centring and controls stay below it. */
  topInset?: number;
}

/** Height of the « Recherche… » capsule. */
const SEARCHING_HEIGHT = 32;

/**
 * The map of everything: one pin per walk (see `WalkPin`), one pin per exact
 * place, one plain marker per approximate place (carer, care request).
 */
export const WalksMap = forwardRef<MapView, WalksMapProps>(function WalksMap(
  {
    initialRegion,
    walks,
    onRegionChange,
    onUserMove,
    onOpenWalk,
    onSelectWalk,
    selectedId,
    places = [],
    onSelectPlace,
    selectedPlaceId,
    searching,
    showsUserLocation,
    bottomInset = 0,
    topInset = 0,
  },
  ref,
) {
  const { colors, spacing, dark } = useTheme();
  return (
    <View style={{ flex: 1 }}>
      <MapView
        ref={ref}
        testID="walks-map"
        // Follows the app's theme. Android's Google Maps only reads it when the map
        // is created (react-native-maps), and stayed light without it.
        userInterfaceStyle={dark ? 'dark' : 'light'}
        accessibilityLabel={t.discover.mapLabel}
        style={{ flex: 1 }}
        initialRegion={initialRegion}
        onRegionChangeComplete={(region, details) => {
          if (details?.isGesture) onUserMove?.();
          onRegionChange(region);
        }}
        onPanDrag={onUserMove}
        showsUserLocation={showsUserLocation}
        // The app draws its own round « Ma position » button; the native one (Google Maps on
        // Android, grey in dark mode) would sit behind it.
        showsMyLocationButton={false}
        toolbarEnabled={false}
        mapPadding={
          bottomInset > 0 || topInset > 0
            ? { top: topInset, left: 0, right: 0, bottom: bottomInset }
            : undefined
        }
        onPress={
          onSelectWalk || onSelectPlace
            ? (event) => {
                // iOS also reports pin taps to the map, flagged as such.
                if (event.nativeEvent.action === 'marker-press') return;
                onSelectWalk?.(null);
                onSelectPlace?.(null);
              }
            : undefined
        }
      >
        {places.map((place) =>
          isApproximate(place) ? (
            <ApproxMarker
              key={place.id}
              place={place}
              selected={place.id === selectedPlaceId}
              onPress={() => onSelectPlace?.(place.id)}
            />
          ) : (
            <Marker
              key={place.id}
              testID="place-marker"
              identifier={`place-${place.id}`}
              coordinate={{ latitude: place.latitude, longitude: place.longitude }}
              accessibilityLabel={`${place.title}, ${PLACE_STYLES[place.kind].label}`}
              zIndex={place.id === selectedPlaceId ? 1 : 0}
              onPress={() => onSelectPlace?.(place.id)}
            >
              <PlacePin kind={PLACE_STYLES[place.kind]} selected={place.id === selectedPlaceId} />
            </Marker>
          ),
        )}
        {walks.map((walk) =>
          onSelectWalk ? (
            <Marker
              key={walk.id}
              identifier={walk.id}
              coordinate={walk.location}
              accessibilityLabel={`${walk.title}, ${formatWalkStart(walk.startsAt)}`}
              zIndex={walk.id === selectedId ? 1 : 0}
              onPress={() => onSelectWalk(walk.id)}
            >
              <WalkPin professional={walk.isProfessional} selected={walk.id === selectedId} />
            </Marker>
          ) : (
            <Marker
              key={walk.id}
              identifier={walk.id}
              coordinate={walk.location}
              title={walk.title}
              description={formatWalkStart(walk.startsAt)}
              onCalloutPress={() => onOpenWalk(walk.id)}
            >
              <WalkPin professional={walk.isProfessional} />
            </Marker>
          ),
        )}
      </MapView>
      {searching ? (
        <View
          accessible
          accessibilityRole="progressbar"
          accessibilityLabel={t.discover.searching}
          style={{ position: 'absolute', top: topInset + spacing.sm, alignSelf: 'center' }}
        >
          <Material
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: spacing.xs,
              minHeight: SEARCHING_HEIGHT,
              paddingHorizontal: spacing.md,
              borderRadius: SEARCHING_HEIGHT / 2,
            }}
          >
            <ActivityIndicator size="small" color={colors.primary} />
            <Text variant="caption">{t.discover.searching}</Text>
          </Material>
        </View>
      ) : null}
    </View>
  );
});

/** Diameter of a walk's pin, and of the selected one. */
const PIN_SIZE = 30;
const PIN_SIZE_SELECTED = 40;

/**
 * A walk's pin: a round mark with a paw, centred on the meeting point, in the
 * primary colour (fawn), or in the `pro` colour for a professional walk (the
 * « Pro » label on its card says it too). The selected one is larger. Drawn by
 * the app (native pins take no glyph); the marker carries the accessible name.
 */
export function WalkPin({
  professional = false,
  selected = false,
}: {
  professional?: boolean;
  selected?: boolean;
}) {
  const { colors, radii, shadows } = useTheme();
  const size = selected ? PIN_SIZE_SELECTED : PIN_SIZE;
  return (
    <View
      testID="walk-pin"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[
        shadows.floating,
        {
          width: size,
          height: size,
          borderRadius: radii.pill,
          alignItems: 'center',
          justifyContent: 'center',
          borderWidth: selected ? 3 : 2,
          borderColor: colors.surface,
          backgroundColor: professional ? colors.pro : colors.primary,
        },
      ]}
    >
      <Icon
        name="pawFilled"
        size={nearestIconSize(size / 2)}
        color={professional ? 'onPro' : 'onPrimary'}
      />
    </View>
  );
}
