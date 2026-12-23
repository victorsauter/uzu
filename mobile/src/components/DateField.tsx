import DateTimePicker, {
  DateTimePickerAndroid,
  type DateTimePickerEvent,
} from '@react-native-community/datetimepicker';
import { useState } from 'react';
import { Platform } from 'react-native';

import { formatFieldDate, LOCALE } from '@/lib/dates';

import { Button } from './Button';
import { FieldFrame, PickerBox } from './FieldShell';

export interface DateFieldProps {
  label: string;
  /** Shows « Facultatif » at the right of the label line. */
  optional?: boolean;
  value: Date | null;
  onChange: (value: Date | null) => void;
  /** Latest selectable date (no future birth dates). */
  maximumDate?: Date;
  /** Earliest selectable date (the end of a repetition comes after its start). */
  minimumDate?: Date;
  /** Label of the button that opens the picker while no date is set. */
  pickLabel: string;
  clearLabel: string;
  error?: string;
  hint?: string;
  /** Name in the form's errors, to scroll to it when it is the first in error. */
  name?: string;
}

const FALLBACK_DATE = new Date(2020, 0, 1);

/**
 * Date drawn as a text field with a calendar icon (charter 4.10). Android opens the system dialog;
 * iOS shows the inline calendar (both come with Expo Go through `@react-native-community/datetimepicker`).
 */
export function DateField({
  label,
  optional,
  value,
  onChange,
  maximumDate,
  minimumDate,
  pickLabel,
  clearLabel,
  error,
  hint,
  name,
}: DateFieldProps) {
  const [open, setOpen] = useState(false);
  const display = value ? formatFieldDate(value) : undefined;

  function handleChange(event: DateTimePickerEvent, date?: Date) {
    if (Platform.OS !== 'ios') setOpen(false);
    if (event.type === 'set' && date) onChange(date);
  }

  function openPicker() {
    if (Platform.OS === 'android') {
      DateTimePickerAndroid.open({
        value: value ?? minimumDate ?? maximumDate ?? FALLBACK_DATE,
        mode: 'date',
        maximumDate,
        minimumDate,
        onChange: handleChange,
      });
    } else {
      setOpen((current) => !current);
    }
  }

  return (
    <FieldFrame name={name} label={label} optional={optional} error={error} hint={hint}>
      <PickerBox
        label={label}
        value={display}
        placeholder={pickLabel}
        icon="calendar"
        error={error}
        onPress={openPicker}
      />
      {open && Platform.OS === 'ios' ? (
        <DateTimePicker
          value={value ?? minimumDate ?? maximumDate ?? FALLBACK_DATE}
          mode="date"
          display="inline"
          locale={LOCALE}
          maximumDate={maximumDate}
          minimumDate={minimumDate}
          onChange={handleChange}
        />
      ) : null}
      {value ? <Button label={clearLabel} variant="tonal" onPress={() => onChange(null)} /> : null}
    </FieldFrame>
  );
}
