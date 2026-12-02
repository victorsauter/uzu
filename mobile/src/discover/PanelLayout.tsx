import BottomSheet, {
  BottomSheetFlatList,
  type BottomSheetBackgroundProps,
  type BottomSheetFlatListMethods,
} from '@gorhom/bottom-sheet';
import { useCallback, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Platform,
  Pressable,
  StyleSheet,
  View,
  type LayoutChangeEvent,
} from 'react-native';
import type MapView from 'react-native-maps';
import Animated, {
  Extrapolation,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
} from 'react-native-reanimated';

import { isSearchCapped } from '@/api/walks';
import {
  Button,
  EmptyState,
  ErrorState,
  Icon,
  LoadingState,
  Material,
  PlaceCard,
  Text,
  WalkCard,
  WalksMap,
} from '@/components';
import { DEFAULT_CENTER, regionAround } from '@/lib/geo';
import { haptics } from '@/lib/haptics';
import type { UserLocation } from '@/lib/location';
import { format, plural, t } from '@/strings';
import { useTheme } from '@/theme';

import { FiltersSheet } from './FiltersSheet';
import {
  LocateButton,
  locationNoticeAction,
  locationUnknown,
  mapCountLabel,
  mapItems,
  MapTopControls,
  placeKey,
  PlacesErrorNotice,
  StaleNotice,
  useDiscoverNavigation,
  useMapAreaSearch,
  walkKey,
  type DiscoverFilterState,
  type MapItem,
} from './shared';

/** Panel positions: 0 low (handle and the top of the first card), 1 middle, 2 high. */
export type PanelPosition = 0 | 1 | 2;

/** What the handle button does at each position: low → middle → high → low. */
const NEXT_POSITION: Record<PanelPosition, PanelPosition> = { 0: 1, 1: 2, 2: 0 };
const HANDLE_ACTION: Record<PanelPosition, string> = {
  0: t.discover.panelShowList,
  1: t.discover.panelExpand,
  2: t.discover.panelShowMap,
};
const HANDLE_ICON = { 0: 'chevronUp', 1: 'chevronUp', 2: 'chevronDown' } as const;

/** Height of the top of the first card shown under the handle at the low position. */
const PEEK_HEIGHT = 72;
/** Size of the grabber at the top of the panel (as on iOS sheets). */
const GRABBER = { width: 36, height: 5 };

/**
 * « Panneau » view (the default): the map fills the tab up to the top of the
 * screen, with controls floating over it (filter pills, chips of what the map
 * shows, « Créer »); the walks and places of the visible area live in a bottom
 * panel with three positions, nearest first, the high one stopping under the
 * controls. The panel's handle is a real button that moves it (low → middle →
 * high → low), so dragging is optional. Tapping a marker brings its card to the
 * top of the panel, highlighted, with its button.
 */
export function PanelLayout({
  location,
  filterState,
}: {
  location: UserLocation;
  filterState: DiscoverFilterState;
}) {
  const { colors, radii, spacing, shadows, minTouchSize, controlHeight } = useTheme();
  const { openWalk, createWalk, openPlace } = useDiscoverNavigation();
  const { filters, setFilters, selection, setSelection } = filterState;
  const [filtersOpen, setFiltersOpen] = useState(false);
  const map = useRef<MapView>(null);
  const sheet = useRef<BottomSheet>(null);
  const list = useRef<BottomSheetFlatListMethods>(null);
  const [position, setPosition] = useState<PanelPosition>(1);
  /** `walk-…` or `place-…` (see `walkKey`, `placeKey`). */
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [handleHeight, setHandleHeight] = useState(64);
  const [containerHeight, setContainerHeight] = useState(0);
  const [controlsHeight, setControlsHeight] = useState(0);
  // Top of the panel in the view, followed frame by frame (drag or snap).
  const sheetTop = useSharedValue(0);

  const located = location.status !== 'pending';
  const startRegion = useMemo(
    () => regionAround(location.coords ?? DEFAULT_CENTER),
    [location.coords],
  );
  const area = useMapAreaSearch({ located, startRegion, filters, selection, map });
  const { search, walks, places, searching, refresh, onRegionChange } = area;
  const origin = location.coords ?? DEFAULT_CENTER;
  const items = useMemo(() => mapItems(walks, places, origin), [walks, places, origin]);
  // Walk cards say they are walks once other kinds share the list.
  const mixed = places.length > 0;

  // The low position follows the handle's real height (larger text makes it taller).
  // On a small screen with large text, half the visible map would barely differ from
  // the low position: the middle one then shows at least one more card's worth.
  const { snapPoints, lowHeight, middleHeight } = useMemo(() => {
    const low = handleHeight + PEEK_HEIGHT;
    const visible = containerHeight - controlsHeight;
    if (visible <= 0) {
      return { snapPoints: [low, '50%', '100%'], lowHeight: low, middleHeight: low + 140 };
    }
    const middle = Math.max(Math.min(Math.max(visible / 2, low + 140), visible - 80), low + 1);
    return { snapPoints: [low, middle, '100%'], lowHeight: low, middleHeight: middle };
  }, [handleHeight, containerHeight, controlsHeight]);

  const moveTo = useCallback((next: PanelPosition) => {
    sheet.current?.snapToIndex(next);
  }, []);

  // The selected item comes first in the panel: gorhom only scrolls the list at
  // the high position, so scrolling to it would not work at mid-height.
  const shown = useMemo(() => {
    const selected = items.find((item) => item.key === selectedKey);
    return selected ? [selected, ...items.filter((item) => item !== selected)] : items;
  }, [items, selectedKey]);

  function select(key: string | null) {
    setSelectedKey(key);
    if (!key) return;
    haptics.selection();
    if (position === 0) moveTo(1);
    list.current?.scrollToOffset({ offset: 0, animated: true });
  }
  const selectWalk = (id: string | null) => select(id ? walkKey(id) : null);
  const selectPlace = (id: string | null) => select(id ? placeKey(id) : null);
  const selectedWalkId = selectedKey?.startsWith('walk-') ? selectedKey.slice(5) : null;
  const selectedPlaceId = selectedKey?.startsWith('place-') ? selectedKey.slice(6) : null;

  // « Ma position » rides on the panel's top edge, never above the controls at
  // the top (while the panel is dragged up); it gives way at the high position.
  const locateStyle = useAnimatedStyle(() => ({
    transform: [
      { translateY: Math.max(sheetTop.value - minTouchSize - spacing.sm, controlsHeight) },
    ],
  }));

  // The map's own controls (the « Plans » logo, « Légal ») sit just above the
  // panel where it rests, low or middle; at the high position the list covers
  // the map, so they stay where they were. This follows the position the panel
  // is heading to, not each frame of a drag, and only moves those controls:
  // the area searched is the whole map, under the panel too, so moving the
  // panel searches nothing and the count does not change. On iOS the padding
  // only moves those controls (checked); Google Maps (Android) would recentre
  // the camera on each change, so there it keeps the middle position's.
  const coveredBottom = Platform.OS === 'ios' && position === 0 ? lowHeight : middleHeight;

  const walksFailed = area.walksOn && search.isError;
  const count =
    !located || area.pending
      ? area.placesOn
        ? t.map.loading
        : t.discover.panelLoading
      : items.length === 0 && (walksFailed || (area.placesFailed && !area.walksOn))
        ? walksFailed
          ? t.discover.panelError
          : t.map.panelError
        : mapCountLabel({
            count: items.length,
            walkWording: area.walkWording,
            walks: searchCountLabel,
            empty: t.map.emptyTitle,
            mixed: t.map.zoneCount,
          });
  const action = HANDLE_ACTION[position];

  const listEmpty =
    !located || area.pending ? (
      <LoadingState />
    ) : walksFailed ? (
      <ErrorState error={search.error} onRetry={() => search.refetch()} />
    ) : area.placesFailed && !area.walksOn ? (
      <ErrorState error={area.placesQuery.error} onRetry={() => area.placesQuery.refetch()} />
    ) : area.walkWording ? (
      // No title of its own: the handle above already says « Aucune balade dans cette zone ».
      <EmptyState
        icon="paw"
        message={t.discover.emptyMessage}
        action={{ label: t.discover.emptyAction, onPress: createWalk }}
      />
    ) : (
      <EmptyState icon="map" message={t.map.emptyMessage} />
    );

  return (
    <View
      style={{ flex: 1 }}
      onLayout={(event) => setContainerHeight(Math.round(event.nativeEvent.layout.height))}
    >
      <WalksMap
        ref={map}
        initialRegion={startRegion}
        walks={walks}
        places={places}
        onRegionChange={onRegionChange}
        onOpenWalk={openWalk}
        onSelectWalk={selectWalk}
        selectedId={selectedWalkId}
        onSelectPlace={selectPlace}
        selectedPlaceId={selectedPlaceId}
        topInset={controlsHeight}
        bottomInset={coveredBottom}
        searching={searching}
        showsUserLocation={location.status === 'granted'}
      />
      {/* At the high position the list covers the map: the button gives way. */}
      <Animated.View
        testID="locate-anchor"
        pointerEvents={position === 2 ? 'none' : 'box-none'}
        accessibilityElementsHidden={position === 2}
        importantForAccessibility={position === 2 ? 'no-hide-descendants' : 'auto'}
        // The button (not its larger touch area) keeps the screen's margin.
        style={[
          { position: 'absolute', top: 0, right: spacing.lg - (minTouchSize - controlHeight) / 2 },
          locateStyle,
        ]}
      >
        <LocateButton location={location} map={map} hidden={position === 2} />
      </Animated.View>
      <BottomSheet
        ref={sheet}
        index={1}
        snapPoints={snapPoints}
        topInset={controlsHeight}
        animatedPosition={sheetTop}
        enableDynamicSizing={false}
        enablePanDownToClose={false}
        // Follow the target position as soon as a drag or a button starts the move.
        onAnimate={(from, to) => {
          if (to < 0) return;
          if (from >= 0 && to !== from) haptics.selection();
          setPosition(to as PanelPosition);
        }}
        onChange={(index) => {
          if (index < 0) return;
          setPosition(index as PanelPosition);
          // Low shows the top of the first card, whatever was scrolled before.
          if (index === 0) list.current?.scrollToOffset({ offset: 0, animated: false });
        }}
        handleComponent={null}
        // The panel itself is not one accessible element: its handle and cards are.
        accessible={false}
        backgroundComponent={PanelBackground}
        style={shadows.panel}
      >
        <View
          // The handle's real height (with its refresh button) sets the low position.
          onLayout={(event: LayoutChangeEvent) => {
            const height = Math.ceil(event.nativeEvent.layout.height);
            if (Math.abs(height - handleHeight) > 1) setHandleHeight(height);
          }}
          style={{ paddingTop: spacing.sm }}
        >
          <View
            pointerEvents="none"
            style={{
              alignSelf: 'center',
              width: GRABBER.width,
              height: GRABBER.height,
              borderRadius: radii.pill,
              backgroundColor: colors.border,
            }}
          />
          {/* One line: the count on the left, the panel's actions on the right. */}
          <View style={{ flexDirection: 'row', alignItems: 'center', paddingRight: spacing.xs }}>
            <Pressable
              testID="panel-handle"
              accessibilityRole="button"
              accessibilityLabel={`${count}. ${action}`}
              accessibilityHint={t.discover.panelA11yHint}
              accessibilityValue={{ min: 0, max: 2, now: position }}
              onPress={() => moveTo(NEXT_POSITION[position])}
              style={{
                flex: 1,
                flexDirection: 'row',
                alignItems: 'center',
                gap: spacing.sm,
                minHeight: minTouchSize,
                paddingLeft: spacing.lg,
              }}
            >
              {({ pressed }) => (
                <>
                  {/* Wraps with large text rather than being cut. */}
                  <Text variant="subheading" style={{ flex: 1 }}>
                    {count}
                  </Text>
                  <View
                    style={{
                      width: minTouchSize - spacing.lg,
                      height: minTouchSize - spacing.lg,
                      alignItems: 'center',
                      justifyContent: 'center',
                      borderRadius: radii.pill,
                      backgroundColor: pressed ? colors.border : colors.surfaceMuted,
                    }}
                  >
                    <Icon name={HANDLE_ICON[position]} color="textMuted" size={14} />
                  </View>
                </>
              )}
            </Pressable>
            {/* Beside the handle, not inside it: a button cannot nest in a button. */}
            <RefreshButton busy={area.fetching} onPress={() => void refresh()} />
          </View>
          {area.walksOn ? (
            <StaleNotice
              isRefetchError={search.isRefetchError}
              dataUpdatedAt={search.dataUpdatedAt}
              style={{ paddingHorizontal: spacing.lg, paddingBottom: spacing.xs }}
            />
          ) : null}
          {/* Without walks and with nothing to show, the list itself shows the error. */}
          {area.placesFailed && (area.walksOn || items.length > 0) ? (
            <PlacesErrorNotice
              onRetry={() => void area.placesQuery.refetch()}
              style={{ paddingHorizontal: spacing.lg, paddingBottom: spacing.xs }}
            />
          ) : null}
        </View>
        {/* No pull-to-refresh here: at the high position it captures the downward
            drag meant to lower the panel. The refresh button next to the handle, coming
            back to the tab, moving the map or a filter search again. */}
        <BottomSheetFlatList
          ref={list}
          testID="walks-panel-list"
          data={shown}
          extraData={selectedKey}
          keyExtractor={(item: MapItem) => item.key}
          contentContainerStyle={{
            paddingHorizontal: spacing.lg,
            paddingTop: spacing.xs,
            paddingBottom: spacing.xl,
            gap: spacing.md,
            flexGrow: 1,
          }}
          renderItem={({ item }: { item: MapItem }) =>
            item.type === 'walk' ? (
              item.key === selectedKey ? (
                // Touched on the map: its card, highlighted, with the button that opens it.
                <View style={{ gap: spacing.sm }}>
                  <WalkCard
                    walk={item.walk}
                    origin={location.coords}
                    selected
                    showKind={mixed}
                    onPress={() => openWalk(item.walk.id)}
                  />
                  <Button
                    variant="secondary"
                    label={t.map.openWalk}
                    accessibilityHint={item.walk.title}
                    onPress={() => openWalk(item.walk.id)}
                  />
                </View>
              ) : (
                <WalkCard
                  walk={item.walk}
                  origin={location.coords}
                  showKind={mixed}
                  onPress={() => openWalk(item.walk.id)}
                />
              )
            ) : (
              <PlaceCard
                place={item.place}
                origin={location.coords}
                selected={item.key === selectedKey}
                onOpen={() => openPlace(item.place)}
              />
            )
          }
          ListEmptyComponent={listEmpty}
        />
      </BottomSheet>
      <MapTopControls
        filters={filters}
        selection={selection}
        onSelectionChange={setSelection}
        onOpenFilters={() => setFiltersOpen(true)}
        filtersOpen={filtersOpen}
        onCreate={createWalk}
        notice={locationUnknown(location) ? t.discover.locationDenied : null}
        noticeAction={locationNoticeAction(location)}
        onHeightChange={setControlsHeight}
      />
      <FiltersSheet
        open={filtersOpen}
        onClose={() => setFiltersOpen(false)}
        filters={filters}
        onFiltersChange={setFilters}
        selection={selection}
        resultCount={!located || area.pending ? null : items.length}
      />
    </View>
  );
}

/**
 * The panel's background: the floating material at the low and middle
 * positions, where it sits over the map like the pills; it turns opaque on the
 * way to the high position, where it holds a long list (as iOS sheets do).
 * The fade is a layer inside the material: glass must keep its full opacity.
 * At rest the layer already veils the glass a little (`PANEL_VEIL`), so that
 * the panel leans towards the warm background rather than the green of the map.
 */
/** Opacity of the background layer over the panel's glass at the low and middle positions. */
const PANEL_VEIL = 0.5;

function PanelBackground({ style, animatedIndex }: BottomSheetBackgroundProps) {
  const { colors, radii } = useTheme();
  const corners = { borderTopLeftRadius: radii.lg, borderTopRightRadius: radii.lg };
  const opaqueStyle = useAnimatedStyle(() => ({
    opacity: interpolate(animatedIndex.value, [1, 2], [PANEL_VEIL, 1], Extrapolation.CLAMP),
  }));
  return (
    <Material style={[style, corners]}>
      <Animated.View
        style={[
          StyleSheet.absoluteFill,
          corners,
          { backgroundColor: colors.background },
          opaqueStyle,
        ]}
      />
    </Material>
  );
}

/** Discreet icon button of the panel header: spinner while the walks are being fetched. */
function RefreshButton({ busy, onPress }: { busy: boolean; onPress: () => void }) {
  const { colors, radii, minTouchSize } = useTheme();
  return (
    <Pressable
      testID="panel-refresh"
      accessibilityRole="button"
      accessibilityLabel={t.discover.refresh}
      accessibilityState={{ busy, disabled: busy }}
      disabled={busy}
      onPress={onPress}
      style={({ pressed }) => ({
        width: minTouchSize,
        height: minTouchSize,
        alignItems: 'center',
        justifyContent: 'center',
        borderRadius: radii.pill,
        backgroundColor: pressed ? colors.surfaceMuted : 'transparent',
      })}
    >
      {busy ? (
        <ActivityIndicator size="small" color={colors.primary} />
      ) : (
        <Icon name="refresh" color="primary" size={18} />
      )}
    </Pressable>
  );
}

function searchCountLabel(count: number): string {
  if (count === 0) return t.discover.emptyTitle;
  if (isSearchCapped(count)) return format(t.discover.zoneCountPartial, { count });
  return plural(t.discover.zoneCount, count);
}
