import { act, fireEvent, renderRouter, screen, waitFor, within } from 'expo-router/testing-library';
import { Alert, Platform, ScrollView, StyleSheet, useColorScheme } from 'react-native';

import type { MyOrganization, OrganizationDetail } from '@/api/types';
import { sessionStore } from '@/auth/sessionStore';
import { t } from '@/strings';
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
import { chooseFromMenu, openMenu } from '@/test/menu';
import { mockApi, ok, problemResponse, screenCalls, type MockHandler } from '@/test/mockApi';
import { nodesOfType, spinnerNodes } from '@/test/nodes';
import { comeBackAfter, readableUntilFail } from '@/test/reread';
import { darkColors, lightColors } from '@/theme/tokens';

/**
 * What the owner, the educators and the members read once the Uzu team answered (V2 §4.14, charter
 * 6.8). One test per validated drawing (`docs/design/mockups/org-owner-O4` and `O5`), with the texts
 * as they are drawn, then the situations that no mock-up draws.
 */

const orgPath = `/api/v1/organizations/${orgId}`;
const resubmitPath = `${orgPath}/resubmit`;
const pageUrl = `/organizations/${orgId}`;

const NAME = 'Club canin du Sundgau';
/** The reasons of the drawings, as an administrator types them: with plain spaces. */
const R1 =
  '« Fédération » laisse croire que tu représentes les autres clubs du département. Garde un nom qui parle de ton club, par exemple avec ta commune.';
const R2 = 'Dis dans la description qui encadre les séances, et ajoute un numéro de téléphone.';
const R3 = 'Les photos montrent un autre club. Remplace-les par les tiennes.';

/** A text as a mock-up writes it, with the no-break spaces that the app puts in its own texts. */
const drawn = frenchSpaces;
const reason = (typed: string) => `${drawn('Motif : ')}${typed}`;

const FIX = drawn(
  'Corrige ta page dans « Modifier l’organisation », puis demande une nouvelle validation.',
);
const EFFECTS =
  'D’ici là, seuls tes membres voient la page et personne ne peut s’inscrire. Tes balades déjà prévues restent visibles, celles de chaque semaine s’arrêtent.';
const AGAIN = 'Demander une nouvelle validation';
const ASK_AGAIN = 'Faire une autre demande';
const SENT_AGAIN =
  'L’équipe Uzu examine de nouveau ta page. Pour l’instant, seuls ses membres la voient et elle ne peut pas encore proposer de balades.';

/** Yesterday at 18:42, the moment of the drawings. */
function yesterday() {
  const date = new Date();
  date.setDate(date.getDate() - 1);
  date.setHours(18, 42, 0, 0);
  return date.toISOString();
}

const waitingRequest = () =>
  changeRequestFixture({
    previousName: NAME,
    requestedName: 'Amicale canine du Sundgau',
    createdAt: yesterday(),
  });
const declinedRequest = (overrides = {}) =>
  changeRequestFixture({
    previousName: NAME,
    requestedName: 'Fédération canine du Haut-Rhin',
    status: 'Declined',
    decisionReason: R1,
    decidedAt: yesterday(),
    ...overrides,
  });

const club = (overrides: Partial<OrganizationDetail> = {}) =>
  organizationDetail({ name: NAME, myMembership: myMembership('Owner'), ...overrides });
const refused = (overrides: Partial<OrganizationDetail> = {}) =>
  club({
    name: 'Canidés en Sundgau',
    status: 'Rejected',
    approvedAt: null,
    rejectionReason: R2,
    ...overrides,
  });
const withdrawn = (overrides: Partial<OrganizationDetail> = {}) =>
  club({ name: 'Les Pattes du Rhin', status: 'Rejected', rejectionReason: R3, ...overrides });
const sentAgain = (overrides: Partial<OrganizationDetail> = {}) =>
  refused({ status: 'Pending', resubmittedAt: yesterday(), ...overrides });

/** « Mes organisations » with one organisation of mine. */
const mine = (
  status: MyOrganization['organization']['status'],
  approvedAt: string | null = null,
): MyOrganization[] => [
  {
    organization: organizationSummary({ name: 'Les Pattes du Rhin', status }),
    membership: myMembership('Owner'),
    approvedAt,
  },
];

afterEach(async () => {
  await act(() => sessionStore.clear());
  jest.restoreAllMocks();
  jest.mocked(useColorScheme).mockReturnValue('light');
});

async function openAt(url: string, routes: Record<string, MockHandler>) {
  const mocked = mockApi(routes);
  await sessionStore.set(authResponse());
  await renderRouter('./src/app', { initialUrl: url });
  return mocked;
}

async function openPage(page: OrganizationDetail, extra: Record<string, MockHandler> = {}) {
  const mocked = await openAt(pageUrl, { [`GET ${orgPath}`]: () => ok(page), ...extra });
  await screen.findByText(t.organization.educators);
  return mocked;
}

const button = (name: string) => screen.queryByRole('button', { name });
const styleOf = (node: { props: { style?: unknown } }) =>
  StyleSheet.flatten(node.props.style as never) as Record<string, unknown>;
/** Every text on screen, from top to bottom. */
const texts = () => screen.getAllByText(/./).map((node) => node.props.children as unknown);
/** The banners on screen, from top to bottom (a role on a view that is not `accessible`: no query). */
const banners = () =>
  nodesOfType('View').filter((node) => node.props.accessibilityRole === 'alert') as {
    props: Record<string, unknown>;
  }[];

/**
 * The one banner of the page, between my role and the description, holds exactly these texts: its
 * title, its paragraphs, then its button.
 */
function expectBanner(role: string, page: OrganizationDetail, expected: string[]) {
  expect(banners()).toHaveLength(1);
  const all = texts();
  expect(all.slice(all.indexOf(role) + 1, all.indexOf(page.description))).toEqual(expected);
}

describe('the answer to a change request (O4)', () => {
  it('accepted: the new name is in place, without a banner', async () => {
    await openPage(club({ name: 'Amicale canine du Sundgau' }));
    expect(screen.getAllByText('Amicale canine du Sundgau').length).toBeGreaterThan(0);
    expect(banners()).toHaveLength(0);
    expect(button('Membres')).toBeEnabled();
  });

  it('accepted while the page is open: the new name takes the place of the banner', async () => {
    let page = club({ changeRequest: waitingRequest() });
    await openPage(page, { [`GET ${orgPath}`]: () => ok(page) });
    expect(screen.getByText('Changement en attente')).toBeTruthy();
    page = club({ name: 'Amicale canine du Sundgau' });
    await comeBackAfter(10);
    await waitFor(() => expect(banners()).toHaveLength(0));
    expect(screen.queryByText(NAME)).toBeNull();
  });

  it('refused: what was asked, the reason as it was typed, « Faire une autre demande »', async () => {
    const page = club({ changeRequest: declinedRequest() });
    await openPage(page);

    expectBanner('Responsable', page, [
      'Changement refusé',
      drawn('Nom demandé : Fédération canine du Haut-Rhin'),
      reason(R1),
      ASK_AGAIN,
    ]);
    expect(styleOf(banners()[0]!).backgroundColor).toBe(lightColors.dangerSoft);
    expect(styleOf(button(ASK_AGAIN)!)).toMatchObject({
      backgroundColor: lightColors.surface,
      borderColor: lightColors.danger,
      minHeight: 44,
    });
    expect(button('Membres')).toBeEnabled();
  });

  it.each([
    ['a type alone', { requestedName: NAME, requestedKind: 'Kennel' }, 'Type demandé : Pension'],
    [
      'a name and a type',
      { requestedName: 'Pension du Sundgau', requestedKind: 'Kennel' },
      'Nom demandé : Pension du Sundgau\nType demandé : Pension',
    ],
  ])('refused: says it for %s', async (_, asked, text) => {
    const page = club({ changeRequest: declinedRequest(asked) });
    await openPage(page);
    expectBanner('Responsable', page, ['Changement refusé', drawn(text), reason(R1), ASK_AGAIN]);
  });

  it('« Faire une autre demande » opens the request; once sent, the page says that it waits', async () => {
    let page = club({ changeRequest: declinedRequest() });
    const { calls } = await openPage(page, {
      [`GET ${orgPath}`]: () => ok(page),
      [`POST ${orgPath}/change-requests`]: () => {
        page = club({ changeRequest: waitingRequest() });
        return jsonResponse(page.changeRequest, 201);
      },
    });
    await fireEvent.press(button(ASK_AGAIN)!);
    await waitFor(() => expect(screen).toHavePathname(`${pageUrl}/change-request`));

    // It starts from today's name, not from the one that was refused.
    const field = await screen.findByLabelText('Nouveau nom');
    expect(field.props.value).toBe(NAME);
    await fireEvent.changeText(field, 'Amicale canine du Sundgau');
    await fireEvent.press(button('Envoyer la demande')!);

    await waitFor(() => expect(screen).toHavePathname(pageUrl));
    expect(await screen.findByText('Changement en attente')).toBeTruthy();
    expect(screen.queryByText('Changement refusé')).toBeNull();
    expect(calls.find((c) => c.method === 'POST')!.json).toEqual({
      name: 'Amicale canine du Sundgau',
    });
  });

  it.each(['Educator', 'Member'] as const)(
    'shows nothing of it to someone who is %s, even on a page saved before',
    async (role) => {
      await openPage(club({ myMembership: myMembership(role), changeRequest: declinedRequest() }));
      expect(banners()).toHaveLength(0);
      expect(button(ASK_AGAIN)).toBeNull();
    },
  );
});

describe('an organisation refused, or whose approval was withdrawn (O5)', () => {
  it('refused: the reason, what to do, « Demander une nouvelle validation »', async () => {
    const page = refused();
    await openPage(page);
    expectBanner('Responsable', page, ['Organisation refusée', reason(R2), FIX, AGAIN]);
    expect(styleOf(banners()[0]!).backgroundColor).toBe(lightColors.dangerSoft);
    expect(styleOf(button(AGAIN)!)).toMatchObject({
      borderColor: lightColors.danger,
      minHeight: 44,
    });
    expect(button('Membres')).toBeEnabled();
  });

  it('refused, in the dark theme', async () => {
    jest.mocked(useColorScheme).mockReturnValue('dark');
    await openPage(refused());
    expect(styleOf(banners()[0]!).backgroundColor).toBe(darkColors.dangerSoft);
    expect(styleOf(screen.getByText(FIX)).color).toBe(darkColors.danger);
    expect(styleOf(button(AGAIN)!)).toMatchObject({
      backgroundColor: darkColors.surface,
      borderColor: darkColors.danger,
    });
  });

  it('is the same banner on Android', async () => {
    jest.replaceProperty(Platform, 'OS', 'android');
    const page = refused();
    await openPage(page);
    expectBanner('Responsable', page, ['Organisation refusée', reason(R2), FIX, AGAIN]);
  });

  it('refused before the reasons existed: says that there is none', async () => {
    const page = refused({ rejectionReason: null });
    await openPage(page);
    expectBanner('Responsable', page, [
      'Organisation refusée',
      'Aucun motif n’a été enregistré.',
      FIX,
      AGAIN,
    ]);
  });

  it('says nothing of the reason on a page saved by an earlier version', async () => {
    const { rejectionReason: _reason, approvedAt: _approved, ...saved } = refused();
    const page = saved as OrganizationDetail;
    await openPage(page);
    expectBanner('Responsable', page, ['Organisation refusée', FIX, AGAIN]);
  });

  it('withdrawn: also what goes on and what stops', async () => {
    const page = withdrawn();
    await openPage(page);
    expectBanner('Responsable', page, ['Validation retirée', reason(R3), FIX, EFFECTS, AGAIN]);
    expect(button('Membres')).toBeEnabled();
  });

  it.each([
    ['Educator', 'Éducateur', true],
    ['Member', 'Membre', false],
  ] as const)(
    'withdrawn, for someone who is %s: the state only, without the reason or the button',
    async (role, label, members) => {
      // The API gives them no reason; a page saved before their role changed may hold one.
      const page = withdrawn({ myMembership: myMembership(role) });
      await openPage(page);
      expectBanner(label, page, [
        'Validation retirée',
        'Seuls les membres voient la page, et personne ne peut s’inscrire à ses balades.',
      ]);
      expect(Boolean(button('Membres'))).toBe(members);
    },
  );

  it('refused, for an educator: the state only', async () => {
    const page = refused({ myMembership: myMembership('Educator'), rejectionReason: null });
    await openPage(page);
    expectBanner('Éducateur', page, [
      'Organisation refusée',
      'Seuls les membres voient la page, et elle ne peut pas proposer de balades.',
    ]);
  });

  it('waits again after a new validation was asked for, without a button', async () => {
    const page = sentAgain();
    await openPage(page);
    expectBanner('Responsable', page, ['En attente de validation', SENT_AGAIN]);
    expect(styleOf(banners()[0]!).backgroundColor).toBe(lightColors.warningSoft);
  });

  it('waits again, for an educator: not « ta page »', async () => {
    const page = sentAgain({ myMembership: myMembership('Educator') });
    await openPage(page);
    expectBanner('Éducateur', page, [
      'En attente de validation',
      SENT_AGAIN.replace('ta page', 'la page'),
    ]);
  });

  it('keeps the text of a first request', async () => {
    const page = club({ status: 'Pending', approvedAt: null });
    await openPage(page);
    expectBanner('Responsable', page, [t.organization.statusBanner.Pending]);
  });

  it('says only that a closed organisation is closed', async () => {
    const page = club({ status: 'Closed', changeRequest: declinedRequest() });
    await openPage(page);
    expectBanner('Responsable', page, ['Cette organisation est fermée.']);
  });
});

describe('« Demander une nouvelle validation »', () => {
  it('waits on the button, then shows the page that waits and reads my organisations again', async () => {
    let release: (response: Response) => void = () => {};
    // Opened from « Mes organisations », which stays mounted under the page.
    const { calls } = await openAt('/profile', {
      'GET /api/v1/me/organizations': () => ok(mine('Rejected')),
      [`GET ${orgPath}`]: () => ok(refused()),
      [`POST ${resubmitPath}`]: () => new Promise((resolve) => (release = resolve)),
    });
    await fireEvent.press(await screen.findByText('Les Pattes du Rhin'));
    await screen.findByText(t.organization.educators);
    const mineReads = () => calls.filter((c) => c.path === '/api/v1/me/organizations').length;
    const readBefore = mineReads();
    const before = screenCalls(calls).length;
    expect(spinnerNodes()).toHaveLength(0);

    await fireEvent.press(button(AGAIN)!);
    await waitFor(() => expect(spinnerNodes()).toHaveLength(1));
    expect(button(AGAIN)).toBeDisabled();
    expect(button(AGAIN)).toBeBusy();

    await act(async () => release(ok(sentAgain())));
    expect(await screen.findByText(SENT_AGAIN)).toBeTruthy();
    expect(button(AGAIN)).toBeNull();
    expect(banners()).toHaveLength(1);
    await waitFor(() => expect(mineReads()).toBe(readBefore + 1));
    // The answer is the page: it is not read again.
    expect(
      screenCalls(calls)
        .slice(before)
        .map((c) => `${c.method} ${c.path}`),
    ).toEqual([`POST ${resubmitPath}`]);
  });

  it('three already waiting: the refusal above the name, scrolled to, and the banner of the situation stays', async () => {
    const scrollTo = jest.spyOn(ScrollView.prototype, 'scrollTo');
    const page = refused();
    await openPage(page, {
      [`POST ${resubmitPath}`]: () => problemResponse(409, 'organization.too_many_pending'),
    });
    scrollTo.mockClear();
    await fireEvent.press(button(AGAIN)!);

    const text =
      'Tu as déjà trois organisations en attente de validation. Attends qu’une soit traitée avant d’en demander une autre.';
    await screen.findByText(text);
    expect(banners()).toHaveLength(2);
    expect(banners()[0]!.props.accessibilityLiveRegion).toBe('polite');
    const all = texts();
    // Above the name of the page (the header holds the name too).
    expect(all.indexOf(text)).toBeLessThan(all.lastIndexOf(page.name));
    expect(all.indexOf('Organisation refusée')).toBeGreaterThan(all.lastIndexOf(page.name));
    expect(scrollTo).toHaveBeenCalledTimes(1);
    expect(button(AGAIN)).toBeEnabled();
  });

  it.each([
    [403, 'organization.forbidden'],
    [404, 'organization.not_found'],
    [409, 'organization.closed'],
    [409, 'organization.not_rejected'],
  ] as const)('explains the refusal %i %s in the banner above the name', async (status, code) => {
    await openPage(withdrawn(), {
      [`POST ${resubmitPath}`]: () => problemResponse(status, code),
    });
    await fireEvent.press(button(AGAIN)!);
    expect(await screen.findByText(t.errors[code])).toBeTruthy();
    expect(button(AGAIN)).toBeEnabled();
  });

  it('explains a request that could not leave, and drops the message at the next attempt', async () => {
    let offline = true;
    await openPage(refused(), {
      [`POST ${resubmitPath}`]: () => {
        if (offline) throw new TypeError('Network request failed');
        return ok(sentAgain());
      },
    });
    await fireEvent.press(button(AGAIN)!);
    expect(await screen.findByText(t.errors.network)).toBeTruthy();
    offline = false;
    await fireEvent.press(button(AGAIN)!);
    expect(await screen.findByText(SENT_AGAIN)).toBeTruthy();
    expect(screen.queryByText(t.errors.network)).toBeNull();
  });

  it('shows the page as it is now when it was no longer refused', async () => {
    let page = refused();
    await openPage(page, {
      [`GET ${orgPath}`]: () => ok(page),
      [`POST ${resubmitPath}`]: () => {
        page = club({ name: page.name });
        return problemResponse(409, 'organization.not_rejected');
      },
    });
    await fireEvent.press(button(AGAIN)!);
    expect(await screen.findByText(t.errors['organization.not_rejected'])).toBeTruthy();
    await waitFor(() => expect(screen.queryByText('Organisation refusée')).toBeNull());
  });

  it('keeps the page and the refusal when the page cannot be read again', async () => {
    const read = readableUntilFail(() => refused());
    await openPage(refused(), {
      [`GET ${orgPath}`]: read.handler,
      [`POST ${resubmitPath}`]: () => problemResponse(409, 'organization.too_many_pending'),
    });
    read.fail();
    await fireEvent.press(button(AGAIN)!);
    await read.refused();
    expect(screen.getByText(t.errors['organization.too_many_pending'])).toBeTruthy();
    expect(screen.getByText('Organisation refusée')).toBeTruthy();
  });
});

describe('a change request while the organisation is not approved (not drawn)', () => {
  const WAITING = drawn(
    'Changement en attente\nNouveau nom : Amicale canine du Sundgau\nDemande envoyée hier à 18:42. Le nom actuel reste affiché jusqu’à la réponse de l’équipe Uzu.',
  );
  const CANCEL = 'Annuler la demande de changement';
  const menu = /^Plus d’actions pour/;

  it('withdrawn, with a change that waits: one banner, the change last', async () => {
    const page = withdrawn({ changeRequest: waitingRequest() });
    await openPage(page);
    expectBanner('Responsable', page, [
      'Validation retirée',
      reason(R3),
      FIX,
      EFFECTS,
      WAITING,
      AGAIN,
    ]);
  });

  it('sent again, with a change that waits', async () => {
    const page = sentAgain({ approvedAt: yesterday(), changeRequest: waitingRequest() });
    await openPage(page);
    expectBanner('Responsable', page, ['En attente de validation', SENT_AGAIN, WAITING]);
  });

  it('tells an educator both, without a button or an entry in the menu', async () => {
    const page = withdrawn({
      myMembership: myMembership('Educator'),
      changeRequest: waitingRequest(),
    });
    await openPage(page);
    expectBanner('Éducateur', page, [
      'Validation retirée',
      'Seuls les membres voient la page, et personne ne peut s’inscrire à ses balades.',
      WAITING,
    ]);
    expect(await openMenu(menu)).toEqual(['Quitter']);
  });

  it('withdrawn, with a change that was refused: its reason stays with it', async () => {
    const page = withdrawn({ changeRequest: declinedRequest() });
    await openPage(page);
    expectBanner('Responsable', page, [
      'Validation retirée',
      reason(R3),
      FIX,
      EFFECTS,
      `${drawn('Changement refusé\nNom demandé : Fédération canine du Haut-Rhin')}\n${reason(R1)}`,
      AGAIN,
    ]);
    // Nothing waits: nothing to cancel.
    expect(await openMenu(menu)).toEqual(['Modifier l’organisation', 'Quitter']);
  });

  it('is cancelled from the « … » menu, after the same question', async () => {
    let page = withdrawn({ changeRequest: waitingRequest() });
    const path = `${orgPath}/change-requests/${waitingRequest().id}`;
    const { calls } = await openPage(page, {
      [`GET ${orgPath}`]: () => ok(page),
      [`DELETE ${path}`]: () => {
        page = withdrawn();
        return new Response(null, { status: 204 });
      },
    });
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    await chooseFromMenu(menu, CANCEL);
    const [title, , buttons] = alert.mock.calls.at(-1)!;
    expect(title).toBe(drawn('Annuler cette demande ?'));
    expect(calls.some((c) => c.method === 'DELETE')).toBe(false);

    await act(async () => buttons!.find((b) => b.style === 'destructive')!.onPress!());
    await waitFor(() => expect(screen.queryByText(WAITING)).toBeNull());
    expect(calls.some((c) => c.method === 'DELETE' && c.path === path)).toBe(true);
    expect(screen.getByText('Validation retirée')).toBeTruthy();
  });

  it.each([
    ['withdrawn', withdrawn],
    ['sent again', (o = {}) => sentAgain({ approvedAt: yesterday(), ...o })],
  ])('%s: shows that it is being sent, and cannot be sent twice', async (_, pageOf) => {
    let page = pageOf({ changeRequest: waitingRequest() });
    let release: (response: Response) => void = () => {};
    const path = `${orgPath}/change-requests/${waitingRequest().id}`;
    const { calls } = await openPage(page, {
      [`GET ${orgPath}`]: () => ok(page),
      [`DELETE ${path}`]: () => new Promise((resolve) => (release = resolve)),
    });
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    await chooseFromMenu(menu, CANCEL);
    expect(screen.queryByTestId('inline-loading')).toBeNull();
    await act(async () =>
      alert.mock.calls.at(-1)![2]!.find((b) => b.style === 'destructive')!.onPress!(),
    );

    expect(await screen.findByTestId('inline-loading')).toBeTruthy();
    expect(await openMenu(menu)).toEqual(['Modifier l’organisation', 'Quitter']);

    page = pageOf();
    await act(async () => release(new Response(null, { status: 204 })));
    await waitFor(() => expect(screen.queryByTestId('inline-loading')).toBeNull());
    await waitFor(() => expect(screen.queryByText(WAITING)).toBeNull());
    expect(calls.filter((c) => c.method === 'DELETE')).toHaveLength(1);
  });

  it('can be cancelled again after a refusal', async () => {
    await openPage(withdrawn({ changeRequest: waitingRequest() }), {
      [`DELETE ${orgPath}/change-requests/${waitingRequest().id}`]: () =>
        problemResponse(429, 'rate_limit.exceeded'),
    });
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    await chooseFromMenu(menu, CANCEL);
    await act(async () =>
      alert.mock.calls.at(-1)![2]!.find((b) => b.style === 'destructive')!.onPress!(),
    );
    expect(await screen.findByText(t.errors.tooManyRequests)).toBeTruthy();
    expect(screen.queryByTestId('inline-loading')).toBeNull();
    expect(await openMenu(menu)).toContain(CANCEL);
  });

  it('has no such entry when the banner has the button', async () => {
    await openPage(club({ changeRequest: waitingRequest() }));
    expect(button('Annuler la demande')).toBeEnabled();
    expect(await openMenu(menu)).toEqual(['Modifier l’organisation', 'Quitter']);
  });
});

describe('opened from « Mes organisations »', () => {
  it.each([
    ['refused', refused(), 'Refusée', 'Organisation refusée'],
    ['withdrawn', withdrawn(), 'Validation retirée', 'Validation retirée'],
  ])('the card and the page agree: %s', async (_, page, badge, title) => {
    await openAt('/profile', {
      'GET /api/v1/me/organizations': () => ok(mine('Rejected', page.approvedAt)),
      [`GET ${orgPath}`]: () => ok(page),
    });
    expect(await screen.findByText(badge)).toBeTruthy();
    await fireEvent.press(screen.getByText('Les Pattes du Rhin'));
    await waitFor(() => expect(banners()).toHaveLength(1));
    expect(within(screen.getByTestId('organization-detail')).getByText(title)).toBeTruthy();
  });

  it('waits for the page before saying whether it was refused or its approval withdrawn', async () => {
    let release: (response: Response) => void = () => {};
    await openAt('/profile', {
      'GET /api/v1/me/organizations': () => ok(mine('Rejected')),
      [`GET ${orgPath}`]: () => new Promise((resolve) => (release = resolve)),
    });
    await fireEvent.press(await screen.findByText('Les Pattes du Rhin'));
    await screen.findByTestId('organization-detail');
    expect(banners()).toHaveLength(0);

    await act(async () => release(ok(withdrawn())));
    expect(await screen.findByText('Validation retirée')).toBeTruthy();
    expect(screen.queryByText('Organisation refusée')).toBeNull();
  });

  it.each([
    ['sent again', sentAgain(), SENT_AGAIN],
    [
      'a first request',
      club({ status: 'Pending', approvedAt: null }),
      t.organization.statusBanner.Pending,
    ],
  ])('waits for the page before saying what a pending one waits for: %s', async (_, page, text) => {
    let release: (response: Response) => void = () => {};
    await openAt('/profile', {
      'GET /api/v1/me/organizations': () => ok(mine('Pending')),
      [`GET ${orgPath}`]: () => new Promise((resolve) => (release = resolve)),
    });
    await fireEvent.press(await screen.findByText('Les Pattes du Rhin'));
    await screen.findByTestId('organization-detail');
    expect(banners()).toHaveLength(0);

    await act(async () => release(ok(page)));
    expect(await screen.findByText(text)).toBeTruthy();
    expect(banners()).toHaveLength(1);
  });

  it('says at once that a closed one is closed', async () => {
    await openAt('/profile', {
      'GET /api/v1/me/organizations': () => ok(mine('Closed')),
      [`GET ${orgPath}`]: () => new Promise<never>(() => {}),
    });
    await fireEvent.press(await screen.findByText('Les Pattes du Rhin'));
    await screen.findByTestId('organization-detail');
    expect(screen.getByText('Cette organisation est fermée.')).toBeTruthy();
  });
});
