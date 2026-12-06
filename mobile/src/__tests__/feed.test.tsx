import { router } from 'expo-router';
import * as Location from 'expo-location';
import { Alert, StyleSheet } from 'react-native';
import { act, fireEvent, renderRouter, screen, waitFor, within } from 'expo-router/testing-library';

import type { FeedItem, FeedPage } from '@/api/types';
import { sessionStore } from '@/auth/sessionStore';
import { chooseFromMenu, openMenu } from '@/test/menu';
import { formatDistance } from '@/lib/geo';
import { format, plural, t } from '@/strings';
import {
  authResponse,
  dogSummary,
  otherDog,
  otherUser,
  photoFixture,
  souvenir,
  testDog,
  testUser,
  walkResult,
} from '@/test/fixtures';
import { FEED_POSITION_WAIT_MS } from '@/app/(app)/(tabs)/feed';
import { mockApi, ok, problemResponse, type MockHandler, type MockRequest } from '@/test/mockApi';

const APP_DIR = './src/app';
const noContent = () => new Response(null, { status: 204 });
const hoursAgo = (hours: number) => new Date(Date.now() - hours * 3_600_000).toISOString();

afterEach(async () => {
  await act(() => sessionStore.clear());
  jest.restoreAllMocks();
});

// ---- Fixtures: one card per kind

const none = {
  souvenir: null,
  walk: null,
  dog: null,
  areaLabel: null,
  careRequest: null,
} as const;

function souvenirItem(overrides: Parameters<typeof souvenir>[0] = {}): FeedItem {
  const shown = souvenir(overrides);
  return { ...none, kind: 'Souvenir', occurredAt: shown.createdAt, souvenir: shown };
}

function walkItem(overrides: Parameters<typeof walkResult>[0] = {}): FeedItem {
  return { ...none, kind: 'NewWalk', occurredAt: hoursAgo(5), walk: walkResult(overrides) };
}

function newDogItem(areaLabel: string | null = 'Altkirch'): FeedItem {
  return {
    ...none,
    kind: 'NewDog',
    occurredAt: hoursAgo(8),
    dog: dogSummary(otherDog),
    areaLabel,
  };
}

/** Midnight of today in the device's time zone: the card's day, read at noon, is today. */
const todayMidnight = () => {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), now.getDate()).toISOString();
};

function birthdayItem(): FeedItem {
  return { ...none, kind: 'DogBirthday', occurredAt: todayMidnight(), dog: dogSummary(testDog) };
}

/** The birth date that makes today the birthday of a dog that turns `years`. */
function birthDateOfDogTurning(years: number): string {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear() - years}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

const page = (items: FeedItem[], next: string | null = null): FeedPage => ({ items, next });

/** An item of a kind this version does not know (a later version of the API may add one). */
const futureItem = (): FeedItem =>
  ({ ...none, kind: 'ShowcasePage', occurredAt: hoursAgo(1) }) as unknown as FeedItem;

// ---- Helpers

async function openFeed(routes: Record<string, MockHandler>, url = '/feed') {
  const mocked = mockApi(routes);
  await sessionStore.set(authResponse());
  await renderRouter(APP_DIR, { initialUrl: url });
  return mocked;
}

const feedCalls = (calls: MockRequest[]) =>
  calls.filter((call) => call.method === 'GET' && call.path.startsWith('/api/v1/feed'));
const queryOf = (call: MockRequest) => new URL(call.request.url).searchParams;

const chip = (name: string) => screen.getByRole('button', { name });

describe('the Fil tab', () => {
  it('is a tab of the app, right after the map', async () => {
    mockApi({ 'GET /api/v1/walks': () => ok([]), 'GET /api/v1/feed': () => ok(page([])) });
    await sessionStore.set(authResponse());
    await renderRouter(APP_DIR, { initialUrl: '/' });

    await fireEvent.press(await screen.findByText(t.tabs.feed));

    expect(screen).toHavePathname('/feed');
    expect(await screen.findByText(t.feed.emptyTitle)).toBeTruthy();
  });

  it('shows one card per kind: a souvenir, a new walk, a new dog, a birthday', async () => {
    await openFeed({
      'GET /api/v1/feed': () =>
        ok(
          page([
            souvenirItem({ text: 'Belle balade au bord du lac.' }),
            walkItem({ title: 'Tour du lac', acceptedDogsCount: 2, maxDogs: 6 }),
            newDogItem(),
            birthdayItem(),
          ]),
        ),
      [`GET /api/v1/dogs/${testDog.id}`]: () => ok(testDog),
    });

    // Souvenir: the card of task 47, with its paw.
    expect(await screen.findByText('Belle balade au bord du lac.')).toBeTruthy();
    expect(
      screen.getByRole('button', { name: format(t.souvenir.pawA11y, { count: 0 }) }),
    ).toBeTruthy();
    // New walk: title, day and time, place, places left and the button.
    expect(screen.getByText(t.feed.newWalk)).toBeTruthy();
    expect(screen.getByText('Tour du lac')).toBeTruthy();
    expect(screen.getByText(/Entrée du parc/)).toBeTruthy();
    expect(screen.getByText(plural(t.feed.placesLeft, 4))).toBeTruthy();
    expect(screen.getByRole('button', { name: /Voir la balade/ })).toBeTruthy();
    // New dog: its name, size, commune and the button.
    expect(screen.getByText(format(t.feed.newDog, { name: otherDog.name }))).toBeTruthy();
    expect(screen.getByText('Petit · Altkirch')).toBeTruthy();
    expect(screen.getByRole('button', { name: /Voir la fiche de Pixel/ })).toBeTruthy();
    // Birthday: a soft card that names the dog.
    expect(screen.getByLabelText(new RegExp(`${testDog.name}.*aujourd`))).toBeTruthy();
  });

  it('leaves out a card of a kind it does not know, with no hole and no crash', async () => {
    await openFeed({
      'GET /api/v1/feed': () =>
        ok(page([futureItem(), souvenirItem({ text: 'Avant' }), futureItem(), walkItem()])),
    });

    expect(await screen.findByText('Avant')).toBeTruthy();
    expect(screen.getByText(t.feed.newWalk)).toBeTruthy();
    expect(screen.queryByText(t.feed.emptyTitle)).toBeNull();
  });

  it('shows a walk that is full as « Complet »', async () => {
    await openFeed({
      'GET /api/v1/feed': () => ok(page([walkItem({ acceptedDogsCount: 6, maxDogs: 6 })])),
    });

    expect(await screen.findByText(t.walk.full)).toBeTruthy();
  });

  it('opens the walk, the dog page and the souvenir from their cards', async () => {
    const shown = souvenir({ id: 'souvenir-open', text: 'À ouvrir' });
    await openFeed({
      'GET /api/v1/feed': () =>
        ok(page([souvenirItem({ id: shown.id, text: shown.text }), walkItem(), newDogItem()])),
    });

    await fireEvent.press(await screen.findByRole('button', { name: /Voir la balade/ }));
    expect(screen).toHavePathname(`/walks/${walkResult().id}`);

    await act(async () => router.back());
    await fireEvent.press(await screen.findByRole('button', { name: /Voir la fiche de Pixel/ }));
    expect(screen).toHavePathname(`/dogs/${otherDog.id}`);

    await act(async () => router.back());
    await fireEvent.press(await screen.findByText('À ouvrir'));
    expect(screen).toHavePathname('/souvenirs/souvenir-open');
  });
});

describe('the birthday card', () => {
  it('says how old the dog turns, from the birth date on its page', async () => {
    await openFeed({
      'GET /api/v1/feed': () => ok(page([birthdayItem()])),
      [`GET /api/v1/dogs/${testDog.id}`]: () =>
        ok({ ...testDog, birthDate: birthDateOfDogTurning(4) }),
    });

    expect(
      await screen.findByText(
        format(t.feed.birthdayAge, { name: testDog.name, age: plural(t.dog.ageYears, 4) }),
      ),
    ).toBeTruthy();
  });

  it('still celebrates when the birth date cannot be read', async () => {
    await openFeed({
      'GET /api/v1/feed': () => ok(page([birthdayItem()])),
      [`GET /api/v1/dogs/${testDog.id}`]: () => problemResponse(404, 'dog.not_found'),
    });

    expect(await screen.findByText(format(t.feed.birthday, { name: testDog.name }))).toBeTruthy();
  });

  it('opens the dog page', async () => {
    await openFeed({
      'GET /api/v1/feed': () => ok(page([birthdayItem()])),
      [`GET /api/v1/dogs/${testDog.id}`]: () => ok(testDog),
    });

    await fireEvent.press(await screen.findByLabelText(new RegExp(`${testDog.name}.*aujourd`)));
    expect(screen).toHavePathname(`/dogs/${testDog.id}`);
  });
});

describe('the position', () => {
  it('sends the device position as a pair of coordinates', async () => {
    const { calls } = await openFeed({ 'GET /api/v1/feed': () => ok(page([walkItem()])) });

    await screen.findByText(t.feed.newWalk);
    const query = queryOf(feedCalls(calls)[0]!);
    expect(query.get('lat')).toBe('47.6234');
    expect(query.get('lng')).toBe('7.2376');
    expect(query.get('limit')).toBe('20');
  });

  it('loads the feed anyway, without a position, when the location is refused', async () => {
    jest
      .mocked(Location.requestForegroundPermissionsAsync)
      .mockResolvedValueOnce({ granted: false } as never);
    const { calls } = await openFeed({ 'GET /api/v1/feed': () => ok(page([walkItem()])) });

    expect(await screen.findByText(t.feed.newWalk)).toBeTruthy();
    const query = queryOf(feedCalls(calls)[0]!);
    expect(query.has('lat')).toBe(false);
    expect(query.has('lng')).toBe(false);
  });

  it('loads the feed anyway when no position can be read', async () => {
    jest.mocked(Location.getLastKnownPositionAsync).mockResolvedValueOnce(null);
    jest.mocked(Location.getCurrentPositionAsync).mockResolvedValueOnce(null as never);
    const { calls } = await openFeed({ 'GET /api/v1/feed': () => ok(page([walkItem()])) });

    expect(await screen.findByText(t.feed.newWalk)).toBeTruthy();
    expect(queryOf(feedCalls(calls)[0]!).has('lat')).toBe(false);
  });
});

describe('a position that is slow to come', () => {
  afterEach(() => {
    jest.useRealTimers();
    jest.mocked(Location.getLastKnownPositionAsync).mockImplementation(
      async () =>
        ({
          coords: { latitude: 47.6234, longitude: 7.2376 },
          timestamp: 0,
        }) as never,
    );
  });

  /**
   * The device never answers until `give` is called: for the feed screen and for the launch
   * prefetch, which both read the last known position.
   */
  function slowPosition() {
    let give!: (position: Location.LocationObject) => void;
    const pending = new Promise<Location.LocationObject>((resolve) => {
      give = resolve;
    });
    jest.mocked(Location.getLastKnownPositionAsync).mockImplementation(() => pending);
    return (latitude: number, longitude: number) => {
      // The fresh reading that follows the last known position confirms it.
      jest
        .mocked(Location.getCurrentPositionAsync)
        .mockResolvedValueOnce({ coords: { latitude, longitude } } as Location.LocationObject);
      give({ coords: { latitude, longitude } } as Location.LocationObject);
    };
  }

  it('loads the feed without a position after 1.5 seconds, and does not reload it when the position arrives', async () => {
    const give = slowPosition();
    jest.useFakeTimers();
    const { calls } = await openFeed({ 'GET /api/v1/feed': () => ok(page([walkItem()])) });

    // Still within the wait: « Chargement… », and nothing asked of the API yet.
    await act(async () => jest.advanceTimersByTime(FEED_POSITION_WAIT_MS - 100));
    expect(feedCalls(calls)).toHaveLength(0);
    expect(screen.queryByText(t.feed.newWalk)).toBeNull();

    await act(async () => jest.advanceTimersByTime(200));
    expect(await screen.findByText(t.feed.newWalk)).toBeTruthy();
    expect(feedCalls(calls)).toHaveLength(1);
    expect(queryOf(feedCalls(calls)[0]!).has('lat')).toBe(false);
    expect(queryOf(feedCalls(calls)[0]!).has('lng')).toBe(false);

    // The position arrives: the list stays as it is, no new read.
    await act(async () => give(47.5, 7.2));
    await act(async () => jest.advanceTimersByTime(2000));
    expect(feedCalls(calls)).toHaveLength(1);
    expect(screen.getByText(t.feed.newWalk)).toBeTruthy();

    // The next refresh uses it.
    const { onRefresh } = screen.getByTestId('feed-list').props.refreshControl.props;
    await act(async () => onRefresh());
    expect(feedCalls(calls)).toHaveLength(2);
    expect(queryOf(feedCalls(calls)[1]!).get('lat')).toBe('47.5');
    expect(queryOf(feedCalls(calls)[1]!).get('lng')).toBe('7.2');
  });

  it('does not wait for the end of the delay when the position is known sooner', async () => {
    const give = slowPosition();
    jest.useFakeTimers();
    const { calls } = await openFeed({ 'GET /api/v1/feed': () => ok(page([walkItem()])) });

    await act(async () => jest.advanceTimersByTime(500));
    await act(async () => give(47.5, 7.2));

    expect(await screen.findByText(t.feed.newWalk)).toBeTruthy();
    expect(feedCalls(calls)).toHaveLength(1);
    expect(queryOf(feedCalls(calls)[0]!).get('lat')).toBe('47.5');
  });
});

describe('a position refined after the first one', () => {
  const at = (latitude: number, longitude: number) =>
    ({ coords: { latitude, longitude } }) as Location.LocationObject;

  /** The last known position is `first`; the fresh reading answers only when `refine` is called. */
  function refinedPosition(first: Location.LocationObject) {
    let refine!: (position: Location.LocationObject) => void;
    jest.mocked(Location.getLastKnownPositionAsync).mockResolvedValueOnce(first);
    jest.mocked(Location.getCurrentPositionAsync).mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          refine = resolve;
        }),
    );
    return (position: Location.LocationObject) => refine(position);
  }

  it('loads at once with the last known position and ignores a fresh one within 500 m', async () => {
    const refine = refinedPosition(at(47.5, 7.2));
    const { calls } = await openFeed({ 'GET /api/v1/feed': () => ok(page([walkItem()])) });

    // The fresh reading has not answered: the feed is already loaded with the last known position.
    expect(await screen.findByText(t.feed.newWalk)).toBeTruthy();
    expect(feedCalls(calls)).toHaveLength(1);
    expect(queryOf(feedCalls(calls)[0]!).get('lat')).toBe('47.5');

    // About 110 m away: not published, so the next refresh still uses the first position.
    await act(async () => refine(at(47.501, 7.2)));
    expect(feedCalls(calls)).toHaveLength(1);
    const { onRefresh } = screen.getByTestId('feed-list').props.refreshControl.props;
    await act(async () => onRefresh());
    expect(feedCalls(calls)).toHaveLength(2);
    expect(queryOf(feedCalls(calls)[1]!).get('lat')).toBe('47.5');
  });

  it('does not reload for a moved fresh position: the next refresh uses it', async () => {
    const refine = refinedPosition(at(47.5, 7.2));
    const { calls } = await openFeed({ 'GET /api/v1/feed': () => ok(page([walkItem()])) });
    expect(await screen.findByText(t.feed.newWalk)).toBeTruthy();
    expect(queryOf(feedCalls(calls)[0]!).get('lat')).toBe('47.5');

    await act(async () => refine(at(47.9, 7.5)));
    expect(feedCalls(calls)).toHaveLength(1);
    const { onRefresh } = screen.getByTestId('feed-list').props.refreshControl.props;
    await act(async () => onRefresh());
    expect(feedCalls(calls)).toHaveLength(2);
    expect(queryOf(feedCalls(calls)[1]!).get('lat')).toBe('47.9');
  });
});

describe('the filters', () => {
  const routes = () => ({
    'GET /api/v1/feed': (call: MockRequest) => {
      const filter = queryOf(call).get('filter');
      return ok(
        page([
          filter === 'Friends'
            ? souvenirItem({ text: 'Chez les amis' })
            : filter === 'Nearby'
              ? souvenirItem({ text: 'Dans mon coin' })
              : souvenirItem({ text: 'Tout le fil' }),
        ]),
      );
    },
  });

  it('opens on « Autour de moi », lit, and reads the feed with that filter', async () => {
    const { calls } = await openFeed(routes());

    expect(await screen.findByText('Dans mon coin')).toBeTruthy();
    expect(chip(t.feed.nearby)).toBeSelected();
    expect(chip(t.feed.friends)).not.toBeSelected();
    expect(queryOf(feedCalls(calls)[0]!).get('filter')).toBe('Nearby');
    expect(feedCalls(calls).some((call) => queryOf(call).get('filter') === 'All')).toBe(false);
  });

  it('reads the feed again with the other chip pressed', async () => {
    const { calls } = await openFeed(routes());
    await screen.findByText('Dans mon coin');

    await fireEvent.press(chip(t.feed.friends));
    expect(await screen.findByText('Chez les amis')).toBeTruthy();
    expect(queryOf(feedCalls(calls).at(-1)!).get('filter')).toBe('Friends');
    expect(chip(t.feed.friends)).toBeSelected();
  });

  it('lights one chip at a time', async () => {
    await openFeed(routes());
    await screen.findByText('Dans mon coin');

    await fireEvent.press(chip(t.feed.friends));
    await screen.findByText('Chez les amis');
    expect(chip(t.feed.friends)).toBeSelected();
    expect(chip(t.feed.nearby)).not.toBeSelected();

    await fireEvent.press(chip(t.feed.nearby));
    await screen.findByText('Dans mon coin');
    expect(chip(t.feed.nearby)).toBeSelected();
    expect(chip(t.feed.friends)).not.toBeSelected();
  });

  it('goes back to everything when the lit chip is pressed again', async () => {
    const { calls } = await openFeed(routes());
    await screen.findByText('Dans mon coin');

    await fireEvent.press(chip(t.feed.nearby));

    expect(await screen.findByText('Tout le fil')).toBeTruthy();
    expect(queryOf(feedCalls(calls).at(-1)!).get('filter')).toBe('All');
    expect(chip(t.feed.nearby)).not.toBeSelected();
    expect(chip(t.feed.friends)).not.toBeSelected();
  });
});

describe('more pages and refreshing', () => {
  const firstPage = page([souvenirItem({ id: 's-1', text: 'Premier souvenir' })], 'cursor-2');
  const secondPage = page([souvenirItem({ id: 's-2', text: 'Deuxième souvenir' })]);

  async function endReached() {
    await fireEvent(screen.getByTestId('feed-list'), 'endReached');
  }

  it('loads the next page at the end of the list, with the cursor sent back unchanged', async () => {
    const { calls } = await openFeed({
      'GET /api/v1/feed': (call) =>
        ok(queryOf(call).get('before') === 'cursor-2' ? secondPage : firstPage),
    });
    await screen.findByText('Premier souvenir');
    expect(screen.queryByText('Deuxième souvenir')).toBeNull();

    await endReached();

    expect(await screen.findByText('Deuxième souvenir')).toBeTruthy();
    expect(screen.getByText('Premier souvenir')).toBeTruthy();
    expect(queryOf(feedCalls(calls).at(-1)!).get('before')).toBe('cursor-2');
  });

  it('asks for nothing more once the last page is there', async () => {
    const { calls } = await openFeed({ 'GET /api/v1/feed': () => ok(secondPage) });
    await screen.findByText('Deuxième souvenir');

    await endReached();

    expect(feedCalls(calls)).toHaveLength(1);
  });

  it('says the next page failed and tries again', async () => {
    let failing = true;
    await openFeed({
      'GET /api/v1/feed': (call) => {
        if (queryOf(call).get('before') !== 'cursor-2') return ok(firstPage);
        return failing ? problemResponse(429, 'rate_limit.exceeded') : ok(secondPage);
      },
    });
    await screen.findByText('Premier souvenir');

    await endReached();
    expect(await screen.findByText(t.feed.loadMoreFailed)).toBeTruthy();
    expect(screen.getByText('Premier souvenir')).toBeTruthy();

    failing = false;
    await fireEvent.press(screen.getByRole('button', { name: t.common.retry }));
    expect(await screen.findByText('Deuxième souvenir')).toBeTruthy();
  });

  it('keeps reading when a whole page holds only cards it cannot show', async () => {
    await openFeed({
      'GET /api/v1/feed': (call) =>
        ok(
          queryOf(call).get('before') === 'cursor-2'
            ? secondPage
            : page([futureItem(), futureItem()], 'cursor-2'),
        ),
    });

    expect(await screen.findByText('Deuxième souvenir')).toBeTruthy();
    expect(screen.queryByText(t.feed.emptyTitle)).toBeNull();
  });

  it('reads the feed again on pull to refresh', async () => {
    let served = 0;
    const { calls } = await openFeed({
      'GET /api/v1/feed': () => {
        served += 1;
        return ok(page([souvenirItem({ text: served === 1 ? 'Ancien' : 'Récent' })]));
      },
    });
    await screen.findByText('Ancien');

    const { onRefresh } = screen.getByTestId('feed-list').props.refreshControl.props;
    await act(async () => onRefresh());

    expect(await screen.findByText('Récent')).toBeTruthy();
    expect(feedCalls(calls)).toHaveLength(2);
  });

  it('is read again after a paw, since the feed shares the souvenirs cache', async () => {
    let paws = 0;
    const { calls } = await openFeed({
      'GET /api/v1/feed': () => ok(page([souvenirItem({ id: 's-paw', pawCount: paws })])),
      'PUT /api/v1/souvenirs/s-paw/paw': () => {
        paws = 1;
        return noContent();
      },
    });
    await screen.findByRole('button', { name: format(t.souvenir.pawA11y, { count: 0 }) });

    await fireEvent.press(
      screen.getByRole('button', { name: format(t.souvenir.pawA11y, { count: 0 }) }),
    );

    await waitFor(() => expect(feedCalls(calls)).toHaveLength(2));
    expect(
      await screen.findByRole('button', { name: format(t.souvenir.pawedA11y, { count: 1 }) }),
    ).toBeTruthy();
  });
});

describe('empty and failed feed', () => {
  it('invites to publish a souvenir or to look for a walk when nothing is there', async () => {
    await openFeed({ 'GET /api/v1/feed': () => ok(page([])) });

    expect(await screen.findByText(t.feed.emptyTitle)).toBeTruthy();
    expect(screen.getByText(t.feed.emptyMessage)).toBeTruthy();

    await fireEvent.press(screen.getByRole('button', { name: t.feed.emptyPublish }));
    expect(screen).toHavePathname('/souvenirs/new');
  });

  it('sends to the walks from the empty feed', async () => {
    mockApi({ 'GET /api/v1/feed': () => ok(page([])), 'GET /api/v1/walks': () => ok([]) });
    await sessionStore.set(authResponse());
    await renderRouter(APP_DIR, { initialUrl: '/feed' });

    await fireEvent.press(await screen.findByRole('button', { name: t.feed.emptyFindWalk }));

    expect(screen).toHavePathname('/');
  });

  it('says friends have published nothing, with a way to « Mes amis »', async () => {
    await openFeed({
      'GET /api/v1/feed': (call) =>
        ok(page(queryOf(call).get('filter') === 'Friends' ? [] : [souvenirItem({ text: 'Tout' })])),
      'GET /api/v1/me/friends': () => ok({ items: [], next: null }),
      'GET /api/v1/me/friend-requests': () => ok({ items: [], next: null }),
      'GET /api/v1/me/friend-suggestions': () => ok([]),
    });
    await screen.findByText('Tout');

    await fireEvent.press(chip(t.feed.friends));

    expect(await screen.findByText(t.feed.friendsEmptyTitle)).toBeTruthy();
    expect(screen.queryByText(t.feed.emptyTitle)).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: t.feed.friendsEmptyAction }));
    expect(screen).toHavePathname('/friends');
  });

  it('shows « Réessayer » when the feed cannot be read, and reads it again', async () => {
    let failing = true;
    await openFeed({
      'GET /api/v1/feed': () =>
        failing ? problemResponse(429, 'rate_limit.exceeded') : ok(page([walkItem()])),
    });

    const retry = await screen.findByRole('button', { name: t.common.retry });
    failing = false;
    await fireEvent.press(retry);

    expect(await screen.findByText(t.feed.newWalk)).toBeTruthy();
  });
});

describe('the header', () => {
  it('has no « + Souvenir » button: a souvenir is created from the tab bar', async () => {
    await openFeed({ 'GET /api/v1/feed': () => ok(page([walkItem()])) });
    await screen.findByText(t.feed.newWalk);

    expect(screen.queryByRole('button', { name: t.souvenir.addA11y })).toBeNull();
    expect(screen.queryByText(t.souvenir.add)).toBeNull();
  });
});

describe('the greeting', () => {
  const visitRoute = (newCount: number, capped = false) => ({
    'POST /api/v1/feed/visit': () => ok({ newCount, capped }),
  });
  const visitCalls = (calls: MockRequest[]) =>
    calls.filter((call) => call.method === 'POST' && call.path === '/api/v1/feed/visit');

  it('greets the member by first name, with the happy mascot', async () => {
    await openFeed({ 'GET /api/v1/feed': () => ok(page([walkItem()])), ...visitRoute(0) });

    expect(await screen.findByText(format(t.feed.greetingNamed, { name: 'Léa' }))).toBeTruthy();
    expect(screen.getByTestId('mascot-happy', { includeHiddenElements: true })).toBeTruthy();
    expect(screen.getByRole('header', { name: /Bonjour/ })).toBeTruthy();
  });

  it('sets the greeting title in 30/34, one step under « Discussions » (34/40)', async () => {
    await openFeed({ 'GET /api/v1/feed': () => ok(page([walkItem()])), ...visitRoute(0) });

    const title = await screen.findByText(format(t.feed.greetingNamed, { name: 'Léa' }));
    expect(StyleSheet.flatten(title.props.style)).toMatchObject({
      fontSize: 30,
      lineHeight: 34,
    });
  });

  it('has the Agenda disc at the right of the greeting, centred on the row, and opens the Agenda', async () => {
    await openFeed({ 'GET /api/v1/feed': () => ok(page([walkItem()])), ...visitRoute(2) });

    const row = await screen.findByTestId('feed-greeting');
    expect(StyleSheet.flatten(row.props.style)).toMatchObject({
      flexDirection: 'row',
      alignItems: 'center',
    });
    const agenda = within(row).getByRole('button', { name: t.agenda.buttonA11y });
    await fireEvent.press(agenda);
    expect(screen).toHavePathname('/agenda');
  });

  it('sets the caption in 15/20 under the title, and the mascot at 52 (the head drawn 48)', async () => {
    await openFeed({ 'GET /api/v1/feed': () => ok(page([walkItem()])), ...visitRoute(2) });

    const caption = await screen.findByText('Deux nouvelles à renifler.');
    expect(StyleSheet.flatten(caption.props.style)).toMatchObject({
      fontSize: 15,
      lineHeight: 20,
    });
    const mascot = screen.getByTestId('mascot-happy', { includeHiddenElements: true });
    expect(StyleSheet.flatten(mascot.props.style)).toMatchObject({ width: 52, height: 52 });
  });

  it('says what is new since the last visit, in words up to nine', async () => {
    await openFeed({ 'GET /api/v1/feed': () => ok(page([walkItem()])), ...visitRoute(2) });

    expect(await screen.findByText('Deux nouvelles à renifler.')).toBeTruthy();
  });

  it('writes 12 in digits, and says « Plus de 20 » when capped', async () => {
    await openFeed({ 'GET /api/v1/feed': () => ok(page([walkItem()])), ...visitRoute(12) });
    expect(await screen.findByText('12 nouvelles à renifler.')).toBeTruthy();
    screen.unmount();

    await openFeed({
      'GET /api/v1/feed': () => ok(page([walkItem()])),
      ...visitRoute(20, true),
    });
    expect(await screen.findByText('Plus de 20 nouvelles à renifler.')).toBeTruthy();
  });

  it('says « Tu es à jour. » when nothing is new, and when the API has no such route', async () => {
    await openFeed({ 'GET /api/v1/feed': () => ok(page([])), ...visitRoute(0) });
    expect(await screen.findAllByText(t.states.upToDate)).toHaveLength(1);
    screen.unmount();

    // No route for the visit: 404, no count.
    await openFeed({ 'GET /api/v1/feed': () => ok(page([])) });
    expect(await screen.findAllByText(t.states.upToDate)).toHaveLength(1);
  });

  it('records the visit once the tab is shown, with the position the feed reads with', async () => {
    const { calls } = await openFeed({
      'GET /api/v1/feed': () => ok(page([walkItem()])),
      ...visitRoute(1),
    });

    expect(await screen.findByText('Une nouvelle à renifler.')).toBeTruthy();
    expect(visitCalls(calls)).toHaveLength(1);
    expect(visitCalls(calls)[0]!.json).toEqual({ lat: 47.6234, lng: 7.2376 });
  });

  it('records the visit without a position when there is none', async () => {
    jest
      .mocked(Location.requestForegroundPermissionsAsync)
      .mockResolvedValueOnce({ granted: false } as never);
    const { calls } = await openFeed({
      'GET /api/v1/feed': () => ok(page([walkItem()])),
      ...visitRoute(1),
    });

    expect(await screen.findByText('Une nouvelle à renifler.')).toBeTruthy();
    expect(visitCalls(calls)[0]!.json).toEqual({});
  });

  it('does not change the count when a filter is lit', async () => {
    const { calls } = await openFeed({
      'GET /api/v1/feed': () => ok(page([walkItem()])),
      ...visitRoute(3),
    });
    await screen.findByText('Trois nouvelles à renifler.');

    await fireEvent.press(chip(t.feed.nearby));

    expect(await screen.findByText('Trois nouvelles à renifler.')).toBeTruthy();
    expect(visitCalls(calls)).toHaveLength(1);
  });
});

describe('the new walk as a coat block', () => {
  it('is the fawn coat block, with its map strip, its sticker badge and its place line', async () => {
    await openFeed({
      'GET /api/v1/feed': () =>
        ok(page([walkItem({ title: 'Tour du lac', acceptedDogsCount: 2, maxDogs: 6 })])),
    });

    expect(await screen.findByTestId('coat-block-fawn')).toBeTruthy();
    expect(screen.getByTestId('walk-map-strip', { includeHiddenElements: true })).toBeTruthy();
    expect(screen.getByTestId('sticker-badge-face')).toBeTruthy();
    expect(screen.getByText(plural(t.feed.placesLeft, 4))).toBeTruthy();
    expect(screen.getByText(/Entrée du parc/)).toBeTruthy();
  });

  it('lays the places left over the map strip, not beside the button', async () => {
    await openFeed({
      'GET /api/v1/feed': () => ok(page([walkItem({ acceptedDogsCount: 2, maxDogs: 6 })])),
    });

    const strip = await screen.findByTestId('coat-block-strip');
    const overlay = within(strip).getByTestId('coat-block-strip-sticker');
    expect(within(overlay).getByText(plural(t.feed.placesLeft, 4))).toBeTruthy();
    // The face of the sticker is 10 from the top and the right of the strip (the 2 of its shadow
    // are taken off the right).
    expect(StyleSheet.flatten(overlay.props.style)).toMatchObject({
      position: 'absolute',
      top: 10,
      right: 8,
    });
    // The button is drawn across the block, with nothing beside it.
    const face = screen.getByTestId('coat-block-button-face', { includeHiddenElements: true });
    expect(within(face).getByText(t.feed.openWalk, { includeHiddenElements: true })).toBeTruthy();
    expect(
      within(face).queryByText(plural(t.feed.placesLeft, 4), { includeHiddenElements: true }),
    ).toBeNull();
  });

  it('writes the place first and the distance last, in the place line', async () => {
    await openFeed({
      'GET /api/v1/feed': () => ok(page([walkItem({ locationLabel: 'Parking de la mairie' })])),
    });

    const distance = format(t.walk.distance, { distance: formatDistance(1250) });
    const line = await screen.findByText(`Parking de la mairie · ${distance}`);
    expect(StyleSheet.flatten(line.props.style)).toMatchObject({
      fontSize: 13,
      lineHeight: 18,
      fontWeight: '500',
    });
  });

  it('is the roomier block of the mock-up: padding 20, groups 14 apart, title 24/28 and a paw before the kicker', async () => {
    await openFeed({ 'GET /api/v1/feed': () => ok(page([walkItem({ title: 'Tour du lac' })])) });

    const block = await screen.findByTestId('coat-block-fawn');
    expect(StyleSheet.flatten(block.props.style)).toMatchObject({
      padding: 20,
      gap: 14,
      borderRadius: 28,
    });
    expect(StyleSheet.flatten(screen.getByText('Tour du lac').props.style)).toMatchObject({
      fontSize: 24,
      lineHeight: 28,
    });
    expect(
      within(block).getByTestId('glyph-pawMark', { includeHiddenElements: true }),
    ).toBeTruthy();
    const strip = screen.getByTestId('coat-block-strip');
    expect(StyleSheet.flatten(strip.props.style)).toMatchObject({ height: 96 });
  });

  it('opens the walk from anywhere on the block', async () => {
    await openFeed({ 'GET /api/v1/feed': () => ok(page([walkItem()])) });

    await fireEvent.press(await screen.findByTestId('coat-block-fawn'));

    expect(screen).toHavePathname(`/walks/${walkResult().id}`);
  });

  it('is one coat block per screen: the next new walks are plain cards, as whole targets', async () => {
    const second = walkItem({ id: 'walk-second', title: 'Balade du soir' });
    await openFeed({ 'GET /api/v1/feed': () => ok(page([walkItem(), second])) });

    await screen.findByTestId('coat-block-fawn');
    expect(screen.getAllByTestId('coat-block-fawn')).toHaveLength(1);
    expect(screen.getAllByText(t.feed.newWalk)).toHaveLength(2);

    await fireEvent.press(
      screen.getByRole('button', {
        name: new RegExp(format(t.feed.openWalkA11y, { title: 'Balade du soir' })),
      }),
    );
    expect(screen).toHavePathname('/walks/walk-second');
  });
});

describe('the end of the feed', () => {
  it('ends on « Tu es à jour. » once everything is loaded', async () => {
    await openFeed({ 'GET /api/v1/feed': () => ok(page([souvenirItem()])) });

    expect(await screen.findByTestId('feed-end')).toHaveTextContent(t.states.upToDate);
    // The asleep mascot sits on its sand disc, 44 in 56 (charter 5.3, 4.21).
    expect(screen.getByTestId('mascot-asleep', { includeHiddenElements: true })).toBeTruthy();
    expect(screen.getByTestId('feed-end-disc', { includeHiddenElements: true })).toBeTruthy();
  });

  it('does not say it while the next page is still to come', async () => {
    await openFeed({ 'GET /api/v1/feed': () => ok(page([souvenirItem()], 'cursor-2')) });

    await screen.findByText('Belle balade au bord du lac.');
    expect(screen.queryByTestId('feed-end')).toBeNull();
    expect(screen.queryByTestId('mascot-asleep', { includeHiddenElements: true })).toBeNull();
  });
});

describe('a souvenir card of the feed', () => {
  it('opens the souvenir from anywhere on the card', async () => {
    await openFeed({
      'GET /api/v1/feed': () => ok(page([souvenirItem({ id: 'souvenir-card-open' })])),
    });

    await fireEvent.press(await screen.findByTestId('souvenir-card'));

    expect(screen).toHavePathname('/souvenirs/souvenir-card-open');
  });
});

describe('the « … » of a souvenir card of the feed', () => {
  const menuOf = (name: string) => format(t.souvenir.actionsA11y, { name });
  const mine = (overrides: Parameters<typeof souvenir>[0] = {}) =>
    souvenirItem({ author: testUser, text: 'Ma balade', ...overrides });

  it('offers « Signaler » only on someone else’s souvenir, and opens the report', async () => {
    const shown = souvenirItem({ author: otherUser });
    await openFeed({ 'GET /api/v1/feed': () => ok(page([shown])) });

    await screen.findByText('Belle balade au bord du lac.');
    expect(await openMenu(menuOf(otherUser.displayName))).toEqual([t.souvenir.report]);
    await fireEvent.press(await screen.findByRole('menuitem', { name: t.souvenir.report }));

    await waitFor(() => expect(screen).toHavePathname('/report'));
    expect(screen).toHaveSearchParams({
      kind: 'souvenir',
      id: shown.souvenir!.id,
      name: otherUser.displayName,
    });
  });

  it('offers « Modifier le souvenir » and « Supprimer le souvenir » on mine, and no report', async () => {
    await openFeed({ 'GET /api/v1/feed': () => ok(page([mine()])) });

    await screen.findByText('Ma balade');
    expect(await openMenu(menuOf(testUser.displayName))).toEqual([
      t.souvenir.edit,
      t.souvenir.delete,
    ]);
  });

  it('opens my souvenir in edit mode with « Modifier le souvenir »', async () => {
    const shown = mine();
    await openFeed({
      'GET /api/v1/feed': () => ok(page([shown])),
      [`GET /api/v1/souvenirs/${shown.souvenir!.id}`]: () => ok(shown.souvenir),
      [`GET /api/v1/souvenirs/${shown.souvenir!.id}/comments`]: () => ok({ items: [], next: null }),
      'GET /api/v1/me/dogs': () => ok([testDog]),
    });

    await screen.findByText('Ma balade');
    await chooseFromMenu(menuOf(testUser.displayName), t.souvenir.edit);

    await waitFor(() => expect(screen).toHavePathname(`/souvenirs/${shown.souvenir!.id}`));
    expect(await screen.findByRole('button', { name: t.souvenir.save })).toBeTruthy();
  });

  it('deletes my souvenir after a confirmation, and reads the feed again', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    const shown = mine();
    const { calls } = await openFeed({
      'GET /api/v1/feed': () => ok(page([shown])),
      [`DELETE /api/v1/souvenirs/${shown.souvenir!.id}`]: noContent,
    });

    await screen.findByText('Ma balade');
    const reads = feedCalls(calls).length;
    await chooseFromMenu(menuOf(testUser.displayName), t.souvenir.delete);
    expect(alert.mock.calls.at(-1)![0]).toBe(t.souvenir.deleteConfirmTitle);
    expect(calls.some((call) => call.method === 'DELETE')).toBe(false);
    const buttons = alert.mock.calls.at(-1)![2] as { style?: string; onPress?: () => void }[];
    await act(async () => buttons.find((button) => button.style === 'destructive')!.onPress!());

    await waitFor(() => expect(calls.some((call) => call.method === 'DELETE')).toBe(true));
    await waitFor(() => expect(feedCalls(calls).length).toBeGreaterThan(reads));
  });
});

describe('the post card of the feed, as in the mock-up', () => {
  it('draws the header on 68, the avatar on 40 and the name in 16/22', async () => {
    await openFeed({ 'GET /api/v1/feed': () => ok(page([souvenirItem({ author: otherUser })])) });

    const header = await screen.findByTestId('souvenir-header');
    expect(StyleSheet.flatten(header.props.style)).toMatchObject({
      minHeight: 68,
      paddingLeft: 16,
      paddingRight: 8,
    });
    expect(
      StyleSheet.flatten(screen.getAllByText(otherUser.displayName)[0]!.props.style),
    ).toMatchObject({
      fontSize: 16,
      lineHeight: 22,
      fontWeight: '600',
    });
  });

  it('puts the paw, the comments and the dog tag, pushed to the right, on one row', async () => {
    await openFeed({
      'GET /api/v1/feed': () =>
        ok(page([souvenirItem({ dogs: [dogSummary(testDog)], pawCount: 6, commentCount: 3 })])),
    });

    const row = await screen.findByTestId('souvenir-reactions');
    expect(
      within(row).getByRole('button', { name: format(t.souvenir.pawA11y, { count: 6 }) }),
    ).toBeTruthy();
    expect(
      within(row).getByRole('button', { name: new RegExp(plural(t.souvenir.commentCount, 3)) }),
    ).toBeTruthy();
    const dogs = within(row).getByTestId('souvenir-dogs');
    expect(within(dogs).getByRole('button', { name: testDog.name })).toBeTruthy();
    expect(StyleSheet.flatten(dogs.props.style)).toMatchObject({
      flex: 1,
      justifyContent: 'flex-end',
    });
    expect(StyleSheet.flatten(row.props.style)).toMatchObject({
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
    });
  });

  it('draws the paw filled in fawn once given, and the counts in 15/20 semibold', async () => {
    await openFeed({
      'GET /api/v1/feed': () =>
        ok(page([souvenirItem({ pawedByMe: true, pawCount: 6, commentCount: 3 })])),
    });

    const count = await screen.findByText('6');
    expect(StyleSheet.flatten(count.props.style)).toMatchObject({
      fontSize: 15,
      lineHeight: 20,
      fontWeight: '600',
    });
    const row = screen.getByTestId('souvenir-reactions');
    expect(within(row).getByTestId('glyph-pawMark', { includeHiddenElements: true })).toBeTruthy();
    expect(within(row).getByTestId('glyph-tabInbox', { includeHiddenElements: true })).toBeTruthy();
  });

  it('draws a pair of photos 180 high, 2 apart', async () => {
    await openFeed({
      'GET /api/v1/feed': () =>
        ok(page([souvenirItem({ photos: [photoFixture(1), photoFixture(2)] })])),
    });

    const photos = await screen.findAllByTestId('photo-thumbnail');
    expect(photos).toHaveLength(2);
    // The photo sits in a cell of the pair: 180 high, 2 apart (1 of padding on each side).
    let cell = photos[0]!.parent;
    while (cell && StyleSheet.flatten(cell.props.style)?.height !== 180) cell = cell.parent;
    expect(cell).toBeTruthy();
    expect(StyleSheet.flatten(cell!.parent!.props.style)).toMatchObject({ padding: 1 });
  });
});

describe('the author of a feed souvenir', () => {
  it('opens their profile', async () => {
    await openFeed({ 'GET /api/v1/feed': () => ok(page([souvenirItem({ author: otherUser })])) });

    await fireEvent.press(
      await screen
        .findAllByRole('button', {
          name: format(t.souvenir.authorA11y, { name: otherUser.displayName }),
        })
        .then((buttons) => buttons[0]!),
    );

    expect(screen).toHavePathname(`/users/${otherUser.id}`);
  });
});
