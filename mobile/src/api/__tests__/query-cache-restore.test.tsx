import { useIsRestoring, useQuery, useQueryClient } from '@tanstack/react-query';
import { act, render, screen, waitFor } from '@testing-library/react-native';
import { useEffect } from 'react';
import { Text } from 'react-native';

import { sessionStore } from '@/auth/sessionStore';
import { useSession, type SessionContextValue } from '@/auth';
import { AppProviders } from '@/lib/AppProviders';
import { authResponse, testUser } from '@/test/fixtures';

import { CACHE_STORAGE_KEY } from '../persistence';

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

const WALKS_KEY = ['walks', 'mine'];

/** What the screen on display sees, for the test to act on it (set after each render). */
const handles = {} as {
  session: SessionContextValue;
  client: ReturnType<typeof useQueryClient>;
  restoring: boolean;
};

/** One screen: a query that reads `fetchWalks`, shown as text, and handles on the session. */
function Screen({ fetchWalks }: { fetchWalks: () => Promise<unknown> }) {
  const session = useSession();
  const client = useQueryClient();
  const restoring = useIsRestoring();
  useEffect(() => {
    Object.assign(handles, { session, client, restoring });
  });
  const walks = useQuery({ queryKey: WALKS_KEY, queryFn: fetchWalks });
  return <Text testID="walks">{walks.data ? JSON.stringify(walks.data) : 'none'}</Text>;
}

const answer = (value: unknown) => jest.fn(() => Promise.resolve(value));
const neverAnswers = () => jest.fn(() => new Promise<never>(() => {}));

const launch = (fetchWalks: () => Promise<unknown>) =>
  render(
    <AppProviders configError={undefined}>
      <Screen fetchWalks={fetchWalks} />
    </AppProviders>,
  );

/** Waits for a write of the saved cache that contains `text` (writes are throttled to one a second). */
const waitForSaved = (text: string) =>
  waitFor(() => expect(saved()).toContain(text), { timeout: 4000 });

/** Longer than the throttle of the writes: a write that was waiting would have happened by now. */
const pastTheThrottle = () => act(() => new Promise<void>((resolve) => setTimeout(resolve, 1100)));

/** The saved answers are a minute old: older than the stale time, so the next launch asks again. */
function makeSavedDataOld() {
  const payload = JSON.parse(saved()!) as {
    clientState: { queries: { state: { dataUpdatedAt: number } }[] };
  };
  for (const query of payload.clientState.queries) query.state.dataUpdatedAt -= 60_000;
  sqlite().__store.set(CACHE_STORAGE_KEY, JSON.stringify(payload));
}

async function signIn(id = testUser.id) {
  await act(() => sessionStore.set(authResponse({ user: { id } })));
}

describe('saved query cache, wired to the session', () => {
  beforeEach(async () => {
    await act(() => sessionStore.clear());
    await signIn();
  });
  afterEach(async () => {
    await act(() => sessionStore.clear());
  });

  it('shows what was saved at once after a restart, without waiting for a request', async () => {
    const first = await launch(answer({ walks: ['w1'] }));
    await waitFor(() => expect(screen.getByTestId('walks')).toHaveTextContent(/w1/));
    await waitForSaved('w1');
    await first.unmount();

    // New launch: a new client, a request that never finishes.
    const request = neverAnswers();
    await launch(request);

    await waitFor(() => expect(screen.getByTestId('walks')).toHaveTextContent(/w1/));
    expect(saved()).toContain('w1');
  });

  it('keeps queries paused while restoring, then shows the saved data first', async () => {
    const first = await launch(answer({ walks: ['saved'] }));
    await waitForSaved('saved');
    await first.unmount();
    makeSavedDataOld();

    let finishRead!: () => void;
    const original = sqlite().__database.getFirstAsync.getMockImplementation()!;
    sqlite().__database.getFirstAsync.mockImplementationOnce(async (sql: string, key: string) => {
      await new Promise<void>((resolve) => (finishRead = resolve));
      return original(sql, key);
    });
    const request = answer({ walks: ['fresh'] });
    await launch(request);

    // Reading the storage: nothing fires, nothing is shown, the splash is held (`useIsRestoring`).
    expect(handles.restoring).toBe(true);
    expect(request).not.toHaveBeenCalled();
    expect(screen.getByTestId('walks')).toHaveTextContent('none');

    await act(async () => finishRead());

    await waitFor(() => expect(handles.restoring).toBe(false));
    expect(screen.getByTestId('walks')).toHaveTextContent(/saved|fresh/);
    // The saved data is not overwritten by an older answer: the request that follows replaces it.
    await waitFor(() => expect(screen.getByTestId('walks')).toHaveTextContent(/fresh/));
  });

  it('does not restore the cache of another user', async () => {
    const first = await launch(answer({ walks: ['of-user-1'] }));
    await waitForSaved('of-user-1');
    await first.unmount();
    // Another account signs in while the app is closed.
    await sessionStore.clear();
    await signIn('another-user');

    await launch(neverAnswers());

    await waitFor(() => expect(handles.restoring).toBe(false));
    expect(screen.getByTestId('walks')).toHaveTextContent('none');
    await waitFor(() => expect(saved()).toBeUndefined());
  });

  it('does not restore a cache saved by another version of the data', async () => {
    sqlite().__store.set(
      CACHE_STORAGE_KEY,
      JSON.stringify({
        timestamp: Date.now(),
        buster: 'old-version:0:' + testUser.id,
        clientState: {
          mutations: [],
          queries: [
            {
              queryKey: WALKS_KEY,
              queryHash: JSON.stringify(WALKS_KEY),
              state: { data: { walks: ['old'] }, status: 'success', dataUpdatedAt: Date.now() },
            },
          ],
        },
      }),
    );

    await launch(neverAnswers());

    await waitFor(() => expect(handles.restoring).toBe(false));
    expect(screen.getByTestId('walks')).toHaveTextContent('none');
  });

  describe('every end of session erases the saved cache with the memory cache', () => {
    async function signedInWithSavedData() {
      await launch(answer({ walks: ['private'] }));
      await waitForSaved('private');
      expect(handles.client.getQueryData(WALKS_KEY)).toBeDefined();
    }

    // The query on screen starts again at once after the clear, but nothing of the old
    // session may come back: the screen is signed out, and nothing is saved.
    const ends: [string, () => Promise<void>][] = [
      ['a sign-out', () => handles.session.signOut()],
      ['a session closed by the API (expired)', () => sessionStore.clear('expired')],
      ['a suspended account', () => sessionStore.clear('suspended')],
      ['a deleted account', () => handles.session.endSession()],
    ];

    it.each(ends)('%s', async (_name, end) => {
      await signedInWithSavedData();

      await act(end);

      await waitFor(() => expect(saved()).toBeUndefined());
      expect(handles.client.getQueryData(WALKS_KEY)).toBeUndefined();
      // A write that was waiting for the throttle must not bring the data back.
      await pastTheThrottle();
      expect(saved()).toBeUndefined();
    });

    it('a write waiting for the throttle at that moment is dropped', async () => {
      await signedInWithSavedData();
      // A new answer, so a write is scheduled for the next second.
      await act(() => handles.client.setQueryData(['walks', 'late'], { walks: ['late-data'] }));

      await act(() => sessionStore.clear('expired'));
      await pastTheThrottle();

      expect(saved()).toBeUndefined();
    });

    it('the next account starts from nothing and saves its own cache', async () => {
      await signedInWithSavedData();
      await act(() => handles.client.setQueryData(['secret-of-user-1'], 'secret'));
      await waitForSaved('secret-of-user-1');
      await act(() => sessionStore.clear());
      await waitFor(() => expect(saved()).toBeUndefined());

      await signIn('another-user');
      await waitFor(() => expect(handles.restoring).toBe(false));
      await act(() => handles.client.setQueryData(['walks', 'second'], { walks: ['second-user'] }));

      await waitForSaved('second-user');
      expect(saved()).toContain(':another-user');
      expect(saved()).not.toContain('secret-of-user-1');
    });

    it('an account that replaces another one with no sign-out in between', async () => {
      await signedInWithSavedData();
      await act(() => handles.client.setQueryData(['secret-of-user-1'], 'secret'));
      await waitForSaved('secret-of-user-1');

      await signIn('another-user');

      await waitFor(() =>
        expect(handles.client.getQueryData(['secret-of-user-1'])).toBeUndefined(),
      );
      await pastTheThrottle();
      expect(saved() ?? '').not.toContain('secret-of-user-1');
    });
  });

  it('writes no session token, and nothing at all while signed out', async () => {
    const response = authResponse({ user: { id: testUser.id } });
    await act(() => sessionStore.set(response));
    await launch(answer({ walks: ['visible'] }));
    await waitForSaved('visible');

    expect(saved()).not.toContain(response.accessToken);
    expect(saved()).not.toContain(response.refreshToken);
    expect(saved()).not.toMatch(/accessToken|refreshToken/);
    // The tokens are kept in the secure storage, not in the cache storage.
    expect([...sqlite().__store.values()].join()).not.toContain(response.refreshToken);

    await act(() => sessionStore.clear());
    await pastTheThrottle();
    expect(sqlite().__store.size).toBe(0);
  });
});
