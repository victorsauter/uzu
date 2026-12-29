import { act, fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';
import { Alert, Platform, StyleSheet, useColorScheme } from 'react-native';

import type { OrganizationDetail } from '@/api/types';
import { sessionStore } from '@/auth/sessionStore';
import { format, t } from '@/strings';
import { frenchSpaces } from '@/strings/frenchSpaces';
import {
  authResponse,
  changeRequestFixture,
  jsonResponse,
  myMembership,
  organizationDetail,
  organizationSummary,
  orgId,
} from '@/test/fixtures';
import { chooseFromMenu } from '@/test/menu';
import { mockApi, ok, problemResponse, screenCalls, type MockHandler } from '@/test/mockApi';
import { pressHeaderItem, spinnerNodes, topHeader } from '@/test/nodes';
import { comeBackAfter, readableUntilFail } from '@/test/reread';
import { darkColors, lightColors } from '@/theme/tokens';

/**
 * The owner asks for another name or type, waits and may cancel (V2 §4.14, charter 6.8). One test per
 * validated drawing (`docs/design/mockups/org-owner-O1` to `O3`), with the texts as they are drawn.
 */

const APP_DIR = './src/app';
const orgPath = `/api/v1/organizations/${orgId}`;
const requestsPath = `${orgPath}/change-requests`;
const pageUrl = `/organizations/${orgId}`;
const editUrl = `${pageUrl}/edit`;
const requestUrl = `${pageUrl}/change-request`;

const NAME = 'Club canin du Sundgau';
const NEW_NAME = 'Amicale canine du Sundgau';
const LOCKED =
  'Ton organisation est validée : l’équipe Uzu vérifie tout changement de nom ou de type.';
const ALREADY = 'Une demande est déjà en attente.';

/** A text as a mock-up writes it, with the no-break spaces that the app puts in every text. */
const drawn = frenchSpaces;

/** Yesterday at 18:42, the moment of the drawings. */
function yesterday() {
  const date = new Date();
  date.setDate(date.getDate() - 1);
  date.setHours(18, 42, 0, 0);
  return date.toISOString();
}

const nameRequest = (overrides = {}) =>
  changeRequestFixture({
    previousName: NAME,
    requestedName: NEW_NAME,
    createdAt: yesterday(),
    ...overrides,
  });
const kindRequest = () => nameRequest({ requestedName: NAME, requestedKind: 'Kennel' });
const bothRequest = () =>
  nameRequest({ requestedName: 'Pension et école du Sundgau', requestedKind: 'Kennel' });

const club = (overrides: Partial<OrganizationDetail> = {}) =>
  organizationDetail({
    name: NAME,
    city: 'Altkirch',
    myMembership: myMembership('Owner'),
    ...overrides,
  });

/** The page as a version of the app from before the change requests saved it on the phone. */
function savedByAnEarlierVersion(overrides: Partial<OrganizationDetail> = {}): OrganizationDetail {
  const {
    changeRequest: _request,
    approvedAt: _approved,
    resubmittedAt: _resubmitted,
    rejectionReason: _reason,
    ...page
  } = club(overrides);
  return page as OrganizationDetail;
}

afterEach(async () => {
  await act(() => sessionStore.clear());
  jest.restoreAllMocks();
  jest.mocked(useColorScheme).mockReturnValue('light');
});

async function openAt(url: string, routes: Record<string, MockHandler>) {
  const mocked = mockApi(routes);
  await sessionStore.set(authResponse());
  await renderRouter(APP_DIR, { initialUrl: url });
  return mocked;
}

const button = (name: string) => screen.getByRole('button', { name });
const field = () => screen.getByLabelText('Nouveau nom');
const kind = (label: string) => screen.getByRole('radio', { name: label });
const note = () => screen.queryByTestId('action-bar-note');
const styleOf = (node: { props: { style?: unknown } }) =>
  StyleSheet.flatten(node.props.style as never) as Record<string, unknown>;
/** Every text on screen, from top to bottom. */
const texts = () => screen.getAllByText(/./).map((node) => node.props.children as unknown);

/** The banner that holds `text`. */
function bannerOf(text: string) {
  let node = screen.getByText(text).parent;
  while (node && node.props.accessibilityRole !== 'alert') node = node.parent;
  return node!;
}

describe('« Modifier l’organisation » (O1)', () => {
  async function openEdit(page: OrganizationDetail, extra: Record<string, MockHandler> = {}) {
    const mocked = await openAt(editUrl, {
      [`GET ${orgPath}`]: () => ok(page),
      [`PATCH ${orgPath}`]: () => ok(organizationSummary()),
      ...extra,
    });
    await screen.findByRole('button', { name: 'Enregistrer' });
    return mocked;
  }

  it('shows the name and the type of an approved organisation, with « Demander un changement »', async () => {
    await openEdit(club());

    expect(screen.getByLabelText(`Nom : ${NAME}`)).toBeTruthy();
    expect(screen.getByLabelText('Type d’organisation : Club')).toBeTruthy();
    expect(screen.getByText(drawn(LOCKED))).toBeTruthy();
    expect(button('Demander un changement')).toBeEnabled();
    expect(styleOf(button('Demander un changement'))).toMatchObject({
      backgroundColor: lightColors.primarySoft,
      minHeight: 44,
    });
    expect(screen.queryByText(ALREADY)).toBeNull();
    // Shown, not editable; the rest still is.
    expect(screen.queryByDisplayValue(NAME)).toBeNull();
    expect(screen.queryByRole('radio')).toBeNull();
    expect(screen.getByDisplayValue('Altkirch')).toBeTruthy();
  });

  it('disables the button while a request waits, and says why just above it', async () => {
    await openEdit(club({ changeRequest: nameRequest() }));

    expect(button('Demander un changement')).toBeDisabled();
    const all = texts();
    expect(all.indexOf(ALREADY)).toBe(all.indexOf(drawn(LOCKED)) + 1);
    expect(all.indexOf('Demander un changement')).toBe(all.indexOf(ALREADY) + 1);
    // Today's name, not the one asked for.
    expect(screen.getByLabelText(`Nom : ${NAME}`)).toBeTruthy();
    expect(screen.queryByText(NEW_NAME)).toBeNull();
    // The rest of the page is still saved.
    expect(button('Enregistrer')).toBeEnabled();
  });

  it.each(['Pending', 'Rejected'] as const)(
    'keeps the name and the type editable when the page is %s and was never approved',
    async (status) => {
      await openEdit(club({ status, approvedAt: null }));
      expect(screen.getByDisplayValue(NAME)).toBeTruthy();
      expect(kind('Club')).toBeChecked();
      expect(screen.queryByRole('button', { name: 'Demander un changement' })).toBeNull();
    },
  );

  it.each(['Pending', 'Rejected'] as const)(
    'keeps them locked once the approval was withdrawn, without a request (now %s)',
    async (status) => {
      await openEdit(club({ status }));

      expect(screen.getByLabelText(`Nom : ${NAME}`)).toBeTruthy();
      expect(screen.queryByRole('radio')).toBeNull();
      // Not « Ton organisation est validée ».
      expect(screen.queryByText(drawn(LOCKED))).toBeNull();
      expect(
        screen.getByText('L’équipe Uzu vérifie tout changement de nom ou de type.'),
      ).toBeTruthy();
      expect(button('Demander un changement')).toBeEnabled();
    },
  );

  it('leaves them editable on a withdrawn page saved without the date of its approval', async () => {
    await openEdit(savedByAnEarlierVersion({ status: 'Rejected' }));
    expect(screen.getByDisplayValue(NAME)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Demander un changement' })).toBeNull();
  });

  it('does not call an organisation approved when its approval was withdrawn under a request', async () => {
    await openEdit(club({ status: 'Rejected', changeRequest: nameRequest() }));

    expect(screen.getByLabelText(`Nom : ${NAME}`)).toBeTruthy();
    expect(screen.queryByText(drawn(LOCKED))).toBeNull();
    expect(
      screen.getByText('L’équipe Uzu vérifie tout changement de nom ou de type.'),
    ).toBeTruthy();
    expect(button('Demander un changement')).toBeDisabled();
  });

  it('takes a page saved by an earlier version, without the field, as having no request', async () => {
    await openEdit(savedByAnEarlierVersion());
    expect(button('Demander un changement')).toBeEnabled();
  });

  it('locks them as soon as the page read again is approved, for good, and never sends them', async () => {
    let page = club({ status: 'Pending', approvedAt: null });
    const { calls } = await openEdit(page, { [`GET ${orgPath}`]: () => ok(page) });
    await fireEvent.changeText(screen.getByDisplayValue(NAME), 'Cl');
    await fireEvent.changeText(screen.getByDisplayValue('Altkirch'), 'Ferrette');

    // Corrected by the Uzu team, then approved.
    page = club({ name: NEW_NAME, kind: 'Educator' });
    await comeBackAfter(10);
    expect(await screen.findByLabelText(`Nom : ${NEW_NAME}`)).toBeTruthy();
    expect(screen.getByLabelText('Type d’organisation : Éducateur')).toBeTruthy();
    page = { ...page, status: 'Rejected' };
    await comeBackAfter(10);
    await screen.findByText('L’équipe Uzu vérifie tout changement de nom ou de type.');
    expect(screen.queryByRole('radio')).toBeNull();

    await fireEvent.press(button('Enregistrer'));
    await waitFor(() => expect(calls.some((c) => c.method === 'PATCH')).toBe(true));
    const body = calls.find((c) => c.method === 'PATCH')!.json;
    expect(body).toHaveProperty('city', 'Ferrette');
    expect(body).not.toHaveProperty('name');
    expect(body).not.toHaveProperty('kind');
  });
});

describe('the request (O2)', () => {
  const EXPLANATION =
    'Le nom et le type actuels restent affichés jusqu’à la réponse de l’équipe Uzu.';
  const NAME_HINT = drawn(`Aujourd’hui : ${NAME}\nEntre 3 et 80 caractères.`);
  const UNCHANGED = 'Change le nom ou le type pour envoyer la demande.';
  const send = () => button('Envoyer la demande');

  async function openRequest(
    post: MockHandler = () => jsonResponse(nameRequest(), 201),
    page: OrganizationDetail = club(),
  ) {
    const mocked = await openAt(requestUrl, {
      [`GET ${orgPath}`]: () => ok(page),
      [`POST ${requestsPath}`]: post,
    });
    await screen.findByLabelText('Nouveau nom');
    return mocked;
  }

  it('opens on today’s values: nothing to send yet, and the button says why', async () => {
    const { calls } = await openRequest();

    expect(topHeader()).toMatchObject({ title: 'Demander un changement' });
    expect(screen.getByText(EXPLANATION)).toBeTruthy();
    expect(screen.getByRole('header', { name: 'Ce que tu veux changer' })).toBeTruthy();
    expect(field().props.value).toBe(NAME);
    expect(screen.getByText(NAME_HINT)).toBeTruthy();
    expect(screen.getByLabelText('Nouveau type').props.accessibilityRole).toBe('radiogroup');
    for (const label of ['Éducateur', 'Pension', 'Autre professionnel']) {
      expect(kind(label)).not.toBeChecked();
    }
    expect(kind('Club')).toBeChecked();
    expect(screen.getByText(drawn('Aujourd’hui : Club'))).toBeTruthy();
    expect(send()).toBeDisabled();
    expect(note()).toHaveTextContent(UNCHANGED);

    // Spaces around the name change nothing, as for the API.
    await fireEvent.changeText(field(), ` ${NAME} `);
    expect(send()).toBeDisabled();
    expect(calls.some((c) => c.method === 'POST')).toBe(false);
  });

  it('sends a new name alone', async () => {
    const { calls } = await openRequest();
    await fireEvent.changeText(field(), ` ${NEW_NAME} `);

    expect(send()).toBeEnabled();
    expect(note()).toBeNull();
    // Today's value stays under the field.
    expect(screen.getByText(NAME_HINT)).toBeTruthy();
    await fireEvent.press(send());
    await waitFor(() => expect(calls.some((c) => c.method === 'POST')).toBe(true));
    expect(calls.find((c) => c.method === 'POST')).toMatchObject({
      path: requestsPath,
      json: { name: NEW_NAME },
    });
  });

  it('sends a new type alone, then a name and a type in one request', async () => {
    const { calls } = await openRequest(() => problemResponse(429, 'rate_limit.exceeded'));
    await fireEvent.press(kind('Pension'));
    expect(kind('Pension')).toBeChecked();
    expect(screen.getByText(drawn('Aujourd’hui : Club'))).toBeTruthy();
    await fireEvent.press(send());
    await screen.findByText(t.errors.tooManyRequests);

    await fireEvent.changeText(field(), 'Pension et école du Sundgau');
    // The refusal no longer applies.
    expect(note()).toBeNull();
    await fireEvent.press(send());
    await screen.findByText(t.errors.tooManyRequests);
    expect(calls.filter((c) => c.method === 'POST').map((c) => c.json)).toEqual([
      { kind: 'Kennel' },
      { name: 'Pension et école du Sundgau', kind: 'Kennel' },
    ]);
  });

  it('shows a name too short under its field, and sends nothing', async () => {
    const { calls } = await openRequest();
    await fireEvent.changeText(field(), 'CS');
    await fireEvent.press(send());

    expect(styleOf(await screen.findByText('Entre 3 et 80 caractères.')).color).toBe(
      lightColors.danger,
    );
    // The error takes the place of the help of the field, today's name included.
    expect(screen.queryByText(NAME_HINT)).toBeNull();
    expect(styleOf(field()).borderColor).toBe(lightColors.danger);
    expect(note()).toBeNull();
    expect(send()).toBeEnabled();
    expect(calls.some((c) => c.method === 'POST')).toBe(false);
  });

  it('says that an empty name is required', async () => {
    await openRequest();
    await fireEvent.changeText(field(), ' ');
    await fireEvent.press(send());
    expect(await screen.findByText(t.common.required)).toBeTruthy();
  });

  it('explains a request that could not leave just above the button, and keeps what was typed', async () => {
    await openRequest(() => {
      throw new TypeError('Network request failed');
    });
    await fireEvent.changeText(field(), NEW_NAME);
    await fireEvent.press(send());

    expect(
      await screen.findByText('Impossible de joindre le serveur. Vérifie ta connexion internet.'),
    ).toBeTruthy();
    expect(note()).toHaveTextContent(t.errors.network);
    expect(styleOf(note()!).color).toBe(lightColors.danger);
    expect(send()).toBeEnabled();
    expect(field().props.value).toBe(NEW_NAME);
    expect(screen).toHavePathname(requestUrl);
  });

  it.each([
    [403, 'organization.forbidden'],
    [404, 'organization.not_found'],
    [409, 'organization.not_approved'],
    [409, 'organization.closed'],
    [409, 'organization_change.already_pending'],
    [409, 'organization_change.unchanged'],
  ] as const)('explains the refusal %i %s just above the button', async (status, code) => {
    await openRequest(() => problemResponse(status, code));
    await fireEvent.changeText(field(), NEW_NAME);
    await fireEvent.press(send());

    await waitFor(() => expect(note()).toHaveTextContent(t.errors[code]));
    expect(screen.getAllByText(t.errors[code])).toHaveLength(1);
    expect(field().props.value).toBe(NEW_NAME);
    expect(screen).toHavePathname(requestUrl);
  });

  it('shows a name the API refuses under its field', async () => {
    await openRequest(() =>
      jsonResponse(
        { title: 'x', status: 400, code: 'validation.failed', errors: { name: ['Too short.'] } },
        400,
      ),
    );
    await fireEvent.changeText(field(), NEW_NAME);
    await fireEvent.press(send());
    expect(await screen.findByText(t.common.fieldInvalid)).toBeTruthy();
    expect(note()).toBeNull();
  });

  it('does not say « already waiting » of the request just sent, while the screen leaves', async () => {
    let page = club();
    // Opened by its address: nothing under it to go back to, so it stays on screen.
    const { calls } = await openAt(requestUrl, {
      [`GET ${orgPath}`]: () => ok(page),
      [`POST ${requestsPath}`]: () => {
        page = club({ changeRequest: nameRequest() });
        return jsonResponse(page.changeRequest, 201);
      },
    });
    await fireEvent.changeText(await screen.findByLabelText('Nouveau nom'), NEW_NAME);
    const reads = () => calls.filter((c) => c.method === 'GET' && c.path === orgPath).length;
    const before = reads();
    await fireEvent.press(send());

    await waitFor(() => expect(reads()).toBeGreaterThan(before));
    await act(() => jest.advanceTimersByTimeAsync(100));
    expect(screen).toHavePathname(requestUrl);
    expect(note()).toBeNull();
    expect(screen.queryByText(ALREADY)).toBeNull();
  });

  it('is disabled when a request already waits', async () => {
    await openRequest(undefined, club({ changeRequest: nameRequest() }));
    await fireEvent.changeText(field(), 'Encore un autre nom');
    expect(send()).toBeDisabled();
    expect(note()).toHaveTextContent(ALREADY);
  });

  it('reads the page again after « already waiting », keeping what was typed when that fails', async () => {
    const read = readableUntilFail(() => club());
    await openAt(requestUrl, {
      [`GET ${orgPath}`]: read.handler,
      [`POST ${requestsPath}`]: () => problemResponse(409, 'organization_change.already_pending'),
    });
    await fireEvent.changeText(await screen.findByLabelText('Nouveau nom'), NEW_NAME);
    read.fail();
    await fireEvent.press(send());
    await read.refused();
    expect(field().props.value).toBe(NEW_NAME);
    expect(note()).toHaveTextContent(ALREADY);
  });
});

describe('the request over the form', () => {
  /** The page, its form with a city typed, then the request. */
  async function openOverTheForm() {
    let page = club();
    const mocked = await openAt(pageUrl, {
      [`GET ${orgPath}`]: () => ok(page),
      [`PATCH ${orgPath}`]: () => ok(organizationSummary()),
      [`POST ${requestsPath}`]: () => {
        page = club({ changeRequest: nameRequest() });
        return jsonResponse(page.changeRequest, 201);
      },
    });
    await screen.findByRole('button', { name: 'Membres' });
    await chooseFromMenu(format(t.organization.actionsA11y, { name: NAME }), t.organization.edit);
    await fireEvent.changeText(await screen.findByDisplayValue('Altkirch'), 'Ferrette');
    await fireEvent.press(button('Demander un changement'));
    await waitFor(() => expect(screen).toHavePathname(requestUrl));
    await screen.findByLabelText('Nouveau nom');
    return mocked;
  }

  async function saveTheForm(calls: Awaited<ReturnType<typeof openOverTheForm>>['calls']) {
    await fireEvent.press(button('Enregistrer'));
    await waitFor(() => expect(calls.some((c) => c.method === 'PATCH')).toBe(true));
    const body = calls.find((c) => c.method === 'PATCH')!.json;
    expect(body).toHaveProperty('city', 'Ferrette');
    expect(body).not.toHaveProperty('name');
    expect(body).not.toHaveProperty('kind');
    await waitFor(() => expect(screen).toHavePathname(pageUrl));
  }

  it('leaves the form as it was typed when it is given up', async () => {
    const { calls } = await openOverTheForm();
    await fireEvent.changeText(field(), NEW_NAME);
    await pressHeaderItem('Annuler');

    await waitFor(() => expect(screen).toHavePathname(editUrl));
    expect(screen.getByDisplayValue('Ferrette')).toBeTruthy();
    expect(button('Demander un changement')).toBeEnabled();
    expect(calls.some((c) => c.method === 'POST')).toBe(false);
    await saveTheForm(calls);
  });

  it('saves nothing of the form when it is sent, reads the page again and nothing else', async () => {
    const { calls } = await openOverTheForm();
    await fireEvent.changeText(field(), NEW_NAME);
    const before = calls.length;
    await fireEvent.press(button('Envoyer la demande'));

    await waitFor(() => expect(screen).toHavePathname(editUrl));
    await act(() => jest.advanceTimersByTimeAsync(100));
    expect(calls.slice(before).map((c) => `${c.method} ${c.path}`)).toEqual([
      `POST ${requestsPath}`,
      `GET ${orgPath}`,
    ]);
    expect(screen.getByDisplayValue('Ferrette')).toBeTruthy();
    expect(button('Demander un changement')).toBeDisabled();
    expect(screen.getByText(ALREADY)).toBeTruthy();

    await saveTheForm(calls);
    // Back on the page: the request waits there.
    expect(await screen.findByText('Changement en attente')).toBeTruthy();
  });
});

describe('the request that waits, on the page (O3)', () => {
  const SENT_NAME =
    'Demande envoyée hier à 18:42. Le nom actuel reste affiché jusqu’à la réponse de l’équipe Uzu.';

  async function openPage(page: OrganizationDetail, extra: Record<string, MockHandler> = {}) {
    const mocked = await openAt(pageUrl, { [`GET ${orgPath}`]: () => ok(page), ...extra });
    // My membership, or the button to join: the whole page is read.
    await screen.findByText(t.organization.educators);
    return mocked;
  }
  const cancelButton = () => screen.queryByRole('button', { name: 'Annuler la demande' });

  it('tells the owner what is asked and since when, under the name, with a button to cancel', async () => {
    await openPage(club({ changeRequest: nameRequest() }));

    const banner = bannerOf('Changement en attente');
    expect(styleOf(banner).backgroundColor).toBe(lightColors.warningSoft);
    const all = texts();
    const title = all.indexOf('Changement en attente');
    expect(all.slice(title, title + 4)).toEqual([
      'Changement en attente',
      drawn(`Nouveau nom : ${NEW_NAME}`),
      SENT_NAME,
      'Annuler la demande',
    ]);
    // Under the badges, above the description.
    expect(all.indexOf('Responsable')).toBeLessThan(title);
    expect(all.indexOf(club().description)).toBeGreaterThan(title);
    expect(cancelButton()).toBeEnabled();
    expect(styleOf(cancelButton()!)).toMatchObject({
      borderColor: lightColors.warning,
      minHeight: 44,
    });
    // The docked button does not move.
    expect(button('Membres')).toBeEnabled();
  });

  it('keeps the outline of the button on the banner in the dark theme', async () => {
    jest.mocked(useColorScheme).mockReturnValue('dark');
    await openPage(club({ changeRequest: nameRequest() }));

    expect(styleOf(bannerOf('Changement en attente')).backgroundColor).toBe(darkColors.warningSoft);
    expect(styleOf(screen.getByText(SENT_NAME)).color).toBe(darkColors.warning);
    expect(styleOf(cancelButton()!)).toMatchObject({
      backgroundColor: darkColors.surface,
      borderColor: darkColors.warning,
    });
  });

  it('is the same banner on Android', async () => {
    jest.replaceProperty(Platform, 'OS', 'android');
    await openPage(club({ changeRequest: nameRequest() }));

    const all = texts();
    const title = all.indexOf('Changement en attente');
    expect(all.slice(title, title + 4)).toEqual([
      'Changement en attente',
      drawn(`Nouveau nom : ${NEW_NAME}`),
      SENT_NAME,
      'Annuler la demande',
    ]);
    expect(styleOf(cancelButton()!)).toMatchObject({
      borderColor: lightColors.warning,
      minHeight: 44,
    });
    expect(button('Membres')).toBeEnabled();
  });

  it('says it for a name and a type', async () => {
    await openPage(club({ changeRequest: bothRequest() }));
    expect(
      screen.getByText(drawn('Nouveau nom : Pension et école du Sundgau\nNouveau type : Pension')),
    ).toBeTruthy();
    expect(
      screen.getByText(
        'Demande envoyée hier à 18:42. Le nom et le type actuels restent affichés jusqu’à la réponse de l’équipe Uzu.',
      ),
    ).toBeTruthy();
  });

  it('says it for a type alone', async () => {
    await openPage(club({ changeRequest: kindRequest() }));
    expect(screen.getByText(drawn('Nouveau type : Pension'))).toBeTruthy();
    expect(screen.queryByText(/Nouveau nom/)).toBeNull();
    expect(
      screen.getByText(
        'Demande envoyée hier à 18:42. Le type actuel reste affiché jusqu’à la réponse de l’équipe Uzu.',
      ),
    ).toBeTruthy();
  });

  it('tells an educator the same, without the button', async () => {
    await openPage(club({ myMembership: myMembership('Educator'), changeRequest: nameRequest() }));
    expect(screen.getByText('Changement en attente')).toBeTruthy();
    expect(screen.getByText(drawn(`Nouveau nom : ${NEW_NAME}`))).toBeTruthy();
    expect(screen.getByText(SENT_NAME)).toBeTruthy();
    expect(cancelButton()).toBeNull();
    expect(button('Membres')).toBeEnabled();
  });

  it.each([
    ['an ordinary member', club({ myMembership: myMembership('Member') })],
    [
      'a member who was an educator when the page was saved',
      club({ myMembership: myMembership('Member'), changeRequest: nameRequest() }),
    ],
    ['a visitor', club({ myMembership: null })],
    ['the owner when no request waits', club()],
    ['the owner of a page saved by an earlier version', savedByAnEarlierVersion()],
    [
      'the owner when the request no longer waits',
      club({ changeRequest: nameRequest({ status: 'Declined' }) }),
    ],
  ])('shows nothing to %s', async (_, page) => {
    await openPage(page);
    expect(screen.queryByText('Changement en attente')).toBeNull();
    expect(cancelButton()).toBeNull();
  });

  it('keeps the state of the organisation above it when the approval was withdrawn', async () => {
    await openPage(club({ status: 'Rejected', changeRequest: nameRequest() }));
    const all = texts();
    const state = all.indexOf(t.organization.statusBanner.Rejected);
    expect(state).toBeGreaterThan(-1);
    expect(all.indexOf('Changement en attente')).toBe(state + 1);
    expect(cancelButton()).toBeEnabled();
  });

  /** Presses « Annuler la demande » and returns what the system dialog is given. */
  async function askToCancel() {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    await fireEvent.press(cancelButton()!);
    const [title, message, buttons] = alert.mock.calls.at(-1)!;
    return { title, message, buttons: buttons! };
  }

  it.each([
    ['a name', nameRequest, `Le nom reste « ${NAME} ». Tu pourras envoyer une autre demande.`],
    ['a type', kindRequest, 'Le type reste « Club ». Tu pourras envoyer une autre demande.'],
    [
      'a name and a type',
      bothRequest,
      `Le nom reste « ${NAME} » et le type reste « Club ». Tu pourras envoyer une autre demande.`,
    ],
  ])('asks before cancelling a request for %s', async (_, request, message) => {
    const { calls } = await openPage(club({ changeRequest: request() }));
    const dialog = await askToCancel();
    expect(dialog.title).toBe(drawn('Annuler cette demande ?'));
    expect(dialog.message).toBe(drawn(message));
    expect(dialog.buttons.map(({ text, style }) => [text, style])).toEqual([
      ['Ne pas annuler', 'cancel'],
      ['Annuler la demande', 'destructive'],
    ]);
    // Nothing is sent before the answer.
    expect(calls.some((c) => c.method === 'DELETE')).toBe(false);
  });

  const withdrawPath = `${requestsPath}/${nameRequest().id}`;
  const confirm = (buttons: Awaited<ReturnType<typeof askToCancel>>['buttons']) =>
    act(async () => buttons.find((b) => b.style === 'destructive')!.onPress!());

  it('waits on the button while it is sent, then drops the banner and reads the page again only', async () => {
    let release: (response: Response) => void = () => {};
    let page = club({ changeRequest: nameRequest() });
    const { calls } = await openPage(page, {
      [`GET ${orgPath}`]: () => ok(page),
      [`DELETE ${withdrawPath}`]: () => new Promise((resolve) => (release = resolve)),
    });
    const before = screenCalls(calls).length;
    expect(spinnerNodes()).toHaveLength(0);
    await confirm((await askToCancel()).buttons);

    await waitFor(() => expect(spinnerNodes()).toHaveLength(1));
    expect(cancelButton()).toBeDisabled();
    expect(cancelButton()).toBeBusy();

    page = club();
    await act(async () => release(new Response(null, { status: 204 })));
    await waitFor(() => expect(screen.queryByText('Changement en attente')).toBeNull());
    await act(() => jest.advanceTimersByTimeAsync(100));
    expect(
      screenCalls(calls)
        .slice(before)
        .map((c) => `${c.method} ${c.path}`),
    ).toEqual([`DELETE ${withdrawPath}`, `GET ${orgPath}`]);
    expect(screen.getAllByText(NAME).length).toBeGreaterThan(0);
  });

  it.each([
    [403, 'organization.forbidden'],
    [404, 'organization_change.not_found'],
    [409, 'organization_change.not_pending'],
  ] as const)('explains the refusal %i %s in the banner above the name', async (status, code) => {
    await openPage(club({ changeRequest: nameRequest() }), {
      [`DELETE ${withdrawPath}`]: () => problemResponse(status, code),
    });
    await confirm((await askToCancel()).buttons);

    await screen.findByText(t.errors[code]);
    expect(bannerOf(t.errors[code]).props.accessibilityLiveRegion).toBe('polite');
    const all = texts();
    expect(all.indexOf(t.errors[code])).toBeLessThan(all.indexOf('Changement en attente'));
    expect(cancelButton()).toBeEnabled();
  });

  it('shows the page as it is now after a request that no longer waited', async () => {
    let page = club({ changeRequest: nameRequest() });
    await openPage(page, {
      [`GET ${orgPath}`]: () => ok(page),
      [`DELETE ${withdrawPath}`]: () => {
        page = club({ name: NEW_NAME });
        return problemResponse(409, 'organization_change.not_pending');
      },
    });
    await confirm((await askToCancel()).buttons);

    expect(await screen.findByText(t.errors['organization_change.not_pending'])).toBeTruthy();
    await waitFor(() => expect(screen.queryByText('Changement en attente')).toBeNull());
    expect(screen.getAllByText(NEW_NAME).length).toBeGreaterThan(0);
  });

  it('keeps the request and the refusal when the page cannot be read again', async () => {
    const read = readableUntilFail(() => club({ changeRequest: nameRequest() }));
    await openPage(club(), {
      [`GET ${orgPath}`]: read.handler,
      [`DELETE ${withdrawPath}`]: () => problemResponse(409, 'organization_change.not_pending'),
    });
    const { buttons } = await askToCancel();
    read.fail();
    await confirm(buttons);
    await read.refused();
    expect(screen.getByText(t.errors['organization_change.not_pending'])).toBeTruthy();
    expect(screen.getByText('Changement en attente')).toBeTruthy();
  });
});
