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
  const myFigures = {
    [`GET /api/v1/users/${testUser.id}`]: () =>
      ok(
        publicUser({
          id: testUser.id,
          stats: { walksDone: 5, walkBuddies: 12 },
          friendCount: 8,
        }),
      ),
  };
  const glyph = (name: string) =>
    screen.getByTestId(`glyph-${name}`, { includeHiddenElements: true });

  it('opens on a row of 44 with the mascot at the left and the Agenda disc at the right, above the header', async () => {
    await openMine();

    const agenda = await screen.findByTestId('agenda-button');
    const row = screen.getByTestId('profile-top-row');
    expect(flat(row)).toMatchObject({
      flexDirection: 'row',
      justifyContent: 'space-between',
      height: 44,
    });
    expect(within(row).getByTestId('mascot-neutral', { includeHiddenElements: true })).toBeTruthy();
    expect(within(row).getByTestId('agenda-button')).toBe(agenda);
    // The title is the name alone, not « Bonjour … ! », and the Agenda is not on its line.
    expect(await screen.findByText(testUser.displayName)).toBeTruthy();
    expect(screen.queryByText(/Bonjour/)).toBeNull();
    expect(screen.queryByTestId('profile-header-action')).toBeNull();
    // A flat soft disc: the tonal Agenda (`primarySoft`), not the glass one.
    expect(flat(screen.getByTestId('agenda-button-face').children[0] as never)).toMatchObject({
      backgroundColor: lightTheme.colors.primarySoft,
    });
  });

  it('has « Modifier mon profil » with its pencil, and « Mes chiens » as the one coat block', async () => {
    await openMine();

    await screen.findByText('Biscotte');
    expect(screen.queryByLabelText(/couverture/i)).toBeNull();
    const edit = screen.getByRole('button', { name: t.profile.editButton });
    expect(
      within(edit).getByTestId('glyph-editPencil', { includeHiddenElements: true }),
    ).toBeTruthy();
    // One coat block per screen (charter 2.3): the sand one, with the dog tiles.
    const block = await screen.findByTestId('coat-block-sand');
    expect(screen.getAllByTestId(/^coat-block-/)).toHaveLength(1);
    expect(within(block).getByText(t.profile.myDogs)).toBeTruthy();
    expect(within(block).getByText('Biscotte')).toBeTruthy();
  });

  it('puts « + Ajouter un chien » as a link in the block header, not as a button at its foot', async () => {
    await openMine();

    await screen.findByText('Biscotte');
    const block = screen.getByTestId('coat-block-sand');
    const link = within(block).getByRole('button', { name: t.dog.add });
    const title = within(block).getByText(t.profile.myDogs);
    // The link and the title share the header row; the tiles come after it.
    expect(link.parent).toBe(title.parent);
    expect(
      within(block).getByTestId('glyph-plusStrong', { includeHiddenElements: true }),
    ).toBeTruthy();
    await fireEvent.press(link);
    expect(await screen.findByText(t.dog.name)).toBeTruthy();
    expect(screen).toHavePathname('/dogs/new');
  });

  it('keeps the link in the block for a member without a dog', async () => {
    await openMine({}, []);

    await screen.findByText(t.dog.myDogsEmptyTitle);
    const block = screen.getByTestId('coat-block-sand');
    expect(within(block).getByText(t.dog.myDogsEmptyTitle)).toBeTruthy();
    expect(within(block).getByRole('button', { name: t.dog.add })).toBeTruthy();
  });

  it('draws the dogs in a grid of two columns of tiles, an odd one beside an empty cell', async () => {
    const dogs = ['Filou', 'Praline', 'Oslo'].map((name, index) => ({
      ...testDog,
      id: `grid-${index}`,
      name,
    }));
    await openMine({}, dogs);

    await screen.findByText('Filou');
    const rows = screen.getByTestId('dog-grid').children as unknown as {
      props: { style?: unknown };
      children: unknown[];
    }[];
    expect(rows).toHaveLength(2);
    // Two cells on each row: the third dog and a spacer share the second one.
    expect(rows[0]!.children).toHaveLength(2);
    expect(rows[1]!.children).toHaveLength(2);
    expect(flat(rows[0]!)).toMatchObject({ flexDirection: 'row', gap: 12 });
    for (const dog of dogs) {
      expect(screen.getByRole('button', { name: new RegExp(`^${dog.name}, `) })).toBeTruthy();
    }
  });

  it('opens a dog from its tile', async () => {
    await openMine({ [`GET /api/v1/dogs/${testDog.id}`]: () => ok(testDog) });

    await fireEvent.press(await screen.findByRole('button', { name: /^Biscotte, / }));
    expect(screen).toHavePathname(`/dogs/${testDog.id}`);
  });

  it('lists « Mon activité » as icon rows: figures, friends, photos, souvenirs, carer', async () => {
    await openMine(myFigures);

    expect(await screen.findByText(t.profile.activityWalks)).toBeTruthy();
    // The figures are the answer of their row; « Mes amis » says how many, with a chevron.
    expect(screen.getByText('5')).toBeTruthy();
    expect(screen.getByText('12')).toBeTruthy();
    expect(await screen.findByText('8 amis')).toBeTruthy();
    for (const name of [
      'rowRoute',
      'rowPaw',
      'rowFriends',
      'rowPhotos',
      'rowSouvenirs',
      'rowCarer',
    ]) {
      expect(glyph(name)).toBeTruthy();
    }
    for (const title of [
      t.friends.entry,
      t.souvenir.galleryTitle,
      t.souvenir.sectionTitle,
      t.profile.carerEntry,
    ]) {
      expect(screen.getByRole('button', { name: new RegExp(title) })).toBeTruthy();
    }
    // The rows that only inform are not buttons.
    expect(screen.queryByRole('button', { name: new RegExp(t.profile.activityWalks) })).toBeNull();
  });

  it('has no photo grid and no souvenir list on the tab: both are rows to my public profile', async () => {
    await openMine(myFigures);

    await screen.findByText(t.profile.activityWalks);
    expect(screen.queryByTestId('gallery-thumbnail')).toBeNull();
    expect(screen.queryByText(t.souvenir.emptyMine)).toBeNull();
    const headers = screen.getAllByRole('header').map((node) => String(node.props.children));
    expect(headers).not.toContain(t.souvenir.galleryTitle);
    expect(headers).not.toContain(t.souvenir.sectionTitle);
  });

  it.each([t.souvenir.galleryTitle, t.souvenir.sectionTitle])(
    'opens my public profile from the « %s » row',
    async (title) => {
      await openMine({
        ...myFigures,
        [`GET /api/v1/users/${testUser.id}/souvenirs`]: () => ok({ items: [], next: null }),
        [`GET /api/v1/users/${testUser.id}/photos`]: () => ok({ items: [], next: null }),
      });

      await fireEvent.press(await screen.findByRole('button', { name: title }));
      expect(screen).toHavePathname(`/users/${testUser.id}`);
    },
  );

  it('keeps « Mes organisations » between « Mon activité » and « Réglages », with its two icon rows', async () => {
    await openMine();

    expect(await screen.findByText(t.organization.mineEmpty)).toBeTruthy();
    const headers = screen.getAllByRole('header').map((node) => String(node.props.children));
    expect(headers.indexOf(t.profile.activityTitle)).toBeLessThan(
      headers.indexOf(t.organization.mine),
    );
    expect(headers.indexOf(t.organization.mine)).toBeLessThan(headers.indexOf(t.settings.title));
    expect(glyph('rowSearch')).toBeTruthy();
    expect(glyph('rowPlus')).toBeTruthy();

    await fireEvent.press(screen.getByRole('button', { name: t.organization.find }));
    expect(screen).toHavePathname('/organizations');
  });

  it('opens « Créer une organisation » from its row', async () => {
    await openMine();

    await fireEvent.press(await screen.findByRole('button', { name: t.organization.create }));
    expect(screen).toHavePathname('/organizations/new');
  });

  it('shows my commune as the value of « Ma zone », which opens the area screen', async () => {
    await openMine({
      'GET /api/v1/me': () =>
        ok({
          ...testUser,
          homeArea: { label: 'Altkirch', latitude: 47.5, longitude: 7.1, radiusMeters: 1414 },
        }),
    });

    const row = await screen.findByRole('button', { name: new RegExp(t.homeArea.entry) });
    expect(within(row).getByText('Altkirch')).toBeTruthy();
    await fireEvent.press(row);
    expect(screen).toHavePathname('/home-area');
  });

  it('lists the activity and the settings as grouped rows under their section headers', async () => {
    await openMine(myFigures);

    expect(await screen.findByText(t.profile.activityWalks)).toBeTruthy();
    const headers = screen.getAllByRole('header').map((node) => String(node.props.children));
    for (const title of [t.profile.activityTitle, t.organization.mine, t.settings.title]) {
      expect(headers).toContain(title);
    }
    expect(screen.getByRole('button', { name: new RegExp(t.friends.entry) })).toBeTruthy();
  });

  it('has one account group without a title: « Se déconnecter » then « Supprimer mon compte »', async () => {
    await openMine();

    const signOut = await screen.findByRole('button', { name: t.auth.signOut });
    const row = screen.getByRole('button', { name: t.settings.deleteAccount });
    const headers = screen.getAllByRole('header').map((node) => String(node.props.children));
    expect(headers).not.toContain('Compte');
    // The same group (one card): the two rows share their parent.
    expect(signOut.parent).toBe(row.parent);
  });

  it('offers « Supprimer mon compte » as plain red text with a chevron, not a filled button', async () => {
    await openMine();

    const row = await screen.findByRole('button', { name: t.settings.deleteAccount });
    const label = within(row).getByText(t.settings.deleteAccount);
    expect(flat(label).color).toBe(lightTheme.colors.danger);
    expect(pressedStyle(row).backgroundColor).toBeUndefined();
    await fireEvent.press(row);
    expect(screen).toHavePathname('/delete-account');
  });

  it('has no primary button: « Modifier mon profil » is tonal', async () => {
    await openMine();

    const edit = await screen.findByRole('button', { name: t.profile.editButton });
    expect(pressedStyle(edit).backgroundColor).toBe(lightTheme.colors.primarySoft);
  });

  it('puts the interests in quiet 28 high tags of 13 / 600', async () => {
    await openMine({ 'GET /api/v1/me': () => ok({ ...testUser, interestTags: ['Nature'] }) });

    const tag = await screen.findByText('Nature');
    expect(flat(tag)).toMatchObject({ fontSize: 13, fontWeight: '600' });
    expect(flat(tag.parent!)).toMatchObject({
      minHeight: 28,
      backgroundColor: lightTheme.colors.surfaceMuted,
    });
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
