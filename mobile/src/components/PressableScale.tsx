import { useState } from 'react';
import {
  Platform,
  Pressable,
  type GestureResponderEvent,
  type PressableProps,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';

import { withAlpha } from '@/lib/color';
import { useTheme } from '@/theme';

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

/** How the Android ripple is drawn (see `PressableScaleProps.ripple`). */
export interface RippleOptions {
  /** The colour the ripple is tinted with (at `opacity.ripple`); default `colors.text`. */
  color?: string;
  /** Spreads past the bounds of the control, as a circle: for a round icon button. */
  borderless?: boolean;
  /** Radius of a borderless ripple. */
  radius?: number;
}

export interface PressableScaleProps extends Omit<PressableProps, 'style'> {
  /** A style, or a function of the pressed state (like `Pressable`). */
  style?: StyleProp<ViewStyle> | ((state: { pressed: boolean }) => StyleProp<ViewStyle>);
  /** `large` for a big surface (a card): it shrinks less. */
  size?: 'default' | 'large';
  /**
   * The Android press feedback (charter 7): a Material ripple, clipped to the shape of the control
   * (its `borderRadius`), tinted from the theme. `false` for a wrapper whose content already draws
   * its own feedback. Ignored on iOS.
   */
  ripple?: boolean | RippleOptions;
}

/**
 * The one press primitive of the app (charter 7). iOS: the control shrinks a little while pressed
 * and springs back, as native controls do; without animation when « Réduire les animations » is
 * on. Android: a Material ripple, and no scale.
 */
export function PressableScale({
  style,
  size = 'default',
  ripple = true,
  onPressIn,
  onPressOut,
  disabled,
  ...props
}: PressableScaleProps) {
  const { colors, motion, opacity } = useTheme();
  const reducedMotion = useReducedMotion();
  const [pressed, setPressed] = useState(false);
  const scale = useSharedValue(1);
  const animatedStyle = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  const pressedScale = size === 'large' ? motion.pressedScaleLarge : motion.pressedScale;
  const android = Platform.OS === 'android';
  const rippleOptions = ripple === true ? {} : ripple === false ? null : ripple;

  function press(active: boolean) {
    setPressed(active);
    if (android || reducedMotion) return;
    scale.set(withSpring(active ? pressedScale : 1, motion.springs.press));
  }

  return (
    <AnimatedPressable
      disabled={disabled}
      android_ripple={
        android && rippleOptions
          ? {
              color: withAlpha(rippleOptions.color ?? colors.text, opacity.ripple),
              borderless: rippleOptions.borderless ?? false,
              radius: rippleOptions.radius,
              foreground: true,
            }
          : undefined
      }
      onPressIn={(event: GestureResponderEvent) => {
        press(true);
        onPressIn?.(event);
      }}
      onPressOut={(event: GestureResponderEvent) => {
        press(false);
        onPressOut?.(event);
      }}
      style={[typeof style === 'function' ? style({ pressed }) : style, animatedStyle]}
      {...props}
    />
  );
}
