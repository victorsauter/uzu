import DateTimePicker, {
  DateTimePickerAndroid,
  type DateTimePickerEvent,
} from '@react-native-community/datetimepicker';
import { useState, type ReactNode } from 'react';
import { Platform, View } from 'react-native';

import { formatDay, formatShortDay, formatTime, LOCALE } from '@/lib/dates';
import { useLargeText, useTheme } from '@/theme';

import { FieldFrame, FieldLabel, FieldMessage, FieldRow, PickerBox } from './FieldShell';
import { FieldAnchor } from './FormScroll';

export interface DateTimeFieldProps {
  label: string;
  /** Shows « Facultatif » at the right of the label line. */
  optional?: boolean;
  value: Date;
  onChange: (value: Date) => void;
  /** Earliest selectable day (a walk starts in the future). */
  minimumDate?: Date;
  /** Latest selectable day (a walk starts within a year). */
  maximumDate?: Date;
  dateA11yLabel: string;
  timeA11yLabel: string;
  error?: string;
  hint?: string;
  /** Name in the form's errors, to scroll to it when it is the first in error. */
  name?: string;
  /** The day as « jeu. 10 déc. » (a form that must say the day, not « Demain »). */
  shortDay?: boolean;
  /**
   * A third column at the right of the time, with its own label: the duration of the walk (mock-ups
   * « Formulaire »). It switches the row to its three-column form: the day takes what is left, the
   * time 96, this column 84 or the width of its content. The label of the field then covers the day
   * and the time only.
   */
  trailing?: { label: string; error?: string; children: ReactNode };
}

type Mode = 'date' | 'time';

/** Keeps the time of `base` and takes the day of `day`, or the reverse. */
function merge(base: Date, picked: Date, mode: Mode): Date {
  const next = new Date(base);
  if (mode === 'date') next.setFullYear(picked.getFullYear(), picked.getMonth(), picked.getDate());
  else next.setHours(picked.getHours(), picked.getMinutes(), 0, 0);
  return next;
}

/**
 * Day and time of an event, in the device's time zone: two fields side by side (each takes half,
 * they stack at 130 % text), drawn like text fields with a calendar and a clock icon (charter 4.10).
 * With `trailing`, the three-column row of the walk form: the day with a calendar, the time with a
 * chevron, and the extra column (the duration) with its own label. Android opens the system
 * dialogs; iOS shows the inline calendar or the time wheel.
 */
export function DateTimeField({
  label,
  optional,
  value,
  onChange,
  minimumDate,
  maximumDate,
  dateA11yLabel,
  timeA11yLabel,
  error,
  hint,
  name,
  shortDay = false,
  trailing,
}: DateTimeFieldProps) {
  const [open, setOpen] = useState<Mode | null>(null);
  const { spacing, walkForm } = useTheme();
  const stacked = useLargeText();
  const day = shortDay ? formatShortDay(value) : formatDay(value);
  const time = formatTime(value);

  function handleChange(mode: Mode) {
    return (event: DateTimePickerEvent, date?: Date) => {
      if (Platform.OS !== 'ios') setOpen(null);
      if (event.type === 'set' && date) onChange(merge(value, date, mode));
    };
  }

  function openPicker(mode: Mode) {
    if (Platform.OS === 'android') {
      DateTimePickerAndroid.open({
        value,
        mode,
        is24Hour: true,
        minimumDate: mode === 'date' ? minimumDate : undefined,
        maximumDate: mode === 'date' ? maximumDate : undefined,
        onChange: handleChange(mode),
      });
    } else {
      setOpen((current) => (current === mode ? null : mode));
    }
  }

  const picker =
    open && Platform.OS === 'ios' ? (
      <DateTimePicker
        value={value}
        mode={open}
        display={open === 'date' ? 'inline' : 'spinner'}
        locale={LOCALE}
        minimumDate={open === 'date' ? minimumDate : undefined}
        maximumDate={open === 'date' ? maximumDate : undefined}
        minuteInterval={5}
        onChange={handleChange(open)}
      />
    ) : null;

  if (trailing) {
    // Two groups side by side, each with its label over its fields: the label of the day and the
    // time spans both of them, as the grid of the mock-up does. At 130 % text everything stacks.
    return (
      <FieldAnchor name={name} style={{ gap: spacing.xs }}>
        <View
          testID="date-time-row"
          style={{ flexDirection: stacked ? 'column' : 'row', gap: spacing.sm }}
        >
          <View style={{ flex: stacked ? undefined : 1, minWidth: 0, gap: spacing.xs }}>
            <FieldLabel label={label} optional={optional} />
            <View style={{ flexDirection: stacked ? 'column' : 'row', gap: spacing.sm }}>
              <View style={{ flex: stacked ? undefined : 1, minWidth: 0 }}>
                <PickerBox
                  compact
                  label={dateA11yLabel}
                  value={day}
                  icon="calendarField"
                  error={error}
                  accessibilityLabel={`${dateA11yLabel} : ${day}`}
                  onPress={() => openPicker('date')}
                />
              </View>
              <View style={{ width: stacked ? undefined : walkForm.dateRow.timeWidth }}>
                <PickerBox
                  compact
                  tabular
                  label={timeA11yLabel}
                  value={time}
                  icon="chevronField"
                  iconSize="sm"
                  error={error}
                  accessibilityLabel={`${timeA11yLabel} : ${time}`}
                  onPress={() => openPicker('time')}
                />
              </View>
            </View>
          </View>
          <View
            style={{
              minWidth: stacked ? undefined : walkForm.dateRow.durationWidth,
              flexShrink: 0,
              gap: spacing.xs,
            }}
          >
            <FieldLabel label={trailing.label} />
            {trailing.children}
          </View>
        </View>
        <FieldMessage error={error ?? trailing.error} hint={hint} />
        {picker}
      </FieldAnchor>
    );
  }

  return (
    <FieldFrame name={name} label={label} optional={optional} error={error} hint={hint}>
      <FieldRow testID="date-time-row">
        <PickerBox
          label={dateA11yLabel}
          value={day}
          icon="calendar"
          error={error}
          accessibilityLabel={`${dateA11yLabel} : ${day}`}
          onPress={() => openPicker('date')}
        />
        <PickerBox
          label={timeA11yLabel}
          value={time}
          icon="clock"
          error={error}
          accessibilityLabel={`${timeA11yLabel} : ${time}`}
          onPress={() => openPicker('time')}
        />
      </FieldRow>
      {picker}
    </FieldFrame>
  );
}
