import { act, renderRouter, screen, waitFor } from 'expo-router/testing-library';

import { sessionStore } from '@/auth/sessionStore';
import { t } from '@/strings';
import { authResponse, testDog, testUser, walkDetail } from '@/test/fixtures';
import { mockApi, ok, type MockHandler } from '@/test/mockApi';

const APP_DIR = './src/app';

afterEach(async () => {
  await act(() => sessionStore.clear());
  jest.restoreAllMocks();
});

/** A response the test releases when it wants (the screen has nothing to show until then). */
function held(body: unknown) {
  let release: () => void = () => undefined;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  const handler: MockHandler = async () => {
    await gate;
    return ok(body);
  };
  return { handler, release: () => act(async () => release()) };
}

async function open(routes: Record<string, MockHandler>, url: string) {
  mockApi(routes);
  await sessionStore.set(authResponse());
  await renderRouter(APP_DIR, { initialUrl: url });
}

describe('skeletons instead of full-screen spinners', () => {
  it('the feed shows placeholders until its first page arrives, then the list', async () => {
    const feed = held({ items: [], next: null });
    await open({ 'GET /api/v1/feed': feed.handler }, '/feed');

    expect(await screen.findByTestId('feed-skeleton')).toBeTruthy();
    expect(screen.queryByTestId('feed-list')).toBeNull();

    await feed.release();
    expect(await screen.findByTestId('feed-list')).toBeTruthy();
    expect(screen.queryByTestId('feed-skeleton')).toBeNull();
  });

  it('the inbox shows placeholders, then its conversations, and none during a refresh', async () => {
    const conversation = {
      id: 'c0c0c0c0-0000-4000-8000-0000000000d1',
      kind: 'Direct',
      title: 'Hugo Bernard',
      avatars: [],
      lastMessage: { text: 'À samedi !', authorName: 'Hugo', createdAt: new Date().toISOString() },
      unreadCount: 0,
      walkId: null,
      careRequestId: null,
    };
    const first = held({ items: [conversation], next: null });
    let slowRefresh: (() => void) | undefined;
    let reads = 0;
    const inbox: MockHandler = async (call) => {
      reads += 1;
      if (reads === 1) return first.handler(call);
      await new Promise<void>((resolve) => {
        slowRefresh = resolve;
      });
      return ok({ items: [conversation], next: null });
    };
    await open(
      {
        'GET /api/v1/me/conversations': inbox,
        'GET /api/v1/me/conversations/unread-count': () =>
          ok({ total: 0, walks: 0, direct: 0, care: 0 }),
        'GET /api/v1/me/friend-requests': () => ok({ items: [], next: null }),
      },
      '/inbox',
    );

    expect(await screen.findByTestId('inbox-skeleton')).toBeTruthy();
    await first.release();
    expect(await screen.findByText('Hugo Bernard')).toBeTruthy();
    expect(screen.queryByTestId('inbox-skeleton')).toBeNull();

    // A refresh with the data already there: the rows stay, no placeholder.
    const { onRefresh } = screen.getByTestId('inbox-list').props.refreshControl.props;
    await act(async () => {
      void onRefresh();
    });
    await waitFor(() => expect(slowRefresh).toBeDefined());
    expect(screen.getByText('Hugo Bernard')).toBeTruthy();
    expect(screen.queryByTestId('inbox-skeleton')).toBeNull();
    await act(async () => slowRefresh!());
  });

  it('the profile shows a placeholder for my dogs while they are read', async () => {
    const dogs = held([testDog]);
    await open(
      {
        'GET /api/v1/me/organizations': () => ok([]),
        'GET /api/v1/me': () => ok(testUser),
        'GET /api/v1/me/dogs': dogs.handler,
      },
      '/profile',
    );

    expect(await screen.findByTestId('dogs-skeleton')).toBeTruthy();
    await dogs.release();
    expect(await screen.findByText(testDog.name)).toBeTruthy();
    expect(screen.queryByTestId('dogs-skeleton')).toBeNull();
  });

  it('a walk shows a detail placeholder, then the walk', async () => {
    const walk = walkDetail();
    const detail = held(walk);
    await open({ [`GET /api/v1/walks/${walk.id}`]: detail.handler }, `/walks/${walk.id}`);

    expect(await screen.findByTestId('walk-skeleton')).toBeTruthy();
    expect(screen.getByRole('progressbar', { name: t.a11y.loading })).toBeTruthy();

    await detail.release();
    expect(await screen.findByText(walk.title)).toBeTruthy();
    expect(screen.queryByTestId('walk-skeleton')).toBeNull();
  });

  it('a dog shows a profile placeholder, then the dog', async () => {
    const detail = held(testDog);
    await open({ [`GET /api/v1/dogs/${testDog.id}`]: detail.handler }, `/dogs/${testDog.id}`);

    expect(await screen.findByTestId('dog-skeleton')).toBeTruthy();
    await detail.release();
    expect((await screen.findAllByText(testDog.name)).length).toBeGreaterThan(0);
    expect(screen.queryByTestId('dog-skeleton')).toBeNull();
  });

  it('the agenda shows placeholders while nothing was read', async () => {
    const walks = held([]);
    const nothing: MockHandler = () => ok([]);
    await open(
      {
        'GET /api/v1/me/walks': walks.handler,
        'GET /api/v1/me/cares': nothing,
        'GET /api/v1/me/care-requests': nothing,
        'GET /api/v1/me/dogs': nothing,
      },
      '/agenda',
    );

    expect(await screen.findByTestId('agenda-skeleton')).toBeTruthy();
    await walks.release();
    await waitFor(() => expect(screen.queryByTestId('agenda-skeleton')).toBeNull());
  });
});
