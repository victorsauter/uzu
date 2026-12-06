import { useState } from 'react';
import { TextInput, View, type TextInputProps } from 'react-native';

import { Text } from './Text';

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
  /**
   * With `multiline`: the lines the box starts at (3 by default). One line is a 52 field that grows
   * as the text does (the description and the rules of a walk), its placeholder kept on one line.
   */
  lines?: number;
}

/**
 * Text field (charter 4.10): label above, box of at least 52 (three lines when multiline, then it
 * grows with its text), border `primary` on focus and `danger` on error, helper text replaced by the
 * error. The placeholder is an example.
 *
 * A multiline placeholder is drawn by the field itself: the native one is cut to a single line with
 * an ellipsis (seen on iOS at 130 % text), so the input keeps it as its accessibility value only and
 * a `Text` over the first lines wraps it like any text.
 */
export function TextField({
  label,
  optional,
  error,
  hint,
  name,
  multiline,
  lines,
  onFocus,
  onBlur,
  ...props
}: TextFieldProps) {
  const { theme, box } = useFieldBox();
  const { colors, typography, borderWidths, fieldBox } = theme;
  const [focused, setFocused] = useState(false);
  const [typed, setTyped] = useState(props.defaultValue ?? '');
  const text = props.value ?? typed;
  const wrapsPlaceholder = Boolean(multiline && props.placeholder);
  const boxStyle = box({
    borderColor: fieldBorderColor(colors, { error, focused }),
    multiline,
    lines,
  });

  return (
    <FieldFrame name={name} label={label} optional={optional} error={error} hint={hint}>
      <View>
        <TextInput
          accessibilityLabel={label}
          accessibilityHint={error ?? hint}
          placeholderTextColor={wrapsPlaceholder ? 'transparent' : colors.textMuted}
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
          style={[typography.body, boxStyle, { color: colors.text }]}
          {...props}
          onChangeText={(next) => {
            setTyped(next);
            props.onChangeText?.(next);
          }}
        />
        {wrapsPlaceholder && text.length === 0 ? (
          <View
            testID="text-field-placeholder"
            pointerEvents="none"
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
            style={{
              position: 'absolute',
              top: borderWidths.control + boxStyle.paddingVertical,
              left: borderWidths.control + fieldBox.paddingHorizontal,
              right: borderWidths.control + fieldBox.paddingHorizontal,
            }}
          >
            <Text color="textMuted" numberOfLines={lines === 1 ? 1 : undefined}>
              {props.placeholder}
            </Text>
          </View>
        ) : null}
      </View>
    </FieldFrame>
  );
}
