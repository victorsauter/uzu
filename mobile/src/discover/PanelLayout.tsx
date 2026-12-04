import BottomSheet, {
  BottomSheetFlatList,
  BottomSheetSectionList,
  BottomSheetTextInput,
  type BottomSheetBackgroundProps,
  type BottomSheetFlatListMethods,
} from '@gorhom/bottom-sheet';
import { useCallback, useMemo, useRef, useState } from 'react';
import {
  Keyboard,
  Platform,
  Pressable,
  StyleSheet,
  View,
  type LayoutChangeEvent,
  type ViewInstance,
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
  CREATE_GAP,
  EmptyState,
  ErrorState,
  Material,
  PlaceCard,
  SkeletonList,
  Text,
  WalkCard,
  WalksMap,
} from '@/components';
import { DEFAULT_CENTER, regionAround } from '@/lib/geo';
import { haptics } from '@/lib/haptics';
import type { UserLocation } from '@/lib/location';
import { format, t } from '@/strings';
import { useLargeText, useTheme } from '@/theme';

import { FiltersSheet } from './FiltersSheet';
import {
  MapSearchBar,
  MapSearchResults,
  useBackToClose,
  useKeyboardInset,
  type SearchInputComponent,
  type SearchListComponent,
} from './MapSearch';
import {
  LocateButton,
  locationNoticeAction,
  locationUnknown,
  mapCountCaption,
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
import { useMapSearch, type SearchRow } from './useMapSearch';

/** Panel positions: 0 low (handle and the top of the first card), 1 middle, 2 high. */
export type PanelPosition = 0 | 1 | 2;

/** What the grabber button does at each position: low → middle → high → low. */
const NEXT_POSITION: Record<PanelPosition, PanelPosition> = { 0: 1, 1: 2, 2: 0 };
const GRABBER_ACTION: Record<PanelPosition, string> = {
  0: t.discover.panelShowList,
  1: t.discover.panelExpand,
  2: t.discover.panelShowMap,
};

/** Size of the grabber at the top of the panel (as on iOS sheets). */
const GRABBER = { width: 36, height: 5 };

/**
 * The panel's three heights. Low is the pinned top itself (search field and
 * chips, with the band under them that keeps the raised « + » clear). Middle is half the visible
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
 * (ADR 0054, « Apple Maps » style): at its top the grabber, the search field
 * and the row of the « Filtres » pill and the chips, then the walks and places
 * of the visible area, nearest first. Under the chips, in the band that keeps
 * clear of the raised « + » of the tab bar, a discreet caption gives the count
 * (« 12 résultats »): no count row, no chevron and no refresh button, which
 * wasted about 48 pt (ADR 0060). Three positions: low shows the search field
 * and the chips with that caption, middle the list, high the list up under the
 * buttons. The grabber is the accessible button that moves the panel (low →
 * middle → high → low), so dragging is optional. The search refreshes by
 * itself (see the list below). Tapping a marker brings its card to the top of
 * the panel, highlighted, with its button.
 *
 * The search happens in place, in this same panel, over the live map (no
 * screen of its own). One tap on the field (a real text input) focuses it,
 * brings up the keyboard and raises the panel to its high position; the
 * position it had is remembered. While searching, the top of the panel keeps
 * only the grabber and the field with « Annuler », and the list gives way to
 * the search (`MapSearchResults`). The map and its searches keep running under
 * it. « Annuler » clears the text, lowers the keyboard and puts the panel back
 * where it was, on the list. Dragging the panel down (or scrolling the
 * results) lowers the keyboard but keeps the search; at the low position the
 * rows are hidden, and focusing the field raises the panel again. A category
 * lights its chip, a locality moves the map there: both close the search with
 * the panel at the middle. A professional or a person opens their page, the
 * search staying as it was for the way back. Tapping a marker closes it too.
 */
export function PanelLayout({
  location,
  filterState,
}: {
  location: UserLocation;
  filterState: DiscoverFilterState;
}) {
  const { colors, radii, spacing, shadows, minTouchSize, controlHeights } = useTheme();
  const insets = useSafeAreaInsets();
  const largeText = useLargeText();
  const { openWalk, createWalk, openPlace, openOrganization, openMember } = useDiscoverNavigation();
  const { filters, setFilters, selection, setSelection } = filterState;
  const [filtersOpen, setFiltersOpen] = useState(false);
  const map = useRef<MapView>(null);
  const sheet = useRef<BottomSheet>(null);
  const container = useRef<ViewInstance>(null);
  const list = useRef<BottomSheetFlatListMethods>(null);
  const [position, setPosition] = useState<PanelPosition>(1);
  /** `walk-…` or `place-…` (see `walkKey`, `placeKey`). */
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [pinnedHeight, setPinnedHeight] = useState(150);
  const [containerHeight, setContainerHeight] = useState(0);
  const [controlsHeight, setControlsHeight] = useState(0);
  // Top of the panel in the view, followed frame by frame (drag or snap).
  const sheetTop = useSharedValue(0);
  // The search is open in the panel; `restPosition` is where the panel was when it opened.
  const [searchOpen, setSearchOpen] = useState(false);
  const restPosition = useRef<PanelPosition>(1);
  const textSearch = useMapSearch({ open: searchOpen });
  const keyboardInset = useKeyboardInset(container);

  const located = location.status !== 'pending';
  const startRegion = useMemo(
    () => regionAround(location.coords ?? DEFAULT_CENTER),
    [location.coords],
  );
  const area = useMapAreaSearch({ located, startRegion, filters, selection, map });
  const { search, walks, places, searching, onRegionChange, onUserMove, centerOn } = area;

  const origin = location.coords ?? DEFAULT_CENTER;
  const items = useMemo(() => mapItems(walks, places, origin), [walks, places, origin]);
  // Walk cards say they are walks once other kinds share the list.
  const mixed = places.length > 0;

  // The low position follows the real height of the pinned top of the panel (grabber, search
  // field, chips, and the count band under them, clear of the raised « + »): larger text makes
  // it taller, and the chips and the caption wrap onto several lines. On a small screen with
  // large text, half the visible map would barely differ from the low position: the middle one
  // then shows at least one more card's worth. While searching, the pinned top is shorter (no
  // chips, no caption): its height at rest is kept, so the positions do not jump.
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

  /** The field took the focus: the search opens (or rises again) at the high position. */
  function openSearch() {
    if (!searchOpen) {
      restPosition.current = position;
      setSearchOpen(true);
    }
    if (position !== 2) moveTo(2);
  }

  /** Closes the search: no text, no keyboard, the list back in the panel. */
  function leaveSearch() {
    Keyboard.dismiss();
    textSearch.clear();
    setSearchOpen(false);
  }

  /** « Annuler »: the panel goes back where it was before the search. */
  function cancelSearch() {
    leaveSearch();
    moveTo(restPosition.current);
  }
  useBackToClose(searchOpen, cancelSearch);

  function chooseResult(row: SearchRow) {
    switch (row.kind) {
      case 'category':
        setSelection([row.category.family]);
        leaveSearch();
        moveTo(1);
        break;
      case 'locality':
        // The map goes there and the area searched follows.
        setSelectedKey(null);
        centerOn(regionAround(row.locality.point));
        leaveSearch();
        moveTo(1);
        break;
      case 'organization':
        Keyboard.dismiss();
        openOrganization(row.organization.id);
        break;
      case 'member':
        Keyboard.dismiss();
        openMember(row.member.id);
        break;
    }
  }

  function select(key: string | null) {
    setSelectedKey(key);
    if (!key) return;
    // A marker tapped while searching: the search closes and the marker's card shows.
    if (searchOpen) leaveSearch();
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
  // Nothing to show because a search failed: the list shows the error, the caption says nothing.
  const failed = items.length === 0 && (walksFailed || (area.placesFailed && !area.walksOn));
  const count = mapCountCaption({
    loading: !located || area.pending,
    failed,
    count: items.length,
    walkWording: area.walkWording,
  });
  const action = GRABBER_ACTION[position];

  const listEmpty =
    !located || area.pending ? (
      <SkeletonList shape="card" count={3} testID="discover-skeleton" />
    ) : walksFailed ? (
      <ErrorState error={search.error} onRetry={() => search.refetch()} />
    ) : area.placesFailed && !area.walksOn ? (
      <ErrorState error={area.placesQuery.error} onRetry={() => area.placesQuery.refetch()} />
    ) : area.walkWording ? (
      <EmptyState
        icon="paw"
        title={t.discover.emptyTitle}
        message={t.discover.emptyMessage}
        action={{ label: t.discover.emptyAction, onPress: createWalk }}
      />
    ) : (
      <EmptyState icon="map" title={t.map.emptyTitle} message={t.map.emptyMessage} />
    );

  return (
    <View
      ref={container}
      style={{ flex: 1 }}
      onLayout={(event) => setContainerHeight(Math.round(event.nativeEvent.layout.height))}
    >
      <WalksMap
        ref={map}
        initialRegion={startRegion}
        walks={walks}
        places={places}
        onRegionChange={onRegionChange}
        onUserMove={onUserMove}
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
          right: spacing.lg - (minTouchSize - controlHeights.md) / 2,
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
        // The keyboard comes with the search, at the high position: the panel goes there (and
        // stays: it is not lifted by the keyboard's height, the list pads its end instead), and
        // does not move when the keyboard goes. Dragging the panel lowers the keyboard.
        keyboardBehavior="extend"
        keyboardBlurBehavior="none"
        enableBlurKeyboardOnGesture
        // Follow the target position as soon as a drag or a button starts the move.
        onAnimate={(from, to) => {
          if (to < 0) return;
          if (from >= 0 && to !== from) haptics.selection();
          // Lowered while searching: the keyboard goes, the search and its text stay.
          if (searchOpen && from >= 0 && to < from) Keyboard.dismiss();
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
          // and the chips, and the count band under them, which keeps clear of the raised « + »
          // of the tab bar.
          onLayout={(event: LayoutChangeEvent) => {
            // While searching, the shorter block must not move the low position.
            if (searchOpen) return;
            const height = Math.ceil(event.nativeEvent.layout.height);
            if (Math.abs(height - pinnedHeight) > 1) setPinnedHeight(height);
          }}
          style={{
            paddingTop: spacing.sm,
            paddingHorizontal: spacing.lg,
            gap: spacing.sm,
          }}
        >
          {/* The accessible button that moves the panel (low → middle → high → low): its
              label is the action of the current position. Its touch area stretches sideways
              (above and below it would reach the search field). */}
          <Pressable
            testID="panel-grabber"
            accessibilityRole="button"
            accessibilityLabel={action}
            accessibilityHint={t.discover.panelA11yHint}
            accessibilityValue={{ min: 0, max: 2, now: position }}
            onPress={() => moveTo(NEXT_POSITION[position])}
            hitSlop={{ top: 8, bottom: 8, left: 80, right: 80 }}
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
            field={
              <MapSearchBar
                value={textSearch.text}
                onChangeText={textSearch.setText}
                open={searchOpen}
                onFocus={openSearch}
                onCancel={cancelSearch}
                // The sheet's own input tells the sheet the keyboard is for it.
                Input={BottomSheetTextInput as unknown as SearchInputComponent}
              />
            }
            controls={!searchOpen}
            wrap={largeText}
          />
          {/* The band that keeps clear of the raised « + » (it rises `CREATE_BUTTON_RAISE` above
              the bar), and holds the count: its height is what the empty band measured before
              (the negative margin takes back the gap above it), so the caption adds nothing.
              Left of the « + »: the left half of the panel less the gap the tab bar leaves
              for the button. Not while searching: the field and « Annuler » stand alone. */}
          {searchOpen ? null : (
            <View
              testID="panel-count-band"
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                minHeight: CREATE_BUTTON_RAISE + spacing.sm,
                marginTop: -spacing.sm,
              }}
            >
              <View style={{ flex: 1 }}>
                {/* Not a live region: it changes at each move of the map. */}
                <Text
                  testID="panel-count"
                  variant="caption"
                  color="textMuted"
                  numberOfLines={largeText ? 2 : 1}
                >
                  {count ?? ''}
                </Text>
              </View>
              <View style={{ width: CREATE_GAP }} />
              <View style={{ flex: 1 }} />
            </View>
          )}
        </View>
        {searchOpen ? (
          // The search replaces the list (which comes back as it was: its data lives on). At
          // the low position its rows are hidden: only the field shows.
          <MapSearchResults
            search={textSearch}
            onChoose={chooseResult}
            List={BottomSheetSectionList as unknown as SearchListComponent}
            keyboardInset={keyboardInset}
            hidden={position === 0}
          />
        ) : (
          <>
            <View>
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
            drag meant to lower the panel. The search refreshes by itself: when the map moves,
            when a filter changes, on coming back to the tab after 30 s, and every minute while
            the tab is shown (`MAP_AUTO_REFRESH_MS`, silent). The data changes under the list
            without moving it: nothing here resets the scroll offset. */}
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
              // At the top of the list, not centred in it: the list is as tall as the high
              // position, so its centre is off screen at the middle one, where the loading,
              // empty and error states (and « Réessayer ») must stay visible.
              ListEmptyComponent={<View testID="panel-list-state">{listEmpty}</View>}
              ListFooterComponent={
                // The search stopped at its maximum: the list is partial.
                area.walksOn && isSearchCapped(walks.length) ? (
                  <Text testID="panel-capped" variant="caption" color="textMuted">
                    {format(t.discover.zoneCountPartial, { count: walks.length })}
                  </Text>
                ) : undefined
              }
            />
          </>
        )}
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
