import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Stack } from 'expo-router';
import { act, fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';
import { useState, type ReactElement } from 'react';
import { Text } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { SessionProvider } from '@/auth';
import { sessionStore } from '@/auth/sessionStore';
import { t } from '@/strings';
import { ThemeProvider } from '@/theme';
import { authResponse, dogMember, dogWith, otherUser, testDog, testUser } from '@/test/fixtures';
import { mockApi, ok, problemResponse } from '@/test/mockApi';

import { CreateMenu } from '..';

const metrics = {
  frame: { x: 0, y: 0, width: 400, height: 800 },
  insets: { top: 0, left: 0, right: 0, bottom: 0 },
};

let client: QueryClient;
beforeEach(() => {
  client = new QueryClient();
});
afterEach(async () => {
  client.clear();
  await act(() => sessionStore.clear());
});

/** A trigger of its own: the menu knows nothing of the screen or button that opens it. */
function Harness({ onClose }: { onClose: () => void }) {
  const [visible, setVisible] = useState(false);
  return (
    <>
      <Text onPress={() => setVisible(true)}>open the menu</Text>
      <CreateMenu
        visible={visible}
        onClose={() => {
          setVisible(false);
          onClose();
        }}
      />
    </>
  );
}

async function renderMenu(onClose: () => void = () => {}) {
  await sessionStore.set(authResponse());
  return renderRouter(
    {
      // A stack, so the menu's screen stays mounted under the screen a choice opens.
      _layout: () => <Stack screenOptions={{ headerShown: false }} />,
      index: function Home(): ReactElement {
        return (
          <QueryClientProvider client={client}>
            <SessionProvider>
              <ThemeProvider scheme="light">
                <SafeAreaProvider initialMetrics={metrics}>
                  <Harness onClose={onClose} />
                </SafeAreaProvider>
              </ThemeProvider>
            </SessionProvider>
          </QueryClientProvider>
        );
      },
      'walks/new': () => <Text>walk form</Text>,
      'care-requests/new': () => <Text>care request form</Text>,
      'souvenirs/new': () => <Text>souvenir form</Text>,
    },
    { initialUrl: '/' },
  );
}

const ownDog = { ...testDog };
const coOwned = dogWith([dogMember(otherUser, 'primary'), dogMember(testUser, 'coOwner')]);
const lookedAfter = dogWith([dogMember(otherUser, 'primary'), dogMember(testUser, 'carer')]);

async function openMenu() {
  await fireEvent.press(screen.getByText('open the menu'));
  expect(await screen.findByTestId('menu')).toBeTruthy();
}
const labels = () =>
  screen.getAllByRole('menuitem').map((item) => item.props.accessibilityLabel as string);

describe('CreateMenu', () => {
  it('shows nothing until it is made visible', async () => {
    mockApi({ 'GET /api/v1/me/dogs': () => ok([ownDog]) });
    await renderMenu();
    expect(screen.queryByTestId('menu')).toBeNull();
  });

  it('offers a walk, a care request and a souvenir to the owner of a dog, named « Créer »', async () => {
    mockApi({ 'GET /api/v1/me/dogs': () => ok([ownDog]) });
    await renderMenu();
    // The care item waits for the dogs: let them arrive before opening.
    await act(async () => {});
    await openMenu();

    await waitFor(() =>
      expect(labels()).toEqual([t.create.walk, t.create.care, t.create.souvenir]),
    );
    expect(t.create).toMatchObject({
      title: 'Créer',
      walk: 'Proposer une balade',
      care: 'Demander une garde',
      souvenir: 'Publier un souvenir',
    });
    expect(screen.getByLabelText(t.create.title).props.accessibilityRole).toBe('menu');
    // Each item has its icon (SF symbols here): paw, raised hand, photo.
    const tree = JSON.stringify(screen.toJSON());
    for (const symbol of ['pawprint', 'hand.raised.fill', 'photo']) expect(tree).toContain(symbol);
  });

  it.each([
    ['walk', 'Proposer une balade', '/walks/new'],
    ['care', 'Demander une garde', '/care-requests/new'],
    ['souvenir', 'Publier un souvenir', '/souvenirs/new'],
  ])('goes to the %s screen from « %s »', async (_id, label, pathname) => {
    const onClose = jest.fn();
    mockApi({ 'GET /api/v1/me/dogs': () => ok([ownDog]) });
    await renderMenu(onClose);
    await act(async () => {});
    await openMenu();

    await fireEvent.press(await screen.findByRole('menuitem', { name: label }));
    await waitFor(() => expect(screen).toHavePathname(pathname));
    // The menu closes itself and tells its owner.
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
  });

  it('also offers the care request to a co-owner', async () => {
    mockApi({ 'GET /api/v1/me/dogs': () => ok([coOwned]) });
    await renderMenu();
    await act(async () => {});
    await openMenu();
    await waitFor(() => expect(labels()).toContain(t.create.care));
  });

  it.each([
    ['no dog', []],
    ['only a dog they look after', [lookedAfter]],
  ])('hides the care request from someone with %s, the menu still opening', async (_name, dogs) => {
    mockApi({ 'GET /api/v1/me/dogs': () => ok(dogs) });
    await renderMenu();
    await act(async () => {});
    await openMenu();

    expect(labels()).toEqual([t.create.walk, t.create.souvenir]);
    expect(screen.queryByRole('menuitem', { name: t.create.care })).toBeNull();
  });

  it('hides the care request while the dogs are unknown or could not be loaded', async () => {
    mockApi({ 'GET /api/v1/me/dogs': () => problemResponse(500, 'server_error') });
    await renderMenu();
    await act(async () => {});
    await openMenu();
    expect(labels()).toEqual([t.create.walk, t.create.souvenir]);
  });

  it('closes on a touch outside, going nowhere', async () => {
    const onClose = jest.fn();
    mockApi({ 'GET /api/v1/me/dogs': () => ok([ownDog]) });
    await renderMenu(onClose);
    await openMenu();

    await fireEvent.press(screen.getByTestId('menu-backdrop', { includeHiddenElements: true }));
    await waitFor(() => expect(screen.queryByTestId('menu')).toBeNull());
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(screen).toHavePathname('/');
  });
});
