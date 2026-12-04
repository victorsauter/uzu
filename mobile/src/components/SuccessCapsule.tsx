import { useEffect } from 'react';
import { AccessibilityInfo, Platform } from 'react-native';
import Animated, {
  interpolateColor,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';

import { useTheme } from '@/theme';

import { Icon } from './Icon';
import { Text } from './Text';

export interface SuccessCapsuleProps {
  /** « Inscrit ». */
  label: string;
  /**
   * `true` when the capsule takes the place of a button the user just pressed: the fill turns from
   * `primary` to `successSoft` and the check comes in, over `slow` (320 ms). `false` when the state
   * is only found again (the screen opens on a registered walk): drawn at rest at once. With
   * Reduce Motion the capsule is also at rest at once.
   */
  animate?: boolean;
  testID?: string;
}

/**
 * The success capsule (charter 6.2): a `lg` button's size and place, `successSoft` fill, a check and
 * the label in `success`. It is the answer to a pressed button, not a button: it does nothing when
 * touched. It is announced to screen readers when it appears from an action.
 */
export function SuccessCapsule({ label, animate = false, testID }: SuccessCapsuleProps) {
  const { colors, radii, spacing, controlHeights, motion } = useTheme();
  const reducedMotion = useReducedMotion();
  const moving = animate && !reducedMotion;
  const progress = useSharedValue(moving ? 0 : 1);

  useEffect(() => {
    if (!animate) return;
    if (moving) progress.set(withTiming(1, { duration: motion.durations.slow }));
    // Android reads the live region on its own; iOS needs the announcement.
    if (Platform.OS === 'ios') AccessibilityInfo.announceForAccessibility(label);
    // Runs once, when the capsule appears from the user's action.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const fill = useAnimatedStyle(() => ({
    backgroundColor: interpolateColor(progress.value, [0, 1], [colors.primary, colors.successSoft]),
  }));
  const content = useAnimatedStyle(() => ({ opacity: progress.value }));

  return (
    <Animated.View
      testID={testID}
      accessible
      accessibilityRole="text"
      accessibilityLabel={label}
      accessibilityLiveRegion="polite"
      style={[
        {
          minHeight: controlHeights.lg,
          borderRadius: radii.pill,
          paddingHorizontal: spacing.lg,
          alignItems: 'center',
          justifyContent: 'center',
        },
        fill,
      ]}
    >
      <Animated.View
        importantForAccessibility="no-hide-descendants"
        style={[{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }, content]}
      >
        <Icon name="check" size="md" color="success" />
        <Text variant="label" color="success" align="center">
          {label}
        </Text>
      </Animated.View>
    </Animated.View>
  );
}
