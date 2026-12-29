import { act, fireEvent, screen, waitFor, within } from 'expo-router/testing-library';
import { Platform, StyleSheet, useColorScheme } from 'react-native';

import type { AdminOrganization } from '@/api/types';
import { sessionStore } from '@/auth/sessionStore';
import { t } from '@/strings';
import {
  december,
  drawn,
  drawnChanges,
  drawnToApprove,
  listed,
  LONG_NAME,
  openAsAdmin,
  organizationId,
  organizationsPath,
  requestId,
  requestsPath,
  toHandleRoutes,
} from '@/test/adminOrganizations';
import { ok, problemResponse, type MockHandler, type MockRequest } from '@/test/mockApi';
import { topHeader } from '@/test/nodes';
import { darkColors, lightColors } from '@/theme/tokens';

/**
 * The entry of the administration on the Profile tab and the lists of organisations (V2 §4.14,
 * charter 6.4 and 6.7), drawn in `docs/design/mockups/org-admin-A1` to `A3`, with the texts as drawn.
 */

const listUrl = '/admin/organizations';
const noReport: Record<string, MockHandler> = { 'GET /api/v1/admin/reports': () => ok([]) };

afterEach(async () => {
  await act(() => sessionStore.clear());
  jest.restoreAllMocks();
  jest.mocked(useColorScheme).mockReturnValue('light');
});

const row = (name: string | RegExp) => screen.getByRole('button', { name });
const chip = (name: string) => screen.getByRole('radio', { name });
const styleOf = (node: { props: { style?: unknown } }) =>
  StyleSheet.flatten(node.props.style as never) as Record<string, unknown>;
/** Every text on screen, from top to bottom. */
const texts = () => screen.getAllByText(/./).map((node) => node.props.children as unknown);
const adminCalls = (calls: MockRequest[]) =>
  calls.filter((call) => call.path.startsWith('/api/v1/admin/')).map((call) => call.path);

describe('the section « Administration » of the Profile tab (A1)', () => {
  const openProfile = (routes: Record<string, MockHandler>, isAdmin = true) =>
    openAsAdmin('/profile', { ...noReport, ...routes }, { isAdmin });

  it('holds the two entries with what waits, between « Mes organisations » and « Réglages »', async () => {
    const { calls } = await openProfile(toHandleRoutes(drawnToApprove(), drawnChanges()));

    const entry = await screen.findByRole('button', {
      name: 'Organisations, 3 à valider · 2 changements demandés',
    });
    expect(row('Signalements, Aucun signalement ouvert')).toBeTruthy();
    // Two lines: 68 high at least, without an icon.
    expect(styleOf(entry).minHeight).toBe(68);
    const headers = screen.getAllByRole('header').map((node) => node.props.children as unknown);
    expect(headers.slice(-3)).toEqual(['Mes organisations', 'Administration', 'Réglages']);
    // The former row of the settings is gone.
    expect(screen.queryByText('Modération')).toBeNull();
    expect(adminCalls(calls).sort()).toEqual([
      `${requestsPath}?status=Pending&limit=100`,
      `${organizationsPath}?status=Pending&limit=100`,
      '/api/v1/admin/reports?status=Open&limit=100',
    ]);

    await fireEvent.press(entry);
    await waitFor(() => expect(screen).toHavePathname(listUrl));
  });

  it('keeps the two rows when nothing waits', async () => {
    await openProfile(toHandleRoutes([], []));
    expect(
      await screen.findByRole('button', { name: 'Organisations, Rien à traiter' }),
    ).toBeTruthy();
    expect(row('Signalements, Aucun signalement ouvert')).toBeTruthy();
  });

  // Not drawn: the other counts. Their texts are tested in `lib/__tests__/admin.test.ts`.
  it('names only what waits, and says when a list came back full', async () => {
    const full = Array.from({ length: 100 }, (_, n) =>
      listed(n, `Club ${n}`, 'Thann', 'Julie Bernard', december(19)),
    );
    await openProfile(toHandleRoutes(full, []));
    expect(
      await screen.findByRole('button', { name: 'Organisations, 100 à valider ou plus' }),
    ).toBeTruthy();
  });

  it('gives no count while one of the two lists is missing', async () => {
    await openProfile({
      ...toHandleRoutes(drawnToApprove(), []),
      [`GET ${requestsPath}`]: () => problemResponse(429, 'rate_limit.exceeded'),
    });
    expect(await screen.findByText('Aucun signalement ouvert')).toBeTruthy();
    expect(row('Organisations')).toBeEnabled();
  });

  it('does not exist for a member, for whom nothing is asked', async () => {
    const { calls } = await openProfile({}, false);
    expect(await screen.findByText('Réglages')).toBeTruthy();
    expect(screen.queryByText('Administration')).toBeNull();
    expect(screen.queryByText('Organisations')).toBeNull();
    expect(adminCalls(calls)).toEqual([]);
  });
});

describe('« À traiter » (A2)', () => {
  const openList = (routes = toHandleRoutes(drawnToApprove(), drawnChanges())) =>
    openAsAdmin(listUrl, routes);

  it('shows both sections in the order of the API, with their count and the texts drawn', async () => {
    const { calls } = await openList();

    expect(await screen.findByText('À valider')).toBeTruthy();
    expect(topHeader().title).toBe('Organisations');
    const all = texts();
    expect(all.slice(all.indexOf('Les demandes les plus anciennes sont en haut.'))).toEqual([
      'Les demandes les plus anciennes sont en haut.',
      'À valider',
      '3',
      'Canidés en Sundgau',
      'Club · Ferrette · Julie Bernard',
      'Envoyée il y a 4 jours',
      'Pension des Trois Chênes',
      'Pension · Altkirch · Thomas Haas',
      'Envoyée il y a 2 jours',
      LONG_NAME,
      'Club · Colmar · Camille Roth',
      'Envoyée hier',
      'Renvoyée après un refus',
      'Changements demandés',
      '2',
      'Club canin du Sundgau',
      drawn('Nouveau nom : Amicale canine du Sundgau'),
      'Léonie Muller · hier',
      'Éducation canine Keller',
      drawn('Nouveau nom : Pension et éducation Keller'),
      drawn('Nouveau type : Pension'),
      'Sophie Keller · il y a 3 heures',
    ]);
    // The name on two lines, whole for a screen reader with the rest of the row.
    expect(screen.getByText(LONG_NAME).props.numberOfLines).toBe(2);
    expect(
      row(`${LONG_NAME}, Club · Colmar · Camille Roth, Envoyée hier, Renvoyée après un refus`),
    ).toBeTruthy();
    // The figure is 15 / 600 beside a title of 22 (A2).
    expect(styleOf(screen.getByText('3'))).toMatchObject({ fontSize: 15, lineHeight: 20 });
    expect(styleOf(screen.getByText('À valider'))).toMatchObject({ fontSize: 22 });
    expect(adminCalls(calls).sort()).toEqual([
      `${requestsPath}?status=Pending&limit=100`,
      `${organizationsPath}?status=Pending&limit=100`,
    ]);
  });

  it('has four filters, the first one chosen and carrying the count of both sections', async () => {
    await openList();
    await screen.findByText('À valider');
    const filters = screen.getAllByRole('radio');
    expect(filters.map((node) => node.props.accessibilityLabel as string)).toEqual([
      'À traiter, 5',
      'Toutes',
      'Validées',
      'Refusées',
    ]);
    expect(filters[0]).toBeChecked();
    expect(filters.slice(1).some((node) => node.props.accessibilityState.checked)).toBe(false);
    expect(within(filters[0]!).getByText('5', { includeHiddenElements: true })).toBeTruthy();
  });

  it('opens an organisation from its row', async () => {
    await openList();
    await fireEvent.press(await screen.findByRole('button', { name: /^Canidés en Sundgau/ }));
    await waitFor(() => expect(screen).toHavePathname(`${listUrl}/${organizationId(1)}`));
  });

  it('opens a request from its row', async () => {
    await openList();
    await fireEvent.press(await screen.findByRole('button', { name: /^Club canin du Sundgau/ }));
    await waitFor(() =>
      expect(screen).toHavePathname(`/admin/organization-change-requests/${requestId(4)}`),
    );
  });

  it.each([
    ['light', lightColors],
    ['dark', darkColors],
  ] as const)('keeps the colours of the drawing (%s)', async (scheme, colors) => {
    jest.mocked(useColorScheme).mockReturnValue(scheme);
    await openList();
    const badge = await screen.findByLabelText('Renvoyée après un refus');
    expect(styleOf(badge).backgroundColor).toBe(colors.infoSoft);
    expect(styleOf(screen.getByText('Club · Ferrette · Julie Bernard')).color).toBe(
      colors.textMuted,
    );
  });

  it('is the same on Android', async () => {
    jest.replaceProperty(Platform, 'OS', 'android');
    await openList();
    expect(await screen.findByText('Changements demandés')).toBeTruthy();
    expect(screen.getByText('Envoyée il y a 4 jours')).toBeTruthy();
    expect(screen.getByText(LONG_NAME).props.numberOfLines).toBe(2);
    expect(chip('À traiter, 5')).toBeChecked();
  });

  it('is asleep when nothing waits: no order, no count, no button', async () => {
    await openList(toHandleRoutes([], []));
    expect(await screen.findByText('Rien à traiter')).toBeTruthy();
    expect(
      screen.getByText(
        'Les nouvelles organisations et les demandes de changement apparaîtront ici.',
      ),
    ).toBeTruthy();
    expect(chip('À traiter')).toBeChecked();
    expect(screen.queryByText('Les demandes les plus anciennes sont en haut.')).toBeNull();
    expect(screen.queryByText('À valider')).toBeNull();
  });

  // Not drawn from here on.
  it('hides the section that has nothing', async () => {
    await openList(toHandleRoutes([], drawnChanges()));
    expect(await screen.findByText('Changements demandés')).toBeTruthy();
    expect(screen.queryByText('À valider')).toBeNull();
    expect(chip('À traiter, 2')).toBeChecked();
  });

  it('says that a list is cut, in its section', async () => {
    const full = Array.from({ length: 100 }, (_, n) =>
      listed(n, `Club ${n}`, 'Thann', 'Julie Bernard', december(19)),
    );
    await openList(toHandleRoutes(full, drawnChanges()));
    expect(
      await screen.findByText('Seules les 100 premières organisations à valider sont affichées.'),
    ).toBeTruthy();
    expect(screen.getByText('100 ou plus')).toBeTruthy();
    expect(chip('À traiter, 99+')).toBeChecked();
    expect(screen.queryByText(/premiers changements demandés/)).toBeNull();
  });

  it('names a deleted account as such', async () => {
    const [request] = drawnChanges();
    await openList(toHandleRoutes([], [{ ...request!, requestedBy: null }]));
    expect(await screen.findByText('Compte supprimé · hier')).toBeTruthy();
  });

  it('shows one error for both lists, and reads both again', async () => {
    let failing = true;
    const { calls } = await openList({
      ...toHandleRoutes(drawnToApprove(), []),
      [`GET ${requestsPath}`]: () =>
        failing ? problemResponse(429, 'rate_limit.exceeded') : ok(drawnChanges()),
    });
    expect(await screen.findByText(t.errors.tooManyRequests)).toBeTruthy();
    // Half of what waits would read as all of it.
    expect(screen.queryByText('Canidés en Sundgau')).toBeNull();
    expect(chip('À traiter')).toBeChecked();

    failing = false;
    const before = adminCalls(calls).length;
    await fireEvent.press(screen.getByRole('button', { name: t.common.retry }));
    expect(await screen.findByText('Canidés en Sundgau')).toBeTruthy();
    expect(screen.getByText('Changements demandés')).toBeTruthy();
    expect(adminCalls(calls).slice(before)).toHaveLength(2);
  });
});

describe('« Toutes », « Validées », « Refusées » (A3)', () => {
  const approved = { status: 'Approved', approvedAt: '2026-06-06T10:00:00+02:00' } as const;
  const sent = '2026-05-02T10:00:00+02:00';
  /** The nine rows of the generator of A3, those under the fold included. */
  const everything = (): AdminOrganization[] => [
    listed(5, 'Éducation canine Keller', 'Mulhouse', 'Sophie Keller', sent, {
      ...approved,
      kind: 'Educator',
      changeRequested: true,
      lastEvent: { kind: 'ChangeRequested', at: december(23, '14:20') },
    }),
    drawnToApprove()[2]!,
    listed(4, 'Club canin du Sundgau', 'Altkirch', 'Léonie Muller', sent, {
      ...approved,
      changeRequested: true,
      lastEvent: { kind: 'ChangeRequested', at: december(22, '18:42') },
    }),
    drawnToApprove()[1]!,
    drawnToApprove()[0]!,
    listed(6, 'Les Pattes du Rhin', 'Huningue', 'Inès Baumann', sent, {
      ...approved,
      status: 'Rejected',
      lastEvent: { kind: 'ApprovalWithdrawn', at: december(14) },
    }),
    listed(7, 'Toutou Taxi 68', 'Cernay', 'Marc Vogel', sent, {
      kind: 'OtherProfessional',
      status: 'Rejected',
      lastEvent: { kind: 'Rejected', at: december(9) },
    }),
    listed(8, 'Pension du Vieux Moulin', 'Thann', 'Gérard Schmitt', sent, {
      ...approved,
      kind: 'Kennel',
      lastEvent: { kind: 'Approved', at: '2026-10-03T10:00:00+02:00' },
    }),
    listed(9, 'Agility Club de Dannemarie', 'Dannemarie', '', sent, {
      ...approved,
      status: 'Closed',
      owner: null,
      createdBy: null,
      lastEvent: { kind: 'Closed', at: '2026-09-12T10:00:00+02:00' },
    }),
  ];

  /** The administration as the API filters it. */
  function openList(byStatus: (status: string) => AdminOrganization[] | Response) {
    return openAsAdmin(listUrl, {
      ...toHandleRoutes(drawnToApprove(), drawnChanges()),
      [`GET ${organizationsPath}`]: (call) => {
        const status = new URL(call.request.url).searchParams.get('status')!;
        if (status === 'Pending') return ok(drawnToApprove());
        const answer = byStatus(status);
        return answer instanceof Response ? answer : ok(answer);
      },
    });
  }
  async function choose(filter: string) {
    await screen.findByText('À valider');
    await fireEvent.press(chip(filter));
  }

  it('shows the state and the last event of every organisation, as drawn', async () => {
    const { calls } = await openList(everything);
    await choose('Toutes');

    expect(await screen.findByText('Ce qui a bougé en dernier est en haut.')).toBeTruthy();
    await screen.findByText('Les Pattes du Rhin');
    const rows = screen
      .getAllByRole('button')
      .map((node) => node.props.accessibilityLabel as string)
      .filter((label) => label?.includes(' · '));
    expect(rows).toEqual([
      'Éducation canine Keller, Éducateur · Mulhouse, Demande envoyée il y a 3 heures, Validée, Changement demandé',
      `${LONG_NAME}, Club · Colmar, Renvoyée hier à 19:05, En attente, Renvoyée après un refus`,
      'Club canin du Sundgau, Club · Altkirch, Demande envoyée hier à 18:42, Validée, Changement demandé',
      'Pension des Trois Chênes, Pension · Altkirch, Envoyée il y a 2 jours, En attente',
      'Canidés en Sundgau, Club · Ferrette, Envoyée il y a 4 jours, En attente',
      'Les Pattes du Rhin, Club · Huningue, Retirée le 14 décembre, Validation retirée',
      'Toutou Taxi 68, Autre professionnel · Cernay, Refusée le 9 décembre, Refusée',
      'Pension du Vieux Moulin, Pension · Thann, Validée le 3 octobre, Validée',
      'Agility Club de Dannemarie, Club · Dannemarie, Fermée le 12 septembre, Fermée',
    ]);
    // The sections are those of « À traiter » only; its count stays on its chip.
    expect(screen.queryByText('À valider')).toBeNull();
    expect(chip('Toutes')).toBeChecked();
    expect(chip('À traiter, 5')).not.toBeChecked();
    expect(adminCalls(calls).at(-1)).toBe(`${organizationsPath}?status=All&limit=100`);
  });

  it.each([
    ['Validées', 'Approved'],
    ['Refusées', 'Rejected'],
  ])('« %s » asks for %s, and opens an organisation', async (label, status) => {
    const { calls } = await openList((asked) =>
      everything().filter((organization) => organization.status === asked),
    );
    await choose(label);
    const [name, n] =
      status === 'Approved'
        ? (['Pension du Vieux Moulin', 8] as const)
        : (['Toutou Taxi 68', 7] as const);
    const found = await screen.findByRole('button', { name: new RegExp(`^${name}`) });
    expect(adminCalls(calls).at(-1)).toBe(`${organizationsPath}?status=${status}&limit=100`);

    await fireEvent.press(found);
    await waitFor(() => expect(screen).toHavePathname(`${listUrl}/${organizationId(n)}`));
  });

  // Not drawn from here on.
  it.each([
    ['Toutes', 'Aucune organisation', 'Les organisations créées par les membres apparaîtront ici.'],
    ['Validées', 'Aucune organisation validée', 'Les organisations validées apparaîtront ici.'],
    [
      'Refusées',
      'Aucune organisation refusée',
      'Les organisations refusées et celles dont la validation a été retirée apparaîtront ici.',
    ],
  ])('« %s » empty: « %s »', async (label, title, message) => {
    await openList(() => []);
    await choose(label);
    expect(await screen.findByText(title)).toBeTruthy();
    expect(screen.getByText(message)).toBeTruthy();
    expect(screen.queryByText('Ce qui a bougé en dernier est en haut.')).toBeNull();
  });

  it('says that a date is unknown, and that a list is cut', async () => {
    const old = Array.from({ length: 100 }, (_, n) =>
      listed(n, `Club ${n}`, 'Thann', 'Julie Bernard', sent, {
        ...approved,
        lastEvent: { kind: 'Approved', at: null },
      }),
    );
    await openList(() => old);
    await choose('Validées');
    expect(await screen.findAllByText('Validée à une date inconnue')).toHaveLength(100);
    expect(screen.getByText('Seules les 100 premières organisations sont affichées.')).toBeTruthy();
  });

  it('shows the error of its own list only', async () => {
    await openList(() => problemResponse(429, 'rate_limit.exceeded'));
    await choose('Refusées');
    expect(await screen.findByText(t.errors.tooManyRequests)).toBeTruthy();
    await fireEvent.press(chip('À traiter, 5'));
    expect(await screen.findByText('Canidés en Sundgau')).toBeTruthy();
  });
});

describe('the screens are for administrators only', () => {
  const urls = [
    listUrl,
    `${listUrl}/${organizationId(1)}`,
    `${listUrl}/${organizationId(1)}/reject`,
    `${listUrl}/${organizationId(1)}/withdraw`,
    `/admin/organization-change-requests/${requestId(4)}`,
    `/admin/organization-change-requests/${requestId(4)}/decline`,
  ];

  it.each(urls)('%s shows a refusal to a member and calls nothing', async (url) => {
    const { calls } = await openAsAdmin(url, {}, { isAdmin: false });
    expect(await screen.findByText(t.admin.forbiddenTitle)).toBeTruthy();
    expect(screen.getByText(t.errors['admin.forbidden'])).toBeTruthy();
    expect(adminCalls(calls)).toEqual([]);
  });

  it.each(urls)('%s shows the refusal of the API when the role was lost (403)', async (url) => {
    const refuse = () => problemResponse(403, 'admin.forbidden');
    await openAsAdmin(url, {
      [`GET ${organizationsPath}`]: refuse,
      [`GET ${requestsPath}`]: refuse,
      [`GET ${organizationsPath}/${organizationId(1)}`]: refuse,
      [`GET ${requestsPath}/${requestId(4)}`]: refuse,
    });
    expect(await screen.findByText(t.errors['admin.forbidden'])).toBeTruthy();
    // Nothing to retry: the only way out is back.
    expect(screen.getByRole('button', { name: t.common.back })).toBeTruthy();
  });
});
