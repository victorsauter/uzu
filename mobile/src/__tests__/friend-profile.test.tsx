import { router } from 'expo-router';
import { act, fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';
import { Alert, ScrollView } from 'react-native';

import type { PublicUser, UserSummary } from '@/api/types';
import { sessionStore } from '@/auth/sessionStore';
import { format, t } from '@/strings';
import { authResponse, otherUser, publicUser, testUser } from '@/test/fixtures';
import { mockApi, ok, problemResponse } from '@/test/mockApi';
import { comeBackAfter, readableUntilFail } from '@/test/reread';

const APP_DIR = './src/app';
const userPath = `/api/v1/users/${otherUser.id}`;
const friendshipId = 'f1f1f1f1-0000-4000-8000-000000000001';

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

afterEach(async () => {
  jest.restoreAllMocks();
  await act(() => sessionStore.clear());
});

async function openProfile(user: PublicUser, routes: Parameters<typeof mockApi>[0] = {}) {
  const mocked = mockApi({
    [`GET ${userPath}`]: () => ok(user),
    'GET /api/v1/me/blocks': () => ok([]),
    ...routes,
  });
  await sessionStore.set(authResponse());
  await renderRouter(APP_DIR, { initialUrl: `/users/${otherUser.id}` });
  await screen.findByText(otherUser.displayName);
  return mocked;
}

/** A profile that changes the way the server's does once a friend write went through. */
function serverProfile(initial: PublicUser) {
  let current = initial;
  return {
    get: () => ok(current),
    become: (changes: Partial<PublicUser>) => {
      current = { ...current, ...changes };
    },
  };
}

async function confirmAlert(alert: jest.SpyInstance) {
  await waitFor(() => expect(alert).toHaveBeenCalled());
  const buttons = alert.mock.calls.at(-1)![2] as { style?: string; onPress?: () => void }[];
  await act(async () => buttons.find((b) => b.style === 'destructive')!.onPress!());
}

describe('social proof on a profile', () => {
  it('shows the friends in common with three names and avatars, the walks together and who walked with them', async () => {
    await openProfile(
      publicUser({
        socialProof: {
          mutualFriendCount: 5,
          mutualFriends: [lea, sam, jo],
          walksTogether: 3,
          friendsWhoWalkedWith: { count: 3, friends: [lea, sam] },
        },
      }),
    );

    expect(await screen.findByText(t.friends.proofTitle)).toBeTruthy();
    expect(screen.getByText('5 amis en commun')).toBeTruthy();
    expect(screen.getByText('Léa, Sam, Jo et 2 autres')).toBeTruthy();
    expect(screen.getByLabelText('Avec Léa, Sam, Jo et 2 autres')).toBeTruthy();
    expect(screen.getByText('3 balades ensemble')).toBeTruthy();
    expect(screen.getByText('Léa a marché avec Hugo')).toBeTruthy();
    expect(screen.getByText('Sam a marché avec Hugo')).toBeTruthy();
    expect(screen.getByText('et 1 autre ami a aussi marché avec Hugo')).toBeTruthy();
    expect(screen.queryByText(t.friends.noLink)).toBeNull();
  });

  it('uses the singular for one friend in common and one walk together', async () => {
    await openProfile(
      publicUser({
        socialProof: {
          mutualFriendCount: 1,
          mutualFriends: [lea],
          walksTogether: 1,
          friendsWhoWalkedWith: { count: 0, friends: [] },
        },
      }),
    );

    expect(await screen.findByText('1 ami en commun')).toBeTruthy();
    expect(screen.getByText('Léa')).toBeTruthy();
    expect(screen.getByText('1 balade ensemble')).toBeTruthy();
  });

  it('names two or three friends in common with « et »', async () => {
    await openProfile(
      publicUser({
        socialProof: {
          mutualFriendCount: 3,
          mutualFriends: [lea, sam, jo],
          walksTogether: 0,
          friendsWhoWalkedWith: { count: 0, friends: [] },
        },
      }),
    );

    expect(await screen.findByText('Léa, Sam et Jo')).toBeTruthy();
    expect(screen.queryByText(/ensemble/)).toBeNull();
  });

  it('says quietly that there is no link yet, and suggests a walk', async () => {
    await openProfile(
      publicUser({
        socialProof: {
          mutualFriendCount: 0,
          mutualFriends: [],
          walksTogether: 0,
          friendsWhoWalkedWith: { count: 0, friends: [] },
        },
      }),
    );

    expect(await screen.findByText('Vous n’avez pas encore marché ensemble.')).toBeTruthy();
    expect(screen.getByText(t.friends.proposeWalk)).toBeTruthy();
  });

  it('shows none of the blocks on my own profile (no social proof, no friend button)', async () => {
    mockApi({
      [`GET /api/v1/users/${testUser.id}`]: () =>
        ok(publicUser({ id: testUser.id, displayName: testUser.displayName, friendCount: 4 })),
      'GET /api/v1/me/blocks': () => ok([]),
    });
    await sessionStore.set(authResponse());
    await renderRouter(APP_DIR, { initialUrl: `/users/${testUser.id}` });

    expect(await screen.findByText(testUser.displayName)).toBeTruthy();
    expect(screen.getByLabelText('4 amis')).toBeTruthy();
    expect(screen.queryByText(t.friends.proofTitle)).toBeNull();
    expect(screen.queryByText(t.friends.noLink)).toBeNull();
    for (const label of [t.enums.FriendshipState.None, t.friends.accept, t.friends.ignore, 'Ami']) {
      expect(screen.queryByText(label)).toBeNull();
    }
    expect(screen.queryByText('Demande envoyée')).toBeNull();
  });
});

describe('my own profile, as the others see it', () => {
  it('speaks in the first person', async () => {
    mockApi({
      [`GET /api/v1/users/${testUser.id}`]: () =>
        ok(
          publicUser({
            id: testUser.id,
            displayName: testUser.displayName,
            friendCount: 4,
            reviews: { count: 2, average: 4.5 },
          }),
        ),
      'GET /api/v1/me/blocks': () => ok([]),
    });
    await sessionStore.set(authResponse());
    await renderRouter(APP_DIR, { initialUrl: `/users/${testUser.id}` });

    expect(await screen.findByText('Mes chiens')).toBeTruthy();
    expect(screen.getByRole('button', { name: '4 amis' }).props.accessibilityHint).toBe('Mes amis');
    expect(screen.getByRole('button', { name: /avis/ }).props.accessibilityHint).toBe('Avis reçus');
    // The name is said once, as the title; no label talks about me as about someone else.
    expect(screen.getAllByText(new RegExp(testUser.displayName))).toHaveLength(1);
    expect(screen.queryByHintText(new RegExp(testUser.displayName))).toBeNull();
  });

  it('keeps the third person on the profile of someone else', async () => {
    await openProfile(
      publicUser({ friendCount: 2, friendshipState: 'Friend', friendshipId, dogs: [] }),
    );
    expect(screen.getByText('Les chiens de Hugo Bernard')).toBeTruthy();
    expect(screen.getByRole('button', { name: '2 amis' }).props.accessibilityHint).toBe(
      'Voir les amis de Hugo Bernard',
    );
  });
});

describe('friend count', () => {
  it('shows the count of anyone, in the singular for 0 and 1', async () => {
    await openProfile(publicUser({ friendCount: 1 }));
    expect(screen.getByLabelText('1 ami')).toBeTruthy();
  });

  it('does not open the list when I am not a friend of that person', async () => {
    await openProfile(publicUser({ friendCount: 7, friendshipState: 'None' }));

    expect(screen.getByLabelText('7 amis')).toBeTruthy();
    expect(screen.queryByRole('button', { name: '7 amis' })).toBeNull();
  });

  it.each(['RequestSent', 'RequestReceived'] as const)(
    'does not open the list for a %s either',
    async (friendshipState) => {
      await openProfile(publicUser({ friendCount: 7, friendshipState, friendshipId }));
      expect(screen.queryByRole('button', { name: '7 amis' })).toBeNull();
    },
  );

  it('opens the list of a friend', async () => {
    const { calls } = await openProfile(
      publicUser({ friendCount: 2, friendshipState: 'Friend', friendshipId }),
      {
        [`GET ${userPath}/friends`]: () =>
          ok({
            items: [{ friendshipId, user: lea, friendsSince: '2026-11-20T10:00:00Z' }],
            next: null,
          }),
      },
    );

    await fireEvent.press(screen.getByRole('button', { name: '2 amis' }));

    expect(await screen.findByText(lea.displayName)).toBeTruthy();
    expect(screen).toHavePathname('/friends');
    expect(calls.some((call) => call.path.startsWith(`${userPath}/friends`))).toBe(true);
  });
});

describe('friend button', () => {
  const sentResult = { friendshipId, state: 'RequestSent' };

  it('sends a request with a message, then shows « Demande envoyée »', async () => {
    const server = serverProfile(publicUser());
    const { calls } = await openProfile(publicUser(), {
      [`GET ${userPath}`]: server.get,
      'POST /api/v1/friend-requests': () => {
        server.become({ friendshipState: 'RequestSent', friendshipId });
        return ok(sentResult);
      },
    });

    await fireEvent.press(
      screen.getByRole('button', { name: format(t.friends.addA11y, { name: 'Hugo Bernard' }) }),
    );
    await fireEvent.changeText(
      screen.getByLabelText(t.friends.messageLabel),
      'Je suis la maîtresse de Biscotte.',
    );
    await fireEvent.press(screen.getByRole('button', { name: t.friends.send }));

    expect(await screen.findByRole('button', { name: 'Demande envoyée' })).toBeTruthy();
    const post = calls.find((call) => call.method === 'POST')!;
    expect(post.path).toBe('/api/v1/friend-requests');
    expect(post.json).toEqual({
      userId: otherUser.id,
      message: 'Je suis la maîtresse de Biscotte.',
    });
  });

  it('sends no message when the field is left empty', async () => {
    const { calls } = await openProfile(publicUser(), {
      'POST /api/v1/friend-requests': () => ok(sentResult),
    });

    await fireEvent.press(screen.getByText(t.enums.FriendshipState.None));
    await fireEvent.press(screen.getByRole('button', { name: t.friends.send }));

    await waitFor(() => expect(calls.some((call) => call.method === 'POST')).toBe(true));
    expect(calls.find((call) => call.method === 'POST')!.json).toEqual({ userId: otherUser.id });
  });

  it('cannot tell an ignored or blocked request from a normal one: it takes the answer as it comes', async () => {
    // The API answers 200 { state: 'RequestSent' } whatever happened on the other side.
    // The profile of someone who blocked me would answer 404 and never get here: the request itself is all there is.
    const server = serverProfile(publicUser());
    await openProfile(publicUser(), {
      [`GET ${userPath}`]: server.get,
      'POST /api/v1/friend-requests': () => {
        server.become({ friendshipState: 'RequestSent', friendshipId });
        return ok(sentResult);
      },
    });

    await fireEvent.press(screen.getByText(t.enums.FriendshipState.None));
    await fireEvent.press(screen.getByRole('button', { name: t.friends.send }));

    expect(await screen.findByRole('button', { name: 'Demande envoyée' })).toBeTruthy();
    expect(screen.queryByText(/ignor|refus|ne répond/i)).toBeNull();
  });

  it('cancels a request I sent with a tap', async () => {
    const sent = publicUser({ friendshipState: 'RequestSent', friendshipId });
    const server = serverProfile(sent);
    const { calls } = await openProfile(sent, {
      [`GET ${userPath}`]: server.get,
      [`DELETE /api/v1/friend-requests/${friendshipId}`]: () => {
        server.become({ friendshipState: 'None', friendshipId: null });
        return new Response(null, { status: 204 });
      },
    });

    await fireEvent.press(screen.getByRole('button', { name: 'Demande envoyée' }));

    expect(await screen.findByText(t.enums.FriendshipState.None)).toBeTruthy();
    expect(calls.some((call) => call.method === 'DELETE')).toBe(true);
  });

  it('accepts a request I received: both are friends, the friend count follows', async () => {
    let accepted = false;
    const { calls } = await openProfile(
      publicUser({ friendshipState: 'RequestReceived', friendshipId, friendCount: 3 }),
      {
        [`GET ${userPath}`]: () =>
          ok(
            accepted
              ? publicUser({ friendshipState: 'Friend', friendshipId, friendCount: 4 })
              : publicUser({ friendshipState: 'RequestReceived', friendshipId, friendCount: 3 }),
          ),
        [`POST /api/v1/friend-requests/${friendshipId}/accept`]: () => {
          accepted = true;
          return ok({ friendshipId, state: 'Friend' });
        },
      },
    );

    await fireEvent.press(
      screen.getByRole('button', { name: format(t.friends.acceptA11y, { name: 'Hugo Bernard' }) }),
    );

    expect(await screen.findByRole('button', { name: 'Ami' })).toBeTruthy();
    expect(await screen.findByRole('button', { name: '4 amis' })).toBeTruthy();
    expect(await screen.findByText(t.toast.friendAccepted)).toBeTruthy();
    expect(calls.some((call) => call.path.endsWith('/accept'))).toBe(true);
    expect(screen).toHavePathname(`/users/${otherUser.id}`);
  });

  describe('« Écrire » in the toast of an accepted request', () => {
    async function accept(conversations: unknown[]) {
      const received = publicUser({ friendshipState: 'RequestReceived', friendshipId });
      const server = serverProfile(received);
      const { calls } = await openProfile(received, {
        [`GET ${userPath}`]: server.get,
        [`POST /api/v1/friend-requests/${friendshipId}/accept`]: () => {
          server.become({ friendshipState: 'Friend' });
          return ok({ friendshipId, state: 'Friend' });
        },
        'GET /api/v1/me/conversations': () => ok({ items: conversations, next: null }),
      });
      await fireEvent.press(
        screen.getByRole('button', {
          name: format(t.friends.acceptA11y, { name: 'Hugo Bernard' }),
        }),
      );
      await screen.findByText(t.toast.friendAccepted);
      // The « Écrire » of the profile itself is named « Écrire à Hugo Bernard ».
      await fireEvent.press(screen.getByRole('button', { name: t.conversation.write }));
      await waitFor(() =>
        expect(calls.some((call) => call.path.includes('filter=Direct'))).toBe(true),
      );
    }

    it('opens the conversation', async () => {
      const id = 'c0c0c0c0-0000-4000-8000-0000000000b2';
      await accept([
        {
          id,
          kind: 'Direct',
          title: otherUser.displayName,
          avatars: [otherUser],
          lastMessage: null,
          unreadCount: 0,
          walkId: null,
          careRequestId: null,
        },
      ]);
      await waitFor(() => expect(screen).toHavePathname(`/conversations/${id}`));
    });

    it('does not stack the same profile when the conversation is not found', async () => {
      await accept([]);
      await act(async () => {});
      expect(screen).toHavePathname(`/users/${otherUser.id}`);
      expect(router.canGoBack()).toBe(false);
    });
  });

  it('ignores a request silently: no message, and the person goes back to « Ajouter en ami »', async () => {
    const alert = jest.spyOn(Alert, 'alert');
    const received = publicUser({ friendshipState: 'RequestReceived', friendshipId });
    const server = serverProfile(received);
    const { calls } = await openProfile(received, {
      [`GET ${userPath}`]: server.get,
      [`POST /api/v1/friend-requests/${friendshipId}/ignore`]: () => {
        // The API counts a request I ignored as none for me.
        server.become({ friendshipState: 'None', friendshipId: null });
        return new Response(null, { status: 204 });
      },
    });

    await fireEvent.press(
      screen.getByRole('button', { name: format(t.friends.ignoreA11y, { name: 'Hugo Bernard' }) }),
    );

    expect(await screen.findByText(t.enums.FriendshipState.None)).toBeTruthy();
    expect(calls.some((call) => call.path.endsWith('/ignore'))).toBe(true);
    expect(alert).not.toHaveBeenCalled();
    expect(screen.queryByText(t.friends.accept)).toBeNull();
  });

  it('removes a friend after a confirmation, never before', async () => {
    const alert = jest.spyOn(Alert, 'alert');
    const friend = publicUser({ friendshipState: 'Friend', friendshipId, friendCount: 2 });
    const server = serverProfile(friend);
    const { calls } = await openProfile(friend, {
      [`GET ${userPath}`]: server.get,
      [`DELETE /api/v1/friends/${otherUser.id}`]: () => {
        server.become({ friendshipState: 'None', friendshipId: null, friendCount: 1 });
        return new Response(null, { status: 204 });
      },
    });

    await fireEvent.press(screen.getByRole('button', { name: 'Ami' }));
    expect(calls.some((call) => call.method === 'DELETE')).toBe(false);
    expect(alert.mock.calls.at(-1)![0]).toBe(
      format(t.friends.removeTitle, { name: 'Hugo Bernard' }),
    );

    await confirmAlert(alert);

    expect(await screen.findByText(t.enums.FriendshipState.None)).toBeTruthy();
    expect(calls.some((call) => call.method === 'DELETE')).toBe(true);
  });

  it.each([
    ['friend.already_requested', 409],
    ['friend.pending_limit', 409],
    ['friend.already_friends', 409],
    ['friend.self', 409],
  ] as const)('explains %s in French', async (code, status) => {
    await openProfile(publicUser(), {
      'POST /api/v1/friend-requests': () => problemResponse(status, code),
    });

    await fireEvent.press(screen.getByText(t.enums.FriendshipState.None));
    await fireEvent.press(screen.getByRole('button', { name: t.friends.send }));

    expect(await screen.findByText(t.errors[code])).toBeTruthy();
  });

  it('shows a refusal in the banner at the top of the page, and scrolls back to it', async () => {
    const scrollTo = jest.spyOn(ScrollView.prototype, 'scrollTo');
    const received = publicUser({ friendshipState: 'RequestReceived', friendshipId });
    await openProfile(received, {
      [`POST /api/v1/friend-requests/${friendshipId}/accept`]: () =>
        problemResponse(404, 'friend.not_found'),
    });
    scrollTo.mockClear();

    await fireEvent.press(
      screen.getByRole('button', { name: format(t.friends.acceptA11y, { name: 'Hugo Bernard' }) }),
    );

    const refusal = t.errors['friend.not_found'];
    await screen.findByText(refusal);
    // Texts come back in tree order: the banner is above the name, and said once.
    const texts = screen.getAllByText(/./).map((node) => node.props.children as unknown);
    expect(texts.filter((text) => text === refusal || text === 'Hugo Bernard')).toEqual([
      refusal,
      'Hugo Bernard',
    ]);
    expect(scrollTo).toHaveBeenCalledTimes(1);
    expect(screen.queryByText(t.toast.friendAccepted)).toBeNull();
  });

  it('keeps what was typed when the request is refused', async () => {
    await openProfile(publicUser(), {
      'POST /api/v1/friend-requests': () => problemResponse(409, 'friend.pending_limit'),
    });
    await fireEvent.press(screen.getByText(t.enums.FriendshipState.None));
    await fireEvent.changeText(screen.getByLabelText(t.friends.messageLabel), 'Coucou');

    await fireEvent.press(screen.getByRole('button', { name: t.friends.send }));

    await screen.findByText(t.errors['friend.pending_limit']);
    expect(screen.getByLabelText(t.friends.messageLabel).props.value).toBe('Coucou');
  });

  it('keeps what was typed and the refusal when the profile cannot be read again', async () => {
    const read = readableUntilFail(() => publicUser());
    await openProfile(publicUser(), {
      [`GET ${userPath}`]: read.handler,
      'POST /api/v1/friend-requests': () => problemResponse(409, 'friend.pending_limit'),
    });
    await fireEvent.press(screen.getByText(t.enums.FriendshipState.None));
    await fireEvent.changeText(screen.getByLabelText(t.friends.messageLabel), 'Coucou');

    read.fail();
    await fireEvent.press(screen.getByRole('button', { name: t.friends.send }));
    // The refusal makes the profile stale: it is read again under the message, and that read fails.
    await read.refused();

    expect(screen.getByLabelText(t.friends.messageLabel).props.value).toBe('Coucou');
    expect(screen.getByText(t.errors['friend.pending_limit'])).toBeTruthy();
  });

  it.each([
    ['someone else', lea],
    ['that person', otherUser],
  ])('keeps a hidden profile hidden after a friend request to %s', async (_, addressee) => {
    const read = readableUntilFail(() => publicUser({ bio: 'Deux chiens et un vélo.' }));
    const { calls } = await openProfile(publicUser(), {
      [`GET ${userPath}`]: read.handler,
      [`GET /api/v1/users/${lea.id}`]: () => ok(publicUser(lea)),
      'GET /api/v1/me/friends': () => ok({ items: [], next: null }),
      'GET /api/v1/me/friend-requests': () => ok({ items: [], next: null }),
      'GET /api/v1/me/walk-buddies': () => ok([]),
      'GET /api/v1/me/friend-suggestions': () =>
        ok([{ user: addressee, reason: 'WalkedTogether', walksTogether: 2, mutualFriendCount: 0 }]),
      'POST /api/v1/friend-requests': () => ok({ state: 'RequestSent', friendshipId }),
    });
    expect(screen.getByText('Deux chiens et un vélo.')).toBeTruthy();
    read.fail(404, 'user.not_found');
    await comeBackAfter(2);
    await read.refused();
    expect(screen.queryByText('Deux chiens et un vélo.')).toBeNull();

    // The request is sent from the suggestions, over the hidden profile.
    await act(() => router.push('/friends'));
    read.fail();
    await fireEvent.press(
      await screen.findByRole('button', {
        name: format(t.friends.addA11y, { name: addressee.displayName }),
      }),
    );
    await waitFor(() => expect(calls.some((c) => c.path === '/api/v1/friend-requests')).toBe(true));
    await act(() => jest.advanceTimersByTimeAsync(100));

    await act(() => router.back());
    await comeBackAfter(2);
    await read.refused();
    expect(screen).toHavePathname(`/users/${otherUser.id}`);
    expect(screen.queryByText('Deux chiens et un vélo.')).toBeNull();
  });

  it('shows the error when the profile was never read', async () => {
    mockApi({ [`GET ${userPath}`]: () => problemResponse(429, 'rate_limit.exceeded') });
    await sessionStore.set(authResponse());
    await renderRouter(APP_DIR, { initialUrl: `/users/${otherUser.id}` });

    expect(await screen.findByText(t.errors.tooManyRequests)).toBeTruthy();
    expect(screen.getByRole('button', { name: t.common.retry })).toBeTruthy();
  });

  it('offers no friend button on the profile of someone I blocked', async () => {
    await openProfile(publicUser(), {
      'GET /api/v1/me/blocks': () => ok([{ user: otherUser, blockedAt: '2026-11-20T10:00:00Z' }]),
    });

    await screen.findByText(t.block.blockedNote);
    expect(screen.queryByText(t.enums.FriendshipState.None)).toBeNull();
  });
});
