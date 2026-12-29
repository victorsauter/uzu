import { act, fireEvent, screen, waitFor } from 'expo-router/testing-library';
import { router } from 'expo-router';
import { Alert, Platform, ScrollView, StyleSheet, useColorScheme } from 'react-native';

import type {
  AdminChangeRequestDetail,
  AdminOrganization,
  AdminOrganizationDetail,
} from '@/api/types';
import { sessionStore } from '@/auth/sessionStore';
import { targetForNotification } from '@/notifications/routing';
import { t } from '@/strings';
import {
  december,
  drawn,
  drawnChanges,
  drawnToApprove,
  LONG_NAME,
  openAsAdmin,
  organizationId,
  organizationsPath,
  person,
  requestId,
  requestsPath,
} from '@/test/adminOrganizations';
import {
  adminOrganizationDetail,
  changeRequestFixture,
  jsonResponse,
  organizationDetail,
  photoFixture,
  testUser,
} from '@/test/fixtures';
import { chooseFromMenu, openMenu } from '@/test/menu';
import { ok, problemResponse, type MockHandler, type MockRequest } from '@/test/mockApi';
import { pressHeaderItem, spinnerNodes, topHeader } from '@/test/nodes';
import { comeBackAfter, readableUntilFail } from '@/test/reread';
import { darkColors, lightColors } from '@/theme/tokens';

/**
 * The decisions of an administrator on an organisation and on a change of name or type (V2 §4.14,
 * charter 6.7), drawn in `docs/design/mockups/org-admin-A4` to `A7`, with the texts as drawn.
 */

afterEach(async () => {
  await act(() => sessionStore.clear());
  jest.restoreAllMocks();
  jest.mocked(useColorScheme).mockReturnValue('light');
});

const button = (name: string) => screen.getByRole('button', { name });
const queryButton = (name: string) => screen.queryByRole('button', { name });
const field = () => screen.getByLabelText('Motif');
const note = () => screen.queryByTestId('action-bar-note');
const styleOf = (node: { props: { style?: unknown } }) =>
  StyleSheet.flatten(node.props.style as never) as Record<string, unknown>;
/** Every text on screen, from top to bottom. */
const texts = () => screen.getAllByText(/./).map((node) => node.props.children as unknown);
/** The texts from `first` on, as many as `expected`. */
function expectTexts(expected: string[]) {
  const all = texts();
  const start = all.indexOf(expected[0]);
  expect(all.slice(start, start + expected.length)).toEqual(expected);
}
const settle = () => act(() => jest.advanceTimersByTimeAsync(100));
const adminCalls = (calls: MockRequest[]) =>
  calls
    .filter((call) => call.path.startsWith('/api/v1/admin/'))
    .map((call) => `${call.method} ${call.path}`);

/** The danger banner that holds `text`: announced, on soft red. */
function refusalBannerOf(text: string | ReturnType<typeof screen.getByText>) {
  let node = (typeof text === 'string' ? screen.getByText(text) : text).parent;
  while (node && node.props.accessibilityRole !== 'alert') node = node.parent;
  expect(node!.props.accessibilityLiveRegion).toBe('polite');
  expect(styleOf(node!).backgroundColor).toBe(lightColors.dangerSoft);
  return node!;
}

// ---- One organisation

const id = organizationId(2);
const organizationUrl = `/admin/organizations/${id}`;
const organizationPath = `${organizationsPath}/${id}`;
const approvePath = `${organizationPath}/approve`;
const rejectPath = `${organizationPath}/reject`;

/** « Pension des Trois Chênes », new and complete (A4). */
const newOrganization = (
  overrides: Partial<AdminOrganizationDetail> = {},
): AdminOrganizationDetail =>
  adminOrganizationDetail({
    ...drawnToApprove()[1]!,
    description: 'Pension familiale au bord de la forêt.',
    photos: [photoFixture(1), photoFixture(2), photoFixture(3)],
    addressLabel: '8 chemin des Chênes, 68130 Altkirch',
    latitude: 47.62,
    longitude: 7.24,
    phone: '03 89 40 12 68',
    website: 'https://troischenes-pension.fr',
    ...overrides,
  });

const approvedOn = '2026-10-03T10:00:00+02:00';
/** « Pension du Vieux Moulin », validated (A7). */
const validated = (overrides: Partial<AdminOrganizationDetail> = {}) =>
  newOrganization({
    name: 'Pension du Vieux Moulin',
    city: 'Thann',
    memberCount: 6,
    status: 'Approved',
    owner: person(8, 'Gérard Schmitt'),
    approvedAt: approvedOn,
    lastApprovedAt: approvedOn,
    lastEvent: { kind: 'Approved', at: approvedOn },
    ...overrides,
  });

/** An item of the list, as the API answers a decision: without what only the page has. */
function itemOf(page: AdminOrganizationDetail): AdminOrganization {
  const {
    addressLabel: _label,
    latitude: _latitude,
    longitude: _longitude,
    photos: _photos,
    rejectedAt: _rejected,
    rejectionReason: _reason,
    lastApprovedAt: _approved,
    changeRequests: _requests,
    ...item
  } = page;
  return item;
}

/** Serves one organisation, that the decisions change as the API would. */
function serveOrganization(
  initial: AdminOrganizationDetail,
  extra: Record<string, MockHandler> = {},
) {
  const server = { page: initial };
  const decided = (page: AdminOrganizationDetail) => {
    server.page = page;
    return ok(itemOf(page));
  };
  const at = december(23, '18:02');
  const routes: Record<string, MockHandler> = {
    [`GET ${organizationPath}`]: () => ok(server.page),
    [`POST ${approvePath}`]: () =>
      decided({
        ...server.page,
        status: 'Approved',
        approvedAt: server.page.approvedAt ?? at,
        lastApprovedAt: at,
        resubmittedAt: null,
        rejectedAt: null,
        rejectionReason: null,
        lastEvent: { kind: 'Approved', at },
      }),
    [`POST ${rejectPath}`]: ({ json }) =>
      decided({
        ...server.page,
        status: 'Rejected',
        rejectedAt: at,
        rejectionReason: (json as { reason: string }).reason,
        lastEvent: { kind: server.page.approvedAt ? 'ApprovalWithdrawn' : 'Rejected', at },
      }),
    ...extra,
  };
  return { server, routes };
}

async function openOrganization(
  page: AdminOrganizationDetail,
  extra: Record<string, MockHandler> = {},
  url = organizationUrl,
) {
  const { server, routes } = serveOrganization(page, extra);
  const { calls } = await openAsAdmin(url, routes);
  await screen.findAllByText(page.name);
  return { server, calls };
}

describe('a new organisation (A4)', () => {
  it('shows what a visitor will see, who created it and when, with « Refuser » and « Valider »', async () => {
    await openOrganization(newOrganization());

    expect(topHeader().title).toBe('Nouvelle organisation');
    expectTexts([
      'Pension des Trois Chênes',
      'Altkirch · 1 membre',
      'Pension',
      'En attente',
      'Pension familiale au bord de la forêt.',
      'Créée par',
    ]);
    expect(screen.getByText('Thomas Haas')).toBeTruthy();
    expect(screen.getByText('Envoyée lun. 21 déc. à 09:12')).toBeTruthy();
    expect(screen.getByText('Adresse')).toBeTruthy();
    expect(screen.getByTestId('organization-map')).toBeTruthy();
    expect(screen.getByText('8 chemin des Chênes, 68130 Altkirch')).toBeTruthy();
    expect(button('Itinéraire')).toBeEnabled();
    expect(button('Appeler le 03 89 40 12 68')).toBeTruthy();
    expect(button('Ouvrir le site web https://troischenes-pension.fr')).toBeTruthy();
    expect(styleOf(button('Appeler le 03 89 40 12 68')).minHeight).toBe(68);
    expect(screen.getAllByTestId('photo-thumbnail')).toHaveLength(3);
    // Nothing is missing, nothing was refused, and there is no menu.
    expect(screen.queryByText('Ce qui manque sur la page')).toBeNull();
    expect(screen.queryByText(/Motif/)).toBeNull();
    expect(await openMenu(/Plus d’actions/)).toBeNull();
    expect(styleOf(button('Refuser')).backgroundColor).toBe(lightColors.primarySoft);
    expect(styleOf(button('Valider')).backgroundColor).toBe(lightColors.primary);
  });

  it('opens the profile of who created it', async () => {
    await openOrganization(newOrganization());
    await fireEvent.press(button('Ouvrir le profil de Thomas Haas, Envoyée lun. 21 déc. à 09:12'));
    await waitFor(() => expect(screen).toHavePathname(`/users/${person(2, '').id}`));
  });

  it('shows the earlier refusal of one sent again, and what its page lacks', async () => {
    await openOrganization(
      adminOrganizationDetail({
        ...drawnToApprove()[2]!,
        id,
        description: 'Quarante bénévoles, deux balades par mois.',
        rejectedAt: december(2),
        rejectionReason:
          'Ta page n’a ni description ni contact. Dis-nous qui vous êtes et comment vous joindre.',
      }),
    );

    expect(topHeader().title).toBe('Nouvelle organisation');
    expectTexts([
      LONG_NAME,
      'Colmar · 1 membre',
      'Club',
      'En attente',
      'Renvoyée après un refus',
      'Refusée le 2 décembre',
      drawn(
        'Motif : Ta page n’a ni description ni contact. Dis-nous qui vous êtes et comment vous joindre.',
      ),
      'Quarante bénévoles, deux balades par mois.',
      'Créée par',
    ]);
    expect(screen.getByText('Renvoyée hier à 19:05')).toBeTruthy();
    expect(screen.getByText('Ce qui manque sur la page')).toBeTruthy();
    expect(screen.getByText('Aucune photo, aucune adresse, aucun contact.')).toBeTruthy();
    // An absent section is hidden.
    expect(screen.queryByText('Adresse')).toBeNull();
    expect(screen.queryByText('Contact')).toBeNull();
    expect(button('Valider')).toBeEnabled();
  });

  it('names a deleted account, which opens nothing', async () => {
    await openOrganization(newOrganization({ createdBy: null }));
    expect(screen.getByText('Compte supprimé')).toBeTruthy();
    expect(screen.getByText('Envoyée lun. 21 déc. à 09:12')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Ouvrir le profil/ })).toBeNull();
  });
});

describe('« Valider » (A4, A7)', () => {
  it('sends the name and the type read, at once, then says so in a toast on the validated page', async () => {
    let release: () => void = () => {};
    const { server, routes } = serveOrganization(newOrganization());
    const answer = routes[`POST ${approvePath}`]!;
    const alert = jest.spyOn(Alert, 'alert');
    const { calls } = await openAsAdmin(organizationUrl, {
      ...routes,
      [`POST ${approvePath}`]: async (call) => {
        await new Promise<void>((resolve) => (release = resolve));
        return answer(call);
      },
    });
    await screen.findByText('Pension des Trois Chênes');
    await fireEvent.press(button('Valider'));

    await waitFor(() => expect(button('Valider')).toBeBusy());
    expect(spinnerNodes()).toHaveLength(1);
    expect(button('Refuser')).toBeDisabled();
    const before = adminCalls(calls).length;
    await act(async () => release());

    expect(await screen.findByText('Organisation validée')).toBeTruthy();
    expect(alert).not.toHaveBeenCalled();
    expect(calls.find((call) => call.method === 'POST')!.json).toEqual({
      name: 'Pension des Trois Chênes',
      kind: 'Kennel',
    });
    // The page is the one of a validated organisation, without a bar (A7), and was read again.
    await waitFor(() => expect(screen.getByText('Validée')).toBeTruthy());
    expect(topHeader().title).toBe('Organisation');
    expect(queryButton('Valider')).toBeNull();
    expect(queryButton('Refuser')).toBeNull();
    expect(screen.getByText('Organisation validée le 23 décembre 2026')).toBeTruthy();
    await settle();
    expect(adminCalls(calls).slice(before)).toEqual([`GET ${organizationPath}`]);
    expect(server.page.status).toBe('Approved');
  });

  it.each([
    ['name', { name: 'Refuge et pension des Trois Chênes' }, 'Le nom a changé'],
    ['type', { kind: 'Club' }, 'Le type a changé'],
    ['name and type', { name: 'Refuge', kind: 'Club' }, 'Le nom et le type ont changé'],
  ] as const)(
    'validates nothing when the %s changed meanwhile, and shows the new values',
    async (_what, change, start) => {
      const { server, routes } = serveOrganization(newOrganization());
      const approve = routes[`POST ${approvePath}`]!;
      const { calls } = await openAsAdmin(organizationUrl, {
        ...routes,
        [`POST ${approvePath}`]: (call) => {
          const read = call.json as { name: string; kind: string };
          if (read.name === server.page.name && read.kind === server.page.kind)
            return approve(call);
          return problemResponse(409, 'organization.changed_since_review');
        },
      });
      await screen.findByText('Pension des Trois Chênes');
      server.page = newOrganization(change);
      await fireEvent.press(button('Valider'));

      const message = `${start} depuis que tu as ouvert cette page. Relis-la avant de décider.`;
      await screen.findByText(message);
      refusalBannerOf(message);
      // Under the photos, above the name, which is the new one.
      const all = texts();
      expect(all.indexOf(message)).toBeLessThan(all.indexOf(server.page.name));
      expect(screen.queryByText('Organisation validée')).toBeNull();
      expect(button('Refuser')).toBeEnabled();

      // Read again, it can be validated: the new values are sent, and the refusal leaves.
      await fireEvent.press(button('Valider'));
      expect(await screen.findByText('Organisation validée')).toBeTruthy();
      expect(calls.filter((call) => call.method === 'POST').at(-1)!.json).toEqual({
        name: server.page.name,
        kind: server.page.kind,
      });
      expect(screen.queryByText(message)).toBeNull();
    },
  );

  it.each([
    [429, 'rate_limit.exceeded', t.errors.tooManyRequests],
    [403, 'admin.forbidden', t.errors['admin.forbidden']],
    [409, 'organization.closed', t.errors['organization.closed']],
  ])('explains the refusal %i %s at the top of the page', async (status, code, message) => {
    await openOrganization(newOrganization(), {
      [`POST ${approvePath}`]: () => problemResponse(status, code),
    });
    await fireEvent.press(button('Valider'));
    await screen.findByText(message);
    refusalBannerOf(message);
    expect(button('Valider')).toBeEnabled();
  });

  it('scrolls back to the top of the page, where the refusal is', async () => {
    const scrollTo = jest.spyOn(ScrollView.prototype, 'scrollTo');
    await openOrganization(newOrganization(), {
      [`POST ${approvePath}`]: () => problemResponse(429, 'rate_limit.exceeded'),
    });
    scrollTo.mockClear();
    await fireEvent.press(button('Valider'));
    await screen.findByText(t.errors.tooManyRequests);
    expect(scrollTo).toHaveBeenCalledTimes(1);
  });

  it('forgets the refusal once the organisation is refused', async () => {
    const { server } = await openOrganization(newOrganization(), {
      [`POST ${approvePath}`]: () => problemResponse(409, 'organization.changed_since_review'),
    });
    server.page = newOrganization({ name: 'Refuge des Trois Chênes' });
    await fireEvent.press(button('Valider'));
    await screen.findByText(/^Le nom a changé/);

    await fireEvent.press(button('Refuser'));
    await screen.findByRole('button', { name: 'Envoyer le refus' });
    await fireEvent.changeText(field(), 'Ajoute une adresse.');
    await fireEvent.press(button('Envoyer le refus'));
    await waitFor(() => expect(screen).toHavePathname(organizationUrl));
    expect(await screen.findByText('Refusée le 23 décembre')).toBeTruthy();
    expect(screen.queryByText(/^Le nom a changé/)).toBeNull();
  });

  it('forgets the refusal once someone else decided, even if the organisation is sent again', async () => {
    const { server } = await openOrganization(newOrganization(), {
      [`POST ${approvePath}`]: () => problemResponse(429, 'rate_limit.exceeded'),
    });
    await fireEvent.press(button('Valider'));
    await screen.findByText(t.errors.tooManyRequests);

    server.page = validated({ name: 'Pension des Trois Chênes' });
    await comeBackAfter(5);
    expect(await screen.findByText('Validée')).toBeTruthy();
    expect(screen.queryByText(t.errors.tooManyRequests)).toBeNull();

    server.page = newOrganization();
    await comeBackAfter(5);
    expect(await screen.findByText('En attente')).toBeTruthy();
    expect(screen.queryByText(t.errors.tooManyRequests)).toBeNull();
  });
});

describe('an organisation already decided (A7)', () => {
  it('shows a validated one, with the public page and the withdrawal in the menu', async () => {
    const { calls } = await openOrganization(validated(), {
      [`GET /api/v1/organizations/${id}`]: () => ok(organizationDetail({ id })),
    });
    expect(topHeader().title).toBe('Organisation');
    expectTexts(['Pension du Vieux Moulin', 'Thann · 6 membres', 'Pension', 'Validée']);
    expect(screen.getByText('Responsable')).toBeTruthy();
    expect(screen.getByText('Gérard Schmitt')).toBeTruthy();
    expect(screen.getByText('Organisation validée le 3 octobre 2026')).toBeTruthy();
    expect(screen.queryByTestId('action-bar-primary')).toBeNull();

    const menu = 'Plus d’actions pour Pension du Vieux Moulin';
    expect(await openMenu(menu)).toEqual(['Voir la page publique', 'Retirer la validation']);
    await fireEvent.press(screen.getByRole('menuitem', { name: 'Voir la page publique' }));
    await waitFor(() => expect(screen).toHavePathname(`/organizations/${id}`));
    expect(calls.some((call) => call.path === `/api/v1/organizations/${id}`)).toBe(true);
  });

  it('shows a refused one with its reason, and « Valider »', async () => {
    await openOrganization(
      newOrganization({
        name: 'Toutou Taxi 68',
        city: 'Cernay',
        kind: 'OtherProfessional',
        status: 'Rejected',
        createdAt: december(8),
        rejectedAt: december(9),
        rejectionReason: 'Ta page ne dit pas qui conduit.',
        phone: null,
        website: null,
      }),
    );
    expect(topHeader().title).toBe('Organisation');
    expectTexts([
      'Toutou Taxi 68',
      'Cernay · 1 membre',
      'Autre professionnel',
      'Refusée',
      'Refusée le 9 décembre',
      drawn('Motif : Ta page ne dit pas qui conduit.'),
    ]);
    expect(screen.getByText('Responsable')).toBeTruthy();
    expect(screen.getByText('Envoyée le 8 décembre')).toBeTruthy();
    // What is missing is said of an organisation that waits only (A4).
    expect(screen.queryByText('Ce qui manque sur la page')).toBeNull();
    expect(queryButton('Refuser')).toBeNull();
    await fireEvent.press(button('Valider'));
    expect(await screen.findByText('Organisation validée')).toBeTruthy();
  });

  it('shows one whose approval was withdrawn, and « Valider à nouveau »', async () => {
    await openOrganization(
      validated({
        name: 'Les Pattes du Rhin',
        status: 'Rejected',
        rejectedAt: december(14),
        rejectionReason: 'Les photos montrent un autre club.',
      }),
    );
    expectTexts([
      'Les Pattes du Rhin',
      'Thann · 6 membres',
      'Pension',
      'Validation retirée',
      'Validation retirée le 14 décembre',
      drawn('Motif : Les photos montrent un autre club.'),
    ]);
    expect(screen.getByText('Organisation validée le 3 octobre 2026')).toBeTruthy();
    expect(queryButton('Valider')).toBeNull();
    await fireEvent.press(button('Valider à nouveau'));
    expect(await screen.findByText('Organisation validée')).toBeTruthy();
    // The refusal is over.
    await waitFor(() => expect(screen.queryByText(/^Motif/)).toBeNull());
  });

  it('says what is not known of a refusal older than the feature', async () => {
    await openOrganization(newOrganization({ status: 'Rejected' }));
    expect(screen.getByText('Refusée à une date inconnue')).toBeTruthy();
    expect(screen.getByText('Aucun motif n’a été enregistré.')).toBeTruthy();
  });

  it('has nothing to decide on a closed one, and nobody who runs it', async () => {
    await openOrganization(
      validated({
        name: 'Agility Club de Dannemarie',
        kind: 'Club',
        status: 'Closed',
        owner: null,
        createdBy: null,
        addressLabel: null,
        latitude: null,
        longitude: null,
        phone: null,
        website: null,
      }),
    );
    expectTexts(['Agility Club de Dannemarie', 'Thann · 6 membres', 'Club', 'Fermée']);
    expect(
      screen.getByText(drawn('Cette organisation est fermée : il n’y a plus rien à décider.')),
    ).toBeTruthy();
    expect(screen.queryByText('Responsable')).toBeNull();
    expect(screen.queryByTestId('action-bar-primary')).toBeNull();
    expect(await openMenu(/Plus d’actions/)).toBeNull();
  });
});

describe('« Refuser l’organisation » (A6)', () => {
  const EXPLANATION =
    'Le responsable reçoit une notification avec ton motif, et le retrouve sur la page. Il pourra la corriger et demander une nouvelle validation.';
  const TOO_SHORT = 'Écris un motif de 3 à 500 caractères.';

  async function openForm(page = newOrganization(), extra: Record<string, MockHandler> = {}) {
    const opened = await openOrganization(page, extra);
    await fireEvent.press(button('Refuser'));
    await screen.findByRole('button', { name: 'Envoyer le refus' });
    return opened;
  }

  it('says who reads the reason and what is refused', async () => {
    await openForm();
    expect(screen).toHavePathname(`${organizationUrl}/reject`);
    expect(topHeader().title).toBe('Refuser l’organisation');
    expect(screen.getByText(EXPLANATION)).toBeTruthy();
    expect(screen.getByText('L’organisation')).toBeTruthy();
    expect(screen.getByLabelText(drawn('Nom : Pension des Trois Chênes'))).toBeTruthy();
    expect(screen.getByLabelText(drawn('Type : Pension'))).toBeTruthy();
    expect(screen.getByText(drawn('Pourquoi ?'))).toBeTruthy();
    expect(field().props.placeholder).toBe(
      drawn('Par exemple : ajoute une adresse et un téléphone.'),
    );
    expect(screen.getByText('Entre 3 et 500 caractères.')).toBeTruthy();
    expect(field().props.maxLength).toBe(500);
    // Five lines (A6).
    expect(styleOf(field()).minHeight).toBeGreaterThanOrEqual(5 * 22);
  });

  it('sends nothing without a reason, and says so under the field', async () => {
    const { calls } = await openForm();
    await fireEvent.changeText(field(), '  a ');
    await fireEvent.press(button('Envoyer le refus'));

    expect(await screen.findByText(TOO_SHORT)).toBeTruthy();
    expect(styleOf(field()).borderColor).toBe(lightColors.danger);
    expect(screen.queryByText('Entre 3 et 500 caractères.')).toBeNull();
    expect(note()).toBeNull();
    expect(calls.some((call) => call.method === 'POST')).toBe(false);
    await fireEvent.changeText(field(), 'Ajoute une adresse.');
    expect(screen.queryByText(TOO_SHORT)).toBeNull();
  });

  it('sends the reason without asking again, and comes back to the refused page', async () => {
    const alert = jest.spyOn(Alert, 'alert');
    const { calls } = await openForm();
    await fireEvent.changeText(field(), ' Ajoute une adresse. ');
    await fireEvent.press(button('Envoyer le refus'));

    await waitFor(() => expect(screen).toHavePathname(organizationUrl));
    expect(alert).not.toHaveBeenCalled();
    expect(calls.find((call) => call.path === rejectPath)!.json).toEqual({
      reason: 'Ajoute une adresse.',
      expectedStatus: 'Pending',
    });
    expect(await screen.findByText('Refusée le 23 décembre')).toBeTruthy();
    expect(screen.getByText(drawn('Motif : Ajoute une adresse.'))).toBeTruthy();
    expect(button('Valider')).toBeEnabled();
    expect(queryButton('Refuser')).toBeNull();
  });

  it('explains a refusal of the server just above the button, and keeps what was typed', async () => {
    await openForm(newOrganization(), {
      [`POST ${rejectPath}`]: () => problemResponse(429, 'rate_limit.exceeded'),
    });
    await fireEvent.changeText(field(), 'Ajoute une adresse.');
    await fireEvent.press(button('Envoyer le refus'));
    await waitFor(() => expect(note()).toHaveTextContent(t.errors.tooManyRequests));
    expect(styleOf(note()!).color).toBe(lightColors.danger);
    expect(screen.getByDisplayValue('Ajoute une adresse.')).toBeTruthy();
    expect(button('Envoyer le refus')).toBeEnabled();
  });

  it('shows a reason the server refuses under its field', async () => {
    await openForm(newOrganization(), {
      [`POST ${rejectPath}`]: () =>
        problemResponse(400, 'validation.failed', { errors: { reason: ['too long'] } }),
    });
    await fireEvent.changeText(field(), 'Ajoute une adresse.');
    await fireEvent.press(button('Envoyer le refus'));
    expect(await screen.findByText(t.common.fieldInvalid)).toBeTruthy();
    expect(note()).toBeNull();
  });

  it('never withdraws an approval that someone else gave while the reason was written', async () => {
    const { server, calls } = await openForm();
    server.page = validated({ name: 'Pension des Trois Chênes' });
    await fireEvent.changeText(field(), 'Ajoute une adresse.');
    // Nothing on screen says it yet: only reading again before sending does.
    expect(button('Envoyer le refus')).toBeEnabled();
    await fireEvent.press(button('Envoyer le refus'));

    await waitFor(() =>
      expect(note()).toHaveTextContent('Cette organisation n’attend plus ta réponse.'),
    );
    await waitFor(() => expect(button('Envoyer le refus')).toBeDisabled());
    expect(calls.some((call) => call.method === 'POST')).toBe(false);
    expect(screen).toHavePathname(`${organizationUrl}/reject`);
    expect(screen.getByDisplayValue('Ajoute une adresse.')).toBeTruthy();
  });

  it('says the same when the approval came after that last reading, and the API refuses', async () => {
    const { server, calls } = await openForm(newOrganization(), {
      [`POST ${rejectPath}`]: () => {
        server.page = validated({ name: 'Pension des Trois Chênes' });
        return problemResponse(409, 'organization.decided_meanwhile');
      },
    });
    await fireEvent.changeText(field(), 'Ajoute une adresse.');
    await fireEvent.press(button('Envoyer le refus'));

    await waitFor(() =>
      expect(note()).toHaveTextContent('Cette organisation n’attend plus ta réponse.'),
    );
    await waitFor(() => expect(button('Envoyer le refus')).toBeDisabled());
    expect(screen).toHavePathname(`${organizationUrl}/reject`);
    expect(screen.getByDisplayValue('Ajoute une adresse.')).toBeTruthy();
    await settle();
    // Opened, read before sending, sent once, then read again.
    const read = `GET ${organizationPath}`;
    expect(adminCalls(calls).slice(-3)).toEqual([read, `POST ${rejectPath}`, read]);

    // Writing more does not bring the button back.
    await fireEvent.changeText(field(), 'Ajoute une adresse et un contact.');
    expect(note()).toHaveTextContent('Cette organisation n’attend plus ta réponse.');
    expect(button('Envoyer le refus')).toBeDisabled();

    // The page behind shows what changed.
    await pressHeaderItem('Annuler');
    await waitFor(() => expect(screen).toHavePathname(organizationUrl));
    expect(screen.getByText('Validée')).toBeTruthy();
    expect(queryButton('Refuser')).toBeNull();
  });

  it('keeps the button disabled after that refusal while the page cannot be read again', async () => {
    const page = readableUntilFail(() => newOrganization());
    await openForm(newOrganization(), {
      [`GET ${organizationPath}`]: page.handler,
      [`POST ${rejectPath}`]: () => {
        page.fail();
        return problemResponse(409, 'organization.decided_meanwhile');
      },
    });
    await fireEvent.changeText(field(), 'Ajoute une adresse.');
    await fireEvent.press(button('Envoyer le refus'));
    await page.refused();

    expect(note()).toHaveTextContent('Cette organisation n’attend plus ta réponse.');
    expect(button('Envoyer le refus')).toBeDisabled();
    expect(screen.getByDisplayValue('Ajoute une adresse.')).toBeTruthy();
  });

  it('can be sent again when that new reading says it waits after all', async () => {
    let refused = false;
    const { calls } = await openForm(newOrganization(), {
      [`POST ${rejectPath}`]: () => {
        if (refused) return problemResponse(429, 'rate_limit.exceeded');
        refused = true;
        // An answer takes time: the page is read again after the sending, not at the same instant.
        jest.setSystemTime(Date.now() + 200);
        return problemResponse(409, 'organization.decided_meanwhile');
      },
    });
    await fireEvent.changeText(field(), 'Ajoute une adresse.');
    await fireEvent.press(button('Envoyer le refus'));
    await waitFor(() =>
      expect(note()).toHaveTextContent('Cette organisation n’attend plus ta réponse.'),
    );
    // Until the refusal reaches the form, the button is enabled whatever happens next.
    await settle();
    // On opening, just before sending, and after the refusal.
    const reads = calls.filter((call) => call.method === 'GET' && call.path === organizationPath);
    expect(reads).toHaveLength(3);
    await waitFor(() => expect(button('Envoyer le refus')).toBeEnabled());

    await fireEvent.press(button('Envoyer le refus'));
    await waitFor(() => expect(note()).toHaveTextContent(t.errors.tooManyRequests));
    expect(calls.filter((call) => call.path === rejectPath)).toHaveLength(2);
  });

  it('sends nothing when it cannot be read again first, and says why', async () => {
    const page = readableUntilFail(() => newOrganization());
    const { calls } = await openForm(newOrganization(), {
      [`GET ${organizationPath}`]: page.handler,
    });
    page.fail();
    await fireEvent.changeText(field(), 'Ajoute une adresse.');
    await fireEvent.press(button('Envoyer le refus'));
    await waitFor(() => expect(note()).toHaveTextContent(t.errors.tooManyRequests));
    expect(calls.some((call) => call.method === 'POST')).toBe(false);

    page.recover();
    await fireEvent.press(button('Envoyer le refus'));
    await waitFor(() => expect(calls.some((call) => call.path === rejectPath)).toBe(true));
  });

  it('has nothing to refuse when it opens on an organisation already validated', async () => {
    const { routes } = serveOrganization(validated());
    const { calls } = await openAsAdmin(`${organizationUrl}/reject`, routes);
    const send = await screen.findByRole('button', { name: 'Envoyer le refus' });
    expect(send).toBeDisabled();
    expect(note()).toHaveTextContent('Cette organisation n’attend plus ta réponse.');
    await fireEvent.changeText(field(), 'Ajoute une adresse.');
    await fireEvent.press(send);
    expect(calls.some((call) => call.method === 'POST')).toBe(false);
  });

  it('leaves everything as it is when it is given up', async () => {
    const { calls } = await openForm();
    await fireEvent.changeText(field(), 'Ajoute une adresse.');
    await pressHeaderItem('Annuler');
    await waitFor(() => expect(screen).toHavePathname(organizationUrl));
    expect(calls.some((call) => call.method === 'POST')).toBe(false);
    expect(button('Refuser')).toBeEnabled();
  });
});

describe('« Retirer la validation » (A7)', () => {
  async function openForm(extra: Record<string, MockHandler> = {}) {
    const opened = await openOrganization(validated(), extra);
    await chooseFromMenu('Plus d’actions pour Pension du Vieux Moulin', 'Retirer la validation');
    await waitFor(() => expect(screen).toHavePathname(`${organizationUrl}/withdraw`));
    await screen.findByText('Ce qui va se passer');
    return opened;
  }
  const withdrawButton = () => screen.getByTestId('action-bar-primary');

  async function askToWithdraw() {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    await fireEvent.changeText(field(), 'Trois membres nous signalent une fermeture.');
    await fireEvent.press(withdrawButton());
    await waitFor(() => expect(alert).toHaveBeenCalled());
    const [title, message, buttons] = alert.mock.calls.at(-1)!;
    return { alert, title, message, buttons: buttons! };
  }

  it('lists every effect, then asks for the reason, with a soft red button', async () => {
    await openForm();
    expect(topHeader().title).toBe('Retirer la validation');
    for (const effect of [
      'La page disparaît pour tout le monde, sauf ses membres et l’équipe Uzu.',
      'Personne ne peut plus s’inscrire à ses balades.',
      'Ses balades déjà prévues restent visibles sous son nom, avec leurs inscrits, tant que l’organisateur ne les annule pas.',
      'Ses balades de chaque semaine s’arrêtent. Une nouvelle validation ne relance pas celles déjà arrêtées.',
      'Le responsable reçoit ton motif et peut demander une nouvelle validation.',
    ]) {
      expect(screen.getByText(effect)).toBeTruthy();
    }
    expect(screen.getByText(drawn('Pourquoi ?'))).toBeTruthy();
    expect(screen.getByText('Entre 3 et 500 caractères. Seul le responsable le lit.')).toBeTruthy();
    expect(styleOf(withdrawButton()).backgroundColor).toBe(lightColors.dangerSoft);
    expect(withdrawButton().props.accessibilityLabel).toBe('Retirer la validation');
    expect(screen.queryByTestId('action-bar-secondary')).toBeNull();
  });

  it('does not ask to confirm without a reason', async () => {
    const alert = jest.spyOn(Alert, 'alert');
    await openForm();
    await fireEvent.press(withdrawButton());
    expect(await screen.findByText('Écris un motif de 3 à 500 caractères.')).toBeTruthy();
    expect(alert).not.toHaveBeenCalled();
  });

  it('asks to confirm, then comes back to the page without its approval', async () => {
    const { calls } = await openForm();
    const { title, message, buttons } = await askToWithdraw();
    expect(title).toBe(drawn('Retirer cette validation ?'));
    expect(message).toBe(
      drawn(
        'La page de « Pension du Vieux Moulin » disparaît tout de suite pour les visiteurs. Tu pourras la valider à nouveau.',
      ),
    );
    expect(buttons.map(({ text, style }) => [text, style])).toEqual([
      ['Annuler', 'cancel'],
      ['Retirer', 'destructive'],
    ]);
    // Nothing leaves before the answer.
    expect(calls.some((call) => call.method === 'POST')).toBe(false);

    await act(async () => buttons[1]!.onPress!());
    await waitFor(() => expect(screen).toHavePathname(organizationUrl));
    expect(calls.find((call) => call.path === rejectPath)!.json).toEqual({
      reason: 'Trois membres nous signalent une fermeture.',
      expectedStatus: 'Approved',
    });
    expect(await screen.findByText('Validation retirée le 23 décembre')).toBeTruthy();
    expect(button('Valider à nouveau')).toBeEnabled();
  });

  it('explains a withdrawal that could not leave just above the button', async () => {
    await openForm({ [`POST ${rejectPath}`]: () => problemResponse(409, 'organization.closed') });
    const { buttons } = await askToWithdraw();
    await act(async () => buttons[1]!.onPress!());
    await waitFor(() => expect(note()).toHaveTextContent(t.errors['organization.closed']));
    expect(screen).toHavePathname(`${organizationUrl}/withdraw`);
  });

  it('never refuses an organisation sent again while the reason was written', async () => {
    const { server, calls } = await openForm();
    server.page = validated({ status: 'Pending', resubmittedAt: december(23, '17:50') });
    const { buttons } = await askToWithdraw();
    await act(async () => buttons[1]!.onPress!());
    await waitFor(() => expect(note()).toHaveTextContent('Cette organisation n’est plus validée.'));
    await waitFor(() => expect(withdrawButton()).toBeDisabled());
    expect(calls.some((call) => call.method === 'POST')).toBe(false);
  });

  it('says the same when it was sent again after that last reading, and the API refuses', async () => {
    const { server, calls } = await openForm({
      [`POST ${rejectPath}`]: () => {
        server.page = validated({ status: 'Pending', resubmittedAt: december(23, '17:50') });
        return problemResponse(409, 'organization.decided_meanwhile');
      },
    });
    const { buttons } = await askToWithdraw();
    await act(async () => buttons[1]!.onPress!());
    await waitFor(() => expect(note()).toHaveTextContent('Cette organisation n’est plus validée.'));
    await waitFor(() => expect(withdrawButton()).toBeDisabled());
    expect(calls.filter((call) => call.path === rejectPath)).toHaveLength(1);
    expect(screen).toHavePathname(`${organizationUrl}/withdraw`);
    expect(screen.getByDisplayValue('Trois membres nous signalent une fermeture.')).toBeTruthy();
  });

  it('has nothing to withdraw once the organisation is no longer validated', async () => {
    const { routes } = serveOrganization(validated({ status: 'Rejected' }));
    await openAsAdmin(`${organizationUrl}/withdraw`, routes);
    await screen.findByText('Ce qui va se passer');
    expect(withdrawButton()).toBeDisabled();
    expect(note()).toHaveTextContent('Cette organisation n’est plus validée.');
  });
});

// ---- One change request

const changeUrl = `/admin/organization-change-requests/${requestId(5)}`;
const changePath = `${requestsPath}/${requestId(5)}`;
const NOT_WAITING = 'Cette demande n’attend plus ta réponse : ';
/** Any of its endings. Without a no-break space: the queries compare a text with ordinary ones. */
const ANY_NOT_WAITING = /n’attend plus ta réponse/;

/** « Éducation canine Keller » asks for a name and a type, after two earlier requests (A5). */
const change = (overrides: Partial<AdminChangeRequestDetail> = {}): AdminChangeRequestDetail => ({
  ...drawnChanges()[1]!,
  earlierRequests: [
    changeRequestFixture({
      id: requestId(11),
      previousName: 'Éducation canine Keller',
      requestedName: 'École officielle du Haut-Rhin',
      status: 'Declined',
      decisionReason: '« Officielle » laisse croire à un organisme public.',
      createdAt: '2026-11-12T10:00:00+01:00',
    }),
    changeRequestFixture({
      id: requestId(12),
      previousName: 'Sophie Keller',
      requestedName: 'Éducation canine Keller',
      status: 'Accepted',
      createdAt: '2026-10-03T10:00:00+02:00',
    }),
  ],
  ...overrides,
});
const cell = (label: string, value: string) => screen.getByLabelText(drawn(`${label} : ${value}`));
const isHighlighted = (node: ReturnType<typeof cell>, colors: typeof lightColors = lightColors) =>
  styleOf(node).backgroundColor === colors.infoSoft;

async function openChange(
  initial: AdminChangeRequestDetail,
  extra: Record<string, MockHandler> = {},
) {
  const server = { request: initial };
  const { calls } = await openAsAdmin(changeUrl, {
    [`GET ${changePath}`]: () => ok(server.request),
    [`POST ${changePath}/accept`]: () => {
      const { organization, requestedName, requestedKind } = server.request;
      server.request = {
        ...server.request,
        status: 'Accepted',
        decidedBy: { ...person(1, testUser.displayName), id: testUser.id },
        decidedAt: december(23, '18:02'),
        organization: { ...organization, name: requestedName, kind: requestedKind },
      };
      const { earlierRequests: _earlier, ...answer } = server.request;
      return ok(answer);
    },
    [`POST ${changePath}/decline`]: ({ json }) => {
      server.request = {
        ...server.request,
        status: 'Declined',
        decisionReason: (json as { reason: string }).reason,
        decidedBy: { ...person(1, testUser.displayName), id: testUser.id },
        decidedAt: december(23, '18:02'),
      };
      const { earlierRequests: _earlier, ...answer } = server.request;
      return ok(answer);
    },
    ...extra,
  });
  await screen.findByText('Ce qui change');
  return { server, calls };
}

describe('a change to decide on (A5)', () => {
  it.each([
    ['light', lightColors],
    ['dark', darkColors],
  ] as const)(
    'shows before and after, the requested values on sand (%s)',
    async (scheme, colors) => {
      jest.mocked(useColorScheme).mockReturnValue(scheme);
      await openChange(change());

      expect(topHeader().title).toBe('Demande de changement');
      expectTexts([
        'Éducation canine Keller',
        'Demande envoyée aujourd’hui à 14:20',
        'En attente',
        'Ce qui change',
        'Nom actuel',
        'Éducation canine Keller',
        'Nom demandé',
        'Pension et éducation Keller',
        'Type actuel',
        'Éducateur',
        'Type demandé',
        'Pension',
        'Demandé par',
      ]);
      expect(isHighlighted(cell('Nom demandé', 'Pension et éducation Keller'), colors)).toBe(true);
      expect(isHighlighted(cell('Type demandé', 'Pension'), colors)).toBe(true);
      expect(isHighlighted(cell('Nom actuel', 'Éducation canine Keller'), colors)).toBe(false);
      expect(button('Refuser')).toBeEnabled();
      expect(button('Accepter')).toBeEnabled();
    },
  );

  it('is the same on Android', async () => {
    jest.replaceProperty(Platform, 'OS', 'android');
    await openChange(change());
    expect(isHighlighted(cell('Type demandé', 'Pension'))).toBe(true);
    expect(button('Accepter')).toBeEnabled();
  });

  it('shows who asked and the earlier requests with their answers', async () => {
    await openChange(change());
    expect(button('Ouvrir le profil de Sophie Keller, Responsable')).toBeTruthy();
    const all = texts();
    expect(all.slice(all.indexOf('Demandes précédentes'), all.indexOf('Refuser'))).toEqual([
      'Demandes précédentes',
      'École officielle du Haut-Rhin',
      'Nom demandé le 12 novembre 2026',
      // As typed, with ordinary spaces.
      `${drawn('Motif : ')}« Officielle » laisse croire à un organisme public.`,
      'Refusée',
      'Éducation canine Keller',
      drawn('Nom demandé le 3 octobre 2026, à la place de « Sophie Keller »'),
      'Acceptée',
    ]);
    // Not pressable: all they know is on them.
    expect(queryButton('École officielle du Haut-Rhin')).toBeNull();
    const [first] = screen.getAllByTestId('earlier-request');
    expect(styleOf(first!)).toMatchObject({ paddingVertical: 12, paddingHorizontal: 16 });
  });

  it('opens the page of the organisation', async () => {
    await openChange(change());
    await fireEvent.press(button('Voir la page de l’organisation'));
    await waitFor(() => expect(screen).toHavePathname(`/admin/organizations/${organizationId(5)}`));
  });

  it('gives the whole line to what does not change, before or after the pair', async () => {
    const [nameOnly] = drawnChanges();
    await openChange(
      change({
        ...nameOnly!,
        id: requestId(5),
        createdAt: december(22, '18:42'),
        earlierRequests: [],
      }),
    );
    expect(screen.getByText('Demande envoyée hier à 18:42')).toBeTruthy();
    const same = cell('Type (ne change pas)', 'Club');
    expect(styleOf(same).flexBasis).toBe('100%');
    expect(isHighlighted(same)).toBe(false);
    expect(screen.getByText('Aucune demande précédente.')).toBeTruthy();
  });

  it('shows a type alone', async () => {
    await openChange(
      change({ requestedName: 'Éducation canine Keller', createdAt: december(23, '08:15') }),
    );
    expect(screen.getByText('Demande envoyée ce matin à 08:15')).toBeTruthy();
    const same = cell('Nom (ne change pas)', 'Éducation canine Keller');
    expect(styleOf(same).flexBasis).toBe('100%');
    expect(isHighlighted(cell('Type demandé', 'Pension'))).toBe(true);
    expect(screen.queryByText('Nom demandé')).toBeNull();
  });

  it('never cuts two long names', async () => {
    const before =
      'Union amicale des clubs de chiens de travail et d’agility du Sundgau et de Thann';
    const after = 'Union régionale des clubs de chiens de travail et d’agility du Sud de l’Alsace';
    const base = change();
    await openChange({
      ...base,
      previousName: before,
      requestedName: after,
      organization: { ...base.organization, name: before },
    });
    for (const name of [before, after]) {
      for (const node of screen.getAllByText(name)) {
        expect(node.props.numberOfLines).toBeUndefined();
      }
    }
  });
});

describe('« Accepter » (A5)', () => {
  it('acts at once, answers with a toast and leaves nothing to decide', async () => {
    const alert = jest.spyOn(Alert, 'alert');
    const { calls } = await openChange(change());
    await fireEvent.press(button('Accepter'));

    expect(await screen.findByText('Changement accepté')).toBeTruthy();
    expect(alert).not.toHaveBeenCalled();
    await waitFor(() => expect(queryButton('Accepter')).toBeNull());
    expect(queryButton('Refuser')).toBeNull();
    expect(screen.getAllByText('Acceptée')).toHaveLength(2);
    // Its own answer needs no banner, and today's name is the new one.
    expect(screen.queryByText(ANY_NOT_WAITING)).toBeNull();
    expect(cell('Ancien nom', 'Éducation canine Keller')).toBeTruthy();
    expect(isHighlighted(cell('Nom demandé', 'Pension et éducation Keller'))).toBe(false);
    await settle();
    expect(adminCalls(calls)).toEqual([
      `GET ${changePath}`,
      `POST ${changePath}/accept`,
      `GET ${changePath}`,
    ]);
  });

  it.each([
    ['Withdrawn', 'le responsable vient de l’annuler.', 'Annulée'],
    ['Accepted', 'un autre administrateur l’a acceptée.', 'Acceptée'],
    ['Declined', 'un autre administrateur l’a refusée.', 'Refusée'],
    ['Cancelled', 'l’organisation a fermé.', 'Annulée'],
  ] as const)('comes too late when the request is %s', async (status, why, badge) => {
    const { server } = await openChange(change({ earlierRequests: [] }), {
      [`POST ${changePath}/accept`]: () => problemResponse(409, 'organization_change.not_pending'),
    });
    server.request = change({
      status,
      earlierRequests: [],
      decidedBy: status === 'Withdrawn' || status === 'Cancelled' ? null : person(9, 'Ana'),
    });
    await fireEvent.press(button('Accepter'));

    const message = drawn(NOT_WAITING + why);
    await screen.findByText(message);
    refusalBannerOf(message);
    // First on the page; the badge says the state; no button, no highlighted cell.
    const all = texts();
    expect(all.indexOf(message)).toBeLessThan(all.indexOf('Éducation canine Keller'));
    expect(screen.getByText(badge)).toBeTruthy();
    expect(queryButton('Accepter')).toBeNull();
    expect(isHighlighted(cell('Nom demandé', 'Pension et éducation Keller'))).toBe(false);
    expect(screen.queryByText('Changement accepté')).toBeNull();
    expect(screen.queryByText(t.errors['organization_change.not_pending'])).toBeNull();
  });

  it('keeps the refusal and the buttons when the page cannot be read again', async () => {
    let failing = false;
    await openChange(change(), {
      [`GET ${changePath}`]: () =>
        failing ? problemResponse(429, 'rate_limit.exceeded') : ok(change()),
      [`POST ${changePath}/accept`]: () => {
        failing = true;
        return problemResponse(409, 'organization_change.not_pending');
      },
    });
    await fireEvent.press(button('Accepter'));
    await screen.findByText(t.errors['organization_change.not_pending']);
    refusalBannerOf(t.errors['organization_change.not_pending']);
    expect(button('Accepter')).toBeEnabled();
  });

  it('scrolls back to the top of the page, where the refusal is', async () => {
    const scrollTo = jest.spyOn(ScrollView.prototype, 'scrollTo');
    await openChange(change(), {
      [`POST ${changePath}/accept`]: () => problemResponse(429, 'rate_limit.exceeded'),
    });
    scrollTo.mockClear();
    await fireEvent.press(button('Accepter'));
    await screen.findByText(t.errors.tooManyRequests);
    expect(scrollTo).toHaveBeenCalledTimes(1);
  });

  const OUTDATED =
    'Le nom ou le type a changé depuis cette demande. Tu ne peux plus l’accepter, seulement la refuser.';
  /** The organisation was renamed since the request was sent. */
  const outdated = () => {
    const request = change();
    return {
      ...request,
      organization: { ...request.organization, name: 'Keller et associés' },
    };
  };

  it('says that a request made under other values can only be refused', async () => {
    const { calls } = await openChange(outdated());
    expect(cell('Nom actuel', 'Keller et associés')).toBeTruthy();
    // Known before pressing: the button is disabled, and its reason sits just above it.
    expect(button('Accepter')).toBeDisabled();
    expect(note()).toHaveTextContent(OUTDATED);
    expect(button('Refuser')).toBeEnabled();
    await fireEvent.press(button('Accepter'));
    expect(calls.some((call) => call.method === 'POST')).toBe(false);
  });

  it.each([
    ['the page shows the new values', true],
    ['the page cannot be read again', false],
  ])('learns it from the refusal: %s', async (_, readable) => {
    let request = change();
    let failing = false;
    await openChange(request, {
      [`GET ${changePath}`]: () =>
        failing ? problemResponse(429, 'rate_limit.exceeded') : ok(request),
      [`POST ${changePath}/accept`]: () => {
        request = outdated();
        failing = !readable;
        return problemResponse(409, 'organization.changed_since_review');
      },
    });
    expect(button('Accepter')).toBeEnabled();
    expect(note()).toBeNull();
    await fireEvent.press(button('Accepter'));
    await waitFor(() => expect(button('Accepter')).toBeDisabled());
    await settle();
    // The refusal of the press stays in the banner; the button says why it is disabled.
    refusalBannerOf(screen.getAllByText(OUTDATED)[0]!);
    expect(screen.getAllByText(OUTDATED)).toHaveLength(2);
    expect(Boolean(screen.queryByLabelText(drawn('Nom actuel : Keller et associés')))).toBe(
      readable,
    );
    expect(note()).toHaveTextContent(OUTDATED);
    expect(button('Accepter')).toBeDisabled();
    expect(button('Refuser')).toBeEnabled();
  });

  it('says why nothing waits when it is opened long after, from a notification', async () => {
    await openChange(change({ status: 'Withdrawn' }));
    expect(screen.getByText(drawn(`${NOT_WAITING}le responsable l’a annulée.`))).toBeTruthy();
    expect(queryButton('Accepter')).toBeNull();
  });
});

describe('« Refuser le changement » (A6)', () => {
  const openForm = async (initial = change(), extra: Record<string, MockHandler> = {}) => {
    const opened = await openChange(initial, extra);
    await fireEvent.press(button('Refuser'));
    await screen.findByRole('button', { name: 'Envoyer le refus' });
    return opened;
  };

  it('says who reads the reason and what is refused', async () => {
    await openForm();
    expect(screen).toHavePathname(`${changeUrl}/decline`);
    expect(topHeader().title).toBe('Refuser le changement');
    expect(
      screen.getByText(
        'Le responsable reçoit une notification avec ton motif, et le retrouve sur la page. Les autres membres ne le voient pas.',
      ),
    ).toBeTruthy();
    expect(screen.getByText('Le changement demandé')).toBeTruthy();
    expect(isHighlighted(cell('Nom demandé', 'Pension et éducation Keller'))).toBe(false);
    expect(cell('Type demandé', 'Pension')).toBeTruthy();
    expect(screen.queryByText('Nom actuel')).toBeNull();
  });

  it('sends the reason without asking again, and comes back to the refused request', async () => {
    const alert = jest.spyOn(Alert, 'alert');
    const { calls } = await openForm();
    await fireEvent.changeText(field(), 'Ajoute tes tarifs à la description.');
    await fireEvent.press(button('Envoyer le refus'));

    await waitFor(() => expect(screen).toHavePathname(changeUrl));
    expect(alert).not.toHaveBeenCalled();
    expect(calls.find((call) => call.method === 'POST')).toMatchObject({
      path: `${changePath}/decline`,
      json: { reason: 'Ajoute tes tarifs à la description.' },
    });
    await waitFor(() => expect(queryButton('Accepter')).toBeNull());
    expect(screen.getAllByText('Refusée')).toHaveLength(2);
    expect(screen.queryByText(ANY_NOT_WAITING)).toBeNull();
  });

  it('says that the request no longer waits, just above the button, and keeps the reason', async () => {
    const { server } = await openForm(change(), {
      [`POST ${changePath}/decline`]: () => problemResponse(409, 'organization_change.not_pending'),
    });
    server.request = change({ status: 'Withdrawn' });
    await fireEvent.changeText(field(), 'Ajoute tes tarifs.');
    await fireEvent.press(button('Envoyer le refus'));
    await waitFor(() =>
      expect(note()).toHaveTextContent(t.errors['organization_change.not_pending']),
    );
    await waitFor(() => expect(button('Envoyer le refus')).toBeDisabled());
    expect(screen.getByDisplayValue('Ajoute tes tarifs.')).toBeTruthy();
  });
});

describe('what is read again after a decision', () => {
  it('reads the lists again when the administrator comes back to them', async () => {
    let waiting = [drawnToApprove()[1]!];
    const { routes } = serveOrganization(newOrganization());
    const approve = routes[`POST ${approvePath}`]!;
    await openAsAdmin('/admin/organizations', {
      ...routes,
      [`GET ${organizationsPath}`]: () => ok(waiting),
      [`GET ${requestsPath}`]: () => ok([]),
      [`POST ${approvePath}`]: (call) => {
        waiting = [];
        return approve(call);
      },
    });
    await fireEvent.press(await screen.findByRole('button', { name: /^Pension des Trois Chênes/ }));
    await fireEvent.press(await screen.findByRole('button', { name: 'Valider' }));
    await screen.findByText('Organisation validée');
    await act(() => router.back());
    expect(await screen.findByText('Rien à traiter')).toBeTruthy();
  });
});

describe('what others do meanwhile', () => {
  it('shows on the lists when the administrator comes back to them without deciding', async () => {
    let waiting = [drawnToApprove()[1]!];
    const { routes } = serveOrganization(newOrganization());
    await openAsAdmin('/admin/organizations', {
      ...routes,
      [`GET ${organizationsPath}`]: () => ok(waiting),
      [`GET ${requestsPath}`]: () => ok([]),
    });
    await fireEvent.press(await screen.findByRole('button', { name: /^Pension des Trois Chênes/ }));
    await screen.findByRole('button', { name: 'Valider' });
    waiting = [drawnToApprove()[0]!, ...waiting];
    await act(() => router.back());
    expect(await screen.findByText('Canidés en Sundgau')).toBeTruthy();
  });
});

describe('the notifications to administrators open these screens', () => {
  it.each([
    [
      'organization_submitted',
      `uzu://admin/organizations/${id}`,
      { organizationId: id },
      organizationUrl,
    ],
    [
      'organization_change_requested',
      `uzu://admin/organization-change-requests/${requestId(5)}`,
      { changeRequestId: requestId(5) },
      changeUrl,
    ],
  ])('%s', async (type, url, data, pathname) => {
    await openAsAdmin('/profile', {
      [`GET ${organizationPath}`]: () => ok(newOrganization()),
      [`GET ${changePath}`]: () => ok(change()),
      'GET /api/v1/admin/reports': () => jsonResponse([]),
      [`GET ${organizationsPath}`]: () => ok([]),
      [`GET ${requestsPath}`]: () => ok([]),
    });
    await screen.findByText('Administration');
    const { href } = targetForNotification({ type, url, ...data })!;
    await act(() => router.push(href!));
    await waitFor(() => expect(screen).toHavePathname(pathname));
    expect(await screen.findByText('En attente')).toBeTruthy();
  });
});
