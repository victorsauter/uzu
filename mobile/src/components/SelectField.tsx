import { FieldFrame, PickerBox } from './FieldShell';

export interface SelectFieldProps {
  label: string;
  /** The chosen value as text, or `undefined` while nothing is chosen. */
  value?: string;
  /** Shown in `textMuted` while there is no value. */
  placeholder?: string;
  /** Opens the caller's menu or sheet. */
  onPress: () => void;
  /** Shows « Facultatif » at the right of the label line. */
  optional?: boolean;
  error?: string;
  hint?: string;
  disabled?: boolean;
  /** Name in the form's errors, to scroll to it when it is the first in error. */
  name?: string;
}

/**
 * A field that shows a choice and opens the caller's menu or sheet: drawn like a text field with a
 * chevron at the right (charter 4.10). A button for screen readers, read as « label : value ».
 */
export function SelectField({
  label,
  value,
  placeholder,
  onPress,
  optional,
  error,
  hint,
  disabled,
  name,
}: SelectFieldProps) {
  return (
    <FieldFrame name={name} label={label} optional={optional} error={error} hint={hint}>
      <PickerBox
        label={label}
        value={value}
        placeholder={placeholder}
        icon="chevronDown"
        error={error}
        disabled={disabled}
        onPress={onPress}
      />
    </FieldFrame>
  );
}
