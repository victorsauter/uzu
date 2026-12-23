import * as Haptics from 'expo-haptics';
import { act, fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';

import { sessionStore } from '@/auth/sessionStore';
import { formatShortDay } from '@/lib/dates';
import { validateWalk, emptyWalkForm, toCreateWalkRequest } from '@/lib/forms';
import { t } from '@/strings';
import { authResponse, testUser, walkDetail } from '@/test/fixtures';
import { mockApi, ok, problemResponse } from '@/test/mockApi';
import { readableUntilFail } from '@/test/reread';
import { topHeader } from '@/test/nodes';
import { placeMeetingPoint } from '@/test/walkForm';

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

/** The person places the pin on the full map: the meeting point is now a deliberate choice. */
async function placePin(coordinate = { latitude: 47.5287, longitude: 7.1912 }) {
  await placeMeetingPoint(coordinate);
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
    // On the fields only: no second message for the form.
    expect(screen.queryByText(t.errors['validation.failed'])).toBeNull();
    expect(screen.queryByTestId('action-bar-note')).toBeNull();
  });

  it('shows a refusal without a field in the docked bar, until the form changes', async () => {
    mockApi({ 'POST /api/v1/walks': () => problemResponse(403) });
    await openNewWalk();
    await fireEvent.changeText(screen.getByLabelText(t.walk.title), 'Balade');
    await fireEvent.changeText(screen.getByLabelText(t.walk.locationLabel), 'Fontaine');
    await placePin();
    await fireEvent.press(screen.getByRole('button', { name: t.walk.create }));

    expect(await screen.findByTestId('action-bar-note')).toHaveTextContent(t.errors.forbidden);
    await fireEvent.changeText(screen.getByLabelText(t.walk.title), 'Balade du soir');
    expect(screen.queryByTestId('action-bar-note')).toBeNull();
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
      // Once, on the field: no second message for the form.
      expect(await screen.findAllByText(t.errors[code])).toHaveLength(1);
      expect(screen.queryByTestId('action-bar-note')).toBeNull();
    },
  );

  it('drops the refusal message once the field is corrected', async () => {
    await openEdit(() => problemResponse(409, 'walk.size_in_use'));
    await fireEvent.press(screen.getByRole('button', { name: t.common.save }));
    expect(await screen.findByText(t.errors['walk.size_in_use'])).toBeTruthy();
    await fireEvent.press(screen.getByRole('checkbox', { name: 'Petit' }));
    expect(screen.queryByText(t.errors['walk.size_in_use'])).toBeNull();
  });

  it('keeps what was typed and the refusal when the walk cannot be read again', async () => {
    const read = readableUntilFail(() => created);
    mockApi({
      [`GET ${path}`]: read.handler,
      [`PATCH ${path}`]: () => problemResponse(409, 'walk.size_in_use'),
    });
    await sessionStore.set(authResponse());
    await renderRouter(APP_DIR, { initialUrl: `/walks/${created.id}/edit` });
    await fireEvent.changeText(await screen.findByDisplayValue(created.title), 'Balade modifiée');

    read.fail();
    await fireEvent.press(screen.getByRole('button', { name: t.common.save }));
    // The refusal makes the walk stale: it is read again under the form, and that read fails.
    await read.refused();

    expect(screen.getByDisplayValue('Balade modifiée')).toBeTruthy();
    expect(screen.getByText(t.errors['walk.size_in_use'])).toBeTruthy();
    expect(screen.getByRole('button', { name: t.common.save })).toBeTruthy();
  });

  it('keeps the form of a walk deleted meanwhile, and each save says why it is refused', async () => {
    const read = readableUntilFail(() => created);
    const { calls } = mockApi({
      [`GET ${path}`]: read.handler,
      [`PATCH ${path}`]: () => problemResponse(404, 'walk.not_found'),
    });
    await sessionStore.set(authResponse());
    await renderRouter(APP_DIR, { initialUrl: `/walks/${created.id}/edit` });
    await fireEvent.changeText(await screen.findByDisplayValue(created.title), 'Balade modifiée');

    read.fail(404, 'walk.not_found');
    await fireEvent.press(screen.getByRole('button', { name: t.common.save }));
    await read.refused();
    expect(screen.getByTestId('action-bar-note')).toHaveTextContent(t.errors['walk.not_found']);

    // Typing again clears the reason, and the next save gives it again.
    await fireEvent.changeText(screen.getByDisplayValue('Balade modifiée'), 'Balade du matin');
    expect(screen.queryByTestId('action-bar-note')).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: t.common.save }));
    expect(await screen.findByTestId('action-bar-note')).toHaveTextContent(
      t.errors['walk.not_found'],
    );
    expect(calls.filter((c) => c.method === 'PATCH')).toHaveLength(2);
    expect(screen.getByDisplayValue('Balade du matin')).toBeTruthy();
  });

  it('shows the error, not an empty form, when the walk was never read', async () => {
    mockApi({ [`GET ${path}`]: () => problemResponse(404, 'walk.not_found') });
    await sessionStore.set(authResponse());
    await renderRouter(APP_DIR, { initialUrl: `/walks/${created.id}/edit` });

    expect(await screen.findByText(t.walk.notFoundTitle)).toBeTruthy();
    expect(screen.queryByRole('button', { name: t.common.save })).toBeNull();
  });

  it('refuses to edit a walk I do not organise', async () => {
    mockApi({ [`GET ${path}`]: () => ok({ ...created, isOrganizer: false }) });
    await sessionStore.set(authResponse());
    await renderRouter(APP_DIR, { initialUrl: `/walks/${created.id}/edit` });
    expect(await screen.findByText(t.walk.notOrganizer)).toBeTruthy();
  });
});

describe('walk form on the form template (charter 6.6)', () => {
  it('shows the preview block with its sticker, which follows the title as it is typed', async () => {
    mockApi({});
    await openNewWalk();

    // One preview, no coat block: the block of the mock-ups, with the « Aperçu » sticker.
    expect(screen.getByTestId('walk-preview')).toBeTruthy();
    expect(screen.queryByTestId(/^coat-block-/)).toBeNull();
    expect(screen.getByText(t.walk.previewKicker)).toBeTruthy();
    expect(screen.getByText(t.walk.previewTitleEmpty)).toBeTruthy();

    await fireEvent.changeText(screen.getByLabelText(t.walk.title), 'Tour du lac');
    expect(screen.queryByText(t.walk.previewTitleEmpty)).toBeNull();
    // The title in the block (the field holds it as its value, not as text).
    expect(screen.getByText('Tour du lac')).toBeTruthy();
  });

  it('is cut into sections, with « Facultatif » on the two optional fields and nowhere else', async () => {
    mockApi({});
    await openNewWalk();

    const headers = screen.getAllByRole('header').map((node) => node.props.children);
    expect(headers).toEqual(
      expect.arrayContaining([t.walk.sectionWalk, t.walk.meetingPoint, t.walk.sectionDogs]),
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

  it.each([
    ['while it loads', () => new Promise<Response>(() => {}), null],
    ['when it is not found', () => problemResponse(404), t.walk.notFoundTitle],
    [
      'when I am not the organizer',
      () => ok({ ...created, isOrganizer: false }),
      t.walk.notOrganizer,
    ],
  ])('has the header of the form %s', async (_case, answer, message) => {
    mockApi({ [`GET /api/v1/walks/${created.id}`]: answer });
    await sessionStore.set(authResponse());
    await renderRouter(APP_DIR, { initialUrl: `/walks/${created.id}/edit` });

    if (message) expect(await screen.findByText(message)).toBeTruthy();
    await waitFor(() =>
      expect(topHeader()).toMatchObject({ title: t.walk.editTitle, hideBackButton: true }),
    );
  });

  it('docks « Enregistrer » on edit, without the weekly switch', async () => {
    mockApi({ [`GET /api/v1/walks/${created.id}`]: () => ok(created) });
    await sessionStore.set(authResponse());
    await renderRouter(APP_DIR, { initialUrl: `/walks/${created.id}/edit` });
    await screen.findByDisplayValue(created.title);

    expect(screen.getByTestId('action-bar-primary')).toHaveTextContent(t.common.save);
    expect(screen.queryByText(t.walk.repeatWeekly)).toBeNull();
  });
});

describe('walk form rows of the mock-ups (issue #89)', () => {
  async function openDurationSheet() {
    await fireEvent.press(screen.getByRole('button', { name: `${t.walk.duration} : 1 h` }));
    return screen.findByTestId('duration-sheet');
  }

  it('puts the date, the time and the duration on one row, under their two labels', async () => {
    mockApi({});
    await openNewWalk();

    // « Date et heure » over the date and the time, « Durée » over the duration.
    expect(screen.getByText(t.walk.startsAt)).toBeTruthy();
    expect(screen.getByText(t.walk.duration)).toBeTruthy();
    expect(screen.getByRole('button', { name: new RegExp(`^${t.walk.pickDate} : `) })).toBeTruthy();
    expect(screen.getByRole('button', { name: new RegExp(`^${t.walk.pickTime} : `) })).toBeTruthy();
    expect(screen.getByRole('button', { name: `${t.walk.duration} : 1 h` })).toBeTruthy();
  });

  it('writes the day short, « jeu. 10 déc. »', async () => {
    mockApi({});
    await openNewWalk();

    const dateButton = screen.getByRole('button', { name: new RegExp(`^${t.walk.pickDate} : `) });
    expect(dateButton.props.accessibilityLabel).toMatch(/: \p{L}+\. \d{1,2} \p{L}+\.?$/u);
    expect(formatShortDay(new Date('2026-12-10T18:30:00'))).toBe('jeu. 10 déc.');
  });

  it('chooses the duration in a sheet of 32 values, from 15 min to 8 h', async () => {
    mockApi({});
    await openNewWalk();
    expect(screen.queryByTestId('duration-sheet')).toBeNull();

    await openDurationSheet();
    const labels = screen.getAllByRole('menuitem').map((node) => node.props.accessibilityLabel);
    expect(labels).toHaveLength(32);
    expect(labels[0]).toBe('15 min');
    expect(labels[1]).toBe('30 min');
    expect(labels[3]).toBe('1 h');
    expect(labels[31]).toBe('8 h');
    // The range is said under the title, and the current value is the checked one.
    expect(screen.getByText('Entre 15 min et 8 h.')).toBeTruthy();
    expect(screen.getByRole('menuitem', { name: '1 h' })).toBeSelected();
  });

  it('applies the chosen duration to the preview and to the request, then closes the sheet', async () => {
    const { calls } = mockApi({
      'POST /api/v1/walks': () => ok(created),
      'GET /api/v1/walks/new-walk-id': () => ok(created),
      'GET /api/v1/me/dogs': () => ok([]),
    });
    await openNewWalk();

    await openDurationSheet();
    await fireEvent.press(screen.getByRole('menuitem', { name: '2 h' }));

    expect(screen.queryByTestId('duration-sheet')).toBeNull();
    expect(screen.getByRole('button', { name: `${t.walk.duration} : 2 h` })).toBeTruthy();
    expect(screen.getByTestId('walk-preview')).toHaveTextContent(/ · 2 h/);

    await fireEvent.changeText(screen.getByLabelText(t.walk.title), 'Balade du soir');
    await fireEvent.changeText(screen.getByLabelText(t.walk.locationLabel), 'Fontaine');
    await placePin();
    await fireEvent.press(screen.getByRole('button', { name: t.walk.create }));
    await waitFor(() => expect(calls.some((c) => c.method === 'POST')).toBe(true));
    expect(calls.find((c) => c.method === 'POST')!.json).toMatchObject({ durationMinutes: 120 });
  });

  it('closes the duration sheet from its backdrop without changing the duration', async () => {
    mockApi({});
    await openNewWalk();

    await openDurationSheet();
    await fireEvent.press(screen.getByTestId('duration-sheet-backdrop'));
    expect(screen.queryByTestId('duration-sheet')).toBeNull();
    expect(screen.getByRole('button', { name: `${t.walk.duration} : 1 h` })).toBeTruthy();
  });

  it('shows the meeting point as a small map that opens the full map, and « Terminer » closes it', async () => {
    mockApi({});
    await openNewWalk();

    expect(screen.getByTestId('meeting-point-preview')).toBeTruthy();
    // The full map is not there until the small one is touched.
    expect(screen.queryByTestId('meeting-point-map')).toBeNull();
    expect(screen.queryByTestId('meeting-point-modal')).toBeNull();

    await fireEvent.press(screen.getByRole('button', { name: t.walk.meetingPointPreview }));
    expect(screen.getByTestId('meeting-point-modal')).toBeTruthy();
    expect(screen.getByTestId('meeting-point-map')).toBeTruthy();

    await fireEvent.press(screen.getByRole('button', { name: t.walk.meetingPointDone }));
    expect(screen.queryByTestId('meeting-point-modal')).toBeNull();
    expect(screen.queryByTestId('meeting-point-map')).toBeNull();
  });

  it('puts the weekly repeat in a bordered row without a section of its own', async () => {
    mockApi({});
    await openNewWalk();

    const headers = screen.getAllByRole('header').map((node) => node.props.children);
    // The preview title is a heading too; the sections are the three after it.
    expect(headers).toEqual([
      t.walk.previewTitleEmpty,
      t.walk.sectionWalk,
      t.walk.meetingPoint,
      t.walk.sectionDogs,
    ]);
    expect(screen.getByText(t.walk.repeatWeekly)).toBeTruthy();
    // The helper stays, under the box.
    expect(screen.getByText(t.walk.repeatWeeklyHint)).toBeTruthy();
  });

  it('words the description and the rules as in the mock-ups', async () => {
    mockApi({});
    await openNewWalk();

    expect(screen.getByPlaceholderText(t.walk.descriptionHint)).toBeTruthy();
    expect(screen.getByPlaceholderText(t.walk.rulesHint)).toBeTruthy();
    expect(t.walk.rulesHint).toBe('Règles supplémentaires');
  });

  it('shows the start and the duration in words in the preview', async () => {
    mockApi({});
    await openNewWalk();

    // « lundi 7 décembre à 10:00 · 1 h »: the long day, the time, then the duration.
    expect(screen.getByTestId('walk-preview')).toHaveTextContent(/\d{1,2}:\d{2} · 1 h/);
  });
});
