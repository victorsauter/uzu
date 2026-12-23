import * as Haptics from 'expo-haptics';
import { act, fireEvent, renderRouter, screen, waitFor, within } from 'expo-router/testing-library';

import type { CareRequest, CareReview } from '@/api/types';
import { sessionStore } from '@/auth/sessionStore';
import { formatDate } from '@/lib/dates';
import { format, t } from '@/strings';
import {
  authResponse,
  candidateFixture,
  careApplicationFixture,
  careFixture,
  careInDays,
  careRequestFixture,
  careReviewFixture,
  dogSummary,
  jsonResponse,
  otherUser,
  publicUser,
  testDog,
  testUser,
} from '@/test/fixtures';
import { mockApi, ok, problemResponse, type MockHandler } from '@/test/mockApi';
import { comeBackAfter, readableUntilFail } from '@/test/reread';

const APP_DIR = './src/app';
const me = {
  id: testUser.id,
  displayName: testUser.displayName,
  photoUrl: null,
  photoThumbnailUrl: null,
  photoPlaceholder: null,
};
const hugo = {
  id: otherUser.id,
  displayName: otherUser.displayName,
  photoUrl: null,
  photoThumbnailUrl: null,
  photoPlaceholder: null,
};
const DAY = 24 * 3_600_000;

afterEach(async () => {
  await act(() => sessionStore.clear());
  jest.restoreAllMocks();
});

async function open(url: string, routes: Record<string, MockHandler>) {
  const mocked = mockApi(routes);
  await sessionStore.set(authResponse());
  await renderRouter(APP_DIR, { initialUrl: url });
  return mocked;
}

/** A completed request of mine (I am the creator) whose carer is Hugo, review window open. */
function requestOfMine(overrides: Partial<CareRequest> = {}): CareRequest {
  return careRequestFixture({
    createdBy: me,
    status: 'Completed',
    dogs: [dogSummary(testDog)],
    reviewDeadline: careInDays(10),
    ...overrides,
  });
}

/** The review I wrote about Hugo, still private. */
const myPrivateReview = (overrides: Partial<CareReview> = {}) =>
  careReviewFixture({ author: me, subject: hugo, publishedAt: null, ...overrides });

const requestPath = (request: CareRequest) => `/api/v1/care-requests/${request.id}`;

/** Routes of the request screen as its creator: the accepted carer is Hugo. */
function creatorRoutes(
  read: () => CareRequest,
  extra: Record<string, MockHandler> = {},
): Record<string, MockHandler> {
  const path = requestPath(read());
  return {
    'GET /api/v1/me/dogs': () => ok([testDog]),
    [`GET ${path}`]: () => ok(read()),
    [`GET ${path}/applications`]: () =>
      ok([
        candidateFixture(hugo, {
          application: careApplicationFixture(hugo, { status: 'Accepted' }),
          suggestWalkFirst: false,
        }),
      ]),
    ...extra,
  };
}

const leaveButton = () => screen.queryByRole('button', { name: t.review.leave });

// ---- The invitation to review

describe('« Laisser un avis »', () => {
  it('is offered on the request within the window, with the deadline, and opens the form', async () => {
    const request = requestOfMine();
    await open(
      `/care-requests/${request.id}`,
      creatorRoutes(() => request),
    );

    expect(await screen.findByText(t.review.promptTitle)).toBeTruthy();
    expect(screen.getByText(format(t.review.promptMessage, { name: 'Hugo' }))).toBeTruthy();
    expect(
      screen.getByText(
        format(t.review.promptDeadline, { date: formatDate(request.reviewDeadline!) }),
      ),
    ).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: t.review.leave }));

    await waitFor(() => expect(screen).toHavePathname(`/care-requests/${request.id}/review`));
    expect(await screen.findByText(format(t.review.formTitle, { name: 'Hugo' }))).toBeTruthy();
  });

  it('is offered on the care screen too', async () => {
    const request = requestOfMine();
    const care = careFixture({ status: 'Completed', carer: hugo });
    await open(`/cares/${care.id}`, {
      'GET /api/v1/me/dogs': () => ok([testDog]),
      [`GET /api/v1/cares/${care.id}`]: () => ok(care),
      [`GET /api/v1/cares/${care.id}/journal`]: () => ok({ items: [], next: null }),
      [`GET ${requestPath(request)}`]: () => ok(request),
    });

    expect(await screen.findByText(format(t.review.promptMessage, { name: 'Hugo' }))).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: t.review.leave }));
    await waitFor(() => expect(screen).toHavePathname(`/care-requests/${request.id}/review`));
  });

  it('is offered to the carer too, who reviews the creator', async () => {
    const request = careRequestFixture({
      createdBy: hugo,
      status: 'Completed',
      reviewDeadline: careInDays(10),
      myApplication: careApplicationFixture(me, { status: 'Accepted' }),
    });
    await open(`/care-requests/${request.id}`, {
      'GET /api/v1/me/dogs': () => ok([]),
      [`GET ${requestPath(request)}`]: () => ok(request),
    });

    expect(await screen.findByText(format(t.review.promptMessage, { name: 'Hugo' }))).toBeTruthy();
    expect(leaveButton()).toBeTruthy();
  });

  it('is not offered once the window is closed', async () => {
    const request = requestOfMine({ reviewDeadline: new Date(Date.now() - DAY).toISOString() });
    await open(
      `/care-requests/${request.id}`,
      creatorRoutes(() => request),
    );

    // The request is on screen (its creator sees « Candidats »), without any invitation.
    expect(await screen.findByText(t.care.candidatesTitle)).toBeTruthy();
    expect(screen.queryByText(t.review.promptTitle)).toBeNull();
    expect(leaveButton()).toBeNull();
  });

  it('is not offered while no care is completed (no deadline)', async () => {
    const request = requestOfMine({ status: 'Confirmed', reviewDeadline: null });
    await open(
      `/care-requests/${request.id}`,
      creatorRoutes(() => request),
    );

    expect(await screen.findByText(t.care.candidatesTitle)).toBeTruthy();
    expect(screen.queryByText(t.review.promptTitle)).toBeNull();
    expect(leaveButton()).toBeNull();
  });

  it('is not offered on the care screen after the deadline', async () => {
    const request = requestOfMine({ reviewDeadline: new Date(Date.now() - DAY).toISOString() });
    const care = careFixture({ status: 'Completed', carer: hugo });
    await open(`/cares/${care.id}`, {
      'GET /api/v1/me/dogs': () => ok([testDog]),
      [`GET /api/v1/cares/${care.id}`]: () => ok(care),
      [`GET /api/v1/cares/${care.id}/journal`]: () => ok({ items: [], next: null }),
      [`GET ${requestPath(request)}`]: () => ok(request),
    });

    expect(await screen.findByText(t.enums.CareStatus.Completed)).toBeTruthy();
    await screen.findByText(t.careJournal.title);
    expect(leaveButton()).toBeNull();
  });
});

// ---- A review that is still private

describe('a review of mine that is not published yet', () => {
  it('says it will be published when the other person has written theirs, or on the deadline', async () => {
    const request = requestOfMine({
      myReview: myPrivateReview({ rating: 4, text: 'Très sérieux.' }),
    });
    await open(
      `/care-requests/${request.id}`,
      creatorRoutes(() => request),
    );

    expect(
      await screen.findByText(
        format(t.review.pending, { name: 'Hugo', date: formatDate(request.reviewDeadline!) }),
      ),
    ).toBeTruthy();
    // My own review is shown back to me, and the invitation is gone.
    expect(screen.getByText('Très sérieux.')).toBeTruthy();
    expect(screen.getByLabelText(format(t.review.ratingA11y, { value: 4 }))).toBeTruthy();
    expect(leaveButton()).toBeNull();
  });

  it('says it is published once it is', async () => {
    const request = requestOfMine({
      myReview: myPrivateReview({ publishedAt: new Date().toISOString() }),
    });
    await open(
      `/care-requests/${request.id}`,
      creatorRoutes(() => request),
    );

    expect(await screen.findByText(t.review.published)).toBeTruthy();
    expect(leaveButton()).toBeNull();
  });

  it('never asks for, or shows, the review of the other person', async () => {
    const request = requestOfMine({ myReview: myPrivateReview() });
    const { calls } = await open(
      `/care-requests/${request.id}`,
      creatorRoutes(() => request),
    );

    await screen.findByText(t.review.myReviewTitle);
    expect(calls.some((call) => /\/reviews/.test(call.path))).toBe(false);
  });
});

// ---- The form

describe('the review form', () => {
  const text = '  Il a été très attentionné avec Biscotte.  ';

  /**
   * Opens the form of a request whose review I can still write, from the request screen (« Laisser
   * un avis »), so that « Terminer » has a screen to go back to; `created` answers the POST.
   */
  async function openForm(created: () => Response, request = requestOfMine()) {
    let current = request;
    const mocked = await open(
      `/care-requests/${request.id}`,
      creatorRoutes(() => current, {
        [`POST ${requestPath(request)}/reviews`]: () => {
          const response = created();
          if (response.ok) {
            current = { ...request, myReview: myPrivateReview({ rating: 4, text: text.trim() }) };
          }
          return response;
        },
      }),
    );
    await fireEvent.press(await screen.findByRole('button', { name: t.review.leave }));
    await screen.findByText(format(t.review.formTitle, { name: 'Hugo' }));
    return { ...mocked, request };
  }

  it('offers five paws, each a radio announced « n sur 5 », and one chosen at a time', async () => {
    await openForm(() => problemResponse(500));

    expect(screen.getByLabelText(t.review.ratingLabel).props.accessibilityRole).toBe('radiogroup');
    for (const value of [1, 2, 3, 4, 5]) {
      expect(
        screen.getByRole('radio', { name: format(t.review.ratingOption, { value }) }),
      ).toBeTruthy();
    }
    expect(screen.queryByRole('radio', { selected: true })).toBeNull();

    await fireEvent.press(screen.getByRole('radio', { name: '4 sur 5' }));
    expect(screen.getByRole('radio', { name: '4 sur 5', selected: true })).toBeTruthy();
    expect(screen.getAllByRole('radio', { selected: true })).toHaveLength(1);
    await fireEvent.press(screen.getByRole('radio', { name: '2 sur 5' }));
    expect(screen.getByRole('radio', { name: '2 sur 5', selected: true })).toBeTruthy();
    expect(screen.getAllByRole('radio', { selected: true })).toHaveLength(1);
  });

  it('is a form on the template: « Publier mon avis » docked as the only primary button', async () => {
    await openForm(() => problemResponse(500));

    expect(screen.getByTestId('action-bar-primary')).toHaveTextContent(t.review.submit);
    expect(screen.getAllByRole('button', { name: t.review.submit })).toHaveLength(1);
    expect(screen.queryByText(t.common.optional)).toBeNull();
    const headers = screen.getAllByRole('header').map((node) => node.props.children);
    expect(headers).toContain(format(t.review.formTitle, { name: 'Hugo' }));
  });

  it('explains that the review is published when both have written, or at the deadline', async () => {
    const { request } = await openForm(() => problemResponse(500));

    expect(
      screen.getByText(format(t.review.explanation, { date: formatDate(request.reviewDeadline!) })),
    ).toBeTruthy();
    expect(screen.getByText(/personne ne voit l’avis de l’autre/)).toBeTruthy();
  });

  it('asks for a rating and a text of 10 to 500 characters before sending', async () => {
    const { calls, request } = await openForm(() => problemResponse(500));

    await fireEvent.press(screen.getByRole('button', { name: t.review.submit }));
    expect(screen.getByText(t.review.ratingRequired)).toBeTruthy();
    expect(screen.getByText(format(t.review.textLength, { min: 10, max: 500 }))).toBeTruthy();

    await fireEvent.press(screen.getByRole('radio', { name: '5 sur 5' }));
    await fireEvent.changeText(screen.getByLabelText(t.review.textLabel), 'trop bref');
    expect(screen.queryByText(t.review.ratingRequired)).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: t.review.submit }));
    // Nine characters once trimmed.
    await fireEvent.changeText(screen.getByLabelText(t.review.textLabel), '   123456789   ');
    await fireEvent.press(screen.getByRole('button', { name: t.review.submit }));
    expect(screen.getByText(format(t.review.textLength, { min: 10, max: 500 }))).toBeTruthy();

    expect(screen.getByLabelText(t.review.textLabel).props.maxLength).toBe(500);
    expect(calls.some((call) => call.method === 'POST' && call.path.endsWith('/reviews'))).toBe(
      false,
    );
    expect(request.reviewDeadline).not.toBeNull();
  });

  it('sends the rating and the trimmed text, then says the review waits for the other person', async () => {
    const { calls, request } = await openForm(() =>
      jsonResponse(myPrivateReview({ rating: 4, text: text.trim() }), 201),
    );

    await fireEvent.press(screen.getByRole('radio', { name: '4 sur 5' }));
    await fireEvent.changeText(screen.getByLabelText(t.review.textLabel), text);
    await fireEvent.press(screen.getByRole('button', { name: t.review.submit }));

    expect(await screen.findByText(t.review.doneTitle)).toBeTruthy();
    expect(await screen.findByText(t.toast.reviewSent)).toBeTruthy();
    expect(Haptics.notificationAsync).toHaveBeenCalledWith('success');
    expect(
      screen.getByText(
        format(t.review.pending, { name: 'Hugo', date: formatDate(request.reviewDeadline!) }),
      ),
    ).toBeTruthy();
    expect(
      calls.find((call) => call.method === 'POST' && call.path.endsWith('/reviews'))!.json,
    ).toEqual({ rating: 4, text: text.trim() });

    // Back on the request: my review is there, the invitation is gone.
    await fireEvent.press(screen.getByRole('button', { name: t.review.done }));
    await waitFor(() => expect(screen).toHavePathname(`/care-requests/${request.id}`));
  });

  it('says the review is published when the other person had already written theirs', async () => {
    await openForm(() =>
      jsonResponse(myPrivateReview({ publishedAt: new Date().toISOString() }), 201),
    );

    await fireEvent.press(screen.getByRole('radio', { name: '5 sur 5' }));
    await fireEvent.changeText(screen.getByLabelText(t.review.textLabel), text);
    await fireEvent.press(screen.getByRole('button', { name: t.review.submit }));

    expect(await screen.findByText(t.review.doneTitle)).toBeTruthy();
    expect(screen.getByText(t.review.published)).toBeTruthy();
  });

  it.each([
    ['review.window_closed', 409],
    ['review.not_open', 409],
    ['review.forbidden', 403],
  ] as const)(
    'explains a refusal that settles the matter (%s) and drops the form',
    async (code, status) => {
      await openForm(() => problemResponse(status, code));

      await fireEvent.press(screen.getByRole('radio', { name: '3 sur 5' }));
      await fireEvent.changeText(screen.getByLabelText(t.review.textLabel), text);
      await fireEvent.press(screen.getByRole('button', { name: t.review.submit }));

      expect(await screen.findByText(t.errors[code])).toBeTruthy();
      expect(screen.getByText(t.review.unavailableTitle)).toBeTruthy();
      expect(screen.queryByRole('button', { name: t.review.submit })).toBeNull();
    },
  );

  it('keeps the form and says to wait when the writes are rate limited (429)', async () => {
    await openForm(() => problemResponse(429, 'rate_limit.exceeded'));

    await fireEvent.press(screen.getByRole('radio', { name: '3 sur 5' }));
    await fireEvent.changeText(screen.getByLabelText(t.review.textLabel), text);
    await fireEvent.press(screen.getByRole('button', { name: t.review.submit }));

    expect(await screen.findByTestId('action-bar-note')).toHaveTextContent(
      t.errors['rate_limit.exceeded'],
    );
    expect(screen.getByRole('button', { name: t.review.submit })).toBeTruthy();
    expect(screen.queryByText(t.review.unavailableTitle)).toBeNull();
  });

  /** Types a review on a request that `read` serves; the API refuses it, a review being there already. */
  async function typeReview() {
    const request = requestOfMine();
    const read = readableUntilFail(() => request);
    await open(
      `/care-requests/${request.id}/review`,
      creatorRoutes(() => request, {
        [`GET ${requestPath(request)}`]: read.handler,
        [`POST ${requestPath(request)}/reviews`]: () => problemResponse(409, 'review.duplicate'),
      }),
    );
    await fireEvent.press(await screen.findByRole('radio', { name: '3 sur 5' }));
    await fireEvent.changeText(screen.getByLabelText(t.review.textLabel), text);
    return read;
  }

  it('keeps what was typed when the request cannot be read again', async () => {
    const read = await typeReview();

    read.fail();
    await comeBackAfter(1);
    await read.refused();

    expect(screen.getByLabelText(t.review.textLabel).props.value).toBe(text);
    expect(screen.getByRole('radio', { name: '3 sur 5', selected: true })).toBeTruthy();
    expect(screen.getByRole('button', { name: t.review.submit })).toBeTruthy();
  });

  it('keeps the reason of a final refusal when the request cannot be read again', async () => {
    const read = await typeReview();

    read.fail();
    await fireEvent.press(screen.getByRole('button', { name: t.review.submit }));
    // The refusal makes the request stale: it is read again under the reason, and that read fails.
    await read.refused();

    expect(screen.getByText(t.review.unavailableTitle)).toBeTruthy();
    expect(screen.getByText(t.errors['review.duplicate'])).toBeTruthy();
  });

  it('shows the error, not an empty form, when the request was never read', async () => {
    const request = requestOfMine();
    await open(`/care-requests/${request.id}/review`, {
      [`GET ${requestPath(request)}`]: () => problemResponse(404, 'care.not_found'),
    });

    expect(await screen.findByText(t.care.requestNotFoundTitle)).toBeTruthy();
    expect(screen.queryByRole('button', { name: t.review.submit })).toBeNull();
  });

  it('keeps the form after a refusal of the fields', async () => {
    await openForm(() => problemResponse(400, 'validation.failed', { errors: { Text: ['bad'] } }));

    await fireEvent.press(screen.getByRole('radio', { name: '3 sur 5' }));
    await fireEvent.changeText(screen.getByLabelText(t.review.textLabel), text);
    await fireEvent.press(screen.getByRole('button', { name: t.review.submit }));

    expect(await screen.findByText(t.common.fieldInvalid)).toBeTruthy();
    expect(screen.queryByTestId('action-bar-note')).toBeNull();
    expect(screen.getByRole('button', { name: t.review.submit })).toBeTruthy();
  });

  it('offers no form when I already wrote my review, or when the window is closed', async () => {
    const written = requestOfMine({ myReview: myPrivateReview() });
    await open(
      `/care-requests/${written.id}/review`,
      creatorRoutes(() => written),
    );
    expect(await screen.findByText(t.review.unavailableDone)).toBeTruthy();
    expect(screen.queryByRole('button', { name: t.review.submit })).toBeNull();
  });

  it('stops offering « Laisser un avis » after review.duplicate, even if myReview is empty (removed by an administrator)', async () => {
    const request = requestOfMine();
    await open(
      `/care-requests/${request.id}`,
      creatorRoutes(() => request, {
        [`POST ${requestPath(request)}/reviews`]: () => problemResponse(409, 'review.duplicate'),
      }),
    );

    await fireEvent.press(await screen.findByRole('button', { name: t.review.leave }));
    await fireEvent.press(await screen.findByRole('radio', { name: '5 sur 5' }));
    await fireEvent.changeText(screen.getByLabelText(t.review.textLabel), text);
    await fireEvent.press(screen.getByRole('button', { name: t.review.submit }));

    expect(await screen.findByText(t.errors['review.duplicate'])).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: t.review.done }));

    await waitFor(() => expect(screen).toHavePathname(`/care-requests/${request.id}`));
    expect(await screen.findByText(t.care.candidatesTitle)).toBeTruthy();
    // The request still says the window is open and my review is null: the button is not back.
    await waitFor(() => expect(screen.queryByText(t.review.promptTitle)).toBeNull());
    expect(leaveButton()).toBeNull();
  });
});

// ---- Reviews of a person

describe('the reviews of a person', () => {
  const path = `/api/v1/users/${otherUser.id}/reviews`;
  const camille = {
    id: '6f1d3c1e-0000-4000-8000-0000000000c1',
    displayName: 'Camille Roux',
    photoUrl: null,
    photoThumbnailUrl: null,
    photoPlaceholder: null,
  };
  const published = (days: number) => new Date(Date.now() - days * DAY).toISOString();

  const first = careReviewFixture({
    id: 'r1',
    author: camille,
    subject: hugo,
    rating: 5,
    text: 'Une garde parfaite, Oslo était ravi.',
    createdAt: published(2),
    publishedAt: published(2),
  });
  const second = careReviewFixture({
    id: 'r2',
    author: null,
    subject: hugo,
    rating: 3,
    text: 'Correct, un peu en retard.',
    createdAt: published(9),
    publishedAt: published(9),
  });

  const routes = (extra: Record<string, MockHandler> = {}): Record<string, MockHandler> => ({
    [`GET ${path}`]: () => ok({ items: [first, second], next: null }),
    [`GET /api/v1/users/${otherUser.id}`]: () =>
      ok(publicUser({ reviews: { count: 2, average: 4 } })),
    ...extra,
  });

  it('lists them, with the author, the rating, the date and the text, and their average', async () => {
    await open(`/reviews/${otherUser.id}`, routes());

    expect(await screen.findByText('Camille Roux')).toBeTruthy();
    expect(screen.getByText('Une garde parfaite, Oslo était ravi.')).toBeTruthy();
    expect(screen.getByLabelText(format(t.review.ratingA11y, { value: 5 }))).toBeTruthy();
    expect(screen.getByText(formatDate(first.publishedAt!))).toBeTruthy();
    // A deleted account keeps its review, without a name.
    expect(screen.getByText(t.review.deletedAuthor)).toBeTruthy();
    expect(screen.getByLabelText(format(t.review.ratingA11y, { value: 3 }))).toBeTruthy();
    expect(screen.getByText(format(t.review.aboutPerson, { name: 'Hugo Bernard' }))).toBeTruthy();
    expect(
      await screen.findByLabelText(format(t.review.summaryA11y, { count: 2, average: '4' })),
    ).toBeTruthy();
  });

  it('opens the profile of the author', async () => {
    await open(`/reviews/${otherUser.id}`, {
      ...routes(),
      [`GET /api/v1/users/${camille.id}`]: () => ok(publicUser({ ...camille })),
    });

    await fireEvent.press(
      await screen.findByRole('button', {
        name: format(t.review.authorA11y, { name: 'Camille Roux' }),
      }),
    );
    await waitFor(() => expect(screen).toHavePathname(`/users/${camille.id}`));
  });

  it('reads the next page with the cursor', async () => {
    const { calls } = await open(`/reviews/${otherUser.id}`, {
      ...routes(),
      [`GET ${path}`]: (call) =>
        new URL(call.request.url).searchParams.get('before') === 'cursor-2'
          ? ok({ items: [second], next: null })
          : ok({ items: [first], next: 'cursor-2' }),
    });

    expect(await screen.findByText('Camille Roux')).toBeTruthy();
    expect(screen.queryByText(t.review.deletedAuthor)).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: t.review.loadMore }));

    expect(await screen.findByText(t.review.deletedAuthor)).toBeTruthy();
    expect(screen.queryByRole('button', { name: t.review.loadMore })).toBeNull();
    expect(calls.some((call) => call.path.includes('before=cursor-2'))).toBe(true);
  });

  it('says there is none yet', async () => {
    await open(`/reviews/${otherUser.id}`, {
      ...routes(),
      [`GET ${path}`]: () => ok({ items: [], next: null }),
      [`GET /api/v1/users/${otherUser.id}`]: () => ok(publicUser()),
    });
    expect(await screen.findByText(t.review.emptyTitle)).toBeTruthy();
    expect(screen.getByText(t.review.emptyOther)).toBeTruthy();
  });

  it('answers « not available » for a person who is gone or hidden', async () => {
    await open(`/reviews/${otherUser.id}`, {
      [`GET ${path}`]: () => problemResponse(404, 'user.not_found'),
    });
    expect(await screen.findByText(t.review.notFoundTitle)).toBeTruthy();
  });

  describe('reporting a review', () => {
    const facts = 'Cet avis contient des propos injurieux envers moi.';

    it('reports the review as content of the Review kind', async () => {
      const { calls } = await open(`/reviews/${otherUser.id}`, {
        ...routes(),
        'POST /api/v1/reports': () =>
          jsonResponse({ id: 'rep1', createdAt: '2026-12-02T10:00:00Z' }, 201),
      });

      await fireEvent.press(
        await screen.findByRole('button', {
          name: format(t.review.reportA11y, { name: 'Camille Roux' }),
        }),
      );
      await waitFor(() => expect(screen).toHavePathname('/report'));
      expect(
        await screen.findByText(format(t.report.subjectReview, { name: 'Camille Roux' })),
      ).toBeTruthy();
      // A review is content: the four content categories.
      expect(screen.getAllByRole('radio')).toHaveLength(4);
      await fireEvent.press(screen.getByRole('radio', { name: 'Harcèlement' }));
      await fireEvent.changeText(screen.getByLabelText(t.report.facts), facts);
      await fireEvent.press(screen.getByRole('button', { name: t.report.submit }));

      expect(await screen.findByText(t.report.sentTitle)).toBeTruthy();
      expect(calls.find((call) => call.method === 'POST')!.json).toEqual({
        type: 'Harassment',
        facts,
        contentKind: 'Review',
        contentId: 'r1',
      });
    });

    it('reports a review whose author deleted their account', async () => {
      await open(`/reviews/${otherUser.id}`, routes());

      await fireEvent.press(
        await screen.findByRole('button', {
          name: format(t.review.reportA11y, { name: t.review.deletedAuthor }),
        }),
      );
      expect(
        await screen.findByText(
          format(t.report.subjectReview, { name: t.review.reportDeletedAuthor }),
        ),
      ).toBeTruthy();
    });

    it('does not offer to report my own review', async () => {
      const mine = careReviewFixture({ id: 'r-mine', author: me, subject: hugo });
      await open(`/reviews/${otherUser.id}`, {
        ...routes(),
        [`GET ${path}`]: () => ok({ items: [mine, first], next: null }),
      });

      await screen.findByText('Camille Roux');
      expect(screen.getAllByRole('button', { name: /^Signaler l’avis/ })).toHaveLength(1);
      expect(
        screen.queryByRole('button', {
          name: format(t.review.reportA11y, { name: me.displayName }),
        }),
      ).toBeNull();
    });
  });
});

// ---- On a profile and on a candidate

describe('the « avis » figure of a profile', () => {
  const profileRoutes = (reviews: { count: number; average: number | null }) => ({
    [`GET /api/v1/users/${otherUser.id}`]: () => ok(publicUser({ reviews })),
    'GET /api/v1/me/blocks': () => ok([]),
    'GET /api/v1/me/dogs': () => ok([]),
    [`GET /api/v1/users/${otherUser.id}/souvenirs`]: () => ok({ items: [], next: null }),
    [`GET /api/v1/users/${otherUser.id}/photos`]: () => ok({ items: [], next: null }),
    [`GET /api/v1/users/${otherUser.id}/reviews`]: () => ok({ items: [], next: null }),
  });

  it('shows the average and the count, and opens the list of reviews', async () => {
    await open(`/users/${otherUser.id}`, profileRoutes({ count: 12, average: 4.5 }));

    const figure = await screen.findByRole('button', {
      name: format(t.review.summaryA11y, { count: 12, average: '4,5' }),
    });
    expect(within(figure).getByText('4,5')).toBeTruthy();
    expect(within(figure).getByText('12 avis')).toBeTruthy();
    await fireEvent.press(figure);

    await waitFor(() => expect(screen).toHavePathname(`/reviews/${otherUser.id}`));
  });

  it('is absent without a review', async () => {
    await open(`/users/${otherUser.id}`, profileRoutes({ count: 0, average: null }));

    expect(await screen.findByText(t.profile.about)).toBeTruthy();
    expect(screen.queryByRole('button', { name: /avis, moyenne/ })).toBeNull();
    expect(screen.queryByText(/ avis$/)).toBeNull();
  });
});

describe('the « avis » figure of my own profile', () => {
  it('opens the reviews I received', async () => {
    await open('/profile', {
      'GET /api/v1/me/organizations': () => ok([]),
      'GET /api/v1/me': () => ok(testUser),
      'GET /api/v1/me/dogs': () => ok([]),
      [`GET /api/v1/users/${testUser.id}`]: () =>
        ok(publicUser({ ...me, reviews: { count: 4, average: 5 } })),
      [`GET /api/v1/users/${testUser.id}/reviews`]: () =>
        ok({ items: [careReviewFixture()], next: null }),
    });

    await fireEvent.press(
      await screen.findByRole('button', {
        name: format(t.review.summaryA11y, { count: 4, average: '5' }),
      }),
    );

    await waitFor(() => expect(screen).toHavePathname(`/reviews/${testUser.id}`));
    expect(await screen.findByText(t.review.aboutMe)).toBeTruthy();
    expect(await screen.findByText('Tout s’est très bien passé, merci !')).toBeTruthy();
    // A review about me is someone else's words: it can be reported (mine, on another profile, cannot).
    expect(screen.getByRole('button', { name: /^Signaler l’avis/ })).toBeTruthy();
  });
});

describe('a candidate', () => {
  const camille = {
    id: '6f1d3c1e-0000-4000-8000-0000000000c1',
    displayName: 'Camille',
    photoUrl: null,
    photoThumbnailUrl: null,
    photoPlaceholder: null,
  };
  const thomas = {
    id: '6f1d3c1e-0000-4000-8000-0000000000c3',
    displayName: 'Thomas',
    photoUrl: null,
    photoThumbnailUrl: null,
    photoPlaceholder: null,
  };

  it('shows the average and the count of their reviews when they have some', async () => {
    const request = requestOfMine({ status: 'Open', reviewDeadline: null });
    await open(`/care-requests/${request.id}`, {
      'GET /api/v1/me/dogs': () => ok([testDog]),
      [`GET ${requestPath(request)}`]: () => ok(request),
      [`GET ${requestPath(request)}/applications`]: () =>
        ok([
          candidateFixture(camille, { reviews: { count: 3, average: 4.67 } }),
          candidateFixture(thomas, { reviews: null }),
        ]),
    });

    expect(await screen.findByText('Camille')).toBeTruthy();
    expect(screen.getByText('Thomas')).toBeTruthy();
    const summary = screen.getByLabelText(
      format(t.review.summaryA11y, { count: 3, average: '4,7' }),
    );
    expect(within(summary).getByText('4,7')).toBeTruthy();
    expect(within(summary).getByText('3 avis')).toBeTruthy();
    // The candidate without a review shows no summary.
    expect(screen.getAllByLabelText(/avis, moyenne/)).toHaveLength(1);
  });
});
