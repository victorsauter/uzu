import { act, renderRouter, screen, waitFor } from 'expo-router/testing-library';

import { redirectSystemPath } from '@/app/+native-intent';
import { sessionStore } from '@/auth/sessionStore';
import { clearPendingLink } from '@/lib/pendingLink';
import { t } from '@/strings';
import { authResponse, careFixture, testUser, walkDetail } from '@/test/fixtures';
import { mockApi, ok } from '@/test/mockApi';

// The links the events of the calendar feed carry (ADR 0059): `uzu://walks/{id}` and `uzu://cares/{id}`.
const APP_DIR = './src/app';
const walk = walkDetail();
const care = careFixture();

const cases = [
  { name: 'walk', link: `uzu://walks/${walk.id}`, path: `/walks/${walk.id}`, api: 'walks' },
  { name: 'care', link: `uzu://cares/${care.id}`, path: `/cares/${care.id}`, api: 'cares' },
] as const;

function mockServer() {
  return mockApi({
    'GET /api/v1/me': () => ok(testUser),
    'GET /api/v1/me/dogs': () => ok([]),
    [`GET /api/v1/walks/${walk.id}`]: () => ok(walk),
    [`GET /api/v1/cares/${care.id}`]: () => ok(care),
    [`GET /api/v1/cares/${care.id}/journal`]: () => ok({ items: [], next: null }),
  });
}

const detailCalls = (calls: { path: string }[], api: string, path: string) =>
  calls.filter((call) => call.path === `/api/v1/${api}/${path.split('/')[2]}`).length;

afterEach(async () => {
  await act(() => sessionStore.clear());
  clearPendingLink();
  jest.restoreAllMocks();
});

describe.each(cases)('a link to a $name', ({ link, path, api }) => {
  it('opens the screen for a signed-in member when the app was closed (cold start)', async () => {
    const { calls } = mockServer();
    await sessionStore.set(authResponse());
    // The system hands the link to the native intent before the router starts.
    expect(redirectSystemPath({ path: link, initial: true })).toBeNull();
    await renderRouter(APP_DIR, { initialUrl: '/' });

    await waitFor(() => expect(screen).toHavePathname(path));
    await waitFor(() => expect(detailCalls(calls, api, path)).toBeGreaterThan(0));
  });

  it('opens the screen over the tabs when the app is running or in the background', async () => {
    const { calls } = mockServer();
    await sessionStore.set(authResponse());
    await renderRouter(APP_DIR, { initialUrl: '/' });
    await screen.findByLabelText(t.discover.mapLabel);

    await act(async () => {
      expect(redirectSystemPath({ path: link, initial: false })).toBeNull();
    });

    await waitFor(() => expect(screen).toHavePathname(path));
    await waitFor(() => expect(detailCalls(calls, api, path)).toBeGreaterThan(0));
  });

  it('waits for the sign-in when signed out, then opens the screen', async () => {
    const { calls } = mockServer();
    await renderRouter(APP_DIR, { initialUrl: '/' });
    await screen.findByText(t.app.tagline);

    await act(async () => {
      expect(redirectSystemPath({ path: link, initial: false })).toBeNull();
    });
    expect(screen).toHavePathname('/sign-in');
    expect(detailCalls(calls, api, path)).toBe(0);

    await act(() => sessionStore.set(authResponse()));

    await waitFor(() => expect(screen).toHavePathname(path));
  });
});
