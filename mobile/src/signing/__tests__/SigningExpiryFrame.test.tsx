import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { useEffect } from 'react';
import { AppState, StyleSheet, Text, type AppStateStatus } from 'react-native';
import { SafeAreaInsetsContext, useSafeAreaInsets } from 'react-native-safe-area-context';

import { isFreeSigningBuild } from '@/lib/freeSigning';
import { useWindowInsets } from '@/lib/windowInsets';
import { format, t } from '@/strings';
import { provisioningProfile } from '@/test/provisioningProfile';
import { ThemeProvider } from '@/theme';

import { SigningExpiryFrame, SigningExpiryProvider } from '..';

jest.mock('@/lib/freeSigning', () => ({ isFreeSigningBuild: jest.fn(() => true) }));

const mockBundle: { profile: Uint8Array | null } = { profile: null };
jest.mock('expo-file-system', () => ({
  Paths: { bundle: 'file:///Uzu.app' },
  File: class {
    get exists() {
      return mockBundle.profile !== null;
    }
    async bytes() {
      return mockBundle.profile;
    }
  },
}));

/** Monday 7 December 2026, 11:15 in Paris. */
const EXPIRY = '<date>2026-12-07T10:15:00Z</date>';
const message = format(t.signingExpiry.bannerMessage, { when: 'lundi 7 décembre à 11 h 15' });
const insets = { top: 59, bottom: 34, left: 0, right: 0 };

const listeners = new Set<(state: AppStateStatus) => void>();
const emit = (...states: AppStateStatus[]) =>
  act(() => {
    for (const state of states) listeners.forEach((listener) => listener(state));
  });

let mounts = 0;

function Probe() {
  const area = useSafeAreaInsets();
  const window = useWindowInsets();
  useEffect(() => {
    mounts += 1;
  }, []);
  return <Text testID="probe">{`${area.top}/${area.bottom} window ${window.bottom}`}</Text>;
}

const probe = () => screen.getByTestId('probe').props.children as string;
const banner = () => screen.queryByTestId('signing-expiry-banner');

async function renderAt(now: string, { nested = false } = {}) {
  jest.setSystemTime(new Date(now));
  await render(
    <ThemeProvider scheme="light">
      <SafeAreaInsetsContext.Provider value={insets}>
        <SigningExpiryProvider>
          <SigningExpiryFrame>
            {nested ? (
              <SigningExpiryFrame>
                <Probe />
              </SigningExpiryFrame>
            ) : (
              <Probe />
            )}
          </SigningExpiryFrame>
        </SigningExpiryProvider>
      </SafeAreaInsetsContext.Provider>
    </ThemeProvider>,
  );
  // The profile is read at start.
  await act(async () => undefined);
}

beforeEach(() => {
  jest.useFakeTimers();
  mounts = 0;
  listeners.clear();
  jest.spyOn(AppState, 'addEventListener').mockImplementation((_type, listener) => {
    listeners.add(listener);
    return { remove: () => listeners.delete(listener) } as ReturnType<
      typeof AppState.addEventListener
    >;
  });
  jest.mocked(isFreeSigningBuild).mockReturnValue(true);
  mockBundle.profile = provisioningProfile(EXPIRY);
});

afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
});

describe('the expiry banner', () => {
  it('stays away before the last 48 hours, and the content keeps the safe area', async () => {
    await renderAt('2026-12-05T11:00:00+01:00');
    expect(banner()).toBeNull();
    expect(probe()).toBe('59/34 window 34');
  });

  it('shows the exact moment in the last 48 hours and takes the bottom safe area', async () => {
    await renderAt('2026-12-06T09:00:00+01:00');
    expect(screen.getByText(message)).toBeTruthy();
    expect(screen.getByRole('button', { name: t.signingExpiry.dismiss })).toBeTruthy();
    const style = StyleSheet.flatten(banner()!.props.style);
    expect(style.paddingBottom).toBeGreaterThan(insets.bottom);
    // Under the banner nothing is left of the bottom inset; what covers the window keeps it.
    expect(probe()).toBe('59/0 window 34');
  });

  it('keeps the bottom safe area in a frame inside another (a modal screen)', async () => {
    await renderAt('2026-12-06T09:00:00+01:00', { nested: true });
    const banners = screen.getAllByTestId('signing-expiry-banner');
    expect(banners).toHaveLength(2);
    for (const each of banners) {
      expect(StyleSheet.flatten(each.props.style).paddingBottom).toBeGreaterThan(insets.bottom);
    }
    expect(probe()).toBe('59/0 window 34');
  });

  it('is looked at again when the app comes back in front, without remounting the content', async () => {
    await renderAt('2026-12-05T11:00:00+01:00');
    jest.setSystemTime(new Date('2026-12-05T12:00:00+01:00'));
    expect(banner()).toBeNull();
    await emit('background', 'active');
    expect(screen.getByText(message)).toBeTruthy();

    jest.setSystemTime(new Date('2026-12-07T11:16:00+01:00'));
    await emit('background', 'active');
    expect(banner()).toBeNull();
    expect(probe()).toBe('59/34 window 34');
    expect(mounts).toBe(1);
  });

  it('can be dismissed until the app comes back from the background', async () => {
    await renderAt('2026-12-06T09:00:00+01:00');
    await fireEvent.press(screen.getByRole('button', { name: t.signingExpiry.dismiss }));
    expect(banner()).toBeNull();
    expect(probe()).toBe('59/34 window 34');

    // A system dialog or the notification centre over the app is not leaving it.
    await emit('inactive', 'active');
    expect(banner()).toBeNull();

    await emit('inactive', 'background', 'active');
    expect(screen.getByText(message)).toBeTruthy();
  });

  it('comes back at the next start after a dismissal', async () => {
    await renderAt('2026-12-06T09:00:00+01:00');
    await fireEvent.press(screen.getByRole('button', { name: t.signingExpiry.dismiss }));
    await screen.unmount();
    await renderAt('2026-12-06T09:05:00+01:00');
    expect(screen.getByText(message)).toBeTruthy();
  });

  it('never shows without a profile', async () => {
    mockBundle.profile = null;
    await renderAt('2026-12-06T09:00:00+01:00');
    expect(banner()).toBeNull();
    expect(probe()).toBe('59/34 window 34');
  });

  it('does nothing at all without free signing', async () => {
    jest.mocked(isFreeSigningBuild).mockReturnValue(false);
    await renderAt('2026-12-06T09:00:00+01:00');
    expect(banner()).toBeNull();
    expect(listeners.size).toBe(0);
    expect(probe()).toBe('59/34 window 34');
  });
});
