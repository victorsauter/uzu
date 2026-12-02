import * as Location from 'expo-location';
import { act, fireEvent, renderRouter, screen, waitFor, within } from 'expo-router/testing-library';
import * as SecureStore from 'expo-secure-store';

import { sessionStore } from '@/auth/sessionStore';
import { DISCOVER_LAYOUT_STORAGE_KEY, resetDiscoverLayout } from '@/discover/layoutPreference';
import { resetMapIntent } from '@/lib/mapIntent';
import { t } from '@/strings';
import { authResponse, searchMember, searchOrganization, walkResult } from '@/test/fixtures';
import { mockApi, ok, problemResponse, type MockRequest } from '@/test/mockApi';

/**
 * The full-screen search of the map (spec V2 §4.17, ADR 0054): requests only
 * from 2 characters and after a pause, the three sections, the category
 * shortcuts and their synonyms, localities from the phone's geocoder, the
 * states, and what the map tab does when the search closes.
 */

const APP_DIR = './src/app';

const searchCalls = (calls: MockRequest[]) =>
  calls.filter((c) => c.method === 'GET' && c.path.startsWith('/api/v1/search'));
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

async function open(url = '/search') {
  await sessionStore.set(authResponse());
  await renderRouter(APP_DIR, { initialUrl: url });
}

const input = () => screen.getByTestId('search-input');
async function type(text: string) {
  await fireEvent.changeText(input(), text);
}

beforeEach(() => {
  resetDiscoverLayout();
  resetMapIntent();
  geocodeAsync.mockReset().mockResolvedValue([]);
  reverseGeocodeAsync.mockReset().mockResolvedValue([{ city: 'Altkirch' }]);
});

afterEach(async () => {
  getForegroundPermissionsAsync.mockResolvedValue({ granted: true, status: 'granted' });
  await act(() => sessionStore.clear());
  jest.restoreAllMocks();
});

describe('the search screen', () => {
  it('opens full screen with the field focused, and offers the categories', async () => {
    const { calls } = mockApi({});
    await open();

    expect(input()).toBeTruthy();
    expect(input().props.autoFocus).toBe(true);
    expect(input().props.placeholder).toBe(t.search.placeholder);
    expect(input().props.returnKeyType).toBe('search');
    expect(input().props.maxLength).toBe(50);
    expect(screen.getByRole('header', { name: t.search.categories })).toBeTruthy();
    for (const label of ['Pensions', 'Éducateurs', 'Clubs', 'Gardiens', 'Balades']) {
      expect(screen.getByText(label)).toBeTruthy();
    }
    expect(searchCalls(calls)).toHaveLength(0);
    expect(screen.queryByTestId('search-clear')).toBeNull();
  });

  it('asks nothing under 2 characters, however long it waits', async () => {
    const { calls } = mockApi({});
    await open();

    await type('m');
    await pause(500);
    await type('  ');
    await pause(500);
    expect(searchCalls(calls)).toHaveLength(0);
    // One character keeps the shortcuts on screen.
    expect(screen.getByText('Pensions')).toBeTruthy();
  });

  it('waits for a pause in the typing, then sends the trimmed text once, with the known position', async () => {
    const { calls } = mockApi({
      'GET /api/v1/search': () => ok({ organizations: [kennel], members: [] }),
    });
    await open();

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
    requestPermission.mockClear();
    const { calls } = mockApi({
      'GET /api/v1/search': () =>
        ok({ organizations: [searchOrganization({ distanceMeters: null })], members: [] }),
    });
    await open();

    await type('pension');
    await screen.findByText(kennel.name);
    expect(params(searchCalls(calls)[0]!).has('lat')).toBe(false);
    expect(params(searchCalls(calls)[0]!).has('lng')).toBe(false);
    expect(requestPermission).not.toHaveBeenCalled();
  });

  it('shows the professionals and the people, each section under its header', async () => {
    mockApi({
      'GET /api/v1/search': () => ok({ organizations: [kennel], members: [marie, julien] }),
    });
    await open();
    await type('ma');

    expect(await screen.findByRole('header', { name: t.search.professionals })).toBeTruthy();
    expect(screen.getByRole('header', { name: t.search.people })).toBeTruthy();
    expect(screen.queryByRole('header', { name: t.search.places })).toBeNull();
    expect(screen.queryByRole('header', { name: t.search.categories })).toBeNull();

    // « {kind} · {city} · {distance} »
    expect(screen.getByText('Pension · Altkirch · 3,2 km')).toBeTruthy();
    // « Ami » or the friends in common, then « avec {dogs} ».
    expect(screen.getByText('Ami · avec Milo, Nala')).toBeTruthy();
    expect(screen.getByText('2 amis en commun')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Julien Weber, 2 amis en commun' })).toBeTruthy();
  });

  it('hides a section that is empty', async () => {
    mockApi({ 'GET /api/v1/search': () => ok({ organizations: [], members: [marie] }) });
    await open();
    await type('marie');

    expect(await screen.findByText('Marie Schmitt')).toBeTruthy();
    expect(screen.getByRole('header', { name: t.search.people })).toBeTruthy();
    expect(screen.queryByRole('header', { name: t.search.professionals })).toBeNull();
  });

  it('never shows a distance or a place on a member', async () => {
    mockApi({
      'GET /api/v1/search': () =>
        ok({ organizations: [], members: [searchMember({ displayName: 'Paul Roth' })] }),
    });
    await open();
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

  it('opens the organisation page from a professional', async () => {
    mockApi({
      'GET /api/v1/search': () => ok({ organizations: [kennel], members: [] }),
    });
    await open();
    await type('pension');

    await fireEvent.press(await screen.findByText(kennel.name));
    await waitFor(() => expect(screen).toHavePathname(`/organizations/${kennel.id}`));
  });

  it('opens the profile of a member', async () => {
    mockApi({ 'GET /api/v1/search': () => ok({ organizations: [], members: [marie] }) });
    await open();
    await type('marie');

    await fireEvent.press(await screen.findByText('Marie Schmitt'));
    await waitFor(() => expect(screen).toHavePathname(`/users/${marie.id}`));
  });

  it('clears the text with the cross', async () => {
    mockApi({ 'GET /api/v1/search': () => ok({ organizations: [kennel], members: [] }) });
    await open();
    await type('pension');
    await screen.findByText(kennel.name);

    await fireEvent.press(screen.getByRole('button', { name: t.search.clear }));
    expect(input().props.value).toBe('');
    expect(screen.queryByRole('button', { name: t.search.clear })).toBeNull();
    expect(screen.getByRole('header', { name: t.search.categories })).toBeTruthy();
    expect(screen.queryByText(kennel.name)).toBeNull();
  });

  it('goes back to the map with « Annuler »', async () => {
    mockApi({
      'GET /api/v1/walks': () => ok([walkResult()]),
      'GET /api/v1/places': () => ok([]),
    });
    await open();

    await fireEvent.press(screen.getByRole('button', { name: t.search.cancel }));
    await waitFor(() => expect(screen).toHavePathname('/'));
    expect(await screen.findByTestId('search-field')).toBeTruthy();
  });
});

describe('the category shortcuts', () => {
  async function openFromMap() {
    await SecureStore.setItemAsync(DISCOVER_LAYOUT_STORAGE_KEY, 'panel');
    await open('/');
    await fireEvent.press(await screen.findByTestId('search-field'));
    await waitFor(() => expect(screen).toHavePathname('/search'));
  }
  const lit = (id: string) =>
    screen.getAllByTestId(`map-chip-${id}`).at(-1)!.props.accessibilityState?.selected === true;

  it.each([
    ['Pensions', 'business'],
    ['Éducateurs', 'clubs'],
    ['Clubs', 'clubs'],
    ['Gardiens', 'carers'],
    ['Balades', 'walks'],
  ])('« %s » goes back to the map with the « %s » chip lit', async (label, chip) => {
    mockApi({
      'GET /api/v1/walks': () => ok([]),
      'GET /api/v1/places': () => ok([]),
    });
    await openFromMap();

    await fireEvent.press(screen.getByRole('button', { name: new RegExp(`^${label}`) }));
    await waitFor(() => expect(screen).toHavePathname('/'));
    await waitFor(() => expect(lit(chip)).toBe(true));
    expect(lit('all')).toBe(false);
  });

  it('puts the matching category first, whatever the accents and the case', async () => {
    mockApi({
      'GET /api/v1/search': () => ok({ organizations: [kennel], members: [] }),
    });
    await open();

    await type('  ÉDUCATEUR ');
    await screen.findByText(kennel.name);
    const headers = screen.getAllByRole('header');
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
    mockApi({ 'GET /api/v1/search': () => ok({ organizations: [], members: [] }) });
    await open();

    await type(text);
    expect(await screen.findByRole('button', { name: new RegExp(`^${label}`) })).toBeTruthy();
  });
});

describe('the localities', () => {
  const mulhouse = { latitude: 47.75, longitude: 7.34 };

  it('offers a locality from the geocoder, and centres the map on it', async () => {
    geocodeAsync.mockResolvedValue([mulhouse]);
    reverseGeocodeAsync.mockResolvedValue([{ city: 'Mulhouse', postalCode: '68100' }]);
    const { calls } = mockApi({
      'GET /api/v1/search': () => ok({ organizations: [], members: [marie] }),
      'GET /api/v1/walks': () => ok([]),
      'GET /api/v1/places': () => ok([]),
    });
    await SecureStore.setItemAsync(DISCOVER_LAYOUT_STORAGE_KEY, 'panel');
    await open('/');
    await fireEvent.press(await screen.findByTestId('search-field'));
    await waitFor(() => expect(screen).toHavePathname('/search'));
    animateToRegion().mockClear();

    await type('mulhouse');
    expect(await screen.findByText('Mulhouse', {}, { timeout: 2500 })).toBeTruthy();
    expect(screen.getByRole('header', { name: t.search.places })).toBeTruthy();
    // One lookup for the settled text, not one per letter.
    expect(geocodeAsync).toHaveBeenCalledTimes(1);
    expect(geocodeAsync).toHaveBeenCalledWith('mulhouse');

    await fireEvent.press(screen.getByRole('button', { name: new RegExp('^Mulhouse') }));
    await waitFor(() => expect(screen).toHavePathname('/'));
    await waitFor(() =>
      expect(animateToRegion()).toHaveBeenCalledWith(
        expect.objectContaining({ latitude: mulhouse.latitude, longitude: mulhouse.longitude }),
        expect.anything(),
      ),
    );
    // The places of the new area are searched around it.
    await waitFor(() => {
      const placeCalls = calls.filter((c) => c.path.startsWith('/api/v1/places'));
      expect(params(placeCalls.at(-1)!).get('lat')).toBe(String(mulhouse.latitude));
      expect(params(placeCalls.at(-1)!).get('lng')).toBe(String(mulhouse.longitude));
    });
  });

  it('waits longer than the search before asking the geocoder, and needs 3 characters', async () => {
    mockApi({ 'GET /api/v1/search': () => ok({ organizations: [kennel], members: [] }) });
    await open();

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
    mockApi({ 'GET /api/v1/search': () => ok({ organizations: [kennel], members: [] }) });
    await open();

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
    mockApi({ 'GET /api/v1/search': () => ok({ organizations: [], members: [marie] }) });
    await open();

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
    mockApi({ 'GET /api/v1/search': () => ok({ organizations: [], members: [] }) });
    await open();

    await type('zzzz');
    expect(await screen.findByText('Aucun résultat pour « zzzz »')).toBeTruthy();
    expect(screen.getByText(t.search.noResultsMessage)).toBeTruthy();
  });

  it('shows an error with a retry, which searches again', async () => {
    let fail = true;
    const { calls } = mockApi({
      'GET /api/v1/search': () =>
        fail ? problemResponse(429, 'rate_limited') : ok({ organizations: [kennel], members: [] }),
    });
    await open();

    await type('pension');
    expect(await screen.findByText(t.states.errorTitle)).toBeTruthy();
    fail = false;
    await fireEvent.press(screen.getByRole('button', { name: t.common.retry }));
    expect(await screen.findByText(kennel.name)).toBeTruthy();
    expect(searchCalls(calls).length).toBeGreaterThanOrEqual(2);
    expect(screen.queryByText(t.states.errorTitle)).toBeNull();
  });

  it('says the network is out of reach, like the rest of the app', async () => {
    mockApi({});
    globalThis.fetch = jest.fn(async () => {
      throw new TypeError('Network request failed');
    }) as unknown as typeof fetch;
    await open();

    await type('pension');
    expect(await screen.findByText(t.states.errorTitle, {}, { timeout: 10_000 })).toBeTruthy();
    expect(screen.getByRole('button', { name: t.common.retry })).toBeTruthy();
  });

  it('keeps the previous results on screen while the next ones load', async () => {
    let release: () => void = () => {};
    const { calls } = mockApi({
      'GET /api/v1/search': async ({ path }) => {
        if (path.includes('q=pensions')) {
          await new Promise<void>((resolve) => void (release = resolve));
          return ok({ organizations: [], members: [marie] });
        }
        return ok({ organizations: [kennel], members: [] });
      },
    });
    await open();

    await type('pension');
    await screen.findByText(kennel.name);
    await type('pensions');
    await waitFor(() => expect(searchCalls(calls)).toHaveLength(2), { timeout: 2000 });
    // The older results stay (no jump, no empty state) while the new request is pending.
    expect(screen.getByText(kennel.name)).toBeTruthy();
    expect(screen.queryByText(/Aucun résultat/)).toBeNull();
    expect(screen.getByTestId('search-status')).toBeTruthy();
    await act(async () => release());
    expect(await screen.findByText('Marie Schmitt')).toBeTruthy();
  });
});
