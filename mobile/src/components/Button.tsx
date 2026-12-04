import { ActivityIndicator, StyleSheet, View, type PressableProps } from 'react-native';

import { currentTouchTarget, hitSlopFor } from '@/lib/touchTarget';
import { useTheme } from '@/theme';

import { Icon, type IconName } from './Icon';
import { PressableScale } from './PressableScale';
import { Text } from './Text';

/**
 * `primary`: the one action of the screen. `tonal`: the second action, beside a primary.
 * `plain`: low emphasis, no fill. `dangerSoft`: a reversible destructive action. `danger`: an
 * irreversible action, in its confirmation (charter 4.1).
 */
export type ButtonVariant = 'primary' | 'tonal' | 'plain' | 'dangerSoft' | 'danger';

/** `sm` 36, `md` 44 (default), `lg` 52 (`controlHeights`). */
export type ButtonSize = 'sm' | 'md' | 'lg';

export interface ButtonProps extends Omit<PressableProps, 'children' | 'style'> {
  label: string;
  variant?: ButtonVariant;
  size?: ButtonSize;
  /** An icon (20) at the left of the label. */
  icon?: IconName;
  /** Shows a spinner in place of the label (the width does not change) and ignores presses. */
  loading?: boolean;
  disabled?: boolean;
}

/**
 * A capsule button (charter 4.1). Pressed: a scale on iOS, a ripple on Android (`PressableScale`).
 * Drawn at 36 or 44 it keeps a touch target of 44 (48 on Android) through `hitSlop`.
 */
export function Button({
  label,
  variant = 'primary',
  size = 'md',
  icon,
  loading = false,
  disabled = false,
  accessibilityLabel,
  ...props
}: ButtonProps) {
  const { colors, radii, spacing, controlHeights, buttonLabels, buttonPaddings, iconSizes } =
    useTheme();
  const inactive = disabled || loading;
  const palette = disabled
    ? { background: colors.surfaceMuted, foreground: colors.textMuted }
    : {
        primary: { background: colors.primary, foreground: colors.onPrimary },
        tonal: { background: colors.primarySoft, foreground: colors.primary },
        plain: { background: undefined, foreground: colors.primary },
        dangerSoft: { background: colors.dangerSoft, foreground: colors.danger },
        danger: { background: colors.danger, foreground: colors.onDanger },
      }[variant];
  const height = controlHeights[size];

  return (
    <PressableScale
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ disabled: inactive, busy: loading }}
      disabled={inactive}
      ripple={{ color: palette.foreground }}
      hitSlop={hitSlopFor(height)}
      style={[
        styles.base,
        {
          minHeight: height,
          minWidth: currentTouchTarget(),
          borderRadius: radii.pill,
          paddingHorizontal: buttonPaddings[size],
          paddingVertical: spacing.xs,
          backgroundColor: palette.background,
        },
      ]}
      {...props}
    >
      {/* The label stays in the layout while loading, so that the width does not change. */}
      <View
        style={[styles.content, { gap: spacing.sm }, loading ? styles.hidden : null]}
        accessibilityElementsHidden={loading}
        importantForAccessibility={loading ? 'no-hide-descendants' : 'auto'}
      >
        {icon ? <Icon name={icon} size={iconSizes.md} color={palette.foreground} /> : null}
        <Text
          variant="label"
          align="center"
          style={[buttonLabels[size], styles.label, { color: palette.foreground }]}
        >
          {label}
        </Text>
      </View>
      {loading ? (
        <View style={styles.spinner}>
          <ActivityIndicator color={palette.foreground} />
        </View>
      ) : null}
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  base: {
    alignItems: 'center',
    justifyContent: 'center',
    // Clips the Android ripple to the capsule.
    overflow: 'hidden',
  },
  content: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  hidden: {
    opacity: 0,
  },
  label: {
    flexShrink: 1,
  },
  spinner: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
