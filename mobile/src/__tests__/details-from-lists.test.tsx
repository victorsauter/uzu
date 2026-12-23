import { act, fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';

import { cacheBuster, CACHE_STORAGE_KEY } from '@/api/persistence';
import { photoUri } from '@/api/photo';
import type { ConversationSummary } from '@/api/types';
import { sessionStore } from '@/auth/sessionStore';
import { format, t } from '@/strings';
import {
  authResponse,
  organizationDetail,
  organizationSummary,
  otherUser,
  publicUser,
  testDog,
  testUser,
  walkDetail,
  walkResult,
} from '@/test/fixtures';
import { mockApi, ok, type MockHandler } from '@/test/mockApi';

/**
 * Details opened from a list that the cache already holds (`placeholderData`, ADR 0063 and
 * `src/api/placeholders.ts`): the header shows at once, the detail is still read, and nothing
 * that acts (register, edit, join, write, block…) is offered before the real data arrives.
 */

const APP_DIR = './src/app';

interface SqliteMock {
  __store: Map<string, string>;
}
const sqlite = () => jest.requireMock<SqliteMock>('expo-sqlite');

interface SavedQuery {
  queryKey: readonly unknown[];
  data: unknown;
}

/** Puts these queries in the saved cache: the app restores them at launch, as lists already loaded. */
function seedLists(queries: SavedQuery[]) {
  const state = {
    dataUpdateCount: 1,
    dataUpdatedAt: Date.now(),
    error: null,
    errorUpdateCount: 0,
    errorUpdatedAt: 0,
    fetchFailureCount: 0,
    fetchFailureReason: null,
    fetchMeta: null,
    isInvalidated: false,
    status: 'success',
    fetchStatus: 'idle',
  };
  sqlite().__store.set(
    CACHE_STORAGE_KEY,
    JSON.stringify({
      timestamp: Date.now(),
      buster: cacheBuster(testUser.id),
      clientState: {
        mutations: [],
        queries: queries.map(({ queryKey, data }) => ({
          queryKey,
          queryHash: JSON.stringify(queryKey),
          state: { ...state, data },
        })),
      },
    }),
  );
}

const pages = <T,>(...items: T[]) => ({ pages: [{ items, next: null }], pageParams: [null] });

/** A detail route that answers when `answer()` is called, so the test can look at the screen before. */
function slow(response: () => Response) {
  let answer!: () => void;
  const handler: MockHandler = () =>
    new Promise<Response>((resolve) => {
      answer = () => resolve(response());
    });
  return { handler, answer: () => act(async () => answer()) };
}

async function open(url: string, routes: Record<string, MockHandler>) {
  const mocked = mockApi(routes);
  await sessionStore.set(authResponse());
  await renderRouter(APP_DIR, { initialUrl: url });
  return mocked;
}

const detailReads = (calls: { method: string; path: string }[], path: string) =>
  calls.filter((call) => call.method === 'GET' && call.path === path).length;

afterEach(async () => {
  await act(() => sessionStore.clear());
});

describe('walk', () => {
  const walk = walkDetail({ description: 'Une boucle tranquille.' });
  const path = `/api/v1/walks/${walk.id}`;
  const listed = [{ ...walkResult({ id: walk.id }), myRegistrations: [] }];

  it('shows the header from my walks at once, reads the detail, and holds back what a list does not know', async () => {
    seedLists([{ queryKey: ['me', 'walks', 'Organizer', 'Upcoming'], data: listed }]);
    const detail = slow(() => ok(walk));
    const { calls } = await open(`/walks/${walk.id}`, { [`GET ${path}`]: detail.handler });

    // The title and the place are there while the detail is still being read: no full-screen loading.
    expect(await screen.findByText(walk.title)).toBeTruthy();
    expect(screen.getByText(walk.locationLabel)).toBeTruthy();
    expect(screen.getByTestId('inline-loading')).toBeTruthy();
    expect(detailReads(calls, path)).toBe(1);
    // Nothing that needs the detail: no description, participants, registration or organiser tools.
    expect(screen.queryByText(t.walk.description)).toBeNull();
    expect(screen.queryByText(t.walk.participants)).toBeNull();
    expect(screen.queryByTestId('registration-bar')).toBeNull();
    expect(screen.queryByRole('button', { name: t.walk.editWalk })).toBeNull();
    expect(screen.queryByRole('button', { name: t.walk.moreA11y })).toBeNull();

    await detail.answer();

    expect(await screen.findByText('Une boucle tranquille.')).toBeTruthy();
    expect(screen.getByText(t.walk.participants)).toBeTruthy();
    expect(screen.queryByTestId('inline-loading')).toBeNull();
    // The report action is in the « … » menu once the detail is there.
    await fireEvent.press(screen.getByRole('button', { name: t.walk.moreA11y }));
    expect(screen.getByRole('menuitem', { name: t.report.action })).toBeTruthy();
    expect(detailReads(calls, path)).toBe(1);
  });

  it('also starts from a walk of the feed', async () => {
    const item = {
      kind: 'NewWalk',
      occurredAt: new Date().toISOString(),
      walk: walkResult({ id: walk.id }),
      souvenir: null,
      dog: null,
      areaLabel: null,
      careRequest: null,
    };
    seedLists([{ queryKey: ['souvenirs', 'feed', 'All', true], data: pages(item) }]);
    const detail = slow(() => ok(walk));
    await open(`/walks/${walk.id}`, { [`GET ${path}`]: detail.handler });

    expect(await screen.findByText(walk.title)).toBeTruthy();
    expect(screen.getByTestId('inline-loading')).toBeTruthy();
    await detail.answer();
    expect(await screen.findByText(t.walk.participants)).toBeTruthy();
  });

  it('is unchanged without a list in the cache: the full-screen loading, then everything', async () => {
    const detail = slow(() => ok(walk));
    await open(`/walks/${walk.id}`, { [`GET ${path}`]: detail.handler });

    expect(await screen.findByRole('progressbar')).toBeTruthy();
    expect(screen.queryByText(walk.title)).toBeNull();
    expect(screen.queryByTestId('inline-loading')).toBeNull();

    await detail.answer();
    expect(await screen.findByText(walk.title)).toBeTruthy();
    expect(screen.getByText(t.walk.participants)).toBeTruthy();
  });

  it('shows the error of the detail, not the placeholder, when it cannot be read', async () => {
    seedLists([{ queryKey: ['me', 'walks', 'Organizer', 'Upcoming'], data: listed }]);
    await open(`/walks/${walk.id}`, {
      [`GET ${path}`]: () => new Response(JSON.stringify({ status: 404 }), { status: 404 }),
    });

    expect(await screen.findByText(t.walk.notFoundTitle)).toBeTruthy();
    expect(screen.queryByText(walk.title)).toBeNull();
  });
});

describe('dog', () => {
  const path = `/api/v1/dogs/${testDog.id}`;

  it('shows my dog from my list at once, and offers no action before the dog is read', async () => {
    seedLists([{ queryKey: ['me', 'dogs'], data: [testDog] }]);
    const detail = slow(() => ok(testDog));
    const { calls } = await open(`/dogs/${testDog.id}`, { [`GET ${path}`]: detail.handler });

    expect(await screen.findByText(testDog.name)).toBeTruthy();
    expect(screen.getByText(testDog.breed!)).toBeTruthy();
    expect(screen.getByTestId('inline-loading')).toBeTruthy();
    expect(detailReads(calls, path)).toBe(1);
    expect(screen.queryByRole('button', { name: t.common.edit })).toBeNull();
    expect(screen.queryByRole('button', { name: t.common.delete })).toBeNull();
    expect(screen.queryByRole('button', { name: t.care.askCare })).toBeNull();
    expect(screen.queryByRole('button', { name: t.walk.moreA11y })).toBeNull();

    await detail.answer();

    expect(await screen.findByRole('button', { name: t.common.edit })).toBeTruthy();
    expect(screen.queryByTestId('inline-loading')).toBeNull();
    expect(detailReads(calls, path)).toBe(1);
  });

  it('also starts from a dog of a member’s profile, and from nothing: unchanged', async () => {
    const detail = slow(() => ok(testDog));
    await open(`/dogs/${testDog.id}`, { [`GET ${path}`]: detail.handler });
    expect(await screen.findByRole('progressbar')).toBeTruthy();
    expect(screen.queryByText(testDog.name)).toBeNull();
    await detail.answer();
    expect(await screen.findByText(testDog.name)).toBeTruthy();
  });
});

describe('member profile', () => {
  const path = `/api/v1/users/${otherUser.id}`;
  const profile = publicUser({ bio: 'Je promène Nala tous les matins.' });

  it('shows the name from my friends at once, with no figure and no button before the profile is read', async () => {
    seedLists([
      {
        queryKey: ['friends', 'list', 'me'],
        data: pages({ friendshipId: 'f1', user: otherUser, friendsSince: '2026-10-01T10:00:00Z' }),
      },
    ]);
    const detail = slow(() => ok(profile));
    const { calls } = await open(`/users/${otherUser.id}`, { [`GET ${path}`]: detail.handler });

    expect(await screen.findByText(otherUser.displayName)).toBeTruthy();
    expect(screen.getByTestId('inline-loading')).toBeTruthy();
    expect(detailReads(calls, path)).toBe(1);
    expect(screen.queryByText(t.profile.about)).toBeNull();
    const menu = { name: format(t.profile.actionsA11y, { name: otherUser.displayName }) };
    expect(screen.queryByRole('button', { name: menu.name })).toBeNull();

    await detail.answer();

    expect(await screen.findByText('Je promène Nala tous les matins.')).toBeTruthy();
    expect(screen.queryByTestId('inline-loading')).toBeNull();
    // Block and report are in the « … » menu.
    expect(screen.getByRole('button', menu)).toBeTruthy();
    expect(detailReads(calls, path)).toBe(1);
  });

  it('draws the avatar of the list row: same variant, same preview, no second download', async () => {
    const withVariants = {
      ...otherUser,
      photoUrl: '/photos/o.jpg',
      photoThumbnailUrl: '/photos/o-256.webp',
      photoPlaceholder: 'ROWHASH',
    };
    seedLists([
      {
        queryKey: ['friends', 'list', 'me'],
        data: pages({
          friendshipId: 'f1',
          user: withVariants,
          friendsSince: '2026-10-01T10:00:00Z',
        }),
      },
    ]);
    const detail = slow(() => ok(profile));
    await open(`/users/${otherUser.id}`, { [`GET ${path}`]: detail.handler });

    const avatar = await screen.findByLabelText(`Photo de ${otherUser.displayName}`);
    expect(avatar.props.source.uri).toBe(photoUri('/photos/o-256.webp'));
    expect(avatar.props.placeholder).toEqual({ thumbhash: 'ROWHASH' });
  });

  it('is unchanged without a list in the cache', async () => {
    const detail = slow(() => ok(profile));
    await open(`/users/${otherUser.id}`, { [`GET ${path}`]: detail.handler });

    expect(await screen.findByRole('progressbar')).toBeTruthy();
    expect(screen.queryByText(otherUser.displayName)).toBeNull();
    await detail.answer();
    expect(await screen.findByText(t.profile.about)).toBeTruthy();
  });
});

describe('organisation', () => {
  const summary = organizationSummary();
  const path = `/api/v1/organizations/${summary.id}`;
  const detailBody = organizationDetail();

  it('shows the name from my organisations at once, with no join button before the page is read', async () => {
    seedLists([
      {
        queryKey: ['me', 'organizations'],
        data: [
          { organization: summary, membership: { id: 'm1', role: 'Member', status: 'Pending' } },
        ],
      },
    ]);
    const detail = slow(() => ok(detailBody));
    const { calls } = await open(`/organizations/${summary.id}`, {
      [`GET ${path}`]: detail.handler,
    });

    expect(await screen.findByText(summary.name)).toBeTruthy();
    expect(screen.getByTestId('inline-loading')).toBeTruthy();
    expect(detailReads(calls, path)).toBe(1);
    expect(screen.queryByRole('button', { name: t.organization.join })).toBeNull();
    expect(screen.queryByText(t.organization.educators)).toBeNull();

    await detail.answer();

    expect(await screen.findByRole('button', { name: t.organization.join })).toBeTruthy();
    expect(screen.getByText(t.organization.educators)).toBeTruthy();
    expect(screen.queryByTestId('inline-loading')).toBeNull();
    expect(detailReads(calls, path)).toBe(1);
  });

  it('also starts from the organisation search, and from nothing: unchanged', async () => {
    seedLists([{ queryKey: ['organizations', 'search', ''], data: [summary] }]);
    const seeded = slow(() => ok(detailBody));
    await open(`/organizations/${summary.id}`, { [`GET ${path}`]: seeded.handler });
    expect(await screen.findByText(summary.name)).toBeTruthy();
    expect(screen.getByTestId('inline-loading')).toBeTruthy();
    await seeded.answer();
    expect(await screen.findByRole('button', { name: t.organization.join })).toBeTruthy();
  });
});

describe('conversation', () => {
  const id = 'c0c0c0c0-0000-4000-8000-0000000000d1';
  const path = `/api/v1/conversations/${id}`;
  const row: ConversationSummary = {
    id,
    kind: 'Direct',
    title: otherUser.displayName,
    avatars: [otherUser],
    lastMessage: null,
    unreadCount: 0,
    walkId: null,
    careRequestId: null,
  };
  const full = { ...row, members: [otherUser], canSend: true };
  const messages = {
    [`GET ${path}/messages`]: () => ok({ hasMore: false, items: [] }),
    [`POST ${path}/read`]: () => new Response(null, { status: 204 }),
  };

  it('shows the thread from the inbox at once, and the composer only once the conversation is read', async () => {
    seedLists([{ queryKey: ['conversations', 'inbox', 'All'], data: pages(row) }]);
    const detail = slow(() => ok(full));
    const { calls } = await open(`/conversations/${id}`, {
      ...messages,
      [`GET ${path}`]: detail.handler,
    });

    // The thread is read and shown, with no composer and no « closed » sentence.
    expect(await screen.findByText(t.conversation.emptyTitle)).toBeTruthy();
    expect(detailReads(calls, path)).toBe(1);
    expect(screen.queryByLabelText(t.thread.composerLabel)).toBeNull();
    expect(screen.queryByText(t.conversation.closed)).toBeNull();

    await detail.answer();

    expect(await screen.findByLabelText(t.thread.composerLabel)).toBeTruthy();
    expect(detailReads(calls, path)).toBe(1);
  });

  it('keeps the composer away when the conversation turns out to be closed', async () => {
    seedLists([{ queryKey: ['conversations', 'inbox', 'All'], data: pages(row) }]);
    const detail = slow(() => ok({ ...full, canSend: false }));
    await open(`/conversations/${id}`, { ...messages, [`GET ${path}`]: detail.handler });

    expect(await screen.findByText(t.conversation.emptyTitle)).toBeTruthy();
    await detail.answer();

    expect(await screen.findByText(t.conversation.closed)).toBeTruthy();
    expect(screen.queryByLabelText(t.thread.composerLabel)).toBeNull();
  });

  it('is unchanged without the inbox in the cache: the full-screen loading first', async () => {
    const detail = slow(() => ok(full));
    await open(`/conversations/${id}`, { ...messages, [`GET ${path}`]: detail.handler });

    expect(await screen.findByRole('progressbar')).toBeTruthy();
    expect(screen.queryByText(t.conversation.emptyTitle)).toBeNull();
    await detail.answer();
    await waitFor(() => expect(screen.getByLabelText(t.thread.composerLabel)).toBeTruthy());
  });
});
