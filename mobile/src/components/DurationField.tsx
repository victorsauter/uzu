import { useMemo, useState } from 'react';

import { formatDuration } from '@/lib/dates';
import { t } from '@/strings';

import { FieldFrame, PickerBox } from './FieldShell';
import { FieldAnchor } from './FormScroll';
import { SelectSheet } from './SelectSheet';

export interface DurationFieldProps {
  /**
   * Given when the field stands on its own line: it then draws its label, its rule (or its error)
   * under it, and the size of a `SelectField`. Without it, it is the compact box of the date row of
   * a walk, whose label and error belong to the row.
   */
  label?: string;
  /** Duration in minutes. */
  value: number;
  onChange: (minutes: number) => void;
  min: number;
  max: number;
  step: number;
  error?: string;
  /** The bounds (« Entre 15 min et 8 h. »): what the sheet says under its title. */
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
 * The one control for a duration (ADR 0077), of a walk and of a care request: a field showing « 1 h »
 * with a chevron (mock-ups « Formulaire »), which opens a `SelectSheet` of the values from `min` to
 * `max` (the app's menu cannot hold the 32 of a walk).
 */
export function DurationField({
  label,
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
  const title = label ?? t.walk.duration;
  const field = (
    <>
      <PickerBox
        compact={label === undefined}
        label={t.walk.pickDuration}
        value={shown}
        icon={label === undefined ? 'chevronField' : 'chevronDown'}
        iconSize={label === undefined ? 'sm' : 'md'}
        error={error}
        accessibilityLabel={`${title} : ${shown}`}
        onPress={() => setOpen(true)}
      />
      {open ? (
        <SelectSheet
          testID="duration-sheet"
          title={title}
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
    </>
  );
  if (label === undefined) return <FieldAnchor name={name}>{field}</FieldAnchor>;
  return (
    <FieldFrame name={name} label={label} error={error} hint={hint}>
      {field}
    </FieldFrame>
  );
}
