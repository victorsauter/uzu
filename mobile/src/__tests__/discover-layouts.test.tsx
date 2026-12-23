import { router } from 'expo-router';
import { act, fireEvent, renderRouter, screen, waitFor, within } from 'expo-router/testing-library';
import * as Location from 'expo-location';
import * as SecureStore from 'expo-secure-store';
import { BackHandler, StyleSheet } from 'react-native';

import { MAP_AUTO_REFRESH_MS, STALE_SEARCH_RETRY_MS } from '@/api/walks';
import { sessionStore } from '@/auth/sessionStore';
import { tabBarSpace } from '@/components';
import {
  DISCOVER_LAYOUT_STORAGE_KEY,
  resetDiscoverLayout,
  setDiscoverLayout,
} from '@/discover/layoutPreference';
import { config } from '@/lib/config';
import { t } from '@/strings';
import {
  authResponse,
  carerPlace,
  placeResult,
  requestPlace,
  testDog,
  testUser,
  walkResult,
} from '@/test/fixtures';
import { setFontScale } from '@/test/fontScale';
import { mockApi, ok, problemResponse } from '@/test/mockApi';
import { lightTheme, typography } from '@/theme';

const APP_DIR = './src/app';
const devLogin = config.devLogin;

const searchCalls = (calls: { method: string; path: string }[]) =>
  calls.filter((c) => c.method === 'GET' && c.path.startsWith('/api/v1/walks?'));
const query = (path: string) => Object.fromEntries(new URL(`http://x${path}`).searchParams);
const lastSearch = (calls: { method: string; path: string }[]) =>
  query(searchCalls(calls).at(-1)!.path);

const lake = walkResult();
const forest = walkResult({
  id: 'a1a1a1a1-0000-4000-8000-000000000002',
  title: 'Forêt du Hardt',
  location: { latitude: 47.54, longitude: 7.19 },
});

async function open(layout?: string) {
  if (layout) await SecureStore.setItemAsync(DISCOVER_LAYOUT_STORAGE_KEY, layout);
  await sessionStore.set(authResponse());
  await renderRouter(APP_DIR, { initialUrl: '/' });
}

beforeEach(() => {
  resetDiscoverLayout();
});

type FilterPill = 'filter-radius';
/** The visible pill (the list's row is hidden under the full-screen map). */
const pill = (testID: FilterPill) => screen.getAllByTestId(testID).at(-1)!;
const menuOpen = () => screen.queryByTestId('menu') !== null;
async function openMenu(testID: FilterPill) {
  await fireEvent.press(pill(testID));
  expect(menuOpen()).toBe(true);
}
/** Opens the pill's menu and picks an item: the menu closes. */
async function choose(testID: FilterPill, item: string) {
  await openMenu(testID);
  await fireEvent.press(screen.getByRole('menuitem', { name: item }));
  await waitFor(() => expect(menuOpen()).toBe(false));
}

/** The « Filtres » pill (the list's is hidden under the full-screen map: the visible one is last). */
const filtersPill = () => screen.getAllByTestId('filters-pill').at(-1)!;
const filtersSheet = () => screen.queryByTestId('filters-sheet');
async function openFilters() {
  await fireEvent.press(filtersPill());
  expect(filtersSheet()).toBeTruthy();
  return within(filtersSheet()!);
}
async function closeFilters() {
  await fireEvent.press(screen.getByTestId('filters-done'));
  await waitFor(() => expect(filtersSheet()).toBeNull());
}
/** Opens the sheet, picks a chip (a size or a period), closes the sheet. */
async function chooseFilter(label: string) {
  const sheet = await openFilters();
  await fireEvent.press(sheet.getByRole('radio', { name: label }));
  await closeFilters();
}

afterEach(async () => {
  config.devLogin = devLogin;
  jest.mocked(Location.requestForegroundPermissionsAsync).mockResolvedValue({
    granted: true,
    status: 'granted',
  } as never);
  await act(() => sessionStore.clear());
  jest.restoreAllMocks();
});

describe('which view the tab shows', () => {
  it('opens on the panel by default', async () => {
    mockApi({ 'GET /api/v1/walks': () => ok([lake]) });
    await open();

    expect(await screen.findByTestId('bottom-sheet')).toBeTruthy();
    expect(screen.queryByRole('button', { name: t.discover.showMapA11y })).toBeNull();
  });

  it('opens on the list when it is the remembered choice', async () => {
    mockApi({ 'GET /api/v1/walks': () => ok([lake]) });
    await open('list');

    expect(await screen.findByRole('button', { name: t.discover.showMapA11y })).toBeTruthy();
    expect(screen.queryByTestId('bottom-sheet')).toBeNull();
  });

  it('falls back to the panel for the retired « current » value', async () => {
    mockApi({ 'GET /api/v1/walks': () => ok([lake]) });
    await open('current');

    expect(await screen.findByTestId('bottom-sheet')).toBeTruthy();
  });

  it('does not depend on EXPO_PUBLIC_DEV_LOGIN', async () => {
    config.devLogin = false;
    mockApi({ 'GET /api/v1/walks': () => ok([lake]) });
    await open('list');

    expect(await screen.findByRole('button', { name: t.discover.showMapA11y })).toBeTruthy();
  });
});

describe('« Liste » view — list first, map on demand', () => {
  it('searches around the user within the chosen radius, nearest first', async () => {
    const later = walkResult({
      ...forest,
      startsAt: new Date(Date.now() + 9 * 86400_000).toISOString(),
    });
    const { calls } = mockApi({ 'GET /api/v1/walks': () => ok([later, lake]) });
    await open('list');

    expect(await screen.findByText(lake.title)).toBeTruthy();
    expect(lastSearch(calls)).toMatchObject({ lat: '47.6234', lng: '7.2376', radiusKm: '10' });
    const titles = screen
      .getAllByText(/Tour du lac|Forêt du Hardt/)
      .map((node) => node.props.children);
    // Sorted by distance (spec V2 §4.14): the Hardt is nearer, though it starts later.
    expect(titles).toEqual([later.title, lake.title]);

    await choose('filter-radius', '25 km');
    await waitFor(() => expect(lastSearch(calls).radiusKm).toBe('25'));
    expect(lastSearch(calls)).toMatchObject({ lat: '47.6234', lng: '7.2376' });
    expect(pill('filter-radius')).toHaveAccessibleName('Distance, 25 km');
  });

  it('draws its title as the other tabs do', async () => {
    mockApi({ 'GET /api/v1/walks': () => ok([lake]) });
    await open('list');
    const title = await screen.findByRole('header', { name: t.discover.title });
    expect(StyleSheet.flatten(title.props.style)).toMatchObject({
      fontSize: typography.display.fontSize,
      lineHeight: typography.display.lineHeight,
    });
  });

  it('switches to the full-screen map and back, keeping the filters', async () => {
    const { calls } = mockApi({ 'GET /api/v1/walks': () => ok([lake]) });
    await open('list');
    await screen.findByText(lake.title);
    await choose('filter-radius', '5 km');
    await chooseFilter(t.discover.periodAll);

    await fireEvent.press(screen.getByRole('button', { name: t.discover.showMapA11y }));
    expect(await screen.findByLabelText(t.discover.mapLabel)).toBeTruthy();
    // The map searches its visible area (a 5 km circle around the user) with the same period.
    await waitFor(() => expect(lastSearch(calls).radiusKm).not.toBe('5'));
    expect(lastSearch(calls).to).toBeUndefined();

    // A filter changed on the map is the list's filter too.
    await chooseFilter('Grand');
    await waitFor(() => expect(lastSearch(calls).size).toBe('Large'));

    await fireEvent.press(screen.getByRole('button', { name: t.discover.showListA11y }));
    await waitFor(() => expect(screen.queryByLabelText(t.discover.mapLabel)).toBeNull());
    await waitFor(() => expect(lastSearch(calls)).toMatchObject({ radiusKm: '5', size: 'Large' }));
    expect(pill('filter-radius')).toHaveAccessibleName('Distance, 5 km');
    // Both filters are still set in the list's sheet, and counted on its pill.
    expect(filtersPill()).toHaveAccessibleName('Filtres, 2 actifs');
    const sheet = await openFilters();
    expect(sheet.getByRole('radio', { name: 'Grand' })).toBeSelected();
    expect(sheet.getByRole('radio', { name: t.discover.periodAll })).toBeSelected();
    await closeFilters();
  });

  it('shows the walk of a tapped pin at the bottom of the map, to open or dismiss', async () => {
    mockApi({ 'GET /api/v1/walks': () => ok([lake, forest]) });
    await open('list');
    await screen.findByText(lake.title);
    await fireEvent.press(screen.getByRole('button', { name: t.discover.showMapA11y }));
    await waitFor(() => expect(screen.getAllByTestId('map-marker')).toHaveLength(2));
    expect(screen.getByText(t.discover.mapHint)).toBeTruthy();

    await fireEvent.press(screen.getAllByTestId('map-marker')[1]!);
    const card = await screen.findByTestId('selected-walk');
    expect(within(card).getByText(forest.title)).toBeTruthy();

    // A round cross, as for a place: no word in it.
    const close = within(card).getByRole('button', { name: t.discover.closeWalkA11y });
    expect(within(close).queryByText(/./)).toBeNull();
    await fireEvent.press(close);
    expect(screen.queryByTestId('selected-walk')).toBeNull();

    await fireEvent.press(screen.getAllByTestId('map-marker')[0]!);
    await fireEvent.press(within(await screen.findByTestId('selected-walk')).getByText(lake.title));
    await waitFor(() => expect(screen).toHavePathname(`/walks/${lake.id}`));
  });

  it('lists every kind the chips let through, nearest first, each with its kind', async () => {
    // From the user (Altkirch): the kennel ~0.4 km, the request ~2 km, the walk ~11 km.
    const kennel = placeResult();
    const request = requestPlace();
    mockApi({
      'GET /api/v1/walks': () => ok([lake]),
      'GET /api/v1/places': () => ok([request, kennel]),
    });
    await open('list');
    await screen.findByText(kennel.title);

    const titles = () =>
      screen
        .getAllByText(new RegExp(`^(${lake.title}|${kennel.title}|${request.title})$`))
        .map((node) => node.props.children);
    expect(titles()).toEqual([kennel.title, request.title, lake.title]);
    expect(screen.getByText(t.map.kindKennel)).toBeTruthy();
    expect(screen.getByText(t.map.kindCareRequest)).toBeTruthy();
    // Walk cards say they are walks once other kinds share the list.
    expect(screen.getByText(t.map.kindWalk)).toBeTruthy();
    expect(screen.getByText('3 résultats')).toBeTruthy();

    // Only kennels and professionals: the walk and the request leave the list.
    await fireEvent.press(screen.getByTestId('map-chip-business'));
    await waitFor(() => expect(titles()).toEqual([kennel.title]));
    // Nothing leaves the top row when the chips change: the « Filtres » pill, the chips and
    // the distance all stay (the walk filters only wait in the sheet).
    expect(screen.getByTestId('filters-pill')).toBeTruthy();
    expect(screen.getByTestId('map-chip-all')).toBeTruthy();
    expect(screen.getByTestId('map-chip-walks')).toBeTruthy();
    expect(screen.getByTestId('filter-radius')).toBeTruthy();
  });
});

describe('« Panneau » view — map and sliding panel', () => {
  const grabber = () => screen.getByTestId('panel-grabber');
  const caption = () => screen.getByTestId('panel-count');
  const sheetPosition = () => screen.getByTestId('bottom-sheet').props.accessibilityValue.now;

  it('lists the walks of the map area in the panel, with their number as a discreet caption', async () => {
    mockApi({ 'GET /api/v1/walks': () => ok([lake, forest]) });
    await open('panel');

    expect(await screen.findByText(forest.title)).toBeTruthy();
    expect(screen.getByText(lake.title)).toBeTruthy();
    expect(caption().props.accessibilityLabel).toContain('2 balades');
    expect(screen.getAllByTestId('map-marker')).toHaveLength(2);
  });

  it('says in the caption how many walks the area holds, with singular and zero', async () => {
    let walks = [lake];
    mockApi({ 'GET /api/v1/walks': () => ok(walks) });
    await open('panel');
    await screen.findByText(lake.title);
    expect(caption().props.accessibilityLabel).toContain('1 balade');
    expect(caption().props.accessibilityLabel).not.toContain('dans cette zone');

    walks = [];
    await act(() => jest.advanceTimersByTimeAsync(MAP_AUTO_REFRESH_MS));
    // The empty state has its own title again, and the caption is short.
    expect(await screen.findByText(t.discover.emptyTitle)).toBeTruthy();
    expect(caption().props.accessibilityLabel).toContain(t.discover.noWalkCount);
    // It sits in a wrapper at the top of the list, which does not stretch: centred in the
    // full-height list it would be off screen at the middle position.
    const state = screen.getByTestId('panel-list-state');
    expect(within(state).getByText(t.discover.emptyTitle)).toBeTruthy();
    expect(StyleSheet.flatten(state.props.style)?.flex).toBeUndefined();
    // The empty state invites to move or zoom out the map, and to create a walk.
    expect(screen.getByText(/Déplace la carte ou dézoome/)).toBeTruthy();
    expect(screen.getAllByRole('button', { name: t.discover.emptyAction }).length).toBeGreaterThan(
      0,
    );
  });

  it('has no count row, chevron or refresh button: the caption and the grabber replace them', async () => {
    mockApi({ 'GET /api/v1/walks': () => ok([lake]) });
    await open('panel');
    await screen.findByText(lake.title);

    expect(screen.queryByTestId('panel-handle')).toBeNull();
    expect(screen.queryByTestId('panel-refresh')).toBeNull();
    expect(screen.queryByRole('button', { name: /Actualiser/ })).toBeNull();
    // The caption sits under the pinned top (below the low position), and is not a live region.
    expect(within(screen.getByTestId('panel-pinned')).queryByTestId('panel-count')).toBeNull();
    expect(caption()).toBeTruthy();
    expect(caption().props.accessibilityLiveRegion).toBeUndefined();
  });

  it('moves through its three positions with the grabber, an accessible button', async () => {
    mockApi({ 'GET /api/v1/walks': () => ok([lake]) });
    await open('panel');
    await screen.findByText(lake.title);

    expect(sheetPosition()).toBe(1);
    expect(grabber()).toHaveAccessibleName(t.discover.panelExpand);
    expect(grabber().props.accessibilityRole).toBe('button');
    expect(grabber().props.accessibilityHint).toBe(t.discover.panelA11yHint);
    expect(grabber().props.accessibilityValue).toEqual({ min: 0, max: 2, now: 1 });
    await fireEvent.press(grabber());
    expect(sheetPosition()).toBe(2);
    expect(grabber()).toHaveAccessibleName(t.discover.panelShowMap);
    expect(grabber().props.accessibilityValue).toEqual({ min: 0, max: 2, now: 2 });
    await fireEvent.press(grabber());
    expect(sheetPosition()).toBe(0);
    expect(grabber()).toHaveAccessibleName(t.discover.panelShowList);
    expect(grabber().props.accessibilityValue).toEqual({ min: 0, max: 2, now: 0 });
    await fireEvent.press(grabber());
    expect(sheetPosition()).toBe(1);
  });

  it('keeps the map logo just above the panel where it rests, the high position covering it', async () => {
    mockApi({ 'GET /api/v1/walks': () => ok([lake]) });
    await open('panel');
    await screen.findByText(lake.title);
    const bottom = () => screen.getByTestId('walks-map').props.mapPadding.bottom as number;

    const middle = bottom();
    await fireEvent.press(grabber()); // high: the list covers the map, the logo stays put
    expect(bottom()).toBe(middle);
    await fireEvent.press(grabber()); // low
    const low = bottom();
    expect(low).toBeGreaterThan(0);
    expect(low).toBeLessThan(middle);
    await fireEvent.press(grabber()); // middle again
    expect(bottom()).toBe(middle);
  });

  it('searches nothing when only the panel moves: the area is the whole map', async () => {
    const { calls } = mockApi({ 'GET /api/v1/walks': () => ok([lake, forest]) });
    await open('panel');
    await screen.findByText(lake.title);
    const searches = searchCalls(calls).length;

    for (let i = 0; i < 3; i++) await fireEvent.press(grabber());
    // Past the search's debounce (the router's tests run on fake timers).
    await act(() => jest.advanceTimersByTimeAsync(1000));
    expect(searchCalls(calls)).toHaveLength(searches);
    expect(caption().props.accessibilityLabel).toContain('2 balades');
  });

  it('floats its controls over the map, the title kept for screen readers only', async () => {
    mockApi({ 'GET /api/v1/walks': () => ok([lake]) });
    await open('panel');
    await screen.findByText(lake.title);

    expect(screen.getByRole('header', { name: t.discover.title })).toBeTruthy();
    // The Agenda button replaces the old « + »: it opens the Agenda.
    await fireEvent.press(screen.getByRole('button', { name: t.agenda.buttonA11y }));
    await waitFor(() => expect(screen).toHavePathname('/agenda'));
  });

  it('brings the walk of a tapped pin into view, highlighted', async () => {
    mockApi({ 'GET /api/v1/walks': () => ok([lake, forest]) });
    await open('panel');
    await screen.findByText(forest.title);
    await fireEvent.press(grabber());
    await fireEvent.press(grabber());
    expect(sheetPosition()).toBe(0);

    await fireEvent.press(screen.getAllByTestId('map-marker')[1]!);
    expect(sheetPosition()).toBe(1);
    expect(
      screen.getByRole('button', { name: new RegExp(`^${t.walk.selected}, ${forest.title}`) }),
    ).toBeTruthy();
    expect(
      screen.queryByRole('button', { name: new RegExp(`^${t.walk.selected}, ${lake.title}`) }),
    ).toBeNull();
  });
});

describe('refreshing the walks', () => {
  const profileRoutes = {
    'GET /api/v1/me/organizations': () => ok([]),
    'GET /api/v1/me': () => ok(testUser),
    'GET /api/v1/me/dogs': () => ok([]),
  };
  // Lets pending promises (a request started by a focus) run: timers do not advance here.
  const settle = async () => {
    for (let i = 0; i < 20; i += 1) await act(async () => {});
  };

  /** Leaves the tab and comes back to it, `secondsAway` later. */
  async function leaveAndReturn(secondsAway: number, clock: { offsetMs: number }) {
    await act(() => router.navigate('/profile'));
    await screen.findByRole('button', { name: new RegExp(`^${t.discoverLayout.title}`) });
    clock.offsetMs += secondsAway * 1000;
    await act(() => router.navigate('/'));
    await settle();
  }

  function fakeClock() {
    const real = Date.now.bind(Date);
    const clock = { offsetMs: 0 };
    jest.spyOn(Date, 'now').mockImplementation(() => real() + clock.offsetMs);
    return clock;
  }

  describe.each(['panel', 'list'] as const)('« %s » view, on regaining focus', (view) => {
    it('does not search twice on the first display', async () => {
      const { calls } = mockApi({
        ...profileRoutes,
        'GET /api/v1/walks': () => ok([lake]),
      });
      await open(view);
      await screen.findByText(lake.title);
      await settle();

      expect(searchCalls(calls)).toHaveLength(1);
    });

    it('does not search again when coming back within 30 seconds', async () => {
      const { calls } = mockApi({
        ...profileRoutes,
        'GET /api/v1/walks': () => ok([lake]),
      });
      await open(view);
      await screen.findByText(lake.title);
      // After rendering: the router's test helper swaps the global clock when it starts.
      const clock = fakeClock();

      await leaveAndReturn(20, clock);

      expect(searchCalls(calls)).toHaveLength(1);
    });

    it('searches again when coming back after 30 seconds or more', async () => {
      const { calls } = mockApi({
        ...profileRoutes,
        'GET /api/v1/walks': () => ok([lake]),
      });
      await open(view);
      await screen.findByText(lake.title);
      // After rendering: the router's test helper swaps the global clock when it starts.
      const clock = fakeClock();

      await leaveAndReturn(31, clock);

      await waitFor(() => expect(searchCalls(calls)).toHaveLength(2));
      expect(lastSearch(calls)).toMatchObject({ lat: '47.6234', lng: '7.2376' });
    });
  });

  describe.each(['panel', 'list'] as const)('« %s » view, periodic refresh', (view) => {
    const placesCalls = (calls: { method: string; path: string }[]) =>
      calls.filter((c) => c.method === 'GET' && c.path.startsWith('/api/v1/places'));
    const routes = () => ({
      ...profileRoutes,
      'GET /api/v1/walks': () => ok([lake]),
      'GET /api/v1/places': () => ok([]),
    });

    it('searches walks and places again after a minute while the tab is shown', async () => {
      const { calls } = mockApi(routes());
      await open(view);
      await screen.findByText(lake.title);
      await settle();
      expect(searchCalls(calls)).toHaveLength(1);
      expect(placesCalls(calls)).toHaveLength(1);

      await act(() => jest.advanceTimersByTimeAsync(MAP_AUTO_REFRESH_MS - 1000));
      expect(searchCalls(calls)).toHaveLength(1);
      await act(() => jest.advanceTimersByTimeAsync(1000));

      await waitFor(() => expect(searchCalls(calls)).toHaveLength(2));
      expect(placesCalls(calls)).toHaveLength(2);
      expect(lastSearch(calls)).toMatchObject({ lat: '47.6234', lng: '7.2376' });
      // And again a minute later.
      await act(() => jest.advanceTimersByTimeAsync(MAP_AUTO_REFRESH_MS));
      await waitFor(() => expect(searchCalls(calls)).toHaveLength(3));
    });

    it('does not search while another screen has the focus', async () => {
      const { calls } = mockApi(routes());
      await open(view);
      await screen.findByText(lake.title);
      await settle();

      await act(() => router.navigate('/profile'));
      await screen.findByRole('button', { name: new RegExp(`^${t.discoverLayout.title}`) });
      await act(() => jest.advanceTimersByTimeAsync(MAP_AUTO_REFRESH_MS * 3));

      expect(searchCalls(calls)).toHaveLength(1);
      expect(placesCalls(calls)).toHaveLength(1);
    });
  });

  it('refreshes the panel silently: no « Recherche… » pill, the cards stay where they are', async () => {
    let answers = 0;
    let release: (() => void) | undefined;
    mockApi({
      'GET /api/v1/walks': async () => {
        answers += 1;
        if (answers === 2) await new Promise<void>((resolve) => (release = resolve));
        return ok([lake]);
      },
    });
    await open('panel');
    await screen.findByText(lake.title);
    const searching = () => screen.queryByRole('progressbar', { name: t.discover.searching });
    expect(searching()).toBeNull();
    const before = screen.getByTestId('walks-panel-list').props.data;

    // The refresh starts and stays pending well past the delay of the pill.
    await act(() => jest.advanceTimersByTimeAsync(MAP_AUTO_REFRESH_MS));
    expect(answers).toBe(2);
    await act(() => jest.advanceTimersByTimeAsync(2000));
    expect(searching()).toBeNull();

    await act(async () => release?.());
    expect(screen.getByText(lake.title)).toBeTruthy();
    // Same walks: the list is the very same array, nothing was rebuilt.
    expect(screen.getByTestId('walks-panel-list').props.data).toBe(before);
    expect(searching()).toBeNull();
  });

  it('still shows the « Recherche… » pill when the map moves to a new area', async () => {
    let release: (() => void) | undefined;
    let answers = 0;
    mockApi({
      'GET /api/v1/walks': async () => {
        answers += 1;
        if (answers === 2) await new Promise<void>((resolve) => (release = resolve));
        return ok([lake]);
      },
    });
    await open('panel');
    await screen.findByText(lake.title);

    await act(async () =>
      screen.getByTestId('walks-map').props.onRegionChangeComplete({
        latitude: 47.9,
        longitude: 7.5,
        latitudeDelta: 0.1,
        longitudeDelta: 0.1,
      }),
    );
    await act(() => jest.advanceTimersByTimeAsync(2000));
    expect(screen.getByRole('progressbar', { name: t.discover.searching })).toBeTruthy();

    await act(async () => release?.());
    await waitFor(() =>
      expect(screen.queryByRole('progressbar', { name: t.discover.searching })).toBeNull(),
    );
  });

  it('retries a failed refresh every 30 seconds, ahead of the minute', async () => {
    let failing = false;
    const { calls } = mockApi({
      'GET /api/v1/walks': () =>
        failing ? problemResponse(429, 'rate_limit.exceeded') : ok([lake]),
    });
    await open('panel');
    await screen.findByText(lake.title);
    expect(searchCalls(calls)).toHaveLength(1);

    failing = true;
    await act(() => jest.advanceTimersByTimeAsync(MAP_AUTO_REFRESH_MS));
    await waitFor(() => expect(searchCalls(calls)).toHaveLength(2));
    expect(await screen.findByTestId('stale-notice')).toBeTruthy();

    // The API is back: the next try is half a minute after the failure, not a minute.
    failing = false;
    await act(() => jest.advanceTimersByTimeAsync(STALE_SEARCH_RETRY_MS));
    await waitFor(() => expect(searchCalls(calls)).toHaveLength(3));
    await waitFor(() => expect(screen.queryByTestId('stale-notice')).toBeNull());
    expect(screen.getByText(lake.title)).toBeTruthy();
  });

  it('keeps the pull-to-refresh of the « Liste » view, and its count', async () => {
    const { calls } = mockApi({ 'GET /api/v1/walks': () => ok([lake]) });
    await open('list');
    await screen.findByText(lake.title);
    expect(screen.getByText('1 balade')).toBeTruthy();

    const list = screen.getByTestId('walks-list');
    await act(async () => list.props.refreshControl.props.onRefresh());

    await waitFor(() => expect(searchCalls(calls)).toHaveLength(2));
    expect(screen.queryByRole('button', { name: /Actualiser/ })).toBeNull();
  });

  it('has no pull-to-refresh in the panel (it would capture the drag that lowers it)', async () => {
    mockApi({ 'GET /api/v1/walks': () => ok([lake]) });
    await open('panel');
    await screen.findByText(lake.title);

    expect(screen.getByTestId('walks-panel-list').props.refreshControl).toBeUndefined();
  });
});

describe.each(['panel', 'list'] as const)('« %s » view, « Filtres » pill and sheet', (view) => {
  const sizeRadio = (name: string) => within(filtersSheet()!).getByRole('radio', { name });
  const badge = () => screen.getByTestId('filters-badge', { includeHiddenElements: true });

  it('has one row: the « Filtres » pill first, then the chips, and no period or size pill', async () => {
    mockApi({ 'GET /api/v1/walks': () => ok([lake]) });
    await open(view);
    await screen.findByText(lake.title);

    expect(filtersPill()).toHaveAccessibleName(t.filters.pill);
    expect(screen.queryByTestId('filters-badge')).toBeNull();
    expect(screen.queryByTestId('filter-period')).toBeNull();
    expect(screen.queryByTestId('filter-size')).toBeNull();
    // The same row holds the pill and every chip, the pill first.
    const row = screen.getAllByTestId('map-filter-chips').at(-1)!;
    expect(within(row).getByTestId('filters-pill')).toBeTruthy();
    const ids = within(row)
      .getAllByTestId(/^(filters-pill|map-chip-)/)
      .map((node) => node.props.testID);
    expect(ids).toEqual([
      'filters-pill',
      'map-chip-all',
      'map-chip-walks',
      'map-chip-carers',
      'map-chip-business',
      'map-chip-clubs',
      'map-chip-requests',
    ]);
    expect(filtersSheet()).toBeNull();
    expect(menuOpen()).toBe(false);
  });

  it('shows the distance pill only in the « Liste » view', async () => {
    mockApi({ 'GET /api/v1/walks': () => ok([lake]) });
    await open(view);
    await screen.findByText(lake.title);

    if (view === 'list') {
      expect(pill('filter-radius')).toHaveAccessibleName('Distance, 10 km');
      await openMenu('filter-radius');
      expect(screen.getByRole('menuitem', { name: '10 km' })).toBeSelected();
    } else {
      expect(screen.queryByTestId('filter-radius')).toBeNull();
    }
  });

  it('opens a sheet with « Mon chien » first, then « Balades » and « Gardes », the defaults checked', async () => {
    mockApi({ 'GET /api/v1/walks': () => ok([lake]) });
    await open(view);
    await screen.findByText(lake.title);

    expect(filtersPill()).toBeCollapsed();
    await openFilters();
    expect(filtersPill()).toBeExpanded();
    const sheet = within(filtersSheet()!);
    expect(sheet.getByRole('header', { name: t.filters.title })).toBeTruthy();
    const sections = ['dog', 'walks', 'care'].map((id) =>
      screen.getByTestId(`filters-section-${id}`),
    );
    expect(within(sections[0]!).getByRole('header', { name: t.filters.dogTitle })).toBeTruthy();
    expect(within(sections[1]!).getByRole('header', { name: t.filters.walksTitle })).toBeTruthy();
    // The size is a general filter: it is not under « Balades », and says whom it applies to.
    expect(within(sections[0]!).getByText(t.filters.dogHint)).toBeTruthy();
    expect(
      within(sections[0]!)
        .getAllByRole('radio')
        .map((chip) => chip.props.accessibilityLabel),
    ).toEqual([t.discover.sizeAll, 'Petit', 'Moyen', 'Grand']);
    expect(
      within(sections[1]!)
        .getAllByRole('radio')
        .map((chip) => chip.props.accessibilityLabel),
    ).toEqual([t.discover.periodToday, t.discover.periodWeek, t.discover.periodAll]);
    // « Gardes »: the kind of care, several at once, none by default.
    expect(within(sections[2]!).getByRole('header', { name: t.filters.careTitle })).toBeTruthy();
    expect(within(sections[2]!).getByText(t.filters.careHint)).toBeTruthy();
    const careChips = within(sections[2]!).getAllByRole('checkbox');
    expect(careChips.map((chip) => chip.props.accessibilityLabel)).toEqual([
      'Promenade',
      'Garde à la journée',
      'Garde avec nuits',
    ]);
    for (const chip of careChips) expect(chip).not.toBeChecked();
    expect(sizeRadio(t.discover.sizeAll)).toBeSelected();
    expect(sizeRadio(t.discover.periodWeek)).toBeSelected();
    expect(sheet.getByText(t.filters.scopeHint)).toBeTruthy();
    // Nothing to say about hidden walks while their chip is lit (« Tout »).
    expect(screen.queryByTestId('filters-note-walks')).toBeNull();
  });

  it('applies a choice at once to GET /walks and shows it on the badge', async () => {
    const { calls } = mockApi({ 'GET /api/v1/walks': () => ok([lake]) });
    await open(view);
    await screen.findByText(lake.title);
    const haptics = jest.requireMock('expo-haptics') as { selectionAsync: jest.Mock };
    haptics.selectionAsync.mockClear();

    await openFilters();
    await fireEvent.press(sizeRadio('Moyen'));
    // The sheet stays open: choices apply as they are made.
    expect(filtersSheet()).toBeTruthy();
    await waitFor(() => expect(lastSearch(calls).size).toBe('Medium'));
    expect(sizeRadio('Moyen')).toBeSelected();
    expect(sizeRadio(t.discover.sizeAll)).not.toBeSelected();
    expect(haptics.selectionAsync).toHaveBeenCalled();
    expect(filtersPill()).toHaveAccessibleName('Filtres, 1 actif');
    expect(badge()).toHaveTextContent('1');

    await fireEvent.press(sizeRadio(t.discover.periodToday));
    await waitFor(() => expect(lastSearch(calls).to).toBeDefined());
    expect(filtersPill()).toHaveAccessibleName('Filtres, 2 actifs');
    expect(badge()).toHaveTextContent('2');
    await closeFilters();

    // Back to the defaults: no badge any more (the results of these searches are cached).
    await chooseFilter(t.discover.sizeAll);
    await chooseFilter(t.discover.periodWeek);
    expect(screen.queryByTestId('filters-badge')).toBeNull();
    expect(filtersPill()).toHaveAccessibleName(t.filters.pill);
  });

  it('resets every filter with « Réinitialiser »', async () => {
    const { calls } = mockApi({ 'GET /api/v1/walks': () => ok([lake]) });
    await open(view);
    await screen.findByText(lake.title);
    const defaults = lastSearch(calls);

    await openFilters();
    expect(screen.getByTestId('filters-reset')).toBeDisabled();
    // The disabled look of a `TextLink`: a muted label, not a lowered opacity.
    const resetColor = () =>
      StyleSheet.flatten(screen.getByText(t.filters.reset).props.style).color;
    expect(resetColor()).toBe(lightTheme.colors.textMuted);
    await fireEvent.press(sizeRadio('Petit'));
    expect(resetColor()).toBe(lightTheme.colors.primary);
    await fireEvent.press(sizeRadio(t.discover.periodAll));
    await waitFor(() => expect(lastSearch(calls)).toMatchObject({ size: 'Small' }));
    expect(lastSearch(calls).to).toBeUndefined();

    await fireEvent.press(screen.getByTestId('filters-reset'));
    // The searches of the defaults are cached: the choices are what changes on screen.
    expect(lastSearch(calls)).toMatchObject({ lat: defaults.lat, lng: defaults.lng });
    expect(sizeRadio(t.discover.sizeAll)).toBeSelected();
    expect(sizeRadio(t.discover.periodWeek)).toBeSelected();
    expect(screen.queryByTestId('filters-badge')).toBeNull();
    expect(screen.getByTestId('filters-reset')).toBeDisabled();
  });

  it('closes with the main button, which gives the number of results', async () => {
    mockApi({ 'GET /api/v1/walks': () => ok([lake, forest]) });
    await open(view);
    await screen.findByText(lake.title);

    await openFilters();
    expect(screen.getByTestId('filters-done')).toHaveAccessibleName('Voir 2 résultats');
    await closeFilters();
    expect(filtersPill()).toBeCollapsed();
  });

  it('says « Voir les résultats » while the first search has not answered', async () => {
    mockApi({ 'GET /api/v1/walks': () => new Promise<Response>(() => {}) });
    await open(view);
    await openFilters();
    expect(screen.getByTestId('filters-done')).toHaveAccessibleName(t.filters.showResultsPending);
  });

  it('counts the places too, and says so with the singular for one result', async () => {
    mockApi({
      'GET /api/v1/walks': () => ok([]),
      'GET /api/v1/places': () => ok([placeResult()]),
    });
    await open(view);
    await screen.findByText(placeResult().title);
    await openFilters();
    expect(screen.getByTestId('filters-done')).toHaveAccessibleName('Voir 1 résultat');
  });

  it('keeps every chip and section when the chips change, with a note about hidden walks', async () => {
    const { calls } = mockApi({
      'GET /api/v1/walks': () => ok([lake]),
      'GET /api/v1/places': () => ok([placeResult()]),
    });
    await open(view);
    await screen.findByText(lake.title);
    const walkSearches = searchCalls(calls).length;

    await fireEvent.press(screen.getByTestId('map-chip-business'));
    await waitFor(() => expect(screen.queryByText(lake.title)).toBeNull());
    // The row is the same: pill and all the chips.
    for (const id of ['all', 'walks', 'carers', 'business', 'clubs', 'requests']) {
      expect(screen.getByTestId(`map-chip-${id}`)).toBeTruthy();
    }
    expect(filtersPill()).toBeTruthy();

    // The sheet keeps its two sections; only the period (a walk filter) gets the note.
    await openFilters();
    expect(screen.getByTestId('filters-section-dog')).toBeTruthy();
    expect(screen.getByTestId('filters-section-walks')).toBeTruthy();
    expect(
      within(screen.getByTestId('filters-section-walks')).getByText(t.filters.walksHiddenNote),
    ).toBeTruthy();
    expect(screen.queryByTestId('filters-note-dog')).toBeNull();
    // Filters still work: nothing is searched for walks while they are hidden.
    await fireEvent.press(sizeRadio('Petit'));
    expect(filtersPill()).toHaveAccessibleName('Filtres, 1 actif');
    expect(searchCalls(calls)).toHaveLength(walkSearches);
    await closeFilters();

    // Walks lit again: the note goes, and the choice reaches GET /walks.
    await fireEvent.press(screen.getByTestId('map-chip-walks'));
    await waitFor(() => expect(lastSearch(calls).size).toBe('Small'));
    await openFilters();
    expect(screen.queryByTestId('filters-note-walks')).toBeNull();
  });

  const placesQueries = (calls: { method: string; path: string }[]) =>
    calls
      .filter((c) => c.method === 'GET' && c.path.startsWith('/api/v1/places'))
      .map((c) => new URL(`http://x${c.path}`).searchParams);

  it('sends the dog size to GET /places, and shows the carers the server answers', async () => {
    let answer = [carerPlace(), placeResult()];
    const { calls } = mockApi({
      'GET /api/v1/walks': () => ok([lake]),
      'GET /api/v1/places': () => ok(answer),
    });
    await open(view);
    await screen.findByText(carerPlace().title);
    // Nothing sent while the size is left at its default.
    for (const params of placesQueries(calls)) expect(params.has('size')).toBe(false);

    // The server keeps the carer out: the app does not put it back, nor filter by itself.
    answer = [placeResult()];
    await chooseFilter('Grand');
    await waitFor(() => expect(placesQueries(calls).at(-1)!.get('size')).toBe('Large'));
    await waitFor(() => expect(screen.queryByText(carerPlace().title)).toBeNull());
    expect(screen.getByText(placeResult().title)).toBeTruthy();

    // A carer the server does return stays, whatever the card says.
    answer = [carerPlace(), placeResult()];
    await chooseFilter('Petit');
    await waitFor(() => expect(placesQueries(calls).at(-1)!.get('size')).toBe('Small'));
    expect(await screen.findByText(carerPlace().title)).toBeTruthy();
  });

  it('sends the kinds of care to GET /places, counts them on the badge and resets them', async () => {
    const { calls } = mockApi({
      'GET /api/v1/walks': () => ok([lake]),
      'GET /api/v1/places': () => ok([carerPlace()]),
    });
    await open(view);
    await screen.findByText(carerPlace().title);
    for (const params of placesQueries(calls)) expect(params.has('careKinds')).toBe(false);

    const sheet = await openFilters();
    await fireEvent.press(sheet.getByRole('checkbox', { name: 'Garde avec nuits' }));
    await fireEvent.press(sheet.getByRole('checkbox', { name: 'Promenade' }));
    // Comma-separated, in the API's order whatever the order of the taps.
    await waitFor(() =>
      expect(placesQueries(calls).at(-1)!.get('careKinds')).toBe('OneOffWalk,OvernightCare'),
    );
    expect(sheet.getByRole('checkbox', { name: 'Promenade' })).toBeChecked();
    expect(sheet.getByRole('checkbox', { name: 'Garde à la journée' })).not.toBeChecked();
    // One group is one active filter, however many kinds it holds.
    expect(filtersPill()).toHaveAccessibleName('Filtres, 1 actif');
    // The walk search ignores the kinds of care.
    expect(lastSearch(calls).careKinds).toBeUndefined();

    // Untoggled: back to the kinds left (that search is cached, so only the sheet shows it).
    await fireEvent.press(sheet.getByRole('checkbox', { name: 'Promenade' }));
    expect(sheet.getByRole('checkbox', { name: 'Promenade' })).not.toBeChecked();
    expect(sheet.getByRole('checkbox', { name: 'Garde avec nuits' })).toBeChecked();

    await fireEvent.press(screen.getByTestId('filters-reset'));
    expect(sheet.getByRole('checkbox', { name: 'Garde avec nuits' })).not.toBeChecked();
    expect(screen.queryByTestId('filters-badge')).toBeNull();
    expect(screen.getByTestId('filters-reset')).toBeDisabled();
  });

  it('closes with the Android back button, changing nothing', async () => {
    const { calls } = mockApi({ 'GET /api/v1/walks': () => ok([lake]) });
    await open(view);
    await screen.findByText(lake.title);
    const searches = searchCalls(calls).length;

    const listen = jest.spyOn(BackHandler, 'addEventListener');
    await openFilters();
    const handler = listen.mock.calls.filter(([event]) => event === 'hardwareBackPress').at(-1)![1];
    await act(async () => {
      expect((handler as () => boolean)()).toBe(true);
    });
    await waitFor(() => expect(filtersSheet()).toBeNull());
    expect(searchCalls(calls)).toHaveLength(searches);
  });
});

describe.each(['panel', 'list'] as const)('« %s » view, Agenda button', (view) => {
  const agenda = () =>
    screen.getAllByRole('button', { name: new RegExp(`^${t.agenda.buttonA11y}`) });

  it('has no « + » of its own in the header and a calendar button that opens the Agenda', async () => {
    mockApi({ 'GET /api/v1/walks': () => ok([lake]), 'GET /api/v1/me/dogs': () => ok([testDog]) });
    await open(view);
    await screen.findByText(lake.title);
    await act(async () => {});

    // The only « Créer » is the centre button of the tab bar, not one in the map's header.
    expect(screen.queryByTestId('create-button')).toBeNull();
    expect(screen.getAllByRole('button', { name: t.create.title })).toHaveLength(1);
    expect(screen.getByTestId('create-tab-button')).toBeTruthy();
    expect(agenda()).toHaveLength(1);
    await fireEvent.press(agenda()[0]!);
    await waitFor(() => expect(screen).toHavePathname('/agenda'));
  });
});

describe('the filters, when the view changes in the profile', () => {
  it('are kept from the panel to the list and back', async () => {
    const { calls } = mockApi({ 'GET /api/v1/walks': () => ok([lake]) });
    await open('panel');
    await screen.findByText(lake.title);
    await chooseFilter('Petit');
    await chooseFilter(t.discover.periodAll);

    await act(() => setDiscoverLayout('list'));
    expect(await screen.findByRole('button', { name: t.discover.showMapA11y })).toBeTruthy();
    expect(filtersPill()).toHaveAccessibleName('Filtres, 2 actifs');
    await waitFor(() => expect(lastSearch(calls)).toMatchObject({ size: 'Small', radiusKm: '10' }));
    expect(lastSearch(calls).to).toBeUndefined();
    await choose('filter-radius', '25 km');

    await act(() => setDiscoverLayout('panel'));
    expect(await screen.findByTestId('bottom-sheet')).toBeTruthy();
    expect(filtersPill()).toHaveAccessibleName('Filtres, 2 actifs');
    await act(() => setDiscoverLayout('list'));
    expect(await screen.findByRole('button', { name: t.discover.showMapA11y })).toBeTruthy();
    expect(pill('filter-radius')).toHaveAccessibleName('Distance, 25 km');
  });
});

describe('« Liste » view, full-screen map', () => {
  it('has the same « Filtres » pill and chips, without the distance (the map follows its area)', async () => {
    const { calls } = mockApi({ 'GET /api/v1/walks': () => ok([lake]) });
    await open('list');
    await screen.findByText(lake.title);
    await fireEvent.press(screen.getByRole('button', { name: t.discover.showMapA11y }));
    await screen.findByLabelText(t.discover.mapLabel);

    // Only the map's row is shown: the list is hidden under it.
    expect(screen.queryAllByTestId('filter-radius')).toHaveLength(0);
    // Only the map's row is shown: the list's is hidden under it.
    expect(screen.getAllByTestId('filters-pill')).toHaveLength(1);
    await chooseFilter('Petit');
    await waitFor(() => expect(lastSearch(calls).size).toBe('Small'));
    // The map's own sheet counts what the map shows.
    await openFilters();
    expect(screen.getByTestId('filters-done')).toHaveAccessibleName('Voir 1 résultat');
    await closeFilters();
  });
});

describe.each(['panel', 'list'] as const)('« %s » view, « Ma position » button', (view) => {
  const animateToRegion = () =>
    (jest.requireMock('react-native-maps') as { __animateToRegion: jest.Mock }).__animateToRegion;
  const locateButtons = () => screen.queryAllByRole('button', { name: t.discover.locate });

  /** The map of the view: the panel's, or the full-screen one behind the « Carte » button. */
  async function showMap() {
    mockApi({ 'GET /api/v1/walks': () => ok([lake]) });
    await open(view);
    await screen.findByText(lake.title);
    if (view === 'list') {
      expect(locateButtons()).toHaveLength(0);
      await fireEvent.press(screen.getByRole('button', { name: t.discover.showMapA11y }));
      await screen.findByLabelText(t.discover.mapLabel);
    }
  }

  it('recentres the map on the user', async () => {
    await showMap();
    expect(locateButtons()).toHaveLength(1);
    animateToRegion().mockClear();

    await fireEvent.press(locateButtons()[0]!);

    expect(animateToRegion()).toHaveBeenCalledTimes(1);
    expect(animateToRegion()).toHaveBeenCalledWith(
      expect.objectContaining({ latitude: 47.6234, longitude: 7.2376 }),
      expect.any(Number),
    );
  });

  it('is not shown when the location is refused', async () => {
    jest.mocked(Location.requestForegroundPermissionsAsync).mockResolvedValue({
      granted: false,
    } as never);
    await showMap();

    expect(locateButtons()).toHaveLength(0);
  });

  it('is not shown when the position is unavailable', async () => {
    jest.mocked(Location.getLastKnownPositionAsync).mockResolvedValueOnce(null);
    jest.mocked(Location.getCurrentPositionAsync).mockResolvedValueOnce(null as never);
    await showMap();

    expect(locateButtons()).toHaveLength(0);
  });
});

describe('« Panneau » view, a position refined after the first one', () => {
  const animateToRegion = () =>
    (jest.requireMock('react-native-maps') as { __animateToRegion: jest.Mock }).__animateToRegion;
  const at = (latitude: number, longitude: number) =>
    ({ coords: { latitude, longitude } }) as Location.LocationObject;

  /** The last known position is Mulhouse's area; the fresh reading answers when `refine` is called. */
  async function openWithRefinement() {
    let refine!: (position: Location.LocationObject) => void;
    jest.mocked(Location.getLastKnownPositionAsync).mockResolvedValueOnce(at(47.5, 7.2));
    jest.mocked(Location.getCurrentPositionAsync).mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          refine = resolve;
        }),
    );
    const { calls } = mockApi({ 'GET /api/v1/walks': () => ok([lake]) });
    await open('panel');
    await screen.findByText(lake.title);
    // The search started with the last known position, before the fresh one answered.
    expect(searchCalls(calls)).toHaveLength(1);
    expect(lastSearch(calls)).toMatchObject({ lat: '47.5', lng: '7.2' });
    animateToRegion().mockClear();
    return {
      calls,
      refine: (position: Location.LocationObject) => act(async () => refine(position)),
    };
  }

  it('recentres the map and follows with the search while the person has not moved it', async () => {
    const { calls, refine } = await openWithRefinement();

    await refine(at(47.9, 7.5));

    expect(animateToRegion()).toHaveBeenCalledTimes(1);
    expect(animateToRegion()).toHaveBeenCalledWith(
      expect.objectContaining({ latitude: 47.9, longitude: 7.5 }),
      expect.any(Number),
    );
    await waitFor(() => expect(lastSearch(calls)).toMatchObject({ lat: '47.9', lng: '7.5' }));
  });

  it('does not recentre a fresh position within 500 m', async () => {
    const { calls, refine } = await openWithRefinement();

    await refine(at(47.501, 7.2));

    expect(animateToRegion()).not.toHaveBeenCalled();
    expect(searchCalls(calls)).toHaveLength(1);
  });

  it('leaves the map where the person dragged it', async () => {
    const { calls, refine } = await openWithRefinement();
    await act(async () => screen.getByTestId('walks-map').props.onPanDrag({}));

    await refine(at(47.9, 7.5));
    await act(() => jest.advanceTimersByTimeAsync(2000));

    expect(animateToRegion()).not.toHaveBeenCalled();
    expect(lastSearch(calls)).toMatchObject({ lat: '47.5', lng: '7.2' });
  });

  it('leaves the map where the person moved it with a gesture (Google Maps)', async () => {
    const { calls, refine } = await openWithRefinement();
    const region = { latitude: 47.6, longitude: 7.3, latitudeDelta: 0.1, longitudeDelta: 0.1 };
    await act(async () =>
      screen.getByTestId('walks-map').props.onRegionChangeComplete(region, { isGesture: true }),
    );

    await refine(at(47.9, 7.5));
    await act(() => jest.advanceTimersByTimeAsync(2000));

    expect(animateToRegion()).not.toHaveBeenCalled();
    expect(lastSearch(calls)).toMatchObject({ lat: '47.6', lng: '7.3' });
  });

  it('follows the refinement after the map only finished its own animation', async () => {
    const { calls, refine } = await openWithRefinement();
    const region = { latitude: 47.5, longitude: 7.2, latitudeDelta: 0.08, longitudeDelta: 0.08 };
    await act(async () =>
      screen.getByTestId('walks-map').props.onRegionChangeComplete(region, { isGesture: false }),
    );

    await refine(at(47.9, 7.5));

    expect(animateToRegion()).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(lastSearch(calls)).toMatchObject({ lat: '47.9', lng: '7.5' }));
  });
});

describe('« Panneau » view, « Ma position » button and the panel', () => {
  it('stays over the map at the low and middle positions, and gives way at the high one', async () => {
    mockApi({ 'GET /api/v1/walks': () => ok([lake]) });
    await open('panel');
    await screen.findByText(lake.title);
    const locate = () => screen.queryByRole('button', { name: t.discover.locate });

    expect(locate()).toBeTruthy(); // middle
    await fireEvent.press(screen.getByTestId('panel-grabber')); // high
    expect(locate()).toBeNull();
    expect(
      screen.getByTestId('locate-anchor', { includeHiddenElements: true }).props.pointerEvents,
    ).toBe('none');
    await fireEvent.press(screen.getByTestId('panel-grabber')); // low
    expect(locate()).toBeTruthy();
    expect(
      screen.getByTestId('locate-anchor', { includeHiddenElements: true }).props.pointerEvents,
    ).toBe('box-none');
  });
});

describe('a search that is full, or that failed', () => {
  /** 100 walks, the API's maximum for one search. */
  const fullPage = Array.from({ length: 100 }, (_, i) =>
    walkResult({
      id: `a1a1a1a1-0000-4000-8000-${String(i + 1).padStart(12, '0')}`,
      title: `Balade ${i + 1}`,
    }),
  );

  it('says the list is partial, not that the area holds exactly 100 walks (panel)', async () => {
    mockApi({ 'GET /api/v1/walks': () => ok(fullPage) });
    await open('panel');

    expect(await screen.findByText('100 balades affichées : zoome pour affiner')).toBeTruthy();
    expect(screen.getByTestId('panel-count').props.accessibilityLabel).toContain('100+ balades');
    expect(screen.queryByText('100 balades')).toBeNull();
  });

  it('says the list is partial (list view)', async () => {
    mockApi({ 'GET /api/v1/walks': () => ok(fullPage) });
    await open('list');

    expect(
      await screen.findByText(
        '100 balades affichées : choisis une distance plus courte pour affiner',
      ),
    ).toBeTruthy();
    expect(screen.queryByText('100 balades')).toBeNull();
  });

  it('still counts a search below the maximum as the whole area, without the partial footer', async () => {
    mockApi({ 'GET /api/v1/walks': () => ok(fullPage.slice(0, 99)) });
    await open('panel');
    await screen.findByText('Balade 1');

    expect(screen.getByTestId('panel-count').props.accessibilityLabel).toContain('99 balades');
    expect(screen.queryByTestId('panel-capped')).toBeNull();
    expect(screen.queryByText(/affichées/)).toBeNull();
  });

  it('shows the partial footer under the list of a full search', async () => {
    mockApi({ 'GET /api/v1/walks': () => ok(fullPage) });
    await open('panel');
    await screen.findByText('Balade 1');

    expect(screen.getByTestId('panel-capped')).toHaveTextContent(
      '100 balades affichées : zoome pour affiner',
    );
  });

  it('says nothing in the caption, and does not announce « Aucune balade », when the search failed', async () => {
    mockApi({ 'GET /api/v1/walks': () => problemResponse(400, 'validation.failed') });
    await open('panel');

    await screen.findAllByRole('button', { name: t.common.retry });
    expect(screen.getByTestId('panel-count').props.accessibilityLabel).toBeUndefined();
    // The empty-area title and caption are only for an area that really is empty.
    expect(screen.queryByText(t.discover.emptyTitle)).toBeNull();
    expect(screen.queryByText(t.discover.noWalkCount)).toBeNull();
  });
});

describe('API out of reach while earlier walks are shown', () => {
  /** A search that works once, then fails like a refused or unreachable server (no retry for a 429). */
  function flaky() {
    let failing = false;
    mockApi({
      'GET /api/v1/walks': () =>
        failing ? problemResponse(429, 'rate_limit.exceeded') : ok([lake]),
    });
    return (value: boolean) => {
      failing = value;
    };
  }
  const stale = /^Impossible d’actualiser : ces balades datent de \d{2}:\d{2}\.$/;

  it('panel: says the walks are old when the refresh fails, and forgets it once it works', async () => {
    const setFailing = flaky();
    await open('panel');
    await screen.findByText(lake.title);
    expect(screen.queryByTestId('stale-notice')).toBeNull();

    setFailing(true);
    await act(() => jest.advanceTimersByTimeAsync(MAP_AUTO_REFRESH_MS));
    expect(await screen.findByText(stale)).toBeTruthy();
    // The old walks stay: the notice does not replace them.
    expect(screen.getByText(lake.title)).toBeTruthy();
    expect(screen.getByTestId('panel-count').props.accessibilityLabel).toContain('1 balade');

    setFailing(false);
    await act(() => jest.advanceTimersByTimeAsync(STALE_SEARCH_RETRY_MS));
    await waitFor(() => expect(screen.queryByTestId('stale-notice')).toBeNull());
  });

  it('list: says the walks are old when the refresh fails, and forgets it once it works', async () => {
    const setFailing = flaky();
    await open('list');
    await screen.findByText(lake.title);
    expect(screen.queryByTestId('stale-notice')).toBeNull();

    const onRefresh = () => {
      const { refreshControl } = screen.getByTestId('walks-list').props as {
        refreshControl: { props: { onRefresh: () => Promise<void> } };
      };
      return act(() => refreshControl.props.onRefresh());
    };
    setFailing(true);
    await onRefresh();
    expect(await screen.findByText(stale)).toBeTruthy();
    expect(screen.getByText(lake.title)).toBeTruthy();

    setFailing(false);
    await onRefresh();
    await waitFor(() => expect(screen.queryByTestId('stale-notice')).toBeNull());
  });

  it('shows no such notice when nothing was ever loaded (the error state speaks)', async () => {
    mockApi({ 'GET /api/v1/walks': () => problemResponse(429, 'rate_limit.exceeded') });
    await open('panel');
    expect(await screen.findAllByRole('button', { name: t.common.retry })).not.toHaveLength(0);
    expect(screen.queryByTestId('stale-notice')).toBeNull();
  });
});

describe('empty area (panel)', () => {
  it('says « Aucune balade » in the caption and « Aucune balade dans cette zone » as the title', async () => {
    mockApi({ 'GET /api/v1/walks': () => ok([]) });
    await open('panel');
    expect(await screen.findByText(t.discover.emptyMessage)).toBeTruthy();
    expect(screen.getByTestId('panel-count').props.accessibilityLabel).toContain(
      t.discover.noWalkCount,
    );
    expect(screen.getAllByText(t.discover.emptyTitle)).toHaveLength(1);
  });
});

describe('enlarged text (list view)', () => {
  it('keeps the last card clear of the « Carte » button, whatever its height', async () => {
    mockApi({ 'GET /api/v1/walks': () => ok([lake]) });
    await open('list');
    await screen.findByText(lake.title);
    const padding = () =>
      StyleSheet.flatten(screen.getByTestId('walks-list').props.contentContainerStyle)
        .paddingBottom as number;
    const initial = padding();
    // 52 + two margins at the normal size, and the floating tab bar (no bottom inset here).
    const bar = tabBarSpace(0);
    expect(initial).toBe(52 + 32 + bar);

    // Enlarged text makes the button taller: the list follows its measured height.
    await fireEvent(screen.getByTestId('map-button-anchor'), 'layout', {
      nativeEvent: { layout: { x: 0, y: 0, width: 300, height: 110 } },
    });
    await waitFor(() => expect(padding()).toBe(110 + 32 + bar));
  });

  it('puts the pills and chips on several lines instead of a row cut at the edge', async () => {
    mockApi({ 'GET /api/v1/walks': () => ok([lake]) });
    setFontScale(2.5);
    await open('list');
    await screen.findByText(lake.title);
    for (const row of [screen.getByTestId('filter-bar'), screen.getByTestId('map-filter-chips')]) {
      expect(StyleSheet.flatten(row.props.style).flexWrap).toBe('wrap');
      expect(row.props.horizontal).toBeUndefined();
    }
    // Every pill is still there, the « Filtres » pill with the chips.
    expect(within(screen.getByTestId('filter-bar')).getByTestId('filter-radius')).toBeTruthy();
    expect(within(screen.getByTestId('map-filter-chips')).getByTestId('filters-pill')).toBeTruthy();
  });

  it('caps the word of the floating « Carte » button, which covers the cards', async () => {
    mockApi({ 'GET /api/v1/walks': () => ok([lake]) });
    setFontScale(2.5);
    await open('list');
    await screen.findByText(lake.title);
    // Within the button: the tab's hidden title is « Carte » too.
    const button = screen.getByRole('button', { name: t.discover.showMapA11y });
    expect(within(button).getByText(t.discover.showMap).props.maxFontSizeMultiplier).toBe(1.5);
  });

  it('keeps the sideways row at the normal size', async () => {
    mockApi({ 'GET /api/v1/walks': () => ok([lake]) });
    await open('list');
    await screen.findByText(lake.title);
    expect(screen.getByTestId('filter-bar').props.horizontal).toBe(true);
    expect(screen.getByTestId('map-filter-chips').props.horizontal).toBe(true);
  });
});
