import { forwardRef } from 'react';
import { ActivityIndicator, View } from 'react-native';
import type MapView from 'react-native-maps';

import type { PlaceResponse, WalkSummary } from '@/api/types';
import { formatWalkStart } from '@/lib/dates';
import type { MapRegion } from '@/lib/geo';
import {
  isApproximate,
  PLACE_STYLES,
  PRO_WALK_STYLE,
  WALK_STYLE,
  type MapKindStyle,
} from '@/lib/mapKinds';
import { t } from '@/strings';
import { useTheme } from '@/theme';

import { ApproxMarker } from './ApproxMarker';
import { Material } from './Material';
import { MapPin, PinMarker } from './MapPin';
import { StyledMapView } from './StyledMapView';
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
  const { colors, spacing } = useTheme();
  return (
    <View style={{ flex: 1 }}>
      <StyledMapView
        ref={ref}
        testID="walks-map"
        accessibilityLabel={t.discover.mapLabel}
        style={{ flex: 1 }}
        initialRegion={initialRegion}
        onRegionChangeComplete={(region, details) => {
          if (details?.isGesture) onUserMove?.();
          onRegionChange(region);
        }}
        onPanDrag={onUserMove}
        // The app draws its own « Ta position » dot and its own round « Ma position » button.
        showsUserLocation={showsUserLocation}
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
            <PinMarker
              key={place.id}
              testID="place-marker"
              pinTestID="place-pin"
              kind={PLACE_STYLES[place.kind]}
              selected={place.id === selectedPlaceId}
              identifier={`place-${place.id}`}
              coordinate={{ latitude: place.latitude, longitude: place.longitude }}
              accessibilityLabel={`${place.title}, ${PLACE_STYLES[place.kind].label}`}
              zIndex={place.id === selectedPlaceId ? 1 : 0}
              onPress={() => onSelectPlace?.(place.id)}
            />
          ),
        )}
        {walks.map((walk) =>
          onSelectWalk ? (
            <PinMarker
              key={walk.id}
              pinTestID="walk-pin"
              kind={walkStyle(walk.isProfessional)}
              selected={walk.id === selectedId}
              identifier={walk.id}
              coordinate={walk.location}
              accessibilityLabel={`${walk.title}, ${formatWalkStart(walk.startsAt)}`}
              zIndex={walk.id === selectedId ? 1 : 0}
              onPress={() => onSelectWalk(walk.id)}
            />
          ) : (
            <PinMarker
              key={walk.id}
              pinTestID="walk-pin"
              kind={walkStyle(walk.isProfessional)}
              identifier={walk.id}
              coordinate={walk.location}
              title={walk.title}
              description={formatWalkStart(walk.startsAt)}
              onCalloutPress={() => onOpenWalk(walk.id)}
            />
          ),
        )}
      </StyledMapView>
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

/** The style of a walk's pin: fawn with a paw, or the `pro` colour with a briefcase. */
export function walkStyle(professional = false): MapKindStyle {
  return professional ? PRO_WALK_STYLE : WALK_STYLE;
}

/**
 * A walk's pin (a `MapPin`): a fawn disc with a paw, centred on the meeting point, or the `pro`
 * colour with a briefcase for a professional walk (the « Pro » label on its card says it too).
 * The selected one is larger, with a tail. For a marker of its own, use
 * `PinMarker kind={walkStyle(professional)}`, which redraws it on a theme switch.
 */
export function WalkPin({
  professional = false,
  selected = false,
}: {
  professional?: boolean;
  selected?: boolean;
}) {
  return <MapPin kind={walkStyle(professional)} selected={selected} testID="walk-pin" />;
}
