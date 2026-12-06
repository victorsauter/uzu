import { Platform, Pressable, Switch, View } from 'react-native';

import { useTheme, type ColorTokens } from '@/theme';

import { Text } from './Text';

/**
 * The thumb of the Android switch: without it the system draws its own accent (a blue knob on our
 * fawn track). `onPrimary` on the track when on, a quiet grey when off. iOS keeps its white knob
 * (`undefined`).
 */
export function switchThumbColor(colors: ColorTokens, on: boolean): string | undefined {
  if (Platform.OS !== 'android') return undefined;
  return on ? colors.onPrimary : colors.textMuted;
}

export interface SwitchRowProps {
  label: string;
  /** Helper text under the label: what the switch does, when the choice has a consequence. */
  description?: string;
  value: boolean;
  onValueChange: (value: boolean) => void;
  disabled?: boolean;
  /**
   * `field`: the row inside a bordered box like a field (56 high, radius 12, 1.5 border), the helper
   * text under the box, and the switch drawn 51 by 31 with its thumb in `onPrimary` on both
   * platforms (the walk form's weekly repeat, mock-ups « Formulaire »). `plain` (default): no box.
   */
  variant?: 'plain' | 'field';
}

/**
 * The switch of the `field` variant on Android: the iOS shape of the mock-ups (a 51 by 31 track, a
 * 27 thumb) instead of Material's, in the fawn when on.
 */
function FieldSwitch({
  label,
  description,
  value,
  onValueChange,
  disabled,
}: Omit<SwitchRowProps, 'variant'>) {
  const { colors, radii, switchTrack } = useThemeSwitch();
  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityLabel={label}
      accessibilityHint={description}
      accessibilityState={{ checked: value, disabled }}
      disabled={disabled}
      onPress={() => onValueChange(!value)}
      style={{
        width: switchTrack.width,
        height: switchTrack.height,
        borderRadius: radii.pill,
        backgroundColor: value ? colors.primary : colors.border,
      }}
    >
      <View
        style={{
          position: 'absolute',
          top: switchTrack.inset,
          [value ? 'right' : 'left']: switchTrack.inset,
          width: switchTrack.thumb,
          height: switchTrack.thumb,
          borderRadius: radii.pill,
          backgroundColor: value ? colors.onPrimary : colors.surface,
          boxShadow: switchTrack.shadow,
        }}
      />
    </Pressable>
  );
}

function useThemeSwitch() {
  const { colors, radii, walkForm } = useTheme();
  return { colors, radii, switchTrack: walkForm.switchTrack };
}

/**
 * A true yes / no (charter 4.10): at least 56 high, label in `body`, the platform switch at the
 * right, helper text under the label. The whole row toggles; the switch itself carries the role,
 * the label and the checked state for screen readers, so the row is not a second element.
 *
 * The `field` variant draws the row as a bordered field and moves the helper under the box.
 */
export function SwitchRow({
  label,
  description,
  value,
  onValueChange,
  disabled,
  variant = 'plain',
}: SwitchRowProps) {
  const { colors, spacing, rowHeights, opacity, radii, borderWidths, fieldBox } = useTheme();
  const field = variant === 'field';
  const customSwitch = field && Platform.OS === 'android';
  const row = (
    <Pressable
      accessible={false}
      disabled={disabled}
      onPress={() => onValueChange(!value)}
      android_ripple={{ color: colors.primarySoft }}
      style={({ pressed }) => [
        {
          flexDirection: 'row',
          alignItems: 'center',
          gap: spacing.md,
          minHeight: rowHeights.md,
          opacity: pressed && Platform.OS === 'ios' ? opacity.pressed : 1,
        },
        field
          ? {
              paddingHorizontal: fieldBox.paddingHorizontal,
              borderRadius: radii.md,
              borderWidth: borderWidths.control,
              borderColor: colors.border,
              backgroundColor: colors.surface,
              // Clips the Android ripple to the rounded box.
              overflow: Platform.OS === 'android' ? 'hidden' : 'visible',
            }
          : null,
      ]}
    >
      <View style={{ flex: 1, gap: spacing.xs }}>
        <Text variant="body">{label}</Text>
        {description && !field ? (
          <Text variant="caption" color="textMuted">
            {description}
          </Text>
        ) : null}
      </View>
      {customSwitch ? (
        <FieldSwitch
          label={label}
          description={description}
          value={value}
          onValueChange={onValueChange}
          disabled={disabled}
        />
      ) : (
        <Switch
          accessibilityLabel={label}
          accessibilityHint={description}
          value={value}
          onValueChange={onValueChange}
          disabled={disabled}
          style={field ? { alignSelf: 'center' } : undefined}
          trackColor={{ true: colors.primary, false: colors.border }}
          thumbColor={field && value ? colors.onPrimary : switchThumbColor(colors, value)}
        />
      )}
    </Pressable>
  );
  if (!field) return row;
  return (
    <View style={{ gap: spacing.xs }}>
      {row}
      {description ? (
        <Text variant="caption" color="textMuted">
          {description}
        </Text>
      ) : null}
    </View>
  );
}
