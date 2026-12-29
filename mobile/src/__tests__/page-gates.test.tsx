import { act, renderRouter, screen, waitFor } from 'expo-router/testing-library';

import type { AdminReport, Conversation } from '@/api/types';
import { sessionStore } from '@/auth/sessionStore';
import { t } from '@/strings';
import {
  adminChangeRequestDetail,
  adminOrganizationDetail,
  authResponse,
  careFixture,
  careId,
  careRequestFixture,
  careRequestId,
  organizationDetail,
  orgId,
  otherUser,
  publicUser,
  souvenir,
  souvenirId,
  testUser,
  walkDetail,
} from '@/test/fixtures';
import { mockApi, ok, problemResponse, type MockHandler } from '@/test/mockApi';
import { comeBackAfter, readableUntilFail } from '@/test/reread';

/**
 * The pages on which something is written or chosen in place, and the messages of a thread: when
 * the error replaces their content (`isLoadingError || isRefusedForGood(query)`). What each keeps
 * under a read that fails is tested next to the screen.
 */

const APP_DIR = './src/app';
const conversationId = 'c0c0c0c0-0000-4000-8000-0000000000d1';
const reportId = 'a0a0a0a0-0000-4000-8000-000000000001';
const walk = walkDetail({ isOrganizer: true, organizer: { ...otherUser, id: testUser.id } });

const conversation: Conversation = {
  id: conversationId,
  kind: 'Direct',
  title: otherUser.displayName,
  avatars: [otherUser],
  lastMessage: null,
  unreadCount: 0,
  walkId: null,
  careRequestId: null,
  members: [otherUser],
  canSend: true,
};
const report: AdminReport = {
  id: reportId,
  type: 'HumanBehavior',
  facts: 'Il a crié sur mon chien au parc.',
  status: 'Open',
  adminNote: null,
  createdAt: '2026-11-20T10:00:00Z',
  reporter: otherUser,
  targetUser: null,
  targetDog: null,
  walk: null,
  contentKind: null,
  contentId: null,
  contentSnapshot: null,
  content: null,
};
const messages = {
  hasMore: false,
  items: [
    {
      id: 'm1',
      text: 'On se gare où ?',
      createdAt: '2026-11-20T10:00:00Z',
      author: otherUser,
      isMine: false,
      removed: false,
      hidden: false,
    },
  ],
};

const changeRequest = adminChangeRequestDetail();

const walkPath = `/api/v1/walks/${walk.id}`;
const conversationPath = `/api/v1/conversations/${conversationId}`;

interface Page {
  url: string;
  /** What the gate reads, and what it answers. */
  path: string;
  body: unknown;
  /** A text of the content, which the error replaces. */
  shown: string;
  /** The other reads of the page. */
  others?: Record<string, MockHandler>;
}

const pages: [string, Page][] = [
  ['a walk', { url: `/walks/${walk.id}`, path: walkPath, body: walk, shown: walk.description }],
  [
    'the discussion of a walk',
    {
      url: `/walks/${walk.id}/messages`,
      path: walkPath,
      body: walk,
      shown: 'On se gare où ?',
      others: { [`GET ${walkPath}/messages`]: () => ok(messages) },
    },
  ],
  [
    'the messages of a walk',
    {
      url: `/walks/${walk.id}/messages`,
      path: `${walkPath}/messages`,
      body: messages,
      shown: 'On se gare où ?',
      others: { [`GET ${walkPath}`]: () => ok(walk) },
    },
  ],
  [
    'a conversation',
    {
      url: `/conversations/${conversationId}`,
      path: conversationPath,
      body: conversation,
      shown: 'On se gare où ?',
      others: { [`GET ${conversationPath}/messages`]: () => ok(messages) },
    },
  ],
  [
    'a profile',
    {
      url: `/users/${otherUser.id}`,
      path: `/api/v1/users/${otherUser.id}`,
      body: publicUser({ bio: 'Deux chiens et un vélo.' }),
      shown: 'Deux chiens et un vélo.',
    },
  ],
  [
    'a souvenir',
    {
      url: `/souvenirs/${souvenirId}`,
      path: `/api/v1/souvenirs/${souvenirId}`,
      body: souvenir(),
      shown: souvenir().text,
      others: {
        [`GET /api/v1/souvenirs/${souvenirId}/comments`]: () => ok({ items: [], next: null }),
      },
    },
  ],
  [
    'a care request',
    {
      url: `/care-requests/${careRequestId}`,
      path: `/api/v1/care-requests/${careRequestId}`,
      body: careRequestFixture({ note: 'Il a peur des vélos.' }),
      shown: 'Il a peur des vélos.',
    },
  ],
  [
    'a care',
    {
      url: `/cares/${careId}`,
      path: `/api/v1/cares/${careId}`,
      body: careFixture(),
      shown: t.care.seeRequest,
    },
  ],
  [
    'an organisation',
    {
      url: `/organizations/${orgId}`,
      path: `/api/v1/organizations/${orgId}`,
      body: organizationDetail(),
      shown: 'Club canin du lac',
    },
  ],
  [
    'a report',
    {
      url: `/admin/reports/${reportId}`,
      path: `/api/v1/admin/reports/${reportId}`,
      body: report,
      shown: report.facts,
    },
  ],
  [
    'an organisation to decide on',
    {
      url: `/admin/organizations/${orgId}`,
      path: `/api/v1/admin/organizations/${orgId}`,
      body: adminOrganizationDetail({ description: 'Quarante bénévoles.' }),
      shown: 'Quarante bénévoles.',
    },
  ],
  [
    'a change request to decide on',
    {
      url: `/admin/organization-change-requests/${changeRequest.id}`,
      path: `/api/v1/admin/organization-change-requests/${changeRequest.id}`,
      body: changeRequest,
      shown: changeRequest.requestedName,
    },
  ],
];

async function open({ url, path, others }: Page, handler: MockHandler) {
  mockApi({
    'GET /api/v1/me': () => ok({ ...testUser, isAdmin: true }),
    'GET /api/v1/me/dogs': () => ok([]),
    'GET /api/v1/me/blocks': () => ok([]),
    ...others,
    [`GET ${path}`]: handler,
  });
  await sessionStore.set(authResponse({ user: { isAdmin: true } }));
  await renderRouter(APP_DIR, { initialUrl: url });
}

afterEach(async () => {
  await act(() => sessionStore.clear());
});

describe.each(pages)('%s', (_, page) => {
  it('shows the error and « Réessayer » when the first read fails for a passing reason', async () => {
    await open(page, () => problemResponse(429, 'rate_limit.exceeded'));

    expect(await screen.findByText(t.errors.tooManyRequests)).toBeTruthy();
    expect(screen.getByRole('button', { name: t.common.retry })).toBeTruthy();
    expect(screen.queryByText(page.shown)).toBeNull();
  });

  it('stays hidden once refused for good, until a read succeeds', async () => {
    const read = readableUntilFail(() => page.body);
    await open(page, read.handler);
    expect(await screen.findByText(page.shown)).toBeTruthy();

    read.fail(404, 'not_found');
    await comeBackAfter(2);
    await read.refused();
    expect(screen.queryByText(page.shown)).toBeNull();

    // A read that fails for a passing reason says nothing about access.
    read.fail();
    await comeBackAfter(2);
    await read.refused();
    expect(screen.queryByText(page.shown)).toBeNull();

    read.recover();
    await comeBackAfter(2);
    await waitFor(() => expect(screen.getByText(page.shown)).toBeTruthy());

    // Readable again: the refusal of before no longer counts.
    read.fail();
    await comeBackAfter(2);
    await read.refused();
    expect(screen.getByText(page.shown)).toBeTruthy();
  });
});
