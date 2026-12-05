import { Stack } from 'expo-router';

import { useGuardedRouter } from '@/lib/navigation';
import { backItemOptions, stackScreenOptions } from '@/lib/stackHeader';
import { t } from '@/strings';
import { useTheme } from '@/theme';

/**
 * Legal texts, reachable signed in (« Réglages ») and signed out (sign-in
 * screen), so they live outside the `(app)` and `(auth)` groups (ADR 0025).
 * The legal stack is the first screen of its own navigator: it brings its own back control,
 * the same as the other stacks (`backItemOptions`).
 */
export default function LegalLayout() {
  const theme = useTheme();
  const router = useGuardedRouter();
  const onBack = () => (router.canGoBack() ? router.back() : router.replace('/'));
  return (
    <Stack screenOptions={{ ...stackScreenOptions(theme), ...backItemOptions({ onBack }) }}>
      <Stack.Screen name="terms" options={{ title: t.legal.terms.title }} />
      <Stack.Screen name="privacy" options={{ title: t.legal.privacy.title }} />
    </Stack>
  );
}
