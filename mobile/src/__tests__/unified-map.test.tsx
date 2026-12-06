import { act, fireEvent, renderRouter, screen, waitFor, within } from 'expo-router/testing-library';
import * as SecureStore from 'expo-secure-store';

import { MAP_AUTO_REFRESH_MS } from '@/api/walks';
import { sessionStore } from '@/auth/sessionStore';
import { DISCOVER_LAYOUT_STORAGE_KEY, resetDiscoverLayout } from '@/discover/layoutPreference';
import { approximatePoint } from '@/lib/approximatePoint';
import { distanceMeters } from '@/lib/geo';
import { placeKindsFor, toggleFamily } from '@/lib/mapKinds';
import { t } from '@/strings';
import { authResponse, carerPlace, placeResult, requestPlace, walkResult } from '@/test/fixtures';
import { mockApi, ok, problemResponse, type MockRequest } from '@/test/mockApi';

/**
 * The map of everything on the first tab (task 60, spec V2 §4.14, ADR 0047 and
 * 0054): chips, `GET /places` parameters, circle-less markers for individuals, pins for
 * organisations, the card of a touched marker and a failing `GET /places`.
 */

const APP_DIR = './src/app';

const lake = walkResult();
const kennel = placeResult();
const carer = carerPlace();
const request = requestPlace();
const club = placeResult({
  kind: 'Club',
  id: 'b1b1b1b1-0000-4000-8000-000000000004',
  title: 'Club canin du Sundgau',
  subtitle: 'Club · Hirsingue',
  latitude: 47.585,
  longitude: 7.255,
  organizationId: 'c1c1c1c1-0000-4000-8000-000000000004',
});

const placesCalls = (calls: MockRequest[]) =>
  calls.filter((c) => c.method === 'GET' && c.path.startsWith('/api/v1/places'));
const walksCalls = (calls: MockRequest[]) =>
  calls.filter((c) => c.method === 'GET' && c.path.startsWith('/api/v1/walks?'));
const params = (call: MockRequest) => new URL(`http://x${call.path}`).searchParams;
const lastPlaces = (calls: MockRequest[]) => params(placesCalls(calls).at(-1)!);

async function open(layout: 'panel' | 'list' = 'panel') {
  await SecureStore.setItemAsync(DISCOVER_LAYOUT_STORAGE_KEY, layout);
  await sessionStore.set(authResponse());
  await renderRouter(APP_DIR, { initialUrl: '/' });
}

/** The walk selected on the map: the fawn coat block, one target, ending with « Voir la balade ». */
const selectedBlock = () =>
  screen.findByRole('button', { name: new RegExp(`${t.walk.selected}.*${t.map.openWalk}$`) });
const chip = (id: string) => screen.getAllByTestId(`map-chip-${id}`).at(-1)!;
const isLit = (id: string) => chip(id).props.accessibilityState?.selected === true;

beforeEach(() => {
  resetDiscoverLayout();
});

afterEach(async () => {
  await act(() => sessionStore.clear());
  jest.restoreAllMocks();
});

describe('the first tab', () => {
  it('is called « Carte »', async () => {
    mockApi({ 'GET /api/v1/walks': () => ok([]), 'GET /api/v1/places': () => ok([]) });
    await open();
    expect(t.tabs.discover).toBe('Carte');
    expect(await screen.findByRole('tab', { name: /^Carte, 1 sur 4/ })).toBeTruthy();
  });
});

describe('chips and the GET /places query', () => {
  it('shows everything by default: « Tout » lit, walks searched and places without kinds', async () => {
    const { calls } = mockApi({
      'GET /api/v1/walks': () => ok([lake]),
      'GET /api/v1/places': () => ok([kennel, carer, request]),
    });
    await open();

    expect(await screen.findByText(kennel.title)).toBeTruthy();
    expect(screen.getByText(lake.title)).toBeTruthy();
    expect(isLit('all')).toBe(true);
    for (const id of ['walks', 'carers', 'business', 'clubs', 'requests']) {
      expect(isLit(id)).toBe(false);
    }
    const query = lastPlaces(calls);
    expect(query.has('kinds')).toBe(false);
    expect(query.get('limit')).toBe('200');
    // The map's centre goes as a pair.
    expect(query.get('lat')).toMatch(/^\d+(\.\d+)?$/);
    expect(query.get('lng')).toMatch(/^\d+(\.\d+)?$/);
    expect(walksCalls(calls).length).toBeGreaterThan(0);
  });

  it('sends Kennel and Professional together for the kennels and professionals chip', async () => {
    const { calls } = mockApi({
      'GET /api/v1/walks': () => ok([lake]),
      'GET /api/v1/places': () => ok([kennel]),
    });
    await open();
    await screen.findByText(kennel.title);
    const walkSearches = walksCalls(calls).length;

    await fireEvent.press(chip('business'));
    await waitFor(() => expect(lastPlaces(calls).get('kinds')).toBe('Kennel,Professional'));
    // One comma-separated value, not a repeated parameter.
    expect(lastPlaces(calls).getAll('kinds')).toHaveLength(1);
    expect(lastPlaces(calls).get('limit')).toBe('200');
    expect(isLit('business')).toBe(true);
    expect(isLit('all')).toBe(false);
    // Walks are filtered out: no new GET /walks, and their pins and cards go away.
    expect(walksCalls(calls)).toHaveLength(walkSearches);
    await waitFor(() => expect(screen.queryByText(lake.title)).toBeNull());
    expect(screen.queryAllByTestId('map-marker')).toHaveLength(0);
  });

  it('combines the lit chips into kinds, and « Tout » sends no kinds again', async () => {
    const { calls } = mockApi({
      'GET /api/v1/walks': () => ok([lake]),
      'GET /api/v1/places': () => ok([kennel, request]),
    });
    await open();
    await screen.findByText(kennel.title);

    await fireEvent.press(chip('requests'));
    await waitFor(() => expect(lastPlaces(calls).get('kinds')).toBe('CareRequest'));
    await fireEvent.press(chip('clubs'));
    await waitFor(() => expect(lastPlaces(calls).get('kinds')).toBe('Club,CareRequest'));
    await fireEvent.press(chip('carers'));
    await waitFor(() => expect(lastPlaces(calls).get('kinds')).toBe('Carer,Club,CareRequest'));

    // Elsewhere on the map (a fresh area, so « Tout » is not answered from the cache).
    await fireEvent(screen.getByTestId('walks-map'), 'regionChangeComplete', {
      latitude: 47.7,
      longitude: 7.3,
      latitudeDelta: 0.08,
      longitudeDelta: 0.08,
    });
    await waitFor(() => expect(lastPlaces(calls).get('lat')).toBe('47.7'));
    expect(lastPlaces(calls).get('kinds')).toBe('Carer,Club,CareRequest');

    await fireEvent.press(chip('all'));
    expect(isLit('all')).toBe(true);
    await waitFor(() => expect(lastPlaces(calls).has('kinds')).toBe(false));
    expect(lastPlaces(calls).get('lat')).toBe('47.7');
    expect(lastPlaces(calls).get('limit')).toBe('200');
  });

  it('calls only GET /walks when the walks chip alone is lit', async () => {
    const { calls } = mockApi({
      'GET /api/v1/walks': () => ok([lake]),
      'GET /api/v1/places': () => ok([kennel]),
    });
    await open();
    await screen.findByText(kennel.title);
    const placeSearches = placesCalls(calls).length;

    await fireEvent.press(chip('walks'));
    await waitFor(() => expect(screen.queryByText(kennel.title)).toBeNull());
    expect(screen.getByText(lake.title)).toBeTruthy();
    expect(placesCalls(calls)).toHaveLength(placeSearches);

    // Turning off the last lit chip goes back to everything.
    await fireEvent.press(chip('walks'));
    expect(isLit('all')).toBe(true);
    expect(await screen.findByText(kennel.title)).toBeTruthy();
  });

  it('always sends limit=200, in the list view too', async () => {
    const { calls } = mockApi({
      'GET /api/v1/walks': () => ok([]),
      'GET /api/v1/places': () => ok([kennel]),
    });
    await open('list');
    await screen.findByText(kennel.title);
    expect(Object.fromEntries(lastPlaces(calls))).toMatchObject({
      lat: '47.6234',
      lng: '7.2376',
      radiusKm: '10',
      limit: '200',
    });
    for (const call of placesCalls(calls)) expect(params(call).get('limit')).toBe('200');
  });
});

describe('selection rules (mapKinds)', () => {
  it('maps the families to kinds', () => {
    expect(placeKindsFor('all')).toBeUndefined();
    expect(placeKindsFor(['business'])).toEqual(['Kennel', 'Professional']);
    expect(placeKindsFor(['walks'])).toBeNull();
    expect(placeKindsFor(['walks', 'carers'])).toEqual(['Carer']);
  });

  it('toggles chips, back to « Tout » when none or all are lit', () => {
    expect(toggleFamily('all', 'clubs')).toEqual(['clubs']);
    expect(toggleFamily(['clubs'], 'walks')).toEqual(['walks', 'clubs']);
    expect(toggleFamily(['clubs'], 'clubs')).toBe('all');
    expect(toggleFamily(['walks', 'carers', 'business', 'clubs'], 'requests')).toBe('all');
    expect(toggleFamily(['clubs'], 'all')).toBe('all');
  });
});

describe('markers', () => {
  it('draws a carer and a care request as plain markers inside their zone, never with a circle', async () => {
    mockApi({
      'GET /api/v1/walks': () => ok([]),
      'GET /api/v1/places': () => ok([carer, request]),
    });
    await open();
    await screen.findByText(carer.title);

    // No circle at all around private individuals.
    expect(screen.queryAllByTestId('map-circle')).toHaveLength(0);
    // Not address pins either: only the round mark with its glyph.
    expect(screen.queryAllByTestId('place-marker')).toHaveLength(0);
    expect(screen.queryAllByTestId('place-pin')).toHaveLength(0);
    const zones = screen.getAllByTestId('zone-marker');
    expect(zones).toHaveLength(2);
    for (const zone of zones) {
      expect(zone.props.anchor).toEqual({ x: 0.5, y: 0.5 });
      expect(within(zone).getByTestId('zone-glyph', { includeHiddenElements: true })).toBeTruthy();
    }
    // At the point derived from the id, inside the zone, not at the centre the API sent.
    for (const [zone, place] of [
      [zones[0]!, carer],
      [zones[1]!, request],
    ] as const) {
      expect(zone.props.coordinate).toEqual(approximatePoint(place));
      expect(zone.props.coordinate).not.toEqual({
        latitude: place.latitude,
        longitude: place.longitude,
      });
      expect(
        distanceMeters(
          { latitude: place.latitude, longitude: place.longitude },
          zone.props.coordinate,
        ),
      ).toBeLessThanOrEqual(place.radiusMeters! * 0.75 + 0.5);
    }
    expect(zones[0]).toHaveAccessibleName(
      `${carer.title}, ${t.map.kindCarer}, ${t.map.approximate}`,
    );
  });

  it('draws the same place at the same spot after a reload', async () => {
    mockApi({
      'GET /api/v1/walks': () => ok([]),
      'GET /api/v1/places': () => ok([carer]),
    });
    await open();
    await screen.findByText(carer.title);
    const first = screen.getByTestId('zone-marker').props.coordinate;
    // The periodic refresh draws the places again.
    await act(() => jest.advanceTimersByTimeAsync(MAP_AUTO_REFRESH_MS));
    await act(async () => {});
    expect(screen.getByTestId('zone-marker').props.coordinate).toEqual(first);
  });

  it('draws organisations as exact pins, without a circle', async () => {
    mockApi({
      'GET /api/v1/walks': () => ok([]),
      'GET /api/v1/places': () => ok([kennel, club]),
    });
    await open();
    await screen.findByText(kennel.title);

    expect(screen.queryAllByTestId('map-circle')).toHaveLength(0);
    expect(screen.queryAllByTestId('zone-marker')).toHaveLength(0);
    const pins = screen.getAllByTestId('place-marker');
    expect(pins).toHaveLength(2);
    expect(pins[0]!.props.coordinate).toEqual({
      latitude: kennel.latitude,
      longitude: kennel.longitude,
    });
    expect(within(pins[0]!).getByTestId('place-pin', { includeHiddenElements: true })).toBeTruthy();
    expect(pins[1]).toHaveAccessibleName(`${club.title}, ${t.map.kindClub}`);
  });
});

describe('the card of a touched marker', () => {
  it('shows a carer with its zone wording and opens the profile', async () => {
    mockApi({
      'GET /api/v1/walks': () => ok([lake]),
      'GET /api/v1/places': () => ok([kennel, carer]),
    });
    await open();
    await screen.findByText(carer.title);

    await fireEvent.press(screen.getByTestId('zone-marker'));
    const card = await screen.findByTestId(`place-card-${carer.id}`);
    expect(within(card).getByText(carer.title)).toBeTruthy();
    expect(within(card).getByText(carer.subtitle!)).toBeTruthy();
    expect(within(card).getByText(t.map.kindCarerShort)).toBeTruthy();
    // The first result is the coat block: « Sélectionné sur la carte » is said, not drawn.
    expect(card.props.accessibilityLabel).toContain(t.map.selected);
    expect(within(card).getByText(/Zone approximative, l’adresse reste privée\./)).toBeTruthy();
    // The whole card is the one target, named with what it opens.
    expect(card).toHaveAccessibleName(new RegExp(`${t.map.openProfile}$`));

    await fireEvent.press(card);
    await waitFor(() => expect(screen).toHavePathname(`/users/${carer.userId}`));
  });

  it('opens the showcase page of a kennel', async () => {
    mockApi({
      'GET /api/v1/walks': () => ok([]),
      'GET /api/v1/places': () => ok([kennel]),
    });
    await open();
    await screen.findByText(kennel.title);

    await fireEvent.press(screen.getByTestId('place-marker'));
    const card = await screen.findByTestId(`place-card-${kennel.id}`);
    expect(within(card).getByText(t.map.kindKennel)).toBeTruthy();
    expect(within(card).queryByText(t.map.approximate)).toBeNull();
    expect(card).toHaveAccessibleName(new RegExp(`${t.map.openShowcase}$`));
    await fireEvent.press(card);
    await waitFor(() => expect(screen).toHavePathname(`/organizations/${kennel.organizationId}`));
  });

  it('opens a care request', async () => {
    mockApi({
      'GET /api/v1/walks': () => ok([]),
      'GET /api/v1/places': () => ok([request]),
    });
    await open();
    await screen.findByText(request.title);

    await fireEvent.press(screen.getByTestId('zone-marker'));
    const card = await screen.findByTestId(`place-card-${request.id}`);
    expect(within(card).getByText(new RegExp(t.map.approximate))).toBeTruthy();
    await fireEvent.press(card);
    await waitFor(() => expect(screen).toHavePathname(`/care-requests/${request.careRequestId}`));
  });

  it('offers « Voir la balade » under a touched walk', async () => {
    mockApi({
      'GET /api/v1/walks': () => ok([lake]),
      'GET /api/v1/places': () => ok([kennel]),
    });
    await open();
    await screen.findByText(lake.title);

    await fireEvent.press(screen.getByTestId('map-marker'));
    // The selected walk is the fawn coat block: the whole block opens the walk.
    await fireEvent.press(await selectedBlock());
    await waitFor(() => expect(screen).toHavePathname(`/walks/${lake.id}`));
  });

  it('shows the card of a touched place on the full-screen map of the list view', async () => {
    mockApi({
      'GET /api/v1/walks': () => ok([]),
      'GET /api/v1/places': () => ok([club]),
    });
    await open('list');
    await screen.findByText(club.title);
    await fireEvent.press(screen.getByRole('button', { name: t.discover.showMapA11y }));
    await waitFor(() => expect(screen.getAllByTestId('place-marker')).toHaveLength(1));

    await fireEvent.press(screen.getByTestId('place-marker'));
    const card = await screen.findByTestId('selected-place');
    expect(within(card).getByText(club.title)).toBeTruthy();
    await fireEvent.press(within(card).getByRole('button', { name: t.map.closeA11y }));
    expect(screen.queryByTestId('selected-place')).toBeNull();
  });
});

describe('when GET /places fails', () => {
  it('leaves the walks usable and offers to retry', async () => {
    let fail = true;
    const { calls } = mockApi({
      'GET /api/v1/walks': () => ok([lake]),
      'GET /api/v1/places': () => (fail ? problemResponse(400, 'validation.failed') : ok([kennel])),
    });
    await open();

    expect(await screen.findByText(lake.title)).toBeTruthy();
    expect(screen.getAllByTestId('map-marker')).toHaveLength(1);
    expect(await screen.findByText(t.map.placesError)).toBeTruthy();
    // The walk count stays the walk wording, not an error.
    expect(screen.getByTestId('panel-count').props.accessibilityLabel).toContain('1 balade');

    // A touched walk still opens.
    await fireEvent.press(screen.getByTestId('map-marker'));
    expect(await selectedBlock()).toBeTruthy();

    fail = false;
    const before = placesCalls(calls).length;
    await fireEvent.press(
      within(screen.getByTestId('places-error')).getByRole('button', { name: t.common.retry }),
    );
    await waitFor(() => expect(placesCalls(calls).length).toBeGreaterThan(before));
    expect(await screen.findByText(kennel.title)).toBeTruthy();
    expect(screen.queryByText(t.map.placesError)).toBeNull();
  });

  it('shows the error in the panel when only places were asked for', async () => {
    mockApi({
      'GET /api/v1/walks': () => ok([lake]),
      'GET /api/v1/places': () => problemResponse(400, 'validation.failed'),
    });
    await open();
    await screen.findByText(lake.title);

    await fireEvent.press(chip('clubs'));
    // The list shows the error; the caption under the chips says nothing.
    expect(await screen.findByText(t.states.errorTitle)).toBeTruthy();
    expect(screen.getByTestId('panel-count').props.accessibilityLabel).toBeUndefined();
    expect(screen.queryByText(lake.title)).toBeNull();
  });
});
