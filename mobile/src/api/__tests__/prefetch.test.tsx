import { useIsRestoring, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { Image } from 'expo-image';
import * as Location from 'expo-location';
import { useEffect, type ReactElement } from 'react';
import { Text } from 'react-native';

import { AgendaEntryRow } from '@/components/AgendaEntryRow';
import { ConversationRow } from '@/components/ConversationRow';
import { DogCard } from '@/components/DogCard';
import { FriendRow } from '@/components/FriendRow';
import { OrganizationCard } from '@/components/OrganizationCard';
import { WalkCard } from '@/components/WalkCard';
import { sessionStore } from '@/auth/sessionStore';
import { useSession, type SessionContextValue } from '@/auth';
import { AppProviders } from '@/lib/AppProviders';
import { config } from '@/lib/config';
import { ThemeProvider } from '@/theme';
import {
  authResponse,
  careFixture,
  careRequestFixture,
  photoFixture,
  souvenir,
  otherUser,
  organizationDetail,
  organizationSummary,
  publicUser,
  testDog,
  testUser,
  walkDetail,
  walkResult,
} from '@/test/fixtures';
import { isLaunchCall, mockApi, ok, type MockRequest } from '@/test/mockApi';

import { CACHE_STORAGE_KEY } from '../persistence';
import { forgetPrefetchedPhotos } from '../photo';
import { useInbox, useUnreadCount } from '../conversations';
import { useMyDogs } from '../dogs';
import { useFeed } from '../feed';
import { useFriendRequests } from '../friends';
import { useMyOrganizations } from '../organizations';
import { usePrefetchAtLaunch } from '../prefetch';
import { useMe } from '../profile';
import { useMyWalks, useWalk } from '../walks';

// Outside the router's test renderer, the provider waits for native insets: use the library's mock.
jest.mock(
  'react-native-safe-area-context',
  () => jest.requireActual<{ default: object }>('react-native-safe-area-context/jest/mock').default,
);
// Only its root view is used here; the real module schedules UI-runtime bindings Jest cannot run.
jest.mock('react-native-gesture-handler', () => ({
  GestureHandlerRootView: jest.requireActual<typeof import('react-native')>('react-native').View,
}));

interface SqliteMock {
  __store: Map<string, string>;
  __database: { getFirstAsync: jest.Mock };
}
const sqlite = () => jest.requireMock<SqliteMock>('expo-sqlite');
const saved = () => sqlite().__store.get(CACHE_STORAGE_KEY);

const handles = {} as {
  session: SessionContextValue;
  restoring: boolean;
  queryClient: QueryClient;
};

/** What the root layout mounts: the launch prefetch, plus handles for the test. */
function Launch({ children }: { children?: ReactElement }) {
  usePrefetchAtLaunch();
  const session = useSession();
  const restoring = useIsRestoring();
  const queryClient = useQueryClient();
  useEffect(() => {
    Object.assign(handles, { session, restoring, queryClient });
  });
  return children ?? <Text>launched</Text>;
}

const launch = (children?: ReactElement) =>
  render(
    <AppProviders configError={undefined}>
      <Launch>{children}</Launch>
    </AppProviders>,
  );

const walk = walkDetail();
const emptyPage = { items: [], next: null };

/** Every read of the launch, plus the feed and the details a row can open. */
const routes = {
  'GET /api/v1/me': () => ok(testUser),
  'GET /api/v1/me/conversations/unread-count': () => ok({ walk: 0, direct: 0, care: 0 }),
  'GET /api/v1/me/conversations': () => ok(emptyPage),
  'GET /api/v1/me/friend-requests': () => ok(emptyPage),
  'GET /api/v1/me/dogs': () => ok([testDog]),
  'GET /api/v1/me/organizations': () => ok([]),
  'GET /api/v1/me/walks': () => ok([]),
  'GET /api/v1/me/cares': () => ok([]),
  'GET /api/v1/me/care-requests': () => ok([]),
  'GET /api/v1/feed': () => ok(emptyPage),
  [`GET /api/v1/walks/${walk.id}`]: () => ok(walk),
  [`GET /api/v1/dogs/${testDog.id}`]: () => ok(testDog),
  [`GET /api/v1/users/${otherUser.id}`]: () => ok(publicUser()),
  [`GET /api/v1/organizations/${organizationSummary().id}`]: () => ok(organizationDetail()),
  [`GET /api/v1/care-requests/${careRequestFixture().id}`]: () => ok(careRequestFixture()),
  [`GET /api/v1/cares/${careFixture().id}`]: () => ok(careFixture()),
};

const count = (calls: MockRequest[], path: string) =>
  calls.filter((call) => call.method === 'GET' && call.path === path).length;

/** The reads of the launch, each with the query string the screens send. */
const LAUNCH_READS = [
  '/api/v1/me',
  '/api/v1/me/conversations/unread-count',
  '/api/v1/me/conversations?filter=All&limit=30',
  '/api/v1/me/friend-requests?direction=Received&limit=20',
  '/api/v1/me/dogs',
  '/api/v1/me/organizations',
  '/api/v1/me/walks?role=Organizer&when=Upcoming',
  '/api/v1/me/walks?role=Participant&when=Upcoming',
  '/api/v1/me/cares?role=Owner&when=Upcoming&limit=50',
  '/api/v1/me/cares?role=Carer&when=Upcoming&limit=50',
  '/api/v1/me/care-requests?role=Owner&when=Upcoming&limit=50',
  '/api/v1/me/care-requests?role=Carer&when=Upcoming&limit=50',
];

const FEED_READ = '/api/v1/feed?filter=Nearby&limit=20&lat=47.6234&lng=7.2376';

/** Longer than the throttle of the saved cache's writes. */
const waitForSaved = (text: string) =>
  waitFor(() => expect(saved()).toContain(text), { timeout: 4000 });

async function signIn() {
  await act(() => sessionStore.set(authResponse()));
}

afterEach(async () => {
  await act(() => sessionStore.clear());
});

describe('prefetch at launch', () => {
  beforeEach(async () => {
    await act(() => sessionStore.clear());
  });

  it('starts every read of the tabs once, in parallel, when the user is signed in and the cache restored', async () => {
    const { calls } = mockApi(routes);
    await signIn();
    await launch();

    await waitFor(() => expect(count(calls, FEED_READ)).toBe(1));
    for (const read of LAUNCH_READS) expect(count(calls, read)).toBe(1);
    expect(calls.filter((call) => !isLaunchCall(call))).toHaveLength(0);
    expect(calls).toHaveLength(LAUNCH_READS.length + 1);
  });

  it('starts nothing while the saved cache is being restored, then starts everything', async () => {
    const { calls } = mockApi(routes);
    await signIn();
    let finishRead!: () => void;
    const original = sqlite().__database.getFirstAsync.getMockImplementation()!;
    sqlite().__database.getFirstAsync.mockImplementationOnce(async (sql: string, key: string) => {
      await new Promise<void>((resolve) => (finishRead = resolve));
      return original(sql, key);
    });
    await launch();

    expect(handles.restoring).toBe(true);
    await act(() => new Promise<void>((resolve) => setTimeout(resolve, 50)));
    expect(calls).toHaveLength(0);

    await act(async () => finishRead());
    await waitFor(() => expect(count(calls, '/api/v1/me/dogs')).toBe(1));
    expect(handles.restoring).toBe(false);
  });

  it('starts nothing when nobody is signed in', async () => {
    const { calls } = mockApi(routes);
    await launch();

    await waitFor(() => expect(handles.session.status).toBe('signedOut'));
    await act(() => new Promise<void>((resolve) => setTimeout(resolve, 50)));
    expect(calls).toHaveLength(0);
  });

  it('starts once per sign-in: not on a new render, again after a sign-out and a new sign-in', async () => {
    const { calls } = mockApi(routes);
    await signIn();
    const view = await launch();
    await waitFor(() => expect(count(calls, '/api/v1/me/dogs')).toBe(1));

    await view.rerender(
      <AppProviders configError={undefined}>
        <Launch />
      </AppProviders>,
    );
    await act(() => new Promise<void>((resolve) => setTimeout(resolve, 50)));
    expect(count(calls, '/api/v1/me/dogs')).toBe(1);

    await act(() => handles.session.signOut());
    await waitFor(() => expect(handles.session.status).toBe('signedOut'));
    await signIn();
    await waitFor(() => expect(count(calls, '/api/v1/me/dogs')).toBe(2));
    expect(count(calls, '/api/v1/me/walks?role=Organizer&when=Upcoming')).toBe(2);
  });

  it('does not read the feed when the position is not known', async () => {
    jest
      .mocked(Location.getForegroundPermissionsAsync)
      .mockResolvedValueOnce({ granted: false } as never);
    const { calls } = mockApi(routes);
    await signIn();
    await launch();

    await waitFor(() => expect(count(calls, '/api/v1/me/dogs')).toBe(1));
    await act(() => new Promise<void>((resolve) => setTimeout(resolve, 50)));
    expect(calls.some((call) => call.path.startsWith('/api/v1/feed'))).toBe(false);
  });

  it('does not use the position of a previous sign-in: the next one reads it again, with the age limit', async () => {
    const { calls } = mockApi(routes);
    await signIn();
    await launch();
    await waitFor(() => expect(count(calls, FEED_READ)).toBe(1));

    await act(() => handles.session.signOut());
    await waitFor(() => expect(handles.session.status).toBe('signedOut'));
    // The last known position is now older than the limit: the device has none to give.
    jest.mocked(Location.getLastKnownPositionAsync).mockResolvedValueOnce(null);
    await signIn();
    await waitFor(() => expect(count(calls, '/api/v1/me/dogs')).toBe(2));
    await act(() => new Promise<void>((resolve) => setTimeout(resolve, 50)));

    expect(count(calls, FEED_READ)).toBe(1);
    expect(calls.filter((call) => call.path.startsWith('/api/v1/feed'))).toHaveLength(1);
  });

  it('leaves the searches of the map to the map tab', async () => {
    const { calls } = mockApi(routes);
    await signIn();
    await launch();
    await waitFor(() => expect(count(calls, FEED_READ)).toBe(1));

    expect(calls.some((call) => /^\/api\/v1\/(walks|places)(\?|$)/.test(call.path))).toBe(false);
  });

  it('does not read again what the saved cache still holds fresh, and reads what is old', async () => {
    const first = mockApi(routes);
    await signIn();
    const view = await launch();
    await waitFor(() => expect(count(first.calls, FEED_READ)).toBe(1));
    await waitForSaved('"me","dogs"');
    await view.unmount();

    // A new launch right after: every saved answer is a few seconds old, within the stale time.
    const second = mockApi(routes);
    await launch();
    await waitFor(() => expect(handles.restoring).toBe(false));
    await act(() => new Promise<void>((resolve) => setTimeout(resolve, 100)));
    expect(second.calls).toHaveLength(0);
  });

  it('reads again what the saved cache holds from before the stale time of its family', async () => {
    const first = mockApi(routes);
    await signIn();
    const view = await launch();
    await waitFor(() => expect(count(first.calls, FEED_READ)).toBe(1));
    await waitForSaved('"me","dogs"');
    await view.unmount();
    const payload = JSON.parse(saved()!) as {
      clientState: { queries: { state: { dataUpdatedAt: number } }[] };
    };
    // 90 seconds old: past the 30 s of live data and the minute of shared lists, within the
    // 5 minutes of my own reference data (`staleTimes.ts`).
    for (const query of payload.clientState.queries) query.state.dataUpdatedAt -= 90_000;
    sqlite().__store.set(CACHE_STORAGE_KEY, JSON.stringify(payload));

    const second = mockApi(routes);
    await launch();
    await waitFor(() =>
      expect(count(second.calls, '/api/v1/me/conversations/unread-count')).toBe(1),
    );
    await waitFor(() =>
      expect(count(second.calls, '/api/v1/me/walks?role=Participant&when=Upcoming')).toBe(1),
    );
    expect(count(second.calls, '/api/v1/me/dogs')).toBe(0);
    expect(count(second.calls, '/api/v1/me/organizations')).toBe(0);
  });

  it('gives a screen that mounts afterwards what was read, with no request of its own', async () => {
    const { calls } = mockApi(routes);
    await signIn();
    function Tabs() {
      const me = useMe();
      const unread = useUnreadCount();
      const inbox = useInbox('All');
      const requests = useFriendRequests('Received');
      const dogs = useMyDogs();
      const organizations = useMyOrganizations();
      const organized = useMyWalks('Organizer', 'Upcoming');
      const feed = useFeed('Nearby', { latitude: 47.6234, longitude: 7.2376 });
      return (
        <Text testID="state">
          {[me, unread, inbox, requests, dogs, organizations, organized, feed]
            .map((query) => query.status)
            .join(',')}
        </Text>
      );
    }
    const view = await launch();
    await waitFor(() => expect(count(calls, FEED_READ)).toBe(1));
    await waitFor(() =>
      expect(count(calls, '/api/v1/me/walks?role=Organizer&when=Upcoming')).toBe(1),
    );
    // Let every read finish: the screen then mounts on fresh data.
    await act(() => new Promise<void>((resolve) => setTimeout(resolve, 100)));
    const before = calls.length;

    await view.rerender(
      <AppProviders configError={undefined}>
        <Launch>
          <Tabs />
        </Launch>
      </AppProviders>,
    );

    expect(screen.getByTestId('state')).toHaveTextContent(
      'success,success,success,success,success,success,success,success',
    );
    await act(() => new Promise<void>((resolve) => setTimeout(resolve, 100)));
    expect(calls).toHaveLength(before);
  });

  it('gives a screen that mounts while the read is in flight the same request', async () => {
    let answer!: () => void;
    const { calls } = mockApi({
      ...routes,
      'GET /api/v1/me/dogs': () =>
        new Promise<Response>((resolve) => {
          answer = () => resolve(ok([testDog]));
        }),
    });
    await signIn();
    function Dogs() {
      return <Text testID="dogs">{useMyDogs().data?.[0]?.name ?? 'loading'}</Text>;
    }
    const view = await launch();
    await waitFor(() => expect(count(calls, '/api/v1/me/dogs')).toBe(1));

    await view.rerender(
      <AppProviders configError={undefined}>
        <Launch>
          <Dogs />
        </Launch>
      </AppProviders>,
    );
    expect(screen.getByTestId('dogs')).toHaveTextContent('loading');
    await act(async () => answer());

    await waitFor(() => expect(screen.getByTestId('dogs')).toHaveTextContent(testDog.name));
    expect(count(calls, '/api/v1/me/dogs')).toBe(1);
  });
});

describe('prefetch on press-in', () => {
  beforeEach(async () => {
    await act(() => sessionStore.clear());
  });

  async function open(element: ReactElement) {
    const mocked = mockApi(routes);
    await signIn();
    const view = await render(<AppProviders configError={undefined}>{element}</AppProviders>);
    return { ...mocked, view };
  }

  /** Presses the row in, as a finger going down, then out without lifting it on the row. */
  const pressIn = async (name?: string | RegExp) => {
    const target = await screen.findByRole('button', name ? { name } : undefined);
    await fireEvent(target, 'pressIn');
  };

  const cases: [string, ReactElement, string][] = [
    [
      'a walk',
      <WalkCard key="w" walk={walkResult({ id: walk.id })} onPress={() => {}} />,
      `/api/v1/walks/${walk.id}`,
    ],
    ['a dog', <DogCard key="d" dog={testDog} onPress={() => {}} />, `/api/v1/dogs/${testDog.id}`],
    [
      'a member',
      <FriendRow key="u" user={otherUser} onPress={() => {}} />,
      `/api/v1/users/${otherUser.id}`,
    ],
    [
      'an organisation',
      <OrganizationCard key="o" organization={organizationSummary()} onPress={() => {}} />,
      `/api/v1/organizations/${organizationSummary().id}`,
    ],
    [
      'a care request',
      <AgendaEntryRow key="r" request={careRequestFixture()} role="Owner" onPress={() => {}} />,
      `/api/v1/care-requests/${careRequestFixture().id}`,
    ],
    [
      'a care',
      <AgendaEntryRow key="c" care={careFixture()} role="Owner" onPress={() => {}} />,
      `/api/v1/cares/${careFixture().id}`,
    ],
  ];

  it.each(cases)(
    'starts the detail of %s once, whatever the number of presses',
    async (_name, element, path) => {
      const { calls } = await open(element);
      await act(() => new Promise<void>((resolve) => setTimeout(resolve, 50)));
      expect(count(calls, path)).toBe(0);

      await pressIn();
      await waitFor(() => expect(count(calls, path)).toBe(1));
      await pressIn();
      await act(() => new Promise<void>((resolve) => setTimeout(resolve, 50)));
      expect(count(calls, path)).toBe(1);
    },
  );

  it('starts the detail of a conversation, but not for a walk discussion (it opens the walk thread)', async () => {
    const conversation = {
      id: 'c1',
      kind: 'Direct' as const,
      title: 'Hugo',
      avatars: [],
      lastMessage: null,
      unreadCount: 0,
      walkId: null,
      careRequestId: null,
    };
    const direct = mockApi({
      ...routes,
      'GET /api/v1/conversations/c1': () => ok({ ...conversation, members: [], canSend: true }),
      'GET /api/v1/conversations/w1': () => ok({}),
    });
    await signIn();
    const view = await render(
      <AppProviders configError={undefined}>
        <ConversationRow conversation={conversation} onPress={() => {}} />
      </AppProviders>,
    );
    await pressIn();
    await waitFor(() => expect(count(direct.calls, '/api/v1/conversations/c1')).toBe(1));

    await view.rerender(
      <AppProviders configError={undefined}>
        <ConversationRow
          conversation={{ ...conversation, id: 'w1', kind: 'Walk', walkId: 'w1' }}
          onPress={() => {}}
        />
      </AppProviders>,
    );
    await pressIn();
    await act(() => new Promise<void>((resolve) => setTimeout(resolve, 50)));
    expect(count(direct.calls, '/api/v1/conversations/w1')).toBe(0);
  });

  it('gives the detail screen the data that is already on its way, with no second request', async () => {
    const row = <WalkCard walk={walkResult({ id: walk.id })} onPress={() => {}} />;
    const { calls, view } = await open(row);
    await pressIn();
    await waitFor(() => expect(count(calls, `/api/v1/walks/${walk.id}`)).toBe(1));

    function Detail() {
      const detail = useWalk(walk.id);
      return <Text testID="walk">{detail.data?.title ?? 'loading'}</Text>;
    }
    await view.rerender(
      <AppProviders configError={undefined}>
        {row}
        <Detail />
      </AppProviders>,
    );

    await waitFor(() => expect(screen.getByTestId('walk')).toHaveTextContent(walk.title));
    expect(count(calls, `/api/v1/walks/${walk.id}`)).toBe(1);
  });

  it('does nothing when the row is rendered alone, without providers', async () => {
    const { calls } = mockApi(routes);
    await render(
      <ThemeProvider>
        <WalkCard walk={walkResult({ id: walk.id })} onPress={() => {}} />
      </ThemeProvider>,
    );

    await fireEvent(screen.getByRole('button'), 'pressIn');

    expect(calls).toHaveLength(0);
  });
});

describe('prefetch of the photos of the first pages', () => {
  const prefetch = jest.mocked(Image.prefetch);
  const url = (path: string) => `${config.apiUrl}${path}`;
  const feedPage = {
    next: null,
    items: [
      {
        kind: 'Souvenir',
        occurredAt: new Date().toISOString(),
        souvenir: souvenir({
          author: {
            ...otherUser,
            photoUrl: '/photos/author.jpg',
            photoThumbnailUrl: null,
            photoPlaceholder: null,
          },
          photos: [photoFixture(1), photoFixture(2)],
        }),
        walk: null,
        dog: null,
        areaLabel: null,
        careRequest: null,
      },
    ],
  };
  const inboxPage = {
    next: null,
    items: [
      {
        id: '6f1d3c1e-0000-4000-8000-0000000000d1',
        kind: 'Direct',
        title: otherUser.displayName,
        avatars: [
          {
            ...otherUser,
            photoUrl: '/photos/friend.jpg',
            photoThumbnailUrl: null,
            photoPlaceholder: null,
          },
        ],
        lastMessage: null,
        unreadCount: 0,
        walkId: null,
        careRequestId: null,
      },
    ],
  };
  const photoRoutes = {
    ...routes,
    'GET /api/v1/feed': () => ok(feedPage),
    'GET /api/v1/me/conversations': () => ok(inboxPage),
  };
  const prefetched = () => prefetch.mock.calls.flatMap(([urls]) => urls as string[]);

  beforeEach(async () => {
    await act(() => sessionStore.clear());
  });

  it('starts the photos of the first feed page and the inbox avatars as soon as the launch reads them', async () => {
    mockApi(photoRoutes);
    await signIn();
    await launch();

    await waitFor(() => expect(prefetched()).toHaveLength(4));
    expect(prefetched().sort()).toEqual(
      [
        url('/photos/author.jpg'),
        url('/photos/thumb-1.jpg'),
        url('/photos/thumb-2.jpg'),
        url('/photos/friend.jpg'),
      ].sort(),
    );
    for (const [, policy] of prefetch.mock.calls) expect(policy).toBe('memory-disk');
  });

  it('does not prefetch the same photos again when the lists are read again', async () => {
    mockApi(photoRoutes);
    await signIn();
    await launch();
    await waitFor(() => expect(prefetched()).toHaveLength(4));

    await act(() => handles.queryClient.invalidateQueries());
    await act(() => new Promise<void>((resolve) => setTimeout(resolve, 100)));

    expect(prefetched()).toHaveLength(4);
  });

  it('starts the photos of a first page restored from the saved cache', async () => {
    const first = mockApi(photoRoutes);
    await signIn();
    const view = await launch();
    await waitFor(() => expect(count(first.calls, FEED_READ)).toBe(1));
    await waitForSaved('"feed"');
    await view.unmount();
    forgetPrefetchedPhotos();
    prefetch.mockClear();

    // The saved answers are fresh: nothing is read again, the photos come from the restored data.
    const second = mockApi(photoRoutes);
    await launch();

    await waitFor(() => expect(prefetched()).toHaveLength(4));
    expect(second.calls).toHaveLength(0);
    expect(prefetched()).toContain(url('/photos/friend.jpg'));
    expect(prefetched()).toContain(url('/photos/thumb-2.jpg'));
  });

  it('prefetches nothing while signed out, and a failing prefetch changes nothing', async () => {
    mockApi(photoRoutes);
    await launch();
    await waitFor(() => expect(handles.session.status).toBe('signedOut'));
    await act(() => new Promise<void>((resolve) => setTimeout(resolve, 50)));
    expect(prefetch).not.toHaveBeenCalled();

    prefetch.mockImplementation(() => Promise.reject(new Error('offline')));
    await signIn();
    await waitFor(() => expect(prefetch).toHaveBeenCalled());
    prefetch.mockImplementation(async () => true);
  });
});
