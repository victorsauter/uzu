import * as Location from 'expo-location';
import { router } from 'expo-router';
import { act, fireEvent, renderRouter, screen, waitFor, within } from 'expo-router/testing-library';
import * as SecureStore from 'expo-secure-store';
import { BackHandler, Keyboard, StyleSheet, TextInput } from 'react-native';
import * as Reanimated from 'react-native-reanimated';

import { sessionStore } from '@/auth/sessionStore';
import { tabBarSpace } from '@/components';
import { DISCOVER_LAYOUT_STORAGE_KEY, resetDiscoverLayout } from '@/discover/layoutPreference';
import { keyboardCover, SURFACE_SLIDE_MS } from '@/discover/MapSearch';
import { t } from '@/strings';
import {
  authResponse,
  placeResult,
  searchMember,
  searchOrganization,
  walkResult,
} from '@/test/fixtures';
import { setFontScale } from '@/test/fontScale';
import { mockApi, ok, problemResponse, type MockRequest } from '@/test/mockApi';
import { rowHeights } from '@/theme';

/**
 * The map search, in place (spec V2 §4.17, ADR 0054): no screen of its own.
 * In the panel, the field takes the focus with one tap and the panel rises,
 * the search replacing the list; « Annuler » puts everything back. Requests
 * only from 2 characters and after a pause, the sections, the category
 * shortcuts and their synonyms, localities from the phone's geocoder, the
 * states, and what a choice does. The « Liste » view and its full-screen map
 * search in place too, over themselves.
 */

const APP_DIR = './src/app';

const searchCalls = (calls: MockRequest[]) =>
  calls.filter((c) => c.method === 'GET' && c.path.startsWith('/api/v1/search'));
const placesCalls = (calls: MockRequest[]) =>
  calls.filter((c) => c.path.startsWith('/api/v1/places'));
const params = (call: MockRequest) => new URL(`http://x${call.path}`).searchParams;

const geocodeAsync = Location.geocodeAsync as jest.Mock;
const reverseGeocodeAsync = Location.reverseGeocodeAsync as jest.Mock;
const getForegroundPermissionsAsync = Location.getForegroundPermissionsAsync as jest.Mock;
const animateToRegion = () =>
  (jest.requireMock('react-native-maps') as { __animateToRegion: jest.Mock }).__animateToRegion;

// The router test renderer runs on fake timers: time is advanced, not waited for.
const pause = (ms: number) =>
  act(async () => {
    await jest.advanceTimersByTimeAsync(ms);
  });

const milo = { id: 'd1d1d1d1-0000-4000-8000-000000000001', name: 'Milo' };
const nala = { id: 'd1d1d1d1-0000-4000-8000-000000000002', name: 'Nala' };
const kennel = searchOrganization();
const marie = searchMember({ isFriend: true, dogs: [milo, nala] });
const julien = searchMember({
  id: '6f1d3c1e-0000-4000-8000-000000000043',
  displayName: 'Julien Weber',
  mutualFriendsCount: 2,
});
const lake = walkResult();
const kennelPlace = placeResult();
const mulhouse = { latitude: 47.75, longitude: 7.34 };

/** The map's own searches, with whatever the test adds. */
function mockMap(routes: Parameters<typeof mockApi>[0] = {}) {
  return mockApi({
    'GET /api/v1/walks': () => ok([lake]),
    'GET /api/v1/places': () => ok([kennelPlace]),
    ...routes,
  });
}

async function openTab(layout: 'panel' | 'list' = 'panel') {
  await SecureStore.setItemAsync(DISCOVER_LAYOUT_STORAGE_KEY, layout);
  await sessionStore.set(authResponse());
  await renderRouter(APP_DIR, { initialUrl: '/' });
  await screen.findByText(lake.title);
}

/** The field in use: the last one (the list's own field stays mounted under its search). */
const input = () => screen.getAllByTestId('search-input').at(-1)!;
/** A tap on the field: it takes the focus. */
async function focusField() {
  await fireEvent(input(), 'focus');
}
/** Opens the panel view and its search. */
async function openSearch() {
  await openTab('panel');
  await focusField();
}
async function type(text: string) {
  await fireEvent.changeText(input(), text);
}

const sheet = () => screen.getByTestId('bottom-sheet');
const sheetPosition = () => sheet().props.accessibilityValue.now as number;
const grabber = () => screen.getByTestId('panel-grabber');
const searchShown = () => screen.queryByTestId('search-cancel') !== null;
const lit = (id: string) =>
  screen.getAllByTestId(`map-chip-${id}`).at(-1)!.props.accessibilityState?.selected === true;

beforeEach(() => {
  resetDiscoverLayout();
  geocodeAsync.mockReset().mockResolvedValue([]);
  reverseGeocodeAsync.mockReset().mockResolvedValue([{ city: 'Altkirch' }]);
});

afterEach(async () => {
  getForegroundPermissionsAsync.mockResolvedValue({ granted: true, status: 'granted' });
  await act(() => sessionStore.clear());
  jest.restoreAllMocks();
});

describe('the field of the panel', () => {
  it('is a real search field, with its label, a hint and a large enough target', async () => {
    mockMap();
    await openTab('panel');

    const field = input();
    expect(field.props.accessibilityRole).toBe('search');
    expect(field).toHaveAccessibleName(t.search.inputLabel);
    expect(field.props.accessibilityHint).toBe(t.search.fieldHint);
    expect(field.props.placeholder).toBe(t.search.placeholder);
    expect(field.props.returnKeyType).toBe('search');
    expect(field.props.maxLength).toBe(50);
    const capsule = StyleSheet.flatten(screen.getByTestId('search-field').props.style);
    expect(capsule.minHeight).toBeGreaterThanOrEqual(44);
    // At rest: no « Annuler », no cross.
    expect(searchShown()).toBe(false);
    expect(screen.queryByTestId('search-clear')).toBeNull();
  });

  it('grows with large text', async () => {
    mockMap();
    setFontScale(2);
    await openTab('panel');

    const capsule = StyleSheet.flatten(screen.getByTestId('search-field').props.style);
    expect(capsule.minHeight).toBeGreaterThanOrEqual(88);
  });

  it('opens the search in place with one tap: high position, categories, no navigation', async () => {
    const { calls } = mockMap();
    await openTab('panel');
    expect(sheetPosition()).toBe(1);

    await focusField();
    expect(screen).toHavePathname('/');
    expect(sheetPosition()).toBe(2);
    // The same field, now with « Annuler » at its right.
    expect(screen.getAllByTestId('search-input')).toHaveLength(1);
    expect(screen.getByRole('button', { name: t.search.cancel }).props.accessibilityHint).toBe(
      t.search.cancelHint,
    );
    // The categories replace the list; the chips and the caption give way.
    expect(screen.getByRole('header', { name: t.search.categories })).toBeTruthy();
    for (const label of ['Pensions', 'Éducateurs', 'Clubs', 'Gardiens', 'Balades']) {
      expect(screen.getByText(label)).toBeTruthy();
    }
    expect(screen.queryByText(lake.title)).toBeNull();
    expect(screen.queryByTestId('map-filter-chips')).toBeNull();
    expect(screen.queryByTestId('filters-pill')).toBeNull();
    expect(screen.queryByTestId('panel-count')).toBeNull();
    expect(screen.getByTestId('panel-grabber')).toBeTruthy();
    // The map stays, alive.
    expect(screen.getByTestId('walks-map')).toBeTruthy();
    expect(searchCalls(calls)).toHaveLength(0);
  });

  it('lets the sheet follow the keyboard to the top, stay put when it goes, and lower it on a drag', async () => {
    mockMap();
    await openTab('panel');

    expect(sheet().props.keyboardBehavior).toBe('extend');
    expect(sheet().props.keyboardBlurBehavior).toBe('none');
    expect(sheet().props.enableBlurKeyboardOnGesture).toBe(true);
    const results = () => screen.getByTestId('search-results');
    await focusField();
    expect(results().props.keyboardDismissMode).toBe('on-drag');
    expect(results().props.keyboardShouldPersistTaps).toBe('handled');
  });

  it('keeps the low position as tall as at rest while searching', async () => {
    mockMap();
    await openTab('panel');
    const pinned = () => screen.getByTestId('panel-pinned');
    const layout = (height: number) => ({ nativeEvent: { layout: { height } } });

    // The low position is the block plus the floating tab bar under it (no bottom inset here).
    const bar = tabBarSpace(0);
    await fireEvent(pinned(), 'layout', layout(160));
    expect(sheet().props.snapPoints[0]).toBe(160 + bar);
    await focusField();
    // Without the chips the block is shorter: the low position does not follow it.
    await fireEvent(pinned(), 'layout', layout(90));
    expect(sheet().props.snapPoints[0]).toBe(160 + bar);
  });
});

describe('« Annuler » in the panel', () => {
  it.each([
    ['middle', 0, 1],
    ['low', 2, 0],
  ])(
    'clears the text and puts the panel back at the %s position, on the list',
    async (_label, presses, position) => {
      const dismiss = jest.spyOn(Keyboard, 'dismiss');
      mockMap({ 'GET /api/v1/search': () => ok({ organizations: [kennel], members: [] }) });
      await openTab('panel');
      for (let i = 0; i < presses; i++) await fireEvent.press(grabber());
      expect(sheetPosition()).toBe(position);

      await focusField();
      expect(sheetPosition()).toBe(2);
      await type('pension');
      await screen.findByText(kennel.name);

      await fireEvent.press(screen.getByRole('button', { name: t.search.cancel }));
      expect(dismiss).toHaveBeenCalled();
      expect(sheetPosition()).toBe(position);
      expect(input().props.value).toBe('');
      expect(searchShown()).toBe(false);
      // The list is back, with its data, the chips and the caption. At the low position the body
      // is there but hidden under the tab bar, so it is looked up with the hidden elements too.
      const all = { includeHiddenElements: true };
      expect(screen.getByText(lake.title, all)).toBeTruthy();
      expect(screen.queryByTestId('search-results')).toBeNull();
      expect(screen.getByTestId('map-filter-chips')).toBeTruthy();
      expect(screen.getByTestId('panel-count', all).props.accessibilityLabel).toContain(
        '2 résultats',
      );
    },
  );

  it('is also what Android’s back button does', async () => {
    mockMap();
    await openTab('panel');
    const listen = jest.spyOn(BackHandler, 'addEventListener');
    await focusField();
    await type('pe');

    const handler = listen.mock.calls.filter(([event]) => event === 'hardwareBackPress').at(-1)![1];
    await act(async () => {
      expect((handler as () => boolean)()).toBe(true);
    });
    expect(searchShown()).toBe(false);
    expect(sheetPosition()).toBe(1);
    expect(input().props.value).toBe('');
  });
});

describe('moving the panel while searching', () => {
  it('lowers the keyboard on a drag down, and keeps the search and its text', async () => {
    const dismiss = jest.spyOn(Keyboard, 'dismiss');
    mockMap({ 'GET /api/v1/search': () => ok({ organizations: [kennel], members: [] }) });
    await openSearch();
    await type('pension');
    await screen.findByText(kennel.name);
    dismiss.mockClear();

    await fireEvent(sheet(), 'drag', 1);
    expect(dismiss).toHaveBeenCalled();
    expect(sheetPosition()).toBe(1);
    expect(searchShown()).toBe(true);
    expect(input().props.value).toBe('pension');
    // At the middle the results stay in view.
    expect(screen.getByTestId('search-content').props.accessibilityElementsHidden).toBe(false);
    expect(screen.getByText(kennel.name)).toBeTruthy();
  });

  it('hides the rows at the low position, and rises again when the field is focused', async () => {
    mockMap({ 'GET /api/v1/search': () => ok({ organizations: [kennel], members: [] }) });
    await openSearch();
    await type('pension');
    await screen.findByText(kennel.name);

    await fireEvent(sheet(), 'drag', 0);
    expect(sheetPosition()).toBe(0);
    const content = screen.getByTestId('search-content', { includeHiddenElements: true });
    expect(content.props.accessibilityElementsHidden).toBe(true);
    expect(content.props.importantForAccessibility).toBe('no-hide-descendants');
    expect(content.props.pointerEvents).toBe('none');
    expect(StyleSheet.flatten(content.props.style).opacity).toBe(0);
    // Only the field with its text and « Annuler »: no chips.
    expect(input().props.value).toBe('pension');
    expect(searchShown()).toBe(true);
    expect(screen.queryByTestId('map-filter-chips')).toBeNull();

    await focusField();
    expect(sheetPosition()).toBe(2);
    expect(screen.getByTestId('search-content').props.accessibilityElementsHidden).toBe(false);
  });

  it('closes the search when a marker of the map is tapped, and shows its card', async () => {
    mockMap({ 'GET /api/v1/places': () => ok([]) });
    await openSearch();
    await type('pe');
    await fireEvent(sheet(), 'drag', 1);

    await fireEvent.press(screen.getAllByTestId('map-marker')[0]!);
    expect(searchShown()).toBe(false);
    expect(input().props.value).toBe('');
    expect(
      screen.getByRole('button', { name: new RegExp(`^${t.walk.selected}, ${lake.title}`) }),
    ).toBeTruthy();
  });
});

describe('the search in the panel', () => {
  it('asks nothing under 2 characters, however long it waits', async () => {
    const { calls } = mockMap();
    await openSearch();

    await type('m');
    await pause(500);
    await type('  ');
    await pause(500);
    expect(searchCalls(calls)).toHaveLength(0);
    // One character keeps the shortcuts on screen.
    expect(screen.getByText('Pensions')).toBeTruthy();
  });

  it('waits for a pause in the typing, then sends the trimmed text once, with the known position', async () => {
    const { calls } = mockMap({
      'GET /api/v1/search': () => ok({ organizations: [kennel], members: [] }),
    });
    await openSearch();

    await type('co');
    await type('col');
    await type('  coll ');
    expect(searchCalls(calls)).toHaveLength(0);
    expect(await screen.findByText(kennel.name)).toBeTruthy();

    expect(searchCalls(calls)).toHaveLength(1);
    const query = params(searchCalls(calls)[0]!);
    expect(query.get('q')).toBe('coll');
    // The device position the jest setup grants (the last known one), as a pair.
    expect(query.get('lat')).toBe('47.6234');
    expect(query.get('lng')).toBe('7.2376');
    expect(query.has('limit')).toBe(false);
  });

  it('never asks for the position, and sends none without the permission', async () => {
    getForegroundPermissionsAsync.mockResolvedValue({ granted: false, status: 'denied' });
    const requestPermission = Location.requestForegroundPermissionsAsync as jest.Mock;
    const { calls } = mockMap({
      'GET /api/v1/search': () =>
        ok({ organizations: [searchOrganization({ distanceMeters: null })], members: [] }),
    });
    await openTab('panel');
    requestPermission.mockClear();
    await focusField();

    await type('pension');
    await screen.findByText(kennel.name);
    expect(params(searchCalls(calls)[0]!).has('lat')).toBe(false);
    expect(params(searchCalls(calls)[0]!).has('lng')).toBe(false);
    expect(requestPermission).not.toHaveBeenCalled();
  });

  it('shows the professionals and the people, each section under its header', async () => {
    mockMap({
      'GET /api/v1/search': () => ok({ organizations: [kennel], members: [marie, julien] }),
    });
    await openSearch();
    await type('ma');

    const panel = within(sheet());
    expect(await panel.findByRole('header', { name: t.search.professionals })).toBeTruthy();
    expect(panel.getByRole('header', { name: t.search.people })).toBeTruthy();
    expect(panel.queryByRole('header', { name: t.search.places })).toBeNull();
    expect(panel.queryByRole('header', { name: t.search.categories })).toBeNull();

    // « {kind} · {city} · {distance} »
    expect(panel.getByText('Pension · Altkirch · 3,2 km')).toBeTruthy();
    // « Ami » or the friends in common, then « avec {dogs} ».
    expect(panel.getByText('Ami · avec Milo, Nala')).toBeTruthy();
    expect(panel.getByText('2 amis en commun')).toBeTruthy();
    expect(panel.getByRole('button', { name: 'Julien Weber, 2 amis en commun' })).toBeTruthy();
  });

  it('hides a section that is empty', async () => {
    mockMap({ 'GET /api/v1/search': () => ok({ organizations: [], members: [marie] }) });
    await openSearch();
    await type('marie');

    expect(await screen.findByText('Marie Schmitt')).toBeTruthy();
    expect(screen.getByRole('header', { name: t.search.people })).toBeTruthy();
    expect(screen.queryByRole('header', { name: t.search.professionals })).toBeNull();
  });

  it('never shows a distance or a place on a member', async () => {
    mockMap({
      'GET /api/v1/search': () =>
        ok({ organizations: [], members: [searchMember({ displayName: 'Paul Roth' })] }),
    });
    await openSearch();
    await type('paul');

    const row = await screen.findByRole('button', { name: 'Paul Roth' });
    expect(within(row).queryByText(/km|\bm$/)).toBeNull();
    // The initials of the avatar and the name: nothing else on the row.
    expect(
      within(row)
        .getAllByText(/./)
        .map((node) => node.props.children),
    ).toEqual(['PR', 'Paul Roth']);
  });

  it('clears the text with the cross', async () => {
    mockMap({ 'GET /api/v1/search': () => ok({ organizations: [kennel], members: [] }) });
    await openSearch();
    await type('pension');
    await screen.findByText(kennel.name);

    await fireEvent.press(screen.getByRole('button', { name: t.search.clear }));
    expect(input().props.value).toBe('');
    expect(screen.queryByRole('button', { name: t.search.clear })).toBeNull();
    expect(screen.getByRole('header', { name: t.search.categories })).toBeTruthy();
    expect(screen.queryByText(kennel.name)).toBeNull();
    // Still searching.
    expect(searchShown()).toBe(true);
  });
});

describe('a professional or a person', () => {
  it('opens the organisation page, and the search is still there on the way back', async () => {
    const dismiss = jest.spyOn(Keyboard, 'dismiss');
    mockMap({ 'GET /api/v1/search': () => ok({ organizations: [kennel], members: [] }) });
    await openSearch();
    await type('pension');
    dismiss.mockClear();

    await fireEvent.press(await screen.findByText(kennel.name));
    expect(dismiss).toHaveBeenCalled();
    await waitFor(() => expect(screen).toHavePathname(`/organizations/${kennel.id}`));

    await act(async () => router.back());
    await waitFor(() => expect(screen).toHavePathname('/'));
    expect(input().props.value).toBe('pension');
    expect(input().props.autoFocus).toBeFalsy();
    expect(searchShown()).toBe(true);
    expect(screen.getByText(kennel.name)).toBeTruthy();
    expect(sheetPosition()).toBe(2);
  });

  it('opens the profile of a member', async () => {
    mockMap({ 'GET /api/v1/search': () => ok({ organizations: [], members: [marie] }) });
    await openSearch();
    await type('marie');

    await fireEvent.press(await screen.findByText('Marie Schmitt'));
    await waitFor(() => expect(screen).toHavePathname(`/users/${marie.id}`));
    await act(async () => router.back());
    await waitFor(() => expect(screen).toHavePathname('/'));
    expect(input().props.value).toBe('marie');
    expect(screen.getByText('Marie Schmitt')).toBeTruthy();
  });
});

describe('the rows of the results', () => {
  const separatorsIn = (button: string | RegExp) =>
    within(screen.getByRole('button', { name: button })).queryAllByTestId('list-row-separator');

  it('groups each section in one card: a hairline between its rows, none above the first', async () => {
    mockMap({
      'GET /api/v1/search': () => ok({ organizations: [kennel], members: [marie, julien] }),
    });
    await openSearch();
    await type('ma');
    await screen.findByText('Marie Schmitt');

    // The first row of each section, then the second of the people.
    expect(separatorsIn(new RegExp(`^${kennel.name}`))).toHaveLength(0);
    expect(separatorsIn(/^Marie Schmitt/)).toHaveLength(0);
    expect(separatorsIn(/^Julien Weber/)).toHaveLength(1);
  });

  it('gives every row the height of an avatar row, shortcuts included', async () => {
    mockMap();
    await openSearch();
    const row = screen.getByRole('button', { name: /^Pensions/ });
    expect(StyleSheet.flatten(row.props.style).minHeight).toBe(rowHeights.lg);
  });
});

describe('the category shortcuts', () => {
  it.each([
    ['Pensions', 'business'],
    ['Éducateurs', 'clubs'],
    ['Clubs', 'clubs'],
    ['Gardiens', 'carers'],
    ['Balades', 'walks'],
  ])('« %s » lights the « %s » chip and closes the search at the middle', async (label, chip) => {
    mockMap();
    await openTab('panel');
    // From the low position: the panel ends at the middle anyway.
    await fireEvent.press(grabber());
    await fireEvent.press(grabber());
    await focusField();

    await fireEvent.press(screen.getByRole('button', { name: new RegExp(`^${label}`) }));
    expect(screen).toHavePathname('/');
    await waitFor(() => expect(lit(chip)).toBe(true));
    expect(lit('all')).toBe(false);
    expect(searchShown()).toBe(false);
    expect(input().props.value).toBe('');
    expect(sheetPosition()).toBe(1);
  });

  it('puts the matching category first, whatever the accents and the case', async () => {
    mockMap({ 'GET /api/v1/search': () => ok({ organizations: [kennel], members: [] }) });
    await openSearch();

    await type('  ÉDUCATEUR ');
    await screen.findByText(kennel.name);
    const headers = within(screen.getByTestId('search-results')).getAllByRole('header');
    expect(headers.map((h) => h.props.children)).toEqual([
      t.search.categories,
      t.search.professionals,
    ]);
    expect(screen.getByRole('button', { name: /^Éducateurs/ })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /^Pensions/ })).toBeNull();
  });

  it.each([
    ['chenil', 'Pensions'],
    ['dressage', 'Éducateurs'],
    ['club', 'Clubs'],
    ['dog sitter', 'Gardiens'],
    ['promenade', 'Balades'],
  ])('« %s » shows « %s »', async (text, label) => {
    mockMap({ 'GET /api/v1/search': () => ok({ organizations: [], members: [] }) });
    await openSearch();

    await type(text);
    expect(await screen.findByRole('button', { name: new RegExp(`^${label}`) })).toBeTruthy();
  });
});

describe('the localities', () => {
  it('offers a locality from the geocoder, and centres the map on it', async () => {
    geocodeAsync.mockResolvedValue([mulhouse]);
    reverseGeocodeAsync.mockResolvedValue([{ city: 'Mulhouse', postalCode: '68100' }]);
    const { calls } = mockMap({
      'GET /api/v1/search': () => ok({ organizations: [], members: [marie] }),
    });
    await openSearch();
    animateToRegion().mockClear();

    await type('mulhouse');
    expect(await screen.findByText('Mulhouse', {}, { timeout: 2500 })).toBeTruthy();
    expect(screen.getByRole('header', { name: t.search.places })).toBeTruthy();
    // One lookup for the settled text, not one per letter.
    expect(geocodeAsync).toHaveBeenCalledTimes(1);
    expect(geocodeAsync).toHaveBeenCalledWith('mulhouse');

    await fireEvent.press(screen.getByRole('button', { name: new RegExp('^Mulhouse') }));
    expect(screen).toHavePathname('/');
    expect(searchShown()).toBe(false);
    expect(sheetPosition()).toBe(1);
    await waitFor(() =>
      expect(animateToRegion()).toHaveBeenCalledWith(
        expect.objectContaining({ latitude: mulhouse.latitude, longitude: mulhouse.longitude }),
        expect.anything(),
      ),
    );
    // The places of the new area are searched around it.
    await waitFor(() => {
      expect(params(placesCalls(calls).at(-1)!).get('lat')).toBe(String(mulhouse.latitude));
      expect(params(placesCalls(calls).at(-1)!).get('lng')).toBe(String(mulhouse.longitude));
    });
  });

  it('waits longer than the search before asking the geocoder, and needs 3 characters', async () => {
    mockMap({ 'GET /api/v1/search': () => ok({ organizations: [kennel], members: [] }) });
    await openSearch();

    await type('mu');
    await pause(900);
    expect(geocodeAsync).not.toHaveBeenCalled();

    await type('mul');
    await screen.findByText(kennel.name);
    // The search answered (300 ms), the geocoder is still waiting for its own pause (600 ms).
    expect(geocodeAsync).not.toHaveBeenCalled();
    await waitFor(() => expect(geocodeAsync).toHaveBeenCalledWith('mul'), { timeout: 2000 });
  });

  it('shows no row, and no error, when the geocoder fails', async () => {
    geocodeAsync.mockRejectedValue(new Error('geocoder unavailable'));
    mockMap({ 'GET /api/v1/search': () => ok({ organizations: [kennel], members: [] }) });
    await openSearch();

    await type('pension');
    expect(await screen.findByText(kennel.name)).toBeTruthy();
    await waitFor(() => expect(geocodeAsync).toHaveBeenCalled(), { timeout: 2000 });
    await pause(50);
    expect(screen.queryByRole('header', { name: t.search.places })).toBeNull();
    expect(screen.queryByText(t.states.errorTitle)).toBeNull();
    expect(screen.getByText(kennel.name)).toBeTruthy();
  });

  it('drops the answer of a lookup the typing has made stale', async () => {
    let answer: (points: unknown[]) => void = () => {};
    geocodeAsync.mockImplementationOnce(
      () => new Promise((resolve) => void (answer = resolve as typeof answer)),
    );
    reverseGeocodeAsync.mockResolvedValue([{ city: 'Mulhouse' }]);
    mockMap({ 'GET /api/v1/search': () => ok({ organizations: [], members: [marie] }) });
    await openSearch();

    await type('mulhouse');
    await waitFor(() => expect(geocodeAsync).toHaveBeenCalled(), { timeout: 2000 });
    // The person types something else before the geocoder answers.
    await type('colmar');
    await act(async () => answer([mulhouse]));
    await pause(50);
    expect(screen.queryByText('Mulhouse')).toBeNull();
  });
});

describe('the states', () => {
  it('says nothing was found, with a hint, and offers no other row', async () => {
    mockMap({ 'GET /api/v1/search': () => ok({ organizations: [], members: [] }) });
    await openSearch();

    await type('zzzz');
    expect(await screen.findByText('Aucun résultat pour « zzzz »')).toBeTruthy();
    expect(screen.getByText(t.search.noResultsMessage)).toBeTruthy();
    // The curious mascot of the « search without result » moment (charter 4.21).
    expect(screen.getByTestId('mascot-curious', { includeHiddenElements: true })).toBeTruthy();
  });

  it('shows an error with a retry, which searches again', async () => {
    let fail = true;
    const { calls } = mockMap({
      'GET /api/v1/search': () =>
        fail ? problemResponse(429, 'rate_limited') : ok({ organizations: [kennel], members: [] }),
    });
    await openSearch();

    await type('pension');
    expect(await screen.findByText(t.states.errorTitle)).toBeTruthy();
    fail = false;
    await fireEvent.press(screen.getByRole('button', { name: t.common.retry }));
    expect(await screen.findByText(kennel.name)).toBeTruthy();
    expect(searchCalls(calls).length).toBeGreaterThanOrEqual(2);
    expect(screen.queryByText(t.states.errorTitle)).toBeNull();
  });

  it('keeps the previous results on screen while the next ones load', async () => {
    let release: () => void = () => {};
    const { calls } = mockMap({
      'GET /api/v1/search': async ({ path }) => {
        if (path.includes('q=pensions')) {
          await new Promise<void>((resolve) => void (release = resolve));
          return ok({ organizations: [], members: [marie] });
        }
        return ok({ organizations: [kennel], members: [] });
      },
    });
    await openSearch();

    await type('pension');
    await screen.findByText(kennel.name);
    await type('pensions');
    await waitFor(() => expect(searchCalls(calls)).toHaveLength(2), { timeout: 2000 });
    // The older results stay (no jump, no empty state) while the new request is pending.
    expect(screen.getByText(kennel.name)).toBeTruthy();
    expect(screen.queryByText(/Aucun résultat/)).toBeNull();
    const status = screen.getByTestId('search-status');
    expect(status.props.accessibilityLiveRegion).toBe('polite');
    expect(status).toHaveAccessibleName(t.search.loading);
    await act(async () => release());
    expect(await screen.findByText('Marie Schmitt')).toBeTruthy();
  });
});

describe('the keyboard', () => {
  it('covers what lies between its top edge and the bottom of the view, never less than nothing', () => {
    expect(keyboardCover({ viewBottom: 700, keyboardTop: 500 })).toBe(200);
    // A keyboard that stops above the tab bar hides only the part over the view.
    expect(keyboardCover({ viewBottom: 700, keyboardTop: 700 })).toBe(0);
    expect(keyboardCover({ viewBottom: 700, keyboardTop: 760 })).toBe(0);
  });
});

describe('« Liste » view', () => {
  async function openListSearch() {
    await openTab('list');
    await focusField();
  }

  it('searches in place over the list, which stays mounted, and gives it back with « Annuler »', async () => {
    mockMap({ 'GET /api/v1/search': () => ok({ organizations: [kennel], members: [] }) });
    await openListSearch();

    expect(screen).toHavePathname('/');
    const surface = screen.getByTestId('search-surface');
    // Its own field, at the top, focused.
    expect(within(surface).getByTestId('search-input').props.autoFocus).toBe(true);
    expect(within(surface).getByRole('header', { name: t.search.categories })).toBeTruthy();
    expect(searchShown()).toBe(true);
    // The list is still there under it, hidden from screen readers.
    const list = screen.getByTestId('walks-list', { includeHiddenElements: true });
    expect(screen.queryByTestId('walks-list', { includeHiddenElements: false })).toBeNull();

    await type('pension');
    expect(await within(surface).findByText(kennel.name)).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: t.search.cancel }));
    expect(screen.queryByTestId('search-surface')).toBeNull();
    expect(screen.getByTestId('walks-list')).toBe(list);
    expect(screen.getByText(lake.title)).toBeTruthy();
  });

  it('lights the chip of a category and closes the search', async () => {
    mockMap();
    await openListSearch();

    await fireEvent.press(screen.getByRole('button', { name: /^Pensions/ }));
    expect(screen.queryByTestId('search-surface')).toBeNull();
    await waitFor(() => expect(lit('business')).toBe(true));
  });

  it('opens the full-screen map on a locality', async () => {
    geocodeAsync.mockResolvedValue([mulhouse]);
    reverseGeocodeAsync.mockResolvedValue([{ city: 'Mulhouse' }]);
    const { calls } = mockMap({
      'GET /api/v1/search': () => ok({ organizations: [], members: [] }),
    });
    await openListSearch();

    await type('mulhouse');
    await fireEvent.press(
      await screen.findByRole('button', { name: /^Mulhouse/ }, { timeout: 4000 }),
    );
    expect(screen.queryByTestId('search-surface')).toBeNull();
    expect(await screen.findByLabelText(t.discover.mapLabel)).toBeTruthy();
    // The map's own search is around the locality, not around the user.
    await waitFor(() => {
      const last = params(placesCalls(calls).at(-1)!);
      expect(last.get('lat')).toBe('47.75');
      expect(last.get('lng')).toBe('7.34');
    });
  });

  it('keeps the search when a professional is opened and the person comes back', async () => {
    mockMap({ 'GET /api/v1/search': () => ok({ organizations: [kennel], members: [] }) });
    await openListSearch();
    await type('pension');

    await fireEvent.press(await screen.findByText(kennel.name));
    await waitFor(() => expect(screen).toHavePathname(`/organizations/${kennel.id}`));
    await act(async () => router.back());
    await waitFor(() => expect(screen).toHavePathname('/'));
    expect(screen.getByTestId('search-surface')).toBeTruthy();
    expect(input().props.value).toBe('pension');
    expect(screen.getByText(kennel.name)).toBeTruthy();
  });

  describe('its full-screen map', () => {
    async function openMapSearch() {
      await openTab('list');
      await fireEvent.press(screen.getByRole('button', { name: t.discover.showMapA11y }));
      await screen.findByLabelText(t.discover.mapLabel);
      await focusField();
    }

    it('opens the search over the map, in place, with its field focused', async () => {
      mockMap();
      await openMapSearch();

      expect(screen).toHavePathname('/');
      const surface = screen.getByTestId('search-surface');
      expect(within(surface).getByTestId('search-input').props.autoFocus).toBe(true);
      expect(within(surface).getByText('Pensions')).toBeTruthy();
      // The map is still there, under it (hidden from screen readers).
      expect(
        screen.getByLabelText(t.discover.mapLabel, { includeHiddenElements: true }),
      ).toBeTruthy();
      expect(screen.queryByLabelText(t.discover.mapLabel)).toBeNull();

      await fireEvent.press(screen.getByRole('button', { name: t.search.cancel }));
      expect(screen.queryByTestId('search-surface')).toBeNull();
      expect(screen.getByLabelText(t.discover.mapLabel)).toBeTruthy();
    });

    describe('the focus of its field', () => {
      // Spies on every `focus()` of a text input and tells which input it was called on.
      function spyOnFocus() {
        const focused: unknown[] = [];
        jest.spyOn(TextInput.prototype, 'focus').mockImplementation(function (this: unknown) {
          focused.push(this);
        });
        return focused;
      }
      const surfaceInput = () =>
        within(screen.getByTestId('search-surface')).getByTestId('search-input');

      it('is given to the input of the surface once it has slid in', async () => {
        mockMap();
        await openMapSearch();
        const focused = spyOnFocus();

        // Not before the end of the slide: `autoFocus` alone left it on the field under the surface.
        await pause(SURFACE_SLIDE_MS - 50);
        expect(focused).toHaveLength(0);
        await pause(100);
        expect(focused).toHaveLength(1);
        expect(surfaceInput()).toBeTruthy();
      });

      it('is not given again when the surface is closed before the end of the slide', async () => {
        mockMap();
        await openMapSearch();
        const focused = spyOnFocus();

        await fireEvent.press(screen.getByRole('button', { name: t.search.cancel }));
        await pause(SURFACE_SLIDE_MS + 100);
        expect(focused).toHaveLength(0);
      });

      it('relies on autoFocus alone with reduced motion, as nothing slides', async () => {
        jest.spyOn(Reanimated, 'useReducedMotion').mockReturnValue(true);
        mockMap();
        await openMapSearch();
        const focused = spyOnFocus();

        await pause(SURFACE_SLIDE_MS + 100);
        expect(focused).toHaveLength(0);
        expect(surfaceInput().props.autoFocus).toBe(true);
      });
    });

    it('lights the chip of a category, the map still shown', async () => {
      mockMap();
      await openMapSearch();

      await fireEvent.press(screen.getByRole('button', { name: /^Gardiens/ }));
      expect(screen.queryByTestId('search-surface')).toBeNull();
      await waitFor(() => expect(lit('carers')).toBe(true));
      expect(screen.getByLabelText(t.discover.mapLabel)).toBeTruthy();
    });

    it('moves that map to a locality', async () => {
      geocodeAsync.mockResolvedValue([mulhouse]);
      reverseGeocodeAsync.mockResolvedValue([{ city: 'Mulhouse' }]);
      const { calls } = mockMap({
        'GET /api/v1/search': () => ok({ organizations: [], members: [] }),
      });
      await openMapSearch();
      animateToRegion().mockClear();

      await type('mulhouse');
      await fireEvent.press(
        await screen.findByRole('button', { name: /^Mulhouse/ }, { timeout: 4000 }),
      );
      expect(screen.queryByTestId('search-surface')).toBeNull();
      expect(screen.getByLabelText(t.discover.mapLabel)).toBeTruthy();
      await waitFor(() =>
        expect(animateToRegion()).toHaveBeenCalledWith(
          expect.objectContaining(mulhouse),
          expect.anything(),
        ),
      );
      await waitFor(() => {
        const last = params(placesCalls(calls).at(-1)!);
        expect(last.get('lat')).toBe('47.75');
        expect(last.get('lng')).toBe('7.34');
      });
    });
  });
});
