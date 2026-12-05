import { Stack } from 'expo-router';
import { Platform, Pressable } from 'react-native';

import { useGuardedRouter } from '@/lib/navigation';
import { IconButton, Text } from '@/components';
import { t } from '@/strings';
import { useTheme } from '@/theme';

/** The legal stack is the first screen of its own navigator: it brings its own « Retour ». */
export function BackButton() {
  const router = useGuardedRouter();
  const { minTouchSize } = useTheme();
  const goBack = () => (router.canGoBack() ? router.back() : router.replace('/'));
  // Android: the back arrow of the other screens, not a word crowding the title.
  if (Platform.OS === 'android') {
    return (
      <IconButton
        icon="back"
        variant="compact"
        accessibilityLabel={t.common.back}
        onPress={goBack}
      />
    );
  }
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={t.common.back}
      hitSlop={8}
      style={{ minHeight: minTouchSize, justifyContent: 'center' }}
      onPress={goBack}
    >
      <Text variant="label" color="primary">
        {t.common.back}
      </Text>
    </Pressable>
  );
}

/**
 * Legal texts, reachable signed in (« Réglages ») and signed out (sign-in
 * screen), so they live outside the `(app)` and `(auth)` groups (ADR 0025).
 */
export default function LegalLayout() {
  const { colors } = useTheme();
  return (
    <Stack
      screenOptions={{
        headerStyle: { backgroundColor: colors.surface },
        headerTintColor: colors.primary,
        headerTitleStyle: { color: colors.text },
        headerLeft: () => <BackButton />,
        contentStyle: { backgroundColor: colors.background },
      }}
    >
      <Stack.Screen name="terms" options={{ title: t.legal.terms.title }} />
      <Stack.Screen name="privacy" options={{ title: t.legal.privacy.title }} />
    </Stack>
  );
}
