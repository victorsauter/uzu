import { View } from 'react-native';

import { Button, Screen, Text } from '@/components';
import { useGuardedRouter } from '@/lib/navigation';
import { useTheme } from '@/theme';

import { gallerySections } from './sections';

/**
 * Development gallery: the foundations of the UI charter as the code has them, and (from phase B)
 * every primitive in its states. Only reachable when `config.devLogin` is true (`renderGalleryScreen`).
 * Texts are developer texts, in English, outside `src/strings/fr.ts`.
 */
export function GalleryScreen() {
  const { spacing } = useTheme();
  const router = useGuardedRouter();
  return (
    <Screen testID="gallery">
      <View style={{ gap: spacing.sm }}>
        <Text variant="title">Design gallery</Text>
        <Text color="textMuted">
          Development only. It follows the system theme: switch it to see the other palette.
        </Text>
        <View style={{ alignSelf: 'flex-start' }}>
          <Button
            label="Back"
            variant="secondary"
            onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))}
          />
        </View>
      </View>
      {gallerySections.map(({ id, Component }) => (
        <Component key={id} />
      ))}
    </Screen>
  );
}
