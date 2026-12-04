import * as Location from 'expo-location';
import { router } from 'expo-router';
import { act, fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';

import { sessionStore } from '@/auth/sessionStore';
import { pickPhotos } from '@/lib/photoPicker';
import { resetWelcomeNudge } from '@/lib/welcomeNudge';
import { enumLabel, format, plural, t } from '@/strings';
import {
  authResponse,
  careFixture,
  careInDays,
  carerProfile,
  dogMember,
  dogSummary,
  dogWith,
  jsonResponse,
  otherDog,
  otherUser,
  photoFixture,
  souvenir,
  testDog,
  testUser,
  walkDetail,
  walkResult,
} from '@/test/fixtures';
import { mockApi, ok, type MockHandler } from '@/test/mockApi';

jest.mock('@/lib/photoPicker', () => ({
  pickPhoto: jest.fn(),
  pickPhotos: jest.fn(),
  CameraPermissionError: class CameraPermissionError extends Error {},
}));

const APP_DIR = './src/app';
const newMember = { displayName: 'Nouveau membre' };
const cell = { label: 'Altkirch', latitude: 47.5, longitude: 7.15, radiusMeters: 1414 };

beforeEach(() => resetWelcomeNudge());
afterEach(async () => {
  await act(() => sessionStore.clear());
  jest.restoreAllMocks();
  jest.mocked(pickPhotos).mockReset();
});

const query = (call: { path: string }) =>
  Object.fromEntries(new URL(`http://x${call.path}`).searchParams);

// ---- The welcome of a new member without a dog

/** What the API answers to a brand new account: the default name, no dog, no carer profile. */
function signUpRoutes(extra: Record<string, MockHandler> = {}): Record<string, MockHandler> {
  return {
    'GET /api/v1/me': () => ok({ ...testUser, ...newMember }),
    'GET /api/v1/me/dogs': () => ok([]),
    'PATCH /api/v1/me': () => ok({ ...testUser, displayName: 'Léa' }),
    'GET /api/v1/me/carer-profile': () => ok(carerProfile()),
    ...extra,
  };
}

/** Signs up, fills in the name and saves: the next screen is the welcome choice. */
async function reachWelcome(extra: Record<string, MockHandler> = {}) {
  const mocked = mockApi(signUpRoutes(extra));
  await sessionStore.set(authResponse({ user: newMember }));
  await renderRouter(APP_DIR, { initialUrl: '/' });
  await fireEvent.changeText(await screen.findByLabelText(t.profile.displayName), 'Léa');
  await fireEvent.press(screen.getByRole('button', { name: t.common.save }));
  await screen.findByText(t.welcome.intro);
  return mocked;
}

const choice = (title: string) => screen.getByRole('button', { name: new RegExp(`^${title}`) });

describe('the welcome of a member without a dog', () => {
  it('offers the four choices after the profile, and none is imposed', async () => {
    await reachWelcome();

    expect(screen).toHavePathname('/welcome');
    for (const title of [
      t.welcome.haveDog,
      t.welcome.canCare,
      t.welcome.both,
      t.welcome.discover,
    ]) {
      expect(choice(title)).toBeTruthy();
    }
    // Not the old injunction to add a first dog, and the way out is the whole app.
    expect(screen.queryByText(t.dog.welcome)).toBeNull();
    expect(screen.getByText(t.welcome.findLater)).toBeTruthy();
  });

  it('« Je découvre » goes straight to the map, nothing else asked', async () => {
    const { calls } = await reachWelcome();

    await fireEvent.press(choice(t.welcome.discover));

    expect(await screen.findByLabelText(t.discover.mapLabel)).toBeTruthy();
    expect(screen).toHavePathname('/');
    expect(calls.filter((call) => call.method !== 'GET')).toHaveLength(1); // the profile PATCH only
  });

  it('« J’ai un chien » opens the first dog, which can be put off', async () => {
    await reachWelcome();

    await fireEvent.press(choice(t.welcome.haveDog));

    expect(await screen.findByText(t.dog.welcome)).toBeTruthy();
    expect(screen).toHavePathname('/dogs/new');
    await fireEvent.press(screen.getByRole('button', { name: t.welcome.skip }));
    expect(await screen.findByLabelText(t.discover.mapLabel)).toBeTruthy();
    expect(screen).toHavePathname('/');
  });

  it('« Je peux garder des chiens » leads to the carer profile, then to « Ma zone »', async () => {
    jest.mocked(Location.reverseGeocodeAsync).mockResolvedValue([{ city: cell.label }] as never);
    const { calls } = await reachWelcome({
      'PUT /api/v1/me/carer-profile': () =>
        ok(carerProfile({ isAvailable: true, careKinds: ['OneOffWalk'], updatedAt: '2026-12-01' })),
      'PUT /api/v1/me/home-area': () => ok(cell),
    });

    await fireEvent.press(choice(t.welcome.canCare));

    expect(await screen.findByText(t.welcome.carerStep)).toBeTruthy();
    expect(screen).toHavePathname('/carer-profile');
    await fireEvent(screen.getByRole('switch', { name: t.carer.available }), 'valueChange', true);
    await fireEvent.press(screen.getByRole('checkbox', { name: 'Promenade' }));
    await fireEvent.press(screen.getByRole('checkbox', { name: 'Petit' }));
    await fireEvent.press(screen.getByRole('button', { name: t.carer.save }));

    // « Ma zone » comes next, since there is none yet.
    expect(await screen.findByText(t.welcome.areaStep)).toBeTruthy();
    expect(screen).toHavePathname('/home-area');
    const carerPut = calls.find(
      (call) => call.method === 'PUT' && call.path.endsWith('carer-profile'),
    );
    expect(carerPut?.json).toMatchObject({ isAvailable: true, careKinds: ['OneOffWalk'] });

    await fireEvent(screen.getByTestId('meeting-point-map'), 'press', {
      nativeEvent: { coordinate: { latitude: 47.51234, longitude: 7.16789 } },
    });
    await waitFor(() =>
      expect(screen.getByLabelText(t.homeArea.label).props.value).toBe(cell.label),
    );
    await fireEvent.press(screen.getByRole('button', { name: t.homeArea.save }));

    // Done: the app, on its first tab.
    expect(await screen.findByLabelText(t.discover.mapLabel)).toBeTruthy();
    expect(screen).toHavePathname('/');
    expect(calls.some((call) => call.method === 'PUT' && call.path.endsWith('home-area'))).toBe(
      true,
    );
  });

  it('the carer profile and the area can both be skipped', async () => {
    await reachWelcome({ 'PUT /api/v1/me/carer-profile': () => ok(carerProfile()) });

    await fireEvent.press(choice(t.welcome.canCare));
    // Saving the profile as it is (not available) still goes on to the area.
    await fireEvent.press(await screen.findByRole('button', { name: t.carer.save }));
    await screen.findByText(t.welcome.areaStep);
    await fireEvent.press(screen.getByRole('button', { name: t.welcome.skip }));

    expect(await screen.findByLabelText(t.discover.mapLabel)).toBeTruthy();
    expect(screen).toHavePathname('/');
  });

  it('« Plus tard » on the carer profile leaves the welcome', async () => {
    await reachWelcome();
    await fireEvent.press(choice(t.welcome.canCare));
    await fireEvent.press(await screen.findByRole('button', { name: t.welcome.skip }));

    expect(await screen.findByLabelText(t.discover.mapLabel)).toBeTruthy();
    expect(screen).toHavePathname('/');
  });

  it('« Les deux » adds the dog first, then offers the carer profile', async () => {
    await reachWelcome();

    await fireEvent.press(choice(t.welcome.both));
    expect(await screen.findByText(t.dog.welcome)).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: t.welcome.skip }));

    expect(await screen.findByText(t.welcome.carerStep)).toBeTruthy();
    expect(screen).toHavePathname('/carer-profile');
  });

  it('is not shown to a member who already has a dog, nor to someone editing their profile later', async () => {
    mockApi(signUpRoutes({ 'GET /api/v1/me/dogs': () => ok([testDog]) }));
    await sessionStore.set(authResponse({ user: newMember }));
    await renderRouter(APP_DIR, { initialUrl: '/' });
    await fireEvent.changeText(await screen.findByLabelText(t.profile.displayName), 'Léa');
    await fireEvent.press(screen.getByRole('button', { name: t.common.save }));

    expect(await screen.findByLabelText(t.discover.mapLabel)).toBeTruthy();
    expect(screen.queryByText(t.welcome.intro)).toBeNull();
  });

  it('what was put off is found again in the Profil tab', async () => {
    await reachWelcome();
    await fireEvent.press(choice(t.welcome.discover));
    await screen.findByLabelText(t.discover.mapLabel);

    await act(() => router.navigate('/profile'));

    expect(await screen.findByText(t.dog.myDogsEmptyTitle)).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: new RegExp(t.profile.carerEntry) }));
    expect(screen).toHavePathname('/carer-profile');
  });
});

// ---- Final navigation

describe('the four tabs', () => {
  const tabs = [
    ['/', t.tabs.discover],
    ['/feed', t.tabs.feed],
    ['/inbox', t.tabs.inbox],
    ['/profile', t.tabs.profile],
  ] as const;

  it('are Carte, Fil, Discussions, Profil, in that order, with the unread badge on Discussions', async () => {
    await openAs('/', {
      ...noDogRoutes(),
      'GET /api/v1/me/conversations/unread-count': () =>
        ok({ total: 4, walks: 2, direct: 2, care: 0 }),
    });
    await screen.findByLabelText(t.discover.mapLabel);
    // Discussions reads its unread count before its place in the bar (« 3 sur 4 »).
    const unread = plural(t.tabs.inboxUnreadA11y, 4);
    await screen.findByLabelText(format(t.tabs.position, { label: unread, index: 3, count: 4 }));

    const labels = screen
      .getAllByRole('tab')
      .map((element) => String(element.props.accessibilityLabel ?? ''));
    expect(labels.map((label) => label.split(',')[0])).toEqual(tabs.map(([, title]) => title));
    expect(labels.every((label) => / sur 4$/.test(label))).toBe(true);
    expect(labels[2]).toBe(format(t.tabs.position, { label: unread, index: 3, count: 4 }));
  });

  it.each(tabs)('back from a stacked screen opened on %s returns to it', async (url) => {
    await openAs(url, {
      ...noDogRoutes(),
      'GET /api/v1/feed': () => ok({ items: [], next: null }),
      'GET /api/v1/me/conversations': () => ok({ items: [], next: null }),
      'GET /api/v1/me/conversations/unread-count': () =>
        ok({ total: 0, walks: 0, direct: 0, care: 0 }),
      'GET /api/v1/me/friend-requests': () => ok({ items: [], next: null }),
    });
    await waitFor(() => expect(screen).toHavePathname(url));

    await act(() => router.push('/carer-profile'));
    expect(await screen.findByText(t.carer.intro)).toBeTruthy();
    await act(() => router.back());

    await waitFor(() => expect(screen).toHavePathname(url));
  });
});

// ---- A member without a dog, screen by screen

/** A member with no dog, past the welcome. */
function noDogRoutes(extra: Record<string, MockHandler> = {}): Record<string, MockHandler> {
  return {
    'GET /api/v1/me': () => ok(testUser),
    'GET /api/v1/me/dogs': () => ok([]),
    'GET /api/v1/me/carer-profile': () => ok(carerProfile()),
    'GET /api/v1/me/organizations': () => ok([]),
    'GET /api/v1/me/walks': () => ok([]),
    'GET /api/v1/me/cares': () => ok([]),
    'GET /api/v1/me/care-requests': () => ok([]),
    ...extra,
  };
}

async function openAs(url: string, routes: Record<string, MockHandler> = noDogRoutes()) {
  const mocked = mockApi(routes);
  await sessionStore.set(authResponse());
  await renderRouter(APP_DIR, { initialUrl: url });
  return mocked;
}

describe('a member without a dog, screen by screen', () => {
  it('Profil tab: « Je peux garder des chiens » comes first, and « Mes chiens » is not a dead end', async () => {
    await openAs('/profile');

    expect(await screen.findByText(t.dog.myDogsEmptyTitle)).toBeTruthy();
    expect(screen.queryByText(/premier chien/)).toBeNull();
    const labels = screen
      .getAllByRole('button')
      .map((element) => String(element.props.accessibilityLabel ?? ''));
    const carerAt = labels.findIndex((label) => label.startsWith(t.profile.carerEntry));
    const friendsAt = labels.findIndex((label) => label.startsWith(t.friends.entry));
    expect(carerAt).toBeGreaterThanOrEqual(0);
    expect(carerAt).toBeLessThan(friendsAt);

    // Adding a dog stays one tap away, for later.
    await fireEvent.press(screen.getByRole('button', { name: t.dog.add }));
    expect(await screen.findByLabelText(t.dog.name)).toBeTruthy();
    expect(screen).toHavePathname('/dogs/new');
  });

  it('Profil tab: a member with a dog keeps « Mes amis » first', async () => {
    await openAs('/profile', noDogRoutes({ 'GET /api/v1/me/dogs': () => ok([testDog]) }));

    await screen.findByText(testDog.name);
    const labels = screen
      .getAllByRole('button')
      .map((element) => String(element.props.accessibilityLabel ?? ''));
    const carerAt = labels.findIndex((label) => label.startsWith(t.profile.carerEntry));
    const friendsAt = labels.findIndex((label) => label.startsWith(t.friends.entry));
    expect(friendsAt).toBeGreaterThanOrEqual(0);
    expect(friendsAt).toBeLessThan(carerAt);
  });

  describe('a walk', () => {
    const walk = walkDetail();
    const walkPath = `/api/v1/walks/${walk.id}`;
    const withWalk = (extra: Record<string, MockHandler> = {}) =>
      noDogRoutes({ [`GET ${walkPath}`]: () => ok(walk), ...extra });

    it('explains how to come without a dog, and points to what makes sense', async () => {
      await openAs(`/walks/${walk.id}`, withWalk());

      expect(await screen.findByText(t.walk.noDogTitle)).toBeTruthy();
      expect(screen.getByText(t.walk.noDogMessage)).toBeTruthy();
      expect(screen.getByRole('button', { name: t.walk.addDog })).toBeTruthy();

      await fireEvent.press(screen.getByRole('button', { name: t.walk.openCarerProfile }));
      expect(await screen.findByText(t.carer.intro)).toBeTruthy();
      expect(screen).toHavePathname('/carer-profile');
    });

    it('lets a regular carer register the dog they look after', async () => {
      const looked = dogWith([dogMember(otherUser, 'primary'), dogMember(testUser, 'carer')], {
        id: otherDog.id,
        name: otherDog.name,
        size: otherDog.size,
      });
      expect(looked.myRole).toBe('Carer');
      const { calls } = await openAs(
        `/walks/${walk.id}`,
        withWalk({
          'GET /api/v1/me/dogs': () => ok([looked]),
          [`POST ${walkPath}/registrations`]: () =>
            ok([
              {
                id: 'reg-1',
                walkId: walk.id,
                dogId: looked.id,
                userId: testUser.id,
                status: 'Accepted',
                createdAt: '',
              },
            ]),
        }),
      );

      await fireEvent.press(await screen.findByRole('checkbox', { name: looked.name }));
      await fireEvent.press(screen.getByRole('button', { name: `Inscrire ${looked.name}` }));

      await waitFor(() => expect(calls.some((call) => call.method === 'POST')).toBe(true));
      expect(calls.find((call) => call.method === 'POST')?.json).toEqual({ dogIds: [looked.id] });
      expect(screen.queryByText(t.walk.noDogTitle)).toBeNull();
    });

    const myCare = (overrides: Parameters<typeof careFixture>[0] = {}) =>
      careFixture({
        carer: {
          id: testUser.id,
          displayName: testUser.displayName,
          photoUrl: null,
          photoThumbnailUrl: null,
          photoPlaceholder: null,
        },
        createdBy: otherUser,
        dogs: [dogSummary(otherDog)],
        ...overrides,
      });
    const caresRoute = (cares: ReturnType<typeof myCare>[]) => ({
      'GET /api/v1/me/cares': (call: { path: string }) =>
        ok(query(call).role === 'Carer' ? cares : []),
    });

    it('lets a one-off carer register the dog of a care that covers the walk', async () => {
      // The walk is in two days at 10:00: the care runs 9:00 to 17:00 that day.
      const { calls } = await openAs(
        `/walks/${walk.id}`,
        withWalk({
          ...caresRoute([myCare()]),
          [`POST ${walkPath}/registrations`]: () => ok([]),
        }),
      );

      await fireEvent.press(await screen.findByRole('checkbox', { name: otherDog.name }));
      await fireEvent.press(screen.getByRole('button', { name: `Inscrire ${otherDog.name}` }));

      await waitFor(() => expect(calls.some((call) => call.method === 'POST')).toBe(true));
      expect(calls.find((call) => call.method === 'POST')?.json).toEqual({
        dogIds: [otherDog.id],
      });
    });

    it('does not offer the dog of a care that does not cover the walk, nor a cancelled one', async () => {
      await openAs(
        `/walks/${walk.id}`,
        withWalk(
          caresRoute([
            myCare({ startsAt: careInDays(5, 9), endsAt: careInDays(5, 17) }),
            myCare({ id: 'care-cancelled', status: 'Cancelled' }),
          ]),
        ),
      );

      expect(await screen.findByText(t.walk.noDogTitle)).toBeTruthy();
      expect(screen.queryByRole('checkbox', { name: otherDog.name })).toBeNull();
    });
  });

  it('souvenir composer: says there is no dog to tag, and still publishes', async () => {
    const created = souvenir({ id: 'new-souvenir', author: testUser });
    const { calls } = await openAs(
      '/souvenirs/new',
      noDogRoutes({
        'POST /api/v1/photos': () => jsonResponse(photoFixture(1), 201),
        'POST /api/v1/souvenirs': () => jsonResponse(created, 201),
        'GET /api/v1/souvenirs/new-souvenir': () => ok(created),
        'GET /api/v1/souvenirs/new-souvenir/comments': () => ok({ items: [], next: null }),
      }),
    );

    expect(await screen.findByText(t.souvenir.dogsNone)).toBeTruthy();
    expect(screen.queryByRole('checkbox')).toBeNull();
    jest
      .mocked(pickPhotos)
      .mockResolvedValueOnce([{ uri: 'file:///tmp/a.jpg', name: 'a.jpg', type: 'image/jpeg' }]);
    await fireEvent.press(screen.getByRole('button', { name: t.souvenir.addPhotos }));
    const publish = screen.getByRole('button', { name: t.souvenir.publish });
    await waitFor(() => expect(publish).toBeEnabled());
    await fireEvent.press(publish);

    await waitFor(() => expect(screen).toHavePathname('/souvenirs/new-souvenir'));
    const published = calls.find(
      (call) => call.method === 'POST' && call.path === '/api/v1/souvenirs',
    );
    expect(published?.json).toMatchObject({ dogIds: [] });
  });

  it('Agenda: « Demander une garde » is not offered, and « Mes demandes » says why', async () => {
    await openAs('/agenda');

    expect(await screen.findByText(t.agenda.emptyAllTitle)).toBeTruthy();
    expect(screen.queryByRole('button', { name: t.agenda.askCare })).toBeNull();
    await fireEvent.press(screen.getByRole('radio', { name: t.agenda.cares }));
    expect(await screen.findByText(t.agenda.emptyOwnerNoDogMessage)).toBeTruthy();
    expect(screen.queryByRole('button', { name: t.agenda.askCare })).toBeNull();
  });

  it('Agenda: the Gardes segment of a carer is a normal list', async () => {
    await openAs('/agenda');
    await fireEvent.press(await screen.findByRole('radio', { name: t.agenda.cares }));
    await fireEvent.press(screen.getByRole('radio', { name: enumLabel('MyCareRole', 'Carer') }));
    expect(await screen.findByText(t.agenda.emptyCarerTitle)).toBeTruthy();
  });

  it('« Demande de garde »: no dog to entrust, no form that would fail', async () => {
    await openAs('/care-requests/new');

    expect(await screen.findByText(t.care.noOwnedDogTitle)).toBeTruthy();
    expect(screen.queryByText(t.care.dogs)).toBeNull();
  });

  it('Carte, Fil, Discussions: each tab renders without a dog and never asks for one', async () => {
    const routes = noDogRoutes({
      'GET /api/v1/walks': () => ok([walkResult()]),
      'GET /api/v1/feed': () => ok({ items: [], next: null }),
      'GET /api/v1/me/conversations': () => ok({ items: [], next: null }),
      'GET /api/v1/me/conversations/unread-count': () =>
        ok({ total: 0, walks: 0, direct: 0, care: 0 }),
      'GET /api/v1/me/friend-requests': () => ok({ items: [], next: null }),
    });
    await openAs('/', routes);
    expect(await screen.findByLabelText(t.discover.mapLabel)).toBeTruthy();

    await act(() => router.navigate('/feed'));
    expect(await screen.findByText(t.feed.emptyTitle)).toBeTruthy();
    expect(screen.getByRole('button', { name: t.feed.emptyPublish })).toBeTruthy();

    await act(() => router.navigate('/inbox'));
    expect(await screen.findByText(t.inbox.emptyAllTitle)).toBeTruthy();
    await fireEvent.press(
      screen.getByRole('radio', { name: enumLabel('ConversationFilter', 'Walks') }),
    );
    expect(await screen.findByText(t.inbox.emptyWalksMessage)).toBeTruthy();
    expect(screen.queryByText(/ton chien/)).toBeNull();
  });
});
