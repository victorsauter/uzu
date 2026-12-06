import { useMemo, useState } from 'react';

import { formatDuration } from '@/lib/dates';
import { t } from '@/strings';

import { FieldAnchor } from './FormScroll';
import { PickerBox } from './FieldShell';
import { SelectSheet } from './SelectSheet';

export interface DurationFieldProps {
  /** Duration in minutes. */
  value: number;
  onChange: (minutes: number) => void;
  min: number;
  max: number;
  step: number;
  error?: string;
  /** What the sheet says under its title: the bounds (« Entre 15 min et 8 h. »). */
  hint?: string;
  /** Name in the form's errors, to scroll to it when it is the first in error. */
  name?: string;
}

/**
 * The values a duration may take: from `min` to `max` in steps of `step`, and the current value
 * when it is none of them (a walk saved with another step), so the sheet always shows what is set.
 */
export function durationOptions({
  value,
  min,
  max,
  step,
}: Pick<DurationFieldProps, 'value' | 'min' | 'max' | 'step'>): { value: number; label: string }[] {
  const minutes: number[] = [];
  for (let next = min; next <= max; next += step) minutes.push(next);
  if (!minutes.includes(value)) minutes.push(value);
  return minutes
    .sort((a, b) => a - b)
    .map((next) => ({ value: next, label: formatDuration(next) }));
}

/**
 * The duration of a walk as a picker (mock-ups « Formulaire »): a compact field showing « 1 h » with
 * a chevron, which opens a `SelectSheet` of the values from 15 min to 8 h. It replaces the stepper
 * (decision of the owner, issue #81): the app's menu cannot hold 32 values.
 */
export function DurationField({
  value,
  onChange,
  min,
  max,
  step,
  error,
  hint,
  name,
}: DurationFieldProps) {
  const [open, setOpen] = useState(false);
  const options = useMemo(
    () => durationOptions({ value, min, max, step }),
    [value, min, max, step],
  );
  const shown = formatDuration(value);
  return (
    <FieldAnchor name={name}>
      <PickerBox
        compact
        label={t.walk.pickDuration}
        value={shown}
        icon="chevronField"
        iconSize="sm"
        error={error}
        accessibilityLabel={`${t.walk.duration} : ${shown}`}
        onPress={() => setOpen(true)}
      />
      {open ? (
        <SelectSheet
          testID="duration-sheet"
          title={t.walk.duration}
          hint={hint}
          options={options}
          value={value}
          onSelect={(minutes) => {
            setOpen(false);
            onChange(minutes);
          }}
          onClose={() => setOpen(false)}
        />
      ) : null}
    </FieldAnchor>
  );
}
