import { useState } from 'react';
import { View } from 'react-native';

import { errorMessage } from '@/api/errors';
import { useSetPaw } from '@/api/souvenirs';
import { haptics } from '@/lib/haptics';
import { currentTouchTarget } from '@/lib/touchTarget';
import { format, t } from '@/strings';
import { useTheme } from '@/theme';

import { Icon } from './Icon';
import { PressableScale } from './PressableScale';
import { Text } from './Text';

export interface PawButtonProps {
  souvenirId: string;
  /** Whether my paw is on the souvenir, as the server last said. */
  pawed: boolean;
  /** Paws on the souvenir, mine included, as the server last said. */
  count: number;
}

/** What the person just did, with the server's numbers it was worked out from. */
interface Overlay {
  pawed: boolean;
  count: number;
  basedOn: { pawed: boolean; count: number };
}

/**
 * The paw, the only reaction: a tap shows the new state and count at once, the request follows. A
 * refused request puts the old state back and says why. While one is under way the button waits,
 * so the answers cannot cross. Once the server's numbers change (the lists were read again),
 * they take over from what was shown.
 */
export function PawButton({ souvenirId, pawed, count }: PawButtonProps) {
  const { colors, radii, spacing } = useTheme();
  const setPaw = useSetPaw(souvenirId);
  const [overlay, setOverlay] = useState<Overlay | null>(null);
  const [error, setError] = useState<string | null>(null);

  const live =
    overlay && overlay.basedOn.pawed === pawed && overlay.basedOn.count === count ? overlay : null;
  const shownPawed = live ? live.pawed : pawed;
  const shownCount = live ? live.count : count;

  function toggle() {
    if (setPaw.isPending) return;
    const next = !shownPawed;
    setError(null);
    haptics.selection();
    setOverlay({
      pawed: next,
      count: Math.max(0, shownCount + (next ? 1 : -1)),
      basedOn: { pawed, count },
    });
    setPaw.mutate(next, {
      onError: (cause) => {
        setOverlay(null);
        setError(errorMessage(cause));
      },
    });
  }

  const label = format(shownPawed ? t.souvenir.pawedA11y : t.souvenir.pawA11y, {
    count: shownCount,
  });
  return (
    <View style={{ gap: spacing.xs }}>
      <PressableScale
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityState={{ selected: shownPawed, busy: setPaw.isPending }}
        onPress={toggle}
        hitSlop={4}
        style={{
          minHeight: currentTouchTarget(),
          flexDirection: 'row',
          alignItems: 'center',
          alignSelf: 'flex-start',
          gap: spacing.xs,
          paddingHorizontal: spacing.md,
          borderRadius: radii.pill,
          backgroundColor: shownPawed ? colors.primarySoft : 'transparent',
        }}
      >
        <Icon
          name={shownPawed ? 'pawFilled' : 'paw'}
          size="md"
          color={shownPawed ? 'primary' : 'textMuted'}
        />
        <Text variant="label" color={shownPawed ? 'primary' : 'textMuted'}>
          {String(shownCount)}
        </Text>
      </PressableScale>
      {error ? (
        <Text variant="caption" color="danger" accessibilityLiveRegion="polite">
          {error}
        </Text>
      ) : null}
    </View>
  );
}
