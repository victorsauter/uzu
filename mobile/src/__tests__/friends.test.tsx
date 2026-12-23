import * as Haptics from 'expo-haptics';
import { act, fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';
import { Alert } from 'react-native';

import type { Friend, FriendRequest, FriendSuggestion, UserSummary } from '@/api/types';
import { sessionStore } from '@/auth/sessionStore';
import { format, t } from '@/strings';
import { authResponse, publicUser, testUser } from '@/test/fixtures';
import { mockApi, ok, problemResponse, type MockRequest } from '@/test/mockApi';

const APP_DIR = './src/app';

const person = (n: number, displayName: string): UserSummary => ({
  id: `6f1d3c1e-0000-4000-8000-0000000001${String(n).padStart(2, '0')}`,
  displayName,
  photoUrl: null,
  photoThumbnailUrl: null,
  photoPlaceholder: null,
});
const lea = person(1, 'Léa Martin');
const sam = person(2, 'Sam Dupont');
const jo = person(3, 'Jo Schmitt');
const ana = person(4, 'Ana Weber');
const max = person(5, 'Max Keller');

const request = (
  id: string,
  user: UserSummary,
  direction: 'Received' | 'Sent',
  message: string | null = null,
): FriendRequest => ({ id, direction, user, message, createdAt: '2026-11-20T10:00:00Z' });

const friend = (id: string, user: UserSummary): Friend => ({
  friendshipId: id,
  user,
  friendsSince: '2026-11-01T10:00:00Z',
});

const page = <T,>(items: T[], next: string | null = null) => ok({ items, next });
const noContent = () => new Response(null, { status: 204 });

/** What the server holds; the handlers change it, like the real API does. */
function server(initial: {
  received?: FriendRequest[];
  sent?: FriendRequest[];
  suggestions?: FriendSuggestion[];
  friends?: Friend[];
}) {
  const state = {
    received: initial.received ?? [],
    sent: initial.sent ?? [],
    suggestions: initial.suggestions ?? [],
    friends: initial.friends ?? [],
  };
  const routes = {
    'GET /api/v1/me/friend-requests': ({ path }: MockRequest) =>
      page(path.includes('direction=Sent') ? state.sent : state.received),
    'GET /api/v1/me/friend-suggestions': () => ok(state.suggestions),
    'GET /api/v1/me/friends': () => page(state.friends),
    [`GET /api/v1/users/${testUser.id}`]: () =>
      ok(publicUser({ id: testUser.id, friendCount: state.friends.length })),
  };
  return { state, routes };
}

const suggestion = (
  user: UserSummary,
  reason: FriendSuggestion['reason'],
  walksTogether: number,
  mutualFriendCount: number,
): FriendSuggestion => ({ user, reason, walksTogether, mutualFriendCount });

afterEach(async () => {
  jest.restoreAllMocks();
  await act(() => sessionStore.clear());
});

async function openFriends(url = '/friends') {
  await sessionStore.set(authResponse());
  await renderRouter(APP_DIR, { initialUrl: url });
}

const posts = (calls: MockRequest[]) => calls.filter((call) => call.method === 'POST');

describe('« Mes amis » screen', () => {
  it('shows the requests received with their message, the suggestions with their reason, my friends with their count and the requests sent', async () => {
    const { routes } = server({
      received: [request('r1', lea, 'Received', 'Je suis la propriétaire de Biscotte.')],
      suggestions: [
        suggestion(sam, 'WalkedTogether', 2, 0),
        suggestion(jo, 'FriendsOfFriends', 0, 3),
      ],
      friends: [friend('f1', ana), friend('f2', max)],
      sent: [request('s1', person(6, 'Zoé Roth'), 'Sent')],
    });
    mockApi(routes);
    await openFriends();

    expect(await screen.findByText(t.friends.receivedTitle)).toBeTruthy();
    expect(screen.getByText('Léa Martin')).toBeTruthy();
    expect(screen.getByText('Je suis la propriétaire de Biscotte.')).toBeTruthy();
    expect(
      screen.getByRole('button', { name: format(t.friends.acceptA11y, { name: 'Léa Martin' }) }),
    ).toBeTruthy();
    expect(
      screen.getByRole('button', { name: format(t.friends.ignoreA11y, { name: 'Léa Martin' }) }),
    ).toBeTruthy();

    expect(screen.getByText(t.friends.suggestionsTitle)).toBeTruthy();
    expect(screen.getByText('Sam Dupont')).toBeTruthy();
    expect(screen.getByText('Vous avez marché ensemble')).toBeTruthy();
    expect(screen.getByText('3 amis en commun')).toBeTruthy();
    expect(
      screen.getByRole('button', { name: format(t.friends.addA11y, { name: 'Sam Dupont' }) }),
    ).toBeTruthy();

    expect(screen.getByText('Tes amis (2)')).toBeTruthy();
    expect(screen.getByText('Ana Weber')).toBeTruthy();
    expect(screen.getByText('Max Keller')).toBeTruthy();

    expect(screen.getByText(t.friends.sentTitle)).toBeTruthy();
    expect(screen.getByText('Zoé Roth')).toBeTruthy();
  });

  it('reports the message of a request I received, not a request without message', async () => {
    const { routes } = server({
      received: [request('r1', lea, 'Received', 'Salut !'), request('r2', sam, 'Received')],
    });
    mockApi(routes);
    await openFriends();
    await screen.findByText('Salut !');

    expect(
      screen.queryByRole('button', { name: format(t.friends.reportA11y, { name: 'Sam Dupont' }) }),
    ).toBeNull();
    await fireEvent.press(
      screen.getByRole('button', { name: format(t.friends.reportA11y, { name: 'Léa Martin' }) }),
    );

    await waitFor(() => expect(screen).toHavePathname('/report'));
    expect(screen).toHaveSearchParams({ kind: 'friendRequest', id: 'r1', name: 'Léa Martin' });
  });

  it('shows only « Tes amis », with a kind sentence, when there is nothing else', async () => {
    mockApi(server({}).routes);
    await openFriends();

    expect(await screen.findByText('Tes amis (0)')).toBeTruthy();
    expect(screen.getByText(t.friends.noFriends)).toBeTruthy();
    for (const title of [
      t.friends.receivedTitle,
      t.friends.suggestionsTitle,
      t.friends.sentTitle,
    ]) {
      expect(screen.queryByText(title)).toBeNull();
    }
  });

  it('is opened from the « Mes amis » row of the Profil tab, which counts the requests received', async () => {
    const { routes } = server({
      received: [request('r1', lea, 'Received'), request('r2', sam, 'Received')],
      friends: [friend('f1', ana)],
    });
    mockApi({
      ...routes,
      'GET /api/v1/me/dogs': () => ok([]),
      'GET /api/v1/me/organizations': () => ok([]),
    });
    await sessionStore.set(authResponse());
    await renderRouter(APP_DIR, { initialUrl: '/profile' });

    const entry = await screen.findByRole('button', { name: /Mes amis, 2 demandes reçues/ });
    await fireEvent.press(entry);

    expect(await screen.findByText(t.friends.receivedTitle)).toBeTruthy();
    expect(screen).toHavePathname('/friends');
  });

  it('says how many friends I have on that row when no request is waiting', async () => {
    const { routes } = server({ friends: [friend('f1', ana), friend('f2', max)] });
    mockApi({
      ...routes,
      'GET /api/v1/me/dogs': () => ok([]),
      'GET /api/v1/me/organizations': () => ok([]),
    });
    await sessionStore.set(authResponse());
    await renderRouter(APP_DIR, { initialUrl: '/profile' });

    expect(await screen.findByRole('button', { name: 'Mes amis, 2 amis' })).toBeTruthy();
  });

  it('opens the profile of a person from their row', async () => {
    const { routes } = server({ friends: [friend('f1', ana)] });
    mockApi({
      ...routes,
      [`GET /api/v1/users/${ana.id}`]: () =>
        ok(publicUser({ id: ana.id, displayName: 'Ana Weber', friendshipState: 'Friend' })),
      'GET /api/v1/me/blocks': () => ok([]),
    });
    await openFriends();

    await fireEvent.press(await screen.findByText('Ana Weber'));

    await waitFor(() => expect(screen).toHavePathname(`/users/${ana.id}`));
  });
});

describe('requests received', () => {
  it('ignores a request silently: the row goes away and nothing says anything', async () => {
    const alert = jest.spyOn(Alert, 'alert');
    const { state, routes } = server({
      received: [request('r1', lea, 'Received', 'Salut !'), request('r2', sam, 'Received')],
    });
    const { calls } = mockApi({
      ...routes,
      'POST /api/v1/friend-requests/r1/ignore': () => {
        state.received = state.received.filter((item) => item.id !== 'r1');
        return noContent();
      },
    });
    await openFriends();
    await screen.findByText('Léa Martin');

    await fireEvent.press(
      screen.getByRole('button', { name: format(t.friends.ignoreA11y, { name: 'Léa Martin' }) }),
    );

    await waitFor(() => expect(screen.queryByText('Léa Martin')).toBeNull());
    expect(screen.queryByText('Salut !')).toBeNull();
    expect(screen.getByText('Sam Dupont')).toBeTruthy();
    expect(posts(calls).map((call) => call.path)).toEqual(['/api/v1/friend-requests/r1/ignore']);
    // Silent: no dialog, no error, no word about it, and no way to tell the sender.
    expect(alert).not.toHaveBeenCalled();
    expect(screen.queryByText(/ignorée?s?\b/i)).toBeNull();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('drops the section when the last request is ignored', async () => {
    const { state, routes } = server({ received: [request('r1', lea, 'Received')] });
    mockApi({
      ...routes,
      'POST /api/v1/friend-requests/r1/ignore': () => {
        state.received = [];
        return noContent();
      },
    });
    await openFriends();
    await screen.findByText('Léa Martin');

    await fireEvent.press(
      screen.getByRole('button', { name: format(t.friends.ignoreA11y, { name: 'Léa Martin' }) }),
    );

    await waitFor(() => expect(screen.queryByText(t.friends.receivedTitle)).toBeNull());
  });

  it('accepts a request: the person moves to my friends', async () => {
    const { state, routes } = server({ received: [request('r1', lea, 'Received')] });
    const { calls } = mockApi({
      ...routes,
      'POST /api/v1/friend-requests/r1/accept': () => {
        state.received = [];
        state.friends = [friend('r1', lea)];
        return ok({ friendshipId: 'r1', state: 'Friend' });
      },
    });
    await openFriends();
    await screen.findByText('Léa Martin');

    await fireEvent.press(
      screen.getByRole('button', { name: format(t.friends.acceptA11y, { name: 'Léa Martin' }) }),
    );

    expect(await screen.findByText('Tes amis (1)')).toBeTruthy();
    expect(await screen.findByText(t.toast.friendAccepted)).toBeTruthy();
    expect(Haptics.notificationAsync).toHaveBeenCalledWith('success');
    expect(screen.queryByText(t.friends.receivedTitle)).toBeNull();
    expect(screen.getByText('Léa Martin')).toBeTruthy();
    expect(posts(calls)).toHaveLength(1);
    // Nobody is moved: « Écrire » in the toast is the way to the conversation.
    expect(screen).toHavePathname('/friends');
  });

  describe('« Écrire » in the toast of an accepted request', () => {
    const conversationId = 'c0c0c0c0-0000-4000-8000-0000000000b1';
    async function acceptLea(conversations: () => Response) {
      const { state, routes } = server({ received: [request('r1', lea, 'Received')] });
      const { calls } = mockApi({
        ...routes,
        'POST /api/v1/friend-requests/r1/accept': () => {
          state.received = [];
          state.friends = [friend('r1', lea)];
          return ok({ friendshipId: 'r1', state: 'Friend' });
        },
        'GET /api/v1/me/conversations': conversations,
        [`GET /api/v1/users/${lea.id}`]: () => ok(publicUser(lea)),
      });
      await openFriends();
      await screen.findByText('Léa Martin');
      await fireEvent.press(
        screen.getByRole('button', { name: format(t.friends.acceptA11y, { name: 'Léa Martin' }) }),
      );
      await screen.findByText(t.toast.friendAccepted);
      // The conversation is only looked for when it is asked for.
      expect(calls.some((call) => call.path.includes('filter=Direct'))).toBe(false);
      await fireEvent.press(screen.getByRole('button', { name: t.conversation.write }));
    }

    it('opens the conversation the request started', async () => {
      await acceptLea(() =>
        page([
          {
            id: conversationId,
            kind: 'Direct',
            title: 'Léa Martin',
            avatars: [lea],
            lastMessage: null,
            unreadCount: 0,
            walkId: null,
            careRequestId: null,
          },
        ]),
      );
      await waitFor(() => expect(screen).toHavePathname(`/conversations/${conversationId}`));
    });

    it.each([
      ['is not found', () => page([])],
      ['cannot be read', () => problemResponse(500, 'server.error')],
    ])('opens the profile when the conversation %s', async (_what, conversations) => {
      await acceptLea(conversations);
      await waitFor(() => expect(screen).toHavePathname(`/users/${lea.id}`));
    });
  });

  it('explains a request that no longer exists (404 friend.not_found)', async () => {
    const { routes } = server({ received: [request('r1', lea, 'Received')] });
    mockApi({
      ...routes,
      'POST /api/v1/friend-requests/r1/accept': () => problemResponse(404, 'friend.not_found'),
    });
    await openFriends();
    await screen.findByText('Léa Martin');

    await fireEvent.press(
      screen.getByRole('button', { name: format(t.friends.acceptA11y, { name: 'Léa Martin' }) }),
    );

    expect(await screen.findByText(t.errors['friend.not_found'])).toBeTruthy();
  });
});

describe('suggestions and requests sent', () => {
  it('adds a suggestion with one tap and no message, and the suggestion goes away', async () => {
    const { state, routes } = server({
      suggestions: [
        suggestion(sam, 'WalkedTogether', 2, 1),
        suggestion(jo, 'FriendsOfFriends', 0, 2),
      ],
    });
    const { calls } = mockApi({
      ...routes,
      'POST /api/v1/friend-requests': ({ json }) => {
        const { userId } = json as { userId: string };
        state.suggestions = state.suggestions.filter((item) => item.user.id !== userId);
        state.sent = [request('s1', sam, 'Sent')];
        return ok({ friendshipId: 's1', state: 'RequestSent' });
      },
    });
    await openFriends();
    await screen.findByText('Sam Dupont');
    expect(screen.getByText('Vous avez marché ensemble · 1 ami en commun')).toBeTruthy();

    await fireEvent.press(
      screen.getByRole('button', { name: format(t.friends.addA11y, { name: 'Sam Dupont' }) }),
    );

    await waitFor(() => expect(screen.getByText(t.friends.sentTitle)).toBeTruthy());
    expect(posts(calls)[0]!.json).toEqual({ userId: sam.id });
    expect(screen.getByText('Jo Schmitt')).toBeTruthy();
    // The only « Sam Dupont » left is in the requests sent.
    expect(screen.getAllByText('Sam Dupont')).toHaveLength(1);
  });

  it('cancels a request I sent', async () => {
    const { state, routes } = server({ sent: [request('s1', sam, 'Sent')] });
    const { calls } = mockApi({
      ...routes,
      'DELETE /api/v1/friend-requests/s1': () => {
        state.sent = [];
        return noContent();
      },
    });
    await openFriends();
    await screen.findByText('Sam Dupont');

    await fireEvent.press(
      screen.getByRole('button', { name: format(t.friends.cancelA11y, { name: 'Sam Dupont' }) }),
    );

    await waitFor(() => expect(screen.queryByText(t.friends.sentTitle)).toBeNull());
    expect(calls.some((call) => call.method === 'DELETE')).toBe(true);
  });

  it.each([
    ['friend.pending_limit', 409],
    ['friend.already_requested', 409],
    ['friend.already_friends', 409],
    // A sensitive write (task 65): too many requests in a row says to wait, nothing else.
    ['rate_limit.exceeded', 429],
  ] as const)('explains %s in French when adding a suggestion', async (code, status) => {
    const { routes } = server({ suggestions: [suggestion(sam, 'WalkedTogether', 2, 0)] });
    mockApi({ ...routes, 'POST /api/v1/friend-requests': () => problemResponse(status, code) });
    await openFriends();
    await screen.findByText('Sam Dupont');

    await fireEvent.press(
      screen.getByRole('button', { name: format(t.friends.addA11y, { name: 'Sam Dupont' }) }),
    );

    expect(await screen.findByText(t.errors[code])).toBeTruthy();
  });
});

describe('lists with a cursor', () => {
  it('sends the cursor back unchanged and appends the next page', async () => {
    const cursor = 'opaque+cursor/abc=';
    const { calls } = mockApi({
      'GET /api/v1/me/friend-requests': () => page([]),
      'GET /api/v1/me/friend-suggestions': () => ok([]),
      [`GET /api/v1/users/${testUser.id}`]: () =>
        ok(publicUser({ id: testUser.id, friendCount: 2 })),
      'GET /api/v1/me/friends': ({ path }) =>
        path.includes('before=') ? page([friend('f2', max)]) : page([friend('f1', ana)], cursor),
    });
    await openFriends();
    await screen.findByText('Ana Weber');
    expect(screen.queryByText('Max Keller')).toBeNull();

    await fireEvent.press(screen.getByRole('button', { name: t.friends.more }));

    expect(await screen.findByText('Max Keller')).toBeTruthy();
    expect(screen.getByText('Ana Weber')).toBeTruthy();
    const second = calls.find(
      (call) => call.path.includes('/me/friends') && call.path.includes('before='),
    )!;
    expect(new URL(`http://x${second.path}`).searchParams.get('before')).toBe(cursor);
    expect(screen.queryByRole('button', { name: t.friends.more })).toBeNull();
  });
});

describe('friends of another member', () => {
  const otherId = '6f1d3c1e-0000-4000-8000-000000000002';

  it('lists them, from the friend count of a friend', async () => {
    mockApi({
      [`GET /api/v1/users/${otherId}/friends`]: () => page([friend('f1', ana)]),
      [`GET /api/v1/users/${otherId}`]: () => ok(publicUser({ friendshipState: 'Friend' })),
    });
    await openFriends(`/friends?userId=${otherId}`);

    expect(await screen.findByText('Ana Weber')).toBeTruthy();
    // Not my own screen: no requests, no suggestions.
    expect(screen.queryByText(t.friends.suggestionsTitle)).toBeNull();
  });

  it('explains that the list is private when I am not a friend (403 friend.list_private)', async () => {
    mockApi({
      [`GET /api/v1/users/${otherId}/friends`]: () => problemResponse(403, 'friend.list_private'),
      [`GET /api/v1/users/${otherId}`]: () => ok(publicUser()),
    });
    await openFriends(`/friends?userId=${otherId}`);

    expect(await screen.findByText(t.errors['friend.list_private'])).toBeTruthy();
  });

  it('shows my own list when the member is me', async () => {
    mockApi(server({ friends: [friend('f1', ana)] }).routes);
    await openFriends(`/friends?userId=${testUser.id}`);

    expect(await screen.findByText('Tes amis (1)')).toBeTruthy();
  });
});
