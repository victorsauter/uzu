import { useIsFocused } from 'expo-router';
import { useEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from 'react';
import { ActivityIndicator, ScrollView, View, type TextStyle, type ViewStyle } from 'react-native';
import type MapView from 'react-native-maps';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { placeParamsFor, usePlaces, type PlaceSearchParams } from '@/api/places';
import type { GeoPoint, PlaceResponse, WalkSearchResult } from '@/api/types';
import {
  DEFAULT_SEARCH_RADIUS_KM,
  defaultWalkFilters,
  isSearchCapped,
  MAP_AUTO_REFRESH_MS,
  SEARCH_RADII_KM,
  searchParamsFor,
  useWalkSearch,
  type SearchRefreshOptions,
  type SearchRadiusKm,
  type WalkFilters,
  type WalkSearchParams,
} from '@/api/walks';
import {
  Button,
  AgendaButton,
  Banner,
  FiltersPill,
  Icon,
  IconButton,
  useIconButtonMetrics,
  MapFilterChips,
  Material,
  MenuPill,
  PressableScale,
  Text,
  type IconName,
} from '@/components';
import { formatTime } from '@/lib/dates';
import { distanceMeters, regionAround, type MapRegion } from '@/lib/geo';
import { useDebouncedValue, useDelayedFlag, useRefetchOnFocusIfStale } from '@/lib/hooks';
import { openAppSettings } from '@/lib/linking';
import { markLaunch } from '@/lib/perf';
import { useGuardedRouter } from '@/lib/navigation';
import type { UserLocation } from '@/lib/location';
import {
  DEFAULT_MAP_SELECTION,
  placeKindsFor,
  placeRoute,
  placesShown,
  showsWalks,
  type MapSelection,
} from '@/lib/mapKinds';
import { currentTouchTarget } from '@/lib/touchTarget';
import { format, plural, t } from '@/strings';
import { useLargeText, useTheme } from '@/theme';

import { activeFilterCount } from './filterSections';

/**
 * Pieces shared by the two views of the « Carte » tab: filters, header, the
 * search that follows a map (walks and the other places), refresh, navigation
 * and the floating buttons.
 */

export const SEARCH_DEBOUNCE_MS = 400;
export const LOADING_DELAY_MS = 300;

const radiusOptions = SEARCH_RADII_KM.map((km) => ({
  value: String(km) as `${SearchRadiusKm}`,
  label: format(t.discover.radiusOption, { km }),
}));

export function useDiscoverNavigation() {
  const router = useGuardedRouter();
  return {
    openWalk: (id: string) => router.push({ pathname: '/walks/[id]', params: { id } }),
    createWalk: () => router.push('/walks/new'),
    /** A professional found by the map search: its organisation's page. */
    openOrganization: (id: string) =>
      router.push({ pathname: '/organizations/[id]', params: { id } }),
    /** A person found by the map search: their public profile. */
    openMember: (id: string) => router.push({ pathname: '/users/[id]', params: { id } }),
    /** The person's profile (carer), the showcase page or the request. */
    openPlace: (place: PlaceResponse) => {
      const route = placeRoute(place);
      if (route) router.push(route);
    },
  };
}

export type FiltersUpdate = (update: (current: WalkFilters) => WalkFilters) => void;

/**
 * The filters of the tab, shared by its two views: owned by the tab's screen,
 * which stays mounted for the whole session, so switching between « Panneau »
 * and « Liste » in the profile keeps them. The radius only applies to « Liste ».
 */
export interface DiscoverFilterState {
  filters: WalkFilters;
  setFilters: FiltersUpdate;
  radiusKm: SearchRadiusKm;
  setRadiusKm: (km: SearchRadiusKm) => void;
  /** What the map shows: « Tout » by default, or the families of the lit chips. */
  selection: MapSelection;
  setSelection: (selection: MapSelection) => void;
}

export function useDiscoverFilterState(): DiscoverFilterState {
  const [filters, setFilters] = useState<WalkFilters>(defaultWalkFilters);
  const [radiusKm, setRadiusKm] = useState<SearchRadiusKm>(DEFAULT_SEARCH_RADIUS_KM);
  const [selection, setSelection] = useState<MapSelection>(DEFAULT_MAP_SELECTION);
  return { filters, setFilters, radiusKm, setRadiusKm, selection, setSelection };
}

export interface FilterBarProps {
  /** The radius pill, only for the « Liste » view (a map follows its visible area). */
  radius?: { value: SearchRadiusKm; onChange: (km: SearchRadiusKm) => void };
  /** Overrides of the row (by default it bleeds to the screen's edges from a margin). */
  style?: ViewStyle;
  contentContainerStyle?: ViewStyle;
  /**
   * The pills go to the next line instead of scrolling sideways. For the list
   * header with large text: a row cut at the screen's edge hid the last pill,
   * and nothing said it could scroll.
   */
  wrap?: boolean;
}

/**
 * The distance pill of the « Liste » view, opening its menu under itself; it
 * shows its value and is filled when it differs from the default. Nothing when
 * there is no radius (a map follows its visible area). The other filters (dog
 * size, period) are in the « Filtres » sheet, reached from the pill of the
 * chips' row. With large text the row scrolls sideways, unless it wraps (`wrap`).
 */
export function FilterBar({ radius, style, contentContainerStyle, wrap = false }: FilterBarProps) {
  const { spacing } = useTheme();
  if (!radius) return null;
  const pills = (
    <MenuPill
      testID="filter-radius"
      label={t.discover.radius}
      text={format(t.discover.radiusOption, { km: radius.value })}
      options={radiusOptions}
      value={String(radius.value) as `${SearchRadiusKm}`}
      active={radius.value !== DEFAULT_SEARCH_RADIUS_KM}
      onChange={(km) => radius.onChange(Number(km) as SearchRadiusKm)}
    />
  );
  if (wrap) {
    return (
      <View
        testID="filter-bar"
        style={[
          { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
          style,
          contentContainerStyle,
        ]}
      >
        {pills}
      </View>
    );
  }
  return (
    <ScrollView
      testID="filter-bar"
      horizontal
      showsHorizontalScrollIndicator={false}
      // The pills start at the screen's margin and scroll to its edges. Not clipped:
      // the glass's light and shadow spill past each pill, and a clipped scroll
      // view would draw them as a rectangle.
      style={[{ marginHorizontal: -spacing.lg, flexGrow: 0, overflow: 'visible' }, style]}
      contentContainerStyle={[
        { paddingHorizontal: spacing.lg, gap: spacing.sm },
        contentContainerStyle,
      ]}
    >
      {pills}
    </ScrollView>
  );
}

export interface SearchAndFiltersProps {
  filters: WalkFilters;
  selection: MapSelection;
  onSelectionChange: (selection: MapSelection) => void;
  /** Opens the « Filtres » sheet (the pill at the start of the chips' row). */
  onOpenFilters: () => void;
  /** The sheet is open. */
  filtersOpen?: boolean;
  /** The search field (`MapSearchBar`): the layout owns it, as it owns the search. */
  field: ReactNode;
  /**
   * The row of the « Filtres » pill and the chips is shown (by default). The panel hides
   * it while its search is open: only the field and « Annuler » stay at its top.
   */
  controls?: boolean;
  /** The chips go to the next line (large text) instead of scrolling sideways. */
  wrap?: boolean;
  /**
   * The row is on the results panel of the map (not on the screen's background): its fade runs
   * into the panel's colour, and its 36 high chips sit 12 under the field and above what follows.
   */
  onPanel?: boolean;
  style?: ViewStyle;
}

/**
 * The search field with, under it, the one row of controls: the « Filtres »
 * pill, then the chips of what the map shows. The top of every layout of the
 * « Carte » tab (the panel's header, the list's header, the list's full-screen
 * map): the same two things in the same order, whatever chip is lit. The field
 * keeps its place in the tree whether the row shows or not, so hiding the row
 * never takes the focus (and the keyboard) away from it.
 */
export function SearchAndFilters({
  filters,
  selection,
  onSelectionChange,
  onOpenFilters,
  filtersOpen,
  field,
  controls = true,
  wrap = false,
  onPanel = false,
  style,
}: SearchAndFiltersProps) {
  const { spacing } = useTheme();
  return (
    <View testID="search-and-filters" style={[{ gap: spacing.sm }, style]}>
      {field}
      {controls ? (
        <MapFilterChips
          value={selection}
          onChange={onSelectionChange}
          wrap={wrap}
          fadeColor={onPanel ? 'panel' : undefined}
          // The row is 44 high so that its chips keep their touch area inside the scroll view; on
          // the panel the margin brings its layout back to the 36 of the chips.
          style={onPanel && !wrap ? { marginVertical: -spacing.xs } : undefined}
          contentContainerStyle={wrap ? undefined : { paddingVertical: spacing.xs }}
          leading={
            <FiltersPill
              count={activeFilterCount(filters)}
              onPress={onOpenFilters}
              expanded={filtersOpen}
            />
          }
        />
      ) : null}
    </View>
  );
}

export interface DiscoverHeaderProps extends FilterBarProps, SearchAndFiltersProps {
  /** Sentence under the filters (position unknown). */
  notice?: string | null;
  /** Button after the sentence: « Ouvrir les réglages » when the location was refused. */
  noticeAction?: { label: string; onPress: () => void };
}

/**
 * Header of the « Liste » view, over the list: title with the Agenda button,
 * the search field, the one row of controls (the « Filtres » pill, then the
 * chips of what the map shows) and, under it, the distance pill.
 */
export function DiscoverHeader({
  filters,
  radius,
  selection,
  onSelectionChange,
  onOpenFilters,
  filtersOpen,
  field,
  notice,
  noticeAction,
  style,
}: DiscoverHeaderProps) {
  const { spacing } = useTheme();
  const largeText = useLargeText();
  return (
    <View style={[{ gap: spacing.xs }, style]}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <Text variant="display" accessibilityRole="header">
          {t.discover.title}
        </Text>
        <AgendaButton variant="floating" />
      </View>
      <SearchAndFilters
        filters={filters}
        selection={selection}
        onSelectionChange={onSelectionChange}
        onOpenFilters={onOpenFilters}
        filtersOpen={filtersOpen}
        field={field}
        wrap={largeText}
      />
      <FilterBar radius={radius} wrap={largeText} />
      {notice ? <Banner tone="warning" message={notice} action={noticeAction} /> : null}
    </View>
  );
}

/**
 * What floats over the top of the panel view's map: only the small round
 * Agenda button at the right and, under it, a notice when the position is
 * unknown. No chips and no search: they live in the panel (ADR 0054). The title
 * stays, hidden, for screen readers (the tab bar already shows it). Reports its
 * height so the panel, at its high position, keeps clear of it.
 */
export function MapTopControls({
  notice,
  noticeAction,
  onHeightChange,
}: {
  notice?: string | null;
  noticeAction?: { label: string; onPress: () => void };
  onHeightChange: (height: number) => void;
}) {
  const { spacing } = useTheme();
  const { drawn, box } = useIconButtonMetrics('map');
  const insets = useSafeAreaInsets();
  return (
    <View
      testID="map-top-controls"
      pointerEvents="box-none"
      onLayout={(event) => onHeightChange(Math.round(event.nativeEvent.layout.height))}
      style={{
        position: 'absolute',
        top: 0,
        left: 0,
        right: 0,
        // The mock-up puts the first button 12 under the status bar.
        paddingTop: insets.top + spacing.md,
        // Keeps the panel, at its high position, a little away from the controls.
        paddingBottom: spacing.sm,
        gap: spacing.xs,
      }}
    >
      <Text accessibilityRole="header" style={visuallyHidden}>
        {t.discover.title}
      </Text>
      <View
        pointerEvents="box-none"
        // The Agenda button keeps the screen's margin (its touch area is larger than the button).
        style={{
          flexDirection: 'row',
          justifyContent: 'flex-end',
          paddingRight: spacing.lg - (box - drawn) / 2,
        }}
      >
        <AgendaButton variant="floating" />
      </View>
      {notice ? (
        <View
          pointerEvents="box-none"
          // Leaves the right edge to the « Ma position » button under the Agenda button.
          style={{ paddingLeft: spacing.lg, paddingRight: spacing.lg + box }}
        >
          <Banner tone="warning" message={notice} action={noticeAction} />
        </View>
      ) : null}
    </View>
  );
}

/** Kept for screen readers, invisible on screen (transparent, out of the layout). */
const visuallyHidden: TextStyle = {
  position: 'absolute',
  opacity: 0,
  // Nothing under it (the map) may be caught by this text.
  pointerEvents: 'none',
};

/**
 * The position is not known, so the « Position non disponible » notice shows. Never when there is
 * a position: a fix that comes after an « unavailable » (Android's first fix can be slow) is a
 * position, and the notice goes with it.
 */
export function locationUnknown(location: UserLocation): boolean {
  if (location.coords) return false;
  return location.status === 'denied' || location.status === 'unavailable';
}

/**
 * What the person can do about the location notice: when the permission was
 * refused, only the system settings can change it. (No button when the position
 * is merely unavailable: services off or a timeout, nothing to allow.)
 */
export function locationNoticeAction(
  location: UserLocation,
): { label: string; onPress: () => void } | undefined {
  return location.status === 'denied'
    ? { label: t.common.openSettings, onPress: () => void openAppSettings() }
    : undefined;
}

/**
 * A discreet line when the refresh of the search failed while walks fetched
 * earlier are still on screen (the API is out of reach): without it the list
 * would look current. Nothing when the refresh worked, or when nothing is shown
 * (the screens then show their error state).
 */
export function StaleNotice({
  isRefetchError,
  dataUpdatedAt,
  style,
}: {
  isRefetchError: boolean;
  dataUpdatedAt: number;
  style?: ViewStyle;
}) {
  if (!isRefetchError || dataUpdatedAt <= 0) return null;
  return (
    <Text
      testID="stale-notice"
      variant="caption"
      color="warning"
      accessibilityLiveRegion="polite"
      style={style}
    >
      {format(t.discover.staleNotice, { time: formatTime(new Date(dataUpdatedAt)) })}
    </Text>
  );
}

/**
 * A walk search with a manual refresh (pull-to-refresh of the list) and an
 * automatic one when the tab regains focus, if the data is older than 30 s.
 * `options.autoRefreshMs` adds the periodic refresh of the map.
 */
export function useRefreshableSearch(
  params: WalkSearchParams | null,
  options?: SearchRefreshOptions,
) {
  const search = useWalkSearch(params, options);
  useRefetchOnFocusIfStale({
    refetch: search.refetch,
    dataUpdatedAt: search.dataUpdatedAt,
    enabled: params !== null,
    busy: search.isFetching,
  });
  const [refreshing, setRefreshing] = useState(false);
  async function refresh() {
    setRefreshing(true);
    try {
      await search.refetch();
    } finally {
      setRefreshing(false);
    }
  }
  return {
    search,
    walks: search.data ?? [],
    refreshing,
    refresh,
  };
}

/**
 * Places around the map (`GET /places`) with the same refreshes as the walk
 * search: when the tab regains focus if older than 30 s, and every
 * `options.autoRefreshMs` if given.
 */
export function useRefreshablePlaces(
  params: PlaceSearchParams | null,
  options?: SearchRefreshOptions,
) {
  const query = usePlaces(params, options);
  useRefetchOnFocusIfStale({
    refetch: query.refetch,
    dataUpdatedAt: query.dataUpdatedAt,
    enabled: params !== null,
    busy: query.isFetching,
  });
  return query;
}

const NO_WALKS: WalkSearchResult[] = [];

/** A query is waiting for the first answer of its parameters (previous results may be shown meanwhile). */
function isLoadingNew(query: {
  isPending: boolean;
  isFetching: boolean;
  isPlaceholderData: boolean;
}) {
  return query.isPending || (query.isFetching && query.isPlaceholderData);
}

/**
 * The tab's filters as `GET /places` parameters, the single place to extend
 * when a filter reaches the places: « Taille de mon chien » (`size`, for the
 * carers who accept it) and « Type de garde » (`careKinds`, for carers and care
 * requests). The server does the filtering; nothing is filtered on the client.
 * Nothing is sent for a filter left at its default.
 */
export function placeFiltersFor(filters: WalkFilters): Partial<PlaceSearchParams> {
  const params: Partial<PlaceSearchParams> = {};
  if (filters.size !== 'all') params.size = filters.size;
  if (filters.careKinds.length > 0) params.careKinds = filters.careKinds;
  return params;
}

/** One row of the map's lists, or one thing to select on the map. */
export type MapItem =
  | { type: 'walk'; key: string; walk: WalkSearchResult; distance: number }
  | { type: 'place'; key: string; place: PlaceResponse; distance: number };

export const walkKey = (id: string) => `walk-${id}`;
export const placeKey = (id: string) => `place-${id}`;

/**
 * Walks and places in one list, nearest first from `origin` (spec V2 §4.14);
 * at the same distance, the soonest walk first, then the places.
 */
export function mapItems(
  walks: readonly WalkSearchResult[],
  places: readonly PlaceResponse[],
  origin: GeoPoint,
): MapItem[] {
  const items: MapItem[] = [
    ...walks.map((walk) => ({
      type: 'walk' as const,
      key: walkKey(walk.id),
      walk,
      distance: distanceMeters(origin, walk.location),
    })),
    ...places.map((place) => ({
      type: 'place' as const,
      key: placeKey(place.id),
      place,
      distance: distanceMeters(origin, { latitude: place.latitude, longitude: place.longitude }),
    })),
  ];
  return items.sort((a, b) => {
    if (a.distance !== b.distance) return a.distance - b.distance;
    if (a.type === 'walk' && b.type === 'walk') {
      return Date.parse(a.walk.startsAt) - Date.parse(b.walk.startsAt);
    }
    return a.type === 'walk' ? -1 : b.type === 'walk' ? 1 : 0;
  });
}

/**
 * What the map shows, from the two searches: walks (`GET /walks`, when the
 * walks are not filtered out) and the other places (`GET /places`, with the
 * `kinds` of the lit chips). Either can fail without hiding the other: a failed
 * `GET /places` leaves the walks usable, with a notice. Both searches refresh
 * by themselves every `MAP_AUTO_REFRESH_MS`, silently, while the screen is
 * focused (the tabs stay mounted behind another tab or a pushed screen, where
 * polling would be wasted; React Query already pauses while the app is in the
 * background).
 */
export function useMapContent({
  walkParams,
  placeParams,
  selection,
}: {
  walkParams: WalkSearchParams | null;
  placeParams: PlaceSearchParams | null;
  selection: MapSelection;
}) {
  const focused = useIsFocused();
  const refreshOptions: SearchRefreshOptions = {
    autoRefreshMs: focused ? MAP_AUTO_REFRESH_MS : false,
  };
  const walkResult = useRefreshableSearch(walkParams, refreshOptions);
  const placesQuery = useRefreshablePlaces(placeParams, refreshOptions);
  const walksOn = walkParams !== null;
  const placesOn = placeParams !== null;
  // A stable empty list, so the lists built from it are not rebuilt on every render.
  const walks = (walksOn ? walkResult.search.data : undefined) ?? NO_WALKS;
  const places = useMemo(
    () => (placesOn ? placesShown(placesQuery.data ?? [], selection) : []),
    [placesOn, placesQuery.data, selection],
  );
  const [refreshing, setRefreshing] = useState(false);
  async function refresh() {
    setRefreshing(true);
    try {
      await Promise.all([
        walksOn ? walkResult.search.refetch() : null,
        placesOn ? placesQuery.refetch() : null,
      ]);
    } finally {
      setRefreshing(false);
    }
  }
  const placesFailed = placesOn && placesQuery.isError && placesQuery.data === undefined;
  // The first answer of a search ends the launch timing (`[perf]` logs, see `src/lib/perf.ts`).
  const answered =
    (walksOn && walkResult.search.data !== undefined) ||
    (placesOn && placesQuery.data !== undefined);
  useEffect(() => {
    if (answered) markLaunch('first-content');
  }, [answered]);
  return {
    /** The walk search (its state only means something while `walksOn`). */
    search: walkResult.search,
    placesQuery,
    walksOn,
    placesOn,
    walks,
    places,
    /** Nothing to show yet: a search that is on has not answered the first time. */
    pending:
      (walksOn && walkResult.search.isPending) ||
      (placesOn && placesQuery.isPending && walks.length === 0),
    /**
     * A search is loading new parameters (the first time, or another area or filters, with
     * the previous results still shown): not a refresh of the same search, which is silent.
     */
    loadingNew:
      (walksOn && isLoadingNew(walkResult.search)) || (placesOn && isLoadingNew(placesQuery)),
    /** `GET /places` failed with nothing to show from it. */
    placesFailed,
    /**
     * Only walks can be on screen (places filtered out or failed): the screens keep
     * the walk wording (« 3 balades dans cette zone », « Aucune balade… »).
     */
    walkWording: walksOn && places.length === 0 && (!placesOn || placesFailed),
    refreshing,
    refresh,
  };
}

/**
 * Search that follows the visible map area (debounced): walks and places of
 * the selection. Before the position is known nothing is searched; then the
 * map is moved to `startRegion` once. `enabled: false` keeps the state (last
 * area) but searches nothing.
 */
export function useMapAreaSearch({
  located,
  startRegion,
  filters,
  selection,
  map,
  enabled = true,
}: {
  located: boolean;
  startRegion: MapRegion;
  filters: WalkFilters;
  selection: MapSelection;
  map: RefObject<MapView | null>;
  enabled?: boolean;
}) {
  const [pannedRegion, setPannedRegion] = useState<MapRegion | null>(null);
  // The start region the map was last moved to (null before the first), and whether the person has
  // moved the map since.
  const centred = useRef<MapRegion | null>(null);
  const userMoved = useRef(false);
  useEffect(() => {
    if (!located) return;
    if (centred.current !== null) {
      // The start region changed after the first one (a refined position): follow it only while
      // the person has not moved the map, so a late recentre never pulls it from under them. The
      // area searched follows too (`pannedRegion` is the map's own last report of the old one).
      if (userMoved.current) return;
      setPannedRegion(null);
    }
    centred.current = startRegion;
    map.current?.animateToRegion(startRegion, 300);
  }, [located, startRegion, map]);
  const region = located && enabled ? (pannedRegion ?? startRegion) : null;
  const searchRegion = useDebouncedValue(region, SEARCH_DEBOUNCE_MS);
  const walkParams = useMemo(
    () => (searchRegion && showsWalks(selection) ? searchParamsFor(searchRegion, filters) : null),
    [searchRegion, filters, selection],
  );
  const placeParams = useMemo(() => {
    const kinds = placeKindsFor(selection);
    return searchRegion && kinds !== null
      ? { ...placeParamsFor(searchRegion, kinds), ...placeFiltersFor(filters) }
      : null;
  }, [searchRegion, selection, filters]);
  const content = useMapContent({ walkParams, placeParams, selection });
  const searching = useDelayedFlag(
    region !== null && (content.loadingNew || region !== searchRegion) && !content.refreshing,
    LOADING_DELAY_MS,
  );
  return {
    ...content,
    searching,
    /** Where the map should open: the last area seen, else the start region. */
    mapRegion: pannedRegion ?? startRegion,
    onRegionChange: (next: MapRegion) => {
      if (located) setPannedRegion(next);
    },
    /** The person moved the map: a later position no longer recentres it. */
    onUserMove: () => {
      const at = centred.current;
      if (at === null || userMoved.current) return;
      userMoved.current = true;
      // The area searched stays where the map was until the map reports where the finger left it.
      setPannedRegion((current) => current ?? at);
    },
    /** Moves the map to `next` (a locality chosen in the search): the area searched follows. */
    centerOn: (next: MapRegion) => {
      userMoved.current = true;
      setPannedRegion(next);
      map.current?.animateToRegion(next, 400);
    },
  };
}

/** A line under the map's controls or the list's header when `GET /places` failed. */
export function PlacesErrorNotice({ onRetry, style }: { onRetry: () => void; style?: ViewStyle }) {
  const { spacing } = useTheme();
  return (
    <View
      testID="places-error"
      accessibilityLiveRegion="polite"
      style={[{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }, style]}
    >
      <Text variant="caption" color="warning" style={{ flex: 1 }}>
        {t.map.placesError}
      </Text>
      <Button variant="tonal" label={t.common.retry} onPress={onRetry} />
    </View>
  );
}

/** The count line of the panel: the number (drawn big) and the words after it. */
export interface MapCount {
  /** « 21 », « 100+ »; `null` when there is no number to show (loading, nothing found). */
  number: string | null;
  /** « résultats à flairer autour de toi », « Recherche… », « Aucun résultat ». */
  label: string;
}

/**
 * The count line of the panel (« 21 résultats à flairer autour de toi », the number big, mock-up
 * « Carte »): « 3 balades à flairer… » when only walks can be shown, « 100+ balades… » when the
 * search stopped at its maximum; « Recherche… » while nothing has answered yet; « Aucun résultat »
 * for nothing; nothing (`null`) when the search failed and there is nothing to show, where the list
 * itself shows the error.
 */
export function mapCountCaption({
  loading,
  failed,
  count,
  walkWording,
}: {
  /** Not located yet, or a search has not answered the first time. */
  loading: boolean;
  /** The search failed and nothing is shown (the list shows the error). */
  failed: boolean;
  count: number;
  /** Only walks can be shown: the caption says « balades » rather than « résultats ». */
  walkWording: boolean;
}): MapCount | null {
  if (loading) return { number: null, label: t.map.loading };
  if (failed) return null;
  if (count === 0) {
    return { number: null, label: walkWording ? t.discover.noWalkCount : t.map.noResultCount };
  }
  if (walkWording) {
    return {
      number: isSearchCapped(count) ? `${count}+` : String(count),
      label: plural(t.discover.resultCountLabel, count),
    };
  }
  return { number: String(count), label: plural(t.map.resultCountLabel, count) };
}

export interface FloatingButtonProps {
  label: string;
  accessibilityLabel: string;
  icon: IconName;
  onPress: () => void;
  testID?: string;
}

/**
 * Big capsule with an icon and a word (« Carte », « Liste »), floating over the
 * content, on the material tinted with the primary colour. Its word grows with
 * the text size up to `FLOATING_LABEL_MAX_SCALE` only: it floats over the cards
 * and, at the largest sizes, hid most of a card (ADR 0040: a cap only where the
 * layout cannot follow).
 */
export function FloatingButton({
  label,
  accessibilityLabel,
  icon,
  onPress,
  testID,
}: FloatingButtonProps) {
  const { colors, spacing } = useTheme();
  return (
    <PressableScale
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      onPress={onPress}
      style={{ alignSelf: 'center' }}
    >
      <Material
        tinted
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: spacing.sm,
          minHeight: FLOATING_BUTTON_HEIGHT,
          minWidth: currentTouchTarget() * 2.5,
          justifyContent: 'center',
          paddingHorizontal: spacing.xl,
          borderRadius: FLOATING_BUTTON_HEIGHT / 2,
        }}
      >
        <Icon name={icon} color="onPrimary" size="md" />
        <Text
          variant="subheading"
          style={{ color: colors.onPrimary }}
          maxFontSizeMultiplier={FLOATING_LABEL_MAX_SCALE}
        >
          {label}
        </Text>
      </Material>
    </PressableScale>
  );
}

export const FLOATING_BUTTON_HEIGHT = 52;

/** Largest text size factor of a floating button's word. */
export const FLOATING_LABEL_MAX_SCALE = 1.5;

/**
 * Round « Ma position » button over a map, the cream circle of the « Agenda » button
 * (`IconButton` variant `map`): recentres the map on the user. Not shown without a position
 * (permission refused or services off: the screen already says so, and there
 * is nothing to centre on). `hidden` makes it give way (and fade).
 */
export function LocateButton({
  location,
  map,
  hidden = false,
  style,
}: {
  location: UserLocation;
  map: RefObject<MapView | null>;
  hidden?: boolean;
  style?: ViewStyle;
}) {
  const { coords } = location;
  if (location.status !== 'granted' || !coords) return null;
  return (
    <IconButton
      testID="locate-button"
      icon="locateMark"
      variant="map"
      accessibilityLabel={t.discover.locate}
      hidden={hidden}
      onPress={() => map.current?.animateToRegion(regionAround(coords), 400)}
      style={style}
    />
  );
}

/** Small rounded label over the map (hint, empty area, error with retry, notice). */
export function MapNotice({
  message,
  busy,
  action,
}: {
  message: string;
  busy?: boolean;
  action?: { label: string; onPress: () => void };
}) {
  const { colors, radii, spacing } = useTheme();
  return (
    <View accessibilityLiveRegion="polite" style={{ alignSelf: 'center', maxWidth: '100%' }}>
      <Material
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          flexWrap: 'wrap',
          justifyContent: 'center',
          gap: spacing.sm,
          paddingHorizontal: spacing.md,
          paddingVertical: spacing.sm,
          borderRadius: radii.md,
        }}
      >
        {busy ? <ActivityIndicator size="small" color={colors.primary} /> : null}
        <Text variant="caption" style={{ flexShrink: 1, textAlign: 'center' }}>
          {message}
        </Text>
        {action ? <Button variant="tonal" label={action.label} onPress={action.onPress} /> : null}
      </Material>
    </View>
  );
}
