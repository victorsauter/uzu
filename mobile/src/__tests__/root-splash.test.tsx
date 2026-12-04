import { useFonts } from 'expo-font';
import { SplashScreen } from 'expo-router';
import { act, renderRouter, screen, waitFor } from 'expo-router/testing-library';

import { sessionStore } from '@/auth/sessionStore';
import { t } from '@/strings';

// The splash screen is native: a spy replaces it, to see when the root layout lets it go.
jest.mock('expo-router', () => ({
  ...jest.requireActual<typeof import('expo-router')>('expo-router'),
  SplashScreen: { hide: jest.fn(), preventAutoHideAsync: jest.fn() },
}));

const APP_DIR = './src/app';
const hide = jest.mocked(SplashScreen.hide);
const mockedUseFonts = jest.mocked(useFonts);

beforeEach(() => hide.mockClear());

afterEach(async () => {
  mockedUseFonts.mockReturnValue([false, new Error('not loaded in tests')]);
  await act(() => sessionStore.clear());
});

/** The splash screen of the root layout: held for the session, the saved cache and the display font (ADR 0067). */
describe('root layout, splash screen and display typeface', () => {
  it('lets the splash screen go once the session is read and the font has loaded', async () => {
    mockedUseFonts.mockReturnValue([true, null]);
    await renderRouter(APP_DIR, { initialUrl: '/' });
    expect(await screen.findByText(t.app.tagline)).toBeTruthy();
    await waitFor(() => expect(hide).toHaveBeenCalled());
  });

  it('does not block the app when the font fails: the splash screen goes and the screen shows', async () => {
    mockedUseFonts.mockReturnValue([false, new Error('network')]);
    await renderRouter(APP_DIR, { initialUrl: '/' });
    expect(await screen.findByText(t.app.tagline)).toBeTruthy();
    await waitFor(() => expect(hide).toHaveBeenCalled());
  });

  it('holds the splash screen while the font is still loading, however long the session took', async () => {
    mockedUseFonts.mockReturnValue([false, null]);
    await renderRouter(APP_DIR, { initialUrl: '/' });
    // The screens already render under the splash screen: nothing waits for the font to mount.
    expect(await screen.findByText(t.app.tagline)).toBeTruthy();
    expect(hide).not.toHaveBeenCalled();
  });
});
