import { act, fireEvent, renderRouter, screen, waitFor, within } from 'expo-router/testing-library';
import * as Haptics from 'expo-haptics';
import * as Location from 'expo-location';
import { Alert, Linking, Platform, StyleSheet } from 'react-native';

import type { Dog } from '@/api/types';
import { sessionStore } from '@/auth/sessionStore';
import { defaultDogSelection } from '@/components';
import { formatMeetingDay, formatSoonDay, formatTime } from '@/lib/dates';
import { format, t } from '@/strings';
import { frenchSpaces } from '@/strings/frenchSpaces';
import {
  authResponse,
  otherDog,
  otherUser,
  participant,
  testDog,
  testUser,
  walkDetail,
  walkResult,
} from '@/test/fixtures';
import { mockApi, ok, problemResponse } from '@/test/mockApi';
import { comeBackAfter, readableUntilFail } from '@/test/reread';
import { controlHeights, lightColors, spacing } from '@/theme';

const APP_DIR = './src/app';
const walk = walkDetail();
const walkPath = `/api/v1/walks/${walk.id}`;

async function signIn() {
  await sessionStore.set(authResponse());
}

afterEach(async () => {
  await act(() => sessionStore.clear());
  jest.restoreAllMocks();
});

/** Presses the destructive button of the last `Alert.alert` confirmation. */
async function confirmAlert(alert: jest.SpyInstance) {
  await waitFor(() => expect(alert).toHaveBeenCalled());
  const buttons = alert.mock.calls.at(-1)![2] as { style?: string; onPress?: () => void }[];
  await act(async () => buttons.find((b) => b.style === 'destructive')!.onPress!());
}

const searchCalls = (calls: { method: string; path: string }[]) =>
  calls.filter((c) => c.method === 'GET' && c.path.startsWith('/api/v1/walks?'));
const query = (path: string) => Object.fromEntries(new URL(`http://x${path}`).searchParams);

describe('« Balades » tab (default view: map and panel)', () => {
  it('searches around the user and lists the walks on the map and in the list', async () => {
    const { calls } = mockApi({ 'GET /api/v1/walks': () => ok([walkResult()]) });
    await signIn();
    await renderRouter(APP_DIR, { initialUrl: '/' });

    expect(await screen.findByText('Tour du lac')).toBeTruthy();
    expect(screen.getByLabelText(t.discover.mapLabel)).toBeTruthy();
    expect(screen.getAllByTestId('map-marker')).toHaveLength(1);
    const params = query(searchCalls(calls)[0]!.path);
    expect(params).toMatchObject({ lat: '47.6234', lng: '7.2376', radiusKm: '5.4', limit: '100' });
    expect(params.to).toBeDefined();
    expect(params.size).toBeUndefined();
  });

  it('follows the visible map area and the filters', async () => {
    const { calls } = mockApi({ 'GET /api/v1/walks': () => ok([]) });
    await signIn();
    await renderRouter(APP_DIR, { initialUrl: '/' });
    await waitFor(() => expect(searchCalls(calls)).toHaveLength(1));

    await fireEvent(screen.getByTestId('walks-map'), 'regionChangeComplete', {
      latitude: 45.764,
      longitude: 4.8357,
      latitudeDelta: 2,
      longitudeDelta: 2,
    });
    await waitFor(() => expect(searchCalls(calls)).toHaveLength(2));
    expect(query(searchCalls(calls)[1]!.path)).toMatchObject({
      lat: '45.764',
      lng: '4.8357',
      radiusKm: '100',
    });

    // The filters are in the « Filtres » sheet; each choice goes straight to `GET /walks`.
    await fireEvent.press(screen.getByTestId('filters-pill'));
    const sheet = await screen.findByTestId('filters-sheet');
    await fireEvent.press(within(sheet).getByRole('radio', { name: 'Grand' }));
    await fireEvent.press(within(sheet).getByRole('radio', { name: t.discover.periodAll }));
    await waitFor(() => {
      const last = query(searchCalls(calls).at(-1)!.path);
      expect(last.size).toBe('Large');
      expect(last.to).toBeUndefined();
    });
  });

  it('invites to widen the area or create a walk when there is none', async () => {
    mockApi({ 'GET /api/v1/walks': () => ok([]) });
    await signIn();
    await renderRouter(APP_DIR, { initialUrl: '/' });

    // The panel's handle says it too (« Aucune balade dans cette zone »): the message is unique.
    expect(await screen.findByText(t.discover.emptyMessage)).toBeTruthy();
    // The header button and the empty state's action both create a walk.
    await fireEvent.press(screen.getAllByRole('button', { name: t.discover.emptyAction }).at(-1)!);
    expect(await screen.findByLabelText(t.walk.title)).toBeTruthy();
    expect(screen).toHavePathname('/walks/new');
  });

  it('keeps working on a default centre when location is refused', async () => {
    jest
      .mocked(Location.requestForegroundPermissionsAsync)
      .mockResolvedValueOnce({ granted: false } as never);
    const { calls } = mockApi({ 'GET /api/v1/walks': () => ok([]) });
    await signIn();
    await renderRouter(APP_DIR, { initialUrl: '/' });

    expect(await screen.findByText(t.discover.locationDenied)).toBeTruthy();
    await waitFor(() => expect(searchCalls(calls)).toHaveLength(1));
    expect(query(searchCalls(calls)[0]!.path)).toMatchObject({ lat: '47.5339', lng: '7.1844' });
  });
});

describe('walk detail and registration', () => {
  function routes(detail = walk, myDogs = [testDog]) {
    return {
      [`GET ${walkPath}`]: () => ok(detail),
      'GET /api/v1/me/dogs': () => ok(myDogs),
    };
  }

  async function openWalk() {
    await signIn();
    await renderRouter(APP_DIR, { initialUrl: `/walks/${walk.id}` });
    await screen.findByText(walk.title);
  }

  it('shows everything about the walk, with the organizer and the participants', async () => {
    mockApi(routes(walkDetail({ participants: [participant(otherDog, 'reg-1')] })));
    await openWalk();

    expect(screen.getByText(walk.locationLabel)).toBeTruthy();
    expect(screen.getByText(walk.description)).toBeTruthy();
    expect(screen.getByText(walk.rules)).toBeTruthy();
    // The number of dogs appears in the participants section: its figure and its slots summary.
    expect(screen.getByText(`${walk.acceptedDogsCount} / ${walk.maxDogs}`)).toBeTruthy();
    // The slots draw the registered dogs (one here).
    expect(screen.getByLabelText(`1 chien sur ${walk.maxDogs}`)).toBeTruthy();
    expect(screen.queryByText(`${walk.acceptedDogsCount}/${walk.maxDogs} chiens`)).toBeNull();
    // The organizer's row, then the member's row: the person first (here the organizer too).
    expect(screen.getAllByText(otherUser.displayName)).toHaveLength(2);
    expect(screen.getByText('avec Pixel · Petit')).toBeTruthy();
    // Touching the row opens its menu: the person or the dog.
    await fireEvent.press(
      screen.getByRole('button', { name: `${otherUser.displayName}, avec Pixel, petit` }),
    );
    await fireEvent.press(screen.getByRole('menuitem', { name: 'Voir Pixel' }));
    expect(screen).toHavePathname(`/dogs/${otherDog.id}`);
  });

  it('registers on an open walk: the bar turns to « Modifier mon inscription »', async () => {
    jest.mocked(Haptics.notificationAsync).mockClear();
    let detail = walk;
    const { calls } = mockApi({
      ...routes(),
      [`GET ${walkPath}`]: () => ok(detail),
      [`POST ${walkPath}/registrations`]: () => {
        detail = walkDetail({
          acceptedDogsCount: 3,
          participants: [participant(testDog, 'reg-1', { ...otherUser, id: testUser.id })],
          myRegistrations: [{ id: 'reg-1', dogId: testDog.id, status: 'Accepted' }],
        });
        return ok([
          {
            id: 'reg-1',
            walkId: walk.id,
            dogId: testDog.id,
            userId: testUser.id,
            status: 'Accepted',
            createdAt: '',
          },
        ]);
      },
    });
    await openWalk();

    // The first dog that can come is chosen beforehand.
    await screen.findByRole('checkbox', { name: `${testDog.name}, choisi` });
    await fireEvent.press(screen.getByRole('button', { name: `Inscrire ${testDog.name}` }));

    // The button turned into the tonal « Modifier mon inscription » (#81), with the success haptic.
    expect(await screen.findByRole('button', { name: t.walk.editRegistration })).toBeTruthy();
    expect(Haptics.notificationAsync).toHaveBeenCalledWith('success');
    expect(Haptics.notificationAsync).toHaveBeenCalledTimes(1);
    expect(calls.find((c) => c.method === 'POST')!.json).toEqual({ dogIds: [testDog.id] });
    // No « Mes inscriptions »: my registration is the « Toi » row of the participants.
    expect(screen.queryByText('Mes inscriptions')).toBeNull();
    expect(within(screen.getByTestId('participant-reg-1')).getByText(t.walk.you)).toBeTruthy();
    // The dog stays in the bar, chosen (ring and check), and the line of the happy mascot gives the day.
    const dog = screen.getByRole('checkbox', { name: `${testDog.name}, inscrit` });
    expect(dog).toBeChecked();
    expect(dog).toBeEnabled();
    expect(screen.getByTestId(`dog-selector-check-${testDog.id}`)).toBeTruthy();
    expect(screen.queryByRole('button', { name: t.walk.registerIdle })).toBeNull();
    expect(screen.queryByTestId('action-bar-done')).toBeNull();
    expect(screen.getByTestId('registered-line')).toHaveTextContent(/Tu y es ! On se retrouve/);
  });

  it('registers on an approval walk: « En attente de validation »', async () => {
    mockApi({
      ...routes(walkDetail({ access: 'Approval' })),
      [`POST ${walkPath}/registrations`]: () =>
        ok([
          {
            id: 'reg-1',
            walkId: walk.id,
            dogId: testDog.id,
            userId: testUser.id,
            status: 'Pending',
            createdAt: '',
          },
        ]),
    });
    await openWalk();
    // The first dog that can come is chosen beforehand.
    await screen.findByRole('checkbox', { name: `${testDog.name}, choisi` });
    jest.mocked(Haptics.notificationAsync).mockClear();
    await fireEvent.press(screen.getByRole('button', { name: `Inscrire ${testDog.name}` }));
    expect(await screen.findByText(t.walk.registeredApproval)).toBeTruthy();
    // A request waiting for the organiser is not the success moment: no capsule, no haptic.
    expect(screen.queryByTestId('action-bar-done')).toBeNull();
    expect(Haptics.notificationAsync).not.toHaveBeenCalled();
  });

  it('opens a walk I am already in with the tonal « Modifier mon inscription » and the dated line', async () => {
    mockApi(
      routes(
        walkDetail({
          myRegistrations: [{ id: 'reg-1', dogId: testDog.id, status: 'Accepted' }],
        }),
      ),
    );
    await openWalk();
    const button = await screen.findByRole('button', { name: t.walk.editRegistration });
    // Tonal, as in the mock-up: `primarySoft` fill, `primary` label.
    expect(StyleSheet.flatten(button.props.style)).toMatchObject({
      backgroundColor: lightColors.primarySoft,
      minHeight: 52,
    });
    expect(within(button).getByText(t.walk.editRegistration)).toHaveStyle({
      color: lightColors.primary,
    });
    expect(screen.getByTestId('registered-line')).toBeTruthy();
    expect(screen.queryByTestId('action-bar-done')).toBeNull();
  });

  it('cancels from « Modifier mon inscription »: its menu, then the confirmation', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    const { calls } = mockApi({
      ...routes(
        walkDetail({
          myRegistrations: [{ id: 'reg-1', dogId: testDog.id, status: 'Accepted' }],
        }),
      ),
      [`DELETE ${walkPath}/registrations/reg-1`]: () => new Response(null, { status: 204 }),
    });
    await openWalk();
    await fireEvent.press(await screen.findByRole('button', { name: t.walk.editRegistration }), {
      nativeEvent: { pageX: 200, pageY: 780, locationX: 80, locationY: 26 },
    });
    // On the button, not at the finger: from its left edge, clear of its height (52), never over it.
    const item = screen.getByRole('menuitem', {
      name: format(t.walk.cancelRegistrationOf, { name: testDog.name }),
    });
    let panel: typeof item | null = item;
    while (panel && StyleSheet.flatten(panel.props.style)?.position !== 'absolute') {
      panel = panel.parent;
    }
    expect(StyleSheet.flatten(panel!.props.style)).toMatchObject({
      left: 200 - 80,
      top: 780 - 26 + controlHeights.lg + spacing.xs,
    });
    await fireEvent.press(
      screen.getByRole('menuitem', {
        name: format(t.walk.cancelRegistrationOf, { name: testDog.name }),
      }),
    );
    expect(alert.mock.calls[0]![0]).toBe(
      frenchSpaces(`Annuler l’inscription de ${testDog.name} ?`),
    );
    expect(alert.mock.calls[0]![1]).toBe(t.walk.cancelRegistrationMessage);
    await confirmAlert(alert);
    await waitFor(() =>
      expect(calls.some((c) => c.method === 'DELETE' && c.path.endsWith('/reg-1'))).toBe(true),
    );
  });

  it('asks to cancel when I press my registered dog in the bar', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    mockApi(
      routes(
        walkDetail({
          myRegistrations: [{ id: 'reg-1', dogId: testDog.id, status: 'Accepted' }],
        }),
      ),
    );
    await openWalk();
    await fireEvent.press(
      await screen.findByRole('checkbox', { name: `${testDog.name}, inscrit` }),
    );
    expect(alert.mock.calls[0]![0]).toBe(
      frenchSpaces(`Annuler l’inscription de ${testDog.name} ?`),
    );
    // Still registered until confirmed: the bar did not change.
    expect(screen.getByRole('button', { name: t.walk.editRegistration })).toBeTruthy();
  });

  it('cancels my registration from my row of the participants', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    const { calls } = mockApi({
      ...routes(
        walkDetail({
          acceptedDogsCount: 3,
          participants: [participant(testDog, 'reg-1', { ...otherUser, id: testUser.id })],
          myRegistrations: [{ id: 'reg-1', dogId: testDog.id, status: 'Accepted' }],
        }),
      ),
      [`DELETE ${walkPath}/registrations/reg-1`]: () => new Response(null, { status: 204 }),
    });
    await openWalk();
    await fireEvent.press(
      await screen.findByRole('button', { name: `${t.walk.you}, avec ${testDog.name}, moyen` }),
    );
    await fireEvent.press(screen.getByRole('menuitem', { name: t.walk.cancelRegistration }));
    await confirmAlert(alert);
    await waitFor(() => expect(calls.some((c) => c.method === 'DELETE')).toBe(true));
  });

  it('keeps « Modifier mon inscription » on a full walk I am in', async () => {
    mockApi(
      routes(
        walkDetail({
          acceptedDogsCount: 6,
          myRegistrations: [{ id: 'reg-1', dogId: testDog.id, status: 'Accepted' }],
        }),
      ),
    );
    await openWalk();
    const bar = within(await screen.findByTestId('registration-bar'));
    expect(bar.getByRole('button', { name: t.walk.editRegistration })).toBeTruthy();
    expect(bar.queryByRole('checkbox')).toBeNull();
  });

  it('says the day of a walk within the week by its weekday alone', async () => {
    const soon = new Date();
    soon.setDate(soon.getDate() + 3);
    soon.setHours(18, 30, 0, 0);
    mockApi(
      routes(
        walkDetail({
          startsAt: soon.toISOString(),
          myRegistrations: [{ id: 'reg-1', dogId: testDog.id, status: 'Accepted' }],
        }),
      ),
    );
    await openWalk();
    expect(await screen.findByTestId('registered-line')).toHaveTextContent(
      `Tu y es ! On se retrouve ${formatSoonDay(soon)} à 18:30.`,
    );
    expect(formatSoonDay(soon)).toMatch(/^(lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche)$/);
  });

  it('shows the organizer’s decision when I pull the page', async () => {
    let detail = walkDetail({
      access: 'Approval',
      myRegistrations: [{ id: 'reg-1', dogId: testDog.id, status: 'Pending' }],
    });
    mockApi({ ...routes(), [`GET ${walkPath}`]: () => ok(detail) });
    await openWalk();
    // My request is a row of the participants, with its status.
    expect(await screen.findByText('En attente')).toBeTruthy();
    expect(screen.queryByTestId('registered-line')).toBeNull();

    // Accepted by the organizer, elsewhere.
    detail = {
      ...detail,
      myRegistrations: [{ ...detail.myRegistrations[0]!, status: 'Accepted' }],
    };
    const { refreshControl } = screen.getByTestId('walk-detail').props as {
      refreshControl: { props: { onRefresh: () => Promise<void> } };
    };
    await act(() => refreshControl.props.onRefresh());
    expect(await screen.findByTestId('registered-line')).toBeTruthy();
    expect(screen.queryByText('En attente')).toBeNull();
  });

  it('disables dogs whose size is not allowed, with the reason', async () => {
    mockApi(routes(walkDetail({ allowedSizes: ['Small'] })));
    await openWalk();
    const choice = await screen.findByRole('checkbox', {
      name: `${testDog.name}, Gabarit non admis (Moyen)`,
    });
    expect(choice).toBeDisabled();
    expect(screen.getByRole('button', { name: t.walk.registerIdle })).toBeDisabled();
    expect(screen.getByText(t.walk.registerNone)).toBeTruthy();
  });

  it('says the walk is full instead of offering to register', async () => {
    mockApi(routes(walkDetail({ acceptedDogsCount: 6 })));
    await openWalk();
    expect(await screen.findByText(t.walk.fullHint)).toBeTruthy();
    expect(screen.queryByRole('checkbox')).toBeNull();
  });

  it.each([
    ['registration.duplicate', 409],
    ['walk.full', 409],
    ['walk.size_not_allowed', 409],
    ['walk.not_open', 409],
  ])('explains the refusal %s in French', async (code, status) => {
    mockApi({
      ...routes(),
      [`POST ${walkPath}/registrations`]: () => problemResponse(status, code),
    });
    await openWalk();
    // The first dog that can come is chosen beforehand.
    await screen.findByRole('checkbox', { name: `${testDog.name}, choisi` });
    await fireEvent.press(screen.getByRole('button', { name: `Inscrire ${testDog.name}` }));
    expect(await screen.findByText(t.errors[code as 'walk.full'])).toBeTruthy();
  });

  it('a refusal tells the screen it is out of date: the walk is read again', async () => {
    const { calls } = mockApi({
      ...routes(),
      [`POST ${walkPath}/registrations`]: () => problemResponse(409, 'walk.not_open'),
    });
    await openWalk();
    // The first dog that can come is chosen beforehand.
    await screen.findByRole('checkbox', { name: `${testDog.name}, choisi` });
    await fireEvent.press(screen.getByRole('button', { name: `Inscrire ${testDog.name}` }));
    expect(await screen.findByText(t.errors['walk.not_open'])).toBeTruthy();
    await waitFor(() =>
      expect(calls.filter((c) => c.method === 'GET' && c.path === walkPath)).toHaveLength(2),
    );
  });

  describe('when something cannot be read again', () => {
    const moka: Dog = { ...testDog, id: 'd-moka', name: 'Moka' };

    /** Adds Moka to the dog chosen beforehand: a selection that is not the default one. */
    async function chooseBoth() {
      await screen.findByRole('checkbox', { name: `${testDog.name}, choisi` });
      await fireEvent.press(screen.getByRole('checkbox', { name: /^Moka/ }));
      expect(screen.getByRole('checkbox', { name: 'Moka, choisi' })).toBeTruthy();
    }

    /** Has the registration refused, then the walk read again and refused with `status`. */
    async function refusedThenUnreadable(status: number, code: string) {
      const read = readableUntilFail(() => walk);
      mockApi({
        ...routes(walk, [testDog, moka]),
        [`GET ${walkPath}`]: read.handler,
        [`POST ${walkPath}/registrations`]: () => problemResponse(409, 'walk.not_open'),
      });
      await openWalk();
      await chooseBoth();
      read.fail(status, code);
      await fireEvent.press(screen.getByRole('button', { name: /^Inscrire/ }));
      await read.refused();
    }

    it('keeps the chosen dogs and the refusal when it is the walk', async () => {
      await refusedThenUnreadable(429, 'rate_limit.exceeded');

      expect(screen.getByText(t.errors['walk.not_open'])).toBeTruthy();
      expect(screen.getByRole('checkbox', { name: 'Moka, choisi' })).toBeTruthy();
    });

    it('still says the walk is gone when reading it again answers so', async () => {
      await refusedThenUnreadable(404, 'walk.not_found');

      expect(screen.getByText(t.walk.notFoundTitle)).toBeTruthy();
      expect(screen.queryByText(walk.title)).toBeNull();
    });

    it('keeps the chosen dogs when it is my dogs', async () => {
      const read = readableUntilFail(() => [testDog, moka]);
      mockApi({ ...routes(), 'GET /api/v1/me/dogs': read.handler });
      await openWalk();
      await chooseBoth();
      read.fail();
      await comeBackAfter(6);
      await read.refused();

      expect(screen.getByRole('checkbox', { name: 'Moka, choisi' })).toBeTruthy();
      expect(screen.getByRole('button', { name: /^Inscrire/ })).toBeTruthy();
    });

    it('shows the error in place of the bar when my dogs were never read', async () => {
      mockApi({
        ...routes(),
        'GET /api/v1/me/dogs': () => problemResponse(429, 'rate_limit.exceeded'),
      });
      await openWalk();

      expect(await screen.findByText(t.errors.tooManyRequests)).toBeTruthy();
      expect(screen.queryByRole('button', { name: /^Inscrire/ })).toBeNull();
    });
  });

  it('a blocked person gets the very same refusal as for a full walk (ADR 0037)', async () => {
    mockApi({
      ...routes(),
      [`POST ${walkPath}/registrations`]: () => problemResponse(409, 'walk.full'),
    });
    await openWalk();
    // The first dog that can come is chosen beforehand.
    await screen.findByRole('checkbox', { name: `${testDog.name}, choisi` });
    await fireEvent.press(screen.getByRole('button', { name: `Inscrire ${testDog.name}` }));
    expect(await screen.findByText('Cette balade est complète.')).toBeTruthy();
  });

  it('offers to add a dog when I have none', async () => {
    mockApi(routes(walk, []));
    await openWalk();
    expect(await screen.findByText(t.walk.noDogTitle)).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: t.walk.addDog }));
    expect(await screen.findByLabelText(t.dog.name)).toBeTruthy();
    expect(screen).toHavePathname('/dogs/new');
  });

  it('cancels my registration after confirmation', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    const { calls } = mockApi({
      ...routes(
        walkDetail({ myRegistrations: [{ id: 'reg-9', dogId: testDog.id, status: 'Pending' }] }),
      ),
      [`DELETE ${walkPath}/registrations/reg-9`]: () => new Response(null, { status: 204 }),
    });
    await openWalk();
    expect(await screen.findByText('En attente')).toBeTruthy();
    // A request waiting: the bar offers « Modifier mon inscription » too.
    await fireEvent.press(await screen.findByRole('button', { name: t.walk.editRegistration }));
    await fireEvent.press(
      screen.getByRole('menuitem', {
        name: format(t.walk.cancelRegistrationOf, { name: testDog.name }),
      }),
    );
    expect(alert.mock.calls[0]![0]).toBe(
      frenchSpaces(`Annuler l’inscription de ${testDog.name} ?`),
    );
    await confirmAlert(alert);
    await waitFor(() => expect(calls.some((c) => c.method === 'DELETE')).toBe(true));
  });

  it('shows cancelled and past walks with a banner and no registration', async () => {
    mockApi(routes(walkDetail({ status: 'Cancelled' })));
    await openWalk();
    expect(screen.getByText(t.walk.cancelledBanner)).toBeTruthy();
    expect(screen.queryByTestId('registration-bar')).toBeNull();
  });
});

describe('walk detail layout (mock-ups « Balade », issue #86)', () => {
  const weekly = walkDetail({
    repeatsWeekly: true,
    participants: [participant(otherDog, 'reg-1')],
  });

  async function open(detail = weekly, myDogs: Dog[] = [testDog]) {
    const api = mockApi({
      [`GET ${walkPath}`]: () => ok(detail),
      'GET /api/v1/me/dogs': () => ok(myDogs),
    });
    await signIn();
    await renderRouter(APP_DIR, { initialUrl: `/walks/${walk.id}` });
    await screen.findByText(detail.title);
    return api;
  }

  it('floats « Retour » over the map, the sheet rising over it with the sticker on its edge', async () => {
    await open();
    expect(screen.getByTestId('walk-map')).toBeTruthy();
    expect(within(screen.getByTestId('detail-floating-bar')).getByLabelText(t.walk.backA11y));
    const sheet = screen.getByTestId('detail-sheet');
    expect(StyleSheet.flatten(sheet.props.style)).toMatchObject({
      marginTop: -28,
      borderTopLeftRadius: 28,
      borderTopRightRadius: 28,
    });
    // « Chaque semaine » sits astride the top edge of the sheet (14 above it).
    const edge = screen.getByTestId('detail-sheet-edge');
    expect(StyleSheet.flatten(edge.props.style)).toMatchObject({ position: 'absolute', top: -14 });
    expect(within(edge).getByText(t.walk.weekly)).toBeTruthy();
  });

  describe('the map attribution on Android', () => {
    afterEach(() => {
      Platform.OS = 'ios';
    });

    it('pads the map so the Google logo shows above the sheet and the sticker of a weekly walk', async () => {
      Platform.OS = 'android';
      await open();
      // The sheet's overlap (28) and the clearance of the sticker (20).
      expect(screen.getByTestId('walk-map').props.mapPadding).toEqual({
        top: 0,
        left: 0,
        right: 0,
        bottom: 48,
      });
    });

    it('pads it by the overlap only without the sticker', async () => {
      Platform.OS = 'android';
      await open(walkDetail({ repeatsWeekly: false }));
      expect(screen.getByTestId('walk-map').props.mapPadding).toMatchObject({ bottom: 28 });
    });

    it('leaves the iOS map unpadded (Apple keeps its own mark)', async () => {
      await open();
      expect(screen.getByTestId('walk-map').props.mapPadding).toBeUndefined();
    });
  });

  it('shows the organiser as a plain row, « Organisée par » above the name, that opens the profile', async () => {
    await open();
    const row = screen.getByTestId('walk-organizer');
    // The caption first, then the name (after the avatar's initials).
    expect(row).toHaveTextContent(new RegExp(`${t.walk.organizer}${otherUser.displayName}$`));
    await fireEvent.press(
      screen.getByRole('button', {
        name: format(t.walk.organizerA11y, { name: otherUser.displayName }),
      }),
    );
    expect(screen).toHavePathname(`/users/${otherUser.id}`);
  });

  it('has one coat block, « Rendez-vous »: the long day at the left, the time at the right', async () => {
    await open();
    expect(screen.getAllByTestId(/^coat-block-/)).toHaveLength(1);
    const titleRow = within(screen.getByTestId('coat-split-title-row'));
    expect(titleRow.getByText(t.walk.meetingPointKicker)).toBeTruthy();
    // « jeudi 10 déc. »: the long weekday, the short month; the time on its own.
    const day = formatMeetingDay(weekly.startsAt);
    expect(day).toMatch(/^(lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche) \d+ \S+$/);
    expect(titleRow.getByText(day)).toBeTruthy();
    expect(titleRow.getByText(formatTime(weekly.startsAt))).toBeTruthy();
    expect(screen.queryByText(new RegExp(` · ${formatTime(weekly.startsAt)}$`))).toBeNull();
  });

  it('puts the address and « Itinéraire », with its arrow, on one row; the button opens the maps app', async () => {
    const openUrl = jest.spyOn(Linking, 'openURL').mockResolvedValue(true as never);
    await open();
    const row = within(screen.getByTestId('coat-split-text-row'));
    expect(row.getByText(weekly.locationLabel)).toBeTruthy();
    const button = row.getByRole('button', { name: t.walk.directions });
    expect(
      within(button).getByTestId('glyph-navigate', { includeHiddenElements: true }),
    ).toBeTruthy();
    await fireEvent.press(button);
    await waitFor(() => expect(openUrl).toHaveBeenCalled());
    expect(String(openUrl.mock.calls[0]![0])).toContain(String(weekly.location.latitude));
  });

  it('shows the facts as four tiles, the leash value without repeating « Laisse »', async () => {
    await open();
    const facts = within(screen.getByTestId('walk-facts'));
    expect(facts.getAllByTestId('fact-tile')).toHaveLength(4);
    for (const label of [t.walk.factSizes, t.walk.leash, t.walk.access, t.walk.duration]) {
      expect(facts.getByText(label)).toBeTruthy();
    }
    expect(facts.getByLabelText(`${t.walk.leash} : Obligatoire`)).toBeTruthy();
    expect(facts.queryByText('Laisse obligatoire')).toBeNull();
  });

  it('says « Facultative » for a walk where dogs may go off the leash', async () => {
    await open(walkDetail({ leashRule: 'OffLeashAllowed' }));
    expect(screen.getByLabelText(`${t.walk.leash} : Facultative`)).toBeTruthy();
  });

  it('shows an empty walk as « 0 / 8 », eight dashed slots and the mascot line', async () => {
    await open(walkDetail({ acceptedDogsCount: 0, maxDogs: 8, participants: [] }));
    expect(screen.getByText('0 / 8')).toBeTruthy();
    expect(screen.getAllByTestId('slot-empty')).toHaveLength(8);
    expect(screen.queryAllByTestId('slot-filled')).toHaveLength(0);
    expect(screen.getByTestId('participants-empty')).toHaveTextContent(t.walk.noParticipants);
  });

  it('orders the sections as the extra mock-up: Description, Règles, Participants, Discussion', async () => {
    await open();
    const titles = screen
      .getAllByRole('header')
      .map((node) => node.props.children)
      .filter((title) =>
        [t.walk.description, t.walk.rules, t.walk.participants, t.thread.title].includes(title),
      );
    expect(titles).toEqual([t.walk.description, t.walk.rules, t.walk.participants, t.thread.title]);
    expect(screen.getByText(weekly.description)).toBeTruthy();
    expect(screen.getByText(weekly.rules)).toBeTruthy();
    // Not joined: the discussion is only a quiet sentence, no card.
    expect(screen.getByTestId('thread-hidden-reason')).toHaveTextContent(t.thread.hiddenReason);
    expect(screen.queryByRole('button', { name: t.thread.open })).toBeNull();
  });

  it('closes a joined walk with the card « Ouvrir la discussion », which opens the thread', async () => {
    await open(
      walkDetail({
        participants: [participant(otherDog, 'reg-1')],
        myRegistrations: [{ id: 'reg-9', dogId: testDog.id, status: 'Accepted' }],
      }),
    );
    expect(screen.queryByTestId('thread-hidden-reason')).toBeNull();
    const card = screen.getByRole('button', { name: t.thread.open });
    expect(card).toHaveProp('accessibilityHint', t.thread.entryHint);
    expect(within(card).getByText(t.thread.entryHint)).toBeTruthy();
    // The 44 tonal disc with the bubble, as in the extra mock-up.
    expect(
      StyleSheet.flatten(within(card).getByTestId('thread-entry-disc').props.style),
    ).toMatchObject({ width: 44, height: 44, backgroundColor: lightColors.primarySoft });
    await fireEvent.press(card);
    expect(screen).toHavePathname(`/walks/${walk.id}/messages`);
  });

  it('docks the registration on one line, the first dog chosen: « Inscrire Biscotte »', async () => {
    await open();
    const bar = within(await screen.findByTestId('registration-bar'));
    expect(bar.getByRole('checkbox', { name: `${testDog.name}, choisi` })).toBeChecked();
    expect(bar.getByRole('button', { name: `Inscrire ${testDog.name}` })).toBeEnabled();
    // No reason line: the button is ready.
    expect(bar.queryByText(t.walk.registerPick)).toBeNull();
    expect(screen.getAllByTestId('action-bar-primary')).toHaveLength(1);

    // The member may still change the choice: unchecked, the button waits with its reason.
    await fireEvent.press(bar.getByRole('checkbox', { name: `${testDog.name}, choisi` }));
    expect(bar.getByRole('button', { name: t.walk.registerIdle })).toBeDisabled();
    expect(bar.getByText(t.walk.registerPick)).toBeTruthy();
    await fireEvent.press(bar.getByRole('checkbox', { name: testDog.name }));
    expect(bar.getByRole('button', { name: `Inscrire ${testDog.name}` })).toBeEnabled();
  });

  it('chooses the first dog that can come, never one whose size is not allowed', async () => {
    const small = { ...otherDog, id: 'dog-mine-small', myRole: 'PrimaryOwner' as const };
    const { calls } = await open(walkDetail({ allowedSizes: ['Small'] }), [testDog, small]);
    const bar = within(await screen.findByTestId('registration-bar'));
    expect(bar.getByRole('checkbox', { name: /^Biscotte, Gabarit non admis/ })).toBeDisabled();
    await fireEvent.press(bar.getByRole('button', { name: `Inscrire ${small.name}` }));
    await waitFor(() => expect(calls.some((c) => c.method === 'POST')).toBe(true));
    expect(calls.find((c) => c.method === 'POST')!.json).toEqual({ dogIds: [small.id] });
  });

  it('chooses nothing on a walk where my registration was declined', async () => {
    await open(
      walkDetail({ myRegistrations: [{ id: 'reg-9', dogId: testDog.id, status: 'Declined' }] }),
    );
    const bar = within(await screen.findByTestId('registration-bar'));
    expect(bar.getByRole('checkbox', { name: testDog.name })).not.toBeChecked();
    expect(bar.getByRole('button', { name: t.walk.registerIdle })).toBeDisabled();
  });

  it('turns the round buttons into the compact bar with the title once the map is scrolled away', async () => {
    await open();
    expect(screen.queryByTestId('detail-compact-bar')).toBeNull();
    await fireEvent.scroll(screen.getByTestId('walk-detail'), {
      nativeEvent: { contentOffset: { x: 0, y: 400 } },
    });
    const bar = within(await screen.findByTestId('detail-compact-bar'));
    expect(bar.getByText(weekly.title)).toBeTruthy();
    expect(bar.getByRole('button', { name: t.walk.backA11y })).toBeTruthy();
    expect(bar.getByRole('button', { name: t.walk.moreA11y })).toBeTruthy();
    expect(screen.queryByTestId('detail-floating-bar')).toBeNull();
    // Under the status bar, opaque enough to hide the content: 48 high on iOS, with its edge.
    expect(StyleSheet.flatten(screen.getByTestId('detail-compact-bar').props.style)).toMatchObject({
      position: 'absolute',
      top: 0,
      borderBottomWidth: 1,
      borderColor: lightColors.compactBarEdge,
    });

    await fireEvent.scroll(screen.getByTestId('walk-detail'), {
      nativeEvent: { contentOffset: { x: 0, y: 0 } },
    });
    expect(await screen.findByTestId('detail-floating-bar')).toBeTruthy();
    expect(screen.queryByTestId('detail-compact-bar')).toBeNull();
  });

  it('holds the report action in the « … » menu of a visitor', async () => {
    await open();
    await fireEvent.press(screen.getByRole('button', { name: t.walk.moreA11y }));
    expect(screen.queryByRole('menuitem', { name: t.walk.editWalk })).toBeNull();
    await fireEvent.press(screen.getByRole('menuitem', { name: t.report.action }));
    expect(screen).toHavePathname('/report');
  });

  it('draws the participants as the slots summary and member rows', async () => {
    await open();
    expect(screen.getByTestId('slots-summary')).toBeTruthy();
    expect(screen.getByTestId('participant-reg-1')).toBeTruthy();
  });
});

describe('defaultDogSelection', () => {
  const none = { myRegistrations: [], myDogsRegistrations: [] };
  const choices = [
    { id: 'a', unavailableReason: 'Gabarit non admis (Grand)' },
    { id: 'b', unavailableReason: null },
    { id: 'c' },
  ];

  it('chooses the first dog that can come', () => {
    expect(defaultDogSelection(choices, none)).toEqual(['b']);
    expect(defaultDogSelection([{ id: 'c' }], none)).toEqual(['c']);
  });

  it('chooses nothing when no dog can come', () => {
    expect(defaultDogSelection([choices[0]!], none)).toEqual([]);
    expect(defaultDogSelection([], none)).toEqual([]);
  });

  it('chooses nothing once I have a pending, accepted or declined registration, or another owner joined', () => {
    for (const status of ['Pending', 'Accepted', 'Declined'] as const) {
      expect(
        defaultDogSelection(choices, {
          myRegistrations: [{ id: 'r', dogId: 'b', status }],
          myDogsRegistrations: [],
        }),
      ).toEqual([]);
    }
    expect(
      defaultDogSelection(choices, {
        myRegistrations: [],
        myDogsRegistrations: [{ id: 'r', dogId: 'b', status: 'Pending', registeredBy: otherUser }],
      }),
    ).toEqual([]);
  });
});

it('chooses the first dog again when my only registrations were cancelled', () => {
  const choices = [{ id: 'b', unavailableReason: null }];
  expect(
    defaultDogSelection(choices, {
      myRegistrations: [{ id: 'r', dogId: 'b', status: 'Cancelled' }],
      myDogsRegistrations: [],
    }),
  ).toEqual(['b']);
});

describe('organizer tools', () => {
  const mine = (overrides = {}) =>
    walkDetail({
      isOrganizer: true,
      organizer: {
        id: testUser.id,
        displayName: testUser.displayName,
        photoUrl: null,
        photoThumbnailUrl: null,
        photoPlaceholder: null,
      },
      ...overrides,
    });

  async function openMine(detail: ReturnType<typeof mine>, extra = {}) {
    const result = mockApi({
      [`GET ${walkPath}`]: () => ok(detail),
      'GET /api/v1/me/dogs': () => ok([testDog]),
      ...extra,
    });
    await signIn();
    await renderRouter(APP_DIR, { initialUrl: `/walks/${walk.id}` });
    await screen.findByText(walk.title);
    return result;
  }

  it('accepts and declines pending requests', async () => {
    const pending = [
      participant(otherDog, 'reg-1'),
      participant({ ...otherDog, id: 'd3', name: 'Moka' }, 'reg-2'),
    ];
    const { calls } = await openMine(mine({ access: 'Approval', pendingRegistrations: pending }), {
      [`POST ${walkPath}/registrations/reg-1/accept`]: () => ok({}),
      [`POST ${walkPath}/registrations/reg-2/decline`]: () => ok({}),
    });

    await fireEvent.press(
      screen.getByRole('button', { name: `Accepter Pixel de ${otherUser.displayName}` }),
    );
    await fireEvent.press(
      screen.getByRole('button', { name: `Refuser Moka de ${otherUser.displayName}` }),
    );
    await waitFor(() =>
      expect(calls.filter((c) => c.method === 'POST').map((c) => c.path)).toEqual([
        `${walkPath}/registrations/reg-1/accept`,
        `${walkPath}/registrations/reg-2/decline`,
      ]),
    );
  });

  it('shows the API refusal of an acceptance (walk full)', async () => {
    await openMine(mine({ pendingRegistrations: [participant(otherDog, 'reg-1')] }), {
      [`POST ${walkPath}/registrations/reg-1/accept`]: () => problemResponse(409, 'walk.full'),
    });
    await fireEvent.press(
      screen.getByRole('button', { name: `Accepter Pixel de ${otherUser.displayName}` }),
    );
    expect(await screen.findByText(t.errors['walk.full'])).toBeTruthy();
  });

  it('explains an acceptance refused because the author left the organisation, and refreshes the request list', async () => {
    let detail = mine({ pendingRegistrations: [participant(otherDog, 'reg-1')] });
    const { calls } = await openMine(detail, {
      [`GET ${walkPath}`]: () => ok(detail),
      [`POST ${walkPath}/registrations/reg-1/accept`]: () => {
        // The author's registration was cancelled when they left.
        detail = mine({ pendingRegistrations: [] });
        return problemResponse(409, 'walk.members_only');
      },
    });
    await fireEvent.press(
      screen.getByRole('button', { name: `Accepter Pixel de ${otherUser.displayName}` }),
    );
    expect(await screen.findByText(t.walk.acceptNotMember)).toBeTruthy();
    // The refusal says the screen was out of date: the walk is read again and the request is gone.
    await waitFor(() => expect(screen.queryByText('Pixel')).toBeNull());
    expect(calls.filter((c) => c.method === 'GET' && c.path === walkPath).length).toBeGreaterThan(
      1,
    );
  });

  it('shows « registration.not_active » when the request was cancelled meanwhile', async () => {
    await openMine(mine({ pendingRegistrations: [participant(otherDog, 'reg-1')] }), {
      [`POST ${walkPath}/registrations/reg-1/accept`]: () =>
        problemResponse(409, 'registration.not_active'),
    });
    await fireEvent.press(
      screen.getByRole('button', { name: `Accepter Pixel de ${otherUser.displayName}` }),
    );
    expect(await screen.findByText(t.errors['registration.not_active'])).toBeTruthy();
  });

  it('removes a participant after confirmation', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    const { calls } = await openMine(mine({ participants: [participant(otherDog, 'reg-1')] }), {
      [`POST ${walkPath}/registrations/reg-1/decline`]: () => ok({}),
    });
    await fireEvent.press(
      screen.getByRole('button', { name: `${otherUser.displayName}, avec Pixel, petit` }),
    );
    await fireEvent.press(screen.getByRole('menuitem', { name: t.walk.removeFromWalk }));
    expect(alert.mock.calls[0]![0]).toBe(frenchSpaces('Retirer Pixel de la balade ?'));
    await confirmAlert(alert);
    await waitFor(() =>
      expect(calls.some((c) => c.path === `${walkPath}/registrations/reg-1/decline`)).toBe(true),
    );
  });

  it('can register their own dogs and cancel the walk after confirmation', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    let detail = mine();
    const { calls } = await openMine(detail, {
      [`GET ${walkPath}`]: () => ok(detail),
      [`POST ${walkPath}/cancel`]: () => {
        detail = mine({ status: 'Cancelled' });
        return ok(detail);
      },
    });
    expect(await screen.findByRole('checkbox', { name: `${testDog.name}, choisi` })).toBeTruthy();
    // Edit and cancel are in the « … » menu; cancelling still asks first.
    await fireEvent.press(screen.getByRole('button', { name: t.walk.moreA11y }));
    expect(screen.getByRole('menuitem', { name: t.walk.editWalk })).toBeTruthy();
    await fireEvent.press(screen.getByRole('menuitem', { name: t.walk.cancelWalk }));
    expect(alert.mock.calls[0]![1]).toBe(t.walk.cancelWalkMessage);
    await confirmAlert(alert);
    expect(await screen.findByText(t.walk.cancelledBanner)).toBeTruthy();
    expect(calls.some((c) => c.path === `${walkPath}/cancel`)).toBe(true);
    expect(screen.queryByRole('button', { name: t.walk.editWalk })).toBeNull();
  });
});

describe('« Agenda » tab, « Balades » segment', () => {
  it('switches between organised / joined and upcoming / past', async () => {
    const { calls } = mockApi({
      'GET /api/v1/me/walks': (req) => {
        const { role, when } = query(req.path);
        if (role === 'Participant' && when === 'Upcoming') {
          return ok([
            {
              ...walkResult({ title: 'Balade rejointe' }),
              myRegistrations: [{ id: 'r', dogId: 'd', status: 'Pending' }],
            },
          ]);
        }
        return ok([]);
      },
    });
    await signIn();
    await renderRouter(APP_DIR, { initialUrl: '/agenda' });
    await fireEvent.press(await screen.findByRole('radio', { name: t.agenda.walks }));

    expect(await screen.findByText(t.myWalks.emptyOrganizedTitle)).toBeTruthy();
    await fireEvent.press(screen.getByRole('radio', { name: t.myWalks.joined }));
    expect(await screen.findByText('Balade rejointe')).toBeTruthy();
    expect(screen.getByText(t.walk.pending)).toBeTruthy();
    await fireEvent.press(screen.getByRole('radio', { name: t.myWalks.past }));
    expect(await screen.findByText(t.myWalks.emptyPastTitle)).toBeTruthy();

    const asked = calls
      .filter((c) => c.path.startsWith('/api/v1/me/walks'))
      .map((c) => query(c.path));
    // « Tout » reads both lists first; the « Balades » segment then reads only the role it shows.
    expect(asked).toEqual([
      { role: 'Organizer', when: 'Upcoming' },
      { role: 'Participant', when: 'Upcoming' },
      { role: 'Participant', when: 'Past' },
    ]);
  });

  it('shows cancelled walks and invites to create one when none is organised', async () => {
    mockApi({ 'GET /api/v1/me/walks': () => ok([walkResult({ status: 'Cancelled' })]) });
    await signIn();
    await renderRouter(APP_DIR, { initialUrl: '/agenda' });
    expect(await screen.findByText(t.walk.cancelled)).toBeTruthy();
  });
});
