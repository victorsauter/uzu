import { act, fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';
import { Alert, StyleSheet } from 'react-native';

import type { FriendRequest } from '@/api/types';
import { sessionStore } from '@/auth/sessionStore';
import { enumLabel, format, t } from '@/strings';
import {
  authResponse,
  careReviewFixture,
  dogMember,
  dogWith,
  membership,
  myMembership,
  organizationDetail,
  orgId,
  otherDog,
  otherUser,
  participant,
  publicUser,
  testDog,
  testUser,
  walkDetail,
} from '@/test/fixtures';
import { setFontScale } from '@/test/fontScale';
import { chooseFromMenu } from '@/test/menu';
import { mockApi, ok, problemResponse, type MockHandler } from '@/test/mockApi';
import { controlHeights, LARGE_TEXT_SCALE, lightColors } from '@/theme';

const APP_DIR = './src/app';
const requestsPath = '/api/v1/me/friend-requests';
const userPath = `/api/v1/users/${otherUser.id}`;
const dogPath = `/api/v1/dogs/${testDog.id}`;
const orgPath = `/api/v1/organizations/${orgId}`;
const page = (items: unknown[]) => ok({ items, next: null });
// A 4xx: the query client retries a 5xx first.
const failure = () => problemResponse(429, 'rate_limit.exceeded');

const received: FriendRequest = {
  id: 'r1',
  direction: 'Received',
  user: otherUser,
  message: null,
  createdAt: '2026-11-20T10:00:00Z',
};

const friendsRoutes: Record<string, MockHandler> = {
  [`GET ${requestsPath}`]: () => page([]),
  'GET /api/v1/me/friend-suggestions': () => ok([]),
  'GET /api/v1/me/friends': () => page([]),
  [`GET /api/v1/users/${testUser.id}`]: () => ok(publicUser({ id: testUser.id })),
};
const inboxRoutes: Record<string, MockHandler> = {
  'GET /api/v1/me/conversations': () => page([]),
  'GET /api/v1/me/conversations/unread-count': () => ok({ total: 0, walks: 0, direct: 0, care: 0 }),
  [`GET ${requestsPath}`]: () => page([]),
};
const profileRoutes: Record<string, MockHandler> = {
  [`GET ${userPath}`]: () => ok(publicUser()),
  'GET /api/v1/me/blocks': () => ok([]),
};
const membersRoutes: Record<string, MockHandler> = {
  [`GET ${orgPath}`]: () => ok(organizationDetail({ myMembership: myMembership('Owner') })),
  [`GET ${orgPath}/memberships`]: () =>
    ok({
      members: [
        membership({ id: 'edu', role: 'Educator', user: { ...otherUser, displayName: 'Inès' } }),
      ],
      requests: [membership({ id: 'req', status: 'Pending' })],
    }),
};

async function open(url: string, routes: Record<string, MockHandler>) {
  const mocked = mockApi(routes);
  await sessionStore.set(authResponse());
  await renderRouter(APP_DIR, { initialUrl: url });
  return mocked;
}

/** The message is in a `Banner` of the danger or warning tone, not a bare red text. */
function expectBanner(message: string) {
  let node = screen.getByText(message).parent;
  while (node && node.props.accessibilityRole !== 'alert') node = node.parent;
  expect(node).not.toBeNull();
}

/** `first` is drawn before `second` in the page. */
function expectAbove(first: string, second: string) {
  const texts = screen.getAllByText(/./).map((node) => node.props.children as unknown);
  expect(texts.indexOf(first)).toBeGreaterThan(-1);
  expect(texts.indexOf(second)).toBeGreaterThan(texts.indexOf(first));
}

/** Presses the button `label` of the last system confirmation. */
async function confirm(alert: jest.SpyInstance, label: string) {
  await waitFor(() => expect(alert).toHaveBeenCalled());
  const buttons = alert.mock.calls.at(-1)![2] as { text: string; onPress?: () => void }[];
  await act(async () => buttons.find((button) => button.text === label)!.onPress?.());
}

afterEach(async () => {
  jest.restoreAllMocks();
  await act(() => sessionStore.clear());
});

describe('friend lists that cannot be read', () => {
  it.each([
    ['received', t.friends.receivedFailed],
    ['sent', t.friends.sentFailed],
    ['suggestions', t.friends.suggestionsFailed],
  ] as const)('says so in place of the %s section, and reads it again', async (list, message) => {
    let broken = true;
    await open('/friends', {
      ...friendsRoutes,
      [`GET ${requestsPath}`]: ({ path }) => {
        const isSent = path.includes('direction=Sent');
        return broken && list === (isSent ? 'sent' : 'received') ? failure() : page([]);
      },
      'GET /api/v1/me/friend-suggestions': () =>
        broken && list === 'suggestions' ? failure() : ok([]),
    });
    await screen.findByText(message);
    expectBanner(message);

    broken = false;
    await fireEvent.press(screen.getByRole('button', { name: t.common.retry }));
    await waitFor(() => expect(screen.queryByText(message)).toBeNull());
  });

  it('says so in the inbox, and the request shows once it is read', async () => {
    let broken = true;
    await open('/inbox', {
      ...inboxRoutes,
      [`GET ${requestsPath}`]: () => (broken ? failure() : page([received])),
    });
    await screen.findByText(t.friends.receivedFailed);
    expectBanner(t.friends.receivedFailed);

    broken = false;
    await fireEvent.press(screen.getByRole('button', { name: t.common.retry }));
    expect(await screen.findByText(t.inbox.requestsTitle)).toBeTruthy();
    expect(screen.queryByText(t.friends.receivedFailed)).toBeNull();
  });
});

describe('the refusal of a menu or row action', () => {
  const accept = format(t.friends.acceptA11y, { name: otherUser.displayName });

  it('is a banner above the lists of « Mes amis »', async () => {
    await open('/friends', {
      ...friendsRoutes,
      [`GET ${requestsPath}`]: () => page([received]),
      'POST /api/v1/friend-requests/r1/accept': () => problemResponse(409, 'friend.pending_limit'),
    });
    await fireEvent.press((await screen.findAllByRole('button', { name: accept }))[0]!);
    await screen.findByText(t.errors['friend.pending_limit']);
    expectBanner(t.errors['friend.pending_limit']);
    expectAbove(t.errors['friend.pending_limit'], t.friends.receivedTitle);
  });

  it('is a banner above the list of the inbox', async () => {
    await open('/inbox', {
      ...inboxRoutes,
      [`GET ${requestsPath}`]: () => page([received]),
      'POST /api/v1/friend-requests/r1/accept': () => problemResponse(409, 'friend.pending_limit'),
    });
    await fireEvent.press(await screen.findByRole('button', { name: accept }));
    await screen.findByText(t.errors['friend.pending_limit']);
    expectBanner(t.errors['friend.pending_limit']);
    expectAbove(t.errors['friend.pending_limit'], t.inbox.requestsTitle);
  });

  it('is a banner above the title of a walk', async () => {
    const walk = walkDetail({
      isOrganizer: true,
      access: 'Approval',
      pendingRegistrations: [participant(otherDog, 'reg-1')],
    });
    await open(`/walks/${walk.id}`, {
      [`GET /api/v1/walks/${walk.id}`]: () => ok(walk),
      [`POST /api/v1/walks/${walk.id}/registrations/reg-1/accept`]: () =>
        problemResponse(409, 'walk.full'),
    });
    await fireEvent.press(await screen.findByRole('button', { name: /^Accepter Pixel/ }));
    await screen.findByText(t.errors['walk.full']);
    expectBanner(t.errors['walk.full']);
    expectAbove(t.errors['walk.full'], t.walk.organizer);
  });

  it('is a banner above the members of an organisation', async () => {
    await open(`/organizations/${orgId}/members`, {
      ...membersRoutes,
      [`POST ${orgPath}/memberships/req/accept`]: () =>
        problemResponse(409, 'membership.duplicate'),
    });
    await fireEvent.press(
      await screen.findByRole('button', {
        name: format(t.organization.acceptA11y, { name: otherUser.displayName }),
      }),
    );
    await screen.findByText(t.errors['membership.duplicate']);
    expectBanner(t.errors['membership.duplicate']);
    expectAbove(t.errors['membership.duplicate'], t.organization.requests);
  });

  it('is a banner above the header of a profile', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    await open(`/users/${otherUser.id}`, {
      ...profileRoutes,
      'POST /api/v1/blocks': () => problemResponse(429, 'rate_limit.exceeded'),
    });
    await chooseFromMenu(
      format(t.profile.actionsA11y, { name: otherUser.displayName }),
      t.block.action,
    );
    await confirm(alert, t.block.confirm);
    await screen.findByText(t.errors['rate_limit.exceeded']);
    expectBanner(t.errors['rate_limit.exceeded']);
    expectAbove(t.errors['rate_limit.exceeded'], otherUser.displayName);
  });

  it('is a banner above the header of a dog', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    await open(`/dogs/${testDog.id}`, {
      [`GET ${dogPath}`]: () =>
        ok(dogWith([dogMember(otherUser, 'primary'), dogMember(testUser, 'carer')])),
      [`DELETE ${dogPath}/members/me`]: () => problemResponse(429, 'rate_limit.exceeded'),
    });
    await chooseFromMenu(
      format(t.dog.actionsA11y, { name: testDog.name }),
      format(t.dog.leave, { name: testDog.name }),
    );
    await confirm(alert, t.dog.leaveConfirmAction);
    await screen.findByText(t.errors['rate_limit.exceeded']);
    expectBanner(t.errors['rate_limit.exceeded']);
    expectAbove(t.errors['rate_limit.exceeded'], t.dog.size);
  });
});

it('marks leaving a dog as destructive in its menu', async () => {
  await open(`/dogs/${testDog.id}`, {
    [`GET ${dogPath}`]: () =>
      ok(dogWith([dogMember(otherUser, 'primary'), dogMember(testUser, 'carer')])),
  });
  await fireEvent.press(
    await screen.findByRole('button', { name: format(t.dog.actionsA11y, { name: testDog.name }) }),
  );
  const label = await screen.findByText(format(t.dog.leave, { name: testDog.name }));
  expect(StyleSheet.flatten(label.props.style).color).toBe(lightColors.danger);
});

describe('pull to refresh', () => {
  const reviewsPath = `${userPath}/reviews`;
  it.each<[string, string, string, Record<string, MockHandler>, string[]]>([
    [
      'my friends',
      '/friends',
      'friends',
      friendsRoutes,
      [requestsPath, '/api/v1/me/friend-suggestions', '/api/v1/me/friends'],
    ],
    [
      'the friends of a member',
      `/friends?userId=${otherUser.id}`,
      'friends-of',
      { [`GET ${userPath}`]: () => ok(publicUser()), [`GET ${userPath}/friends`]: () => page([]) },
      [`${userPath}/friends`],
    ],
    [
      'a profile',
      `/users/${otherUser.id}`,
      'public-profile',
      profileRoutes,
      [userPath, '/api/v1/me/blocks', `${userPath}/souvenirs`],
    ],
    [
      'a dog',
      `/dogs/${testDog.id}`,
      'dog-detail',
      { [`GET ${dogPath}`]: () => ok(testDog), [`GET ${dogPath}/buddies`]: () => ok([]) },
      [dogPath, `${dogPath}/buddies`, `${dogPath}/souvenirs`],
    ],
    [
      'the organisations',
      '/organizations',
      'organizations',
      { 'GET /api/v1/organizations': () => ok([]) },
      ['/api/v1/organizations'],
    ],
    [
      'the members of an organisation',
      `/organizations/${orgId}/members`,
      'members',
      membersRoutes,
      [orgPath, `${orgPath}/memberships`],
    ],
    [
      'the reviews of a person',
      `/reviews/${otherUser.id}`,
      'reviews',
      { [`GET ${reviewsPath}`]: () => page([careReviewFixture()]), ...profileRoutes },
      [reviewsPath, userPath],
    ],
    [
      'the blocked people',
      '/blocked',
      'blocked',
      { 'GET /api/v1/me/blocks': () => ok([]) },
      ['/api/v1/me/blocks'],
    ],
  ])('reads %s again', async (_name, url, testID, routes, paths) => {
    const { calls } = await open(url, routes);
    const reads = (path: string) =>
      calls.filter((call) => call.method === 'GET' && call.path.split('?')[0] === path).length;
    await screen.findByTestId(testID);
    await waitFor(() => paths.forEach((path) => expect(reads(path)).toBeGreaterThan(0)));
    await waitFor(() => expect(screen.queryByRole('progressbar')).toBeNull());
    const before = paths.map(reads);

    await act(() => screen.getByTestId(testID).props.refreshControl.props.onRefresh());

    paths.forEach((path, index) => expect(reads(path)).toBeGreaterThan(before[index]!));
    expect(screen.getByTestId(testID).props.refreshControl.props.refreshing).toBe(false);
  });
});

it.each([
  ['the members', `/organizations/${orgId}/members`, 'members-skeleton'],
  ['the reviews', `/reviews/${otherUser.id}`, 'reviews-skeleton'],
  ['an invitation', '/invitation/jeton', 'invitation-skeleton'],
])('draws a skeleton while %s load', async (_name, url, testID) => {
  const never = () => new Promise<Response>(() => {});
  await open(url, {
    [`GET ${orgPath}`]: never,
    [`GET ${orgPath}/memberships`]: never,
    [`GET ${userPath}/reviews`]: never,
    'GET /api/v1/dog-invitations/jeton': never,
  });
  expect(await screen.findByTestId(testID)).toBeTruthy();
  expect(screen.queryByText(t.common.loading)).toBeNull();
});

describe('what a screen reader hears', () => {
  it('the role of a member with their name', async () => {
    await open(`/organizations/${orgId}/members`, membersRoutes);
    expect(
      await screen.findByRole('button', {
        name: `${format(t.walk.organizerA11y, { name: 'Inès' })}, ${enumLabel('MembershipRole', 'Educator')}`,
      }),
    ).toBeTruthy();
  });

  it('that the Agenda is synchronised with the calendar', async () => {
    await open('/agenda', {
      'GET /api/v1/calendar-feed': () =>
        ok({ enabled: true, createdAt: '2026-11-20T10:00:00Z', url: null, webcalUrl: null }),
    });
    expect(
      await screen.findByRole('button', {
        name: `${t.agenda.addToCalendar}, ${t.agenda.calendarSynced}`,
      }),
    ).toBeTruthy();
  });
});

describe('the filter chips of the Agenda', () => {
  it('scroll in a row, and wrap with large text', async () => {
    await open('/agenda', {});
    expect((await screen.findByLabelText(t.agenda.segment)).props.horizontal).toBe(true);
    await screen.unmount();

    setFontScale(LARGE_TEXT_SCALE);
    await open('/agenda', {});
    const row = await screen.findByLabelText(t.agenda.segment);
    expect(row.props.horizontal).toBeUndefined();
    expect(StyleSheet.flatten(row.props.style).flexWrap).toBe('wrap');
  });
});

it('draws the buttons of a friend request at the row size, in both screens', async () => {
  const accept = format(t.friends.acceptA11y, { name: otherUser.displayName });
  const routes = {
    ...friendsRoutes,
    ...inboxRoutes,
    [`GET ${requestsPath}`]: ({ path }: { path: string }) =>
      page(path.includes('direction=Sent') ? [] : [received]),
  };
  for (const url of ['/friends', '/inbox']) {
    await open(url, routes);
    const button = await screen.findByRole('button', { name: accept });
    expect(StyleSheet.flatten(button.props.style).minHeight).toBe(controlHeights.sm);
    // The touch target stays 44.
    expect(button.props.hitSlop).toEqual({ top: 4, bottom: 4 });
    await screen.unmount();
  }
});

it('titles the friends of someone « Amis » until their name is read', async () => {
  await open(`/friends?userId=${otherUser.id}`, {
    [`GET ${userPath}/friends`]: () => page([]),
    [`GET ${userPath}`]: () => new Promise<Response>(() => {}),
  });
  await screen.findByText(t.friends.noFriendsOf);
  // The title is an option of the native header, not a text of the tree.
  const titled = (title: string) => screen.container.queryAll((node) => node.props.title === title);
  expect(titled(t.friends.titleOther)).toHaveLength(1);
  expect(titled(t.friends.title)).toHaveLength(0);
});
