import { act, fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';
import { Alert } from 'react-native';

import type { Participant } from '@/api/types';

import { sessionStore } from '@/auth/sessionStore';
import { ParticipantRow } from '@/components';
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
import { mockApi, ok, problemResponse } from '@/test/mockApi';
import { pressHeaderItem, topHeader } from '@/test/nodes';
import { renderWithTheme } from '@/test/render';

const APP_DIR = './src/app';
const dogPath = `/api/v1/dogs/${testDog.id}`;
const camille = {
  id: '6f1d3c1e-0000-4000-8000-0000000000c1',
  displayName: 'Camille',
  photoUrl: null,
  photoThumbnailUrl: null,
  photoPlaceholder: null,
};
const thomas = {
  id: '6f1d3c1e-0000-4000-8000-0000000000c3',
  displayName: 'Thomas',
  photoUrl: null,
  photoThumbnailUrl: null,
  photoPlaceholder: null,
};

/** A dog I look after: Camille is its primary owner, I am a regular carer. */
const dogIAmCarerOf = dogWith([dogMember(camille, 'primary'), dogMember(testUser, 'carer')]);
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

describe('the dog page of a regular carer', () => {
  const routes = (dog = dogIAmCarerOf) => ({
    [`GET ${dogPath}`]: () => ok(dog),
    [`GET ${dogPath}/buddies`]: () => ok([]),
    [`GET ${dogPath}/invitations`]: () => ok([]),
    [`GET ${dogPath}/souvenirs`]: () => ok({ items: [], next: null }),
    [`GET ${dogPath}/photos`]: () => ok({ items: [], next: null }),
  });

  async function open(dog = dogIAmCarerOf) {
    const result = mockApi(routes(dog));
    await signIn();
    await renderRouter(APP_DIR, { initialUrl: `/dogs/${testDog.id}` });
    await screen.findByText('Biscotte');
    return result;
  }

  it('offers neither « Modifier », nor « Ajouter un humain », nor « Supprimer »', async () => {
    const { calls } = await open();
    expect(await openMenu('Plus d’actions pour Biscotte')).toEqual([
      'Ne plus m’occuper de Biscotte',
    ]);
    // No primary action to dock: nothing is docked at the bottom.
    expect(screen.queryByTestId('screen-footer')).toBeNull();
    expect(screen.queryByText(t.dog.addHuman)).toBeNull();
    expect(screen.queryByRole('button', { name: t.common.delete })).toBeNull();
    // Nobody can be removed or handed the role by a carer: no « … » menu on any row.
    expect(screen.queryByRole('button', { name: /^Actions pour / })).toBeNull();
    // And the invitations (pending ones included) are not even asked.
    expect(calls.some((call) => call.path === `${dogPath}/invitations`)).toBe(false);
  });

  it('offers « Ne plus m’occuper de {nom} », which says what the carer gives up, then leaves', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    const { calls } = mockApi({
      ...routes(),
      [`DELETE ${dogPath}/members/me`]: noContent,
      'GET /api/v1/me/dogs': () => ok([]),
    });
    await signIn();
    await renderRouter(APP_DIR, { initialUrl: `/dogs/${testDog.id}` });
    await chooseFromMenu('Plus d’actions pour Biscotte', 'Ne plus m’occuper de Biscotte');
    expect(alert).toHaveBeenCalledWith(
      frenchSpaces('Ne plus t’occuper de Biscotte ?'),
      'Biscotte restera avec Camille. Tu ne pourras plus l’inscrire à des balades ni l’identifier dans un souvenir.',
      expect.any(Array),
    );
    expect(calls.some((call) => call.method === 'DELETE')).toBe(false);

    await pressAlertButton(alert, t.dog.leaveConfirmAction);
    await waitFor(() =>
      expect(
        calls.some((call) => call.method === 'DELETE' && call.path === `${dogPath}/members/me`),
      ).toBe(true),
    );
  });

  it('shows the roles as pills: « Propriétaire » for Camille, « Gardien régulier » for me', async () => {
    await open();
    expect(screen.getByLabelText('Camille, Propriétaire')).toBeTruthy();
    expect(screen.getByLabelText('Toi, Gardien régulier')).toBeTruthy();
  });

  it('does not offer a report button for a dog I look after, nor an edit', async () => {
    await open();
    expect(screen.queryByRole('button', { name: t.report.action })).toBeNull();
  });

  it('offers « + Souvenir » which tags the dog', async () => {
    await open();
    await fireEvent.press(await screen.findByRole('button', { name: t.souvenir.addA11y }));
    await waitFor(() => expect(screen).toHavePathname('/souvenirs/new'));
    expect(screen).toHaveSearchParams({ id: testDog.id, dogId: testDog.id });
  });

  it('refuses the edit screen, and the invitation screen, reached by a link', async () => {
    mockApi(routes());
    await signIn();
    await renderRouter(APP_DIR, { initialUrl: `/dogs/${testDog.id}/edit` });
    expect(await screen.findByText(t.errors['dog.forbidden'])).toBeTruthy();
    expect(screen.queryByLabelText(t.dog.name)).toBeNull();
  });

  it('refuses the invitation screen, reached by a link', async () => {
    mockApi(routes());
    await signIn();
    await renderRouter(APP_DIR, { initialUrl: `/dogs/${testDog.id}/invite` });
    expect(await screen.findByText(t.errors['dog.forbidden'])).toBeTruthy();
    expect(screen.queryByText(t.dogInvitation.roleTitle)).toBeNull();
    // A sheet always has its « Annuler ».
    expect(topHeader().title).toBe(t.dogInvitation.screenTitle);
    await pressHeaderItem(t.common.cancel);
  });
});

describe('my dogs: the dogs I look after', () => {
  const myDogs = [testDog, { ...dogIAmCarerOf, id: 'd-carer', name: 'Oslo' }];

  it('marks a dog I look after « Gardien régulier », and no other', async () => {
    mockApi({
      'GET /api/v1/me': () => ok(testUser),
      'GET /api/v1/me/dogs': () => ok(myDogs),
    });
    await signIn();
    await renderRouter(APP_DIR, { initialUrl: '/profile' });
    expect(await screen.findByText('Oslo')).toBeTruthy();
    expect(screen.getAllByText('Gardien régulier')).toHaveLength(1);
    expect(screen.getByLabelText(/^Oslo, .*Gardien régulier/)).toBeTruthy();
    expect(screen.getByLabelText(/^Biscotte, (?!.*Gardien régulier)/)).toBeTruthy();
  });

  it('counts only the dogs I own towards the limit of 20', async () => {
    const owned = Array.from({ length: 19 }, (_, index) => ({
      ...testDog,
      id: `owned-${index}`,
      name: `Chien ${index}`,
    }));
    mockApi({
      'GET /api/v1/me': () => ok(testUser),
      // 19 owned dogs and 3 looked after: still room for one more of my own.
      'GET /api/v1/me/dogs': () =>
        ok([
          ...owned,
          { ...dogIAmCarerOf, id: 'c1', name: 'Garde 1' },
          { ...dogIAmCarerOf, id: 'c2', name: 'Garde 2' },
          { ...dogIAmCarerOf, id: 'c3', name: 'Garde 3' },
        ]),
    });
    await signIn();
    await renderRouter(APP_DIR, { initialUrl: '/profile' });
    expect(await screen.findByText('Garde 3')).toBeTruthy();
    expect(screen.getByRole('button', { name: t.dog.add })).toBeTruthy();
    expect(screen.queryByText(t.errors['dog.limit_reached'])).toBeNull();
  });
});

describe('the walk registration of a regular carer', () => {
  const walk = walkDetail();
  const walkPath = `/api/v1/walks/${walk.id}`;

  async function openWalk(detail = walk) {
    const result = mockApi({
      [`GET ${walkPath}`]: () => ok(detail),
      'GET /api/v1/me/dogs': () => ok([dogIAmCarerOf]),
    });
    await signIn();
    await renderRouter(APP_DIR, { initialUrl: `/walks/${walk.id}` });
    await screen.findByText(walk.title);
    return result;
  }

  it('offers the dog I look after among the dogs to register', async () => {
    await openWalk();
    const choice = await screen.findByRole('checkbox', { name: 'Biscotte, choisi' });
    expect(choice.props.accessibilityState).toMatchObject({ disabled: false });
  });

  it('registers the dog', async () => {
    const { calls } = mockApi({
      [`GET ${walkPath}`]: () => ok(walk),
      'GET /api/v1/me/dogs': () => ok([dogIAmCarerOf]),
      [`POST ${walkPath}/registrations`]: () =>
        ok([
          {
            id: 'reg-1',
            walkId: walk.id,
            dogId: testDog.id,
            userId: testUser.id,
            status: 'Accepted',
            createdAt: '',
          },
        ]),
    });
    await signIn();
    await renderRouter(APP_DIR, { initialUrl: `/walks/${walk.id}` });
    // The first dog that can come is chosen beforehand.
    await screen.findByRole('checkbox', { name: 'Biscotte, choisi' });
    await fireEvent.press(screen.getByRole('button', { name: 'Inscrire Biscotte' }));
    await waitFor(() => expect(calls.some((call) => call.method === 'POST')).toBe(true));
    expect(calls.find((call) => call.method === 'POST')!.json).toEqual({ dogIds: [testDog.id] });
  });

  it('cancels their own registration', async () => {
    await openWalk(
      walkDetail({
        myRegistrations: [{ id: 'reg-mine', dogId: testDog.id, status: 'Accepted' }],
        myDogsRegistrations: [
          { id: 'reg-mine', dogId: testDog.id, status: 'Accepted', registeredBy: testUser },
        ],
      }),
    );
    await fireEvent.press(await screen.findByRole('button', { name: t.walk.editRegistration }));
    expect(
      screen.getByRole('menuitem', {
        name: format(t.walk.cancelRegistrationOf, { name: 'Biscotte' }),
      }),
    ).toBeTruthy();
  });

  it('sees, but cannot cancel, the registration of the owner', async () => {
    await openWalk(
      walkDetail({
        myDogsRegistrations: [
          { id: 'reg-owner', dogId: testDog.id, status: 'Accepted', registeredBy: camille },
        ],
      }),
    );
    // My dogs are loaded once the dog can be told apart from a deleted one.
    expect(
      await screen.findByRole('checkbox', { name: 'Biscotte, Déjà inscrit par Camille' }),
    ).toBeTruthy();
    // A regular carer does not cancel the owner's registration: no « Modifier mon inscription ».
    expect(screen.queryByRole('button', { name: t.walk.editRegistration })).toBeNull();
    expect(screen.queryByRole('button', { name: /^Annuler l’inscription/ })).toBeNull();
  });

  it('shows a refusal of the API in French', async () => {
    mockApi({
      [`GET ${walkPath}`]: () => ok(walk),
      'GET /api/v1/me/dogs': () => ok([dogIAmCarerOf]),
      [`POST ${walkPath}/registrations`]: () => problemResponse(404, 'dog.not_found'),
    });
    await signIn();
    await renderRouter(APP_DIR, { initialUrl: `/walks/${walk.id}` });
    // The first dog that can come is chosen beforehand.
    await screen.findByRole('checkbox', { name: 'Biscotte, choisi' });
    await fireEvent.press(screen.getByRole('button', { name: 'Inscrire Biscotte' }));
    expect(await screen.findByText(t.errors['dog.not_found'])).toBeTruthy();
  });
});

describe('« En garde » on a walk’s participants', () => {
  const noop = jest.fn();
  async function show(broughtAs: Participant['broughtAs'], isMine = false) {
    await renderWithTheme(
      <ParticipantRow
        participant={{
          ...participant({ ...testDog, name: 'Oslo' }, `reg-${broughtAs}`, thomas),
          broughtAs,
        }}
        isMine={isMine}
        onOpenDog={noop}
        onOpenOwner={noop}
      />,
    );
  }

  it.each(['RegularCarer', 'OneOffCarer'] as const)(
    'shows Thomas « avec Oslo · Moyen » and « En garde » for %s',
    async (broughtAs) => {
      await show(broughtAs);
      expect(screen.getByText('Thomas')).toBeTruthy();
      expect(screen.getByText('avec Oslo · Moyen')).toBeTruthy();
      expect(screen.getByText('En garde')).toBeTruthy();
      expect(
        screen.getByRole('button', { name: 'Thomas, avec Oslo, moyen, en garde' }),
      ).toBeTruthy();
    },
  );

  it('shows no chip when the owner brings the dog', async () => {
    await show('Owner');
    expect(screen.queryByText('En garde')).toBeNull();
    expect(screen.getByText('Thomas')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Thomas, avec Oslo, moyen' })).toBeTruthy();
  });

  it('says « Toi » when I am the carer', async () => {
    await show('RegularCarer', true);
    expect(screen.getByText(t.walk.you)).toBeTruthy();
    expect(screen.getByText('avec Oslo · Moyen')).toBeTruthy();
    expect(screen.getByText('En garde')).toBeTruthy();
  });

  it('lists the participants of a walk with the chip, on the walk page', async () => {
    const detail = walkDetail({
      participants: [
        {
          ...participant({ ...testDog, name: 'Oslo' }, 'reg-1', thomas),
          broughtAs: 'RegularCarer',
        },
        participant({ ...testDog, id: 'd2', name: 'Pixel' }, 'reg-2', otherUser),
      ],
    });
    mockApi({
      [`GET /api/v1/walks/${detail.id}`]: () => ok(detail),
      'GET /api/v1/me/dogs': () => ok([]),
    });
    await signIn();
    await renderRouter(APP_DIR, { initialUrl: `/walks/${detail.id}` });
    expect(await screen.findByText('Thomas')).toBeTruthy();
    expect(screen.getByText('avec Oslo · Moyen')).toBeTruthy();
    expect(screen.getAllByText('En garde')).toHaveLength(1);
  });
});
