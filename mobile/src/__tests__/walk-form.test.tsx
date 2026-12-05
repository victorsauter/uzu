import * as Haptics from 'expo-haptics';
import { act, fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';

import { sessionStore } from '@/auth/sessionStore';
import { validateWalk, emptyWalkForm, toCreateWalkRequest } from '@/lib/forms';
import { t } from '@/strings';
import { authResponse, testUser, walkDetail } from '@/test/fixtures';
import { mockApi, ok, problemResponse } from '@/test/mockApi';

const APP_DIR = './src/app';
const created = walkDetail({
  id: 'new-walk-id',
  title: 'Balade du soir',
  isOrganizer: true,
  organizer: {
    id: testUser.id,
    displayName: testUser.displayName,
    photoUrl: null,
    photoThumbnailUrl: null,
    photoPlaceholder: null,
  },
});

afterEach(async () => {
  await act(() => sessionStore.clear());
  jest.restoreAllMocks();
});

/** The person touches the map: the meeting point is now a deliberate choice. */
async function placePin(coordinate = { latitude: 47.5287, longitude: 7.1912 }) {
  await fireEvent(screen.getByTestId('meeting-point-map'), 'press', {
    nativeEvent: { coordinate },
  });
}

async function openNewWalk() {
  await sessionStore.set(authResponse());
  await renderRouter(APP_DIR, { initialUrl: '/walks/new' });
  await screen.findByLabelText(t.walk.title);
}

describe('validateWalk', () => {
  const now = new Date('2026-11-18T08:00:00Z');
  const valid = {
    ...emptyWalkForm({ latitude: 47.5324, longitude: 7.1858 }, new Date('2026-11-19T09:00:00Z')),
    title: 'Tour du lac',
    locationLabel: 'Parvis',
  };

  it('accepts a complete walk', () => {
    expect(validateWalk(valid, now)).toEqual({});
  });

  it('mirrors the API limits', () => {
    const errors = validateWalk(
      {
        ...valid,
        title: 'ab',
        startsAt: new Date('2026-11-18T07:00:00Z'),
        locationLabel: ' ',
        maxDogs: 51,
        allowedSizes: [],
        description: 'x'.repeat(2001),
        rules: 'x'.repeat(1001),
        durationMinutes: 10,
      },
      now,
    );
    expect(errors).toEqual({
      title: 'Entre 3 et 80 caractères.',
      startsAt: t.walk.startsAtPast,
      locationLabel: t.common.required,
      maxDogs: 'Entre 1 et 50.',
      allowedSizes: t.walk.sizesRequired,
      description: 'Maximum 2000 caractères.',
      rules: 'Maximum 1000 caractères.',
      durationMinutes: t.common.fieldInvalid,
    });
  });

  it('measures the title without its leading and trailing spaces, like the API', () => {
    const titleError = (title: string) => validateWalk({ ...valid, title }, now).title;
    expect(titleError('  ab  ')).toBe('Entre 3 et 80 caractères.');
    expect(titleError('   abc   ')).toBeUndefined();
    expect(titleError(`  ${'x'.repeat(80)}  `)).toBeUndefined();
    expect(titleError('x'.repeat(81))).toBe('Entre 3 et 80 caractères.');
    expect(titleError('     ')).toBe(t.common.required);
  });

  it('refuses a start more than a year ahead, accepts exactly one year', () => {
    const startsAtError = (startsAt: Date) => validateWalk({ ...valid, startsAt }, now).startsAt;
    expect(startsAtError(new Date('2027-11-18T08:00:00Z'))).toBeUndefined();
    expect(startsAtError(new Date('2027-11-18T08:00:01Z'))).toBe(t.walk.startsAtTooFar);
    expect(startsAtError(new Date('2062-11-19T09:00:00Z'))).toBe(t.walk.startsAtTooFar);
    expect(startsAtError(new Date('2026-11-18T07:59:00Z'))).toBe(t.walk.startsAtPast);
  });

  it('builds the request with trimmed texts and sizes in order', () => {
    expect(
      toCreateWalkRequest({ ...valid, title: ' Tour ', allowedSizes: ['Large', 'Small'] }),
    ).toMatchObject({
      title: 'Tour',
      allowedSizes: ['Small', 'Large'],
      startsAt: '2026-11-19T09:00:00.000Z',
    });
  });
});

describe('create a walk', () => {
  it('validates before sending anything', async () => {
    const { calls } = mockApi({});
    await openNewWalk();

    await fireEvent.press(screen.getByRole('checkbox', { name: 'Petit' }));
    await fireEvent.press(screen.getByRole('checkbox', { name: 'Moyen' }));
    await fireEvent.press(screen.getByRole('checkbox', { name: 'Grand' }));
    jest.mocked(Haptics.notificationAsync).mockClear();
    await fireEvent.press(screen.getByRole('button', { name: t.walk.create }));

    // Three fields in error, one error haptic for the failed submit.
    await waitFor(() => expect(Haptics.notificationAsync).toHaveBeenCalledWith('error'));
    expect(Haptics.notificationAsync).toHaveBeenCalledTimes(1);
    expect(screen.getAllByText(t.common.required)).toHaveLength(2); // title, label
    expect(screen.getByText(t.walk.sizesRequired)).toBeTruthy();
    expect(calls.filter((c) => c.method !== 'GET')).toHaveLength(0);
  });

  async function fillRequiredFields() {
    await fireEvent.changeText(screen.getByLabelText(t.walk.title), 'Balade du soir');
    await fireEvent.changeText(screen.getByLabelText(t.walk.locationLabel), 'Fontaine');
  }

  it('refuses to create a walk whose pin was never placed, whatever the position', async () => {
    const { calls } = mockApi({});
    await openNewWalk();
    await fillRequiredFields();
    await fireEvent.press(screen.getByRole('button', { name: t.walk.create }));

    expect(screen.getByText(t.walk.meetingPointRequired)).toBeTruthy();
    expect(calls.filter((c) => c.method !== 'GET')).toHaveLength(0);

    // Placing the pin clears the message and lets the form through.
    await placePin();
    expect(screen.queryByText(t.walk.meetingPointRequired)).toBeNull();
  });

  it('warns when the position is refused, and still needs a placed pin', async () => {
    const location = jest.requireMock('expo-location') as {
      requestForegroundPermissionsAsync: jest.Mock;
    };
    location.requestForegroundPermissionsAsync.mockResolvedValueOnce({
      granted: false,
      status: 'denied',
    });
    const { calls } = mockApi({});
    await openNewWalk();

    expect(await screen.findByText(t.walk.meetingPointNoLocation)).toBeTruthy();
    await fillRequiredFields();
    await fireEvent.press(screen.getByRole('button', { name: t.walk.create }));
    expect(screen.getByText(t.walk.meetingPointRequired)).toBeTruthy();
    expect(calls.filter((c) => c.method !== 'GET')).toHaveLength(0);
  });

  it('does not warn when the position is known', async () => {
    mockApi({});
    await openNewWalk();
    expect(screen.queryByText(t.walk.meetingPointNoLocation)).toBeNull();
  });

  it('creates the walk, then opens its detail', async () => {
    const { calls } = mockApi({
      'POST /api/v1/walks': () => ok(created),
      'GET /api/v1/walks/new-walk-id': () => ok(created),
      'GET /api/v1/me/dogs': () => ok([]),
    });
    await openNewWalk();

    await fireEvent.changeText(screen.getByLabelText(t.walk.title), ' Balade du soir ');
    await fireEvent.changeText(screen.getByLabelText(t.walk.locationLabel), 'Fontaine');
    await placePin();
    await fireEvent.press(
      screen.getByRole('button', { name: `Augmenter ${t.walk.maxDogs.toLowerCase()}` }),
    );
    await fireEvent.press(screen.getByRole('checkbox', { name: 'Grand' }));
    await fireEvent.press(screen.getByRole('radio', { name: 'Sur approbation' }));
    await fireEvent.press(screen.getByRole('button', { name: t.walk.create }));

    expect(await screen.findByRole('button', { name: t.walk.moreA11y })).toBeTruthy();
    expect(screen).toHavePathname('/walks/new-walk-id');
    const body = calls.find((c) => c.method === 'POST')!.json;
    expect(body).toMatchObject({
      title: 'Balade du soir',
      location: { latitude: 47.5287, longitude: 7.1912 },
      locationLabel: 'Fontaine',
      maxDogs: 7,
      durationMinutes: 60,
      allowedSizes: ['Small', 'Medium'],
      leashRule: 'LeashRequired',
      access: 'Approval',
    });
    expect(new Date((body as { startsAt: string }).startsAt).getTime()).toBeGreaterThan(Date.now());
    expect(body).not.toHaveProperty('organizationId');
  });

  it('shows server field errors on the right fields', async () => {
    mockApi({
      'POST /api/v1/walks': () =>
        problemResponse(400, 'validation.failed', {
          errors: { Title: ['bad'], 'location.latitude': ['bad'] },
        }),
    });
    await openNewWalk();
    await fireEvent.changeText(screen.getByLabelText(t.walk.title), 'Balade');
    await fireEvent.changeText(screen.getByLabelText(t.walk.locationLabel), 'Fontaine');
    await placePin();
    await fireEvent.press(screen.getByRole('button', { name: t.walk.create }));

    expect(await screen.findAllByText(t.common.fieldInvalid)).toHaveLength(2);
    expect(screen.getByText(t.errors['validation.failed'])).toBeTruthy();
  });
});

describe('edit a walk', () => {
  const path = `/api/v1/walks/${created.id}`;

  async function openEdit(patch: () => Response) {
    const result = mockApi({ [`GET ${path}`]: () => ok(created), [`PATCH ${path}`]: patch });
    await sessionStore.set(authResponse());
    await renderRouter(APP_DIR, { initialUrl: `/walks/${created.id}/edit` });
    await screen.findByDisplayValue(created.title);
    return result;
  }

  it('is prefilled and sends every field', async () => {
    const { calls } = await openEdit(() => ok(created));
    await fireEvent.changeText(screen.getByDisplayValue(created.title), 'Balade modifiée');
    await fireEvent.changeText(screen.getByDisplayValue(created.rules), '');
    await fireEvent.press(screen.getByRole('button', { name: t.common.save }));

    await waitFor(() => expect(calls.some((c) => c.method === 'PATCH')).toBe(true));
    expect(calls.find((c) => c.method === 'PATCH')!.json).toMatchObject({
      title: 'Balade modifiée',
      rules: '',
      description: created.description,
      locationLabel: created.locationLabel,
      maxDogs: created.maxDogs,
      allowedSizes: created.allowedSizes,
    });
  });

  it.each(['walk.capacity_below_registered', 'walk.size_in_use'] as const)(
    'shows %s on its field',
    async (code) => {
      await openEdit(() => problemResponse(409, code));
      await fireEvent.press(screen.getByRole('button', { name: t.common.save }));
      // Once on the field, once as the form message.
      expect(await screen.findAllByText(t.errors[code])).toHaveLength(2);
    },
  );

  it('drops the refusal message once the field is corrected', async () => {
    await openEdit(() => problemResponse(409, 'walk.size_in_use'));
    await fireEvent.press(screen.getByRole('button', { name: t.common.save }));
    expect(await screen.findAllByText(t.errors['walk.size_in_use'])).toHaveLength(2);
    await fireEvent.press(screen.getByRole('checkbox', { name: 'Petit' }));
    expect(screen.queryByText(t.errors['walk.size_in_use'])).toBeNull();
  });

  it('refuses to edit a walk I do not organise', async () => {
    mockApi({ [`GET ${path}`]: () => ok({ ...created, isOrganizer: false }) });
    await sessionStore.set(authResponse());
    await renderRouter(APP_DIR, { initialUrl: `/walks/${created.id}/edit` });
    expect(await screen.findByText(t.walk.notOrganizer)).toBeTruthy();
  });
});

describe('walk form on the form template (charter 6.6)', () => {
  it('shows the fawn preview block, which follows the title and the place as they are typed', async () => {
    mockApi({});
    await openNewWalk();

    expect(screen.getAllByTestId(/^coat-block-/)).toHaveLength(1);
    expect(screen.getByTestId('coat-block-fawn')).toBeTruthy();
    expect(screen.getByText(t.walk.previewKicker)).toBeTruthy();
    expect(screen.getByText(t.walk.previewTitleEmpty)).toBeTruthy();

    await fireEvent.changeText(screen.getByLabelText(t.walk.title), 'Tour du lac');
    await fireEvent.changeText(screen.getByLabelText(t.walk.locationLabel), 'Fontaine');
    expect(screen.queryByText(t.walk.previewTitleEmpty)).toBeNull();
    // Title in the block (the field holds it as its value, not as text), then the place in its caption.
    expect(screen.getByText('Tour du lac')).toBeTruthy();
    expect(screen.getByText('Fontaine')).toBeTruthy();
  });

  it('is cut into sections, with « Facultatif » on the two optional fields and nowhere else', async () => {
    mockApi({});
    await openNewWalk();

    const headers = screen.getAllByRole('header').map((node) => node.props.children);
    expect(headers).toEqual(
      expect.arrayContaining([
        t.walk.sectionWalk,
        t.walk.meetingPoint,
        t.walk.sectionDogs,
        t.walk.sectionRepeat,
      ]),
    );
    expect(screen.getAllByText(t.common.optional)).toHaveLength(2); // description, rules
    expect(screen.queryByText(/facultatif/)).toBeNull();
  });

  it('chooses the leash and the access with two segmented controls, the sizes with chips', async () => {
    mockApi({});
    await openNewWalk();

    const radios = screen.getAllByRole('radio').map((node) => node.props.accessibilityLabel);
    expect(radios).toEqual([
      'Laisse obligatoire',
      'Liberté possible',
      'Ouverte',
      'Sur approbation',
    ]);
    expect(screen.getAllByRole('checkbox')).toHaveLength(3); // the sizes
    await fireEvent.press(screen.getByRole('radio', { name: 'Liberté possible' }));
    expect(screen.getByRole('radio', { name: 'Liberté possible' })).toBeSelected();
  });

  it('docks « Créer la balade » as the one primary button, with no reason line while it can be pressed', async () => {
    mockApi({});
    await openNewWalk();

    expect(screen.getByTestId('action-bar-primary')).toHaveTextContent(t.walk.create);
    expect(screen.getAllByRole('button', { name: t.walk.create })).toHaveLength(1);
    expect(screen.queryByTestId('action-bar-note')).toBeNull();
  });

  it('docks « Enregistrer » on edit, without the weekly switch', async () => {
    mockApi({ [`GET /api/v1/walks/${created.id}`]: () => ok(created) });
    await sessionStore.set(authResponse());
    await renderRouter(APP_DIR, { initialUrl: `/walks/${created.id}/edit` });
    await screen.findByDisplayValue(created.title);

    expect(screen.getByTestId('action-bar-primary')).toHaveTextContent(t.common.save);
    expect(screen.queryByText(t.walk.repeatWeekly)).toBeNull();
    expect(screen.queryByText(t.walk.sectionRepeat)).toBeNull();
  });
});
