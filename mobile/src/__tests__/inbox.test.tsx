import { router } from 'expo-router';
import { StyleSheet, type StyleProp, type TextStyle } from 'react-native';
import { act, fireEvent, renderRouter, screen, waitFor, within } from 'expo-router/testing-library';

import type { ConversationSummary, FriendRequest, UnreadCount } from '@/api/types';
import { sessionStore } from '@/auth/sessionStore';
import { lastMessagePreview } from '@/components/ConversationRow';
import { BADGE_MAX, pageWithRead, tabBadge, withoutUnread } from '@/lib/unread';
import { enumLabel, format, plural, t } from '@/strings';
import { lightColors, lightTheme } from '@/theme';
import { authResponse, otherUser, walkDetail } from '@/test/fixtures';
import { mockApi, ok, type MockHandler, type MockRequest } from '@/test/mockApi';

const APP_DIR = './src/app';
const noContent = () => new Response(null, { status: 204 });
const minutesAgo = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();

const walkId = 'a1a1a1a1-0000-4000-8000-000000000001';
const directId = 'c0c0c0c0-0000-4000-8000-0000000000d1';
const careConversationId = 'c0c0c0c0-0000-4000-8000-0000000000c1';
const nadia = {
  id: '6f1d3c1e-0000-4000-8000-0000000000a1',
  displayName: 'Nadia K.',
  photoUrl: null,
  photoThumbnailUrl: null,
  photoPlaceholder: null,
};

const walkConversation: ConversationSummary = {
  id: walkId,
  kind: 'Walk',
  title: 'Tour du lac',
  avatars: [otherUser],
  lastMessage: { text: 'on se gare où ?', authorName: 'Hugo', createdAt: minutesAgo(5) },
  unreadCount: 2,
  walkId,
  careRequestId: null,
};
const directConversation: ConversationSummary = {
  id: directId,
  kind: 'Direct',
  title: otherUser.displayName,
  avatars: [otherUser],
  lastMessage: { text: 'À samedi !', authorName: otherUser.displayName, createdAt: minutesAgo(30) },
  unreadCount: 1,
  walkId: null,
  careRequestId: null,
};
const careConversation: ConversationSummary = {
  id: careConversationId,
  kind: 'Care',
  title: 'Promenade avec Hugo Bernard',
  avatars: [otherUser],
  // Removed or hidden: the API sends neither its text nor its author.
  lastMessage: { text: '', authorName: null, createdAt: minutesAgo(60) },
  unreadCount: 0,
  walkId: null,
  careRequestId: 'ca5e0000-0000-4000-8000-000000000001',
};

const byFilter: Record<string, ConversationSummary[]> = {
  All: [walkConversation, directConversation, careConversation],
  Walks: [walkConversation],
  Direct: [directConversation],
  Care: [careConversation],
};

const nadiaRequest: FriendRequest = {
  id: 'f1f1f1f1-0000-4000-8000-000000000001',
  direction: 'Received',
  user: nadia,
  message: 'On s’est croisées au parc, on se fait une balade ?',
  createdAt: minutesAgo(10),
};

const counts = (total: number): UnreadCount => ({ total, walks: total, direct: 0, care: 0 });

/** The query parameter `filter` of a call to the inbox (`All` when absent). */
const filterOf = (call: MockRequest) => /filter=(\w+)/.exec(call.path)?.[1] ?? 'All';

function inboxRoutes(
  overrides: Record<string, MockHandler> = {},
  requests: FriendRequest[] = [],
): Record<string, MockHandler> {
  return {
    'GET /api/v1/me/conversations': (call) => ok({ items: byFilter[filterOf(call)], next: null }),
    'GET /api/v1/me/conversations/unread-count': () => ok(counts(3)),
    'GET /api/v1/me/friend-requests': () => ok({ items: requests, next: null }),
    ...overrides,
  };
}

async function openInbox(routes: Record<string, MockHandler>) {
  const mocked = mockApi(routes);
  await sessionStore.set(authResponse());
  await renderRouter(APP_DIR, { initialUrl: '/inbox' });
  return mocked;
}

const filterChip = (filter: 'All' | 'Walks' | 'Direct' | 'Care') =>
  screen.getByRole('radio', { name: enumLabel('ConversationFilter', filter) });

afterEach(async () => {
  await act(() => sessionStore.clear());
  jest.restoreAllMocks();
});

describe('the inbox', () => {
  it('lists every kind of conversation, newest activity first', async () => {
    await openInbox(inboxRoutes());
    expect(await screen.findByText('Tour du lac')).toBeTruthy();
    expect(screen.getByRole('header', { name: t.inbox.title })).toBeTruthy();
    // A walk discussion: « Hugo : on se gare où ? ».
    expect(screen.getByText('Hugo : on se gare où ?')).toBeTruthy();
    expect(screen.getByText(otherUser.displayName)).toBeTruthy();
    // A care conversation is a house avatar, not a « Garde » tag; a screen reader still hears it.
    expect(screen.getByText('Promenade avec Hugo Bernard')).toBeTruthy();
    expect(screen.queryByText(enumLabel('ConversationKind', 'Care'))).toBeNull();
    expect(
      screen.getByRole('button', {
        name: new RegExp(`^Promenade avec Hugo Bernard, ${enumLabel('ConversationKind', 'Care')}`),
      }),
    ).toBeTruthy();
    expect(screen.getByText(t.inbox.lastMessageUnavailable)).toBeTruthy();
    // Unread counts on the right.
    expect(screen.getByLabelText(plural(t.inbox.unread, 2))).toBeTruthy();
    expect(screen.getByLabelText(plural(t.inbox.unread, 1))).toBeTruthy();
  });

  it.each([
    ['Walks', 'Tour du lac', [otherUser.displayName, 'Promenade avec Hugo Bernard']],
    ['Direct', otherUser.displayName, ['Tour du lac', 'Promenade avec Hugo Bernard']],
    ['Care', 'Promenade avec Hugo Bernard', ['Tour du lac', otherUser.displayName]],
  ] as const)('narrows the list with the %s chip', async (filter, shown, hidden) => {
    const { calls } = await openInbox(inboxRoutes());
    await screen.findByText('Tour du lac');
    expect(filterChip('All').props.accessibilityState.selected).toBe(true);

    await fireEvent.press(filterChip(filter));

    await waitFor(() => expect(screen.queryByText(hidden[0])).toBeNull());
    expect(await screen.findByText(shown)).toBeTruthy();
    expect(screen.queryByText(hidden[0])).toBeNull();
    expect(screen.queryByText(hidden[1])).toBeNull();
    expect(filterChip(filter).props.accessibilityState.selected).toBe(true);
    expect(filterChip('All').props.accessibilityState.selected).toBe(false);
    expect(
      calls.some((c) => c.path.startsWith('/api/v1/me/conversations?') && filterOf(c) === filter),
    ).toBe(true);
  });

  it('labels the four chips « Toutes », « Balades », « Privées », « Gardes »', async () => {
    await openInbox(inboxRoutes());
    await screen.findByText('Tour du lac');
    for (const label of ['Toutes', 'Balades', 'Privées', 'Gardes']) {
      expect(screen.getByRole('radio', { name: label })).toBeTruthy();
    }
  });

  it('says what the empty list of a filter is for', async () => {
    await openInbox(
      inboxRoutes({ 'GET /api/v1/me/conversations': () => ok({ items: [], next: null }) }),
    );
    expect(await screen.findByText(t.inbox.emptyAllTitle)).toBeTruthy();
    await fireEvent.press(filterChip('Care'));
    expect(await screen.findByText(t.inbox.emptyCareTitle)).toBeTruthy();
  });

  it('opens a walk discussion on the walk screen and any other conversation on its own', async () => {
    await openInbox({
      ...inboxRoutes(),
      [`GET /api/v1/walks/${walkId}`]: () => ok(walkDetail({ isOrganizer: true })),
      [`GET /api/v1/walks/${walkId}/messages`]: () => ok({ items: [], hasMore: false }),
    });
    await fireEvent.press(await screen.findByRole('button', { name: /^Tour du lac/ }));
    await waitFor(() => expect(screen).toHavePathname(`/walks/${walkId}/messages`));
  });

  it('opens a private conversation on the conversation screen', async () => {
    await openInbox(inboxRoutes());
    await fireEvent.press(
      await screen.findByRole('button', { name: new RegExp(`^${otherUser.displayName}`) }),
    );
    await waitFor(() => expect(screen).toHavePathname(`/conversations/${directId}`));
  });
});

const hugo = 'Hugo Bernard';
const myName = 'Léa Martin';
const inSeconds = (seconds: number) => new Date(Date.now() + seconds * 1000);
const myWalk = (
  id: string,
  title: string,
  startsAt: Date,
  overrides: Record<string, unknown> = {},
) => ({
  id,
  title,
  startsAt: startsAt.toISOString(),
  durationMinutes: 90,
  location: { latitude: 46.2, longitude: 6.1 },
  locationLabel: 'Parc',
  maxDogs: 8,
  acceptedDogsCount: 2,
  allowedSizes: ['Small'],
  leashRule: 'LeashRequired',
  access: 'Public',
  status: 'Scheduled',
  organizer: null,
  isProfessional: false,
  organization: null,
  repeatsWeekly: false,
  hasBlockedParticipant: false,
  myRegistrations: [{ id: 'r1', dogId: null, status: 'Accepted' }],
  ...overrides,
});
const roleOf = (call: MockRequest) => /role=(\w+)/.exec(call.path)?.[1];

/** My upcoming walks: the ones I organise, then the ones I joined. */
function walksRoutes(organized: unknown[], joined: unknown[]): Record<string, MockHandler> {
  return {
    'GET /api/v1/me/walks': (call) => ok(roleOf(call) === 'Organizer' ? organized : joined),
  };
}

describe('the mock-up of the Discussions tab (issue 88)', () => {
  const day = 24 * 3600;

  it('says under the title how many conversations hold unread messages, in words', async () => {
    await openInbox(inboxRoutes());
    await screen.findByText('Tour du lac');
    // The walk (2 unread) and the private conversation (1): two conversations to sniff.
    expect(screen.getByText('Deux discussions à renifler.')).toBeTruthy();
  });

  it('says nothing is new when every conversation is read', async () => {
    await openInbox(
      inboxRoutes({
        'GET /api/v1/me/conversations': () =>
          ok({ items: [{ ...walkConversation, unreadCount: 0 }], next: null }),
      }),
    );
    expect(await screen.findByText(t.inbox.captionNone)).toBeTruthy();
  });

  it('writes « Toi : » for my own last message, the first name for someone else, nothing in a private chat', async () => {
    const own: ConversationSummary = {
      ...walkConversation,
      id: 'c0c0c0c0-0000-4000-8000-0000000000e1',
      title: 'Balade du dimanche',
      lastMessage: {
        text: 'Bien sûr, on fera les présentations',
        authorName: myName,
        createdAt: minutesAgo(9),
      },
    };
    const ownDirect: ConversationSummary = {
      ...directConversation,
      id: 'c0c0c0c0-0000-4000-8000-0000000000e2',
      title: 'Léonie Muller',
      lastMessage: { text: 'Filou aussi', authorName: myName, createdAt: minutesAgo(40) },
    };
    await openInbox(
      inboxRoutes({
        'GET /api/v1/me/conversations': () =>
          ok({
            items: [
              {
                ...walkConversation,
                lastMessage: { ...walkConversation.lastMessage!, authorName: hugo },
              },
              own,
              ownDirect,
              directConversation,
            ],
            next: null,
          }),
      }),
    );
    await screen.findByText('Tour du lac');
    // Someone else in a walk: the first name only.
    expect(screen.getByText('Hugo : on se gare où ?')).toBeTruthy();
    expect(screen.queryByText(new RegExp(`^${hugo} :`))).toBeNull();
    // Mine, in a walk and in a private conversation.
    expect(screen.getByText('Toi : Bien sûr, on fera les présentations')).toBeTruthy();
    expect(screen.getByText('Toi : Filou aussi')).toBeTruthy();
    // Someone else in a private conversation: no prefix, the title already names them.
    expect(screen.getByText('À samedi !')).toBeTruthy();
  });

  it('draws a care conversation with a house avatar and no « Garde » tag, and a walk one with a filled paw', async () => {
    await openInbox(inboxRoutes());
    await screen.findByText('Tour du lac');
    // Each glyph is drawn once in its chip and once in its row, at the avatar's 22.
    const sizes = (name: string) =>
      screen
        .getAllByTestId(`glyph-${name}`, { includeHiddenElements: true })
        .map((node) => node.props.width);
    expect(sizes('houseMark')).toEqual([lightTheme.iconSizes.md, lightTheme.conversationRow.glyph]);
    expect(sizes('pawMark')).toEqual([lightTheme.iconSizes.md, lightTheme.conversationRow.glyph]);
    expect(screen.queryByText(enumLabel('ConversationKind', 'Care'))).toBeNull();
  });

  it('puts an icon before « Balades », « Privées » and « Gardes », none before « Toutes »', async () => {
    await openInbox(inboxRoutes());
    await screen.findByText('Tour du lac');
    const icons = (filter: 'All' | 'Walks' | 'Direct' | 'Care') =>
      within(filterChip(filter)).queryAllByTestId(/^glyph-/, { includeHiddenElements: true });
    expect(icons('All')).toHaveLength(0);
    expect(icons('Walks')[0]!.props.testID).toBe('glyph-pawMark');
    expect(icons('Direct')[0]!.props.testID).toBe('glyph-personMark');
    expect(icons('Care')[0]!.props.testID).toBe('glyph-houseMark');
  });

  describe('« Ta prochaine balade »', () => {
    it('shows the nearest walk I am accepted on, and opens its discussion', async () => {
      const soon = myWalk(
        'b1b1b1b1-0000-4000-8000-000000000001',
        'Petit tour du soir',
        inSeconds(2 * day),
      );
      const later = myWalk(
        'b2b2b2b2-0000-4000-8000-000000000002',
        'Balade du dimanche',
        inSeconds(5 * day),
      );
      await openInbox({
        ...inboxRoutes(),
        ...walksRoutes([], [later, soon]),
        [`GET /api/v1/walks/${soon.id}`]: () => ok(walkDetail({ isOrganizer: false })),
        [`GET /api/v1/walks/${soon.id}/messages`]: () => ok({ items: [], hasMore: false }),
      });
      const card = await screen.findByTestId('next-walk-card');
      expect(within(card).getByText(t.inbox.nextWalk)).toBeTruthy();
      expect(within(card).getByText('Petit tour du soir')).toBeTruthy();
      expect(
        within(card).getByText(t.inbox.nextWalkOpen, { includeHiddenElements: true }),
      ).toBeTruthy();
      expect(within(card).queryByText('Balade du dimanche')).toBeNull();

      await fireEvent.press(card);
      await waitFor(() => expect(screen).toHavePathname(`/walks/${soon.id}/messages`));
    });

    it('is the first block of the list, above the friend requests', async () => {
      const walk = myWalk(
        'b1b1b1b1-0000-4000-8000-000000000001',
        'Petit tour du soir',
        inSeconds(day),
      );
      await openInbox({ ...inboxRoutes({}, [nadiaRequest]), ...walksRoutes([walk], []) });
      await screen.findByTestId('next-walk-card');
      await screen.findByText(t.inbox.requestsTitle);
      const order = screen
        .getAllByText(new RegExp(`^(${t.inbox.requestsTitle}|${t.inbox.nextWalk})$`))
        .map((node) => node.props.children);
      expect(order).toEqual([t.inbox.nextWalk, t.inbox.requestsTitle]);
    });

    it('is hidden without an upcoming walk: none, only pending, cancelled or already started', async () => {
      await openInbox({
        ...inboxRoutes(),
        ...walksRoutes(
          [
            myWalk('b3b3b3b3-0000-4000-8000-000000000003', 'Annulée', inSeconds(day), {
              status: 'Cancelled',
            }),
          ],
          [
            myWalk('b4b4b4b4-0000-4000-8000-000000000004', 'En attente', inSeconds(day), {
              myRegistrations: [{ id: 'r2', dogId: null, status: 'Pending' }],
            }),
            myWalk('b5b5b5b5-0000-4000-8000-000000000005', 'Déjà commencée', inSeconds(-600)),
          ],
        ),
      });
      await screen.findByText('Tour du lac');
      await waitFor(() => expect(screen.queryByTestId('next-walk-card')).toBeNull());
    });

    it('shows on « Balades » and stays out of the private and care lists', async () => {
      const walk = myWalk(
        'b1b1b1b1-0000-4000-8000-000000000001',
        'Petit tour du soir',
        inSeconds(day),
      );
      await openInbox({ ...inboxRoutes(), ...walksRoutes([walk], []) });
      await screen.findByTestId('next-walk-card');
      await fireEvent.press(filterChip('Walks'));
      expect(await screen.findByTestId('next-walk-card')).toBeTruthy();
      await fireEvent.press(filterChip('Direct'));
      await waitFor(() => expect(screen.queryByTestId('next-walk-card')).toBeNull());
      await fireEvent.press(filterChip('Care'));
      await screen.findByText('Promenade avec Hugo Bernard');
      expect(screen.queryByTestId('next-walk-card')).toBeNull();
    });
  });
});

describe('charter 6.5: the Discussions tab', () => {
  const style = (node: { props: { style?: unknown } }) =>
    StyleSheet.flatten(node.props.style as StyleProp<TextStyle>) as TextStyle;

  it('has its title in the display role', async () => {
    await openInbox(inboxRoutes());
    await screen.findByText('Tour du lac');
    expect(style(screen.getByRole('header', { name: t.inbox.title })).fontSize).toBe(
      lightTheme.typography.display.fontSize,
    );
  });

  it('draws the conversations as one grouped card of rows, with one hairline between two rows', async () => {
    await openInbox(inboxRoutes());
    await screen.findByText('Tour du lac');
    expect(screen.getAllByTestId('list-row-separator')).toHaveLength(2);
    const rows = screen.getAllByRole('button', { name: /Tour du lac|Hugo|Promenade/ });
    for (const row of rows) {
      expect(style(row).minHeight).toBe(lightTheme.rowHeights.lg);
    }
  });

  it('marks an unread conversation in fawn with a count, and in text weight, not by colour alone', async () => {
    await openInbox(inboxRoutes());
    await screen.findByText('Tour du lac');
    const unreadLabel = plural(t.inbox.unread, 2);
    expect(screen.getByLabelText(unreadLabel)).toBeTruthy();
    expect(style(screen.getByText('2')).color).toBe(lightColors.onPrimary);
    // The row says it too, to a screen reader.
    expect(screen.getByRole('button', { name: new RegExp(unreadLabel) })).toBeTruthy();
    // Unread: the preview is read in text and in the strong caption; read: muted, regular.
    expect(style(screen.getByText('Hugo : on se gare où ?'))).toMatchObject({
      color: lightColors.text,
      fontWeight: lightTheme.typography.captionStrong.fontWeight,
    });
    expect(style(screen.getByText(t.inbox.lastMessageUnavailable))).toMatchObject({
      color: lightColors.textMuted,
      fontWeight: lightTheme.typography.caption.fontWeight,
    });
    // A read conversation has no count.
    expect(screen.queryByLabelText(plural(t.inbox.unread, 0))).toBeNull();
  });

  it('puts the friend requests at the top of the list, above the conversations', async () => {
    await openInbox(inboxRoutes({}, [nadiaRequest]));
    await screen.findByText(t.inbox.requestsTitle);
    await screen.findByText('Tour du lac');
    // Host nodes come back in tree order.
    const order = screen
      .getAllByText(new RegExp(`^(${t.inbox.requestsTitle}|Tour du lac)$`))
      .map((node) => node.props.children);
    expect(order).toEqual([t.inbox.requestsTitle, 'Tour du lac']);
  });

  it('docks nothing on the inbox tab: the tab bar stays the only bar', async () => {
    await openInbox(inboxRoutes());
    await screen.findByText('Tour du lac');
    expect(screen.queryByTestId('screen-footer')).toBeNull();
  });
});

describe('the « Demandes » section', () => {
  it('lists the friend requests I received, with their message', async () => {
    await openInbox(inboxRoutes({}, [nadiaRequest]));
    expect(await screen.findByText(t.inbox.requestsTitle)).toBeTruthy();
    // The name, the message and the buttons, as in « Mes amis »: no caption (ADR 0077).
    expect(screen.queryByText(/souhaite t’écrire/)).toBeNull();
    expect(screen.getByText(nadiaRequest.message!)).toBeTruthy();
    expect(
      screen.getByRole('button', { name: format(t.friends.acceptA11y, { name: 'Nadia K.' }) }),
    ).toBeTruthy();
    expect(
      screen.getByRole('button', { name: format(t.friends.ignoreA11y, { name: 'Nadia K.' }) }),
    ).toBeTruthy();
  });

  it('reports the message of a request, which opens the report of that request', async () => {
    await openInbox(inboxRoutes({}, [nadiaRequest]));
    await screen.findByText(t.inbox.requestsTitle);

    await fireEvent.press(
      screen.getByRole('button', { name: format(t.friends.reportA11y, { name: 'Nadia K.' }) }),
    );

    await waitFor(() => expect(screen).toHavePathname('/report'));
    expect(screen).toHaveSearchParams({
      kind: 'friendRequest',
      id: nadiaRequest.id,
      name: 'Nadia K.',
    });
  });

  it('is absent when there is no request', async () => {
    await openInbox(inboxRoutes());
    await screen.findByText('Tour du lac');
    expect(screen.queryByText(t.inbox.requestsTitle)).toBeNull();
  });

  it('stays on the tab once accepted, and opens the conversation with « Écrire » in the toast', async () => {
    const nadiaConversation: ConversationSummary = {
      ...directConversation,
      id: 'c0c0c0c0-0000-4000-8000-0000000000a1',
      title: 'Nadia K.',
      avatars: [nadia],
      lastMessage: {
        text: nadiaRequest.message!,
        authorName: 'Nadia K.',
        createdAt: new Date().toISOString(),
      },
    };
    let accepted = false;
    const { calls } = await openInbox({
      ...inboxRoutes(),
      'GET /api/v1/me/friend-requests': () =>
        ok({ items: accepted ? [] : [nadiaRequest], next: null }),
      [`POST /api/v1/friend-requests/${nadiaRequest.id}/accept`]: () => {
        accepted = true;
        return ok({ friendshipId: nadiaRequest.id, state: 'Friend' });
      },
      'GET /api/v1/me/conversations': (call) =>
        ok({
          items:
            accepted && filterOf(call) === 'Direct'
              ? [nadiaConversation, directConversation]
              : byFilter[filterOf(call)],
          next: null,
        }),
    });
    await fireEvent.press(
      await screen.findByRole('button', {
        name: format(t.friends.acceptA11y, { name: 'Nadia K.' }),
      }),
    );

    expect(await screen.findByText(t.toast.friendAccepted)).toBeTruthy();
    expect(calls.some((c) => c.method === 'POST' && c.path.endsWith('/accept'))).toBe(true);
    await waitFor(() => expect(screen.queryByText(t.inbox.requestsTitle)).toBeNull());
    expect(screen).toHavePathname('/inbox');

    await fireEvent.press(screen.getByRole('button', { name: t.conversation.write }));
    await waitFor(() => expect(screen).toHavePathname(`/conversations/${nadiaConversation.id}`));
    expect(screen.queryByText(t.toast.friendAccepted)).toBeNull();
  });

  it('ignores a request silently: it leaves the list, nothing opens', async () => {
    let ignored = false;
    const { calls } = await openInbox({
      ...inboxRoutes(),
      'GET /api/v1/me/friend-requests': () =>
        ok({ items: ignored ? [] : [nadiaRequest], next: null }),
      [`POST /api/v1/friend-requests/${nadiaRequest.id}/ignore`]: () => {
        ignored = true;
        return noContent();
      },
    });
    await fireEvent.press(
      await screen.findByRole('button', {
        name: format(t.friends.ignoreA11y, { name: 'Nadia K.' }),
      }),
    );
    await waitFor(() => expect(screen.queryByText(nadiaRequest.message!)).toBeNull());
    expect(screen).toHavePathname('/inbox');
    expect(calls.some((c) => c.method === 'POST' && c.path.endsWith('/ignore'))).toBe(true);
  });
});

describe('unread badge and read marker', () => {
  // The Discussions tab reads its unread count, then its place in the bar.
  const unreadLabel = (count: number) =>
    format(t.tabs.position, {
      label: plural(t.tabs.inboxUnreadA11y, count),
      index: 3,
      count: 4,
    });

  it('shows the unread total on the Discussions tab', async () => {
    await openInbox(inboxRoutes());
    expect(await screen.findByLabelText(unreadLabel(3))).toBeTruthy();
  });

  it('marks a conversation as read when it is opened, and updates the badge', async () => {
    let read = false;
    const { calls } = await openInbox({
      ...inboxRoutes(),
      'GET /api/v1/me/conversations/unread-count': () =>
        ok(
          read ? { total: 2, walks: 2, direct: 0, care: 0 } : { ...counts(3), walks: 2, direct: 1 },
        ),
      [`GET /api/v1/conversations/${directId}`]: () =>
        ok({ ...directConversation, members: [otherUser], canSend: true }),
      [`GET /api/v1/conversations/${directId}/messages`]: () => ok({ items: [], hasMore: false }),
      [`POST /api/v1/conversations/${directId}/read`]: () => {
        read = true;
        return noContent();
      },
    });
    expect(await screen.findByLabelText(unreadLabel(3))).toBeTruthy();

    await fireEvent.press(
      await screen.findByRole('button', { name: new RegExp(`^${otherUser.displayName}`) }),
    );
    await waitFor(() =>
      expect(calls.some((c) => c.method === 'POST' && c.path.endsWith(`${directId}/read`))).toBe(
        true,
      ),
    );
    await screen.findByText(t.conversation.emptyTitle);
    // Back on the tab bar: the badge counts one message less.
    await act(() => router.back());
    expect(await screen.findByLabelText(unreadLabel(2))).toBeTruthy();
  });

  it('hides the badge when nothing is unread', async () => {
    await openInbox(
      inboxRoutes({
        'GET /api/v1/me/conversations/unread-count': () => ok(counts(0)),
      }),
    );
    await screen.findByText('Tour du lac');
    expect(screen.queryByLabelText(unreadLabel(0))).toBeNull();
  });
});

describe('unread helpers', () => {
  it('caps the tab badge at 99+ and hides it at zero', () => {
    expect(tabBadge(undefined)).toBeUndefined();
    expect(tabBadge(counts(0))).toBeUndefined();
    expect(tabBadge(counts(7))).toBe(7);
    expect(tabBadge(counts(BADGE_MAX + 1))).toBe('99+');
  });

  it('drops the read messages from the total and from their kind, never below zero', () => {
    const value = { total: 6, walks: 3, direct: 2, care: 1 };
    expect(withoutUnread(value, 'Direct', 2)).toEqual({ total: 4, walks: 3, direct: 0, care: 1 });
    expect(withoutUnread(value, 'Care', 5)).toEqual({ total: 1, walks: 3, direct: 2, care: 0 });
  });

  it('clears the unread count of one row of a page', () => {
    const page = pageWithRead(
      { items: [walkConversation, directConversation], next: null },
      walkId,
    );
    expect(page.items.map((item) => item.unreadCount)).toEqual([0, 1]);
  });

  it('previews the last message', () => {
    expect(lastMessagePreview(walkConversation)).toBe('Hugo\u00A0: on se gare où ?');
    expect(lastMessagePreview(careConversation)).toBe(t.inbox.lastMessageUnavailable);
    expect(lastMessagePreview({ ...directConversation, lastMessage: null })).toBe(
      t.inbox.noMessage,
    );
  });
});
