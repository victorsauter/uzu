import BottomSheet, {
  BottomSheetFlatList,
  type BottomSheetBackgroundProps,
  type BottomSheetFlatListMethods,
} from '@gorhom/bottom-sheet';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { isSearchCapped } from '@/api/walks';
import {
  Button,
  CREATE_BUTTON_RAISE,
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
import type { CenterRequest } from '@/lib/mapIntent';
import { haptics } from '@/lib/haptics';
import type { UserLocation } from '@/lib/location';
import { format, plural, t } from '@/strings';
import { useLargeText, useTheme } from '@/theme';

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
  SearchAndFilters,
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

/** Size of the grabber at the top of the panel (as on iOS sheets). */
const GRABBER = { width: 36, height: 5 };

/**
 * The panel's three heights. Low is the pinned top itself (search field and
 * chips, with their clearance for the raised « + »). Middle is half the visible
 * map, but never less than low plus one card's top (on a small screen with
 * large text, half the map would barely differ from low) and always leaving
 * some map above. High is the whole view (the sheet's own top inset stops it
 * under the buttons).
 */
export function panelSnapPoints({
  pinnedHeight,
  containerHeight,
  controlsHeight,
}: {
  pinnedHeight: number;
  containerHeight: number;
  controlsHeight: number;
}) {
  const low = pinnedHeight;
  const visible = containerHeight - controlsHeight;
  if (visible <= 0) {
    return { snapPoints: [low, '50%', '100%'], lowHeight: low, middleHeight: low + 140 };
  }
  const middle = Math.max(Math.min(Math.max(visible / 2, low + 140), visible - 80), low + 1);
  return { snapPoints: [low, middle, '100%'], lowHeight: low, middleHeight: middle };
}

/**
 * « Panneau » view (the default): the map fills the tab up to the top of the
 * screen with only two small round buttons floating over it, at the top right
 * (the Agenda and « Ma position »). Everything else lives in the bottom panel
 * (ADR 0054, « Apple Maps » style): at its top the search field and the row of
 * the « Filtres » pill and the chips, then the count with the panel's handle,
 * then the walks and places of the visible area, nearest first. Three
 * positions: low shows the search field and the chips (clear of the raised
 * « + » of the tab bar), middle the list, high the list up under the buttons.
 * The count line is a real button that moves the panel (low → middle → high →
 * low), so dragging is optional. Tapping a marker brings its card to the top
 * of the panel, highlighted, with its button. `centerRequest` (a locality
 * chosen in the search) moves the map there.
 */
export function PanelLayout({
  location,
  filterState,
  centerRequest,
  onCenterHandled,
}: {
  location: UserLocation;
  filterState: DiscoverFilterState;
  centerRequest?: CenterRequest | null;
  /** Tells the tab the request was applied, so a later change of view does not replay it. */
  onCenterHandled?: () => void;
}) {
  const { colors, radii, spacing, shadows, minTouchSize, controlHeight } = useTheme();
  const insets = useSafeAreaInsets();
  const largeText = useLargeText();
  const { openWalk, createWalk, openPlace, openSearch } = useDiscoverNavigation();
  const { filters, setFilters, selection, setSelection } = filterState;
  const [filtersOpen, setFiltersOpen] = useState(false);
  const map = useRef<MapView>(null);
  const sheet = useRef<BottomSheet>(null);
  const list = useRef<BottomSheetFlatListMethods>(null);
  const [position, setPosition] = useState<PanelPosition>(1);
  /** `walk-…` or `place-…` (see `walkKey`, `placeKey`). */
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [pinnedHeight, setPinnedHeight] = useState(150);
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
  const { search, walks, places, searching, refresh, onRegionChange, centerOn } = area;

  // A locality chosen in the search: the map goes there and the area searched follows.
  const handledCenter = useRef<number | null>(null);
  useEffect(() => {
    if (!centerRequest || handledCenter.current === centerRequest.id) return;
    handledCenter.current = centerRequest.id;
    setSelectedKey(null);
    centerOn(regionAround(centerRequest.point));
    onCenterHandled?.();
  }, [centerRequest, centerOn, onCenterHandled]);
  const origin = location.coords ?? DEFAULT_CENTER;
  const items = useMemo(() => mapItems(walks, places, origin), [walks, places, origin]);
  // Walk cards say they are walks once other kinds share the list.
  const mixed = places.length > 0;

  // The low position follows the real height of the pinned top of the panel (grabber, search
  // field, chips, and the room under them for the raised « + »): larger text makes it taller,
  // and the chips wrap onto several lines. On a small screen with large text, half the visible
  // map would barely differ from the low position: the middle one then shows at least one
  // more card's worth.
  const { snapPoints, lowHeight, middleHeight } = useMemo(
    () => panelSnapPoints({ pinnedHeight, containerHeight, controlsHeight }),
    [pinnedHeight, containerHeight, controlsHeight],
  );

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
      {/* Under the Agenda button, top right. At the high position the list covers the map:
          the button gives way. */}
      <View
        testID="locate-anchor"
        pointerEvents={position === 2 ? 'none' : 'box-none'}
        accessibilityElementsHidden={position === 2}
        importantForAccessibility={position === 2 ? 'no-hide-descendants' : 'auto'}
        // The button (not its larger touch area) keeps the screen's margin.
        style={{
          position: 'absolute',
          top: insets.top + minTouchSize,
          right: spacing.lg - (minTouchSize - controlHeight) / 2,
        }}
      >
        <LocateButton location={location} map={map} hidden={position === 2} />
      </View>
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
          testID="panel-pinned"
          // The real height of this block sets the low position: it shows the search field
          // and the chips, and leaves room under them for the raised « + » of the tab bar.
          onLayout={(event: LayoutChangeEvent) => {
            const height = Math.ceil(event.nativeEvent.layout.height);
            if (Math.abs(height - pinnedHeight) > 1) setPinnedHeight(height);
          }}
          style={{
            paddingTop: spacing.sm,
            paddingHorizontal: spacing.lg,
            paddingBottom: CREATE_BUTTON_RAISE + spacing.sm,
            gap: spacing.sm,
          }}
        >
          {/* A tap on the grabber moves the panel too (the count line below is its
              accessible button, so this one stays out of the accessibility tree). */}
          <Pressable
            testID="panel-grabber"
            accessible={false}
            onPress={() => moveTo(NEXT_POSITION[position])}
            hitSlop={{ top: 8, bottom: 8, left: 48, right: 48 }}
            style={{
              alignSelf: 'center',
              width: GRABBER.width,
              height: GRABBER.height,
              borderRadius: radii.pill,
              backgroundColor: colors.border,
            }}
          />
          <SearchAndFilters
            filters={filters}
            selection={selection}
            onSelectionChange={setSelection}
            onOpenFilters={() => setFiltersOpen(true)}
            filtersOpen={filtersOpen}
            onOpenSearch={openSearch}
            wrap={largeText}
          />
        </View>
        <View>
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
