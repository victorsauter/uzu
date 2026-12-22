import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Stack } from 'expo-router';
import { act, fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';
import { useState, type ReactElement } from 'react';
import { BackHandler, Text } from 'react-native';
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
  jest.restoreAllMocks();
});

/** A trigger of its own: the sheet knows nothing of the screen or button that opens it. */
function Harness({ onClose, activeTab }: { onClose: () => void; activeTab?: string }) {
  const [visible, setVisible] = useState(false);
  return (
    <>
      <Text onPress={() => setVisible(true)}>open the sheet</Text>
      <CreateMenu
        visible={visible}
        activeTab={activeTab}
        onClose={() => {
          setVisible(false);
          onClose();
        }}
      />
    </>
  );
}

async function renderSheet(onClose: () => void = () => {}, activeTab?: string) {
  await sessionStore.set(authResponse());
  return renderRouter(
    {
      // A stack, so the sheet's screen stays mounted under the screen a choice opens.
      _layout: () => <Stack screenOptions={{ headerShown: false }} />,
      index: function Home(): ReactElement {
        return (
          <QueryClientProvider client={client}>
            <SessionProvider>
              <ThemeProvider scheme="light">
                <SafeAreaProvider initialMetrics={metrics}>
                  <Harness onClose={onClose} activeTab={activeTab} />
                </SafeAreaProvider>
              </ThemeProvider>
            </SessionProvider>
          </QueryClientProvider>
        );
      },
      'walks/new': () => <Text>walk form</Text>,
      'care-requests/new': () => <Text>care request form</Text>,
      'souvenirs/new': () => <Text>souvenir form</Text>,
      'dogs/new': () => <Text>dog form</Text>,
      'organizations/new': () => <Text>organization form</Text>,
    },
    { initialUrl: '/' },
  );
}

const ownDog = { ...testDog };
const coOwned = dogWith([dogMember(otherUser, 'primary'), dogMember(testUser, 'coOwner')]);
const lookedAfter = dogWith([dogMember(otherUser, 'primary'), dogMember(testUser, 'carer')]);

async function openSheet() {
  await fireEvent.press(screen.getByText('open the sheet'));
  expect(await screen.findByTestId('create-sheet')).toBeTruthy();
}
/** Labels of the action rows, in the order shown. */
const rows = () =>
  screen
    .getAllByRole('button')
    .filter((row) => String(row.props.testID ?? '').startsWith('create-'))
    .map((row) => row.props.accessibilityLabel as string);

describe('CreateMenu (the « Créer » sheet)', () => {
  it('shows nothing until it is made visible', async () => {
    mockApi({ 'GET /api/v1/me/dogs': () => ok([ownDog]) });
    await renderSheet();
    expect(screen.queryByTestId('create-sheet')).toBeNull();
  });

  it('mounts no sheet nor backdrop until it first opens, and an open one closes on a backdrop tap', async () => {
    // On Android a sheet mounted closed with the tabs missed the container's later growth: it kept
    // peeking under the tab bar with a full-screen backdrop that swallowed every tap.
    const { __mountedSheets } = jest.requireMock<{
      __mountedSheets: () => {
        index?: number;
        backdropComponent?: (props: object) => ReactElement<{ pressBehavior?: unknown }>;
        onClose?: () => void;
      }[];
    }>('@gorhom/bottom-sheet');
    const onClose = jest.fn();
    mockApi({ 'GET /api/v1/me/dogs': () => ok([ownDog]) });
    await renderSheet(onClose);
    await act(async () => {});
    expect(__mountedSheets()).toHaveLength(0);

    await openSheet();
    expect(__mountedSheets()).toHaveLength(1);
    const sheet = __mountedSheets()[0]!;
    expect(sheet.index).toBe(0);
    expect(sheet.backdropComponent?.({}).props.pressBehavior).toBe('close');

    // The backdrop's « close » ends in the sheet's `onClose`.
    await act(async () => sheet.onClose?.());
    expect(onClose).toHaveBeenCalled();
    await waitFor(() => expect(screen.queryByTestId('create-sheet')).toBeNull());
  });

  it('is titled « Créer » and lists the five actions, each with its one-line description', async () => {
    mockApi({ 'GET /api/v1/me/dogs': () => ok([ownDog]) });
    await renderSheet();
    await act(async () => {});
    await openSheet();

    await waitFor(() =>
      expect(rows()).toEqual([
        t.create.walk,
        t.create.care,
        t.create.souvenir,
        t.create.dog,
        t.create.organization,
      ]),
    );
    expect(t.create).toMatchObject({
      title: 'Créer',
      walk: 'Proposer une balade',
      walkSubtitle: 'Date, lieu, chiens bienvenus',
      care: 'Demander une garde',
      careSubtitle: 'Promenade, journée ou nuit',
      souvenir: 'Publier un souvenir',
      souvenirSubtitle: 'Photos et quelques mots',
      dog: 'Ajouter un chien',
      dogSubtitle: 'Sa fiche et ses photos',
      organization: 'Créer une organisation',
      organizationSubtitle: 'Pension, éducateur, club…',
    });
    expect(screen.getByRole('header', { name: t.create.title })).toBeTruthy();
    for (const subtitle of [
      t.create.walkSubtitle,
      t.create.careSubtitle,
      t.create.souvenirSubtitle,
      t.create.dogSubtitle,
      t.create.organizationSubtitle,
    ]) {
      expect(screen.getByText(subtitle)).toBeTruthy();
    }
  });

  it.each([
    ['walk', t.create.walk, '/walks/new'],
    ['care', t.create.care, '/care-requests/new'],
    ['souvenir', t.create.souvenir, '/souvenirs/new'],
    ['dog', t.create.dog, '/dogs/new'],
    ['organization', t.create.organization, '/organizations/new'],
  ])('closes, then goes to the %s screen from « %s »', async (_id, label, pathname) => {
    const onClose = jest.fn();
    mockApi({ 'GET /api/v1/me/dogs': () => ok([ownDog]) });
    await renderSheet(onClose);
    await act(async () => {});
    await openSheet();

    await fireEvent.press(await screen.findByRole('button', { name: label }));

    await waitFor(() => expect(screen).toHavePathname(pathname));
    expect(onClose).toHaveBeenCalled();
    await waitFor(() => expect(screen.queryByTestId('create-sheet')).toBeNull());
  });

  it('also offers the care request to a co-owner', async () => {
    mockApi({ 'GET /api/v1/me/dogs': () => ok([coOwned]) });
    await renderSheet();
    await act(async () => {});
    await openSheet();
    await waitFor(() => expect(rows()).toContain(t.create.care));
  });

  it.each([
    ['no dog', []],
    ['only a dog they look after', [lookedAfter]],
  ])(
    'hides the care request from someone with %s, the sheet still opening',
    async (_name, dogs) => {
      mockApi({ 'GET /api/v1/me/dogs': () => ok(dogs) });
      await renderSheet();
      await act(async () => {});
      await openSheet();

      expect(rows()).toEqual([
        t.create.walk,
        t.create.souvenir,
        t.create.dog,
        t.create.organization,
      ]);
      expect(screen.queryByRole('button', { name: t.create.care })).toBeNull();
    },
  );

  it('hides the care request while the dogs could not be loaded', async () => {
    mockApi({ 'GET /api/v1/me/dogs': () => problemResponse(500, 'server_error') });
    await renderSheet();
    await act(async () => {});
    await openSheet();
    expect(rows()).not.toContain(t.create.care);
  });

  it.each([
    ['index', t.create.walk],
    ['feed', t.create.souvenir],
    ['profile', t.create.dog],
    ['inbox', t.create.walk],
  ])('puts the action of the tab « %s » first: « %s »', async (tab, first) => {
    mockApi({ 'GET /api/v1/me/dogs': () => ok([ownDog]) });
    await renderSheet(() => {}, tab);
    await act(async () => {});
    await openSheet();
    await waitFor(() => expect(rows()).toHaveLength(5));
    expect(rows()[0]).toBe(first);
  });

  it('closes on the Android back button, going nowhere', async () => {
    const onClose = jest.fn();
    mockApi({ 'GET /api/v1/me/dogs': () => ok([ownDog]) });
    const listen = jest.spyOn(BackHandler, 'addEventListener');
    await renderSheet(onClose);
    await openSheet();

    const handler = listen.mock.calls.filter(([event]) => event === 'hardwareBackPress').at(-1)![1];
    await act(async () => {
      expect((handler as () => boolean)()).toBe(true);
    });
    await waitFor(() => expect(screen.queryByTestId('create-sheet')).toBeNull());
    expect(onClose).toHaveBeenCalled();
    expect(screen).toHavePathname('/');
  });
});
