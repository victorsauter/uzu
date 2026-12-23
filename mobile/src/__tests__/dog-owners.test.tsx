import { act, fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';
import { Alert } from 'react-native';

import type { Dog, DogMember } from '@/api/types';

import { sessionStore } from '@/auth/sessionStore';
import { dogRights } from '@/lib/dogMembers';
import { t } from '@/strings';
import { frenchSpaces } from '@/strings/frenchSpaces';
import { authResponse, dogMember, dogWith, testDog, testUser, walkDetail } from '@/test/fixtures';
import { chooseFromMenu, openMenu } from '@/test/menu';
import { mockApi, ok, problemResponse } from '@/test/mockApi';

const APP_DIR = './src/app';
const dogPath = `/api/v1/dogs/${testDog.id}`;
const dogMenu = 'Plus d’actions pour Biscotte';
const camille = {
  id: 'h-camille',
  displayName: 'Camille',
  photoUrl: null,
  photoThumbnailUrl: null,
  photoPlaceholder: null,
};
const zoe = {
  id: 'h-zoe',
  displayName: 'Zoé',
  photoUrl: null,
  photoThumbnailUrl: null,
  photoPlaceholder: null,
};
const victor = {
  id: 'h-victor',
  displayName: 'Victor',
  photoUrl: null,
  photoThumbnailUrl: null,
  photoPlaceholder: null,
};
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

/**
 * The same dog seen at each of the three levels. Zoé is a co-owner and Victor a regular carer in
 * all three; I am the primary owner, a co-owner or a regular carer, and Camille takes the primary
 * role when it is not mine.
 */
const levels = {
  primaryOwner: [
    dogMember(testUser, 'primary'),
    dogMember(zoe, 'coOwner'),
    dogMember(victor, 'carer'),
  ],
  coOwner: [
    dogMember(camille, 'primary'),
    dogMember(testUser, 'coOwner'),
    dogMember(zoe, 'coOwner'),
    dogMember(victor, 'carer'),
  ],
  carer: [
    dogMember(camille, 'primary'),
    dogMember(zoe, 'coOwner'),
    dogMember(testUser, 'carer'),
    dogMember(victor, 'carer'),
  ],
} satisfies Record<string, DogMember[]>;
type Level = keyof typeof levels;

const dogRoutes = (dog: Dog) => ({
  [`GET ${dogPath}`]: () => ok(dog),
  [`GET ${dogPath}/buddies`]: () => ok([]),
  [`GET ${dogPath}/invitations`]: () => ok([]),
  [`GET ${dogPath}/souvenirs`]: () => ok({ items: [], next: null }),
  [`GET ${dogPath}/photos`]: () => ok({ items: [], next: null }),
});

async function openDog(dog: Dog, routes: Record<string, () => Response> = {}) {
  const result = mockApi({ ...dogRoutes(dog), ...routes });
  await signIn();
  await renderRouter(APP_DIR, { initialUrl: `/dogs/${testDog.id}` });
  await screen.findByText('Biscotte');
  return result;
}

/** The entries of the « … » menu of a human's row, or `null` when the row has no menu. */
async function menuOf(name: string): Promise<string[] | null> {
  const button = screen.queryByRole('button', { name: `Actions pour ${name}` });
  if (!button) return null;
  await fireEvent.press(button);
  return screen.queryAllByRole('menuitem').map((item) => item.props.accessibilityLabel as string);
}

const HAND_OVER_TO_ZOE = 'Transmettre le rôle de propriétaire à Zoé';

describe('the rights matrix on the dog page, level by level', () => {
  // One test per row of the matrix (ADR 0050) and per level: what the app offers.
  type Row = {
    action: string;
    /** What each level is offered. */
    offered: Record<Level, boolean>;
    /** Reads whether the action is offered on the screen where it lives. */
    check: (level: Level) => Promise<boolean>;
  };

  const dogAt = (level: Level) => dogWith(levels[level]);

  const rows: Row[] = [
    {
      action: 'Edit the dog’s page and photos',
      offered: { primaryOwner: true, coOwner: true, carer: false },
      check: async (level) => {
        await openDog(dogAt(level));
        return screen.queryByRole('button', { name: t.common.edit }) !== null;
      },
    },
    {
      action: 'Register the dog for walks',
      offered: { primaryOwner: true, coOwner: true, carer: true },
      check: async (level) => {
        const walk = walkDetail();
        mockApi({
          [`GET /api/v1/walks/${walk.id}`]: () => ok(walk),
          'GET /api/v1/me/dogs': () => ok([dogAt(level)]),
        });
        await signIn();
        await renderRouter(APP_DIR, { initialUrl: `/walks/${walk.id}` });
        return (await screen.findByRole('checkbox', { name: /^Biscotte/ })) !== null;
      },
    },
    {
      action: 'Publish souvenirs tagging the dog',
      offered: { primaryOwner: true, coOwner: true, carer: true },
      check: async (level) => {
        await openDog(dogAt(level));
        return screen.queryByRole('button', { name: t.souvenir.addA11y }) !== null;
      },
    },
    {
      action: 'Invite or remove a carer',
      offered: { primaryOwner: true, coOwner: true, carer: false },
      check: async (level) => {
        await openDog(dogAt(level));
        const invite = screen.queryByText(t.dog.addHuman) !== null;
        const remove = ((await menuOf('Victor')) ?? []).includes(t.dog.removeMember);
        // Inviting and removing a carer go together: either both are offered or neither.
        expect(invite).toBe(remove);
        return invite;
      },
    },
    {
      action: 'Invite a co-owner',
      offered: { primaryOwner: true, coOwner: false, carer: false },
      check: async (level) => {
        mockApi({ ...dogRoutes(dogAt(level)) });
        await signIn();
        await renderRouter(APP_DIR, { initialUrl: `/dogs/${testDog.id}` });
        await screen.findByText('Biscotte');
        const add = screen.queryByRole('button', { name: 'Ajouter un humain à Biscotte' });
        if (!add) return false;
        await fireEvent.press(add);
        await screen.findByText(t.dogInvitation.roleTitle);
        return screen.queryByRole('radio', { name: /^Copropriétaire\./ }) !== null;
      },
    },
    {
      action: 'Remove a co-owner',
      offered: { primaryOwner: true, coOwner: false, carer: false },
      check: async (level) => {
        await openDog(dogAt(level));
        return ((await menuOf('Zoé')) ?? []).includes(t.dog.removeMember);
      },
    },
    {
      action: 'Delete the dog',
      offered: { primaryOwner: true, coOwner: false, carer: false },
      check: async (level) => {
        await openDog(dogAt(level));
        return ((await openMenu(dogMenu)) ?? []).includes(t.common.delete);
      },
    },
    {
      action: 'Hand over the primary role',
      offered: { primaryOwner: true, coOwner: false, carer: false },
      check: async (level) => {
        await openDog(dogAt(level));
        return ((await menuOf('Zoé')) ?? []).includes(HAND_OVER_TO_ZOE);
      },
    },
  ];

  describe.each(Object.keys(levels) as Level[])('as %s', (level) => {
    it.each(rows.map((row) => [row.action, row] as const))('%s', async (_action, row) => {
      expect(await row.check(level)).toBe(row.offered[level]);
    });
  });

  it('is the same matrix in the decision function the screens use', () => {
    const decided = (role: Parameters<typeof dogRights>[0]) => dogRights(role);
    expect(decided('PrimaryOwner')).toEqual({
      canEdit: true,
      canRegister: true,
      canTag: true,
      canManageCarers: true,
      canInviteOwner: true,
      canRemoveOwner: true,
      canDelete: true,
      canHandOver: true,
      canRequestCare: true,
    });
    expect(decided('CoOwner')).toEqual({
      canEdit: true,
      canRegister: true,
      canTag: true,
      canManageCarers: true,
      canInviteOwner: false,
      canRemoveOwner: false,
      canDelete: false,
      canHandOver: false,
      canRequestCare: true,
    });
    expect(decided('Carer')).toEqual({
      canEdit: false,
      canRegister: true,
      canTag: true,
      canManageCarers: false,
      canInviteOwner: false,
      canRemoveOwner: false,
      canDelete: false,
      canHandOver: false,
      canRequestCare: false,
    });
    expect(Object.values(decided(null)).some(Boolean)).toBe(false);
  });
});

describe('a co-owner', () => {
  it('sees « Modifier », but no « Supprimer », and leaves instead', async () => {
    await openDog(dogWith(levels.coOwner));
    expect(screen.getByRole('button', { name: t.common.edit })).toBeTruthy();
    expect(await openMenu(dogMenu)).toEqual(['Ne plus m’occuper de Biscotte']);
  });

  it('may remove a carer, but has no menu on the other co-owner nor on the primary owner', async () => {
    await openDog(dogWith(levels.coOwner));
    expect(await menuOf('Victor')).toEqual([t.dog.removeMember]);
    expect(screen.queryByRole('button', { name: 'Actions pour Zoé' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Actions pour Camille' })).toBeNull();
  });

  it('removes a carer after a confirmation that says what changes', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    let dog = dogWith(levels.coOwner);
    const { calls } = await openDog(dog, {
      [`DELETE ${dogPath}/members/${victor.id}`]: () => {
        dog = dogWith(levels.coOwner.filter((m) => m.user.id !== victor.id));
        return noContent();
      },
      [`GET ${dogPath}`]: () => ok(dog),
    });
    expect(await menuOf('Victor')).toEqual([t.dog.removeMember]);
    await fireEvent.press(screen.getByRole('menuitem', { name: t.dog.removeMember }));

    expect(alert).toHaveBeenCalledWith(
      frenchSpaces('Retirer Victor ?'),
      expect.stringMatching(/ne sera plus gardien régulier de Biscotte/),
      expect.any(Array),
    );
    expect(calls.some((call) => call.method === 'DELETE')).toBe(false);

    await pressAlertButton(alert, t.dog.removeMember);
    await waitFor(() =>
      expect(
        calls.some(
          (call) => call.method === 'DELETE' && call.path === `${dogPath}/members/${victor.id}`,
        ),
      ).toBe(true),
    );
    await waitFor(() => expect(screen.queryByText('Victor')).toBeNull());
  });

  it('invites a regular carer only: the sheet offers no « Copropriétaire »', async () => {
    await openDog(dogWith(levels.coOwner));
    await fireEvent.press(screen.getByRole('button', { name: 'Ajouter un humain à Biscotte' }));
    await screen.findByText(t.dogInvitation.roleTitle);
    expect(screen.getByRole('radio', { name: /^Gardien régulier\./ })).toBeTruthy();
    expect(screen.queryByRole('radio', { name: /^Copropriétaire\./ })).toBeNull();
  });

  it('is told in French when the API refuses a removal of a co-owner (dog.not_primary_owner)', async () => {
    jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    // The screen would not offer it: the answer is what a stale screen would get.
    await openDog(dogWith(levels.coOwner), {
      [`DELETE ${dogPath}/members/${victor.id}`]: () =>
        problemResponse(403, 'dog.not_primary_owner'),
    });
    await menuOf('Victor');
    await fireEvent.press(screen.getByRole('menuitem', { name: t.dog.removeMember }));
    await pressAlertButton(Alert.alert as unknown as jest.SpyInstance, t.dog.removeMember);
    expect(await screen.findByText(t.errors['dog.not_primary_owner'])).toBeTruthy();
  });
});

describe('the primary owner', () => {
  it('sees every action: edit, delete, invite, remove a co-owner, hand over', async () => {
    await openDog(dogWith(levels.primaryOwner));
    expect(screen.getByRole('button', { name: t.common.edit })).toBeTruthy();
    expect(screen.getByText(t.dog.addHuman)).toBeTruthy();
    expect(await menuOf('Zoé')).toEqual([HAND_OVER_TO_ZOE, t.dog.removeMember]);
  });

  it('has « Supprimer » and « Ne plus m’occuper de » in the menu of the dog', async () => {
    await openDog(dogWith(levels.primaryOwner));
    expect(await openMenu(dogMenu)).toEqual(['Ne plus m’occuper de Biscotte', t.common.delete]);
  });

  it('has no menu on a carer for the hand-over: the role goes to a co-owner only', async () => {
    await openDog(dogWith(levels.primaryOwner));
    expect(await menuOf('Victor')).toEqual([t.dog.removeMember]);
  });

  it('offers the sheet « Copropriétaire » and « Gardien régulier »', async () => {
    await openDog(dogWith(levels.primaryOwner));
    await fireEvent.press(screen.getByRole('button', { name: 'Ajouter un humain à Biscotte' }));
    await screen.findByText(t.dogInvitation.roleTitle);
    expect(screen.getByRole('radio', { name: /^Copropriétaire\./ })).toBeTruthy();
    expect(screen.getByRole('radio', { name: /^Gardien régulier\./ })).toBeTruthy();
  });

  it('removes a co-owner after a confirmation that says what changes', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    const { calls } = await openDog(dogWith(levels.primaryOwner), {
      [`DELETE ${dogPath}/members/${zoe.id}`]: noContent,
    });
    await menuOf('Zoé');
    await fireEvent.press(screen.getByRole('menuitem', { name: t.dog.removeMember }));

    expect(alert).toHaveBeenCalledWith(
      frenchSpaces('Retirer Zoé ?'),
      expect.stringMatching(/ne sera plus copropriétaire de Biscotte/),
      expect.any(Array),
    );
    await pressAlertButton(alert, t.dog.removeMember);
    await waitFor(() =>
      expect(
        calls.some(
          (call) => call.method === 'DELETE' && call.path === `${dogPath}/members/${zoe.id}`,
        ),
      ).toBe(true),
    );
  });

  it('keeps everyone when the removal is dismissed', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    const { calls } = await openDog(dogWith(levels.primaryOwner));
    await menuOf('Zoé');
    await fireEvent.press(screen.getByRole('menuitem', { name: t.dog.removeMember }));
    await pressAlertButton(alert, t.common.cancel);
    expect(calls.some((call) => call.method === 'DELETE')).toBe(false);
  });

  it('hands the primary role over after a clear confirmation, then becomes a co-owner', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    let dog = dogWith(levels.primaryOwner);
    const { calls } = await openDog(dog, {
      [`GET ${dogPath}`]: () => ok(dog),
      [`POST ${dogPath}/primary-owner`]: () => {
        dog = dogWith([
          dogMember(testUser, 'coOwner'),
          dogMember(zoe, 'primary'),
          dogMember(victor, 'carer'),
        ]);
        return ok(dog);
      },
    });
    await menuOf('Zoé');
    await fireEvent.press(screen.getByRole('menuitem', { name: HAND_OVER_TO_ZOE }));

    // The confirmation says what changes for both of us.
    expect(alert).toHaveBeenCalledWith(
      frenchSpaces('Transmettre le rôle de propriétaire à Zoé ?'),
      expect.stringMatching(
        /Zoé deviendra le propriétaire de Biscotte.*Toi, tu deviendras copropriétaire/,
      ),
      expect.any(Array),
    );
    expect(calls.some((call) => call.method === 'POST')).toBe(false);

    await pressAlertButton(alert, t.dog.handOverAction);
    await waitFor(() =>
      expect(
        calls.some((call) => call.method === 'POST' && call.path === `${dogPath}/primary-owner`),
      ).toBe(true),
    );
    expect(calls.find((call) => call.method === 'POST')!.json).toEqual({ userId: zoe.id });

    // Now a co-owner: no more « Supprimer », and the pills changed.
    // The « … » menu of the dog no longer offers « Supprimer » (it is « Ne plus m’occuper de »).
    expect(await screen.findByLabelText('Toi, Copropriétaire')).toBeTruthy();
    expect(screen.getByLabelText('Zoé, Propriétaire')).toBeTruthy();
    expect(await openMenu(dogMenu)).toEqual(['Ne plus m’occuper de Biscotte']);
  });

  it('explains dog.target_not_owner when the target is no longer a co-owner', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    await openDog(dogWith(levels.primaryOwner), {
      [`POST ${dogPath}/primary-owner`]: () => problemResponse(409, 'dog.target_not_owner'),
    });
    await menuOf('Zoé');
    await fireEvent.press(screen.getByRole('menuitem', { name: HAND_OVER_TO_ZOE }));
    await pressAlertButton(alert, t.dog.handOverAction);
    expect(await screen.findByText(t.errors['dog.target_not_owner'])).toBeTruthy();
  });

  it('explains dog.cannot_remove_primary and dog.member_not_found', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    let code = 'dog.member_not_found';
    await openDog(dogWith(levels.primaryOwner), {
      [`DELETE ${dogPath}/members/${zoe.id}`]: () =>
        problemResponse(code === 'dog.member_not_found' ? 404 : 409, code),
    });
    await menuOf('Zoé');
    await fireEvent.press(screen.getByRole('menuitem', { name: t.dog.removeMember }));
    await pressAlertButton(alert, t.dog.removeMember);
    expect(await screen.findByText(t.errors['dog.member_not_found'])).toBeTruthy();

    code = 'dog.cannot_remove_primary';
    await menuOf('Zoé');
    await fireEvent.press(screen.getByRole('menuitem', { name: t.dog.removeMember }));
    await pressAlertButton(alert, t.dog.removeMember);
    expect(await screen.findByText(t.errors['dog.cannot_remove_primary'])).toBeTruthy();
  });

  it('leaves with co-owners: the confirmation says the role passes to the oldest co-owner', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    await openDog(dogWith(levels.primaryOwner));
    await chooseFromMenu(dogMenu, 'Ne plus m’occuper de Biscotte');
    expect(alert).toHaveBeenCalledWith(
      frenchSpaces('Ne plus t’occuper de Biscotte ?'),
      'Biscotte restera avec Zoé. Le rôle de propriétaire passera au copropriétaire le plus ancien, qui sera prévenu. Tu ne pourras plus modifier Biscotte ni l’inscrire.',
      expect.any(Array),
    );
  });

  it('deletes the dog even when co-owners remain, after the usual confirmation', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    const { calls } = await openDog(dogWith(levels.primaryOwner), {
      [`DELETE ${dogPath}`]: noContent,
      'GET /api/v1/me/dogs': () => ok([]),
    });
    await chooseFromMenu(dogMenu, t.common.delete);
    await pressAlertButton(alert, t.common.delete);
    await waitFor(() =>
      expect(calls.some((call) => call.method === 'DELETE' && call.path === dogPath)).toBe(true),
    );
  });
});
