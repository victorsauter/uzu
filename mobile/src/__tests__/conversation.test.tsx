import { act, fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';

import type { Conversation, ConversationSummary } from '@/api/types';
import { sessionStore } from '@/auth/sessionStore';
import { enumLabel, format, t } from '@/strings';
import { frenchSpaces } from '@/strings/frenchSpaces';
import {
  authResponse,
  candidateFixture,
  careApplicationFixture,
  careRequestFixture,
  dogSummary,
  otherUser,
  publicUser,
  testDog,
  testUser,
  walkDetail,
} from '@/test/fixtures';
import { jsonResponse, mockApi, ok, problemResponse, type MockHandler } from '@/test/mockApi';
import { readableUntilFail } from '@/test/reread';

const APP_DIR = './src/app';
const noContent = () => new Response(null, { status: 204 });
const me = {
  id: testUser.id,
  displayName: testUser.displayName,
  photoUrl: null,
  photoThumbnailUrl: null,
  photoPlaceholder: null,
};

const conversationId = 'c0c0c0c0-0000-4000-8000-0000000000d1';
const path = `/api/v1/conversations/${conversationId}`;
const walkId = 'a1a1a1a1-0000-4000-8000-000000000001';

function conversation(overrides: Partial<Conversation> = {}): Conversation {
  return {
    id: conversationId,
    kind: 'Direct',
    title: otherUser.displayName,
    avatars: [otherUser],
    lastMessage: null,
    unreadCount: 0,
    walkId: null,
    careRequestId: null,
    members: [me, otherUser],
    canSend: true,
    ...overrides,
  };
}

function message(id: string, text: string, overrides = {}) {
  return {
    id,
    text,
    createdAt: new Date(Date.now() - 60_000).toISOString(),
    author: otherUser,
    isMine: false,
    removed: false,
    hidden: false,
    ...overrides,
  };
}

function conversationRoutes(
  detail: Conversation = conversation(),
  overrides: Record<string, MockHandler> = {},
): Record<string, MockHandler> {
  return {
    [`GET ${path}`]: () => ok(detail),
    [`GET ${path}/messages`]: () =>
      ok({ hasMore: false, items: [message('m1', 'Salut, ça te dit samedi ?')] }),
    [`POST ${path}/read`]: noContent,
    'GET /api/v1/me/conversations/unread-count': () =>
      ok({ total: 0, walks: 0, direct: 0, care: 0 }),
    ...overrides,
  };
}

async function open(url: string, routes: Record<string, MockHandler>) {
  const mocked = mockApi(routes);
  await sessionStore.set(authResponse());
  const rendered = await renderRouter(APP_DIR, { initialUrl: url });
  return { ...mocked, ...rendered };
}

const reads = (calls: { method: string; path: string }[]) =>
  calls.filter((c) => c.method === 'POST' && c.path === `${path}/read`).length;

afterEach(async () => {
  await act(() => sessionStore.clear());
  jest.restoreAllMocks();
});

describe('a private conversation', () => {
  it('shows its messages and sends with the conversation endpoints', async () => {
    const mine = message('m2', 'Oui, avec plaisir', { isMine: true, author: me });
    const { calls } = await open(`/conversations/${conversationId}`, {
      ...conversationRoutes(),
      [`POST ${path}/messages`]: () => jsonResponse(mine, 201),
    });
    expect(await screen.findByText('Salut, ça te dit samedi ?')).toBeTruthy();
    expect(calls.some((c) => c.path.startsWith(`${path}/messages?`))).toBe(true);

    await fireEvent.changeText(screen.getByLabelText(t.thread.composerLabel), 'Oui, avec plaisir');
    await fireEvent.press(screen.getByRole('button', { name: t.thread.send }));
    expect(await screen.findByText('Oui, avec plaisir')).toBeTruthy();
    expect(calls.find((c) => c.method === 'POST' && c.path === `${path}/messages`)!.json).toEqual({
      text: 'Oui, avec plaisir',
    });
  });

  it('marks the conversation as read when it is opened', async () => {
    const { calls } = await open(`/conversations/${conversationId}`, conversationRoutes());
    await screen.findByText('Salut, ça te dit samedi ?');
    await waitFor(() => expect(reads(calls)).toBe(1));
  });

  it('replaces the composer with the reason once sending is closed, the messages stay readable', async () => {
    await open(
      `/conversations/${conversationId}`,
      conversationRoutes(conversation({ canSend: false })),
    );
    expect(await screen.findByText('Salut, ça te dit samedi ?')).toBeTruthy();
    expect(screen.getByText(t.conversation.closed)).toBeTruthy();
    expect(screen.queryByLabelText(t.thread.composerLabel)).toBeNull();
    // The sentence of the specification (§4.13), with the app's typographic apostrophe.
    expect(t.conversation.closed.replace(/’/g, "'")).toBe(
      frenchSpaces(
        "Tu n'es plus en contact avec cette personne : ajoute-la en ami pour lui réécrire.",
      ),
    );
  });

  it('closes the composer when the API refuses a message because sending was closed', async () => {
    let closed = false;
    await open(`/conversations/${conversationId}`, {
      ...conversationRoutes(),
      [`GET ${path}`]: () => ok(conversation({ canSend: !closed })),
      [`POST ${path}/messages`]: () => {
        closed = true;
        return problemResponse(403, 'conversation.not_allowed');
      },
    });
    await screen.findByText('Salut, ça te dit samedi ?');
    await fireEvent.changeText(screen.getByLabelText(t.thread.composerLabel), 'Tu es là ?');
    await fireEvent.press(screen.getByRole('button', { name: t.thread.send }));

    expect(await screen.findByText(t.conversation.closed)).toBeTruthy();
    expect(screen.getByText(t.errors['conversation.not_allowed'], { exact: false })).toBeTruthy();
  });

  /** Leaves a message in the composer and another one refused, then reads the conversation again. */
  async function draftThenUnreadable(status: number, code: string) {
    const read = readableUntilFail(() => conversation());
    await open(`/conversations/${conversationId}`, {
      ...conversationRoutes(),
      [`GET ${path}`]: read.handler,
      [`POST ${path}/messages`]: () => problemResponse(403, 'conversation.not_allowed'),
    });
    await screen.findByText('Salut, ça te dit samedi ?');
    read.fail(status, code);
    await fireEvent.changeText(screen.getByLabelText(t.thread.composerLabel), 'Tu es là ?');
    await fireEvent.press(screen.getByRole('button', { name: t.thread.send }));
    await fireEvent.changeText(screen.getByLabelText(t.thread.composerLabel), 'Et dimanche ?');
    // A message refused with a 403 reads the conversation again, and that read fails.
    await read.refused();
  }

  it('keeps the message being written and the refused one when it cannot be read again', async () => {
    await draftThenUnreadable(429, 'rate_limit.exceeded');

    expect(screen.getByLabelText(t.thread.composerLabel).props.value).toBe('Et dimanche ?');
    expect(screen.getByText('Tu es là ?')).toBeTruthy();
    expect(screen.getByText(t.errors['conversation.not_allowed'], { exact: false })).toBeTruthy();
  });

  it('still says « Discussion introuvable » when reading it again answers so', async () => {
    // A block hides the conversation while it is open: nothing of it stays on screen.
    await draftThenUnreadable(404, 'conversation.not_found');

    expect(screen.getByText(t.conversation.notFoundTitle)).toBeTruthy();
    expect(screen.queryByLabelText(t.thread.composerLabel)).toBeNull();
    expect(screen.queryByText('Salut, ça te dit samedi ?')).toBeNull();
  });

  it('shows « Discussion introuvable » for an unknown or hidden conversation, without a reason', async () => {
    // The API answers the same 404 for an unknown conversation and for one a block hides.
    await open(`/conversations/${conversationId}`, {
      [`GET ${path}`]: () => problemResponse(404, 'conversation.not_found'),
    });
    expect(await screen.findByText(t.conversation.notFoundTitle)).toBeTruthy();
    expect(screen.getByText(t.errors['conversation.not_found'])).toBeTruthy();
    expect(screen.queryByText(/bloqu/i)).toBeNull();
    expect(screen.queryByLabelText(t.thread.composerLabel)).toBeNull();
  });

  it('opens a care conversation with a link to its request', async () => {
    const careRequestId = 'ca5e0000-0000-4000-8000-000000000001';
    await open(
      `/conversations/${conversationId}`,
      conversationRoutes(
        conversation({ kind: 'Care', title: 'Promenade avec Hugo Bernard', careRequestId }),
        { [`GET /api/v1/care-requests/${careRequestId}`]: () => ok(careRequestFixture()) },
      ),
    );
    await fireEvent.press(
      await screen.findByRole('button', { name: t.conversation.seeCareRequest }),
    );
    await waitFor(() => expect(screen).toHavePathname(`/care-requests/${careRequestId}`));
  });

  it('sends a walk conversation on to the walk discussion', async () => {
    await open(`/conversations/${walkId}`, {
      [`GET /api/v1/conversations/${walkId}`]: () =>
        ok(conversation({ id: walkId, kind: 'Walk', title: 'Tour du lac', walkId })),
      [`GET /api/v1/walks/${walkId}`]: () => ok(walkDetail({ isOrganizer: true })),
      [`GET /api/v1/walks/${walkId}/messages`]: () => ok({ hasMore: false, items: [] }),
      [`POST /api/v1/conversations/${walkId}/read`]: noContent,
    });
    await waitFor(() => expect(screen).toHavePathname(`/walks/${walkId}/messages`));
    expect(await screen.findByText(t.thread.emptyTitle)).toBeTruthy();
  });
});

describe('refresh while open', () => {
  it('reads the messages again about every 15 seconds, and marks the new ones as read', async () => {
    jest.useFakeTimers({ doNotFake: ['nextTick', 'queueMicrotask'] });
    try {
      let items = [message('m1', 'Premier')];
      const { calls, unmount } = await open(`/conversations/${conversationId}`, {
        ...conversationRoutes(),
        [`GET ${path}/messages`]: () => ok({ hasMore: false, items }),
      });
      await screen.findByText('Premier');
      await waitFor(() => expect(reads(calls)).toBe(1));
      const polls = () => calls.filter((c) => c.path.startsWith(`${path}/messages?`)).length;
      const before = polls();

      items = [...items, message('m2', 'Nouveau', { createdAt: new Date().toISOString() })];
      await act(async () => {
        await jest.advanceTimersByTimeAsync(16_000);
      });
      await waitFor(() => expect(polls()).toBeGreaterThan(before));
      expect(await screen.findByText('Nouveau')).toBeTruthy();
      await waitFor(() => expect(reads(calls)).toBe(2));
      await unmount();
    } finally {
      jest.useRealTimers();
    }
  });
});

describe('« Écrire » on a profile', () => {
  const profileRoutes = (
    canMessage: boolean,
    overrides: Record<string, MockHandler> = {},
  ): Record<string, MockHandler> => ({
    [`GET /api/v1/users/${otherUser.id}`]: () => ok(publicUser({ canMessage })),
    [`GET /api/v1/users/${otherUser.id}/souvenirs`]: () => ok({ items: [], next: null }),
    [`GET /api/v1/users/${otherUser.id}/photos`]: () => ok({ items: [], next: null }),
    'GET /api/v1/me/blocks': () => ok([]),
    'GET /api/v1/me/dogs': () => ok([]),
    ...overrides,
  });
  const writeButton = () =>
    screen.queryByRole('button', {
      name: format(t.conversation.writeA11y, { name: otherUser.displayName }),
    });

  it('is absent when the person cannot be written to: « Ajouter en ami » instead', async () => {
    await open(`/users/${otherUser.id}`, profileRoutes(false));
    expect(
      await screen.findByRole('button', {
        name: format(t.friends.addA11y, { name: otherUser.displayName }),
      }),
    ).toBeTruthy();
    expect(screen.getByText(enumLabel('FriendshipState', 'None'))).toBeTruthy();
    expect(writeButton()).toBeNull();
  });

  it('opens our conversation when there is one', async () => {
    const existing: ConversationSummary = { ...conversation(), id: conversationId };
    await open(`/users/${otherUser.id}`, {
      ...profileRoutes(true),
      'GET /api/v1/me/conversations': () => ok({ items: [existing], next: null }),
      ...conversationRoutes(),
    });
    await waitFor(() => expect(writeButton()).not.toBeNull());
    await fireEvent.press(writeButton()!);
    await waitFor(() => expect(screen).toHavePathname(`/conversations/${conversationId}`));
  });

  it('writes the first message when there is none yet, then opens the conversation', async () => {
    const { calls } = await open(`/users/${otherUser.id}`, {
      ...profileRoutes(true),
      'GET /api/v1/me/conversations': () => ok({ items: [], next: null }),
      'POST /api/v1/conversations/direct': () => jsonResponse(conversation(), 201),
      ...conversationRoutes(),
    });
    await waitFor(() => expect(writeButton()).not.toBeNull());
    await fireEvent.press(writeButton()!);
    await fireEvent.changeText(
      await screen.findByLabelText(t.conversation.firstMessageLabel),
      '  Salut !  ',
    );
    await fireEvent.press(screen.getByRole('button', { name: t.conversation.send }));

    await waitFor(() => expect(screen).toHavePathname(`/conversations/${conversationId}`));
    expect(calls.find((c) => c.path === '/api/v1/conversations/direct')!.json).toEqual({
      userId: otherUser.id,
      text: 'Salut !',
    });
  });

  /** Has my first message refused, then the profile read again and refused with `status`. */
  async function refusedThenUnreadable(status: number, code: string) {
    const read = readableUntilFail(() => publicUser({ canMessage: true }));
    await open(`/users/${otherUser.id}`, {
      ...profileRoutes(true, { [`GET /api/v1/users/${otherUser.id}`]: read.handler }),
      'GET /api/v1/me/conversations': () => ok({ items: [], next: null }),
      'POST /api/v1/conversations/direct': () => problemResponse(404, 'user.not_found'),
    });
    await waitFor(() => expect(writeButton()).not.toBeNull());
    await fireEvent.press(writeButton()!);
    await fireEvent.changeText(
      await screen.findByLabelText(t.conversation.firstMessageLabel),
      'Salut !',
    );
    read.fail(status, code);
    await fireEvent.press(screen.getByRole('button', { name: t.conversation.send }));
    await read.refused();
  }

  it('keeps the first message and the refusal when the profile cannot be read again', async () => {
    await refusedThenUnreadable(429, 'rate_limit.exceeded');

    expect(screen.getByLabelText(t.conversation.firstMessageLabel).props.value).toBe('Salut !');
    expect(screen.getByText(t.errors['user.not_found'])).toBeTruthy();
  });

  it('still says the profile is gone when reading it again answers so', async () => {
    await refusedThenUnreadable(404, 'user.not_found');

    expect(screen.getByText(t.profile.notFoundTitle)).toBeTruthy();
    expect(screen.queryByLabelText(t.conversation.firstMessageLabel)).toBeNull();
    expect(screen.queryByText(otherUser.displayName)).toBeNull();
  });
});

describe('« Discuter » on a care request', () => {
  const careConversationId = 'c0c0c0c0-0000-4000-8000-0000000000c1';
  const careRoutes = (): Record<string, MockHandler> => ({
    'GET /api/v1/me/conversations/unread-count': () =>
      ok({ total: 0, walks: 0, direct: 0, care: 0 }),
    [`GET /api/v1/conversations/${careConversationId}`]: () =>
      ok(conversation({ id: careConversationId, kind: 'Care', title: 'Garde avec Hugo' })),
    [`GET /api/v1/conversations/${careConversationId}/messages`]: () =>
      ok({ hasMore: false, items: [] }),
    [`POST /api/v1/conversations/${careConversationId}/read`]: noContent,
  });

  it('opens the conversation with a candidate, for the creator', async () => {
    const request = careRequestFixture({ createdBy: me, dogs: [dogSummary(testDog)] });
    await open(`/care-requests/${request.id}`, {
      ...careRoutes(),
      'GET /api/v1/me/dogs': () => ok([testDog]),
      [`GET /api/v1/care-requests/${request.id}`]: () => ok(request),
      [`GET /api/v1/care-requests/${request.id}/applications`]: () =>
        ok([
          candidateFixture(otherUser, {
            application: careApplicationFixture(otherUser, { conversationId: careConversationId }),
          }),
        ]),
      [`GET /api/v1/users/${otherUser.id}`]: () => ok(publicUser()),
    });
    await fireEvent.press(
      await screen.findByRole('button', {
        name: format(t.conversation.discussA11y, { name: otherUser.displayName }),
      }),
    );
    await waitFor(() => expect(screen).toHavePathname(`/conversations/${careConversationId}`));
  });

  it('opens the conversation with the creator, for the candidate', async () => {
    const request = careRequestFixture({
      myApplication: careApplicationFixture(me, { conversationId: careConversationId }),
    });
    await open(`/care-requests/${request.id}`, {
      ...careRoutes(),
      'GET /api/v1/me/dogs': () => ok([]),
      [`GET /api/v1/care-requests/${request.id}`]: () => ok(request),
    });
    await fireEvent.press(
      await screen.findByRole('button', {
        name: format(t.conversation.discussA11y, { name: otherUser.displayName }),
      }),
    );
    await waitFor(() => expect(screen).toHavePathname(`/conversations/${careConversationId}`));
  });

  it('is absent without a conversation (another owner of the dogs)', async () => {
    const request = careRequestFixture({ createdBy: me, dogs: [dogSummary(testDog)] });
    await open(`/care-requests/${request.id}`, {
      'GET /api/v1/me/dogs': () => ok([testDog]),
      [`GET /api/v1/care-requests/${request.id}`]: () => ok(request),
      [`GET /api/v1/care-requests/${request.id}/applications`]: () => ok([candidateFixture()]),
      [`GET /api/v1/users/${otherUser.id}`]: () => ok(publicUser()),
    });
    await screen.findByText(t.care.candidatesTitle);
    await screen.findByText(otherUser.displayName);
    expect(screen.queryByRole('button', { name: new RegExp(t.conversation.discuss) })).toBeNull();
  });
});
