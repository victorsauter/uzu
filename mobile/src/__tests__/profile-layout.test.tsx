import { act, fireEvent, renderRouter, screen, within } from 'expo-router/testing-library';
import { StyleSheet } from 'react-native';

import { sessionStore } from '@/auth/sessionStore';
import { format, t } from '@/strings';
import { lightTheme } from '@/theme';
import { authResponse, otherUser, publicUser, testDog, testUser } from '@/test/fixtures';
import { mockApi, ok } from '@/test/mockApi';

const APP_DIR = './src/app';

afterEach(async () => {
  await act(() => sessionStore.clear());
});

const flat = (node: { props: { style?: unknown } }) =>
  StyleSheet.flatten(node.props.style as never) as Record<string, unknown>;
/** The style of a pressable, which is a function of its state. */
const pressedStyle = (node: { props: { style?: unknown } }) => {
  const style = node.props.style;
  return StyleSheet.flatten(
    (typeof style === 'function' ? style({ pressed: false }) : style) as never,
  ) as Record<string, unknown>;
};

describe('my profile (charter 6.4)', () => {
  const routes = (dogs: unknown[] = [testDog]) => ({
    'GET /api/v1/me/organizations': () => ok([]),
    'GET /api/v1/me': () => ok(testUser),
    'GET /api/v1/me/dogs': () => ok(dogs),
  });
  async function openMine(extra: Record<string, () => Response> = {}, dogs?: unknown[]) {
    mockApi({ ...routes(dogs), ...extra });
    await sessionStore.set(authResponse());
    await renderRouter(APP_DIR, { initialUrl: '/profile' });
  }

  it('has the Agenda button at the top right, no cover, and « Mes chiens » as the one coat block', async () => {
    await openMine();

    expect(await screen.findByTestId('agenda-button')).toBeTruthy();
    await screen.findByText('Biscotte');
    expect(screen.queryByLabelText(/couverture/i)).toBeNull();
    // One coat block per screen (charter 2.3): the sand one, with the dog cards and the add button.
    const block = await screen.findByTestId('coat-block-sand');
    expect(screen.getAllByTestId(/^coat-block-/)).toHaveLength(1);
    expect(within(block).getByText(t.profile.myDogs)).toBeTruthy();
    expect(within(block).getByText('Biscotte')).toBeTruthy();
    expect(within(block).getByRole('button', { name: t.dog.add })).toBeTruthy();
  });

  it('keeps the add button inside the block for a member without a dog', async () => {
    await openMine({}, []);

    await screen.findByText(t.dog.myDogsEmptyTitle);
    const block = screen.getByTestId('coat-block-sand');
    expect(within(block).getByText(t.dog.myDogsEmptyTitle)).toBeTruthy();
    expect(within(block).getByRole('button', { name: t.dog.add })).toBeTruthy();
  });

  it('lists the activity and the settings as grouped rows under their section headers', async () => {
    await openMine({
      [`GET /api/v1/users/${testUser.id}`]: () =>
        ok(publicUser({ id: testUser.id, stats: { walksDone: 5, walkBuddies: 2 } })),
    });

    expect(await screen.findByText(t.profile.activityWalks)).toBeTruthy();
    const headers = screen.getAllByRole('header').map((node) => String(node.props.children));
    for (const title of [
      t.profile.activityTitle,
      t.organization.mine,
      t.settings.title,
      t.profile.accountTitle,
    ]) {
      expect(headers).toContain(title);
    }
    expect(screen.getByRole('button', { name: new RegExp(t.friends.entry) })).toBeTruthy();
  });

  it('offers « Supprimer mon compte » as plain red text, not a filled button, after « Se déconnecter »', async () => {
    await openMine();

    const row = await screen.findByRole('button', { name: t.settings.deleteAccount });
    const label = within(row).getByText(t.settings.deleteAccount);
    expect(flat(label).color).toBe(lightTheme.colors.danger);
    expect(pressedStyle(row).backgroundColor).toBeUndefined();
    expect(screen.getByRole('button', { name: t.auth.signOut })).toBeTruthy();
  });

  it('has no primary button: « Modifier mon profil » is tonal', async () => {
    await openMine();

    const edit = await screen.findByRole('button', { name: t.profile.editButton });
    expect(pressedStyle(edit).backgroundColor).toBe(lightTheme.colors.primarySoft);
  });
});

describe('another member’s profile (charter 6.4, 5.1)', () => {
  const userPath = `/api/v1/users/${otherUser.id}`;
  async function openOther(profile = publicUser()) {
    mockApi({
      [`GET ${userPath}`]: () => ok(profile),
      'GET /api/v1/me/blocks': () => ok([]),
      'GET /api/v1/me/dogs': () => ok([]),
    });
    await sessionStore.set(authResponse());
    await renderRouter(APP_DIR, { initialUrl: `/users/${otherUser.id}` });
  }

  it('has the same header without the Agenda button, and no cover', async () => {
    await openOther();

    expect(await screen.findByText(otherUser.displayName)).toBeTruthy();
    expect(screen.queryByTestId('agenda-button')).toBeNull();
    expect(screen.queryByLabelText(/couverture/i)).toBeNull();
    expect(screen.queryByTestId(/^coat-block-/)).toBeNull();
  });

  it('keeps « Signaler » and « Bloquer » in the « … » menu, not in the content', async () => {
    await openOther();

    const menu = await screen.findByRole('button', {
      name: format(t.profile.actionsA11y, { name: otherUser.displayName }),
    });
    expect(screen.queryByRole('button', { name: t.report.action })).toBeNull();
    expect(screen.queryByRole('button', { name: t.block.action })).toBeNull();

    await fireEvent.press(menu);
    expect(await screen.findByRole('menuitem', { name: t.report.action })).toBeTruthy();
    expect(screen.getByRole('menuitem', { name: t.block.action })).toBeTruthy();
  });

  it('has at most one primary button: the friend action', async () => {
    await openOther(publicUser({ friendshipState: 'None', canMessage: true }));

    const add = await screen.findByRole('button', {
      name: format(t.friends.addA11y, { name: otherUser.displayName }),
    });
    expect(pressedStyle(add).backgroundColor).toBe(lightTheme.colors.primary);
    // « Écrire » is the tonal one.
    const write = screen.getByRole('button', {
      name: format(t.conversation.writeA11y, { name: otherUser.displayName }),
    });
    expect(pressedStyle(write).backgroundColor).toBe(lightTheme.colors.primarySoft);
  });
});
