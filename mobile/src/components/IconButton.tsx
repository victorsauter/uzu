import { BlurView } from 'expo-blur';
import { useEffect, type ReactNode, type Ref } from 'react';
import {
  Platform,
  StyleSheet,
  View,
  type PressableProps,
  type StyleProp,
  type ViewInstance,
  type ViewStyle,
} from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';

import { currentTouchTarget } from '@/lib/touchTarget';
import { useTheme } from '@/theme';

import { GlyphSvg, Icon, type IconName } from './Icon';
import { Material, useReduceTransparency } from './Material';
import { PressableScale } from './PressableScale';

/**
 * `tonal`: a `primarySoft` circle. `material`: over a map or a photo, on glass (iOS) or an opaque
 * circle with a shadow (Android). `map`: the round buttons floating over the « Carte » (« Agenda »,
 * « Ma position »): the near-solid cream capsule of the mock-ups (never glass), a fawn glyph in
 * light and a light one in dark. `compact`: a quiet circle, 36 drawn, in a card header (« … »).
 * `overMedia`: over the hero map of a detail screen (mock-ups « Balade »): on iOS a dark glass
 * circle of 44 (the blur under `overMediaFill`, a 1 px `overMediaEdge`, an `onOverMedia` glyph), on
 * Android, and with « Réduire la transparence », an opaque `surface` circle (48 on Android) with a
 * `text` glyph, its shadow, and a 1 px `border` in dark. `bar`: a glyph without a circle, in the
 * compact title bar of a scrolled detail screen (`primary` on iOS, `text` on Android). `plain`: no
 * circle, the bare `moreMark` glyph (22, `textMuted`) in a box of 44: the « … » of a post header
 * (mock-up M-Fil).
 */
export type IconButtonVariant =
  'tonal' | 'material' | 'map' | 'compact' | 'overMedia' | 'bar' | 'plain';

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
    overMedia: Platform.OS === 'ios' ? controlHeights.md : target,
    bar: target,
    plain: controlHeights.md,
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
  const { colors, motion, dark, borderWidths, boxShadows, overMediaBlur, postCard } = useTheme();
  const { drawn } = useIconButtonMetrics(variant);
  const reduceTransparency = useReduceTransparency();
  const overGlass = variant === 'overMedia' && Platform.OS === 'ios' && !reduceTransparency;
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
  const glyphColor =
    variant === 'compact' || (variant === 'map' && dark)
      ? colors.text
      : variant === 'overMedia'
        ? overGlass
          ? colors.onOverMedia
          : colors.text
        : variant === 'bar'
          ? Platform.OS === 'ios'
            ? colors.primary
            : colors.text
          : colors.primary;
  // Over the map and in the compact bar the glyph is the navigation size of the mock-ups (24).
  const glyphSize = variant === 'overMedia' || variant === 'bar' ? 'lg' : 'md';
  const glyph = (
    <Animated.View style={iconStyle}>
      {variant === 'plain' ? (
        <GlyphSvg name="moreMark" side={postCard.glyph} color="textMuted" />
      ) : (
        <Icon name={icon} size={glyphSize} color={glyphColor} />
      )}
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
      ) : variant === 'overMedia' ? (
        <View
          testID={testID ? `${testID}-circle` : undefined}
          style={[
            circle,
            overGlass
              ? {
                  boxShadow: boxShadows.overMedia,
                  borderWidth: borderWidths.thin,
                  borderColor: colors.overMediaEdge,
                }
              : {
                  boxShadow: boxShadows.overMediaOpaque,
                  backgroundColor: colors.surface,
                  ...(dark ? { borderWidth: borderWidths.thin, borderColor: colors.border } : null),
                },
          ]}
        >
          {overGlass ? (
            // The glass itself, clipped to the circle: the system blur under the dark fill.
            <View
              pointerEvents="none"
              style={[StyleSheet.absoluteFill, { borderRadius: drawn / 2, overflow: 'hidden' }]}
            >
              <BlurView
                tint={overMediaBlur.tint}
                intensity={overMediaBlur.intensity}
                style={StyleSheet.absoluteFill}
              />
              <View style={[StyleSheet.absoluteFill, { backgroundColor: colors.overMediaFill }]} />
            </View>
          ) : null}
          {glyph}
        </View>
      ) : variant === 'bar' || variant === 'plain' ? (
        <View style={circle}>{glyph}</View>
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
      ripple={{
        color: variant === 'overMedia' || variant === 'bar' ? colors.text : colors.primary,
        borderless: true,
        radius: box / 2,
      }}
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
