import { router } from 'expo-router';
import { act, fireEvent, renderRouter, screen, waitFor, within } from 'expo-router/testing-library';
import { Alert, Linking, StyleSheet } from 'react-native';

import type { OrganizationDetail, Photo } from '@/api/types';
import { sessionStore } from '@/auth/sessionStore';
import { pickPhotos } from '@/lib/photoPicker';
import { enumLabel, format, t } from '@/strings';
import {
  authResponse,
  jsonResponse,
  myMembership,
  orgId,
  organizationDetail,
  organizationSummary,
  photoFixture,
} from '@/test/fixtures';
import { chooseFromMenu } from '@/test/menu';
import { mockApi, ok, problemResponse, type MockHandler } from '@/test/mockApi';
import { pressHeaderItem, topHeader } from '@/test/nodes';
import { comeBackAfter } from '@/test/reread';
import { lightColors } from '@/theme/tokens';

jest.mock('@/lib/photoPicker', () => ({
  pickPhoto: jest.fn(),
  pickPhotos: jest.fn(),
  CameraPermissionError: class CameraPermissionError extends Error {},
}));

const APP_DIR = './src/app';
const orgPath = `/api/v1/organizations/${orgId}`;
const noContent = () => new Response(null, { status: 204 });
const owner = myMembership('Owner');

/** Where the phone is in the test runtime (see `jest.setup.ts`). */
const phoneAt = { latitude: 47.6234, longitude: 7.2376 };

const pickedPhoto = (name: string) => ({
  uri: `file:///tmp/${name}.jpg`,
  name: `${name}.jpg`,
  type: 'image/jpeg',
});

afterEach(async () => {
  await act(() => sessionStore.clear());
  jest.restoreAllMocks();
  jest.mocked(pickPhotos).mockReset();
});

async function openAt(url: string) {
  await sessionStore.set(authResponse());
  await renderRouter(APP_DIR, { initialUrl: url });
}

/** A kennel with a full showcase page: point, address, the three contacts and two photos. */
function kennel(overrides: Partial<OrganizationDetail> = {}): OrganizationDetail {
  return organizationDetail({
    name: 'Pension du Lac',
    kind: 'Kennel',
    latitude: 47.6,
    longitude: 7.2,
    addressLabel: '12 rue des Prés, 68000 Colmar',
    phone: '03 89 12 34 56',
    website: 'https://pension.example',
    publicEmail: 'contact@pension.example',
    photos: [photoFixture(1), photoFixture(2)],
    ...overrides,
  });
}

async function openPage(detail: OrganizationDetail, extra: Record<string, MockHandler> = {}) {
  const mocked = mockApi({ [`GET ${orgPath}`]: () => ok(detail), ...extra });
  await openAt(`/organizations/${orgId}`);
  await screen.findByText(detail.name);
  return mocked;
}

/** The colour of a pin's disc: it tells the kind. */
const pinColour = (testID: string) =>
  StyleSheet.flatten(screen.getByTestId(testID, { includeHiddenElements: true }).props.style)
    .backgroundColor;

const callButton = () => screen.queryByRole('button', { name: /^Appeler le / });
const websiteButton = () => screen.queryByRole('button', { name: /^Ouvrir le site web / });
const emailButton = () => screen.queryByRole('button', { name: /^Écrire un e-mail à / });

// ---- The page

describe('a showcase page', () => {
  it.each([
    ['Club', 'Club'],
    ['Educator', 'Éducateur'],
    ['Kennel', 'Pension'],
    ['OtherProfessional', 'Autre professionnel'],
  ] as const)('shows its kind: %s', async (kind, label) => {
    await openPage(organizationDetail({ kind }));
    expect(enumLabel('OrganizationKind', kind)).toBe(label);
    expect(screen.getByText(label)).toBeTruthy();
  });

  it('shows an educator of an « Éducateur » page both badges, though they read the same', async () => {
    const errors = jest.spyOn(console, 'error').mockImplementation(() => {});
    await openPage(
      organizationDetail({ kind: 'Educator', myMembership: myMembership('Educator') }),
    );
    expect(screen.getAllByText('Éducateur')).toHaveLength(2);
    expect(errors).not.toHaveBeenCalled();
  });

  it('shows the photos on top, the address with the exact pin, the description and the contacts', async () => {
    await openPage(kennel());

    expect(screen.getAllByTestId('photo-thumbnail')).toHaveLength(2);
    expect(screen.getByText('Pension du Lac')).toBeTruthy();
    expect(topHeader().title).toBe('Pension du Lac');
    expect(screen.getByText(t.organization.addressTitle)).toBeTruthy();
    expect(screen.getByText('12 rue des Prés, 68000 Colmar')).toBeTruthy();
    expect(screen.getByTestId('organization-map')).toBeTruthy();
    // The pin of a kennel on the map tab, not the system's.
    expect(screen.getAllByTestId('map-marker')).toHaveLength(1);
    expect(pinColour('organization-pin')).toBe(lightColors.pinBusiness);
    expect(screen.getByText('Éducation positive, cours collectifs.')).toBeTruthy();
    expect(screen.getByText(t.organization.contactTitle)).toBeTruthy();
    expect(callButton()).toBeTruthy();
    // The existing blocks follow: who runs it, the walks.
    expect(screen.getByText(t.organization.educators)).toBeTruthy();
    expect(screen.getByText(t.organization.upcomingWalks)).toBeTruthy();
  });

  it('draws the contacts as rows of two lines, 68 high', async () => {
    await openPage(kennel());
    for (const row of [callButton(), websiteButton(), emailButton()]) {
      expect(StyleSheet.flatten(row!.props.style)).toMatchObject({ minHeight: 68 });
    }
  });

  it('draws the map again around the point when it moves while the page is open', async () => {
    let page = kennel();
    await openPage(page, { [`GET ${orgPath}`]: () => ok(page) });
    const centre = () =>
      (screen.getByTestId('organization-map').props.initialRegion as { latitude: number }).latitude;
    expect(centre()).toBe(47.6);
    const before = screen.getByTestId('organization-map');
    page = kennel({ latitude: 47.9 });
    await comeBackAfter(10);
    await waitFor(() => expect(centre()).toBe(47.9));
    // A map only reads its region when it appears: it is another one, not the same one updated.
    expect(screen.getByTestId('organization-map')).not.toBe(before);
  });

  it('shows no gallery, no address and no contact for a page that has none (an old club)', async () => {
    await openPage(organizationDetail());

    expect(screen.queryByTestId('photo-thumbnail')).toBeNull();
    expect(screen.queryByText(t.organization.addressTitle)).toBeNull();
    expect(screen.queryByTestId('organization-map')).toBeNull();
    expect(screen.queryByText(t.organization.contactTitle)).toBeNull();
    expect(callButton()).toBeNull();
    expect(websiteButton()).toBeNull();
    expect(emailButton()).toBeNull();
  });
});

describe('contact actions', () => {
  it.each([
    ['phone', { phone: '03 89 12 34 56' }, callButton],
    ['website', { website: 'https://pension.example' }, websiteButton],
    ['e-mail', { publicEmail: 'contact@pension.example' }, emailButton],
  ] as const)(
    'only the %s action appears when only that field is filled',
    async (_, fields, own) => {
      await openPage(
        kennel({ phone: null, website: null, publicEmail: null, addressLabel: null, ...fields }),
      );

      const present = [callButton(), websiteButton(), emailButton()].filter(Boolean);
      expect(present).toHaveLength(1);
      expect(own()).toBeTruthy();
    },
  );

  it('treats a blank field as empty: no action, no « Contact » title', async () => {
    await openPage(kennel({ phone: '   ', website: '', publicEmail: ' ' }));

    expect(callButton()).toBeNull();
    expect(websiteButton()).toBeNull();
    expect(emailButton()).toBeNull();
    expect(screen.queryByText(t.organization.contactTitle)).toBeNull();
  });

  it('only offers the address action when there is a point', async () => {
    await openPage(kennel({ latitude: null, longitude: null }));

    expect(screen.getByText('12 rue des Prés, 68000 Colmar')).toBeTruthy();
    expect(screen.queryByTestId('organization-map')).toBeNull();
    expect(screen.queryByRole('button', { name: t.organization.openInMaps })).toBeNull();
  });

  it('hands the phone, the website and the e-mail over to the system', async () => {
    const open = jest.spyOn(Linking, 'openURL').mockResolvedValue();
    await openPage(kennel({ phone: '+33 (0)3 89.12.34.56' }));

    await fireEvent.press(callButton()!);
    await fireEvent.press(websiteButton()!);
    await fireEvent.press(emailButton()!);

    await waitFor(() => expect(open).toHaveBeenCalledTimes(3));
    expect(open.mock.calls.map(([url]) => url)).toEqual([
      'tel:+330389123456',
      'https://pension.example',
      'mailto:contact@pension.example',
    ]);
  });

  it('opens the address in the phone’s maps app, on the exact point', async () => {
    const open = jest.spyOn(Linking, 'openURL').mockResolvedValue();
    await openPage(kennel());

    await fireEvent.press(screen.getByRole('button', { name: t.organization.openInMaps }));

    await waitFor(() => expect(open).toHaveBeenCalledTimes(1));
    expect(open.mock.calls[0]![0]).toContain('47.6');
    expect(open.mock.calls[0]![0]).toContain('7.2');
  });

  it('says so when nothing can open the action', async () => {
    jest.spyOn(Linking, 'openURL').mockRejectedValue(new Error('no phone'));
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    await openPage(kennel());

    await fireEvent.press(callButton()!);

    await waitFor(() => expect(alert).toHaveBeenCalledWith(t.organization.contactOpenFailed));
  });

  it('never offers a website that is not https', async () => {
    await openPage(kennel({ website: 'http://pension.example' }));
    expect(websiteButton()).toBeNull();
  });
});

describe('no booking and no calendar', () => {
  const booking = /réserv|disponibilit|calendrier|agenda|rendez-vous|places? libres?/i;

  it('has none on the page of a kennel', async () => {
    await openPage(kennel({ myMembership: null }));

    expect(screen.queryByText(booking)).toBeNull();
    expect(screen.queryByRole('button', { name: booking })).toBeNull();
  });

  it('has none on the page of its owner, nor in the form', async () => {
    await openPage(kennel({ myMembership: owner }), {
      [`PATCH ${orgPath}`]: () => ok(organizationSummary()),
    });
    expect(screen.queryByText(booking)).toBeNull();
    expect(screen.queryByRole('button', { name: booking })).toBeNull();

    await chooseFromMenu(
      format(t.organization.actionsA11y, { name: kennel().name }),
      t.organization.edit,
    );
    await screen.findByRole('button', { name: t.common.save });
    expect(screen.queryByText(booking)).toBeNull();
    expect(screen.queryByRole('button', { name: booking })).toBeNull();
  });
});

describe('photos of the page', () => {
  async function openViewer() {
    await fireEvent.press(
      screen.getByRole('button', { name: format(t.photo.openPhoto, { index: 1, total: 2 }) }),
    );
    return within(await screen.findByLabelText(t.photo.viewerLabel));
  }

  it('opens the viewer on a photo, and anyone but the owner can report it', async () => {
    await openPage(kennel());

    const viewer = await openViewer();
    await fireEvent.press(viewer.getByRole('button', { name: t.photo.viewerReport }));

    await waitFor(() => expect(screen).toHavePathname('/report'));
    expect(screen).toHaveSearchParams({
      kind: 'photo',
      id: photoFixture(1).id,
      name: 'Pension du Lac',
    });
  });

  it('does not offer to report the photos of my own page', async () => {
    await openPage(kennel({ myMembership: owner }));

    const viewer = await openViewer();

    expect(viewer.queryByRole('button', { name: t.photo.viewerReport })).toBeNull();
  });
});

// ---- The owner's form

describe('creating a showcase page', () => {
  const pick = (kind: 'Club' | 'Educator' | 'Kennel' | 'OtherProfessional') =>
    fireEvent.press(screen.getByRole('radio', { name: enumLabel('OrganizationKind', kind) }));
  const submit = () =>
    fireEvent.press(screen.getByRole('button', { name: t.organization.createSubmit }));

  function createRoutes(extra: Record<string, MockHandler> = {}) {
    return {
      'POST /api/v1/organizations': () =>
        jsonResponse(organizationSummary({ status: 'Pending' }), 201),
      [`GET ${orgPath}`]: () => ok(kennel({ status: 'Pending', myMembership: owner })),
      'GET /api/v1/me/organizations': () => ok([]),
      ...extra,
    } satisfies Record<string, MockHandler>;
  }

  it('requires the kind, with none preselected, before sending anything', async () => {
    const { calls } = mockApi(createRoutes());
    await openAt('/organizations/new');
    await screen.findByText(t.organization.createExplanation);

    for (const kind of ['Club', 'Educator', 'Kennel', 'OtherProfessional'] as const) {
      expect(
        screen.getByRole('radio', { name: enumLabel('OrganizationKind', kind) }),
      ).not.toBeChecked();
    }
    await fireEvent.changeText(screen.getByLabelText(t.organization.name), 'Pension du Lac');
    await submit();

    expect(await screen.findByText(t.common.required)).toBeTruthy();
    expect(calls.some((c) => c.method === 'POST')).toBe(false);
  });

  it('says that the point is exact and public, unlike a person’s area', async () => {
    mockApi(createRoutes());
    await openAt('/organizations/new');

    expect(await screen.findByText(t.organization.pointAddHint)).toBeTruthy();
    expect(t.organization.pointAddHint).toMatch(/exact et public/);
  });

  it('sends the kind, the point on the map, the address and the three contacts', async () => {
    const { calls } = mockApi(createRoutes());
    await openAt('/organizations/new');

    await fireEvent.changeText(
      await screen.findByLabelText(t.organization.name),
      ' Pension du Lac ',
    );
    await pick('Kennel');
    await fireEvent.press(screen.getByRole('button', { name: t.organization.pointAdd }));
    // The pin starts on the phone's position, and moves where the owner touches the map.
    const map = await screen.findByTestId('meeting-point-map');
    await fireEvent(map, 'press', {
      nativeEvent: { coordinate: { latitude: 47.6, longitude: 7.2 } },
    });
    await fireEvent.changeText(
      screen.getByLabelText(t.organization.addressLabel),
      ' 12 rue des Prés, 68000 Colmar ',
    );
    await fireEvent.changeText(screen.getByLabelText(t.organization.phone), '03 89 12 34 56');
    await fireEvent.changeText(
      screen.getByLabelText(t.organization.website),
      'https://pension.example',
    );
    await fireEvent.changeText(
      screen.getByLabelText(t.organization.publicEmail),
      'contact@pension.example',
    );
    await submit();

    await waitFor(() => expect(screen).toHavePathname(`/organizations/${orgId}`));
    expect(calls.find((c) => c.method === 'POST')!.json).toEqual({
      name: 'Pension du Lac',
      kind: 'Kennel',
      latitude: 47.6,
      longitude: 7.2,
      addressLabel: '12 rue des Prés, 68000 Colmar',
      phone: '03 89 12 34 56',
      website: 'https://pension.example',
      publicEmail: 'contact@pension.example',
    });
  });

  it('draws the pin of the chosen kind, and keeps « Facultatif » once the point is placed', async () => {
    mockApi(createRoutes());
    await openAt('/organizations/new');
    await screen.findByLabelText(t.organization.name);
    const optional = screen.getAllByText(t.common.optional).length;
    await pick('Club');
    await fireEvent.press(screen.getByRole('button', { name: t.organization.pointAdd }));
    await screen.findByTestId('meeting-point-map');

    expect(pinColour('picker-pin')).toBe(lightColors.pinClub);
    expect(screen.getAllByText(t.common.optional)).toHaveLength(optional);
    await pick('Kennel');
    expect(pinColour('picker-pin')).toBe(lightColors.pinBusiness);
  });

  it('starts the pin on the phone’s position', async () => {
    const { calls } = mockApi(createRoutes());
    await openAt('/organizations/new');
    await fireEvent.changeText(await screen.findByLabelText(t.organization.name), 'Pension');
    await pick('OtherProfessional');
    await fireEvent.press(screen.getByRole('button', { name: t.organization.pointAdd }));
    await screen.findByTestId('meeting-point-map');
    await submit();

    await waitFor(() => expect(calls.some((c) => c.method === 'POST')).toBe(true));
    expect(calls.find((c) => c.method === 'POST')!.json).toMatchObject(phoneAt);
  });

  it('lets the owner take the point back before the page exists, and leaves the contacts optional', async () => {
    const { calls } = mockApi(createRoutes());
    await openAt('/organizations/new');
    await fireEvent.changeText(await screen.findByLabelText(t.organization.name), 'Club canin');
    await pick('Club');
    await fireEvent.press(screen.getByRole('button', { name: t.organization.pointAdd }));
    await fireEvent.press(await screen.findByRole('button', { name: t.organization.pointRemove }));
    expect(screen.queryByTestId('meeting-point-map')).toBeNull();
    await submit();

    await waitFor(() => expect(calls.some((c) => c.method === 'POST')).toBe(true));
    expect(calls.find((c) => c.method === 'POST')!.json).toEqual({
      name: 'Club canin',
      kind: 'Club',
    });
  });

  it('refuses a malformed phone, website or e-mail before sending', async () => {
    const { calls } = mockApi(createRoutes());
    await openAt('/organizations/new');
    await fireEvent.changeText(await screen.findByLabelText(t.organization.name), 'Pension');
    await pick('Kennel');
    await fireEvent.changeText(screen.getByLabelText(t.organization.phone), '12');
    await fireEvent.changeText(
      screen.getByLabelText(t.organization.website),
      'http://pension.example',
    );
    await fireEvent.changeText(screen.getByLabelText(t.organization.publicEmail), 'contact');
    await submit();

    expect(await screen.findByText(t.organization.phoneInvalid)).toBeTruthy();
    expect(screen.getByText(t.organization.websiteInvalid)).toBeTruthy();
    expect(screen.getByText(t.organization.publicEmailInvalid)).toBeTruthy();
    expect(calls.some((c) => c.method === 'POST')).toBe(false);
  });

  it('shows a point the API refuses on the point', async () => {
    mockApi(
      createRoutes({
        'POST /api/v1/organizations': () =>
          jsonResponse(
            {
              type: 'about:blank',
              title: 'Validation failed',
              status: 400,
              code: 'validation.failed',
              errors: { latitude: ['The latitude is required with the longitude.'] },
            },
            400,
          ),
      }),
    );
    await openAt('/organizations/new');
    await fireEvent.changeText(await screen.findByLabelText(t.organization.name), 'Pension');
    await pick('Kennel');
    await fireEvent.press(screen.getByRole('button', { name: t.organization.pointAdd }));
    await screen.findByTestId('meeting-point-map');
    await submit();

    expect(await screen.findByText(t.common.fieldInvalid)).toBeTruthy();
  });
});

describe('editing a showcase page', () => {
  async function openEdit(detail: OrganizationDetail, extra: Record<string, MockHandler> = {}) {
    const mocked = mockApi({
      [`GET ${orgPath}`]: () => ok(detail),
      [`PATCH ${orgPath}`]: () => ok(organizationSummary()),
      ...extra,
    });
    await openAt(`/organizations/${orgId}/edit`);
    await screen.findByRole('button', { name: t.common.save });
    return mocked;
  }
  /**
   * A page whose name and kind are still fields: never approved as far as the page tells. The API
   * refuses to change them when it was approved since it was read, or when the page was saved by an
   * earlier version, which does not say that it was (ADR 0078).
   */
  const editable = () => kennel({ myMembership: owner, status: 'Rejected', approvedAt: null });

  const save = () => fireEvent.press(screen.getByRole('button', { name: t.common.save }));

  it('starts from the page: kind, point, address and contacts', async () => {
    await openEdit(editable());

    expect(screen.getByRole('radio', { name: 'Pension' })).toBeChecked();
    expect(screen.getByTestId('meeting-point-map')).toBeTruthy();
    expect(screen.getByDisplayValue('12 rue des Prés, 68000 Colmar')).toBeTruthy();
    expect(screen.getByDisplayValue('03 89 12 34 56')).toBeTruthy();
    expect(screen.getByDisplayValue('https://pension.example')).toBeTruthy();
    expect(screen.getByDisplayValue('contact@pension.example')).toBeTruthy();
  });

  it('sends the new kind and the moved point, and an empty string to remove a contact', async () => {
    const { calls } = await openEdit(editable());

    await fireEvent.press(screen.getByRole('radio', { name: 'Club' }));
    await fireEvent(screen.getByTestId('meeting-point-map'), 'press', {
      nativeEvent: { coordinate: { latitude: 47.7, longitude: 7.3 } },
    });
    await fireEvent.changeText(screen.getByDisplayValue('03 89 12 34 56'), '');
    await save();

    await waitFor(() => expect(calls.some((c) => c.method === 'PATCH')).toBe(true));
    expect(calls.find((c) => c.method === 'PATCH')!.json).toEqual({
      description: 'Éducation positive, cours collectifs.',
      city: 'Annecy',
      kind: 'Club',
      latitude: 47.7,
      longitude: 7.3,
      addressLabel: '12 rue des Prés, 68000 Colmar',
      phone: '',
      website: 'https://pension.example',
      publicEmail: 'contact@pension.example',
    });
  });

  it('cannot take a saved point back (the API cannot clear it), only move it', async () => {
    await openEdit(editable());

    expect(screen.queryByRole('button', { name: t.organization.pointRemove })).toBeNull();
    expect(screen.getByText(t.organization.pointHintSaved)).toBeTruthy();
  });

  it('sends no point for a page that has none', async () => {
    const { calls } = await openEdit(
      organizationDetail({ myMembership: owner, name: 'Club canin du lac' }),
    );
    await save();

    await waitFor(() => expect(calls.some((c) => c.method === 'PATCH')).toBe(true));
    expect(calls.find((c) => c.method === 'PATCH')!.json).not.toHaveProperty('latitude');
  });

  /** Opens the form, then has its page read again with a name and a kind corrected elsewhere. */
  async function openThenCorrectPage(extra: Record<string, MockHandler> = {}) {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    let page = editable();
    const { calls } = await openEdit(page, {
      [`GET ${orgPath}`]: () => ok(page),
      [`DELETE ${orgPath}/photos/${photoFixture(1).id}`]: noContent,
      ...extra,
    });

    // Removing a photo reads the page again, which was corrected (and got photos) meanwhile.
    page = {
      ...page,
      name: 'Pension des Prés',
      kind: 'Educator',
      photos: [photoFixture(2), photoFixture(3), photoFixture(4)],
    };
    await fireEvent.press(
      screen.getByRole('button', { name: format(t.organization.photoRemoveA11y, { index: 1 }) }),
    );
    const buttons = alert.mock.calls.at(-1)![2]!;
    await act(async () => buttons.find((b) => b.style === 'destructive')!.onPress!());
    await waitFor(() => expect(screen.getAllByTestId('organization-photo-tile')).toHaveLength(3));
    return { calls };
  }

  it('does not send back a name and a kind corrected while the form was open', async () => {
    const { calls } = await openThenCorrectPage();

    await fireEvent.changeText(screen.getByDisplayValue('Annecy'), 'Colmar');
    await save();

    await waitFor(() => expect(calls.some((c) => c.method === 'PATCH')).toBe(true));
    const body = calls.find((c) => c.method === 'PATCH')!.json;
    expect(body).toHaveProperty('city', 'Colmar');
    expect(body).not.toHaveProperty('name');
    expect(body).not.toHaveProperty('kind');
  });

  it('does not send them back either after a save without a sure answer', async () => {
    let attempts = 0;
    const { calls } = await openThenCorrectPage({
      [`PATCH ${orgPath}`]: () => {
        if (++attempts === 1) throw new TypeError('Network request failed');
        return ok(organizationSummary());
      },
    });
    const bodies = () => calls.filter((c) => c.method === 'PATCH').map((c) => c.json);

    await fireEvent.changeText(screen.getByDisplayValue('Annecy'), 'Colmar');
    await save();
    await screen.findByText(t.errors.network);
    await save();
    await waitFor(() => expect(bodies()).toHaveLength(2));

    // Neither was sent, so what the form was opened with still tells that neither was changed here.
    for (const body of bodies()) {
      expect(body).toHaveProperty('city', 'Colmar');
      expect(body).not.toHaveProperty('name');
      expect(body).not.toHaveProperty('kind');
    }
  });

  it('locks a validated name once the API refused it, and says just above « Enregistrer » where to ask', async () => {
    const answers = [
      () => problemResponse(409, 'organization.review_required'),
      () => ok(organizationSummary()),
    ];
    const { calls } = await openEdit(editable(), {
      [`PATCH ${orgPath}`]: () => answers.shift()!(),
    });
    const ask = () => screen.queryByRole('button', { name: t.organization.change.ask });

    await fireEvent.changeText(screen.getByDisplayValue('Pension du Lac'), 'Chenil royal');
    await fireEvent.changeText(screen.getByDisplayValue('Annecy'), 'Colmar');
    expect(ask()).toBeNull();
    await save();

    expect(await screen.findByTestId('action-bar-note')).toHaveTextContent(
      t.errors['organization.review_required'],
    );
    expect(calls.find((c) => c.method === 'PATCH')!.json).toHaveProperty('name', 'Chenil royal');
    // Said once. Today's name and kind take the place of the fields, with the button it names.
    expect(screen.getAllByText(t.errors['organization.review_required'])).toHaveLength(1);
    expect(screen.queryByDisplayValue('Chenil royal')).toBeNull();
    expect(screen.queryByRole('radio')).toBeNull();
    expect(screen.getByLabelText(`${t.organization.name} : Pension du Lac`)).toBeTruthy();
    expect(screen.getByText(t.organization.change.lockedNotApproved)).toBeTruthy();
    expect(ask()).toBeEnabled();

    // It opens the request over the form, which keeps the rest and saves it without the name.
    await fireEvent.press(ask()!);
    await waitFor(() => expect(screen).toHavePathname(`/organizations/${orgId}/change-request`));
    await pressHeaderItem(t.common.cancel);
    await waitFor(() => expect(screen).toHavePathname(`/organizations/${orgId}/edit`));
    await save();
    await waitFor(() => expect(calls.filter((c) => c.method === 'PATCH')).toHaveLength(2));
    const body = calls.filter((c) => c.method === 'PATCH')[1]!.json;
    expect(body).toHaveProperty('city', 'Colmar');
    expect(body).not.toHaveProperty('name');
    expect(body).not.toHaveProperty('kind');
  });

  /** Saves a new name and kind, answered by `first`, then puts the opened ones back and saves again. */
  async function changeThenPutBack(first: MockHandler) {
    let attempts = 0;
    const { calls } = await openEdit(editable(), {
      [`PATCH ${orgPath}`]: (request) =>
        ++attempts === 1 ? first(request) : ok(organizationSummary()),
    });
    const patches = () => calls.filter((c) => c.method === 'PATCH');

    await fireEvent.changeText(screen.getByDisplayValue('Pension du Lac'), 'Chenil royal');
    await fireEvent.press(screen.getByRole('radio', { name: 'Club' }));
    await save();
    await screen.findByTestId('action-bar-note');
    expect(patches()[0]!.json).toMatchObject({ name: 'Chenil royal', kind: 'Club' });

    await fireEvent.changeText(screen.getByDisplayValue('Chenil royal'), 'Pension du Lac');
    await fireEvent.press(screen.getByRole('radio', { name: 'Pension' }));
    await save();
    await waitFor(() => expect(patches()).toHaveLength(2));
    return patches()[1]!.json;
  }

  it.each<[string, MockHandler]>([
    [
      'the network drops',
      () => {
        throw new TypeError('Network request failed');
      },
    ],
    ['a gateway fails', () => new Response(null, { status: 502 })],
  ])(
    'sends the first name and kind again after a save without a sure answer: %s',
    async (_, lost) => {
      // The first save may have gone through: leaving them out would keep « Chenil royal ».
      expect(await changeThenPutBack(lost)).toMatchObject({
        name: 'Pension du Lac',
        kind: 'Kennel',
      });
    },
  );

  it('sends the new name and kind again when saving again after a lost answer', async () => {
    let attempts = 0;
    const { calls } = await openEdit(editable(), {
      [`PATCH ${orgPath}`]: () => {
        if (++attempts === 1) throw new TypeError('Network request failed');
        return ok(organizationSummary());
      },
    });
    const bodies = () => calls.filter((c) => c.method === 'PATCH').map((c) => c.json);

    await fireEvent.changeText(screen.getByDisplayValue('Pension du Lac'), 'Chenil royal');
    await fireEvent.press(screen.getByRole('radio', { name: 'Club' }));
    await save();
    await screen.findByText(t.errors.network);
    await save();
    await waitFor(() => expect(bodies()).toHaveLength(2));

    // The first save may never have arrived: without them the change would be lost in silence.
    expect(bodies()[1]).toMatchObject({ name: 'Chenil royal', kind: 'Club' });
  });

  it.each([
    [400, 'validation.failed'],
    [429, 'rate_limit.exceeded'],
  ])(
    'leaves the first name and kind out again after a refusal, which saved nothing: %i %s',
    async (status, code) => {
      const body = await changeThenPutBack(() => problemResponse(status, code));
      expect(body).not.toHaveProperty('name');
      expect(body).not.toHaveProperty('kind');
    },
  );

  const typeName = (from: string, to: string) =>
    fireEvent.changeText(screen.getByDisplayValue(from), to);
  const chooseKind = (label: string) => fireEvent.press(screen.getByRole('radio', { name: label }));

  it.each([
    {
      field: 'name',
      other: 'kind',
      sent: ['Chenil royal', 'Chenil du parc', 'Pension du Lac'],
      changes: [
        () => typeName('Pension du Lac', 'Chenil royal'),
        () => typeName('Chenil royal', 'Chenil du parc'),
        () => typeName('Chenil du parc', 'Pension du Lac'),
      ],
    },
    {
      field: 'kind',
      other: 'name',
      sent: ['Club', 'Educator', 'Kennel'],
      changes: [
        () => chooseKind('Club'),
        () => chooseKind('Éducateur'),
        () => chooseKind('Pension'),
      ],
    },
  ])(
    'still sends the first $field again when a refusal follows a save without a sure answer',
    async ({ field, other, sent, changes }) => {
      const answers: MockHandler[] = [
        () => {
          throw new TypeError('Network request failed');
        },
        () => problemResponse(429, 'rate_limit.exceeded'),
        () => ok(organizationSummary()),
      ];
      const { calls } = await openEdit(editable(), {
        [`PATCH ${orgPath}`]: (request) => answers.shift()!(request),
      });
      const bodies = () => calls.filter((c) => c.method === 'PATCH').map((c) => c.json);

      await changes[0]!();
      await save();
      await screen.findByText(t.errors.network);
      await changes[1]!();
      await save();
      await screen.findByText(t.errors.tooManyRequests);
      await changes[2]!();
      await save();
      await waitFor(() => expect(bodies()).toHaveLength(3));

      // The refusal says nothing of the first save, which may have gone through.
      expect(bodies()).toEqual(sent.map((value) => expect.objectContaining({ [field]: value })));
      // The one never changed never goes: the API could refuse it (ADR 0078).
      for (const body of bodies()) expect(body).not.toHaveProperty(other);
    },
  );

  it('keeps what was typed and the refusal when the page cannot be read again', async () => {
    let reads = 0;
    await openEdit(editable(), {
      [`GET ${orgPath}`]: () =>
        ++reads === 1 ? ok(editable()) : problemResponse(429, 'rate_limited'),
      [`PATCH ${orgPath}`]: () => problemResponse(409, 'organization.review_required'),
    });

    await typeName('Pension du Lac', 'Chenil royal');
    await fireEvent.changeText(screen.getByDisplayValue('Annecy'), 'Colmar');
    await save();
    // The refusal makes the page stale: it is read again under the form, and that read fails.
    await waitFor(() => expect(reads).toBe(2));
    await act(() => jest.advanceTimersByTimeAsync(100));

    expect(screen.getByDisplayValue('Colmar')).toBeTruthy();
    // Locked by the refusal itself, whatever the page read again says.
    expect(screen.getByRole('button', { name: t.organization.change.ask })).toBeEnabled();
    expect(screen.getByTestId('action-bar-note')).toHaveTextContent(
      t.errors['organization.review_required'],
    );
    expect(screen.getByRole('button', { name: t.common.save })).toBeTruthy();
  });

  it('shows the error, not an empty form, when the page was never read', async () => {
    mockApi({ [`GET ${orgPath}`]: () => problemResponse(404, 'organization.not_found') });
    await openAt(`/organizations/${orgId}/edit`);

    expect(await screen.findByText(t.organization.notFoundTitle)).toBeTruthy();
    expect(screen.queryByRole('button', { name: t.common.save })).toBeNull();
  });
});

// ---- Photos in the form

describe('photos in the form', () => {
  /** A page whose photos the routes keep: attaching and removing change what the page returns. */
  function photoRoutes(initial: Photo[], extra: Record<string, MockHandler> = {}) {
    const page = { photos: [...initial] };
    const drafts = new Map<string, Photo>();
    let uploads = 0;
    const routes: Record<string, MockHandler> = {
      [`GET ${orgPath}`]: () => ok(kennel({ myMembership: owner, photos: page.photos })),
      'POST /api/v1/photos': () => {
        uploads += 1;
        const photo = photoFixture(initial.length + uploads);
        drafts.set(photo.id, photo);
        return jsonResponse(photo, 201);
      },
      [`POST ${orgPath}/photos`]: (call) => {
        const photo = drafts.get((call.json as { photoId: string }).photoId)!;
        page.photos.push(photo);
        return jsonResponse(photo, 201);
      },
      ...extra,
    };
    for (const photo of initial) {
      routes[`DELETE ${orgPath}/photos/${photo.id}`] = () => {
        page.photos = page.photos.filter((item) => item.id !== photo.id);
        return noContent();
      };
    }
    return routes;
  }

  async function openEdit(routes: Record<string, MockHandler>) {
    const mocked = mockApi(routes);
    await openAt(`/organizations/${orgId}/edit`);
    await screen.findByRole('button', { name: t.common.save });
    return mocked;
  }

  const addButton = () =>
    screen.getByRole('button', {
      name: screen.queryByRole('button', { name: t.organization.photosAddMore })
        ? t.organization.photosAddMore
        : t.organization.photosAdd,
    });
  const tiles = () => screen.getAllByTestId('organization-photo-tile');

  it('shows the photos of the page, in order, each with a button to remove it', async () => {
    await openEdit(photoRoutes([photoFixture(1), photoFixture(2), photoFixture(3)]));

    expect(tiles()).toHaveLength(3);
    for (const index of [1, 2, 3]) {
      expect(
        screen.getByRole('button', { name: format(t.organization.photoRemoveA11y, { index }) }),
      ).toBeTruthy();
    }
  });

  it('uploads each chosen photo as a draft, then attaches it, in the chosen order', async () => {
    const { calls } = await openEdit(photoRoutes([photoFixture(1)]));

    jest.mocked(pickPhotos).mockResolvedValueOnce([pickedPhoto('a'), pickedPhoto('b')]);
    await fireEvent.press(addButton());

    await waitFor(() => expect(tiles()).toHaveLength(3));
    await waitFor(() => expect(screen.queryByText(/Envoi des photos/)).toBeNull());
    const photoCalls = calls
      .filter((c) => c.path.includes('/photos'))
      .map((c) => `${c.method} ${c.path}`);
    expect(photoCalls).toEqual([
      'POST /api/v1/photos',
      `POST ${orgPath}/photos`,
      'POST /api/v1/photos',
      `POST ${orgPath}/photos`,
    ]);
    const attached = calls.filter((c) => c.path === `${orgPath}/photos`).map((c) => c.json);
    expect(attached).toEqual([{ photoId: photoFixture(2).id }, { photoId: photoFixture(3).id }]);
  });

  it('shows the progress while a photo is on its way', async () => {
    let release: (response: Response) => void = () => {};
    const pending = new Promise<Response>((resolve) => (release = resolve));
    await openEdit(photoRoutes([], { 'POST /api/v1/photos': () => pending }));

    jest.mocked(pickPhotos).mockResolvedValueOnce([pickedPhoto('a')]);
    await fireEvent.press(addButton());

    expect(
      await screen.findByText(format(t.organization.photosUploadingCount, { done: 0, total: 1 })),
    ).toBeTruthy();
    expect(screen.getByLabelText(t.organization.photoUploading)).toBeTruthy();
    await act(async () => release(jsonResponse(photoFixture(1), 201)));
  });

  it('removes a photo after a confirmation', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    const { calls } = await openEdit(photoRoutes([photoFixture(1), photoFixture(2)]));

    await fireEvent.press(
      screen.getByRole('button', { name: format(t.organization.photoRemoveA11y, { index: 1 }) }),
    );
    // Nothing is deleted before the owner confirms.
    expect(calls.some((c) => c.method === 'DELETE')).toBe(false);
    await waitFor(() => expect(alert).toHaveBeenCalled());
    const buttons = alert.mock.calls.at(-1)![2] as { style?: string; onPress?: () => void }[];
    await act(async () => buttons.find((b) => b.style === 'destructive')!.onPress!());

    await waitFor(() => expect(tiles()).toHaveLength(1));
    expect(calls.find((c) => c.method === 'DELETE')!.path).toBe(
      `${orgPath}/photos/${photoFixture(1).id}`,
    );
  });

  it('offers only what is left of the ten photos, and nothing more at ten', async () => {
    const eight = Array.from({ length: 8 }, (_, index) => photoFixture(index + 1));
    await openEdit(photoRoutes(eight));

    jest.mocked(pickPhotos).mockResolvedValueOnce([pickedPhoto('a'), pickedPhoto('b')]);
    await fireEvent.press(addButton());
    expect(pickPhotos).toHaveBeenLastCalledWith(2);

    await waitFor(() => expect(tiles()).toHaveLength(10));
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: t.organization.photosAddMore })).toBeNull(),
    );
    expect(screen.getByText(format(t.organization.photosFull, { max: 10 }))).toBeTruthy();
  });

  it('explains organization.photo_limit and lets the owner retry or remove the photo', async () => {
    await openEdit(
      photoRoutes([photoFixture(1)], {
        [`POST ${orgPath}/photos`]: () => problemResponse(409, 'organization.photo_limit'),
      }),
    );

    jest.mocked(pickPhotos).mockResolvedValueOnce([pickedPhoto('a')]);
    await fireEvent.press(addButton());

    expect(await screen.findByText(t.errors['organization.photo_limit'])).toBeTruthy();
    expect(
      screen.getByRole('button', {
        name: `${t.organization.photoFailed} ${t.organization.photoRetry}`,
      }),
    ).toBeTruthy();
  });

  it('keeps a new page’s photos until it exists, then attaches them in order', async () => {
    const drafts = new Map<string, Photo>();
    let uploads = 0;
    const { calls } = mockApi({
      'POST /api/v1/photos': () => {
        uploads += 1;
        const photo = photoFixture(uploads);
        drafts.set(photo.id, photo);
        return jsonResponse(photo, 201);
      },
      'POST /api/v1/organizations': () =>
        jsonResponse(organizationSummary({ status: 'Pending' }), 201),
      [`POST ${orgPath}/photos`]: (call) =>
        jsonResponse(drafts.get((call.json as { photoId: string }).photoId), 201),
      [`GET ${orgPath}`]: () => ok(kennel({ status: 'Pending', myMembership: owner })),
      'GET /api/v1/me/organizations': () => ok([]),
    });
    await openAt('/organizations/new');
    await fireEvent.changeText(await screen.findByLabelText(t.organization.name), 'Pension');
    await fireEvent.press(
      screen.getByRole('radio', { name: enumLabel('OrganizationKind', 'Kennel') }),
    );

    jest.mocked(pickPhotos).mockResolvedValueOnce([pickedPhoto('a'), pickedPhoto('b')]);
    await fireEvent.press(addButton());
    await waitFor(() => expect(screen.queryByText(/Envoi des photos/)).toBeNull());
    // Nothing is attached yet: the page does not exist.
    expect(calls.filter((c) => c.path.startsWith(`${orgPath}/photos`))).toHaveLength(0);

    await fireEvent.press(screen.getByRole('button', { name: t.organization.createSubmit }));

    await waitFor(() => expect(screen).toHavePathname(`/organizations/${orgId}`));
    const order = calls
      .filter((c) => c.method === 'POST')
      .map((c) => c.path.replace(orgPath, 'ORG'));
    expect(order).toEqual([
      '/api/v1/photos',
      '/api/v1/photos',
      '/api/v1/organizations',
      'ORG/photos',
      'ORG/photos',
    ]);
    expect(calls.filter((c) => c.path === `${orgPath}/photos`).map((c) => c.json)).toEqual([
      { photoId: photoFixture(1).id },
      { photoId: photoFixture(2).id },
    ]);
  });

  describe('drafts of a page that is never created', () => {
    const draftRoutes = (extra: Record<string, MockHandler> = {}) => {
      let uploads = 0;
      return {
        'POST /api/v1/photos': () => {
          uploads += 1;
          return jsonResponse(photoFixture(uploads), 201);
        },
        [`DELETE /api/v1/photos/${photoFixture(1).id}`]: noContent,
        [`DELETE /api/v1/photos/${photoFixture(2).id}`]: noContent,
        'POST /api/v1/organizations': () =>
          jsonResponse(organizationSummary({ status: 'Pending' }), 201),
        [`POST ${orgPath}/photos`]: () => jsonResponse(photoFixture(1), 201),
        [`GET ${orgPath}`]: () => ok(kennel({ status: 'Pending', myMembership: owner })),
        'GET /api/v1/me/organizations': () => ok([]),
        ...extra,
      } satisfies Record<string, MockHandler>;
    };
    const deletes = (calls: { method: string; path: string }[]) =>
      calls.filter((c) => c.method === 'DELETE' && c.path.startsWith('/api/v1/photos/'));

    async function openWithPhotos() {
      const mocked = mockApi(draftRoutes());
      await openAt('/organizations/new');
      await fireEvent.changeText(await screen.findByLabelText(t.organization.name), 'Pension');
      await fireEvent.press(
        screen.getByRole('radio', { name: enumLabel('OrganizationKind', 'Kennel') }),
      );
      jest.mocked(pickPhotos).mockResolvedValueOnce([pickedPhoto('a'), pickedPhoto('b')]);
      await fireEvent.press(addButton());
      await waitFor(() => expect(screen.queryByText(/Envoi des photos/)).toBeNull());
      return mocked;
    }

    it('deletes them when the form is left without being sent', async () => {
      const { calls } = await openWithPhotos();
      expect(deletes(calls)).toHaveLength(0);

      await act(async () => router.replace('/profile'));

      await waitFor(() =>
        expect(
          deletes(calls)
            .map((c) => c.path)
            .sort(),
        ).toEqual([`/api/v1/photos/${photoFixture(1).id}`, `/api/v1/photos/${photoFixture(2).id}`]),
      );
    });

    it('keeps them once the page is sent: they are attached to it', async () => {
      const { calls } = await openWithPhotos();
      await fireEvent.press(screen.getByRole('button', { name: t.organization.createSubmit }));
      await waitFor(() => expect(screen).toHavePathname(`/organizations/${orgId}`));

      await act(async () => router.replace('/profile'));
      // Nothing is deleted, however long we wait.
      await expect(
        waitFor(() => expect(deletes(calls)).not.toHaveLength(0), { timeout: 300 }),
      ).rejects.toBeDefined();

      expect(deletes(calls)).toHaveLength(0);
    });
  });

  it('keeps « Envoyer la demande » inactive while a photo is uploading, and says why', async () => {
    let release: (response: Response) => void = () => {};
    const pending = new Promise<Response>((resolve) => (release = resolve));
    mockApi({ 'POST /api/v1/photos': () => pending });
    await openAt('/organizations/new');
    await screen.findByText(t.organization.createExplanation);

    jest.mocked(pickPhotos).mockResolvedValueOnce([pickedPhoto('a')]);
    await fireEvent.press(addButton());

    await waitFor(() =>
      expect(screen.getByRole('button', { name: t.organization.createSubmit })).toBeDisabled(),
    );
    expect(screen.getByText(t.organization.photosWait)).toBeTruthy();
    await act(async () => release(jsonResponse(photoFixture(1), 201)));
    await waitFor(() =>
      expect(screen.getByRole('button', { name: t.organization.createSubmit })).toBeEnabled(),
    );
  });

  it('still creates the page when a photo cannot be attached, and tells the owner', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    mockApi({
      'POST /api/v1/photos': () => jsonResponse(photoFixture(1), 201),
      'POST /api/v1/organizations': () =>
        jsonResponse(organizationSummary({ status: 'Pending' }), 201),
      [`POST ${orgPath}/photos`]: () => problemResponse(429, 'rate_limit.exceeded'),
      [`GET ${orgPath}`]: () => ok(kennel({ status: 'Pending', myMembership: owner })),
      'GET /api/v1/me/organizations': () => ok([]),
    });
    await openAt('/organizations/new');
    await fireEvent.changeText(await screen.findByLabelText(t.organization.name), 'Pension');
    await fireEvent.press(
      screen.getByRole('radio', { name: enumLabel('OrganizationKind', 'Kennel') }),
    );
    jest.mocked(pickPhotos).mockResolvedValueOnce([pickedPhoto('a')]);
    await fireEvent.press(addButton());
    await waitFor(() => expect(screen.queryByText(/Envoi des photos/)).toBeNull());

    await fireEvent.press(screen.getByRole('button', { name: t.organization.createSubmit }));

    await waitFor(() => expect(screen).toHavePathname(`/organizations/${orgId}`));
    expect(alert).toHaveBeenCalledWith(t.organization.photosAttachFailed);
  });
});
