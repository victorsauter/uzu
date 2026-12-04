import { useState } from 'react';
import { View } from 'react-native';

import { Button, Screen, Text } from '@/components';
import { useGuardedRouter } from '@/lib/navigation';
import { useTheme } from '@/theme';

import { gallerySections } from './sections';
import { GalleryDemoContext, TemplateDemo, type TemplateDemoId } from './TemplateDemos';

/**
 * Development gallery: the foundations of the UI charter as the code has them, and (from phase B)
 * every primitive in its states. Only reachable when `config.devLogin` is true (`renderGalleryScreen`).
 * Texts are developer texts, in English, outside `src/strings/fr.ts`.
 */
export function GalleryScreen() {
  const { spacing } = useTheme();
  const router = useGuardedRouter();
  // A template demo takes the place of the gallery (one screen, no route of its own).
  const [demo, setDemo] = useState<TemplateDemoId | null>(null);
  if (demo) return <TemplateDemo id={demo} onClose={() => setDemo(null)} />;
  return (
    <GalleryDemoContext.Provider value={setDemo}>
      <Screen testID="gallery">
        <View style={{ gap: spacing.sm }}>
          <Text variant="title">Design gallery</Text>
          <Text color="textMuted">
            Development only. It follows the system theme: switch it to see the other palette.
          </Text>
          <View style={{ alignSelf: 'flex-start' }}>
            <Button
              label="Back"
              variant="tonal"
              onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))}
            />
          </View>
        </View>
        {gallerySections.map(({ id, Component }) => (
          <Component key={id} />
        ))}
      </Screen>
    </GalleryDemoContext.Provider>
  );
}
