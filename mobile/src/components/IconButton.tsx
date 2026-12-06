import { useEffect, type ReactNode, type Ref } from 'react';
import {
  Platform,
  View,
  type PressableProps,
  type StyleProp,
  type ViewInstance,
  type ViewStyle,
} from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';

import { currentTouchTarget } from '@/lib/touchTarget';
import { useTheme } from '@/theme';

import { Icon, type IconName } from './Icon';
import { Material } from './Material';
import { PressableScale } from './PressableScale';

/**
 * `tonal`: a `primarySoft` circle. `material`: over a map or a photo, on glass (iOS) or an opaque
 * circle with a shadow (Android). `map`: the round buttons floating over the « Carte » (« Agenda »,
 * « Ma position »): the near-solid cream capsule of the mock-ups (never glass), a fawn glyph in
 * light and a light one in dark. `compact`: a quiet circle, 36 drawn, in a card header (« … »).
 */
export type IconButtonVariant = 'tonal' | 'material' | 'map' | 'compact';

/**
 * The drawn size of the circle and the size of the box that holds it, in points (charter 4.2):
 * tonal 44, material 44 on iOS and 48 on Android, compact 36; the box is at least the touch
 * target of the platform (44 on iOS, 48 on Android).
 */
export function useIconButtonMetrics(variant: IconButtonVariant): { drawn: number; box: number } {
  const { controlHeights } = useTheme();
  const target = currentTouchTarget();
  const drawn = {
    tonal: controlHeights.md,
    material: Platform.OS === 'ios' ? controlHeights.md : target,
    map: Platform.OS === 'ios' ? controlHeights.md : target,
    compact: controlHeights.sm,
  }[variant];
  return { drawn, box: Math.max(drawn, target) };
}

export interface IconButtonFaceProps {
  icon: IconName;
  variant?: IconButtonVariant;
  /** Fades the circle away (material and map only); see `Material`. */
  hidden?: boolean;
  /** Drawn over the circle, positioned by the caller (the dot of the Agenda button). */
  overlay?: ReactNode;
  /** The circle itself, to measure it (a menu anchored to it). */
  faceRef?: Ref<ViewInstance>;
  testID?: string;
}

/**
 * The circle of an icon button without the press: for a native control that handles the press
 * itself (the system menu of `ActionMenu`).
 */
export function IconButtonFace({
  icon,
  variant = 'tonal',
  hidden = false,
  overlay,
  faceRef,
  testID,
}: IconButtonFaceProps) {
  const { colors, dark, motion } = useTheme();
  const { drawn } = useIconButtonMetrics(variant);
  const shown = useSharedValue(hidden ? 0 : 1);
  useEffect(() => {
    shown.set(withTiming(hidden ? 0 : 1, { duration: motion.durations.fade }));
  }, [hidden, shown, motion]);
  const iconStyle = useAnimatedStyle(() => ({ opacity: shown.value }));

  const circle: ViewStyle = {
    width: drawn,
    height: drawn,
    borderRadius: drawn / 2,
    alignItems: 'center',
    justifyContent: 'center',
  };
  const glyph = (
    <Animated.View style={iconStyle}>
      <Icon
        name={icon}
        size="md"
        color={variant === 'compact' || (variant === 'map' && dark) ? colors.text : colors.primary}
      />
    </Animated.View>
  );

  return (
    <View ref={faceRef} testID={testID} collapsable={false} style={{ width: drawn, height: drawn }}>
      {variant === 'material' ? (
        <Material hidden={hidden} style={circle}>
          {glyph}
        </Material>
      ) : variant === 'map' ? (
        <Material tint="cream" mapButton hidden={hidden} style={circle}>
          {glyph}
        </Material>
      ) : (
        <View
          style={[
            circle,
            { backgroundColor: variant === 'tonal' ? colors.primarySoft : colors.surfaceMuted },
          ]}
        >
          {glyph}
        </View>
      )}
      {overlay}
    </View>
  );
}

export interface IconButtonProps
  extends
    Omit<PressableProps, 'children' | 'style' | 'accessibilityLabel'>,
    Omit<IconButtonFaceProps, 'testID'> {
  /** What the button does, in French (« Retour », « Plus d'actions », « Agenda »). */
  accessibilityLabel: string;
  /** Placement of the button in its parent (the box is already at the size of the target). */
  style?: StyleProp<ViewStyle>;
}

/**
 * A round button holding one icon (charter 4.2). The box that takes the press is at least 44 (48
 * on Android) whatever the circle drawn in it; pressed: a scale on iOS, a round ripple on Android.
 */
export function IconButton({
  icon,
  variant = 'tonal',
  hidden = false,
  overlay,
  faceRef,
  accessibilityLabel,
  accessibilityState,
  disabled = false,
  style,
  testID,
  ...props
}: IconButtonProps) {
  const { colors, opacity } = useTheme();
  const { box } = useIconButtonMetrics(variant);
  const inactive = disabled || hidden;
  return (
    <PressableScale
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ ...accessibilityState, disabled: inactive }}
      disabled={inactive}
      ripple={{ color: colors.primary, borderless: true, radius: box / 2 }}
      style={[
        {
          width: box,
          height: box,
          alignItems: 'center',
          justifyContent: 'center',
          // A disabled button keeps its look, dimmed; a hidden one fades with its material instead.
          opacity: disabled && !hidden ? opacity.disabled : undefined,
        },
        style,
      ]}
      {...props}
    >
      <IconButtonFace
        icon={icon}
        variant={variant}
        hidden={hidden}
        overlay={overlay}
        faceRef={faceRef}
        testID={testID ? `${testID}-face` : undefined}
      />
    </PressableScale>
  );
}
