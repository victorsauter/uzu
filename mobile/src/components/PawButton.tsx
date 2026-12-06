import { useEffect, useState } from 'react';
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';

import { errorMessage } from '@/api/errors';
import { useSetPaw } from '@/api/souvenirs';
import { haptics } from '@/lib/haptics';
import { currentTouchTarget } from '@/lib/touchTarget';
import { format, t } from '@/strings';
import { useTheme, viewerColors } from '@/theme';

import { GlyphSvg, Icon } from './Icon';
import { PressableScale } from './PressableScale';
import { Text } from './Text';

/** What the person just did, with the server's numbers it was worked out from. */
interface Overlay {
  pawed: boolean;
  count: number;
  basedOn: { pawed: boolean; count: number };
}

/** The paw of a souvenir as it is shown, and what can be done to it (`usePaw`). */
export interface PawState {
  /** Whether my paw is on the souvenir, as shown (the request may still be under way). */
  pawed: boolean;
  /** Paws on the souvenir, mine included, as shown. */
  count: number;
  /** A request is under way. */
  pending: boolean;
  /** Why the last request was refused, until the next one. */
  error: string | null;
  /** The paw button: puts the paw on, or takes it back. */
  toggle: () => void;
  /** A double tap on a photo: puts the paw on; on a souvenir already pawed it only gives the feedback. */
  give: () => void;
}

/**
 * The paw of a souvenir, shared by its button and by the double tap on its photos: a change shows
 * the new state and count at once, the request follows. A refused request puts the old state back
 * and says why. While one is under way a new change waits, so the answers cannot cross. Once the
 * server's numbers change (the lists were read again), they take over from what was shown.
 */
export function usePaw(souvenirId: string, pawed: boolean, count: number): PawState {
  const setPaw = useSetPaw(souvenirId);
  const [overlay, setOverlay] = useState<Overlay | null>(null);
  const [error, setError] = useState<string | null>(null);

  const live =
    overlay && overlay.basedOn.pawed === pawed && overlay.basedOn.count === count ? overlay : null;
  const shownPawed = live ? live.pawed : pawed;
  const shownCount = live ? live.count : count;

  function change(next: boolean) {
    setError(null);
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

  return {
    pawed: shownPawed,
    count: shownCount,
    pending: setPaw.isPending,
    error,
    toggle() {
      if (setPaw.isPending) return;
      const next = !shownPawed;
      // The paw reaction is the medium impact (charter 7); taking a paw back is a plain selection.
      if (next) haptics.impactMedium();
      else haptics.selection();
      change(next);
    },
    give() {
      // The feedback is for the gesture, whatever it changes.
      haptics.impactMedium();
      if (shownPawed || setPaw.isPending) return;
      change(true);
    },
  };
}

export interface PawButtonProps {
  /** The paw of the souvenir (`usePaw`), shared with the double tap on its photos. */
  paw: PawState;
}

/**
 * The paw, the accessible way to react (charter 4.22): a tap shows the new state and count at once,
 * the request follows (`usePaw`). The double tap on a photo does the same for people who prefer
 * it. Drawn as in the mock-up M-Fil: the filled fawn paw once given, the outline one in the text
 * colour before, 22 big, with its count at the right in 15 / 600; no pill behind. The count has
 * tabular digits, so that it does not shift when it changes. The refusal of a request (`paw.error`)
 * is drawn by the card, under the row of reactions.
 */
export function PawButton({ paw }: PawButtonProps) {
  const { radii, postCard } = useTheme();
  const label = format(paw.pawed ? t.souvenir.pawedA11y : t.souvenir.pawA11y, {
    count: paw.count,
  });
  const tint = paw.pawed ? 'primary' : 'text';
  return (
    <PressableScale
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected: paw.pawed, busy: paw.pending }}
      onPress={paw.toggle}
      hitSlop={4}
      style={{
        minHeight: currentTouchTarget(),
        flexDirection: 'row',
        alignItems: 'center',
        gap: postCard.reactionGap,
        paddingHorizontal: postCard.reactionPadding,
        borderRadius: radii.pill,
      }}
    >
      <GlyphSvg name={paw.pawed ? 'pawMark' : 'rowPaw'} side={postCard.glyph} color={tint} />
      <Text variant="label" color={tint} style={{ fontVariant: ['tabular-nums'] }}>
        {String(paw.count)}
      </Text>
    </PressableScale>
  );
}

/**
 * The paw stamped on a photo (charter 4.22): tilted, it lands with the `pop` spring, stays a
 * moment, then fades out. With Reduce Motion it only fades in and out, at its resting size. Mount
 * it with a new `key` for each stamp and remove it after `pawStampLife`. It is decoration: the paw
 * button says what changed.
 */
export function PawStamp() {
  const { motion } = useTheme();
  const reducedMotion = useReducedMotion();
  const { tilt, startScale, restScale, hold } = motion.pawStamp;
  const fade = motion.durations.fade;
  const scale = useSharedValue(reducedMotion ? restScale : startScale * restScale);
  const opacity = useSharedValue(reducedMotion ? 0 : 1);

  useEffect(() => {
    const out = withDelay(hold, withTiming(0, { duration: fade }));
    if (reducedMotion) {
      opacity.set(withSequence(withTiming(1, { duration: fade }), out));
    } else {
      scale.set(withSpring(restScale, motion.springs.pop));
      opacity.set(out);
    }
  }, [reducedMotion, hold, fade, restScale, motion.springs.pop, scale, opacity]);

  const style = useAnimatedStyle(() => ({
    opacity: opacity.get(),
    transform: [{ rotate: tilt }, { scale: scale.get() }],
  }));
  return (
    <Animated.View
      testID="paw-stamp"
      pointerEvents="none"
      accessible={false}
      importantForAccessibility="no-hide-descendants"
      accessibilityElementsHidden
      style={[
        { position: 'absolute', top: 0, bottom: 0, left: 0, right: 0 },
        { alignItems: 'center', justifyContent: 'center' },
        style,
      ]}
    >
      <Icon name="pawFilled" size="xl" color={viewerColors.foreground} />
    </Animated.View>
  );
}
