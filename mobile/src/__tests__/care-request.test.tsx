import { router } from 'expo-router';
import { act, fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';
import { Alert } from 'react-native';

import type { CareRequest, FeedItem } from '@/api/types';
import { sessionStore } from '@/auth/sessionStore';
import { carePeriod, emptyCareRequestForm, repeatLabel } from '@/lib/care';
import { CARE_DISCLAIMER_STORAGE_KEY } from '@/lib/careDisclaimer';
import { format, t } from '@/strings';
import {
  authResponse,
  candidateFixture,
  careApplicationFixture,
  careFixture,
  careInDays,
  carerProfile,
  careRequestFixture,
  dogMember,
  dogSummary,
  dogWith,
  jsonResponse,
  otherDog,
  otherUser,
  publicUser,
  testDog,
  testUser,
} from '@/test/fixtures';
import { mockApi, ok, problemResponse, type MockHandler } from '@/test/mockApi';
import { comeBackAfter, readableUntilFail } from '@/test/reread';

const APP_DIR = './src/app';
const noContent = () => new Response(null, { status: 204 });
const me = {
  id: testUser.id,
  displayName: testUser.displayName,
  photoUrl: null,
  photoThumbnailUrl: null,
  photoPlaceholder: null,
};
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
/** A dog I only look after as a regular carer: no care can be asked for it. */
const dogIAmCarerOf = dogWith([dogMember(otherUser, 'primary'), dogMember(testUser, 'carer')]);
const area = { label: 'Altkirch', latitude: 47.62, longitude: 7.24, radiusMeters: 1000 };

afterEach(async () => {
  await act(() => sessionStore.clear());
  jest.restoreAllMocks();
});

const secureStore = () =>
  jest.requireMock('expo-secure-store') as {
    __store: Map<string, string>;
    setItemAsync: jest.Mock;
  };

/** The disclaimer was accepted on this device before. */
function disclaimerAccepted() {
  secureStore().__store.set(CARE_DISCLAIMER_STORAGE_KEY, '1');
}

async function open(
  url: string,
  routes: Record<string, MockHandler>,
  user: Parameters<typeof authResponse>[0] = {},
) {
  const mocked = mockApi(routes);
  await sessionStore.set(authResponse(user));
  await renderRouter(APP_DIR, { initialUrl: url });
  return mocked;
}

/** Presses the button of the last `Alert.alert` confirmation that has this label. */
async function pressAlertButton(alert: jest.SpyInstance, text: string) {
  await waitFor(() => expect(alert).toHaveBeenCalled());
  const buttons = alert.mock.calls.at(-1)![2] as { text: string; onPress?: () => void }[];
  await act(async () => buttons.find((b) => b.text === text)!.onPress?.());
}

/** Opens the « … » menu of a request or a care on screen and chooses an action in it. */
async function chooseFromMenu(menu: string, action: string) {
  await fireEvent.press(await screen.findByRole('button', { name: menu }));
  await fireEvent.press(await screen.findByRole('menuitem', { name: action }));
}

const kind = (label: string) => screen.getByRole('radio', { name: new RegExp(`^${label}`) });

/** Routes of the form: my dogs, a friend (Camille) and a walk buddy (Thomas). */
function formRoutes(extra: Record<string, MockHandler> = {}): Record<string, MockHandler> {
  return {
    'GET /api/v1/me/dogs': () => ok([testDog]),
    'GET /api/v1/me/friends': () =>
      ok({
        items: [{ friendshipId: 'f1', user: camille, friendsSince: '2026-10-01' }],
        next: null,
      }),
    'GET /api/v1/me/walk-buddies': () => ok([{ user: thomas, sharedWalks: 3 }]),
    ...extra,
  };
}

// ---- The form

describe('the care request form', () => {
  it('shows the disclaimer before the first request, once, then remembers it on the device', async () => {
    await open('/care-requests/new', formRoutes());

    expect(await screen.findByText(t.care.disclaimer)).toBeTruthy();
    expect(screen.queryByText(t.care.kindTitle)).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: t.care.disclaimerAccept }));

    expect(await screen.findByText(t.care.kindTitle)).toBeTruthy();
    expect(screen.queryByText(t.care.disclaimer)).toBeNull();
    expect(secureStore().setItemAsync).toHaveBeenCalledWith(CARE_DISCLAIMER_STORAGE_KEY, '1');
  });

  it('does not show the disclaimer again once accepted', async () => {
    disclaimerAccepted();
    await open('/care-requests/new', formRoutes());
    expect(await screen.findByText(t.care.kindTitle)).toBeTruthy();
    expect(screen.queryByText(t.care.disclaimer)).toBeNull();
  });

  it('is a form on the template: sections, « Facultatif » on the optional fields only, one docked button', async () => {
    disclaimerAccepted();
    await open(`/care-requests/new?dogId=${testDog.id}`, formRoutes());
    await screen.findByText(t.care.kindTitle);
    await fireEvent.press(kind('Promenade'));
    await fireEvent.press(screen.getByText(t.care.repeatHint));

    const headers = screen.getAllByRole('header').map((node) => node.props.children);
    expect(headers).toEqual(
      expect.arrayContaining([
        t.care.kindTitle,
        t.care.whenTitle,
        t.care.whereTitle,
        t.care.whoTitle,
        t.care.noteSection,
      ]),
    );
    // « Jusqu’au » and the note.
    expect(screen.getAllByText(t.common.optional)).toHaveLength(2);
    expect(screen.queryByText(/facultatif/)).toBeNull();
    expect(screen.getAllByRole('button', { name: t.care.send })).toHaveLength(1);
    expect(screen.queryByText(t.care.sendNeedsKind)).toBeNull();
  });

  /** The values of the open duration sheet, in order. */
  const durationsOffered = () =>
    screen.getAllByRole('menuitem').map((item) => item.props.accessibilityLabel as string);

  it('offers the three kinds, then the fields of the chosen one', async () => {
    disclaimerAccepted();
    await open(`/care-requests/new?dogId=${testDog.id}`, formRoutes());

    expect(await screen.findByText(format(t.care.formTitle, { names: testDog.name }))).toBeTruthy();
    expect(screen.getByText(t.care.kindWalkHint)).toBeTruthy();
    expect(screen.getByText(t.care.kindDayHint)).toBeTruthy();
    expect(screen.getByText(t.care.kindNightsHint)).toBeTruthy();
    // Nothing else until a kind is chosen: the docked button is disabled, with its reason above it.
    expect(screen.queryByText(t.care.startsAt)).toBeNull();
    expect(screen.getByRole('button', { name: t.care.send })).toBeDisabled();
    expect(screen.getByText(t.care.sendNeedsKind)).toBeTruthy();

    // A walk: 1 h by default, 3 h at most, always from my home.
    await fireEvent.press(kind('Promenade'));
    expect(screen.getByText('1 h')).toBeTruthy();
    expect(screen.getByText(t.care.walkDurationHint)).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Durée : 1 h' }));
    // The values the former « − » and « + » reached: 15 min to 3 h, by 15.
    expect(durationsOffered()).toEqual([
      '15 min',
      '30 min',
      '45 min',
      '1 h',
      '1 h 15',
      '1 h 30',
      '1 h 45',
      '2 h',
      '2 h 15',
      '2 h 30',
      '2 h 45',
      '3 h',
    ]);
    await fireEvent.press(screen.getByRole('menuitem', { name: '3 h' }));
    expect(screen.queryByTestId('duration-sheet')).toBeNull();
    expect(screen.getByRole('button', { name: 'Durée : 3 h' })).toBeTruthy();
    expect(screen.getByText(t.care.placeWalk)).toBeTruthy();
    expect(screen.queryByRole('radio', { name: t.care.placeCarerHome })).toBeNull();

    // A day care: 4 h by default, at my home or at the person's.
    await fireEvent.press(kind('Garde à la journée'));
    expect(screen.getByText(t.care.dayDurationHint)).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Durée : 4 h' }));
    // 1 h to 14 h, by 30 min.
    const dayDurations = durationsOffered();
    expect(dayDurations).toHaveLength(27);
    expect(dayDurations.slice(0, 3)).toEqual(['1 h', '1 h 30', '2 h']);
    expect(dayDurations.at(-1)).toBe('14 h');
    await fireEvent.press(screen.getByRole('menuitem', { name: '5 h 30' }));
    expect(screen.getByRole('button', { name: 'Durée : 5 h 30' })).toBeTruthy();
    expect(screen.getByRole('radio', { name: t.care.placeCarerHome })).toBeTruthy();

    // A care with nights: an end date, and the nights counted.
    await fireEvent.press(kind('Garde avec nuits'));
    expect(screen.getByText(t.care.endsAt)).toBeTruthy();
    expect(screen.getByText(`2 nuits. ${t.care.nightsHint}`)).toBeTruthy();
    expect(screen.queryByRole('button', { name: /^Durée/ })).toBeNull();
  });

  it('repeats weekly on the day of the start, with an optional end date', async () => {
    disclaimerAccepted();
    await open(`/care-requests/new?dogId=${testDog.id}`, formRoutes());
    await fireEvent.press(await screen.findByRole('radio', { name: /^Promenade/ }));

    const label = repeatLabel(emptyCareRequestForm().startsAt);
    await fireEvent(screen.getByLabelText(label), 'valueChange', true);
    expect(screen.getByText(t.care.repeatUntil)).toBeTruthy();
  });

  it('sends the request to a friend and opens it', async () => {
    disclaimerAccepted();
    const created = careRequestFixture({ id: 'new-req', createdBy: me, isPublished: false });
    const { calls } = await open(
      `/care-requests/new?dogId=${testDog.id}`,
      formRoutes({
        'POST /api/v1/care-requests': () => jsonResponse(created, 201),
        'GET /api/v1/care-requests/new-req': () => ok(created),
        'GET /api/v1/care-requests/new-req/applications': () => ok([]),
      }),
    );

    await fireEvent.press(await screen.findByRole('radio', { name: /^Garde à la journée/ }));
    // My friend and my walk buddy are offered.
    expect(await screen.findByText('3 balades ensemble')).toBeTruthy();
    await fireEvent.press(screen.getByRole('radio', { name: /^Camille/ }));
    await fireEvent.press(screen.getByRole('button', { name: t.care.send }));

    await waitFor(() => expect(screen).toHavePathname('/care-requests/new-req'));
    const post = calls.find(
      (call) => call.method === 'POST' && call.path === '/api/v1/care-requests',
    );
    const { startsAt, endsAt } = carePeriod({
      ...emptyCareRequestForm(),
      kind: 'DayCare',
      durationMinutes: 240,
    });
    expect(post?.json).toEqual({
      kind: 'DayCare',
      place: 'OwnerHome',
      startsAt: startsAt.toISOString(),
      endsAt: endsAt.toISOString(),
      dogIds: [testDog.id],
      repeatWeekly: false,
      repeatUntil: null,
      note: '',
      targetUserId: camille.id,
      isPublished: false,
    });
  });

  it('asks for a person or the feed before sending', async () => {
    disclaimerAccepted();
    const { calls } = await open(`/care-requests/new?dogId=${testDog.id}`, formRoutes());
    await fireEvent.press(await screen.findByRole('radio', { name: /^Promenade/ }));
    await fireEvent.press(screen.getByRole('button', { name: t.care.send }));

    expect(await screen.findByText(t.care.audienceRequired)).toBeTruthy();
    expect(calls.some((call) => call.method === 'POST')).toBe(false);
  });

  it('offers « Ma zone » to publish without an area', async () => {
    disclaimerAccepted();
    await open(`/care-requests/new?dogId=${testDog.id}`, formRoutes());
    await fireEvent.press(await screen.findByRole('radio', { name: /^Promenade/ }));
    await fireEvent(screen.getByLabelText(t.care.publish), 'valueChange', true);

    await fireEvent.press(screen.getByRole('button', { name: t.care.openHomeArea }));
    await waitFor(() => expect(screen).toHavePathname('/home-area'));
  });

  it('says to wait when sending the request is rate limited (429), and keeps the form', async () => {
    disclaimerAccepted();
    await open(
      `/care-requests/new?dogId=${testDog.id}`,
      formRoutes({
        'POST /api/v1/care-requests': () => problemResponse(429, 'rate_limit.exceeded'),
      }),
    );
    await fireEvent.press(await screen.findByRole('radio', { name: /^Garde à la journée/ }));
    expect(await screen.findByText('3 balades ensemble')).toBeTruthy();
    await fireEvent.press(screen.getByRole('radio', { name: /^Camille/ }));
    await fireEvent.press(screen.getByRole('button', { name: t.care.send }));

    expect(await screen.findByTestId('action-bar-note')).toHaveTextContent(
      t.errors['rate_limit.exceeded'],
    );
    expect(screen.getByRole('button', { name: t.care.send })).toBeTruthy();
    expect(screen).toHavePathname('/care-requests/new');
  });

  it('keeps what was typed when my dogs cannot be read again', async () => {
    disclaimerAccepted();
    const read = readableUntilFail(() => [testDog]);
    await open(
      `/care-requests/new?dogId=${testDog.id}`,
      formRoutes({ 'GET /api/v1/me/dogs': read.handler }),
    );
    await fireEvent.press(await screen.findByRole('radio', { name: /^Promenade/ }));
    await fireEvent.changeText(screen.getByLabelText(t.care.note), 'Il tire un peu en laisse.');

    // Nothing the form sends reads my dogs again: coming back to the app does, after 5 minutes.
    read.fail();
    await comeBackAfter(6);
    await read.refused();

    expect(screen.getByDisplayValue('Il tire un peu en laisse.')).toBeTruthy();
    expect(screen.getByRole('radio', { name: /^Promenade/, selected: true })).toBeTruthy();
    expect(screen.getByRole('button', { name: t.care.send })).toBeTruthy();
  });

  it('shows the error, not an empty form, when my dogs were never read', async () => {
    disclaimerAccepted();
    await open(
      '/care-requests/new',
      formRoutes({ 'GET /api/v1/me/dogs': () => problemResponse(429, 'rate_limit.exceeded') }),
    );

    expect(await screen.findByText(t.errors.tooManyRequests)).toBeTruthy();
    expect(screen.queryByRole('button', { name: t.care.send })).toBeNull();
  });

  it('offers « Ma zone » when the API refuses to publish (care.home_area_required)', async () => {
    disclaimerAccepted();
    await open(
      `/care-requests/new?dogId=${testDog.id}`,
      formRoutes({
        'POST /api/v1/care-requests': () => problemResponse(409, 'care.home_area_required'),
      }),
      { user: { homeArea: area } },
    );
    await fireEvent.press(await screen.findByRole('radio', { name: /^Promenade/ }));
    expect(screen.queryByRole('button', { name: t.care.openHomeArea })).toBeNull();
    await fireEvent(screen.getByLabelText(t.care.publish), 'valueChange', true);
    expect(screen.getByText(format(t.care.publishHint, { area: 'Altkirch' }))).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: t.care.send }));

    expect(await screen.findByRole('button', { name: t.care.openHomeArea })).toBeTruthy();
    // The banner says it once, with the way out: nothing under it, nothing in the bar.
    expect(screen.getAllByText(t.care.publishNeedsArea)).toHaveLength(1);
    expect(screen.queryByTestId('action-bar-note')).toBeNull();
  });

  it('shows a refusal of a field the form does not draw above the docked button', async () => {
    disclaimerAccepted();
    await open(
      `/care-requests/new?dogId=${testDog.id}`,
      formRoutes({
        // A walk has a duration on screen, and an end only on the wire.
        'POST /api/v1/care-requests': () =>
          problemResponse(400, 'validation.failed', { errors: { EndsAt: ['bad'] } }),
      }),
      { user: { homeArea: area } },
    );
    await fireEvent.press(await screen.findByRole('radio', { name: /^Promenade/ }));
    await fireEvent(screen.getByLabelText(t.care.publish), 'valueChange', true);
    await fireEvent.press(screen.getByRole('button', { name: t.care.send }));

    expect(await screen.findByTestId('action-bar-note')).toHaveTextContent(
      t.errors['validation.failed'],
    );
  });

  it('preselects the person whose carer profile it came from', async () => {
    disclaimerAccepted();
    const hugo = publicUser({
      carerProfile: carerProfile({ isAvailable: true, careKinds: ['DayCare'] }),
    });
    await open(
      `/care-requests/new?targetUserId=${otherUser.id}`,
      formRoutes({ [`GET /api/v1/users/${otherUser.id}`]: () => ok(hugo) }),
    );
    await fireEvent.press(await screen.findByRole('radio', { name: /^Promenade/ }));
    expect(await screen.findByRole('radio', { name: otherUser.displayName })).toBeSelected();
  });
});

// ---- Who may ask

describe('« Demander une garde » for someone who owns no dog', () => {
  it('is not a form: the screen says only owners and co-owners may ask', async () => {
    disclaimerAccepted();
    await open(
      '/care-requests/new',
      formRoutes({ 'GET /api/v1/me/dogs': () => ok([dogIAmCarerOf]) }),
    );
    expect(await screen.findByText(t.care.noOwnedDogTitle)).toBeTruthy();
    expect(screen.queryByText(t.care.kindTitle)).toBeNull();
  });

  const dogPath = `/api/v1/dogs/${testDog.id}`;
  const dogRoutes = (dog = testDog): Record<string, MockHandler> => ({
    [`GET ${dogPath}`]: () => ok(dog),
    [`GET ${dogPath}/buddies`]: () => ok([]),
    [`GET ${dogPath}/invitations`]: () => ok([]),
    [`GET ${dogPath}/souvenirs`]: () => ok({ items: [], next: null }),
    [`GET ${dogPath}/photos`]: () => ok({ items: [], next: null }),
  });

  it('is absent from the dog page of a regular carer, present for its owner', async () => {
    await open(`/dogs/${testDog.id}`, dogRoutes(dogIAmCarerOf));
    await screen.findByText('Biscotte');
    expect(screen.queryByRole('button', { name: t.care.askCare })).toBeNull();
  });

  it('opens the form for the dog from its owner’s dog page', async () => {
    await open(`/dogs/${testDog.id}`, { ...dogRoutes(), ...formRoutes() });
    await fireEvent.press(await screen.findByRole('button', { name: t.care.askCare }));
    await waitFor(() => expect(screen).toHavePathname('/care-requests/new'));
  });

  it('shows on a carer profile only to the owner of a dog', async () => {
    const hugo = publicUser({
      carerProfile: carerProfile({ isAvailable: true, careKinds: ['DayCare'] }),
    });
    const profileRoutes = (dogs: unknown[]) => ({
      [`GET /api/v1/users/${otherUser.id}`]: () => ok(hugo),
      [`GET /api/v1/users/${otherUser.id}/souvenirs`]: () => ok({ items: [], next: null }),
      [`GET /api/v1/users/${otherUser.id}/photos`]: () => ok({ items: [], next: null }),
      'GET /api/v1/me/blocks': () => ok([]),
      'GET /api/v1/me/dogs': () => ok(dogs),
    });

    await open(`/users/${otherUser.id}`, profileRoutes([dogIAmCarerOf]));
    await screen.findByText(t.carer.blockTitle);
    await waitFor(() => expect(screen.queryByRole('button', { name: t.care.askCare })).toBeNull());
  });

  it('opens the form for that person from their carer profile', async () => {
    const hugo = publicUser({
      carerProfile: carerProfile({ isAvailable: true, careKinds: ['DayCare'] }),
    });
    await open(`/users/${otherUser.id}`, {
      ...formRoutes(),
      [`GET /api/v1/users/${otherUser.id}`]: () => ok(hugo),
      [`GET /api/v1/users/${otherUser.id}/souvenirs`]: () => ok({ items: [], next: null }),
      [`GET /api/v1/users/${otherUser.id}/photos`]: () => ok({ items: [], next: null }),
      'GET /api/v1/me/blocks': () => ok([]),
    });
    await fireEvent.press(await screen.findByRole('button', { name: t.care.askCare }));
    await waitFor(() => expect(screen).toHavePathname('/care-requests/new'));
  });
});

// ---- The request

describe('a request seen by its creator', () => {
  const request = careRequestFixture({ createdBy: me, dogs: [dogSummary(testDog)] });
  const path = `/api/v1/care-requests/${request.id}`;
  const routes = (): Record<string, MockHandler> => ({
    'GET /api/v1/me/dogs': () => ok([testDog]),
    [`GET ${path}`]: () => ok(request),
    [`GET ${path}/applications`]: () =>
      ok([
        candidateFixture(camille, { isFriend: true, walksTogether: 2, suggestWalkFirst: false }),
        candidateFixture(thomas),
      ]),
    [`GET /api/v1/users/${camille.id}`]: () =>
      ok(
        publicUser({
          ...camille,
          carerProfile: carerProfile({
            isAvailable: true,
            hasEnclosedGarden: true,
            housing: 'House',
          }),
        }),
      ),
    [`POST ${path}/applications/app-${camille.id}/accept`]: () =>
      ok(careApplicationFixture(camille, { status: 'Accepted' })),
    [`POST ${path}/cancel`]: () => ok({ ...request, status: 'Cancelled' }),
  });

  it('offers no « Signaler » to the creator of the request', async () => {
    await open(`/care-requests/${request.id}`, routes());
    await screen.findByText(t.care.candidatesTitle);
    await fireEvent.press(screen.getByRole('button', { name: t.care.requestActionsA11y }));
    expect(await screen.findByRole('menuitem', { name: t.care.cancelRequest })).toBeTruthy();
    expect(screen.queryByRole('menuitem', { name: t.report.action })).toBeNull();
  });

  it('lists the ranked candidates with what links us and their carer profile', async () => {
    await open(`/care-requests/${request.id}`, routes());

    expect(await screen.findByText(t.care.candidatesTitle)).toBeTruthy();
    expect(await screen.findByText('Camille')).toBeTruthy();
    expect(screen.getByText('2 balades ensemble')).toBeTruthy();
    expect(await screen.findByText(t.care.garden)).toBeTruthy();
    expect(screen.getByText('Maison')).toBeTruthy();
    // The stranger gets the quiet advice to meet on a walk first; the friend does not.
    expect(screen.getAllByText(t.care.walkFirst)).toHaveLength(1);
    await fireEvent.press(screen.getByRole('button', { name: t.care.proposeWalk }));
    await waitFor(() => expect(screen).toHavePathname('/walks/new'));
  });

  it('accepts an application after a confirmation, then reads the request again', async () => {
    const alert = jest.spyOn(Alert, 'alert');
    const { calls } = await open(`/care-requests/${request.id}`, routes());
    const accept = format(t.care.accept, { name: 'Camille' });
    await fireEvent.press(await screen.findByRole('button', { name: accept }));
    await pressAlertButton(alert, accept);

    await waitFor(() =>
      expect(
        calls.some((call) => call.path === `${path}/applications/app-${camille.id}/accept`),
      ).toBe(true),
    );
    await waitFor(() =>
      expect(calls.filter((call) => call.method === 'GET' && call.path === path).length).toBe(2),
    );
  });

  it('cancels the request after a confirmation', async () => {
    const alert = jest.spyOn(Alert, 'alert');
    const { calls } = await open(`/care-requests/${request.id}`, routes());
    await chooseFromMenu(t.care.requestActionsA11y, t.care.cancelRequest);
    await pressAlertButton(alert, t.care.cancelRequest);
    await waitFor(() => expect(calls.some((call) => call.path === `${path}/cancel`)).toBe(true));
  });
});

describe('a request screen that stays open', () => {
  const request = careRequestFixture({ createdBy: me, dogs: [dogSummary(testDog)] });
  const path = `/api/v1/care-requests/${request.id}`;
  let candidates: ReturnType<typeof candidateFixture>[];
  const routes = (): Record<string, MockHandler> => ({
    'GET /api/v1/me/dogs': () => ok([testDog]),
    [`GET ${path}`]: () => ok(request),
    [`GET ${path}/applications`]: () => ok(candidates),
    [`GET /api/v1/dogs/${testDog.id}`]: () => ok(testDog),
  });
  const reads = (calls: { method: string; path: string }[], target: string) =>
    calls.filter((call) => call.method === 'GET' && call.path === target).length;

  beforeEach(() => {
    candidates = [candidateFixture(camille)];
  });

  it('shows the applications that arrive after a pull to refresh, and reads the request again', async () => {
    const { calls } = await open(`/care-requests/${request.id}`, routes());
    await screen.findByText('Camille');
    expect(screen.queryByText('Thomas')).toBeNull();

    // Thomas applies, elsewhere.
    candidates = [candidateFixture(camille), candidateFixture(thomas)];
    const { refreshControl } = screen.getByTestId('care-request').props as {
      refreshControl: { props: { onRefresh: () => Promise<void> } };
    };
    await act(() => refreshControl.props.onRefresh());

    expect(await screen.findByText('Thomas')).toBeTruthy();
    expect(reads(calls, path)).toBe(2);
    expect(reads(calls, `${path}/applications`)).toBe(2);
  });

  it('reads the request and its applications again when the screen regains focus', async () => {
    const { calls } = await open(`/care-requests/${request.id}`, routes());
    await screen.findByText('Camille');
    await fireEvent.press(screen.getByText(testDog.name));
    await waitFor(() => expect(screen).toHavePathname(`/dogs/${testDog.id}`));

    candidates = [candidateFixture(camille), candidateFixture(thomas)];
    await act(async () => router.back());

    expect(await screen.findByText('Thomas')).toBeTruthy();
    expect(reads(calls, path)).toBe(2);
  });
});

describe('a request seen by someone else', () => {
  const pixel = { ...dogSummary(otherDog), legalCategory: 'Category1' as const };
  const path = `/api/v1/care-requests/${careRequestFixture().id}`;

  function routes(state: { request: CareRequest }, extra: Record<string, MockHandler> = {}) {
    return {
      'GET /api/v1/me/dogs': () => ok([]),
      [`GET ${path}`]: () => ok(state.request),
      ...extra,
    };
  }

  it('shows the kind, the dates, the commune only, the dogs with the leash reminder and the note', async () => {
    disclaimerAccepted();
    const state = { request: careRequestFixture({ dogs: [pixel], note: 'Il adore la balle.' }) };
    const { calls } = await open(`/care-requests/${state.request.id}`, routes(state));

    expect(await screen.findByText('Garde à la journée · Pixel')).toBeTruthy();
    // Where it happens and which commune: two fact cells, never an address.
    expect(screen.getByText(t.enums.CarePlace.CarerHome)).toBeTruthy();
    expect(screen.getByText('Vers Altkirch')).toBeTruthy();
    expect(screen.getByText(t.dog.legalReminder)).toBeTruthy();
    expect(screen.getByText('Catégorie 1 · muselière')).toBeTruthy();
    expect(screen.getByText('Il adore la balle.')).toBeTruthy();
    expect(screen.getByText(format(t.care.by, { name: otherUser.displayName }))).toBeTruthy();
    // The candidates are the creator's: never asked by someone else.
    expect(calls.some((call) => call.path.endsWith('/applications'))).toBe(false);
  });

  it('offers « Signaler » for the request, which opens the report with the name of its creator', async () => {
    const state = { request: careRequestFixture({ note: 'Il adore la balle.' }) };
    await open(`/care-requests/${state.request.id}`, routes(state));

    await chooseFromMenu(t.care.requestActionsA11y, t.report.action);

    await waitFor(() => expect(screen).toHavePathname('/report'));
    expect(screen).toHaveSearchParams({
      kind: 'careRequest',
      id: state.request.id,
      name: otherUser.displayName,
    });
    expect(
      await screen.findByText(format(t.report.subjectCareRequest, { name: otherUser.displayName })),
    ).toBeTruthy();
  });

  it('shows the disclaimer before proposing my help, then sends my message, then lets me withdraw', async () => {
    const alert = jest.spyOn(Alert, 'alert');
    const state = { request: careRequestFixture() };
    const mine = careApplicationFixture(me, { message: 'Je connais bien les border collies.' });
    const { calls } = await open(
      `/care-requests/${state.request.id}`,
      routes(state, {
        [`POST ${path}/applications`]: () => {
          state.request = { ...state.request, myApplication: mine };
          return jsonResponse(mine, 201);
        },
        [`DELETE ${path}/applications/${mine.id}`]: () => {
          state.request = { ...state.request, myApplication: { ...mine, status: 'Withdrawn' } };
          return noContent();
        },
      }),
    );

    expect(await screen.findByText(t.care.disclaimer)).toBeTruthy();
    expect(screen.queryByRole('button', { name: t.care.help })).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: t.care.disclaimerAccept }));

    await fireEvent.changeText(
      await screen.findByLabelText(t.care.helpMessage),
      'Je connais bien les border collies.',
    );
    await fireEvent.press(screen.getByRole('button', { name: t.care.help }));
    expect(
      await screen.findByText(format(t.care.myApplication, { status: 'En attente' })),
    ).toBeTruthy();
    expect(calls.find((call) => call.path === `${path}/applications`)?.json).toEqual({
      message: 'Je connais bien les border collies.',
    });

    await chooseFromMenu(t.care.requestActionsA11y, t.care.withdraw);
    await pressAlertButton(alert, t.care.withdrawConfirm);
    expect(
      await screen.findByText(format(t.care.myApplication, { status: 'Retirée' })),
    ).toBeTruthy();
    expect(calls.some((call) => call.method === 'DELETE')).toBe(true);
  });

  it('explains a refusal of the API (care.not_open)', async () => {
    disclaimerAccepted();
    const state = { request: careRequestFixture() };
    await open(
      `/care-requests/${state.request.id}`,
      routes(state, { [`POST ${path}/applications`]: () => problemResponse(409, 'care.not_open') }),
    );
    await fireEvent.press(await screen.findByRole('button', { name: t.care.help }));
    expect(await screen.findByText(t.errors['care.not_open'])).toBeTruthy();
  });

  /** Types a message, has my help refused, then the request read again and refused with `status`. */
  async function refusedThenUnreadable(status: number, code: string) {
    disclaimerAccepted();
    const read = readableUntilFail(() => careRequestFixture());
    await open(`/care-requests/${careRequestFixture().id}`, {
      ...routes({ request: careRequestFixture() }),
      [`GET ${path}`]: read.handler,
      [`POST ${path}/applications`]: () => problemResponse(409, 'care.not_open'),
    });
    await fireEvent.changeText(await screen.findByLabelText(t.care.helpMessage), 'Je peux aider.');

    read.fail(status, code);
    await fireEvent.press(screen.getByRole('button', { name: t.care.help }));
    await read.refused();
  }

  it('keeps my message and the refusal when the request cannot be read again', async () => {
    await refusedThenUnreadable(429, 'rate_limit.exceeded');

    expect(screen.getByDisplayValue('Je peux aider.')).toBeTruthy();
    expect(screen.getByText(t.errors['care.not_open'])).toBeTruthy();
    expect(screen.getByRole('button', { name: t.care.help })).toBeTruthy();
  });

  it('still says the request is gone when reading it again answers so', async () => {
    await refusedThenUnreadable(404, 'care.not_found');

    expect(screen.getByText(t.care.requestNotFoundTitle)).toBeTruthy();
    expect(screen.queryByRole('button', { name: t.care.help })).toBeNull();
  });

  it('shows the error when the request was never read', async () => {
    await open(`/care-requests/${careRequestFixture().id}`, {
      [`GET ${path}`]: () => problemResponse(429, 'rate_limit.exceeded'),
    });

    expect(await screen.findByText(t.errors.tooManyRequests)).toBeTruthy();
    expect(screen.queryByRole('button', { name: t.care.help })).toBeNull();
  });

  it('lets the person I invited accept, after a confirmation', async () => {
    disclaimerAccepted();
    const alert = jest.spyOn(Alert, 'alert');
    const invitation = careApplicationFixture(me, { origin: 'Invited' });
    const state = {
      request: careRequestFixture({ isPublished: false, target: me, myApplication: invitation }),
    };
    const { calls } = await open(
      `/care-requests/${state.request.id}`,
      routes(state, {
        [`POST ${path}/applications/${invitation.id}/accept`]: () =>
          ok({ ...invitation, status: 'Accepted' }),
      }),
    );

    expect(await screen.findByText(format(t.care.myInvitation, { name: 'Hugo' }))).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: t.care.acceptInvitation }));
    await pressAlertButton(alert, t.care.acceptInvitation);
    await waitFor(() =>
      expect(
        calls.some((call) => call.path === `${path}/applications/${invitation.id}/accept`),
      ).toBe(true),
    );
  });
});

// ---- The care

describe('a care', () => {
  const ongoing = careFixture({
    startsAt: new Date(Date.now() - 3_600_000).toISOString(),
    endsAt: new Date(Date.now() + 3_600_000).toISOString(),
  });
  const path = `/api/v1/cares/${ongoing.id}`;

  it('says who looks after which dog and that it is in progress, and cancels it with a reason', async () => {
    const alert = jest.spyOn(Alert, 'alert');
    let current = ongoing;
    const { calls } = await open(`/cares/${ongoing.id}`, {
      'GET /api/v1/me/dogs': () => ok([testDog]),
      [`GET ${path}`]: () => ok(current),
      [`POST ${path}/cancel`]: () => {
        current = { ...ongoing, status: 'Cancelled', cancelledBy: me, cancelReason: 'Imprévu' };
        return ok(current);
      },
    });

    expect(await screen.findByText(t.care.statusOngoing)).toBeTruthy();
    expect(
      screen.getByText(format(t.care.carerLine, { name: otherUser.displayName })),
    ).toBeTruthy();
    expect(screen.getByText(testDog.name)).toBeTruthy();

    await chooseFromMenu(t.care.careActionsA11y, t.care.cancelCare);
    await fireEvent.changeText(screen.getByLabelText(t.care.cancelReasonLabel), 'Imprévu');
    // Who is told is written above the button, which cancels in one step.
    expect(
      screen.getByText(format(t.care.cancelCareMessage, { name: otherUser.displayName })),
    ).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: t.care.cancelConfirm }));

    expect(await screen.findByText(t.enums.CareStatus.Cancelled)).toBeTruthy();
    const cancellations = calls.filter((call) => call.path === `${path}/cancel`);
    expect(cancellations.map((call) => call.json)).toEqual([{ reason: 'Imprévu' }]);
    expect(alert).not.toHaveBeenCalled();
  });

  it('offers no cancellation once it is completed', async () => {
    await open(`/cares/${ongoing.id}`, {
      'GET /api/v1/me/dogs': () => ok([testDog]),
      [`GET ${path}`]: () => ok({ ...ongoing, status: 'Completed' }),
    });
    expect(await screen.findByText(t.enums.CareStatus.Completed)).toBeTruthy();
    expect(screen.queryByRole('button', { name: t.care.careActionsA11y })).toBeNull();
  });
});

// ---- Layout (charter 5.1)

describe('the care detail layout', () => {
  const path = `/api/v1/care-requests/${careRequestFixture().id}`;

  it('docks « Proposer mon aide » as the one primary action, with the disclaimer not yet in the way', async () => {
    disclaimerAccepted();
    const request = careRequestFixture();
    await open(`/care-requests/${request.id}`, {
      'GET /api/v1/me/dogs': () => ok([]),
      [`GET ${path}`]: () => ok(request),
    });
    await screen.findByLabelText(t.care.helpMessage);
    const primary = screen.getByTestId('action-bar-primary');
    expect(primary).toBe(screen.getByRole('button', { name: t.care.help }));
  });

  it('has no docked bar for the creator, nor while the disclaimer is shown', async () => {
    const request = careRequestFixture({ createdBy: me, dogs: [dogSummary(testDog)] });
    await open(`/care-requests/${request.id}`, {
      'GET /api/v1/me/dogs': () => ok([testDog]),
      [`GET ${path}`]: () => ok(request),
      [`GET ${path}/applications`]: () => ok([]),
    });
    await screen.findByText(t.care.candidatesTitle);
    expect(screen.queryByTestId('action-bar-primary')).toBeNull();
  });

  it('shows the disclaimer as the one primary of the screen, before the docked bar', async () => {
    const request = careRequestFixture();
    await open(`/care-requests/${request.id}`, {
      'GET /api/v1/me/dogs': () => ok([]),
      [`GET ${path}`]: () => ok(request),
    });
    expect(await screen.findByText(t.care.disclaimer)).toBeTruthy();
    expect(screen.queryByTestId('action-bar-primary')).toBeNull();
    expect(screen.getAllByRole('button', { name: t.care.disclaimerAccept })).toHaveLength(1);
  });

  it('puts the other actions of the request in the « … » menu: report, withdraw, decline', async () => {
    disclaimerAccepted();
    const invitation = careApplicationFixture(me, { origin: 'Invited' });
    const request = careRequestFixture({
      isPublished: false,
      target: me,
      myApplication: invitation,
    });
    await open(`/care-requests/${request.id}`, {
      'GET /api/v1/me/dogs': () => ok([]),
      [`GET ${path}`]: () => ok(request),
    });
    await screen.findByText(format(t.care.myInvitation, { name: 'Hugo' }));
    // The accept is the docked primary; refusing is in the menu, with « Signaler ».
    expect(screen.getByTestId('action-bar-primary')).toBe(
      screen.getByRole('button', { name: t.care.acceptInvitation }),
    );
    expect(screen.queryByRole('button', { name: t.care.declineInvitation })).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: t.care.requestActionsA11y }));
    expect(await screen.findByRole('menuitem', { name: t.care.declineInvitation })).toBeTruthy();
    expect(screen.getByRole('menuitem', { name: t.report.action })).toBeTruthy();
  });

  it('draws the facts of a care as quiet cells and has no primary action', async () => {
    const ongoing = careFixture({
      startsAt: new Date(Date.now() - 3_600_000).toISOString(),
      endsAt: new Date(Date.now() + 3_600_000).toISOString(),
    });
    await open(`/cares/${ongoing.id}`, {
      'GET /api/v1/me/dogs': () => ok([testDog]),
      [`GET /api/v1/cares/${ongoing.id}`]: () => ok(ongoing),
    });
    expect(await screen.findByLabelText(new RegExp(`^${t.care.factPlace} : `))).toBeTruthy();
    expect(screen.queryByTestId('action-bar-primary')).toBeNull();
  });
});

// ---- Feed and dog page

describe('the care request in the feed', () => {
  it('shows « Hugo cherche une garde » with the dates, the commune, our walks and « Proposer mon aide »', async () => {
    const summary = careRequestFixture({ startsAt: careInDays(2, 9), endsAt: careInDays(2, 17) });
    const item: FeedItem = {
      kind: 'CareRequest',
      occurredAt: new Date().toISOString(),
      souvenir: null,
      walk: null,
      dog: null,
      areaLabel: null,
      careRequest: summary,
    };
    await open('/feed', {
      'GET /api/v1/feed': () => ok({ items: [item], next: null }),
      [`GET /api/v1/users/${otherUser.id}`]: () =>
        ok(
          publicUser({
            socialProof: {
              mutualFriendCount: 0,
              mutualFriends: [],
              walksTogether: 3,
              friendsWhoWalkedWith: { count: 0, friends: [] },
            },
          }),
        ),
      [`GET /api/v1/care-requests/${summary.id}`]: () => ok(summary),
      'GET /api/v1/me/dogs': () => ok([]),
    });

    expect(await screen.findByText(format(t.care.feedTitleCare, { name: 'Hugo' }))).toBeTruthy();
    expect(screen.getByText(format(t.care.areaLabel, { area: 'Altkirch' }))).toBeTruthy();
    expect(await screen.findByText('Vous avez fait 3 balades ensemble')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: new RegExp(`^${t.care.help}`) }));
    await waitFor(() => expect(screen).toHavePathname(`/care-requests/${summary.id}`));
  });
});

describe('the dog page during a care', () => {
  it('shows « En garde chez {prénom} » and the « Garde en cours » pill of the carer', async () => {
    const dogPath = `/api/v1/dogs/${testDog.id}`;
    const ongoing = careFixture({
      startsAt: new Date(Date.now() - 3_600_000).toISOString(),
      endsAt: new Date(Date.now() + 3_600_000).toISOString(),
    });
    await open(`/dogs/${testDog.id}`, {
      [`GET ${dogPath}`]: () => ok(testDog),
      [`GET ${dogPath}/buddies`]: () => ok([]),
      [`GET ${dogPath}/invitations`]: () => ok([]),
      [`GET ${dogPath}/souvenirs`]: () => ok({ items: [], next: null }),
      [`GET ${dogPath}/photos`]: () => ok({ items: [], next: null }),
      'GET /api/v1/me/cares': () => ok([ongoing]),
    });

    expect(await screen.findByText(/^En garde chez Hugo jusqu’au /)).toBeTruthy();
    expect(screen.getByText(t.dog.roleOneOffCarer)).toBeTruthy();
    expect(screen.getByText(otherUser.displayName)).toBeTruthy();
  });
});
