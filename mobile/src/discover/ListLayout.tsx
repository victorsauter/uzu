import { useMemo, useRef, useState } from 'react';
import { RefreshControl, StyleSheet, View } from 'react-native';
import type MapView from 'react-native-maps';
import Animated, {
  Extrapolation,
  interpolate,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useSharedValue,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { placeParamsAround } from '@/api/places';
import type { PlaceResponse, WalkSearchResult } from '@/api/types';
import { isSearchCapped, searchParamsAround } from '@/api/walks';
import {
  Button,
  EmptyState,
  ErrorState,
  Material,
  PlaceCard,
  SkeletonList,
  Text,
  useTabBarInset,
  WalkCard,
  WalksMap,
} from '@/components';
import { DEFAULT_CENTER, regionAround, regionForRadius, type MapRegion } from '@/lib/geo';
import { haptics } from '@/lib/haptics';
import type { UserLocation } from '@/lib/location';
import { placeKindsFor, showsWalks, type MapSelection } from '@/lib/mapKinds';
import { format, plural, t } from '@/strings';
import { useLargeText, useTheme } from '@/theme';

import { FiltersSheet } from './FiltersSheet';
import { MapSearchBar, SearchSurface } from './MapSearch';
import {
  DiscoverHeader,
  FLOATING_BUTTON_HEIGHT,
  FloatingButton,
  LocateButton,
  locationNoticeAction,
  locationUnknown,
  mapItems,
  MapNotice,
  placeFiltersFor,
  PlacesErrorNotice,
  SearchAndFilters,
  StaleNotice,
  useDiscoverNavigation,
  useMapAreaSearch,
  useMapContent,
  type DiscoverFilterState,
  type FiltersUpdate,
  type MapItem,
} from './shared';

/**
 * « Liste » view (list first, map on demand): the walks and places of the
 * chosen kinds within a radius of the user (or of the default centre), nearest
 * first, each with its glyph, over the whole screen. A floating « Carte »
 * button opens a full-screen map with the same filters, where the search
 * follows the visible area and a tapped marker shows its card. The list stays
 * mounted under the map, so its scroll position survives. The search field
 * and the row of the « Filtres » pill and the chips are at the top of the
 * list's header.
 *
 * The search happens in place (no screen of its own): one tap on the field (a
 * real text input) opens the `SearchSurface` over the list, its field pinned
 * at the top and focused, the keyboard up. The list stays mounted under it:
 * « Annuler » gives it back exactly where it was. A category lights its chip
 * and closes the search; a locality closes it and opens the full-screen map
 * there (the list itself stays around the user). A professional or a person
 * opens their page, the search staying as it was for the way back.
 */
export function ListLayout({
  location,
  filterState,
}: {
  location: UserLocation;
  filterState: DiscoverFilterState;
}) {
  const { colors, spacing } = useTheme();
  const insets = useSafeAreaInsets();
  const tabBarInset = useTabBarInset();
  const { openWalk, createWalk, openPlace } = useDiscoverNavigation();
  const { filters, setFilters, radiusKm, setRadiusKm, selection, setSelection } = filterState;
  const [mapOpen, setMapOpen] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(false);
  // The « Carte » button grows with the text size: the list keeps clear of its real height.
  const [mapButtonHeight, setMapButtonHeight] = useState(FLOATING_BUTTON_HEIGHT);
  // Last area seen on the map: reopening the map shows it again.
  const [mapArea, setMapArea] = useState<MapRegion | null>(null);
  // The search is open over the list.
  const [searchOpen, setSearchOpen] = useState(false);
  const listHidden = mapOpen || searchOpen;

  const located = location.status !== 'pending';
  const center = location.coords ?? DEFAULT_CENTER;
  const walkParams = useMemo(
    () => (located && showsWalks(selection) ? searchParamsAround(center, radiusKm, filters) : null),
    [located, center, radiusKm, filters, selection],
  );
  const placeParams = useMemo(() => {
    const kinds = placeKindsFor(selection);
    return located && kinds !== null
      ? { ...placeParamsAround(center, radiusKm, kinds), ...placeFiltersFor(filters) }
      : null;
  }, [located, center, radiusKm, selection, filters]);
  const content = useMapContent({ walkParams, placeParams, selection });
  const { search, walks, places, refreshing, refresh } = content;
  const items = useMemo(() => mapItems(walks, places, center), [walks, places, center]);
  const mixed = places.length > 0;
  const walksFailed = content.walksOn && search.isError;
  // The status bar gets its material only once the list scrolls under it, as on iOS.
  const scrollY = useSharedValue(0);
  const onScroll = useAnimatedScrollHandler((event) => {
    scrollY.value = event.contentOffset.y;
  });
  const statusBarStyle = useAnimatedStyle(() => ({
    opacity: interpolate(scrollY.value, [0, spacing.lg], [0, 1], Extrapolation.CLAMP),
  }));

  const listEmpty =
    !located || content.pending ? (
      <SkeletonList shape="card" count={3} testID="discover-skeleton" />
    ) : walksFailed ? (
      <ErrorState error={search.error} onRetry={() => search.refetch()} />
    ) : content.placesFailed && !content.walksOn ? (
      <ErrorState error={content.placesQuery.error} onRetry={() => content.placesQuery.refetch()} />
    ) : content.walkWording ? (
      <EmptyState
        icon="paw"
        title={t.discover.listEmptyTitle}
        message={t.discover.listEmptyMessage}
        action={{ label: t.discover.emptyAction, onPress: createWalk }}
      />
    ) : (
      <EmptyState icon="map" title={t.map.listEmptyTitle} message={t.map.listEmptyMessage} />
    );

  return (
    <View style={{ flex: 1 }}>
      <View
        style={{ flex: 1 }}
        accessibilityElementsHidden={listHidden}
        importantForAccessibility={listHidden ? 'no-hide-descendants' : 'auto'}
      >
        <Animated.FlatList
          testID="walks-list"
          onScroll={onScroll}
          scrollEventThrottle={16}
          style={{ flex: 1 }}
          data={items}
          keyExtractor={(item) => item.key}
          // The list scrolls under the status bar, which keeps a translucent strip.
          contentContainerStyle={{
            padding: spacing.lg,
            paddingTop: insets.top + spacing.sm,
            // Room for the floating « Carte » button and the tab bar below the last card.
            paddingBottom: mapButtonHeight + spacing.lg * 2 + tabBarInset,
            gap: spacing.md,
            flexGrow: 1,
          }}
          scrollIndicatorInsets={{ top: insets.top, bottom: tabBarInset }}
          ListHeaderComponent={
            <View style={{ gap: spacing.sm }}>
              <DiscoverHeader
                filters={filters}
                selection={selection}
                onSelectionChange={setSelection}
                onOpenFilters={() => setFiltersOpen(true)}
                filtersOpen={filtersOpen}
                field={
                  // At rest: its focus opens the search, whose own field takes over.
                  <MapSearchBar
                    value=""
                    onChangeText={() => undefined}
                    open={false}
                    onFocus={() => setSearchOpen(true)}
                    onCancel={() => undefined}
                  />
                }
                radius={{ value: radiusKm, onChange: setRadiusKm }}
                notice={locationUnknown(location) ? t.discover.listLocationDenied : null}
                noticeAction={locationNoticeAction(location)}
              />
              {content.walksOn ? (
                <StaleNotice
                  isRefetchError={search.isRefetchError}
                  dataUpdatedAt={search.dataUpdatedAt}
                />
              ) : null}
              {/* Without walks and with nothing to show, the list itself shows the error. */}
              {content.placesFailed && (content.walksOn || items.length > 0) ? (
                <PlacesErrorNotice onRetry={() => void content.placesQuery.refetch()} />
              ) : null}
              {items.length > 0 ? (
                <Text variant="caption" color="textMuted">
                  {!content.walkWording
                    ? plural(t.map.resultCount, items.length)
                    : isSearchCapped(items.length)
                      ? format(t.discover.resultCountPartial, { count: items.length })
                      : plural(t.discover.resultCount, items.length)}
                </Text>
              ) : null}
            </View>
          }
          renderItem={({ item }: { item: MapItem }) =>
            item.type === 'walk' ? (
              <WalkCard
                walk={item.walk}
                origin={location.coords}
                showKind={mixed}
                onPress={() => openWalk(item.walk.id)}
              />
            ) : (
              <PlaceCard
                place={item.place}
                origin={location.coords}
                onOpen={() => openPlace(item.place)}
              />
            )
          }
          ListEmptyComponent={listEmpty}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={refresh}
              tintColor={colors.primary}
              colors={[colors.primary]}
              progressViewOffset={insets.top}
            />
          }
        />
        <Animated.View
          pointerEvents="none"
          style={[
            { position: 'absolute', top: 0, left: 0, right: 0, height: insets.top },
            statusBarStyle,
          ]}
        >
          <Material variant="bar" style={{ flex: 1 }} />
        </Animated.View>
        <View
          testID="map-button-anchor"
          pointerEvents="box-none"
          onLayout={(event) => setMapButtonHeight(Math.ceil(event.nativeEvent.layout.height))}
          // Above the floating tab bar.
          style={{ position: 'absolute', left: 0, right: 0, bottom: spacing.lg + tabBarInset }}
        >
          <FloatingButton
            label={t.discover.showMap}
            accessibilityLabel={t.discover.showMapA11y}
            icon="map"
            onPress={() => setMapOpen(true)}
          />
        </View>
      </View>
      {searchOpen && !mapOpen ? (
        <SearchSurface
          onClose={() => setSearchOpen(false)}
          onChooseCategory={(family) => {
            setSelection([family]);
            setSearchOpen(false);
          }}
          onChooseLocality={(point) => {
            setSearchOpen(false);
            setMapArea(regionAround(point));
            setMapOpen(true);
          }}
        />
      ) : null}
      <FiltersSheet
        open={filtersOpen}
        onClose={() => setFiltersOpen(false)}
        filters={filters}
        onFiltersChange={setFilters}
        selection={selection}
        resultCount={!located || content.pending ? null : items.length}
      />
      {mapOpen ? (
        <FullScreenMap
          location={location}
          filters={filters}
          onFiltersChange={setFilters}
          selection={selection}
          onSelectionChange={setSelection}
          startRegion={mapArea ?? regionForRadius(center, radiusKm)}
          onAreaChange={setMapArea}
          onClose={() => setMapOpen(false)}
          onOpenWalk={openWalk}
          onOpenPlace={openPlace}
        />
      ) : null}
    </View>
  );
}

/**
 * The full-screen map of the « Liste » view, up to the top of the screen, with
 * the same search field and chips as the list, at the bottom of the map above
 * the « Liste » button (nothing sits at the top; no distance: the search
 * follows the visible area). Its last area is reported to the parent. One tap
 * on the field opens the search over the map, sliding up from the bottom (a
 * `SearchSurface`): a category lights its chip and a locality moves this map
 * there, both closing the search and leaving the map shown.
 */
function FullScreenMap({
  location,
  filters,
  onFiltersChange,
  selection,
  onSelectionChange,
  startRegion,
  onAreaChange,
  onClose,
  onOpenWalk,
  onOpenPlace,
}: {
  location: UserLocation;
  filters: DiscoverFilterState['filters'];
  onFiltersChange: FiltersUpdate;
  selection: MapSelection;
  onSelectionChange: (selection: MapSelection) => void;
  startRegion: MapRegion;
  onAreaChange: (region: MapRegion) => void;
  onClose: () => void;
  onOpenWalk: (id: string) => void;
  onOpenPlace: (place: PlaceResponse) => void;
}) {
  const { colors, radii, spacing, minTouchSize, controlHeights } = useTheme();
  const insets = useSafeAreaInsets();
  const tabBarInset = useTabBarInset();
  const largeText = useLargeText();
  const map = useRef<MapView>(null);
  const located = location.status !== 'pending';
  // Fixed for this opening: the map must not jump when the reported area comes back as a prop.
  const [initialRegion] = useState(startRegion);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const area = useMapAreaSearch({
    located,
    startRegion: initialRegion,
    filters,
    selection,
    map,
  });
  const { search, walks, places, searching, onRegionChange, onUserMove } = area;
  const [selected, setSelected] = useState<WalkSearchResult | null>(null);
  const [selectedPlace, setSelectedPlace] = useState<PlaceResponse | null>(null);
  const count = walks.length + places.length;

  const notice =
    area.walksOn && search.isError ? (
      <MapNotice
        message={search.error.message}
        action={{ label: t.common.retry, onPress: () => search.refetch() }}
      />
    ) : selected || selectedPlace ? null : !area.pending && !searching && count === 0 ? (
      <MapNotice message={area.walkWording ? t.discover.mapEmpty : t.map.mapEmpty} />
    ) : count > 0 ? (
      <MapNotice message={area.walkWording ? t.discover.mapHint : t.map.mapHint} />
    ) : null;

  return (
    <View style={[StyleSheet.absoluteFill, { backgroundColor: colors.background }]}>
      <View
        style={StyleSheet.absoluteFill}
        pointerEvents="box-none"
        accessibilityElementsHidden={searchOpen}
        importantForAccessibility={searchOpen ? 'no-hide-descendants' : 'auto'}
      >
        <WalksMap
          ref={map}
          initialRegion={initialRegion}
          walks={walks}
          places={places}
          onRegionChange={(region) => {
            onRegionChange(region);
            onAreaChange(region);
          }}
          onUserMove={onUserMove}
          onOpenWalk={onOpenWalk}
          onSelectWalk={(id) => {
            if (id) {
              haptics.selection();
              setSelectedPlace(null);
            }
            setSelected(id ? (walks.find((w) => w.id === id) ?? null) : null);
          }}
          selectedId={selected?.id}
          onSelectPlace={(id) => {
            if (id) {
              haptics.selection();
              setSelected(null);
            }
            setSelectedPlace(id ? (places.find((p) => p.id === id) ?? null) : null);
          }}
          selectedPlaceId={selectedPlace?.id}
          searching={searching}
          topInset={insets.top}
          showsUserLocation={location.status === 'granted'}
        />
        <View
          pointerEvents="box-none"
          style={{
            position: 'absolute',
            left: spacing.lg,
            right: spacing.lg,
            // Above the floating tab bar.
            bottom: spacing.lg + tabBarInset,
            gap: spacing.md,
          }}
        >
          <LocateButton
            location={location}
            map={map}
            // The button (not its larger touch area) keeps the screen's margin.
            style={{ alignSelf: 'flex-end', marginRight: -(minTouchSize - controlHeights.md) / 2 }}
          />
          {/* A failed `GET /places` leaves the walks usable: said apart, with a retry. */}
          {area.placesFailed ? (
            <View testID="map-places-error">
              <MapNotice
                message={t.map.placesError}
                action={{ label: t.common.retry, onPress: () => area.placesQuery.refetch() }}
              />
            </View>
          ) : null}
          {notice}
          {selected ? (
            <View>
              <Material
                testID="selected-walk"
                style={{ gap: spacing.xs, padding: spacing.sm, borderRadius: radii.lg }}
              >
                <View
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: spacing.sm,
                    minHeight: minTouchSize,
                    paddingLeft: spacing.sm,
                  }}
                >
                  <Text variant="caption" color="textMuted" style={{ flexShrink: 1 }}>
                    {t.discover.openWalkHint}
                  </Text>
                  <Button
                    variant="tonal"
                    label={t.discover.closeWalk}
                    accessibilityLabel={t.discover.closeWalkA11y}
                    onPress={() => setSelected(null)}
                  />
                </View>
                <WalkCard
                  compact
                  walk={selected}
                  origin={location.coords}
                  onPress={() => onOpenWalk(selected.id)}
                />
                <Button
                  variant="tonal"
                  label={t.map.openWalk}
                  accessibilityHint={selected.title}
                  onPress={() => onOpenWalk(selected.id)}
                />
              </Material>
            </View>
          ) : null}
          {selectedPlace ? (
            <View>
              <Material
                testID="selected-place"
                style={{ gap: spacing.xs, padding: spacing.sm, borderRadius: radii.lg }}
              >
                <View style={{ alignItems: 'flex-end' }}>
                  <Button
                    variant="tonal"
                    label={t.map.close}
                    accessibilityLabel={t.map.closeA11y}
                    onPress={() => setSelectedPlace(null)}
                  />
                </View>
                <PlaceCard
                  place={selectedPlace}
                  origin={location.coords}
                  onOpen={() => onOpenPlace(selectedPlace)}
                />
              </Material>
            </View>
          ) : null}
          <SearchAndFilters
            filters={filters}
            selection={selection}
            onSelectionChange={onSelectionChange}
            onOpenFilters={() => setFiltersOpen(true)}
            filtersOpen={filtersOpen}
            field={
              // At rest: its focus opens the search, whose own field takes over.
              <MapSearchBar
                value=""
                onChangeText={() => undefined}
                open={false}
                onFocus={() => setSearchOpen(true)}
                onCancel={() => undefined}
              />
            }
            wrap={largeText}
          />
          <FloatingButton
            label={t.discover.showList}
            accessibilityLabel={t.discover.showListA11y}
            icon="list"
            onPress={onClose}
          />
        </View>
      </View>
      {searchOpen ? (
        <SearchSurface
          slide
          onClose={() => setSearchOpen(false)}
          onChooseCategory={(family) => {
            onSelectionChange([family]);
            setSearchOpen(false);
          }}
          onChooseLocality={(point) => {
            setSearchOpen(false);
            setSelected(null);
            setSelectedPlace(null);
            area.centerOn(regionAround(point));
          }}
        />
      ) : null}
      <FiltersSheet
        open={filtersOpen}
        onClose={() => setFiltersOpen(false)}
        filters={filters}
        onFiltersChange={onFiltersChange}
        selection={selection}
        resultCount={!located || area.pending ? null : count}
      />
    </View>
  );
}
