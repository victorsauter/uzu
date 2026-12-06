import { Children, type PropsWithChildren, type ReactNode } from 'react';
import { View, type ViewProps } from 'react-native';

import { t } from '@/strings';
import {
  scaledSize,
  useFontScale,
  useLargeText,
  useTheme,
  type ColorTokens,
  type IconSize,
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

/** Label above a field (13 semi-bold, mock-ups « Formulaire »), with « Facultatif » at the right of the same line. */
export function FieldLabel({ label, optional }: { label: string; optional?: boolean }) {
  const { spacing } = useTheme();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: spacing.sm }}>
      <Text variant="captionStrong" color="textMuted" style={{ flexShrink: 1 }}>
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

/** What `fieldBoxStyle` takes: the border colour, and for a multiline field its first height. */
export interface FieldBoxOptions {
  borderColor: string;
  multiline?: boolean;
  /** Lines of text a multiline field starts at: 3 by default, 1 for a field that grows as it is typed in. */
  lines?: number;
}

/**
 * The box of every field: 52 high as a minimum that follows the text size (never a fixed height),
 * radius `radii.md`, border `borderWidths.control`, `surface` fill. A multiline field starts at
 * three lines of text, or at `lines`: one line is 52 high with its text centred, and grows.
 */
export function fieldBoxStyle(theme: Theme, fontScale: number, options: FieldBoxOptions) {
  const { colors, radii, spacing, borderWidths, controlHeights, typography, fieldBox } = theme;
  const lines = options.multiline ? (options.lines ?? 3) : 1;
  const paddingVertical =
    options.multiline && lines === 1
      ? (controlHeights.lg - typography.body.lineHeight - borderWidths.control * 2) / 2
      : spacing.sm;
  const tallest = typography.body.lineHeight * lines + spacing.sm * 2 + borderWidths.control * 2;
  return {
    minHeight: options.multiline
      ? scaledSize(Math.max(controlHeights.lg, tallest), fontScale, 3)
      : scaledSize(controlHeights.lg, fontScale),
    borderRadius: radii.md,
    borderWidth: borderWidths.control,
    borderColor: options.borderColor,
    backgroundColor: colors.surface,
    paddingHorizontal: fieldBox.paddingHorizontal,
    paddingVertical,
  } as const;
}

/** The theme and a `box(options)` function drawing the box of a field at the current text size. */
export function useFieldBox() {
  const theme = useTheme();
  const fontScale = useFontScale();
  return {
    theme,
    box: (options: FieldBoxOptions) => fieldBoxStyle(theme, fontScale, options),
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
  /** Size of the icon: `md` (20) by default, `sm` (16) for the chevron of the time and duration fields. */
  iconSize?: IconSize;
  /**
   * The compact form of the walk form's date row (mock-ups « Formulaire »): 12 each side instead of
   * 14, the icon 6 from the value, the value on one line.
   */
  compact?: boolean;
  /** Digits of the same width (the time). */
  tabular?: boolean;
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
  iconSize = 'md',
  compact = false,
  tabular = false,
}: PickerBoxProps) {
  const { theme, box } = useFieldBox();
  const { colors, spacing, opacity, walkForm } = theme;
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
          gap: compact ? walkForm.dateRow.gap : spacing.sm,
          opacity: disabled ? opacity.disabled : 1,
          overflow: 'hidden',
        },
        compact ? { paddingHorizontal: walkForm.dateRow.fieldPaddingHorizontal } : null,
      ]}
    >
      <Text
        variant="body"
        color={value === undefined ? 'textMuted' : 'text'}
        numberOfLines={compact ? 1 : undefined}
        style={[{ flex: 1 }, tabular ? { fontVariant: ['tabular-nums'] } : null]}
      >
        {shown}
      </Text>
      <Icon name={icon} size={iconSize} color="textMuted" />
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
