import { useState } from 'react';
import { TextInput, type TextInputProps } from 'react-native';

import { FieldFrame, fieldBorderColor, useFieldBox } from './FieldShell';

export interface TextFieldProps extends Omit<TextInputProps, 'style'> {
  label: string;
  /** Shows « Facultatif » at the right of the label line. */
  optional?: boolean;
  /** Error message shown under the field (French, from the strings module). */
  error?: string;
  /** Help text shown under the field when there is no error: a rule, not an example. */
  hint?: string;
  /** Name in the form's errors, to scroll to it when it is the first in error. */
  name?: string;
}

/**
 * Text field (charter 4.10): label above, box of at least 52 (three lines when multiline, then it
 * grows with its text), border `primary` on focus and `danger` on error, helper text replaced by the
 * error. The placeholder is an example.
 */
export function TextField({
  label,
  optional,
  error,
  hint,
  name,
  multiline,
  onFocus,
  onBlur,
  ...props
}: TextFieldProps) {
  const { theme, box } = useFieldBox();
  const { colors, typography } = theme;
  const [focused, setFocused] = useState(false);

  return (
    <FieldFrame name={name} label={label} optional={optional} error={error} hint={hint}>
      <TextInput
        accessibilityLabel={label}
        accessibilityHint={error ?? hint}
        placeholderTextColor={colors.textMuted}
        multiline={multiline}
        textAlignVertical={multiline ? 'top' : 'center'}
        onFocus={(event) => {
          setFocused(true);
          onFocus?.(event);
        }}
        onBlur={(event) => {
          setFocused(false);
          onBlur?.(event);
        }}
        style={[
          typography.body,
          box({ borderColor: fieldBorderColor(colors, { error, focused }), multiline }),
          { color: colors.text },
        ]}
        {...props}
      />
    </FieldFrame>
  );
}
