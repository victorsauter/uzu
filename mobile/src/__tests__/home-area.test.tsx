import * as Location from 'expo-location';
import { act, fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';
import { Alert, StyleSheet } from 'react-native';

import { sessionStore } from '@/auth/sessionStore';
import { formatDistance } from '@/lib/geo';
import { format, t } from '@/strings';
import { authResponse, testUser } from '@/test/fixtures';
import { mockApi, ok, problemResponse } from '@/test/mockApi';
import { pressHeaderItem, topHeader } from '@/test/nodes';
import { lightTheme } from '@/theme';

const APP_DIR = './src/app';
const areaPath = '/api/v1/me/home-area';

/** Where the person puts the pin; what the server answers is another point, the cell centre. */
const sent = { latitude: 47.51234, longitude: 7.16789 };
const cell = { label: 'Seppois-le-Haut', latitude: 47.5, longitude: 7.15, radiusMeters: 1414 };

const secureStore = () =>
  (jest.requireMock('expo-secure-store') as { __store: Map<string, string> }).__store;

/** The person touches the map: the pin goes there. */
async function placePin(coordinate = sent) {
  await fireEvent(screen.getByTestId('meeting-point-map'), 'press', {
    nativeEvent: { coordinate },
  });
}

function refuseLocation() {
  jest
    .mocked(Location.requestForegroundPermissionsAsync)
    .mockResolvedValueOnce({ granted: false, status: 'denied' } as never);
  jest
    .mocked(Location.getForegroundPermissionsAsync)
    .mockResolvedValue({ granted: false, status: 'denied' } as never);
}

/** `GET /me` answers my profile with the given area. */
const meRoute = (homeArea: typeof cell | null) => ({
  'GET /api/v1/me': () => ok({ ...testUser, homeArea }),
});

async function openArea(homeArea: typeof cell | null = null) {
  await sessionStore.set(authResponse({ user: { homeArea } }));
  await renderRouter(APP_DIR, { initialUrl: '/home-area' });
}

afterEach(async () => {
  jest
    .mocked(Location.getForegroundPermissionsAsync)
    .mockResolvedValue({ granted: true, status: 'granted' } as never);
  await act(() => sessionStore.clear());
  jest.restoreAllMocks();
});

describe('setting my area', () => {
  it('explains what is stored and shown, and proposes the commune from the phone geocoder', async () => {
    jest.mocked(Location.reverseGeocodeAsync).mockResolvedValue([{ city: 'Altkirch' }] as never);
    mockApi(meRoute(null));
    await openArea();

    expect(await screen.findByText(t.homeArea.intro)).toBeTruthy();
    expect(screen.getByText(t.homeArea.privacyTitle)).toBeTruthy();
    for (const line of t.homeArea.privacy) expect(screen.getByText(line)).toBeTruthy();
    expect(screen.getByLabelText(t.homeArea.mapA11y)).toBeTruthy();
    // The house of a carer on the map tab, not the paw of a walk.
    const pin = screen.getByTestId('picker-pin', { includeHiddenElements: true });
    expect(StyleSheet.flatten(pin.props.style).backgroundColor).toBe(lightTheme.colors.pinCarer);
    // The phone's position (Altkirch in the tests) is the starting point: its commune is proposed.
    await waitFor(() =>
      expect(screen.getByLabelText(t.homeArea.label).props.value).toBe('Altkirch'),
    );
    expect(Location.reverseGeocodeAsync).toHaveBeenCalledWith({
      latitude: 47.6234,
      longitude: 7.2376,
    });
  });

  it('sends the position once, then shows only the circle the server answers', async () => {
    jest.mocked(Location.reverseGeocodeAsync).mockResolvedValue([{ city: cell.label }] as never);
    const { calls } = mockApi({
      ...meRoute(null),
      [`PUT ${areaPath}`]: () => ok(cell),
    });
    await openArea();
    await screen.findByLabelText(t.homeArea.mapA11y);
    await placePin();
    await waitFor(() =>
      expect(screen.getByLabelText(t.homeArea.label).props.value).toBe(cell.label),
    );

    await fireEvent.press(screen.getByRole('button', { name: t.homeArea.save }));

    expect(
      await screen.findByText(format(t.homeArea.savedLabel, { label: cell.label })),
    ).toBeTruthy();
    const puts = calls.filter((call) => call.method === 'PUT');
    expect(puts).toHaveLength(1);
    expect(puts[0]!.json).toEqual({ ...sent, label: cell.label });

    // What is drawn is the cell centre and its radius, not the point that was sent.
    const circle = screen.getByTestId('map-circle');
    expect(circle.props.center).toEqual({ latitude: cell.latitude, longitude: cell.longitude });
    expect(circle.props.radius).toBe(cell.radiusMeters);
    expect(screen.queryByTestId('map-marker')).toBeNull();
    expect(screen.queryByTestId('meeting-point-map')).toBeNull();
    expect(
      screen.getByText(
        format(t.homeArea.circleNote, { radius: formatDistance(cell.radiusMeters) }),
      ),
    ).toBeTruthy();

    // Nowhere in the screen: not the point that was sent, and no coordinate written as text.
    const everything = JSON.stringify(screen.toJSON());
    expect(everything).not.toContain('47.51234');
    expect(everything).not.toContain('7.16789');
    expect(screen.queryByText(/\b4[0-9][.,]\d/)).toBeNull();
    expect(screen.queryByText(/\b7[.,]\d{2}/)).toBeNull();
  });

  it('keeps nothing of the sent position: the session and the device store hold the answer only', async () => {
    jest.mocked(Location.reverseGeocodeAsync).mockResolvedValue([{ city: cell.label }] as never);
    mockApi({ ...meRoute(null), [`PUT ${areaPath}`]: () => ok(cell) });
    await openArea();
    await screen.findByLabelText(t.homeArea.mapA11y);
    await placePin();
    await fireEvent.press(screen.getByRole('button', { name: t.homeArea.save }));
    await screen.findByText(format(t.homeArea.savedLabel, { label: cell.label }));

    await waitFor(() => {
      const stored = [...secureStore().values()].join('\n');
      expect(stored).toContain('"radiusMeters":1414');
    });
    const stored = [...secureStore().values()].join('\n');
    expect(stored).not.toContain('47.51234');
    expect(stored).not.toContain('7.16789');
    expect(JSON.parse(stored.match(/"homeArea":(\{[^}]*\})/)![1]!)).toEqual(cell);
  });

  it('never logs the position', async () => {
    const spies = (['log', 'info', 'warn', 'error', 'debug'] as const).map((method) =>
      jest.spyOn(console, method).mockImplementation(() => {}),
    );
    mockApi({ ...meRoute(null), [`PUT ${areaPath}`]: () => ok(cell) });
    await openArea();
    await screen.findByLabelText(t.homeArea.mapA11y);
    await placePin();
    await fireEvent.press(screen.getByRole('button', { name: t.homeArea.save }));
    await screen.findByText(format(t.homeArea.savedLabel, { label: cell.label }));

    const logged = spies.flatMap((spy) => spy.mock.calls).map((args) => JSON.stringify(args));
    for (const line of logged) {
      expect(line).not.toContain('47.51234');
      expect(line).not.toContain('7.16789');
    }
  });

  it('keeps the label I typed when the pin moves afterwards', async () => {
    jest.mocked(Location.reverseGeocodeAsync).mockResolvedValue([{ city: 'Altkirch' }] as never);
    const { calls } = mockApi({ ...meRoute(null), [`PUT ${areaPath}`]: () => ok(cell) });
    await openArea();
    await waitFor(() =>
      expect(screen.getByLabelText(t.homeArea.label).props.value).toBe('Altkirch'),
    );

    await fireEvent.changeText(screen.getByLabelText(t.homeArea.label), 'Chez moi');
    jest.mocked(Location.reverseGeocodeAsync).mockResolvedValue([{ city: 'Mulhouse' }] as never);
    await placePin();
    await waitFor(() => expect(Location.reverseGeocodeAsync).toHaveBeenLastCalledWith(sent));
    expect(screen.getByLabelText(t.homeArea.label).props.value).toBe('Chez moi');

    await fireEvent.press(screen.getByRole('button', { name: t.homeArea.save }));
    await waitFor(() => expect(calls.some((c) => c.method === 'PUT')).toBe(true));
    expect(calls.find((c) => c.method === 'PUT')!.json).toEqual({ ...sent, label: 'Chez moi' });
  });

  it('lets me type the label when the geocoder fails', async () => {
    jest.mocked(Location.reverseGeocodeAsync).mockRejectedValue(new Error('unavailable'));
    const { calls } = mockApi({ ...meRoute(null), [`PUT ${areaPath}`]: () => ok(cell) });
    await openArea();

    expect(await screen.findByText(t.homeArea.labelUnavailable)).toBeTruthy();
    expect(screen.getByLabelText(t.homeArea.label).props.value).toBe('');

    await fireEvent.changeText(screen.getByLabelText(t.homeArea.label), 'Seppois');
    await fireEvent.press(screen.getByRole('button', { name: t.homeArea.save }));
    await waitFor(() => expect(calls.some((c) => c.method === 'PUT')).toBe(true));
    expect(calls.find((c) => c.method === 'PUT')!.json).toMatchObject({ label: 'Seppois' });
  });

  it('checks the label (2 to 80 characters) before sending', async () => {
    jest.mocked(Location.reverseGeocodeAsync).mockRejectedValue(new Error('unavailable'));
    const { calls } = mockApi(meRoute(null));
    await openArea();
    await screen.findByText(t.homeArea.labelUnavailable);

    await fireEvent.press(screen.getByRole('button', { name: t.homeArea.save }));
    expect(screen.getByText(format(t.homeArea.labelLength, { min: 2, max: 80 }))).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText(t.homeArea.label), 'A');
    await fireEvent.press(screen.getByRole('button', { name: t.homeArea.save }));
    expect(screen.getByText(format(t.homeArea.labelLength, { min: 2, max: 80 }))).toBeTruthy();
    expect(screen.getByLabelText(t.homeArea.label).props.maxLength).toBe(80);
    expect(calls.some((c) => c.method === 'PUT')).toBe(false);
  });

  it('shows the refusal of the API without the position', async () => {
    mockApi({
      ...meRoute(null),
      [`PUT ${areaPath}`]: () =>
        problemResponse(400, 'validation.failed', { errors: { label: ['x'] } }),
    });
    await openArea();
    await screen.findByLabelText(t.homeArea.mapA11y);
    await placePin();
    await fireEvent.changeText(screen.getByLabelText(t.homeArea.label), 'Seppois');
    await fireEvent.press(screen.getByRole('button', { name: t.homeArea.save }));

    expect(await screen.findByText(t.common.fieldInvalid)).toBeTruthy();
    expect(screen.queryByTestId('action-bar-note')).toBeNull();
    expect(screen.getByLabelText(t.homeArea.mapA11y)).toBeTruthy();
  });

  it('shows a refused position on the map field', async () => {
    mockApi({
      ...meRoute(null),
      [`PUT ${areaPath}`]: () =>
        problemResponse(400, 'validation.failed', { errors: { Latitude: ['x'] } }),
    });
    await openArea();
    await screen.findByLabelText(t.homeArea.mapA11y);
    await placePin();
    await fireEvent.changeText(screen.getByLabelText(t.homeArea.label), 'Seppois');
    await fireEvent.press(screen.getByRole('button', { name: t.homeArea.save }));

    expect(await screen.findByText(t.common.fieldInvalid)).toBeTruthy();
    expect(screen.queryByTestId('action-bar-note')).toBeNull();
  });

  it('shows a refusal without a field just above the docked button', async () => {
    mockApi({ ...meRoute(null), [`PUT ${areaPath}`]: () => problemResponse(500) });
    await openArea();
    await screen.findByLabelText(t.homeArea.mapA11y);
    await placePin();
    await fireEvent.changeText(screen.getByLabelText(t.homeArea.label), 'Seppois');
    await fireEvent.press(screen.getByRole('button', { name: t.homeArea.save }));

    expect(await screen.findByTestId('action-bar-note')).toHaveTextContent(t.errors.server);
  });
});

describe('location refused', () => {
  it('keeps the map usable: I place the pin by hand and save', async () => {
    refuseLocation();
    jest.mocked(Location.reverseGeocodeAsync).mockResolvedValue([{ city: cell.label }] as never);
    const { calls } = mockApi({ ...meRoute(null), [`PUT ${areaPath}`]: () => ok(cell) });
    await openArea();

    expect(await screen.findByText(t.homeArea.locationDenied)).toBeTruthy();
    expect(screen.getByLabelText(t.homeArea.mapA11y)).toBeTruthy();
    // Nothing is chosen yet, nothing is proposed, nothing is sent.
    expect(Location.reverseGeocodeAsync).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByRole('button', { name: t.homeArea.save }));
    expect(screen.getByText(t.homeArea.pointRequired)).toBeTruthy();
    expect(calls.some((c) => c.method === 'PUT')).toBe(false);

    await placePin();
    await waitFor(() =>
      expect(screen.getByLabelText(t.homeArea.label).props.value).toBe(cell.label),
    );
    await fireEvent.press(screen.getByRole('button', { name: t.homeArea.save }));

    expect(
      await screen.findByText(format(t.homeArea.savedLabel, { label: cell.label })),
    ).toBeTruthy();
    expect(calls.find((c) => c.method === 'PUT')!.json).toEqual({ ...sent, label: cell.label });
  });
});

describe('my saved area', () => {
  it('shows its circle and its label, with no form', async () => {
    mockApi(meRoute(cell));
    await openArea(cell);

    expect(
      await screen.findByText(format(t.homeArea.savedLabel, { label: cell.label })),
    ).toBeTruthy();
    const circle = screen.getByTestId('map-circle');
    expect(circle.props.center).toEqual({ latitude: cell.latitude, longitude: cell.longitude });
    expect(circle.props.radius).toBe(cell.radiusMeters);
    expect(screen.queryByLabelText(t.homeArea.label)).toBeNull();
    expect(Location.reverseGeocodeAsync).not.toHaveBeenCalled();
  });

  it('edits it: the form starts from the saved label, and cancelling goes back to the circle', async () => {
    mockApi(meRoute(cell));
    await openArea(cell);
    await screen.findByTestId('map-circle');
    // A page to read: its back button, and nothing to cancel.
    expect(topHeader()).toMatchObject({ title: t.homeArea.title, hideBackButton: false });
    await expect(pressHeaderItem(t.common.cancel)).rejects.toThrow();
    await fireEvent.press(screen.getByRole('button', { name: t.homeArea.edit }));

    expect(topHeader().hideBackButton).toBe(true);
    expect(screen.getByLabelText(t.homeArea.label).props.value).toBe(cell.label);
    expect(screen.getByLabelText(t.homeArea.mapA11y)).toBeTruthy();
    await pressHeaderItem(t.common.cancel);
    expect(await screen.findByTestId('map-circle')).toBeTruthy();
    // The header of the form does not stay behind.
    expect(topHeader()).toMatchObject({ title: t.homeArea.title, hideBackButton: false });
    await expect(pressHeaderItem(t.common.cancel)).rejects.toThrow();
  });

  it('replaces it with the new circle after a new save', async () => {
    const moved = { label: 'Mulhouse', latitude: 47.75, longitude: 7.34, radiusMeters: 1414 };
    jest.mocked(Location.reverseGeocodeAsync).mockResolvedValue([{ city: 'Mulhouse' }] as never);
    const { calls } = mockApi({ ...meRoute(cell), [`PUT ${areaPath}`]: () => ok(moved) });
    await openArea(cell);
    await fireEvent.press(await screen.findByRole('button', { name: t.homeArea.edit }));
    await placePin({ latitude: 47.7511, longitude: 7.3399 });
    await waitFor(() =>
      expect(screen.getByLabelText(t.homeArea.label).props.value).toBe('Mulhouse'),
    );
    await fireEvent.press(screen.getByRole('button', { name: t.homeArea.save }));

    expect(
      await screen.findByText(format(t.homeArea.savedLabel, { label: 'Mulhouse' })),
    ).toBeTruthy();
    expect(calls.find((c) => c.method === 'PUT')!.json).toEqual({
      latitude: 47.7511,
      longitude: 7.3399,
      label: 'Mulhouse',
    });
    expect(screen.getByTestId('map-circle').props.center).toEqual({
      latitude: moved.latitude,
      longitude: moved.longitude,
    });
  });

  it('removes it after a confirmation, then offers the form again', async () => {
    const alert = jest.spyOn(Alert, 'alert');
    let removed = false;
    const { calls } = mockApi({
      'GET /api/v1/me': () => ok({ ...testUser, homeArea: removed ? null : cell }),
      [`DELETE ${areaPath}`]: () => {
        removed = true;
        return new Response(null, { status: 204 });
      },
    });
    await openArea(cell);
    await fireEvent.press(await screen.findByRole('button', { name: t.homeArea.remove }));

    expect(alert.mock.calls.at(-1)![0]).toBe(t.homeArea.removeConfirmTitle);
    expect(calls.some((c) => c.method === 'DELETE')).toBe(false);
    const buttons = alert.mock.calls.at(-1)![2] as { style?: string; onPress?: () => void }[];
    await act(async () => buttons.find((b) => b.style === 'destructive')!.onPress!());

    expect(await screen.findByLabelText(t.homeArea.mapA11y)).toBeTruthy();
    expect(screen.queryByTestId('map-circle')).toBeNull();
    expect(calls.filter((c) => c.method === 'DELETE')).toHaveLength(1);
    await waitFor(() => {
      const stored = [...secureStore().values()].join('\n');
      expect(stored).not.toContain('radiusMeters');
    });
  });
});

describe('the form template', () => {
  it('docks « Enregistrer ma zone » as the only primary button, under the sections', async () => {
    mockApi(meRoute(null));
    await openArea();

    expect(await screen.findByTestId('action-bar-primary')).toHaveTextContent(t.homeArea.save);
    expect(screen.getAllByRole('button', { name: t.homeArea.save })).toHaveLength(1);
    const headers = screen.getAllByRole('header').map((node) => node.props.children);
    expect(headers).toEqual(expect.arrayContaining([t.homeArea.privacyTitle, t.homeArea.title]));
  });

  it('docks « Modifier ma zone » and draws « Supprimer ma zone » as a soft danger button', async () => {
    mockApi(meRoute(cell));
    await openArea(cell);

    expect(await screen.findByTestId('action-bar-primary')).toHaveTextContent(t.homeArea.edit);
    const remove = screen.getByRole('button', { name: t.homeArea.remove });
    const style = StyleSheet.flatten(remove.props.style);
    expect(style.backgroundColor).toBe(lightTheme.colors.dangerSoft);
  });

  it('brings « Plus tard » beside the primary button from the welcome', async () => {
    mockApi(meRoute(null));
    await sessionStore.set(authResponse({ user: { homeArea: null } }));
    await renderRouter(APP_DIR, { initialUrl: '/home-area?welcome=1' });

    expect(await screen.findByTestId('action-bar-secondary')).toHaveTextContent(t.welcome.skip);
  });
});

describe('the « Ma zone » entry', () => {
  it('opens the screen from the profile tab', async () => {
    mockApi({
      ...meRoute(null),
      'GET /api/v1/me/dogs': () => ok([]),
      'GET /api/v1/me/organizations': () => ok([]),
    });
    await sessionStore.set(authResponse());
    await renderRouter(APP_DIR, { initialUrl: '/profile' });

    await fireEvent.press(await screen.findByRole('button', { name: t.homeArea.entry }));
    await waitFor(() => expect(screen).toHavePathname('/home-area'));
    expect(await screen.findByText(t.homeArea.intro)).toBeTruthy();
  });
});
