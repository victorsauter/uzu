import { Children, type PropsWithChildren, type ReactNode } from 'react';
import { View, type ViewProps } from 'react-native';

import { t } from '@/strings';
import {
  scaledSize,
  useFontScale,
  useLargeText,
  useTheme,
  type ColorTokens,
  type Theme,
} from '@/theme';

import { FieldAnchor } from './FormScroll';
import { Icon, type IconName } from './Icon';
import { PressableScale } from './PressableScale';
import { Text } from './Text';

/**
 * Pieces shared by every field (charter 4.10): the label line, the helper or error, the box, the
 * row that holds two fields side by side, and the pressable box of the date, time and select fields.
 */

/** Label above a field, with « Facultatif » at the right of the same line. */
export function FieldLabel({ label, optional }: { label: string; optional?: boolean }) {
  const { spacing } = useTheme();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: spacing.sm }}>
      <Text variant="label" color="textMuted" style={{ flexShrink: 1 }}>
        {label}
      </Text>
      {optional ? (
        <Text variant="caption" color="textMuted" style={{ marginLeft: 'auto' }}>
          {t.common.optional}
        </Text>
      ) : null}
    </View>
  );
}

/** Helper text under a field (a rule), replaced by the error in `danger`. */
export function FieldMessage({ error, hint }: { error?: string; hint?: string }) {
  if (error) {
    return (
      <Text variant="caption" color="danger" accessibilityLiveRegion="polite">
        {error}
      </Text>
    );
  }
  if (hint) {
    return (
      <Text variant="caption" color="textMuted">
        {hint}
      </Text>
    );
  }
  return null;
}

/** Border colour of a field: `danger` on error, `primary` while focused, `border` otherwise. */
export function fieldBorderColor(
  colors: ColorTokens,
  state: { error?: string; focused?: boolean },
): string {
  return state.error ? colors.danger : state.focused ? colors.primary : colors.border;
}

/**
 * The box of every field: 52 high as a minimum that follows the text size (never a fixed height),
 * radius `radii.md`, border `borderWidths.control`, `surface` fill. A multiline field starts at
 * three lines of text.
 */
export function fieldBoxStyle(
  theme: Theme,
  fontScale: number,
  options: { borderColor: string; multiline?: boolean },
) {
  const { colors, radii, spacing, borderWidths, controlHeights, typography } = theme;
  const threeLines = typography.body.lineHeight * 3 + spacing.sm * 2 + borderWidths.control * 2;
  return {
    minHeight: options.multiline
      ? scaledSize(Math.max(controlHeights.lg, threeLines), fontScale, 3)
      : scaledSize(controlHeights.lg, fontScale),
    borderRadius: radii.md,
    borderWidth: borderWidths.control,
    borderColor: options.borderColor,
    backgroundColor: colors.surface,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  } as const;
}

/** The theme and a `box(options)` function drawing the box of a field at the current text size. */
export function useFieldBox() {
  const theme = useTheme();
  const fontScale = useFontScale();
  return {
    theme,
    box: (options: { borderColor: string; multiline?: boolean }) =>
      fieldBoxStyle(theme, fontScale, options),
  };
}

/**
 * Places fields on one line, each taking an equal share (a date and a time). With enlarged text
 * (130 % and beyond) they stack, so that a value is not cut short.
 */
export function FieldRow({ children, style, ...props }: PropsWithChildren<ViewProps>) {
  const { spacing } = useTheme();
  const stacked = useLargeText();
  return (
    <View
      style={[{ flexDirection: stacked ? 'column' : 'row', gap: spacing.sm }, style]}
      {...props}
    >
      {Children.map(children, (child) =>
        child ? <View style={{ flex: stacked ? undefined : 1, minWidth: 0 }}>{child}</View> : null,
      )}
    </View>
  );
}

export interface PickerBoxProps {
  label: string;
  /** The value shown, or `undefined` while nothing is chosen (the placeholder is shown instead). */
  value?: string;
  placeholder?: string;
  icon: IconName;
  onPress: () => void;
  error?: string;
  disabled?: boolean;
  /** Accessibility label, when it is not « label : value ». */
  accessibilityLabel?: string;
}

/** A field that opens something when pressed: drawn as a text field, with an icon at the right. */
export function PickerBox({
  label,
  value,
  placeholder,
  icon,
  onPress,
  error,
  disabled,
  accessibilityLabel,
}: PickerBoxProps) {
  const { theme, box } = useFieldBox();
  const { colors, spacing, iconSizes, opacity } = theme;
  const shown = value ?? placeholder ?? '';
  return (
    <PressableScale
      size="large"
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? (shown ? `${label} : ${shown}` : label)}
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      onPress={onPress}
      android_ripple={{ color: colors.primarySoft }}
      style={[
        box({ borderColor: fieldBorderColor(colors, { error }) }),
        {
          flexDirection: 'row',
          alignItems: 'center',
          gap: spacing.sm,
          opacity: disabled ? opacity.disabled : 1,
          overflow: 'hidden',
        },
      ]}
    >
      <Text variant="body" color={value === undefined ? 'textMuted' : 'text'} style={{ flex: 1 }}>
        {shown}
      </Text>
      <Icon name={icon} size={iconSizes.md} color="textMuted" />
    </PressableScale>
  );
}

/** Label, field and helper or error: the frame of the fields that are not a text input. */
export function FieldFrame({
  label,
  optional,
  error,
  hint,
  name,
  children,
}: {
  label: string;
  optional?: boolean;
  error?: string;
  hint?: string;
  name?: string;
  children: ReactNode;
}) {
  const { spacing } = useTheme();
  return (
    <FieldAnchor name={name} style={{ gap: spacing.xs }}>
      <FieldLabel label={label} optional={optional} />
      {children}
      <FieldMessage error={error} hint={hint} />
    </FieldAnchor>
  );
}
