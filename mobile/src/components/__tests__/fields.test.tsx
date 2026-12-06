import { fireEvent, render, screen } from '@testing-library/react-native';
import { Platform, StyleSheet } from 'react-native';

import { t } from '@/strings';
import { setFontScale, setFontScaleLive } from '@/test/fontScale';
import { renderWithTheme } from '@/test/render';
import { darkTheme, lightTheme, ThemeProvider, touchTarget } from '@/theme';

import { DateField } from '../DateField';
import { DateTimeField } from '../DateTimeField';
import { FieldRow } from '../FieldShell';
import { SelectField } from '../SelectField';
import { Stepper } from '../Stepper';
import { SwitchRow, switchThumbColor } from '../SwitchRow';
import { TextField } from '../TextField';

// The native picker is replaced by components that record what they receive.
const mockPicker = jest.fn((_props: Record<string, unknown>) => null);
const mockOpenDialog = jest.fn();
jest.mock('@react-native-community/datetimepicker', () => ({
  __esModule: true,
  default: (props: Record<string, unknown>) => mockPicker(props),
  DateTimePickerAndroid: { open: (props: unknown) => mockOpenDialog(props) },
}));

beforeEach(() => {
  mockPicker.mockClear();
  mockOpenDialog.mockClear();
});

type Styled = { props: { style?: unknown } };
const flat = (node: Styled) => StyleSheet.flatten(node.props.style as never);

/** The box of a field: the closest ancestor (or the node itself) that has a minimum height. */
function boxOf(node: { parent: unknown }): Record<string, unknown> {
  let current = node as { parent: unknown; props?: { style?: unknown } } | null;
  while (current) {
    const style = current.props?.style ? flat(current as Styled) : undefined;
    if (style && style.minHeight !== undefined) return style as Record<string, unknown>;
    current = current.parent as typeof current;
  }
  throw new Error('no box found');
}

describe('TextField', () => {
  it('draws the box of the charter: 52, radius 12, border 1.5, surface fill', async () => {
    await renderWithTheme(<TextField label="Titre" value="" onChangeText={() => {}} />);
    expect(flat(screen.getByLabelText('Titre'))).toMatchObject({
      minHeight: lightTheme.controlHeights.lg,
      borderRadius: lightTheme.radii.md,
      borderWidth: lightTheme.borderWidths.control,
      borderColor: lightTheme.colors.border,
      backgroundColor: lightTheme.colors.surface,
    });
  });

  it('insets the text by 14 and, on one line, keeps the 52 high box with its text centred', async () => {
    await renderWithTheme(
      <TextField label="Description" value="" lines={1} onChangeText={() => {}} multiline />,
    );
    const style = flat(screen.getByLabelText('Description'));
    expect(style).toMatchObject({
      minHeight: lightTheme.controlHeights.lg,
      paddingHorizontal: lightTheme.fieldBox.paddingHorizontal,
    });
    // The vertical padding is what is left of the 52 around one line of text and the borders.
    const { lineHeight } = lightTheme.typography.body;
    const border = lightTheme.borderWidths.control;
    expect(style.paddingVertical).toBe(
      (lightTheme.controlHeights.lg - lineHeight - 2 * border) / 2,
    );
  });

  it('takes its colours from the dark theme', async () => {
    await renderWithTheme(<TextField label="Titre" value="" onChangeText={() => {}} />, 'dark');
    expect(flat(screen.getByLabelText('Titre'))).toMatchObject({
      borderColor: darkTheme.colors.border,
      backgroundColor: darkTheme.colors.surface,
    });
  });

  it('turns the border to primary on focus and back on blur', async () => {
    await renderWithTheme(<TextField label="Titre" value="" onChangeText={() => {}} />);
    const input = () => screen.getByLabelText('Titre');
    await fireEvent(input(), 'focus');
    expect(flat(input()).borderColor).toBe(lightTheme.colors.primary);
    await fireEvent(input(), 'blur');
    expect(flat(input()).borderColor).toBe(lightTheme.colors.border);
  });

  it('shows the helper under the field, and the error in its place', async () => {
    const { unmount } = await renderWithTheme(
      <TextField label="Titre" hint="Entre 3 et 80 caractères." value="" onChangeText={() => {}} />,
    );
    expect(screen.getByText('Entre 3 et 80 caractères.')).toBeTruthy();
    expect(flat(screen.getByText('Entre 3 et 80 caractères.')).color).toBe(
      lightTheme.colors.textMuted,
    );
    await unmount();

    await renderWithTheme(
      <TextField
        label="Titre"
        hint="Entre 3 et 80 caractères."
        error={t.common.required}
        value=""
        onChangeText={() => {}}
      />,
    );
    expect(screen.queryByText('Entre 3 et 80 caractères.')).toBeNull();
    expect(screen.getByText(t.common.required)).toBeTruthy();
  });

  it('draws the error in danger with a danger border', async () => {
    await renderWithTheme(
      <TextField label="Titre" error={t.common.required} value="" onChangeText={() => {}} />,
    );
    expect(flat(screen.getByText(t.common.required))).toMatchObject({
      color: lightTheme.colors.danger,
    });
    expect(flat(screen.getByLabelText('Titre')).borderColor).toBe(lightTheme.colors.danger);
  });

  it('shows « Facultatif » at the right of the label line only when optional', async () => {
    const { unmount } = await renderWithTheme(
      <TextField label="Description" value="" onChangeText={() => {}} />,
    );
    expect(screen.queryByText(t.common.optional)).toBeNull();
    await unmount();

    await renderWithTheme(
      <TextField label="Description" optional value="" onChangeText={() => {}} />,
    );
    expect(t.common.optional).toBe('Facultatif');
    expect(flat(screen.getByText(t.common.optional))).toMatchObject({
      color: lightTheme.colors.textMuted,
      fontSize: lightTheme.typography.caption.fontSize,
    });
  });

  it('starts at three lines when multiline, with the same border and radius', async () => {
    await renderWithTheme(
      <>
        <TextField label="Nom" value="" onChangeText={() => {}} />
        <TextField label="Description" multiline value="" onChangeText={() => {}} />
      </>,
    );
    const single = flat(screen.getByLabelText('Nom'));
    const multi = flat(screen.getByLabelText('Description'));
    const threeLines =
      lightTheme.typography.body.lineHeight * 3 +
      lightTheme.spacing.sm * 2 +
      lightTheme.borderWidths.control * 2;
    expect(multi.minHeight).toBeGreaterThanOrEqual(threeLines);
    expect(multi.minHeight).toBeGreaterThan(single.minHeight as number);
    expect(multi).toMatchObject({
      borderRadius: single.borderRadius,
      borderWidth: single.borderWidth,
    });
    expect(multi).not.toHaveProperty('height');
  });
});

describe('TextField multiline placeholder', () => {
  // The drawn placeholder is hidden from screen readers on purpose.
  const hidden = { includeHiddenElements: true };
  const placeholder = 'Le parcours, le rythme, ce qu’il faut savoir à propos de cette balade';

  it('draws the placeholder itself, as text that wraps, so that it is not cut to one line', async () => {
    await renderWithTheme(
      <TextField
        label="Description"
        multiline
        placeholder={placeholder}
        value=""
        onChangeText={() => {}}
      />,
    );
    const drawn = screen.getByTestId('text-field-placeholder', hidden);
    expect(drawn).toHaveTextContent(placeholder);
    // A `Text` without a line limit wraps; the native placeholder is hidden so it is not drawn twice.
    expect(screen.getByText(placeholder, hidden).props.numberOfLines).toBeUndefined();
    expect(screen.getByLabelText('Description').props.placeholderTextColor).toBe('transparent');
    // Decorative for screen readers (the field has its label) and never takes the touch.
    expect(drawn.props.pointerEvents).toBe('none');
    expect(drawn.props.accessibilityElementsHidden).toBe(true);
  });

  it('goes away once there is text, and comes back when it is erased', async () => {
    const field = (value: string) => (
      <ThemeProvider scheme="light">
        <TextField
          label="Description"
          multiline
          placeholder={placeholder}
          value={value}
          onChangeText={() => {}}
        />
      </ThemeProvider>
    );
    const { rerender } = await render(field(''));
    expect(screen.queryByTestId('text-field-placeholder', hidden)).toBeTruthy();
    await rerender(field('Un tour'));
    expect(screen.queryByTestId('text-field-placeholder', hidden)).toBeNull();
    await rerender(field(''));
    expect(screen.queryByTestId('text-field-placeholder', hidden)).toBeTruthy();
    await rerender(field('Un tour'));
    expect(screen.queryByTestId('text-field-placeholder', hidden)).toBeNull();
  });

  it('follows what is typed in an uncontrolled field', async () => {
    await renderWithTheme(<TextField label="Description" multiline placeholder={placeholder} />);
    await fireEvent.changeText(screen.getByLabelText('Description'), 'Un tour');
    expect(screen.queryByTestId('text-field-placeholder', hidden)).toBeNull();
  });

  it('leaves a single-line field to the native placeholder', async () => {
    await renderWithTheme(
      <TextField label="Titre" placeholder="Par exemple" value="" onChangeText={() => {}} />,
    );
    expect(screen.queryByTestId('text-field-placeholder', hidden)).toBeNull();
    expect(screen.getByLabelText('Titre').props.placeholderTextColor).toBe(
      lightTheme.colors.textMuted,
    );
  });
});

describe('DateField', () => {
  it('is a button drawn as a field with a calendar, naming its label and value', async () => {
    await renderWithTheme(
      <DateField
        label="Date de naissance"
        value={new Date(2020, 2, 4)}
        onChange={() => {}}
        pickLabel="Choisir la date"
        clearLabel="Effacer"
      />,
    );
    const field = screen.getByRole('button', { name: /Date de naissance : / });
    expect(flat(field)).toMatchObject({
      minHeight: lightTheme.controlHeights.lg,
      borderRadius: lightTheme.radii.md,
      borderWidth: lightTheme.borderWidths.control,
    });
    expect(screen.getByRole('button', { name: 'Effacer' })).toBeTruthy();
  });

  it('shows the pick label as a placeholder while empty, with « Facultatif », hint and error', async () => {
    await renderWithTheme(
      <DateField
        label="Jusqu’au"
        optional
        value={null}
        onChange={() => {}}
        pickLabel="Choisir une date de fin"
        clearLabel="Sans date de fin"
        error="La fin doit être après le début."
      />,
    );
    expect(screen.getByRole('button', { name: 'Jusqu’au : Choisir une date de fin' })).toBeTruthy();
    expect(flat(screen.getByText('Choisir une date de fin')).color).toBe(
      lightTheme.colors.textMuted,
    );
    expect(screen.getByText(t.common.optional)).toBeTruthy();
    expect(screen.getByText('La fin doit être après le début.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Sans date de fin' })).toBeNull();
    expect(flat(screen.getByRole('button', { name: /Jusqu’au/ })).borderColor).toBe(
      lightTheme.colors.danger,
    );
  });

  it('opens the inline calendar on iOS', async () => {
    await renderWithTheme(
      <DateField
        label="Date"
        value={null}
        onChange={() => {}}
        pickLabel="Choisir la date"
        clearLabel="Effacer"
      />,
    );
    expect(mockPicker).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByRole('button', { name: 'Date : Choisir la date' }));
    expect(mockPicker.mock.calls.at(-1)![0]).toMatchObject({ mode: 'date', display: 'inline' });
    expect(mockOpenDialog).not.toHaveBeenCalled();
  });

  it('opens the system dialog on Android', async () => {
    const original = Platform.OS;
    Platform.OS = 'android';
    try {
      await renderWithTheme(
        <DateField
          label="Date"
          value={null}
          onChange={() => {}}
          pickLabel="Choisir la date"
          clearLabel="Effacer"
        />,
      );
      await fireEvent.press(screen.getByRole('button', { name: 'Date : Choisir la date' }));
      expect(mockOpenDialog).toHaveBeenCalledWith(expect.objectContaining({ mode: 'date' }));
      expect(mockPicker).not.toHaveBeenCalled();
    } finally {
      Platform.OS = original;
    }
  });
});

describe('DateTimeField', () => {
  const field = (
    <DateTimeField
      label="Date et heure"
      value={new Date(2026, 10, 25, 10, 0)}
      onChange={() => {}}
      dateA11yLabel="Choisir la date"
      timeA11yLabel="Choisir l’heure"
    />
  );

  it('draws the day and the time as two fields of 52, each with its icon, side by side', async () => {
    setFontScale(1);
    await renderWithTheme(field);
    for (const name of [/Choisir la date : /, /Choisir l’heure : 10:00/]) {
      expect(flat(screen.getByRole('button', { name })).minHeight).toBe(
        lightTheme.controlHeights.lg,
      );
    }
    const row = flat(screen.getByTestId('date-time-row'));
    expect(row.flexDirection).toBe('row');
  });

  it('opens the calendar for the day and the time wheel for the time on iOS', async () => {
    await renderWithTheme(field);
    await fireEvent.press(screen.getByRole('button', { name: /Choisir la date/ }));
    expect(mockPicker.mock.calls.at(-1)![0]).toMatchObject({ mode: 'date', display: 'inline' });
    await fireEvent.press(screen.getByRole('button', { name: /Choisir l’heure/ }));
    expect(mockPicker.mock.calls.at(-1)![0]).toMatchObject({ mode: 'time', display: 'spinner' });
  });

  it('gives each of the two fields half of the line', async () => {
    await renderWithTheme(field);
    const shares = screen
      .getByTestId('date-time-row')
      .children.map((child) => flat(child as never).flex);
    expect(shares).toEqual([1, 1]);
  });
});

describe('FieldRow', () => {
  it('puts fields on one line and stacks them at 130 % text', async () => {
    setFontScale(1);
    await renderWithTheme(
      <FieldRow testID="row">
        <TextField label="A" value="" onChangeText={() => {}} />
        <TextField label="B" value="" onChangeText={() => {}} />
      </FieldRow>,
    );
    expect(flat(screen.getByTestId('row')).flexDirection).toBe('row');
    await setFontScaleLive(1.3);
    expect(flat(screen.getByTestId('row')).flexDirection).toBe('column');
  });
});

describe('SelectField', () => {
  it('is a button reading the label and the value together, and calls onPress', async () => {
    const onPress = jest.fn();
    await renderWithTheme(
      <SelectField label="Gabarit" value="Moyen" onPress={onPress} hint="Un seul choix." />,
    );
    const field = screen.getByRole('button', { name: 'Gabarit : Moyen' });
    expect(flat(field)).toMatchObject({
      minHeight: lightTheme.controlHeights.lg,
      borderRadius: lightTheme.radii.md,
      borderColor: lightTheme.colors.border,
    });
    expect(screen.getByText('Un seul choix.')).toBeTruthy();
    await fireEvent.press(field);
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('shows its placeholder in textMuted without a value, and the error in danger', async () => {
    await renderWithTheme(
      <SelectField
        label="Gabarit"
        placeholder="Choisir un gabarit"
        optional
        error={t.common.required}
        onPress={() => {}}
      />,
    );
    expect(screen.getByRole('button', { name: 'Gabarit : Choisir un gabarit' })).toBeTruthy();
    expect(flat(screen.getByText('Choisir un gabarit')).color).toBe(lightTheme.colors.textMuted);
    expect(screen.getByText(t.common.optional)).toBeTruthy();
    expect(flat(screen.getByText(t.common.required)).color).toBe(lightTheme.colors.danger);
    expect(flat(screen.getByRole('button')).borderColor).toBe(lightTheme.colors.danger);
  });

  it('ignores a press when disabled', async () => {
    const onPress = jest.fn();
    await renderWithTheme(<SelectField label="Gabarit" value="Moyen" disabled onPress={onPress} />);
    const field = screen.getByRole('button', { name: 'Gabarit : Moyen' });
    expect(field).toBeDisabled();
    await fireEvent.press(field);
    expect(onPress).not.toHaveBeenCalled();
  });

  it('grows with enlarged text instead of cutting the value', async () => {
    setFontScale(1);
    await renderWithTheme(<SelectField label="Gabarit" value="Moyen" onPress={() => {}} />);
    const normal = flat(screen.getByRole('button')).minHeight as number;
    await setFontScaleLive(2.5);
    expect(flat(screen.getByRole('button')).minHeight).toBeGreaterThan(normal);
    expect(screen.getByText('Moyen').props.numberOfLines).toBeUndefined();
  });
});

describe('Stepper', () => {
  const renderStepper = (value: number, onChange = jest.fn(), error?: string) =>
    renderWithTheme(
      <Stepper
        label="Nombre maximum de chiens"
        value={value}
        onChange={onChange}
        min={2}
        max={10}
        hint="Entre 2 et 10."
        error={error}
      />,
    );

  it('holds the value in a 52 field with two buttons of 44 holding a disc of 36, and their French labels', async () => {
    await renderStepper(5);
    const less = screen.getByRole('button', { name: 'Diminuer nombre maximum de chiens' });
    const more = screen.getByRole('button', { name: 'Augmenter nombre maximum de chiens' });
    for (const button of [less, more]) {
      expect(flat(button)).toMatchObject({
        width: lightTheme.controlHeights.md,
        height: lightTheme.controlHeights.md,
      });
    }
    for (const id of ['stepper-disc-minus', 'stepper-disc-plus']) {
      expect(flat(screen.getByTestId(id))).toMatchObject({
        width: lightTheme.walkForm.stepperDisc,
        height: lightTheme.walkForm.stepperDisc,
        borderRadius: lightTheme.radii.pill,
        backgroundColor: lightTheme.colors.primarySoft,
      });
    }
    // The touch target is the platform's: 44 drawn plus the slop that makes up the difference.
    expect(
      lightTheme.controlHeights.md + 2 * (more.props.hitSlop as number),
    ).toBeGreaterThanOrEqual(touchTarget);
    const value = screen.getByRole('adjustable', { name: 'Nombre maximum de chiens' });
    expect(value).toHaveAccessibilityValue({ text: '5' });
    expect(boxOf(value)).toMatchObject({
      minHeight: lightTheme.controlHeights.lg,
      borderWidth: lightTheme.borderWidths.control,
    });
    expect(screen.getByText('Entre 2 et 10.')).toBeTruthy();
  });

  it('changes the value by one step', async () => {
    const onChange = jest.fn();
    await renderStepper(5, onChange);
    await fireEvent.press(screen.getByRole('button', { name: /Augmenter/ }));
    expect(onChange).toHaveBeenLastCalledWith(6);
    await fireEvent.press(screen.getByRole('button', { name: /Diminuer/ }));
    expect(onChange).toHaveBeenLastCalledWith(4);
  });

  it('disables the button at each bound', async () => {
    const onChange = jest.fn();
    const { unmount } = await renderStepper(2, onChange);
    expect(screen.getByRole('button', { name: /Diminuer/ })).toBeDisabled();
    expect(screen.getByRole('button', { name: /Augmenter/ })).toBeEnabled();
    await fireEvent.press(screen.getByRole('button', { name: /Diminuer/ }));
    expect(onChange).not.toHaveBeenCalled();
    await unmount();

    await renderStepper(10, onChange);
    expect(screen.getByRole('button', { name: /Augmenter/ })).toBeDisabled();
    expect(flat(screen.getByTestId('stepper-disc-plus')).backgroundColor).toBe(
      lightTheme.colors.surfaceMuted,
    );
  });

  it('is adjustable with the screen reader actions', async () => {
    const onChange = jest.fn();
    await renderStepper(5, onChange);
    const value = screen.getByRole('adjustable', { name: 'Nombre maximum de chiens' });
    await fireEvent(value, 'accessibilityAction', { nativeEvent: { actionName: 'increment' } });
    expect(onChange).toHaveBeenLastCalledWith(6);
    await fireEvent(value, 'accessibilityAction', { nativeEvent: { actionName: 'decrement' } });
    expect(onChange).toHaveBeenLastCalledWith(4);
  });

  it('replaces the helper with the error and draws a danger border', async () => {
    await renderStepper(5, jest.fn(), t.common.required);
    expect(screen.queryByText('Entre 2 et 10.')).toBeNull();
    expect(flat(screen.getByText(t.common.required)).color).toBe(lightTheme.colors.danger);
    const value = screen.getByRole('adjustable', { name: 'Nombre maximum de chiens' });
    expect(boxOf(value).borderColor).toBe(lightTheme.colors.danger);
  });
});

describe('SwitchRow', () => {
  it('is at least 56 high, with the label in body and the helper in caption under it', async () => {
    await renderWithTheme(
      <SwitchRow
        label="Répéter chaque semaine"
        description="La balade revient chaque semaine."
        value={false}
        onValueChange={() => {}}
      />,
    );
    const toggle = screen.getByRole('switch', { name: 'Répéter chaque semaine' });
    expect(toggle).not.toBeChecked();
    expect(boxOf(toggle).minHeight).toBe(lightTheme.rowHeights.md);
    expect(flat(screen.getByText('Répéter chaque semaine')).fontSize).toBe(
      lightTheme.typography.body.fontSize,
    );
    expect(flat(screen.getByText('La balade revient chaque semaine.')).fontSize).toBe(
      lightTheme.typography.caption.fontSize,
    );
  });

  it('gives the Android switch its own thumb colours, so the system blue never shows', () => {
    const original = Platform.OS;
    try {
      Platform.OS = 'android';
      expect(switchThumbColor(lightTheme.colors, true)).toBe(lightTheme.colors.onPrimary);
      expect(switchThumbColor(lightTheme.colors, false)).toBe(lightTheme.colors.textMuted);
      // iOS keeps its white knob.
      Platform.OS = 'ios';
      expect(switchThumbColor(lightTheme.colors, true)).toBeUndefined();
    } finally {
      Platform.OS = original;
    }
  });

  it('draws the field variant as a bordered 56 high box with the helper under the box', async () => {
    await renderWithTheme(
      <SwitchRow
        variant="field"
        label="Répéter chaque semaine"
        description="La balade revient chaque semaine."
        value={false}
        onValueChange={() => {}}
      />,
    );
    const box = boxOf(screen.getByText('Répéter chaque semaine'));
    expect(box).toMatchObject({
      minHeight: lightTheme.rowHeights.md,
      borderRadius: lightTheme.radii.md,
      borderWidth: lightTheme.borderWidths.control,
      borderColor: lightTheme.colors.border,
      backgroundColor: lightTheme.colors.surface,
      paddingHorizontal: lightTheme.fieldBox.paddingHorizontal,
    });
    // The helper is not inside the box.
    expect(screen.getByText('La balade revient chaque semaine.')).toBeTruthy();
    expect(() => boxOf(screen.getByText('La balade revient chaque semaine.'))).toThrow(
      'no box found',
    );
  });

  it('toggles the field variant from the row', async () => {
    const onValueChange = jest.fn();
    await renderWithTheme(
      <SwitchRow
        variant="field"
        label="Répéter chaque semaine"
        value={false}
        onValueChange={onValueChange}
      />,
    );
    await fireEvent.press(screen.getByText('Répéter chaque semaine'));
    expect(onValueChange).toHaveBeenCalledWith(true);
  });

  it('draws its own 51 by 31 switch on Android in the field variant', async () => {
    const original = Platform.OS;
    try {
      Platform.OS = 'android';
      await renderWithTheme(
        <SwitchRow variant="field" label="Répéter" value onValueChange={() => {}} />,
      );
      const track = screen.getByRole('switch', { name: 'Répéter' });
      expect(flat(track)).toMatchObject({
        width: lightTheme.walkForm.switchTrack.width,
        height: lightTheme.walkForm.switchTrack.height,
        backgroundColor: lightTheme.colors.primary,
      });
      expect(track).toBeChecked();
    } finally {
      Platform.OS = original;
    }
  });

  it('exposes the state to screen readers', async () => {
    await renderWithTheme(<SwitchRow label="Notifications" value onValueChange={() => {}} />);
    expect(screen.getByRole('switch', { name: 'Notifications' })).toBeChecked();
  });

  it('toggles from the switch and from the whole row', async () => {
    const onValueChange = jest.fn();
    await renderWithTheme(
      <SwitchRow label="Notifications" value={false} onValueChange={onValueChange} />,
    );
    await fireEvent(screen.getByRole('switch', { name: 'Notifications' }), 'valueChange', true);
    expect(onValueChange).toHaveBeenLastCalledWith(true);
    await fireEvent.press(screen.getByText('Notifications'));
    expect(onValueChange).toHaveBeenLastCalledWith(true);
  });

  it('turns an enabled one off when the row is pressed', async () => {
    const onValueChange = jest.fn();
    await renderWithTheme(<SwitchRow label="Notifications" value onValueChange={onValueChange} />);
    await fireEvent.press(screen.getByText('Notifications'));
    expect(onValueChange).toHaveBeenCalledWith(false);
  });

  it('does nothing when disabled', async () => {
    const onValueChange = jest.fn();
    await renderWithTheme(
      <SwitchRow label="Notifications" value={false} disabled onValueChange={onValueChange} />,
    );
    await fireEvent.press(screen.getByText('Notifications'));
    expect(onValueChange).not.toHaveBeenCalled();
    expect(screen.getByRole('switch', { name: 'Notifications' })).toBeDisabled();
  });

  it('keeps its label whole at enlarged text', async () => {
    setFontScale(2.5);
    await renderWithTheme(
      <SwitchRow
        label="Répéter chaque semaine, sans date de fin"
        value={false}
        onValueChange={() => {}}
      />,
    );
    expect(
      screen.getByText('Répéter chaque semaine, sans date de fin').props.numberOfLines,
    ).toBeUndefined();
  });
});
