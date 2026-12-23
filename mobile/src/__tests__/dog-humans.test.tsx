import { act, fireEvent, renderRouter, screen, waitFor, within } from 'expo-router/testing-library';
import { Alert, Share } from 'react-native';

import type { DogMember, UserSummary } from '@/api/types';

import { sessionStore } from '@/auth/sessionStore';
import { formatDate } from '@/lib/dates';
import { format, t } from '@/strings';
import { frenchSpaces } from '@/strings/frenchSpaces';
import {
  authResponse,
  dogMember,
  dogWith,
  otherUser,
  participant,
  testDog,
  testUser,
  walkDetail,
} from '@/test/fixtures';
import { chooseFromMenu, openMenu } from '@/test/menu';
import { mockApi, ok, problemResponse, type MockHandler } from '@/test/mockApi';
import { readableUntilFail } from '@/test/reread';

const APP_DIR = './src/app';
const dogPath = `/api/v1/dogs/${testDog.id}`;
const dogMenu = `Plus d’actions pour ${testDog.name}`;
const camille: UserSummary = {
  id: '6f1d3c1e-0000-4000-8000-0000000000c1',
  displayName: 'Camille',
  photoUrl: null,
  photoThumbnailUrl: null,
  photoPlaceholder: null,
};
const victor: UserSummary = {
  id: '6f1d3c1e-0000-4000-8000-0000000000c2',
  displayName: 'Victor',
  photoUrl: null,
  photoThumbnailUrl: null,
  photoPlaceholder: null,
};
const member = dogMember;
const noContent = () => new Response(null, { status: 204 });

afterEach(async () => {
  await act(() => sessionStore.clear());
  jest.restoreAllMocks();
});

async function signIn() {
  await sessionStore.set(authResponse());
}

/** Presses the button of the last `Alert.alert` confirmation that has this label. */
async function pressAlertButton(alert: jest.SpyInstance, text: string) {
  await waitFor(() => expect(alert).toHaveBeenCalled());
  const buttons = alert.mock.calls.at(-1)![2] as { text: string; onPress?: () => void }[];
  await act(async () => buttons.find((b) => b.text === text)!.onPress?.());
}

const inDays = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString();

describe('« Ajouter un humain »', () => {
  async function open(members: DogMember[], invitations: object[] = []) {
    const { calls } = mockApi({
      [`GET ${dogPath}`]: () => ok(dogWith(members)),
      [`GET ${dogPath}/invitations`]: () => ok(invitations),
    });
    await signIn();
    await renderRouter(APP_DIR, { initialUrl: `/dogs/${testDog.id}` });
    await screen.findByText('Biscotte');
    return calls;
  }

  it('is the last line of « Ses humains » for an owner, and opens the sheet', async () => {
    await open([member(testUser, 'primary')]);
    await fireEvent.press(
      await screen.findByRole('button', { name: 'Ajouter un humain à Biscotte' }),
    );
    expect(screen).toHavePathname(`/dogs/${testDog.id}/invite`);
    expect(await screen.findByText(t.dogInvitation.roleTitle)).toBeTruthy();
    // The title is the navigation bar's alone: it is not repeated as a heading in the content.
    expect(screen.getAllByText('Ajouter un humain à Biscotte')).toHaveLength(1);
    expect(
      screen.container.queryAll((node) => node.props.title === 'Ajouter un humain à Biscotte'),
    ).not.toHaveLength(0);
  });

  it('is absent when I am not linked to the dog (and the invitations are not even asked)', async () => {
    const calls = await open([member(camille, 'primary')]);
    expect(screen.queryByText(t.dog.addHuman)).toBeNull();
    expect(calls.some((call) => call.path === `${dogPath}/invitations`)).toBe(false);
  });

  describe('pending invitations', () => {
    const expiresAt = inDays(5);
    const invitation = {
      id: 'inv-1',
      role: 'Owner',
      createdBy: null,
      expiresAt,
      createdAt: inDays(-2),
    };

    it('shows one discreet line per invitation, with its expiry', async () => {
      await open(
        [member(testUser, 'primary')],
        [invitation, { ...invitation, id: 'inv-2', role: 'Carer', expiresAt: inDays(6) }],
      );
      expect(
        await screen.findByText(
          format(t.dog.pendingInvitationDetail, {
            role: 'Copropriétaire',
            date: formatDate(expiresAt),
          }),
        ),
      ).toBeTruthy();
      expect(
        screen.getByText(
          format(t.dog.pendingInvitationDetail, {
            role: 'Gardien régulier',
            date: formatDate(inDays(6)),
          }),
        ),
      ).toBeTruthy();
      expect(screen.getAllByText(t.dog.pendingInvitation)).toHaveLength(2);
      expect(screen.getAllByText(t.dog.cancelInvitation)).toHaveLength(2);
    });

    it('shows none when there is no pending invitation', async () => {
      await open([member(testUser, 'primary')]);
      expect(screen.queryByText(t.dog.cancelInvitation)).toBeNull();
    });

    it('cancels one after confirmation, then reads the list again', async () => {
      const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
      let pending = [invitation];
      const { calls } = mockApi({
        [`GET ${dogPath}`]: () => ok(testDog),
        [`GET ${dogPath}/invitations`]: () => ok(pending),
        [`DELETE ${dogPath}/invitations/inv-1`]: () => {
          pending = [];
          return noContent();
        },
      });
      await signIn();
      await renderRouter(APP_DIR, { initialUrl: `/dogs/${testDog.id}` });
      await fireEvent.press(
        await screen.findByRole('button', { name: new RegExp(`^${t.dog.cancelInvitation}`) }),
      );
      expect(alert.mock.calls[0]![0]).toBe(t.dog.cancelInvitationTitle);
      expect(calls.some((call) => call.method === 'DELETE')).toBe(false);

      await pressAlertButton(alert, t.dog.cancelInvitation);
      await waitFor(() => expect(screen.queryByText(t.dog.cancelInvitation)).toBeNull());
      expect(calls.some((call) => call.method === 'DELETE')).toBe(true);
    });

    it('keeps the invitation when the confirmation is dismissed', async () => {
      const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
      const calls = await open([member(testUser, 'primary')], [invitation]);
      await fireEvent.press(
        await screen.findByRole('button', { name: new RegExp(`^${t.dog.cancelInvitation}`) }),
      );
      await pressAlertButton(alert, t.common.keep);
      expect(calls.some((call) => call.method === 'DELETE')).toBe(false);
    });
  });
});

describe('the invitation sheet', () => {
  const created = {
    id: 'inv-1',
    dogId: testDog.id,
    role: 'Owner',
    token: 'abc123',
    link: 'uzu://invitation/abc123',
    expiresAt: inDays(7),
    createdAt: new Date().toISOString(),
  };

  async function open(routes: Record<string, MockHandler> = {}, dog = testDog) {
    const result = mockApi({
      [`GET ${dogPath}`]: () => ok(dog),
      [`GET ${dogPath}/invitations`]: () => ok([]),
      [`POST ${dogPath}/invitations`]: () => jsonCreated(created),
      ...routes,
    });
    await signIn();
    // Opened from the dog's profile, as in the app (a modal is never the first screen).
    await renderRouter(APP_DIR, { initialUrl: `/dogs/${testDog.id}` });
    await fireEvent.press(
      await screen.findByRole('button', { name: 'Ajouter un humain à Biscotte' }),
    );
    await screen.findByText(t.dogInvitation.roleTitle);
    return result;
  }
  const jsonCreated = (body: object) =>
    new Response(JSON.stringify(body), {
      status: 201,
      headers: { 'Content-Type': 'application/json' },
    });

  it('offers the primary owner « Copropriétaire » and « Gardien régulier », and « Éducateur » as « Bientôt »', async () => {
    await open();
    expect(screen.getByText(t.dogInvitation.roleTitle)).toBeTruthy();
    const coOwner = screen.getByRole('radio', { name: /^Copropriétaire\. Modifie Biscotte/ });
    const carer = screen.getByRole('radio', { name: /^Gardien régulier\. Inscrit Biscotte/ });
    // The role with the fewest rights is the one selected at first.
    expect(coOwner.props.accessibilityState).toMatchObject({ selected: false, disabled: false });
    expect(carer.props.accessibilityState).toMatchObject({ selected: true, disabled: false });
    const educator = screen.getByRole('radio', { name: /^Éducateur, Bientôt/ });
    expect(educator.props.accessibilityState).toMatchObject({ selected: false, disabled: true });
    // « Personne de confiance » and its « Bientôt » badge are gone: the role became « Gardien régulier ».
    expect(screen.queryByText('Personne de confiance')).toBeNull();
    expect(screen.getAllByText(t.dogInvitation.soon)).toHaveLength(1);
    expect(screen.getByText(t.dogInvitation.help)).toBeTruthy();
  });

  it('docks the share button as the one primary, and the roles are the rows of one grouped list', async () => {
    await open();
    expect(
      within(screen.getByTestId('screen-footer')).getByRole('button', {
        name: t.dogInvitation.share,
      }),
    ).toBe(screen.getByTestId('action-bar-primary'));
    expect(screen.getAllByTestId('action-bar-primary')).toHaveLength(1);
    // Three rows of one grouped list: a hairline above each but the first.
    expect(screen.getAllByTestId('list-row-separator')).toHaveLength(2);
  });

  it('offers a co-owner « Gardien régulier » only: no « Copropriétaire »', async () => {
    await open({}, dogWith([member(camille, 'primary'), member(testUser)]));
    expect(screen.getByRole('radio', { name: /^Gardien régulier\./ })).toBeTruthy();
    expect(screen.queryByRole('radio', { name: /^Copropriétaire\./ })).toBeNull();
  });

  it('creates a carer invitation by default, then opens the share sheet with the link', async () => {
    const share = jest
      .spyOn(Share, 'share')
      .mockResolvedValue({ action: Share.sharedAction, activityType: undefined });
    const { calls } = await open();

    await fireEvent.press(screen.getByRole('button', { name: t.dogInvitation.share }));

    await waitFor(() => expect(share).toHaveBeenCalledTimes(1));
    expect(share).toHaveBeenCalledWith({
      message: frenchSpaces('Rejoins Biscotte sur Uzu : uzu://invitation/abc123'),
    });
    const post = calls.find((call) => call.method === 'POST')!;
    expect(post.path).toBe(`${dogPath}/invitations`);
    expect(post.json).toEqual({ role: 'Carer' });
  });

  it('creates a co-owner invitation when « Copropriétaire » is chosen', async () => {
    jest
      .spyOn(Share, 'share')
      .mockResolvedValue({ action: Share.sharedAction, activityType: undefined });
    const { calls } = await open();
    await fireEvent.press(screen.getByRole('radio', { name: /^Copropriétaire\./ }));
    await fireEvent.press(screen.getByRole('button', { name: t.dogInvitation.share }));
    await waitFor(() => expect(calls.some((call) => call.method === 'POST')).toBe(true));
    expect(calls.find((call) => call.method === 'POST')!.json).toEqual({ role: 'Owner' });
  });

  it('does not select « Éducateur »', async () => {
    const { calls } = await open();
    await fireEvent.press(screen.getByRole('radio', { name: /^Éducateur/ }));
    expect(
      screen.getByRole('radio', { name: /^Gardien régulier\./ }).props.accessibilityState,
    ).toMatchObject({ selected: true });
    expect(calls.some((call) => call.method === 'POST')).toBe(false);
  });

  it('makes a new link when the role changes after sharing, and reuses it otherwise', async () => {
    const share = jest
      .spyOn(Share, 'share')
      .mockResolvedValue({ action: Share.dismissedAction, activityType: undefined });
    const { calls } = await open();
    const button = () => screen.getByRole('button', { name: t.dogInvitation.share });
    await fireEvent.press(button());
    await waitFor(() => expect(share).toHaveBeenCalledTimes(1));
    await fireEvent.press(screen.getByRole('radio', { name: /^Copropriétaire\./ }));
    await fireEvent.press(button());
    await waitFor(() => expect(share).toHaveBeenCalledTimes(2));
    expect(calls.filter((call) => call.method === 'POST').map((call) => call.json)).toEqual([
      { role: 'Carer' },
      { role: 'Owner' },
    ]);
  });

  it('closes the sheet once the link is shared', async () => {
    jest
      .spyOn(Share, 'share')
      .mockResolvedValue({ action: Share.sharedAction, activityType: undefined });
    await open();
    await fireEvent.press(screen.getByRole('button', { name: t.dogInvitation.share }));
    await waitFor(() => expect(screen).not.toHavePathname(`/dogs/${testDog.id}/invite`));
  });

  it('reuses the link when the share sheet was dismissed: no second invitation', async () => {
    const share = jest
      .spyOn(Share, 'share')
      .mockResolvedValue({ action: Share.dismissedAction, activityType: undefined });
    const { calls } = await open();
    const button = () => screen.getByRole('button', { name: t.dogInvitation.share });

    await fireEvent.press(button());
    await waitFor(() => expect(share).toHaveBeenCalledTimes(1));
    await fireEvent.press(button());
    await waitFor(() => expect(share).toHaveBeenCalledTimes(2));

    expect(calls.filter((call) => call.method === 'POST')).toHaveLength(1);
    expect(screen).toHavePathname(`/dogs/${testDog.id}/invite`);
  });

  it('explains a refusal and does not open the share sheet', async () => {
    const share = jest
      .spyOn(Share, 'share')
      .mockResolvedValue({ action: Share.sharedAction, activityType: undefined });
    await open({ [`POST ${dogPath}/invitations`]: () => problemResponse(403, 'dog.forbidden') });
    await fireEvent.press(screen.getByRole('button', { name: t.dogInvitation.share }));
    expect(await screen.findByText(t.errors['dog.forbidden'])).toBeTruthy();
    expect(share).not.toHaveBeenCalled();
  });

  it('keeps the chosen role and the refusal when the dog cannot be read again', async () => {
    const read = readableUntilFail(() => testDog);
    await open({
      [`GET ${dogPath}`]: read.handler,
      [`POST ${dogPath}/invitations`]: () => problemResponse(409, 'invitation.limit_reached'),
    });
    await fireEvent.press(screen.getByRole('radio', { name: /^Copropriétaire/ }));

    read.fail();
    await fireEvent.press(screen.getByRole('button', { name: t.dogInvitation.share }));
    // The refusal makes the dog stale: it is read again under the sheet, and that read fails.
    await read.refused();

    expect(screen.getByRole('radio', { name: /^Copropriétaire/, selected: true })).toBeTruthy();
    expect(screen.getByText(t.errors['invitation.limit_reached'])).toBeTruthy();
    expect(screen.getByRole('button', { name: t.dogInvitation.share })).toBeTruthy();
  });

  it('shows the error, not the roles, when the dog was never read', async () => {
    mockApi({ [`GET ${dogPath}`]: () => problemResponse(404, 'dog.not_found') });
    await signIn();
    await renderRouter(APP_DIR, { initialUrl: `/dogs/${testDog.id}/invite` });

    expect(await screen.findByText(t.dog.notFoundTitle)).toBeTruthy();
    expect(screen.queryByRole('button', { name: t.dogInvitation.share })).toBeNull();
  });

  it.each([
    ['dog.not_primary_owner', 403],
    ['invitation.limit_reached', 409],
  ])('translates %s, the answer of the API', async (code, status) => {
    await open({ [`POST ${dogPath}/invitations`]: () => problemResponse(status, code) });
    await fireEvent.press(screen.getByRole('button', { name: t.dogInvitation.share }));
    expect(await screen.findByText(t.errors[code as keyof typeof t.errors])).toBeTruthy();
    expect(t.errors['invitation.limit_reached']).toMatch(/10 invitations/);
    expect(t.errors['dog.not_primary_owner']).toMatch(/propriétaire/);
  });
});

describe('leaving a dog, or deleting it', () => {
  let alert: jest.SpyInstance;
  beforeEach(() => {
    alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  });

  const leaveLabel = 'Ne plus m’occuper de Biscotte';

  it('offers « Supprimer » to the last owner, not « Ne plus m’occuper »', async () => {
    mockApi({ [`GET ${dogPath}`]: () => ok(testDog) });
    await signIn();
    await renderRouter(APP_DIR, { initialUrl: `/dogs/${testDog.id}` });
    await screen.findByText('Biscotte');
    expect(await openMenu(dogMenu)).toEqual([t.dog.edit, t.common.delete]);
  });

  it('offers a co-owner « Ne plus m’occuper de » and no « Supprimer »', async () => {
    mockApi({
      [`GET ${dogPath}`]: () => ok(dogWith([member(camille, 'primary'), member(testUser)])),
    });
    await signIn();
    await renderRouter(APP_DIR, { initialUrl: `/dogs/${testDog.id}` });
    await screen.findByText('Biscotte');
    expect(await openMenu(dogMenu)).toEqual([t.dog.edit, leaveLabel]);
  });

  it('offers the primary owner both « Supprimer » and « Ne plus m’occuper de » when co-owners remain', async () => {
    mockApi({
      [`GET ${dogPath}`]: () => ok(dogWith([member(testUser, 'primary'), member(camille)])),
    });
    await signIn();
    await renderRouter(APP_DIR, { initialUrl: `/dogs/${testDog.id}` });
    await screen.findByText('Biscotte');
    expect(await openMenu(dogMenu)).toEqual([t.dog.edit, leaveLabel, t.common.delete]);
  });

  it('offers a primary owner who has only carers « Supprimer », not leaving (dog.last_owner)', async () => {
    mockApi({
      [`GET ${dogPath}`]: () =>
        ok(dogWith([member(testUser, 'primary'), member(camille, 'carer')])),
    });
    await signIn();
    await renderRouter(APP_DIR, { initialUrl: `/dogs/${testDog.id}` });
    await screen.findByText('Biscotte');
    expect(await openMenu(dogMenu)).toEqual([t.dog.edit, t.common.delete]);
  });

  it('confirms with who the dog stays with, then leaves and goes back', async () => {
    const { calls } = mockApi({
      [`GET ${dogPath}`]: () =>
        ok(dogWith([member(camille, 'primary'), member(testUser), member(victor)])),
      [`DELETE ${dogPath}/members/me`]: noContent,
      'GET /api/v1/me/dogs': () => ok([testDog]),
    });
    await signIn();
    await renderRouter(APP_DIR, { initialUrl: '/profile' });
    await fireEvent.press(await screen.findByText('Biscotte'));
    await chooseFromMenu(dogMenu, leaveLabel);

    expect(alert).toHaveBeenCalledWith(
      frenchSpaces('Ne plus t’occuper de Biscotte ?'),
      'Biscotte restera avec Camille et Victor. Tu ne pourras plus le modifier ni l’inscrire, et tes demandes de garde ouvertes pour lui seront annulées.',
      expect.any(Array),
    );
    expect(calls.some((call) => call.method === 'DELETE')).toBe(false);

    await pressAlertButton(alert, t.dog.leaveConfirmAction);

    await waitFor(() => expect(screen).toHavePathname('/profile'));
    expect(
      calls.some((call) => call.method === 'DELETE' && call.path === `${dogPath}/members/me`),
    ).toBe(true);
  });

  it('says so when I turned out to be the last owner (dog.last_owner)', async () => {
    mockApi({
      [`GET ${dogPath}`]: () => ok(dogWith([member(camille, 'primary'), member(testUser)])),
      [`DELETE ${dogPath}/members/me`]: () => problemResponse(409, 'dog.last_owner'),
    });
    await signIn();
    await renderRouter(APP_DIR, { initialUrl: `/dogs/${testDog.id}` });
    await chooseFromMenu(dogMenu, leaveLabel);
    await pressAlertButton(alert, t.dog.leaveConfirmAction);
    expect(await screen.findByText(t.errors['dog.last_owner'])).toBeTruthy();
    expect(screen).toHavePathname(`/dogs/${testDog.id}`);
  });

  it('says so when the role was handed over meanwhile (dog.not_primary_owner)', async () => {
    mockApi({
      [`GET ${dogPath}`]: () => ok(testDog),
      [`DELETE ${dogPath}`]: () => problemResponse(403, 'dog.not_primary_owner'),
    });
    await signIn();
    await renderRouter(APP_DIR, { initialUrl: `/dogs/${testDog.id}` });
    await chooseFromMenu(dogMenu, t.common.delete);
    await pressAlertButton(alert, t.common.delete);
    expect(await screen.findByText(t.errors['dog.not_primary_owner'])).toBeTruthy();
  });
});

describe('accepting an invitation (uzu://invitation/{token})', () => {
  const token = 'tok-123';
  const previewPath = `/api/v1/dog-invitations/${token}`;
  const sharedDog = dogWith([member(camille, 'primary')]);
  const preview = (overrides: object = {}) => ({
    dog: sharedDog,
    invitedBy: camille,
    role: 'Owner',
    expiresAt: inDays(6),
    ...overrides,
  });

  async function open(routes: Record<string, () => Response>) {
    const result = mockApi(routes);
    await signIn();
    await renderRouter(APP_DIR, { initialUrl: `/invitation/${token}` });
    return result;
  }

  it('shows who invites me, to which dog, with which role and until when', async () => {
    const body = preview();
    await open({ [`GET ${previewPath}`]: () => ok(body) });
    expect(await screen.findByText('Camille t’invite à rejoindre Biscotte')).toBeTruthy();
    expect(screen.getByText('Rôle proposé : Copropriétaire')).toBeTruthy();
    expect(screen.getByText(`Valable jusqu’au ${formatDate(body.expiresAt)}`)).toBeTruthy();
    expect(screen.getByLabelText('Humains de Biscotte : Camille')).toBeTruthy();
    expect(screen.getByRole('button', { name: t.dogInvitation.accept })).toBeTruthy();
    expect(screen.getByRole('button', { name: t.dogInvitation.later })).toBeTruthy();
  });

  it('docks « Accepter » as the one primary, with « Plus tard » tonal beside it', async () => {
    await open({ [`GET ${previewPath}`]: () => ok(preview()) });
    const footer = within(await screen.findByTestId('screen-footer'));
    expect(footer.getByRole('button', { name: t.dogInvitation.accept })).toBe(
      screen.getByTestId('action-bar-primary'),
    );
    expect(footer.getByRole('button', { name: t.dogInvitation.later })).toBe(
      screen.getByTestId('action-bar-secondary'),
    );
    expect(screen.getAllByTestId('action-bar-primary')).toHaveLength(1);
  });

  it('says « Gardien régulier » for a carer invitation', async () => {
    await open({ [`GET ${previewPath}`]: () => ok(preview({ role: 'Carer' })) });
    expect(await screen.findByText('Rôle proposé : Gardien régulier')).toBeTruthy();
  });

  it('copes with an inviter who deleted their account', async () => {
    await open({ [`GET ${previewPath}`]: () => ok(preview({ invitedBy: null })) });
    expect(await screen.findByText('Tu es invité à rejoindre Biscotte')).toBeTruthy();
  });

  it('accepts, then replaces the screen with the dog’s profile', async () => {
    const accepted = dogWith([member(camille, 'primary'), member(testUser)]);
    const { calls } = await open({
      [`GET ${previewPath}`]: () => ok(preview()),
      [`POST ${previewPath}/accept`]: () => ok(accepted),
      [`GET ${dogPath}`]: () => ok(accepted),
      [`GET ${dogPath}/invitations`]: () => ok([]),
    });
    await fireEvent.press(await screen.findByRole('button', { name: t.dogInvitation.accept }));

    await waitFor(() => expect(screen).toHavePathname(`/dogs/${testDog.id}`));
    expect(await screen.findByText('avec Camille et toi')).toBeTruthy();
    expect(
      calls.some((call) => call.method === 'POST' && call.path === `${previewPath}/accept`),
    ).toBe(true);
  });

  it('« Plus tard » leaves without accepting', async () => {
    const { calls } = await open({ [`GET ${previewPath}`]: () => ok(preview()) });
    await fireEvent.press(await screen.findByRole('button', { name: t.dogInvitation.later }));
    await waitFor(() => expect(screen).not.toHavePathname(`/invitation/${token}`));
    expect(calls.some((call) => call.method === 'POST')).toBe(false);
  });

  describe('when the link cannot be used', () => {
    it.each([
      [404, 'invitation.not_found', t.dogInvitation.notFoundTitle, t.dogInvitation.notFoundMessage],
      [409, 'invitation.already_used', t.dogInvitation.usedTitle, t.dogInvitation.usedMessage],
      [410, 'invitation.expired', t.dogInvitation.expiredTitle, t.dogInvitation.expiredMessage],
    ])('shows it when reading it answers %s %s', async (status, code, title, message) => {
      await open({ [`GET ${previewPath}`]: () => problemResponse(status, code) });
      expect(await screen.findByText(title)).toBeTruthy();
      expect(screen.getByText(message)).toBeTruthy();
      expect(screen.queryByRole('button', { name: t.dogInvitation.accept })).toBeNull();
    });

    it.each([
      [404, 'invitation.not_found', t.dogInvitation.notFoundTitle],
      [409, 'invitation.already_used', t.dogInvitation.usedTitle],
      [410, 'invitation.expired', t.dogInvitation.expiredTitle],
    ])(
      'shows it when accepting answers %s %s (revoked or used meanwhile)',
      async (status, code, title) => {
        await open({
          [`GET ${previewPath}`]: () => ok(preview()),
          [`POST ${previewPath}/accept`]: () => problemResponse(status, code),
        });
        await fireEvent.press(await screen.findByRole('button', { name: t.dogInvitation.accept }));
        expect(await screen.findByText(title)).toBeTruthy();
      },
    );

    it('says I am already one of the humans, with a button to see the dog (answer of the API)', async () => {
      await open({
        [`GET ${previewPath}`]: () => ok(preview()),
        [`POST ${previewPath}/accept`]: () => problemResponse(409, 'dog.already_member'),
        [`GET ${dogPath}`]: () => ok(testDog),
        [`GET ${dogPath}/invitations`]: () => ok([]),
      });
      await fireEvent.press(await screen.findByRole('button', { name: t.dogInvitation.accept }));
      expect(await screen.findByText('Tu t’occupes déjà de Biscotte')).toBeTruthy();
      await fireEvent.press(screen.getByRole('button', { name: 'Voir Biscotte' }));
      await waitFor(() => expect(screen).toHavePathname(`/dogs/${testDog.id}`));
    });

    it('says I am already one of the humans before even trying (I am among the members)', async () => {
      await open({
        [`GET ${previewPath}`]: () =>
          ok(preview({ dog: dogWith([member(camille, 'primary'), member(testUser, 'carer')]) })),
      });
      // Already linked as a carer: an owner invitation is no use either (no promotion in place).
      expect(await screen.findByText('Tu t’occupes déjà de Biscotte')).toBeTruthy();
      expect(screen.queryByRole('button', { name: t.dogInvitation.accept })).toBeNull();
      expect(screen.getByRole('button', { name: 'Voir Biscotte' })).toBeTruthy();
    });

    it('explains the limit of 20 dogs', async () => {
      await open({
        [`GET ${previewPath}`]: () => ok(preview()),
        [`POST ${previewPath}/accept`]: () => problemResponse(409, 'dog.limit_reached'),
      });
      await fireEvent.press(await screen.findByRole('button', { name: t.dogInvitation.accept }));
      expect(await screen.findByText(t.dogInvitation.limitTitle)).toBeTruthy();
      expect(screen.getByText(t.errors['dog.limit_reached'])).toBeTruthy();
    });

    it('explains the limit of 30 dogs looked after as a carer', async () => {
      await open({
        [`GET ${previewPath}`]: () => ok(preview({ role: 'Carer' })),
        [`POST ${previewPath}/accept`]: () => problemResponse(409, 'dog.carer_limit_reached'),
      });
      await fireEvent.press(await screen.findByRole('button', { name: t.dogInvitation.accept }));
      expect(await screen.findByText(t.dogInvitation.carerLimitTitle)).toBeTruthy();
      expect(screen.getByText(t.errors['dog.carer_limit_reached'])).toBeTruthy();
      expect(t.errors['dog.carer_limit_reached']).toMatch(/30 chiens/);
    });

    it('keeps the invitation and shows the error for a failure that may pass (server)', async () => {
      await open({
        [`GET ${previewPath}`]: () => ok(preview()),
        [`POST ${previewPath}/accept`]: () => problemResponse(500),
      });
      await fireEvent.press(await screen.findByRole('button', { name: t.dogInvitation.accept }));
      expect(await screen.findByText(t.errors.server)).toBeTruthy();
      expect(screen.getByRole('button', { name: t.dogInvitation.accept })).toBeTruthy();
    });
  });
});

describe('registering my dog when another owner already did', () => {
  const walk = walkDetail();
  const walkPath = `/api/v1/walks/${walk.id}`;
  const sharedDog = dogWith([member(testUser, 'primary'), member(camille)]);

  async function openWalk(detail = walk) {
    const result = mockApi({
      [`GET ${walkPath}`]: () => ok(detail),
      'GET /api/v1/me/dogs': () => ok([sharedDog]),
    });
    await signIn();
    await renderRouter(APP_DIR, { initialUrl: `/walks/${walk.id}` });
    await screen.findByText(walk.title);
    return result;
  }

  it('shows « Déjà inscrit par {prénom} » and does not let me pick the dog', async () => {
    await openWalk(
      walkDetail({
        myDogsRegistrations: [
          { id: 'reg-c', dogId: testDog.id, status: 'Accepted', registeredBy: camille },
        ],
      }),
    );
    const choice = await screen.findByRole('checkbox', {
      name: 'Biscotte, Déjà inscrit par Camille',
    });
    expect(choice.props.accessibilityState).toMatchObject({ disabled: true });
    // As an owner of the dog I may cancel it: the bar offers « Modifier mon inscription ».
    expect(screen.queryByRole('button', { name: t.walk.registerIdle })).toBeNull();
    expect(screen.getByRole('button', { name: t.walk.editRegistration })).toBeEnabled();
  });

  it('says « Demande envoyée par {prénom} » for a pending request', async () => {
    await openWalk(
      walkDetail({
        myDogsRegistrations: [
          { id: 'reg-c', dogId: testDog.id, status: 'Pending', registeredBy: camille },
        ],
      }),
    );
    expect(
      await screen.findByRole('checkbox', { name: 'Biscotte, Demande envoyée par Camille' }),
    ).toBeTruthy();
  });

  it('keeps « Déjà inscrit » for a registration I made myself', async () => {
    await openWalk(
      walkDetail({
        myRegistrations: [{ id: 'reg-m', dogId: testDog.id, status: 'Accepted' }],
        myDogsRegistrations: [
          { id: 'reg-m', dogId: testDog.id, status: 'Accepted', registeredBy: testUser },
        ],
      }),
    );
    // My own registration: the dog is drawn chosen in the bar, « inscrit ».
    const choice = await screen.findByRole('checkbox', { name: 'Biscotte, inscrit' });
    expect(choice.props.accessibilityState).toMatchObject({ checked: true, disabled: false });
  });

  it('lets me pick a dog nobody registered', async () => {
    await openWalk();
    const choice = await screen.findByRole('checkbox', { name: 'Biscotte, choisi' });
    expect(choice.props.accessibilityState).toMatchObject({ disabled: false });
  });

  it('shows the registration as Camille’s row of the participants, which I may cancel', async () => {
    await openWalk(
      walkDetail({
        participants: [
          participant(testDog, 'reg-c', {
            ...otherUser,
            id: camille.id,
            displayName: camille.displayName,
          }),
        ],
        myDogsRegistrations: [
          { id: 'reg-c', dogId: testDog.id, status: 'Accepted', registeredBy: camille },
        ],
      }),
    );
    const row = await screen.findByTestId('participant-reg-c');
    expect(within(row).getByText(camille.displayName)).toBeTruthy();
    expect(within(row).getByText('avec Biscotte · Moyen')).toBeTruthy();
    expect(row.props.accessibilityActions).toContainEqual({
      name: 'cancel',
      label: t.walk.cancelRegistration,
    });
    expect(screen.queryByText('Mes inscriptions')).toBeNull();
  });

  it('does not repeat my own registration: one row, « Toi »', async () => {
    await openWalk(
      walkDetail({
        participants: [
          participant(testDog, 'reg-m', {
            ...otherUser,
            id: testUser.id,
            displayName: testUser.displayName,
          }),
        ],
        myRegistrations: [{ id: 'reg-m', dogId: testDog.id, status: 'Accepted' }],
        myDogsRegistrations: [
          { id: 'reg-m', dogId: testDog.id, status: 'Accepted', registeredBy: testUser },
        ],
      }),
    );
    expect(await screen.findByTestId('participant-reg-m')).toBeTruthy();
    expect(screen.getAllByTestId(/^participant-reg-/)).toHaveLength(1);
    expect(screen.getByText(t.walk.you)).toBeTruthy();
  });

  it('cancels a registration another owner made, after a confirmation that names them', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    const { calls } = mockApi({
      [`GET ${walkPath}`]: () =>
        ok(
          walkDetail({
            myDogsRegistrations: [
              { id: 'reg-c', dogId: testDog.id, status: 'Accepted', registeredBy: camille },
            ],
          }),
        ),
      'GET /api/v1/me/dogs': () => ok([sharedDog]),
      [`DELETE ${walkPath}/registrations/reg-c`]: noContent,
    });
    await signIn();
    await renderRouter(APP_DIR, { initialUrl: `/walks/${walk.id}` });
    // « Modifier mon inscription », then « Annuler l'inscription de Biscotte » in its menu.
    await fireEvent.press(await screen.findByRole('button', { name: t.walk.editRegistration }));
    await fireEvent.press(
      screen.getByRole('menuitem', {
        name: format(t.walk.cancelRegistrationOf, { name: 'Biscotte' }),
      }),
    );

    expect(alert).toHaveBeenCalledWith(
      frenchSpaces('Annuler l’inscription de Biscotte ?'),
      'Sa place sera libérée. Camille sera prévenu.',
      expect.any(Array),
    );
    expect(calls.some((call) => call.method === 'DELETE')).toBe(false);
    await pressAlertButton(alert, t.walk.cancelRegistration);
    await waitFor(() =>
      expect(
        calls.some(
          (call) => call.method === 'DELETE' && call.path === `${walkPath}/registrations/reg-c`,
        ),
      ).toBe(true),
    );
  });
});
