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
}

/**
 * A true yes / no (charter 4.10): at least 56 high, label in `body`, the platform switch at the
 * right, helper text under the label. The whole row toggles; the switch itself carries the role,
 * the label and the checked state for screen readers, so the row is not a second element.
 */
export function SwitchRow({ label, description, value, onValueChange, disabled }: SwitchRowProps) {
  const { colors, spacing, rowHeights, opacity } = useTheme();
  return (
    <Pressable
      accessible={false}
      disabled={disabled}
      onPress={() => onValueChange(!value)}
      android_ripple={{ color: colors.primarySoft }}
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        gap: spacing.md,
        minHeight: rowHeights.md,
        opacity: pressed && Platform.OS === 'ios' ? opacity.pressed : 1,
      })}
    >
      <View style={{ flex: 1, gap: spacing.xs }}>
        <Text variant="body">{label}</Text>
        {description ? (
          <Text variant="caption" color="textMuted">
            {description}
          </Text>
        ) : null}
      </View>
      <Switch
        accessibilityLabel={label}
        accessibilityHint={description}
        value={value}
        onValueChange={onValueChange}
        disabled={disabled}
        trackColor={{ true: colors.primary, false: colors.border }}
        thumbColor={switchThumbColor(colors, value)}
      />
    </Pressable>
  );
}
