// First import: its timestamp is the start of the launch timing (`[perf]` logs, see `src/lib/perf.ts`).
import '@/lib/perf';

import { SplashScreen, Stack, type ErrorBoundaryProps } from 'expo-router';
import { useIsRestoring } from '@tanstack/react-query';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';

import { usePrefetchAtLaunch } from '@/api/prefetch';
import { useSessionUserSync } from '@/api/profile';
import { useSession } from '@/auth';
import { EmptyState, Screen, ToastProvider } from '@/components';
import { AppProviders } from '@/lib/AppProviders';
import { useNavigationGuardReset } from '@/lib/navigation';
import { NotificationsEffects } from '@/notifications';
import { SigningExpiryFrame, SigningExpiryProvider } from '@/signing';
import { t } from '@/strings';
import { ThemeProvider, useDisplayFontState, useTheme } from '@/theme';

void SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  return (
    <AppProviders>
      <SigningExpiryProvider>
        {/* One toast for the whole app (charter 4.16), over every screen. */}
        <ToastProvider>
          <RootNavigator />
        </ToastProvider>
      </SigningExpiryProvider>
    </AppProviders>
  );
}

/**
 * Expo Router renders this in place of the root layout when a screen throws
 * while rendering, instead of closing the app. It sits outside `AppProviders`
 * (the layout that threw is gone), so it brings the little it needs: the theme. « Réessayer » (`retry`) renders the route again.
 */
export function ErrorBoundary({ retry }: ErrorBoundaryProps) {
  return (
    <ThemeProvider>
      <Screen scroll={false}>
        <EmptyState
          icon="warning"
          title={t.states.crashTitle}
          message={t.states.crashMessage}
          action={{ label: t.common.retry, onPress: () => void retry() }}
        />
      </Screen>
    </ThemeProvider>
  );
}

/**
 * Auth gate: signed-in users only reach `(app)`, everyone else only `(auth)`.
 * The splash screen stays up while the stored session is read, then while the saved cache is restored,
 * and until the display typeface has loaded or failed (ADR 0067; loaded in parallel, so no extra wait). The session
 * user follows the server (`useSessionUserSync`), and once the cache is restored what the tabs need is
 * prefetched in parallel (`usePrefetchAtLaunch`).
 */
function RootNavigator() {
  const { status } = useSession();
  // The saved cache of the signed-in user is read right after the session: a short read of the storage.
  const restoring = useIsRestoring();
  const theme = useTheme();
  const fontState = useDisplayFontState();
  const signedIn = status === 'signedIn';
  useSessionUserSync();
  usePrefetchAtLaunch();
  useNavigationGuardReset();

  useEffect(() => {
    if (status !== 'loading' && !restoring && fontState !== 'loading') SplashScreen.hide();
  }, [status, restoring, fontState]);

  return (
    <>
      <NotificationsEffects />
      <StatusBar style={theme.dark ? 'light' : 'dark'} />
      <SigningExpiryFrame>
        <Stack
          screenOptions={{
            headerShown: false,
            contentStyle: { backgroundColor: theme.colors.background },
          }}
        >
          <Stack.Protected guard={signedIn} redirectTo="/sign-in">
            <Stack.Screen name="(app)" />
          </Stack.Protected>
          <Stack.Protected guard={!signedIn} redirectTo="/">
            <Stack.Screen name="(auth)" />
          </Stack.Protected>
          <Stack.Screen name="(legal)" />
          <Stack.Screen name="gallery" />
        </Stack>
      </SigningExpiryFrame>
    </>
  );
}
