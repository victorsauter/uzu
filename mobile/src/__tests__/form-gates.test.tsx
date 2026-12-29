import { router, type Href } from 'expo-router';
import { act, renderRouter, screen, waitFor } from 'expo-router/testing-library';

import { sessionStore } from '@/auth/sessionStore';
import { t } from '@/strings';
import {
  adminChangeRequestDetail,
  adminOrganizationDetail,
  authResponse,
  careInDays,
  careRequestFixture,
  careRequestId,
  dogSummary,
  organizationDetail,
  orgId,
  testDog,
  testUser,
  walkDetail,
} from '@/test/fixtures';
import { mockApi, ok, type MockHandler } from '@/test/mockApi';
import { comeBackAfter, readableUntilFail } from '@/test/reread';

/**
 * The forms about one thing, when that thing is refused for good (`isLoadingError ||
 * useRefusedAtOpening(query)`): the error at opening, the form once it is open. What each keeps
 * under a read that fails is tested next to the screen.
 */

const APP_DIR = './src/app';
const me = {
  id: testUser.id,
  displayName: testUser.displayName,
  photoUrl: null,
  photoThumbnailUrl: null,
  photoPlaceholder: null,
};
const changeRequest = adminChangeRequestDetail();
const walk = walkDetail({ isOrganizer: true, organizer: me, startsAt: careInDays(10) });

interface Form {
  /** The page the form is opened from: it reads the same thing. */
  from: string;
  url: string;
  /** What the gate reads, and what it answers. */
  path: string;
  body: unknown;
  /** The label of the docked button: the form is there. */
  submit: string;
  notFoundTitle: string;
}

const forms: [string, Form][] = [
  [
    'a walk',
    {
      from: `/walks/${walk.id}`,
      url: `/walks/${walk.id}/edit`,
      path: `/api/v1/walks/${walk.id}`,
      body: walk,
      submit: t.common.save,
      notFoundTitle: t.walk.notFoundTitle,
    },
  ],
  [
    'a dog',
    {
      from: `/dogs/${testDog.id}`,
      url: `/dogs/${testDog.id}/edit`,
      path: `/api/v1/dogs/${testDog.id}`,
      body: testDog,
      submit: t.common.save,
      notFoundTitle: t.dog.notFoundTitle,
    },
  ],
  [
    'a dog invitation',
    {
      from: `/dogs/${testDog.id}`,
      url: `/dogs/${testDog.id}/invite`,
      path: `/api/v1/dogs/${testDog.id}`,
      body: testDog,
      submit: t.dogInvitation.share,
      notFoundTitle: t.dog.notFoundTitle,
    },
  ],
  [
    'a care review',
    {
      from: `/care-requests/${careRequestId}`,
      url: `/care-requests/${careRequestId}/review`,
      path: `/api/v1/care-requests/${careRequestId}`,
      body: careRequestFixture({
        createdBy: me,
        status: 'Completed',
        dogs: [dogSummary(testDog)],
        reviewDeadline: careInDays(10),
      }),
      submit: t.review.submit,
      notFoundTitle: t.care.requestNotFoundTitle,
    },
  ],
  [
    'an organisation',
    {
      from: `/organizations/${orgId}`,
      url: `/organizations/${orgId}/edit`,
      path: `/api/v1/organizations/${orgId}`,
      body: organizationDetail(),
      submit: t.common.save,
      notFoundTitle: t.organization.notFoundTitle,
    },
  ],
  [
    'a change request of an organisation',
    {
      from: `/organizations/${orgId}/edit`,
      url: `/organizations/${orgId}/change-request`,
      path: `/api/v1/organizations/${orgId}`,
      body: organizationDetail(),
      submit: t.organization.change.send,
      notFoundTitle: t.organization.notFoundTitle,
    },
  ],
  [
    'a refusal of an organisation',
    {
      from: `/admin/organizations/${orgId}`,
      url: `/admin/organizations/${orgId}/reject`,
      path: `/api/v1/admin/organizations/${orgId}`,
      body: adminOrganizationDetail(),
      submit: t.adminOrganizations.sendRefusal,
      notFoundTitle: t.organization.notFoundTitle,
    },
  ],
  [
    'a withdrawal of an approval',
    {
      from: `/admin/organizations/${orgId}`,
      url: `/admin/organizations/${orgId}/withdraw`,
      path: `/api/v1/admin/organizations/${orgId}`,
      body: adminOrganizationDetail({ status: 'Approved', approvedAt: '2026-11-02T10:00:00Z' }),
      submit: t.adminOrganizations.withdraw,
      notFoundTitle: t.organization.notFoundTitle,
    },
  ],
  [
    'a refusal of a change request',
    {
      from: `/admin/organization-change-requests/${changeRequest.id}`,
      url: `/admin/organization-change-requests/${changeRequest.id}/decline`,
      path: `/api/v1/admin/organization-change-requests/${changeRequest.id}`,
      body: changeRequest,
      submit: t.adminOrganizations.sendRefusal,
      notFoundTitle: t.states.missingTitle,
    },
  ],
];

async function open(url: string, path: string, handler: MockHandler) {
  mockApi({
    'GET /api/v1/me': () => ok({ ...testUser, isAdmin: true }),
    'GET /api/v1/me/dogs': () => ok([testDog]),
    'GET /api/v1/me/blocks': () => ok([]),
    [`GET ${path}`]: handler,
  });
  // The tests move the clock by more than the life of an access token.
  await sessionStore.set(authResponse({ expiresInMs: 24 * 3_600_000, user: { isAdmin: true } }));
  await renderRouter(APP_DIR, { initialUrl: url });
}

const button = (name: string) => screen.queryByRole('button', { name });

afterEach(async () => {
  await act(() => sessionStore.clear());
});

describe.each(forms)('the form of %s', (_, form) => {
  it('shows the error when it opens on a thing already refused for good, until a read succeeds', async () => {
    const read = readableUntilFail(() => form.body);
    await open(form.from, form.path, read.handler);
    await act(() => jest.advanceTimersByTimeAsync(100));
    read.fail(404, 'not_found');
    await comeBackAfter(10);
    await read.refused();

    // Opening it reads the thing again, which fails for a passing reason: still refused.
    read.fail();
    await act(() => router.push(form.url as Href));
    await read.refused();
    expect(screen).toHavePathname(form.url);
    expect(screen.getByText(form.notFoundTitle)).toBeTruthy();
    expect(button(form.submit)).toBeNull();

    read.recover();
    await comeBackAfter(10);
    await waitFor(() => expect(button(form.submit)).toBeTruthy());
  });

  it('shows the error when the read started by its opening is refused for good', async () => {
    const read = readableUntilFail(() => form.body);
    await open(form.from, form.path, read.handler);
    await act(() => jest.advanceTimersByTimeAsync(100));

    jest.setSystemTime(Date.now() + 10 * 60_000);
    read.fail(404, 'not_found');
    await act(() => router.push(form.url as Href));
    await read.refused();

    expect(screen).toHavePathname(form.url);
    expect(screen.getByText(form.notFoundTitle)).toBeTruthy();
    expect(button(form.submit)).toBeNull();
  });

  it('stays when the thing is refused for good once it is open', async () => {
    const read = readableUntilFail(() => form.body);
    await open(form.url, form.path, read.handler);
    await waitFor(() => expect(button(form.submit)).toBeTruthy());

    read.fail(404, 'not_found');
    await comeBackAfter(10);
    await read.refused();

    expect(button(form.submit)).toBeTruthy();
    expect(screen.queryByText(form.notFoundTitle)).toBeNull();
  });
});
