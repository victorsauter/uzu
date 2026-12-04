import { useState } from 'react';
import { View } from 'react-native';

import { Button, PawButton, PawStamp, PhotoTarget, Text, type PawState } from '@/components';
import { haptics } from '@/lib/haptics';
import { useTheme } from '@/theme';

import { Section } from './Section';

/**
 * The paw moment (charter 4.22) with no network: a double tap on the photo stamps the paw and
 * gives it, the button does the same for a tap; the stamp alone can be replayed, to see it again.
 */
export function PawSection() {
  const { colors, spacing } = useTheme();
  const [pawed, setPawed] = useState(false);
  const [count, setCount] = useState(8);
  const [replay, setReplay] = useState(0);

  const paw: PawState = {
    pawed,
    count,
    pending: false,
    error: null,
    toggle() {
      if (pawed) haptics.selection();
      else haptics.impactMedium();
      setPawed(!pawed);
      setCount(count + (pawed ? -1 : 1));
    },
    give() {
      haptics.impactMedium();
      if (pawed) return;
      setPawed(true);
      setCount(count + 1);
    },
  };

  return (
    <Section
      id="paw"
      title="Paw reaction"
      note="Double tap the photo, or press the button: same paw, same count. Reduce Motion fades the stamp."
    >
      <View style={{ gap: spacing.sm }}>
        <Text variant="subheading">Photo and button</Text>
        <PhotoTarget
          accessibilityLabel="Photo of the gallery"
          onOpen={() => undefined}
          onDoubleTap={paw.give}
          style={{ aspectRatio: 1.6, backgroundColor: colors.surfaceMuted }}
        >
          <View style={{ flex: 1 }} />
        </PhotoTarget>
        <PawButton paw={paw} />
      </View>
      <View style={{ gap: spacing.sm }}>
        <Text variant="subheading">The stamp alone</Text>
        <View
          testID="gallery-paw-stamp-area"
          style={{ aspectRatio: 1.6, backgroundColor: colors.surfaceMuted }}
        >
          {replay > 0 ? <PawStamp key={replay} /> : null}
        </View>
        <Button label="Replay the stamp" variant="tonal" onPress={() => setReplay((n) => n + 1)} />
      </View>
    </Section>
  );
}
