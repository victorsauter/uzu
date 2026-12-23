import { act, fireEvent, renderRouter, screen, waitFor, within } from 'expo-router/testing-library';
import { Alert, ScrollView, StyleSheet } from 'react-native';

import { sessionStore } from '@/auth/sessionStore';
import { format, t } from '@/strings';
import {
  authResponse,
  candidateFixture,
  careFixture,
  careRequestFixture,
  comment,
  dogSummary,
  otherUser,
  publicUser,
  souvenir,
  testDog,
  testUser,
} from '@/test/fixtures';
import { setFontScale } from '@/test/fontScale';
import { chooseFromMenu } from '@/test/menu';
import { mockApi, ok, problemResponse, type MockHandler } from '@/test/mockApi';
import { readableUntilFail } from '@/test/reread';
import { controlHeights, LARGE_TEXT_SCALE, lightColors } from '@/theme';

const APP_DIR = './src/app';
const hour = 3_600_000;
const page = (items: unknown[]) => ok({ items, next: null });
const never = () => new Promise<Response>(() => {});
const refused = () => problemResponse(429, 'rate_limit.exceeded');
const refusal = t.errors['rate_limit.exceeded'];

const me = { ...otherUser, id: testUser.id, displayName: testUser.displayName };
const camille = {
  id: '6f1d3c1e-0000-4000-8000-0000000000c1',
  displayName: 'Camille',
  photoUrl: null,
  photoThumbnailUrl: null,
  photoPlaceholder: null,
};

const care = careFixture({
  startsAt: new Date(Date.now() - hour).toISOString(),
  endsAt: new Date(Date.now() + hour).toISOString(),
});
const carePath = `/api/v1/cares/${care.id}`;
const careRoutes: Record<string, MockHandler> = {
  'GET /api/v1/me/dogs': () => ok([testDog]),
  [`GET ${carePath}`]: () => ok(care),
  [`GET ${carePath}/journal`]: () => page([]),
  [`GET /api/v1/care-requests/${care.careRequestId}`]: () => ok(careRequestFixture()),
};

const request = careRequestFixture({
  createdBy: me,
  dogs: [dogSummary(testDog)],
  repeatWeekly: true,
});
const requestPath = `/api/v1/care-requests/${request.id}`;
const requestRoutes: Record<string, MockHandler> = {
  'GET /api/v1/me/dogs': () => ok([testDog]),
  [`GET ${requestPath}`]: () => ok(request),
  [`GET ${requestPath}/applications`]: () =>
    ok([candidateFixture(camille, { suggestWalkFirst: true })]),
  [`GET /api/v1/users/${camille.id}`]: () => ok(publicUser(camille)),
};

const mine = souvenir({
  author: me,
  dogs: [dogSummary(testDog)],
  pawCount: 2,
  text: 'Tour du lac',
});
const souvenirPath = `/api/v1/souvenirs/${mine.id}`;
const remark = comment();
const souvenirRoutes: Record<string, MockHandler> = {
  'GET /api/v1/me/dogs': () => ok([testDog]),
  [`GET ${souvenirPath}`]: () => ok(mine),
  [`GET ${souvenirPath}/comments`]: () => page([remark]),
};
const souvenirMenu = format(t.souvenir.actionsA11y, { name: me.displayName });

async function open(url: string, routes: Record<string, MockHandler>) {
  const mocked = mockApi(routes);
  await sessionStore.set(authResponse());
  await renderRouter(APP_DIR, { initialUrl: url });
  return mocked;
}

/** The refusal is a danger `Banner`, announced, and drawn before `next` in the page. */
async function expectBannerAbove(next: string) {
  let node = (await screen.findByText(refusal)).parent;
  while (node && node.props.accessibilityRole !== 'alert') node = node.parent;
  expect(node?.props.accessibilityLiveRegion).toBe('polite');
  expect(StyleSheet.flatten(node?.props.style).backgroundColor).toBe(lightColors.dangerSoft);
  const texts = screen.getAllByText(/./).map((text) => text.props.children as unknown);
  expect(texts.indexOf(next)).toBeGreaterThan(texts.indexOf(refusal));
}

/** Presses the button `label` of the last system confirmation. */
async function confirm(alert: jest.SpyInstance, label: string) {
  await waitFor(() => expect(alert).toHaveBeenCalled());
  const buttons = alert.mock.calls.at(-1)![2] as { text: string; onPress?: () => void }[];
  await act(async () => buttons.find((button) => button.text === label)!.onPress?.());
}

const styleOf = (element: { props: { style?: unknown } }) =>
  StyleSheet.flatten(element.props.style as never) as Record<string, unknown>;

let alert: jest.SpyInstance;
beforeEach(() => {
  alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
});
afterEach(async () => {
  jest.restoreAllMocks();
  await act(() => sessionStore.clear());
});

describe('« Annuler la garde »', () => {
  const openBlock = async (routes: Record<string, MockHandler> = {}) => {
    const mocked = await open(`/cares/${care.id}`, { ...careRoutes, ...routes });
    await chooseFromMenu(t.care.careActionsA11y, t.care.cancelCare);
    return mocked;
  };

  it('brings the block into view once, with the reason focused', async () => {
    const scrollToEnd = jest.spyOn(ScrollView.prototype, 'scrollToEnd');
    await openBlock();
    expect(screen.getByLabelText(t.care.cancelReasonLabel).props.autoFocus).toBe(true);

    scrollToEnd.mockClear();
    const layout = { nativeEvent: { layout: { x: 0, y: 0, width: 300, height: 280 } } };
    await fireEvent(screen.getByTestId('care-cancel'), 'layout', layout);
    expect(scrollToEnd).toHaveBeenCalledTimes(1);
    // The field grows with its text: the page does not jump again.
    await fireEvent(screen.getByTestId('care-cancel'), 'layout', layout);
    expect(scrollToEnd).toHaveBeenCalledTimes(1);
  });

  it('puts the menu entry back with « Ne pas annuler »', async () => {
    const { calls } = await openBlock();
    expect(screen.queryByRole('button', { name: t.care.careActionsA11y })).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: t.care.keep }));
    expect(screen.queryByTestId('care-cancel')).toBeNull();
    expect(screen.getByRole('button', { name: t.care.careActionsA11y })).toBeTruthy();
    expect(calls.some((call) => call.method === 'POST')).toBe(false);
  });

  it('shows a refusal at the top, and keeps the block and the reason', async () => {
    await openBlock({ [`POST ${carePath}/cancel`]: refused });
    await fireEvent.changeText(screen.getByLabelText(t.care.cancelReasonLabel), 'Imprévu');
    await fireEvent.press(screen.getByRole('button', { name: t.care.cancelConfirm }));
    await expectBannerAbove(t.care.statusOngoing);
    expect(screen.getByLabelText(t.care.cancelReasonLabel).props.value).toBe('Imprévu');
    expect(alert).not.toHaveBeenCalled();
  });
});

describe('« Annuler la garde » when the care cannot be read again', () => {
  async function refusedThenUnreadable(status: number, code: string) {
    const read = readableUntilFail(() => care);
    await open(`/cares/${care.id}`, {
      ...careRoutes,
      [`GET ${carePath}`]: read.handler,
      [`POST ${carePath}/cancel`]: () => problemResponse(409, 'care.not_cancellable'),
    });
    await chooseFromMenu(t.care.careActionsA11y, t.care.cancelCare);
    await fireEvent.changeText(screen.getByLabelText(t.care.cancelReasonLabel), 'Imprévu');

    read.fail(status, code);
    await fireEvent.press(screen.getByRole('button', { name: t.care.cancelConfirm }));
    // The refusal makes the care stale: it is read again under the reason, and that read fails.
    await read.refused();
  }

  it('keeps the reason and the refusal', async () => {
    await refusedThenUnreadable(429, 'rate_limit.exceeded');

    expect(screen.getByLabelText(t.care.cancelReasonLabel).props.value).toBe('Imprévu');
    expect(screen.getByText(t.errors['care.not_cancellable'])).toBeTruthy();
  });

  it('still says the care is gone when reading it again answers so', async () => {
    await refusedThenUnreadable(404, 'care.not_found');

    expect(screen.getByText(t.care.notFoundTitle)).toBeTruthy();
    expect(screen.queryByLabelText(t.care.cancelReasonLabel)).toBeNull();
  });

  it('shows the error when the care was never read', async () => {
    await open(`/cares/${care.id}`, { ...careRoutes, [`GET ${carePath}`]: refused });

    expect(await screen.findByText(refusal)).toBeTruthy();
    expect(screen.queryByRole('button', { name: t.care.careActionsA11y })).toBeNull();
  });
});

describe('a care request seen by its creator', () => {
  const accept = format(t.care.accept, { name: 'Camille' });

  it('answers a candidate with a tonal and a plain button of the card size, on one line', async () => {
    await open(`/care-requests/${request.id}`, requestRoutes);
    const yes = await screen.findByRole('button', { name: accept });
    const no = screen.getByRole('button', { name: `${t.care.decline} Camille` });
    expect(styleOf(yes)).toMatchObject({
      backgroundColor: lightColors.primarySoft,
      minHeight: controlHeights.sm,
    });
    expect(styleOf(no).backgroundColor).toBeUndefined();
    expect(styleOf(no).minHeight).toBe(controlHeights.sm);
    expect(styleOf(screen.getByRole('button', { name: t.care.proposeWalk })).minHeight).toBe(
      controlHeights.sm,
    );
    expect(styleOf(screen.getByTestId('candidate-answer')).flexDirection).toBe('row');
  });

  it('stacks the two buttons with large text', async () => {
    setFontScale(LARGE_TEXT_SCALE);
    await open(`/care-requests/${request.id}`, requestRoutes);
    expect(styleOf(await screen.findByTestId('candidate-answer')).flexDirection).toBe('column');
  });

  it('shows the refusal of an answer at the top', async () => {
    await open(`/care-requests/${request.id}`, {
      ...requestRoutes,
      [`POST ${requestPath}/applications/app-${camille.id}/accept`]: refused,
    });
    await fireEvent.press(await screen.findByRole('button', { name: accept }));
    await confirm(alert, accept);
    await expectBannerAbove(t.enums.CareRequestStatus.Open);
  });

  it('marks « Arrêter la répétition » as destructive in the menu', async () => {
    await open(`/care-requests/${request.id}`, requestRoutes);
    await fireEvent.press(await screen.findByRole('button', { name: t.care.requestActionsA11y }));
    expect(styleOf(await screen.findByText(t.care.stopSeries)).color).toBe(lightColors.danger);
  });
});

it.each([
  ['a care', `/cares/${care.id}`, carePath, 'care.not_found', t.care.notFoundTitle],
  ['a journal', `/cares/${care.id}/journal`, carePath, 'care.not_found', t.care.notFoundTitle],
  [
    'a care request',
    `/care-requests/${request.id}`,
    requestPath,
    'care.not_found',
    t.care.requestNotFoundTitle,
  ],
  [
    'the request of a review',
    `/care-requests/${request.id}/review`,
    requestPath,
    'care.not_found',
    t.care.requestNotFoundTitle,
  ],
])('names what was not found: %s', async (_name, url, path, code, title) => {
  await open(url, {
    'GET /api/v1/me/dogs': () => ok([]),
    [`GET ${path}`]: () => problemResponse(404, code),
    [`GET ${carePath}/journal`]: () => problemResponse(404, code),
  });
  expect(await screen.findByText(title)).toBeTruthy();
});

describe('editing a souvenir', () => {
  it('shows the form alone: no card, no dog to untag, no paws, no comments', async () => {
    await open(`/souvenirs/${mine.id}`, souvenirRoutes);
    await screen.findByText(remark.text);
    expect(screen.getByTestId('souvenir-card')).toBeTruthy();
    await chooseFromMenu(souvenirMenu, t.souvenir.edit);

    const detail = within(screen.getByTestId('souvenir-detail'));
    expect(detail.getAllByRole('header').map((header) => header.props.children)).toEqual([
      t.souvenir.editTitle,
    ]);
    expect(detail.getByLabelText(t.souvenir.textLabel).props.value).toBe(mine.text);
    expect(screen.queryByTestId('souvenir-card')).toBeNull();
    expect(screen.queryByTestId('souvenir-menu')).toBeNull();
    expect(screen.queryByText(t.souvenir.untag)).toBeNull();
    expect(screen.queryByText(remark.text)).toBeNull();

    await fireEvent.press(screen.getByRole('button', { name: t.common.cancel }));
    expect(screen.getByTestId('souvenir-card')).toBeTruthy();
    expect(await screen.findByText(remark.text)).toBeTruthy();
  });

  it('shows the refusal of the edit just above « Enregistrer », until something changes', async () => {
    await open(`/souvenirs/${mine.id}?edit=1`, {
      ...souvenirRoutes,
      [`PATCH ${souvenirPath}`]: refused,
    });
    const save = await screen.findByRole('button', { name: t.souvenir.save });
    await fireEvent.press(save);
    const footer = within(screen.getByTestId('screen-footer'));
    expect(await footer.findByText(refusal)).toBeTruthy();
    expect(screen.getAllByText(refusal)).toHaveLength(1);

    await fireEvent.changeText(screen.getByLabelText(t.souvenir.textLabel), 'Autre texte');
    expect(screen.queryByText(refusal)).toBeNull();

    await fireEvent.press(save);
    expect(await footer.findByText(refusal)).toBeTruthy();
    // Leaving the form takes its refusal away.
    await fireEvent.press(screen.getByRole('button', { name: t.common.cancel }));
    expect(screen.queryByText(refusal)).toBeNull();
  });

  it('shows a refusal of the text on its field', async () => {
    await open(`/souvenirs/${mine.id}?edit=1`, {
      ...souvenirRoutes,
      [`PATCH ${souvenirPath}`]: () =>
        problemResponse(400, 'validation.failed', { errors: { text: ['Too long.'] } }),
    });
    await fireEvent.press(await screen.findByRole('button', { name: t.souvenir.save }));
    expect(await screen.findByText(t.common.fieldInvalid)).toBeTruthy();
    const footer = within(screen.getByTestId('screen-footer'));
    expect(footer.queryByText(t.errors['validation.failed'])).toBeNull();
  });
});

describe('the refusal of an action on a souvenir is at the top', () => {
  it.each<[string, string, () => Promise<unknown>, string]>([
    [
      'deleting it',
      `DELETE ${souvenirPath}`,
      () => chooseFromMenu(souvenirMenu, t.souvenir.delete),
      t.common.delete,
    ],
    [
      'removing a dog',
      `DELETE ${souvenirPath}/dogs/${testDog.id}`,
      async () =>
        fireEvent.press(
          screen.getByRole('button', {
            name: format(t.souvenir.untagA11y, { name: testDog.name }),
          }),
        ),
      t.souvenir.untag,
    ],
    [
      'deleting a comment',
      `DELETE ${souvenirPath}/comments/${remark.id}`,
      () =>
        chooseFromMenu(
          format(t.souvenir.commentActionsA11y, { name: otherUser.displayName }),
          t.souvenir.commentDelete,
        ),
      t.common.delete,
    ],
  ])('%s', async (_name, route, start, label) => {
    await open(`/souvenirs/${mine.id}`, { ...souvenirRoutes, [route]: refused });
    await screen.findByText(remark.text);
    await start();
    await confirm(alert, label);
    await expectBannerAbove(me.displayName);
  });
});

describe('pull to refresh', () => {
  it.each<[string, string, string, Record<string, MockHandler>, string[]]>([
    [
      'a care',
      `/cares/${care.id}`,
      'care',
      careRoutes,
      [carePath, `${carePath}/journal`, `/api/v1/care-requests/${care.careRequestId}`],
    ],
    [
      'the journal of a care',
      `/cares/${care.id}/journal`,
      'care-journal',
      careRoutes,
      [carePath, `${carePath}/journal`],
    ],
    [
      'a care request',
      `/care-requests/${request.id}`,
      'care-request',
      requestRoutes,
      [requestPath, `${requestPath}/applications`],
    ],
    [
      'a souvenir',
      `/souvenirs/${mine.id}`,
      'souvenir-detail',
      souvenirRoutes,
      [souvenirPath, `${souvenirPath}/comments`],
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

describe('loading', () => {
  it('draws a skeleton while the journal of a care loads', async () => {
    await open(`/cares/${care.id}/journal`, {
      [`GET ${carePath}`]: never,
      [`GET ${carePath}/journal`]: never,
    });
    expect(await screen.findByTestId('care-journal-skeleton')).toBeTruthy();
  });

  it('draws a skeleton for the souvenirs of a profile', async () => {
    const userPath = `/api/v1/users/${otherUser.id}`;
    await open(`/users/${otherUser.id}`, {
      [`GET ${userPath}`]: () => ok(publicUser()),
      [`GET ${userPath}/souvenirs`]: never,
    });
    expect(await screen.findByTestId('souvenirs-skeleton')).toBeTruthy();
    expect(screen.queryByText(t.common.loading)).toBeNull();
  });

  it('draws a spinner for the comments and rows for the paws of a souvenir', async () => {
    await open(`/souvenirs/${mine.id}`, {
      ...souvenirRoutes,
      [`GET ${souvenirPath}/comments`]: never,
      [`GET ${souvenirPath}/paws`]: never,
    });
    expect(await screen.findByTestId('inline-loading')).toBeTruthy();
    await fireEvent.press(
      screen.getByRole('button', { name: new RegExp(`^${t.souvenir.showPaws}`) }),
    );
    expect(await screen.findByTestId('paws-skeleton')).toBeTruthy();
    expect(screen.queryByText(t.common.loading)).toBeNull();
  });
});
