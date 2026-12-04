import { useState } from 'react';
import { View } from 'react-native';
import Animated, { useReducedMotion } from 'react-native-reanimated';

import { haptics } from '@/lib/haptics';
import { hitSlopFor } from '@/lib/touchTarget';
import { useTheme } from '@/theme';

import type { ChoiceOption } from './Chip';
import { PressableScale } from './PressableScale';
import { Text } from './Text';

export interface SegmentedControlProps<T extends string> {
  /** Two to four options; the charter uses it for a choice between two named options. */
  options: readonly ChoiceOption<T>[];
  value: T;
  onChange: (value: T) => void;
  /** Accessible name of the group, e.g. « Laisse ». */
  accessibilityLabel: string;
  testID?: string;
}

/**
 * Segmented control (charter 4.10): a track of 44 in `surfaceMuted`, a capsule with a padding of 4,
 * and segments of 36 that share its width. The selected segment is warm black with a `background`
 * label (in dark, `pro` with an `onPro` label, like the selected chip of 4.4). Screen readers get a
 * radio group. Choosing a segment gives a selection tick; the selected segment slides to its new
 * place in `motion.durations.fast`, at once with « Réduire les animations ».
 */
export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  accessibilityLabel,
  testID,
}: SegmentedControlProps<T>) {
  const { colors, radii, spacing, controlHeights, motion } = useTheme();
  const reducedMotion = useReducedMotion();
  const [trackWidth, setTrackWidth] = useState(0);
  const selectedIndex = Math.max(
    0,
    options.findIndex((option) => option.value === value),
  );
  const segmentWidth = (trackWidth - 2 * spacing.xs) / options.length;

  return (
    <View
      testID={testID}
      accessibilityRole="radiogroup"
      accessibilityLabel={accessibilityLabel}
      onLayout={(event) => setTrackWidth(event.nativeEvent.layout.width)}
      style={{
        flexDirection: 'row',
        minHeight: controlHeights.md,
        padding: spacing.xs,
        borderRadius: radii.pill,
        backgroundColor: colors.surfaceMuted,
      }}
    >
      {trackWidth > 0 ? (
        // Drawn once the track is measured, so that it never slides in from the side on mount.
        <Animated.View
          testID={testID ? `${testID}-selected` : 'segmented-selected'}
          pointerEvents="none"
          style={{
            position: 'absolute',
            top: spacing.xs,
            bottom: spacing.xs,
            left: spacing.xs,
            width: segmentWidth,
            borderRadius: radii.pill,
            backgroundColor: colors.pro,
            transform: [{ translateX: selectedIndex * segmentWidth }],
            transitionProperty: 'transform',
            transitionDuration: reducedMotion ? 0 : motion.durations.fast,
          }}
        />
      ) : null}
      {options.map((option, index) => {
        const selected = index === selectedIndex;
        return (
          <PressableScale
            key={option.value}
            testID={testID ? `${testID}-${option.value}` : undefined}
            accessibilityRole="radio"
            accessibilityLabel={option.label}
            accessibilityState={{ selected, checked: selected }}
            onPress={() => {
              if (selected) return;
              haptics.selection();
              onChange(option.value);
            }}
            hitSlop={hitSlopFor(controlHeights.sm)}
            // Android: the ripple stays inside the segment, a capsule, in its label colour.
            ripple={{ color: selected ? colors.onPro : colors.text }}
            style={{
              flex: 1,
              alignItems: 'center',
              justifyContent: 'center',
              minHeight: controlHeights.sm,
              paddingHorizontal: spacing.sm,
              borderRadius: radii.pill,
              overflow: 'hidden',
            }}
          >
            <Text variant="label" color={selected ? 'onPro' : 'text'} align="center">
              {option.label}
            </Text>
          </PressableScale>
        );
      })}
    </View>
  );
}
