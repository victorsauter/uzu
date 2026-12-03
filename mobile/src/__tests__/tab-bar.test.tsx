import { StyleSheet } from 'react-native';
import { act, fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';

import { sessionStore } from '@/auth/sessionStore';
import { CREATE_BUTTON_SIZE } from '@/components/CentreTabBar';
import { plural, t } from '@/strings';
import { authResponse, carerProfile, testDog, testUser } from '@/test/fixtures';
import { mockApi, ok, type MockHandler } from '@/test/mockApi';

const APP_DIR = './src/app';

afterEach(async () => {
  await act(() => sessionStore.clear());
});

function routes(extra: Record<string, MockHandler> = {}): Record<string, MockHandler> {
  return {
    'GET /api/v1/me': () => ok(testUser),
    'GET /api/v1/me/dogs': () => ok([testDog]),
    'GET /api/v1/me/carer-profile': () => ok(carerProfile()),
    'GET /api/v1/me/organizations': () => ok([]),
    'GET /api/v1/me/walks': () => ok([]),
    'GET /api/v1/me/cares': () => ok([]),
    'GET /api/v1/me/care-requests': () => ok([]),
    'GET /api/v1/walks': () => ok([]),
    'GET /api/v1/feed': () => ok({ items: [], next: null }),
    'GET /api/v1/me/conversations': () => ok({ items: [], next: null }),
    'GET /api/v1/me/conversations/unread-count': () =>
      ok({ total: 0, walks: 0, direct: 0, care: 0 }),
    'GET /api/v1/me/friend-requests': () => ok({ items: [], next: null }),
    ...extra,
  };
}

async function openAt(url: string, extra: Record<string, MockHandler> = {}) {
  const mocked = mockApi(routes(extra));
  await sessionStore.set(authResponse());
  await renderRouter(APP_DIR, { initialUrl: url });
  return mocked;
}

const plus = () => screen.findByTestId('create-tab-button');
const rows = () =>
  screen
    .getAllByRole('button')
    .filter(
      (row) =>
        String(row.props.testID ?? '').startsWith('create-') &&
        !row.props.testID.includes('tab-button') &&
        row.props.testID !== 'create-sheet',
    )
    .map((row) => row.props.accessibilityLabel as string);

describe('the tab bar', () => {
  it('has Carte, Fil, Discussions and Profil, in that order, and the centre « + » (no Agenda tab)', async () => {
    await openAt('/', {
      'GET /api/v1/me/conversations/unread-count': () =>
        ok({ total: 4, walks: 2, direct: 2, care: 0 }),
    });
    await screen.findByLabelText(t.discover.mapLabel);
    const unread = plural(t.tabs.inboxUnreadA11y, 4);
    await screen.findByLabelText(unread);

    const tabs = screen
      .getAllByRole('button')
      .map((element) => String(element.props.accessibilityLabel ?? ''))
      .filter((label) => / of 4$/.test(label) || label === unread);
    expect(tabs.map((label) => label.split(',')[0])).toEqual([
      t.tabs.discover,
      t.tabs.feed,
      t.tabs.inbox,
      t.tabs.profile,
    ]);
    // The unread badge and its label are kept on Discussions.
    expect(tabs[2]).toBe(unread);
    expect(screen.getByText('4')).toBeTruthy();
    expect(screen.queryByText(t.tabs.agenda)).toBeNull();

    // « + » is a button named « Créer », without a text label, and big enough to touch.
    const button = await plus();
    expect(button).toHaveAccessibleName(t.create.title);
    expect(button.props.accessibilityRole).toBe('button');
    const style = StyleSheet.flatten(button.props.style);
    expect(style.width).toBeGreaterThanOrEqual(44);
    expect(style.height).toBeGreaterThanOrEqual(44);
    expect(style.width).toBe(CREATE_BUTTON_SIZE);
  });

  it('opens the « Créer » sheet from « + » and leaves the active tab as it was', async () => {
    await openAt('/feed');
    await screen.findByText(t.feed.emptyTitle);

    await fireEvent.press(await plus());

    expect(await screen.findByTestId('create-sheet')).toBeTruthy();
    expect(screen).toHavePathname('/feed');
    expect(screen.getByText(t.feed.emptyTitle)).toBeTruthy();
  });

  it.each([
    ['/', t.create.walk],
    ['/feed', t.create.souvenir],
    ['/inbox', t.create.walk],
    ['/profile', t.create.dog],
  ])('puts the action of the tab first on %s', async (url, first) => {
    await openAt(url);
    await act(async () => {});

    await fireEvent.press(await plus());
    await screen.findByTestId('create-sheet');

    await waitFor(() => expect(rows()).toHaveLength(5));
    expect(rows()[0]).toBe(first);
  });

  it('hides the care request for a member without a dog to entrust', async () => {
    await openAt('/feed', { 'GET /api/v1/me/dogs': () => ok([]) });
    await screen.findByText(t.feed.emptyTitle);
    await act(async () => {});

    await fireEvent.press(await plus());
    await screen.findByTestId('create-sheet');

    expect(rows()).toHaveLength(4);
    expect(rows()).not.toContain(t.create.care);
  });

  it.each([
    [t.create.walk, '/walks/new'],
    [t.create.care, '/care-requests/new'],
    [t.create.souvenir, '/souvenirs/new'],
    [t.create.dog, '/dogs/new'],
    [t.create.organization, '/organizations/new'],
  ])('takes « %s » to its screen and closes the sheet', async (label, pathname) => {
    await openAt('/inbox');
    await act(async () => {});
    await fireEvent.press(await plus());
    await screen.findByTestId('create-sheet');

    await fireEvent.press(await screen.findByRole('button', { name: label }));

    await waitFor(() => expect(screen).toHavePathname(pathname));
    await waitFor(() => expect(screen.queryByTestId('create-sheet')).toBeNull());
  });
});
