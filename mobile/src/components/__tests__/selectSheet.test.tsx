import { fireEvent, screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import type { ReactElement } from 'react';

import { renderWithTheme as renderThemed } from '@/test/render';
import { darkTheme, lightTheme } from '@/theme';

import { DurationField, durationOptions } from '../DurationField';
import { SelectSheet } from '../SelectSheet';
import { WalkPreview } from '../WalkPreview';

/** A sheet reads the safe area: the tests give it the metrics of a phone. */
function renderWithTheme(ui: ReactElement, scheme: 'light' | 'dark' = 'light') {
  return renderThemed(
    <SafeAreaProvider
      initialMetrics={{
        frame: { x: 0, y: 0, width: 390, height: 844 },
        insets: { top: 47, left: 0, right: 0, bottom: 34 },
      }}
    >
      {ui}
    </SafeAreaProvider>,
    scheme,
  );
}

const flat = (node: { props: { style?: unknown } }) =>
  StyleSheet.flatten(node.props.style as never);

describe('SelectSheet', () => {
  const options = [
    { value: 1, label: 'Un' },
    { value: 2, label: 'Deux' },
    { value: 3, label: 'Trois' },
  ];

  it('lists the options, checks the chosen one and says its hint under the title', async () => {
    await renderWithTheme(
      <SelectSheet
        title="Nombre"
        hint="Entre un et trois."
        options={options}
        value={2}
        onSelect={() => {}}
        onClose={() => {}}
      />,
    );
    expect(screen.getByText('Nombre')).toBeTruthy();
    expect(screen.getByText('Entre un et trois.')).toBeTruthy();
    expect(screen.getAllByRole('menuitem')).toHaveLength(3);
    expect(screen.getByRole('menuitem', { name: 'Deux' })).toBeSelected();
    expect(screen.getByRole('menuitem', { name: 'Un' })).not.toBeSelected();
  });

  it('applies the touched option, and closes from the backdrop without a choice', async () => {
    const onSelect = jest.fn();
    const onClose = jest.fn();
    await renderWithTheme(
      <SelectSheet
        title="Nombre"
        options={options}
        value={1}
        onSelect={onSelect}
        onClose={onClose}
      />,
    );
    await fireEvent.press(screen.getByRole('menuitem', { name: 'Trois' }));
    expect(onSelect).toHaveBeenCalledWith(3);

    await fireEvent.press(screen.getByTestId('select-sheet-backdrop'));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(onSelect).toHaveBeenCalledTimes(1);
  });

  it('closes on the Android back button (the modal request to close)', async () => {
    const onClose = jest.fn();
    await renderWithTheme(
      <SelectSheet
        title="Nombre"
        options={options}
        value={1}
        onSelect={() => {}}
        onClose={onClose}
      />,
    );
    await fireEvent(screen.getByTestId('select-sheet'), 'requestClose');
    expect(onClose).toHaveBeenCalled();
  });

  it('draws an opaque surface with the radius of the sheets', async () => {
    await renderWithTheme(
      <SelectSheet
        title="Nombre"
        options={options}
        value={1}
        onSelect={() => {}}
        onClose={() => {}}
      />,
    );
    const panel = screen.getByLabelText('Nombre');
    expect(flat(panel)).toMatchObject({
      backgroundColor: lightTheme.colors.surface,
      borderTopLeftRadius: lightTheme.radii.xl,
    });
    expect(flat(screen.getByTestId('select-sheet-backdrop')).backgroundColor).toBe(
      lightTheme.sheet.scrim,
    );
  });
});

describe('durationOptions', () => {
  it('goes from the minimum to the maximum by steps: 32 values from 15 min to 8 h', () => {
    const list = durationOptions({ value: 60, min: 15, max: 480, step: 15 });
    expect(list).toHaveLength(32);
    expect(list[0]).toEqual({ value: 15, label: '15 min' });
    expect(list[3]).toEqual({ value: 60, label: '1 h' });
    expect(list[4]).toEqual({ value: 75, label: '1 h 15' });
    expect(list[31]).toEqual({ value: 480, label: '8 h' });
  });

  it('keeps a value that is off the step, in its place, so the sheet shows what is set', () => {
    const list = durationOptions({ value: 100, min: 15, max: 480, step: 15 });
    expect(list).toHaveLength(33);
    const values = list.map((option) => option.value);
    expect(values).toEqual([...values].sort((a, b) => a - b));
    expect(values).toContain(100);
  });
});

describe('DurationField', () => {
  it('shows the duration with a chevron and opens the sheet at the touch', async () => {
    const onChange = jest.fn();
    await renderWithTheme(
      <DurationField value={90} onChange={onChange} min={15} max={480} step={15} />,
    );
    expect(screen.queryByTestId('duration-sheet')).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Durée : 1 h 30' }));
    expect(screen.getByTestId('duration-sheet')).toBeTruthy();
    expect(screen.getByRole('menuitem', { name: '1 h 30' })).toBeSelected();

    await fireEvent.press(screen.getByRole('menuitem', { name: '45 min' }));
    expect(onChange).toHaveBeenCalledWith(45);
    expect(screen.queryByTestId('duration-sheet')).toBeNull();
  });

  it('stands on its own line with its label, its rule under it, then the error in its place', async () => {
    const field = (error?: string) => (
      <DurationField
        label="Durée"
        value={60}
        onChange={() => {}}
        min={15}
        max={180}
        step={15}
        hint="3 h au maximum."
        error={error}
      />
    );
    const { unmount } = await renderWithTheme(field());
    expect(screen.getByText('Durée')).toBeTruthy();
    expect(screen.getByText('3 h au maximum.')).toBeTruthy();
    // The size of the other full-width fields, not the compact box of the walk's date row.
    expect(flat(screen.getByRole('button', { name: 'Durée : 1 h' })).paddingHorizontal).toBe(
      lightTheme.fieldBox.paddingHorizontal,
    );
    await unmount();

    await renderWithTheme(field('Trop long.'));
    expect(screen.getByText('Trop long.')).toBeTruthy();
    expect(screen.queryByText('3 h au maximum.')).toBeNull();
  });

  it('turns its border to the error colour', async () => {
    await renderWithTheme(
      <DurationField
        value={10}
        onChange={() => {}}
        min={15}
        max={480}
        step={15}
        error="Valeur invalide."
      />,
    );
    expect(flat(screen.getByRole('button', { name: 'Durée : 10 min' })).borderColor).toBe(
      lightTheme.colors.danger,
    );
  });
});

describe('WalkPreview', () => {
  it('shows the title and the start with the sticker, in the fawn block of the light theme', async () => {
    await renderWithTheme(
      <WalkPreview title="Tour du lac" when="jeudi 10 décembre à 18:30 · 1 h" />,
    );
    const block = screen.getByTestId('walk-preview');
    expect(flat(block)).toMatchObject({
      backgroundColor: lightTheme.colors.primary,
      minHeight: lightTheme.walkForm.preview.minHeight,
      padding: lightTheme.walkForm.preview.padding,
      borderRadius: lightTheme.radii.xl,
    });
    expect(screen.getByText('Tour du lac')).toBeTruthy();
    expect(screen.getByText('jeudi 10 décembre à 18:30 · 1 h')).toBeTruthy();
    expect(screen.getByText('Aperçu')).toBeTruthy();
    expect(flat(screen.getByText('Tour du lac')).color).toBe(lightTheme.colors.onPrimary);
  });

  it('is the quiet block in dark, with the text colours of the dark theme', async () => {
    await renderWithTheme(
      <WalkPreview title="Tour du lac" when="jeudi 10 décembre à 18:30 · 1 h" />,
      'dark',
    );
    expect(flat(screen.getByTestId('walk-preview')).backgroundColor).toBe(
      darkTheme.colors.primarySoft,
    );
    expect(flat(screen.getByText('Tour du lac')).color).toBe(darkTheme.colors.text);
    expect(flat(screen.getByText('jeudi 10 décembre à 18:30 · 1 h')).color).toBe(
      darkTheme.colors.textMuted,
    );
  });

  it('keeps the title and the date on one line', async () => {
    await renderWithTheme(
      <WalkPreview title="Tour du lac" when="jeudi 10 décembre à 18:30 · 1 h" />,
    );
    expect(screen.getByText('Tour du lac').props.numberOfLines).toBe(1);
    expect(screen.getByText('jeudi 10 décembre à 18:30 · 1 h').props.numberOfLines).toBe(1);
  });
});
