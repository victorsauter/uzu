import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderHook } from '@testing-library/react-native';
import { act, fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';
import type { PropsWithChildren } from 'react';
import { Alert, StyleSheet } from 'react-native';

import { useDeleteHomeArea } from '@/api/homeArea';
import { profileKeys } from '@/api/profile';
import { SessionProvider } from '@/auth';
import { sessionStore } from '@/auth/sessionStore';
import { format, t } from '@/strings';
import { authResponse, carerProfile, testUser } from '@/test/fixtures';
import { mockApi, ok, problemResponse } from '@/test/mockApi';
import { readableUntilFail } from '@/test/reread';
import { lightTheme } from '@/theme';

const APP_DIR = './src/app';
const carerPath = '/api/v1/me/carer-profile';
const area = { label: 'Seppois-le-Haut', latitude: 47.5, longitude: 7.15, radiusMeters: 1414 };

const savedProfile = carerProfile({
  isAvailable: true,
  careKinds: ['DayCare'],
  acceptedSizes: ['Small', 'Large'],
  housing: 'Apartment',
  usualDays: ['Monday', 'Friday'],
  note: 'Disponible le soir.',
  updatedAt: '2026-11-20T10:00:00Z',
});

afterEach(async () => {
  await act(() => sessionStore.clear());
  jest.restoreAllMocks();
});

async function openCarer(
  options: {
    profile?: ReturnType<typeof carerProfile>;
    homeArea?: typeof area | null;
    routes?: Parameters<typeof mockApi>[0];
  } = {},
) {
  const homeArea = options.homeArea === undefined ? null : options.homeArea;
  const { calls } = mockApi({
    'GET /api/v1/me': () => ok({ ...testUser, homeArea }),
    [`GET ${carerPath}`]: () => ok(options.profile ?? carerProfile()),
    ...options.routes,
  });
  await sessionStore.set(authResponse({ user: { homeArea } }));
  await renderRouter(APP_DIR, { initialUrl: '/carer-profile' });
  await screen.findByRole('switch', { name: t.carer.available });
  return calls;
}

const chip = (name: string) => screen.getByRole('checkbox', { name });
const putBody = (calls: { method: string; json?: unknown }[]) =>
  calls.find((call) => call.method === 'PUT')?.json;

describe('« Je peux garder des chiens »', () => {
  it('starts from the empty profile the API answers when there is none', async () => {
    await openCarer();

    expect(screen.getByText(t.carer.intro)).toBeTruthy();
    expect(screen.getByRole('switch', { name: t.carer.available }).props.value).toBe(false);
    expect(screen.getByText(t.carer.availableHint)).toBeTruthy();
    // Nothing to fill in while I am not available, and nothing to delete.
    expect(screen.queryByText(t.carer.kinds)).toBeNull();
    expect(screen.queryByRole('button', { name: t.carer.remove })).toBeNull();
  });

  it('shows the fields once available, with every label in French and the week from Monday', async () => {
    await openCarer();
    await fireEvent(screen.getByRole('switch', { name: t.carer.available }), 'valueChange', true);

    // The hint follows the switch: it no longer says « Désactivé » once on.
    expect(screen.getByText(t.carer.availableOnHint)).toBeTruthy();
    expect(screen.queryByText(t.carer.availableHint)).toBeNull();

    for (const label of ['Promenade', 'Garde à la journée', 'Garde avec nuits']) {
      expect(chip(label)).toBeTruthy();
    }
    expect(chip('Chez le gardien')).toBeTruthy();
    expect(chip('Chez le propriétaire')).toBeTruthy();
    for (const label of ['Petit', 'Moyen', 'Grand']) expect(chip(label)).toBeTruthy();
    for (const label of ['Maison', 'Appartement', 'Autre']) {
      expect(screen.getByRole('radio', { name: label })).toBeTruthy();
    }
    const days = ['Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi', 'Dimanche'];
    const shown = screen
      .getAllByRole('checkbox')
      .map((node) => node.props.accessibilityLabel as string)
      .filter((label) => days.includes(label));
    expect(shown).toEqual(days);
  });

  it('requires a care kind and a size when available, and sends nothing', async () => {
    const calls = await openCarer();
    await fireEvent(screen.getByRole('switch', { name: t.carer.available }), 'valueChange', true);

    await fireEvent.press(screen.getByRole('button', { name: t.carer.save }));

    expect(await screen.findByText(t.carer.kindsRequired)).toBeTruthy();
    expect(screen.getByText(t.carer.sizesRequired)).toBeTruthy();
    expect(calls.some((call) => call.method === 'PUT')).toBe(false);

    // Choosing one of each clears the messages.
    await fireEvent.press(chip('Garde à la journée'));
    await fireEvent.press(chip('Petit'));
    expect(screen.queryByText(t.carer.kindsRequired)).toBeNull();
    expect(screen.queryByText(t.carer.sizesRequired)).toBeNull();
  });

  it('replaces the whole profile with what I filled in', async () => {
    const calls = await openCarer({
      homeArea: area,
      routes: { [`PUT ${carerPath}`]: () => ok(savedProfile) },
    });
    await fireEvent(screen.getByRole('switch', { name: t.carer.available }), 'valueChange', true);
    await fireEvent.press(chip('Garde à la journée'));
    await fireEvent.press(chip('Garde avec nuits'));
    await fireEvent.press(chip('Chez le gardien'));
    await fireEvent.press(chip('Petit'));
    await fireEvent.press(chip('Grand'));
    await fireEvent.press(screen.getByRole('radio', { name: 'Maison' }));
    await fireEvent(screen.getByRole('switch', { name: t.carer.garden }), 'valueChange', true);
    await fireEvent.changeText(screen.getByLabelText(t.carer.otherAnimals), ' Un chat ');
    await fireEvent.press(chip('Samedi'));
    await fireEvent.press(chip('Lundi'));
    await fireEvent.changeText(screen.getByLabelText(t.carer.note), ' Disponible le soir. ');
    await fireEvent(screen.getByRole('switch', { name: t.carer.showOnMap }), 'valueChange', true);
    await fireEvent.press(screen.getByRole('button', { name: t.carer.save }));

    await waitFor(() => expect(putBody(calls)).toBeDefined());
    expect(putBody(calls)).toEqual({
      isAvailable: true,
      showOnMap: true,
      careKinds: ['DayCare', 'OvernightCare'],
      places: ['CarerHome'],
      acceptedSizes: ['Small', 'Large'],
      housing: 'House',
      hasEnclosedGarden: true,
      otherAnimals: 'Un chat',
      usualDays: ['Monday', 'Saturday'],
      note: 'Disponible le soir.',
    });
  });

  it('starts from my saved profile, and clears the housing with a second touch', async () => {
    const calls = await openCarer({
      profile: savedProfile,
      routes: { [`PUT ${carerPath}`]: () => ok(savedProfile) },
    });

    expect(screen.getByRole('switch', { name: t.carer.available }).props.value).toBe(true);
    expect(chip('Garde à la journée')).toBeChecked();
    expect(chip('Petit')).toBeChecked();
    expect(chip('Moyen')).not.toBeChecked();
    expect(screen.getByRole('radio', { name: 'Appartement' })).toBeChecked();
    expect(chip('Vendredi')).toBeChecked();
    expect(screen.getByDisplayValue('Disponible le soir.')).toBeTruthy();

    await fireEvent.press(screen.getByRole('radio', { name: 'Appartement' }));
    await fireEvent.press(screen.getByRole('button', { name: t.carer.save }));

    await waitFor(() => expect(putBody(calls)).toBeDefined());
    expect(putBody(calls)).toMatchObject({ housing: null, careKinds: ['DayCare'] });
  });

  it('saves without a kind or a size when I am not available', async () => {
    const calls = await openCarer({
      profile: savedProfile,
      routes: { [`PUT ${carerPath}`]: () => ok(carerProfile()) },
    });
    await fireEvent(screen.getByRole('switch', { name: t.carer.available }), 'valueChange', false);
    await fireEvent.press(screen.getByRole('button', { name: t.carer.save }));

    // The fields are hidden while unavailable, so the request keeps what was chosen.
    await waitFor(() => expect(putBody(calls)).toBeDefined());
    expect(putBody(calls)).toMatchObject({ isAvailable: false });
  });

  it('shows a French message above the docked button when the API refuses', async () => {
    await openCarer({
      profile: savedProfile,
      routes: { [`PUT ${carerPath}`]: () => problemResponse(409, 'carer.home_area_required') },
    });
    await fireEvent.press(screen.getByRole('button', { name: t.carer.save }));

    expect(await screen.findByTestId('action-bar-note')).toHaveTextContent(
      t.errors['carer.home_area_required'],
    );
  });

  it('puts the server validation on the right field', async () => {
    await openCarer({
      profile: savedProfile,
      routes: {
        [`PUT ${carerPath}`]: () =>
          problemResponse(400, 'validation.failed', { errors: { acceptedSizes: ['required'] } }),
      },
    });
    await fireEvent.press(screen.getByRole('button', { name: t.carer.save }));

    expect(await screen.findByText(t.common.fieldInvalid)).toBeTruthy();
    expect(screen.queryByTestId('action-bar-note')).toBeNull();
  });

  it('is cut into sections, with « Facultatif » on the optional fields and nowhere else', async () => {
    await openCarer({ profile: savedProfile });

    const headers = screen.getAllByRole('header').map((node) => node.props.children);
    expect(headers).toEqual(
      expect.arrayContaining([
        t.carer.sectionCare,
        t.carer.sectionHome,
        t.carer.sectionWhen,
        t.carer.sectionVisibility,
      ]),
    );
    // places, housing, other animals, days, note
    expect(screen.getAllByText(t.common.optional)).toHaveLength(5);
    expect(screen.queryByText(/facultatif/)).toBeNull();
  });

  it('docks « Enregistrer » as the only primary button, and draws the removal as a soft danger button', async () => {
    await openCarer({ profile: savedProfile });

    expect(screen.getByTestId('action-bar-primary')).toHaveTextContent(t.carer.save);
    expect(screen.getAllByRole('button', { name: t.carer.save })).toHaveLength(1);
    const remove = screen.getByRole('button', { name: t.carer.remove });
    expect(StyleSheet.flatten(remove.props.style).backgroundColor).toBe(
      lightTheme.colors.dangerSoft,
    );
  });

  it('deletes the profile after a confirmation', async () => {
    const alert = jest.spyOn(Alert, 'alert');
    const calls = await openCarer({
      profile: savedProfile,
      routes: { [`DELETE ${carerPath}`]: () => new Response(null, { status: 204 }) },
    });

    await fireEvent.press(screen.getByRole('button', { name: t.carer.remove }));
    expect(alert).toHaveBeenCalledWith(
      t.carer.removeConfirmTitle,
      t.carer.removeConfirmMessage,
      expect.any(Array),
    );
    expect(calls.some((call) => call.method === 'DELETE')).toBe(false);

    const confirm = (alert.mock.calls[0]?.[2] ?? []).find(
      (button) => button.text === t.carer.removeConfirm,
    );
    await act(async () => confirm?.onPress?.());
    await waitFor(() => expect(calls.some((call) => call.method === 'DELETE')).toBe(true));
  });

  it('keeps the profile when the confirmation is cancelled', async () => {
    const alert = jest.spyOn(Alert, 'alert');
    const calls = await openCarer({ profile: savedProfile });

    await fireEvent.press(screen.getByRole('button', { name: t.carer.remove }));
    const cancel = (alert.mock.calls[0]?.[2] ?? []).find(
      (button) => button.text === t.common.cancel,
    );
    await act(async () => cancel?.onPress?.());

    expect(calls.some((call) => call.method === 'DELETE')).toBe(false);
  });

  it('keeps what was typed and the refusal when the profile cannot be read again', async () => {
    const read = readableUntilFail(() => savedProfile);
    await openCarer({
      routes: {
        [`GET ${carerPath}`]: read.handler,
        [`PUT ${carerPath}`]: () => problemResponse(409, 'carer.home_area_required'),
      },
    });
    await fireEvent.changeText(screen.getByDisplayValue('Disponible le soir.'), 'Le matin aussi.');

    read.fail();
    await fireEvent.press(screen.getByRole('button', { name: t.carer.save }));
    // The refusal makes the profile stale: it is read again under the form, and that read fails.
    await read.refused();

    expect(screen.getByDisplayValue('Le matin aussi.')).toBeTruthy();
    expect(screen.getByText(t.errors['carer.home_area_required'])).toBeTruthy();
    expect(screen.getByRole('button', { name: t.carer.save })).toBeTruthy();
  });

  it('shows a French error with a retry when the profile cannot be read', async () => {
    mockApi({
      'GET /api/v1/me': () => ok(testUser),
      [`GET ${carerPath}`]: () => problemResponse(429, 'rate_limit.exceeded'),
    });
    await sessionStore.set(authResponse());
    await renderRouter(APP_DIR, { initialUrl: '/carer-profile' });

    expect(await screen.findByText(t.errors.tooManyRequests)).toBeTruthy();
    expect(screen.getByRole('button', { name: t.common.retry })).toBeTruthy();
  });
});

describe('« Me montrer sur la carte »', () => {
  const mapSwitch = () => screen.getByRole('switch', { name: t.carer.showOnMap });
  it('is disabled without an area, with a link to « Ma zone »', async () => {
    await openCarer({ profile: savedProfile, homeArea: null });

    expect(mapSwitch().props.value).toBe(false);
    expect(mapSwitch().props.disabled).toBe(true);
    expect(screen.getByText(t.carer.showOnMapNeedsArea)).toBeTruthy();

    await fireEvent.press(screen.getByRole('button', { name: t.carer.openHomeArea }));
    expect(screen).toHavePathname('/home-area');
  });

  it('is available with an area, and says what the others see (a circle, never an address)', async () => {
    await openCarer({ profile: savedProfile, homeArea: area });

    expect(mapSwitch().props.disabled).toBeFalsy();
    expect(
      screen.getByText(format(t.carer.showOnMapHint, { radius: '1,4 km' }), { exact: false }),
    ).toBeTruthy();
    expect(screen.queryByRole('button', { name: t.carer.openHomeArea })).toBeNull();
  });

  it('is sent off when the area is gone, whatever the stored profile says', async () => {
    const calls = await openCarer({
      profile: { ...savedProfile, showOnMap: true },
      homeArea: null,
      routes: { [`PUT ${carerPath}`]: () => ok(savedProfile) },
    });

    expect(mapSwitch().props.value).toBe(false);
    await fireEvent.press(screen.getByRole('button', { name: t.carer.save }));

    await waitFor(() => expect(putBody(calls)).toBeDefined());
    expect(putBody(calls)).toMatchObject({ showOnMap: false });
  });

  it('is sent on when I turn it on with an area', async () => {
    const calls = await openCarer({
      profile: savedProfile,
      homeArea: area,
      routes: { [`PUT ${carerPath}`]: () => ok({ ...savedProfile, showOnMap: true }) },
    });

    await fireEvent(mapSwitch(), 'valueChange', true);
    await fireEvent.press(screen.getByRole('button', { name: t.carer.save }));

    await waitFor(() => expect(putBody(calls)).toBeDefined());
    expect(putBody(calls)).toMatchObject({ showOnMap: true });
  });
});

describe('clearing my area', () => {
  it('reads my carer profile again: the server turned « Me montrer sur la carte » off', async () => {
    mockApi({
      'DELETE /api/v1/me/home-area': () => new Response(null, { status: 204 }),
    });
    await sessionStore.set(authResponse({ user: { homeArea: area } }));
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false, staleTime: Infinity } },
    });
    queryClient.setQueryData(profileKeys.myCarerProfile, { ...savedProfile, showOnMap: true });
    const wrapper = ({ children }: PropsWithChildren) => (
      <QueryClientProvider client={queryClient}>
        <SessionProvider>{children}</SessionProvider>
      </QueryClientProvider>
    );
    const { result } = await renderHook(() => useDeleteHomeArea(), { wrapper });

    await act(() => result.current.mutateAsync());

    expect(queryClient.getQueryState(profileKeys.myCarerProfile)?.isInvalidated).toBe(true);
    queryClient.clear();
  });
});
