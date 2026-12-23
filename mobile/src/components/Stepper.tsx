import { View } from 'react-native';

import { LOCALE } from '@/lib/dates';
import { format, t } from '@/strings';
import { FieldFrame, fieldBorderColor, useFieldBox } from './FieldShell';
import { Icon } from './Icon';
import { PressableScale } from './PressableScale';
import { Text } from './Text';

export interface StepperProps {
  label: string;
  value: number;
  onChange: (value: number) => void;
  min: number;
  max: number;
  step?: number;
  /** Displayed value (e.g. « 1 h 30 » for minutes); defaults to the number. */
  formatValue?: (value: number) => string;
  /** Shows « Facultatif » at the right of the label line. */
  optional?: boolean;
  error?: string;
  hint?: string;
}

/**
 * A 52 field holding the value, with « − » and « + » buttons at its right: 36 discs in 44 targets (charter 4.10);
 * announced as an adjustable element by screen readers.
 *
 * The two buttons are built here from `PressableScale` and `Icon`: they should move to `IconButton`.
 */
export function Stepper({
  label,
  value,
  onChange,
  min,
  max,
  step = 1,
  formatValue = String,
  optional,
  error,
  hint,
}: StepperProps) {
  const { theme, box } = useFieldBox();
  const { colors, radii, spacing, controlHeights, touchTarget, walkForm } = theme;
  const clamp = (next: number) => Math.min(max, Math.max(min, next));
  const display = formatValue(value);
  // The button is drawn at `controlHeights.md`; on Android its touch target is 48.
  const slop = Math.max(0, Math.ceil((touchTarget - controlHeights.md) / 2));

  const button = (direction: -1 | 1) => {
    const disabled = direction < 0 ? value <= min : value >= max;
    return (
      <PressableScale
        accessibilityRole="button"
        accessibilityLabel={format(
          direction < 0 ? t.walk.stepperDecrease : t.walk.stepperIncrease,
          { label: label.toLocaleLowerCase(LOCALE) },
        )}
        accessibilityState={{ disabled }}
        disabled={disabled}
        hitSlop={slop}
        onPress={() => onChange(clamp(value + direction * step))}
        style={{
          width: controlHeights.md,
          height: controlHeights.md,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        {/* The disc is 36 inside the 44 target (mock-ups « Formulaire »). */}
        <View
          testID={direction < 0 ? 'stepper-disc-minus' : 'stepper-disc-plus'}
          style={{
            width: walkForm.stepperDisc,
            height: walkForm.stepperDisc,
            alignItems: 'center',
            justifyContent: 'center',
            borderRadius: radii.pill,
            backgroundColor: disabled ? colors.surfaceMuted : colors.primarySoft,
          }}
        >
          <Icon
            name={direction < 0 ? 'minusField' : 'plusField'}
            size="md"
            color={disabled ? 'textMuted' : 'primary'}
          />
        </View>
      </PressableScale>
    );
  };

  return (
    <FieldFrame label={label} optional={optional} error={error} hint={hint}>
      <View
        style={[
          box({ borderColor: fieldBorderColor(colors, { error }) }),
          {
            flexDirection: 'row',
            alignItems: 'center',
            gap: spacing.xs,
            // The buttons sit close to the edge of the field, their own padding is enough.
            paddingVertical: 0,
            paddingRight: spacing.xs,
          },
        ]}
      >
        <Text
          variant="body"
          accessible
          accessibilityRole="adjustable"
          accessibilityLabel={label}
          accessibilityValue={{ text: display }}
          accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
          onAccessibilityAction={(event) =>
            onChange(clamp(value + (event.nativeEvent.actionName === 'increment' ? step : -step)))
          }
          style={{ flex: 1, paddingVertical: spacing.sm }}
        >
          {display}
        </Text>
        {button(-1)}
        {button(1)}
      </View>
    </FieldFrame>
  );
}
