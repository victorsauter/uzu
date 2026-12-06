import { act, fireEvent, renderRouter, screen, waitFor, within } from 'expo-router/testing-library';
import { router } from 'expo-router';

import { sessionStore } from '@/auth/sessionStore';
import { DISCOVER_LAYOUT_STORAGE_KEY, resetDiscoverLayout } from '@/discover/layoutPreference';
import { t } from '@/strings';
import { authResponse, testUser, walkResult } from '@/test/fixtures';
import { mockApi, ok } from '@/test/mockApi';

const APP_DIR = './src/app';
const lake = walkResult();

const stored = () =>
  (jest.requireMock('expo-secure-store') as { __store: Map<string, string> }).__store.get(
    DISCOVER_LAYOUT_STORAGE_KEY,
  );

beforeEach(() => {
  resetDiscoverLayout();
  mockApi({
    'GET /api/v1/me/organizations': () => ok([]),
    'GET /api/v1/me': () => ok(testUser),
    'GET /api/v1/me/dogs': () => ok([]),
    'GET /api/v1/walks': () => ok([lake]),
  });
});

afterEach(async () => {
  await act(() => sessionStore.clear());
});

async function open(url: '/' | '/profile') {
  await sessionStore.set(authResponse());
  await renderRouter(APP_DIR, { initialUrl: url });
}

const row = () => screen.findByRole('button', { name: new RegExp(`^${t.discoverLayout.title}`) });

/** Opens the menu of the row and presses one of its entries. */
async function choose(label: string) {
  await fireEvent.press(await row());
  await fireEvent.press(await screen.findByRole('menuitem', { name: label }));
  // The menu fades out before it goes.
  await waitFor(() => expect(screen.queryByRole('menuitem')).toBeNull());
}

describe('« Affichage des balades » setting', () => {
  it('is one row with a chevron in « Réglages », not an inline chooser', async () => {
    await open('/profile');

    const entry = await row();
    expect(within(entry).getByText(t.discoverLayout.title)).toBeTruthy();
    // It says the chosen view, the panel by default, and no radio card is drawn.
    expect(entry.props.accessibilityLabel).toBe(
      `${t.discoverLayout.title}, ${t.discoverLayout.panel}`,
    );
    expect(screen.queryByRole('radio')).toBeNull();
    expect(screen.queryByRole('radiogroup')).toBeNull();
    expect(screen.queryByText(t.discoverLayout.list)).toBeNull();
  });

  it('opens a menu of the two views with the chosen one checked', async () => {
    await open('/profile');

    await fireEvent.press(await row());
    const panel = await screen.findByRole('menuitem', { name: t.discoverLayout.panel });
    const list = screen.getByRole('menuitem', { name: t.discoverLayout.list });
    expect(panel.props.accessibilityState).toMatchObject({ checked: true });
    expect(list.props.accessibilityState).toMatchObject({ checked: false });
  });

  it('chooses « Liste »: the row says it and the choice is remembered', async () => {
    await open('/profile');

    await choose(t.discoverLayout.list);

    await waitFor(() => expect(stored()).toBe('list'));
    expect((await row()).props.accessibilityLabel).toBe(
      `${t.discoverLayout.title}, ${t.discoverLayout.list}`,
    );
  });

  it('shows the stored choice', async () => {
    (jest.requireMock('expo-secure-store') as { __store: Map<string, string> }).__store.set(
      DISCOVER_LAYOUT_STORAGE_KEY,
      'list',
    );
    await open('/profile');

    await waitFor(async () =>
      expect((await row()).props.accessibilityLabel).toBe(
        `${t.discoverLayout.title}, ${t.discoverLayout.list}`,
      ),
    );
  });

  it('changes the « Balades » tab at once, without a restart', async () => {
    await open('/');
    expect(await screen.findByTestId('bottom-sheet')).toBeTruthy();

    await act(() => router.navigate('/profile'));
    await choose(t.discoverLayout.list);
    await act(() => router.navigate('/'));

    expect(await screen.findByRole('button', { name: t.discover.showMapA11y })).toBeTruthy();
    expect(screen.queryByTestId('bottom-sheet')).toBeNull();

    await act(() => router.navigate('/profile'));
    await choose(t.discoverLayout.panel);
    await act(() => router.navigate('/'));
    expect(await screen.findByTestId('bottom-sheet')).toBeTruthy();
  });
});
