import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { useEffect } from 'react';
import * as Haptics from 'expo-haptics';
import { AccessibilityInfo, Platform, StyleSheet } from 'react-native';
import * as Reanimated from 'react-native-reanimated';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { t } from '@/strings';
import { lightTheme, ThemeProvider } from '@/theme';

import {
  toastBottom,
  toastDuration,
  toastMotion,
  ToastProvider,
  useToast,
  useToastClearance,
  type ToastApi,
} from '..';

jest.mock('react-native-reanimated', () => {
  const actual =
    jest.requireActual<typeof import('react-native-reanimated')>('react-native-reanimated');
  return { __esModule: true, ...actual, useReducedMotion: jest.fn(() => false) };
});

const { motion, spacing } = lightTheme;
const SAFE_BOTTOM = 34;

/** The toast API of the provider, caught by `Trigger` once rendered. */
const handle: { current: ToastApi | null } = { current: null };
const toast: ToastApi = {
  show: (options) => handle.current!.show(options),
  hide: () => handle.current!.hide(),
};
function Trigger() {
  const api = useToast();
  useEffect(() => {
    handle.current = api;
  });
  return null;
}

function Bar({ height }: { height: number }) {
  useToastClearance(height);
  return null;
}

function renderToast(extra?: React.ReactNode) {
  return render(
    <SafeAreaProvider
      initialMetrics={{
        frame: { x: 0, y: 0, width: 390, height: 844 },
        insets: { top: 47, left: 0, right: 0, bottom: SAFE_BOTTOM },
      }}
    >
      <ThemeProvider scheme="light">
        <ToastProvider>
          <Trigger />
          {extra}
        </ToastProvider>
      </ThemeProvider>
    </SafeAreaProvider>,
  );
}

const hostBottom = () => StyleSheet.flatten(screen.getByTestId('toast-host').props.style).bottom;

beforeEach(() => {
  jest.useFakeTimers();
  jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => undefined);
});

afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
  jest.mocked(Reanimated.useReducedMotion).mockReturnValue(false);
  Platform.OS = 'ios';
});

describe('toast rules', () => {
  it('stays the time of the motion tokens, longer with an action', () => {
    expect(toastDuration({}, motion)).toBe(motion.durations.toast);
    expect(toastDuration({ action: { label: 'Annuler', onPress: () => {} } }, motion)).toBe(
      motion.durations.toastWithAction,
    );
  });

  it('floats above a docked bar, or above the bottom safe area', () => {
    expect(toastBottom({ safeBottom: 34, clearance: 0, gap: 12 })).toBe(46);
    expect(toastBottom({ safeBottom: 34, clearance: 120, gap: 12 })).toBe(132);
  });

  it('rises in 320 ms, and only fades with « Réduire les animations »', () => {
    expect(toastMotion(false, motion)).toEqual({ enter: 'rise', duration: motion.durations.slow });
    expect(toastMotion(true, motion)).toEqual({ enter: 'fade', duration: motion.durations.slow });
  });
});

describe('ToastProvider', () => {
  it('shows a success toast with the success haptic, announced on iOS', async () => {
    await renderToast();
    await act(async () => toast.show({ message: 'Souvenir publié' }));
    expect(screen.getByText('Souvenir publié')).toBeTruthy();
    expect(Haptics.notificationAsync).toHaveBeenCalledWith(
      Haptics.NotificationFeedbackType.Success,
    );
    expect(AccessibilityInfo.announceForAccessibility).toHaveBeenCalledWith('Souvenir publié');
  });

  it('is a polite live region on Android, with no announcement call', async () => {
    Platform.OS = 'android';
    await renderToast();
    expect(screen.getByTestId('toast-host').props.accessibilityLiveRegion).toBe('polite');
    await act(async () => toast.show({ message: 'Ami ajouté' }));
    expect(screen.getByText('Ami ajouté')).toBeTruthy();
    expect(AccessibilityInfo.announceForAccessibility).not.toHaveBeenCalled();
  });

  it('gives no haptic for an information toast', async () => {
    await renderToast();
    await act(async () => toast.show({ message: 'Lien copié', kind: 'info' }));
    expect(screen.getByText('Lien copié')).toBeTruthy();
    expect(Haptics.notificationAsync).not.toHaveBeenCalled();
  });

  it('leaves by itself after its time', async () => {
    await renderToast();
    await act(async () => toast.show({ message: 'Souvenir publié' }));
    await act(async () => jest.advanceTimersByTime(motion.durations.toast - 1));
    expect(screen.getByText('Souvenir publié')).toBeTruthy();
    await act(async () => jest.advanceTimersByTime(1));
    expect(screen.queryByText('Souvenir publié')).toBeNull();
  });

  it('shows one toast at a time: a new one replaces the first and starts its own time', async () => {
    await renderToast();
    await act(async () => toast.show({ message: 'Premier' }));
    await act(async () => jest.advanceTimersByTime(motion.durations.toast - 100));
    await act(async () => toast.show({ message: 'Second' }));
    expect(screen.queryByText('Premier')).toBeNull();
    await act(async () => jest.advanceTimersByTime(200));
    expect(screen.getByText('Second')).toBeTruthy();
  });

  it('holds one action, stays longer, and runs it then leaves', async () => {
    const undo = jest.fn();
    await renderToast();
    await act(async () =>
      toast.show({ message: 'Souvenir supprimé', action: { label: t.toast.undo, onPress: undo } }),
    );
    await act(async () => jest.advanceTimersByTime(motion.durations.toast));
    expect(screen.getByText('Souvenir supprimé')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: t.toast.undo }));
    expect(undo).toHaveBeenCalled();
    expect(screen.queryByText('Souvenir supprimé')).toBeNull();
  });

  it('has no close button', async () => {
    await renderToast();
    await act(async () => toast.show({ message: 'Souvenir publié' }));
    expect(screen.queryAllByRole('button')).toHaveLength(0);
  });

  it('can be taken away before its time', async () => {
    await renderToast();
    await act(async () => toast.show({ message: 'Souvenir publié' }));
    await act(async () => toast.hide());
    expect(screen.queryByText('Souvenir publié')).toBeNull();
  });

  it('floats above the highest bar registered, or above the safe area without one', async () => {
    const { rerender } = await renderToast();
    expect(hostBottom()).toBe(SAFE_BOTTOM + spacing.md);
    await rerender(
      <SafeAreaProvider
        initialMetrics={{
          frame: { x: 0, y: 0, width: 390, height: 844 },
          insets: { top: 47, left: 0, right: 0, bottom: SAFE_BOTTOM },
        }}
      >
        <ThemeProvider scheme="light">
          <ToastProvider>
            <Trigger />
            <Bar height={96} />
          </ToastProvider>
        </ThemeProvider>
      </SafeAreaProvider>,
    );
    expect(hostBottom()).toBe(96 + spacing.md);
  });

  it('still shows (fading) with « Réduire les animations »', async () => {
    jest.mocked(Reanimated.useReducedMotion).mockReturnValue(true);
    await renderToast();
    await act(async () => toast.show({ message: 'Souvenir publié' }));
    expect(screen.getByText('Souvenir publié')).toBeTruthy();
  });

  it('does nothing outside its provider', async () => {
    await render(
      <ThemeProvider scheme="light">
        <Trigger />
      </ThemeProvider>,
    );
    expect(() => toast.show({ message: 'Rien' })).not.toThrow();
  });
});
