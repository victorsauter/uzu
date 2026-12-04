import DateTimePicker, {
  DateTimePickerAndroid,
  type DateTimePickerEvent,
} from '@react-native-community/datetimepicker';
import { useState } from 'react';
import { Platform } from 'react-native';

import { formatDay, formatTime } from '@/lib/dates';

import { FieldFrame, FieldRow, PickerBox } from './FieldShell';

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
 * Android opens the system dialogs; iOS shows the inline calendar or the time wheel.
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
}: DateTimeFieldProps) {
  const [open, setOpen] = useState<Mode | null>(null);
  const day = formatDay(value);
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
      {open && Platform.OS === 'ios' ? (
        <DateTimePicker
          value={value}
          mode={open}
          display={open === 'date' ? 'inline' : 'spinner'}
          locale="fr-FR"
          minimumDate={open === 'date' ? minimumDate : undefined}
          maximumDate={open === 'date' ? maximumDate : undefined}
          minuteInterval={5}
          onChange={handleChange(open)}
        />
      ) : null}
    </FieldFrame>
  );
}
