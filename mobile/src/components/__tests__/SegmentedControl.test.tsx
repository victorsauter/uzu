import { fireEvent, screen } from '@testing-library/react-native';
import { useState } from 'react';
import { Platform, processColor, StyleSheet } from 'react-native';
import * as Reanimated from 'react-native-reanimated';

import { withAlpha } from '@/lib/color';
import { haptics } from '@/lib/haptics';
import { renderWithTheme } from '@/test/render';
import { controlHeights, darkColors, lightColors, lightTheme } from '@/theme';

import { SegmentedControl } from '..';

jest.mock('react-native-reanimated', () => {
  const actual =
    jest.requireActual<typeof import('react-native-reanimated')>('react-native-reanimated');
  return { __esModule: true, ...actual, useReducedMotion: jest.fn(() => false) };
});

afterEach(() => {
  Platform.OS = 'ios';
  jest.mocked(Reanimated.useReducedMotion).mockReturnValue(false);
});

const style = (el: { props: { style?: unknown } }) =>
  StyleSheet.flatten(el.props.style as never) as Record<string, unknown>;

/** The style as given, with the transition keys that Reanimated takes out of the rendered one. */
const given = (el: { props: { jestInlineStyle?: unknown } }) =>
  StyleSheet.flatten(el.props.jestInlineStyle as never) as Record<string, unknown>;

const options = [
  { value: 'required', label: 'Laisse obligatoire' },
  { value: 'free', label: 'Liberté possible' },
] as const;

function Controlled() {
  const [value, setValue] = useState<'required' | 'free'>('required');
  return (
    <SegmentedControl
      testID="seg"
      accessibilityLabel="Laisse"
      options={options}
      value={value}
      onChange={setValue}
    />
  );
}

const measure = (width = 300) =>
  fireEvent(screen.getByTestId('seg'), 'layout', { nativeEvent: { layout: { width } } });

describe('SegmentedControl', () => {
  it('draws a track of 44 on surfaceMuted, a capsule with a padding of 4, and segments of 36', async () => {
    await renderWithTheme(<Controlled />);
    expect(style(screen.getByTestId('seg'))).toMatchObject({
      minHeight: controlHeights.md,
      padding: 4,
      borderRadius: 999,
      backgroundColor: lightColors.surfaceMuted,
    });
    expect(style(screen.getByTestId('seg-required')).minHeight).toBe(controlHeights.sm);
    expect(style(screen.getByTestId('seg-free')).flex).toBe(1);
  });

  it('is a radio group of radios with their label and selected state', async () => {
    await renderWithTheme(<Controlled />);
    const group = screen.getByTestId('seg');
    expect(group.props.accessibilityRole).toBe('radiogroup');
    expect(group.props.accessibilityLabel).toBe('Laisse');
    const required = screen.getByRole('radio', { name: 'Laisse obligatoire' });
    const free = screen.getByRole('radio', { name: 'Liberté possible' });
    expect(required).toBeChecked();
    expect(required.props.accessibilityState).toMatchObject({ selected: true });
    expect(free).not.toBeChecked();
    expect(free.props.accessibilityState).toMatchObject({ selected: false });
  });

  it('selects the segment touched, with a selection tick', async () => {
    const tick = jest.spyOn(haptics, 'selection').mockImplementation(() => undefined);
    await renderWithTheme(<Controlled />);
    await fireEvent.press(screen.getByRole('radio', { name: 'Liberté possible' }));
    expect(screen.getByRole('radio', { name: 'Liberté possible' })).toBeChecked();
    expect(screen.getByRole('radio', { name: 'Laisse obligatoire' })).not.toBeChecked();
    expect(tick).toHaveBeenCalledTimes(1);
  });

  it('does nothing, and gives no tick, when the selected segment is touched again', async () => {
    const tick = jest.spyOn(haptics, 'selection').mockImplementation(() => undefined);
    const onChange = jest.fn();
    await renderWithTheme(
      <SegmentedControl
        accessibilityLabel="Laisse"
        options={options}
        value="required"
        onChange={onChange}
      />,
    );
    await fireEvent.press(screen.getByRole('radio', { name: 'Laisse obligatoire' }));
    expect(onChange).not.toHaveBeenCalled();
    expect(tick).not.toHaveBeenCalled();
  });

  it('draws the selected segment warm black with a background label in light', async () => {
    await renderWithTheme(<Controlled />);
    await measure();
    expect(style(screen.getByTestId('seg-selected')).backgroundColor).toBe(lightColors.text);
    expect(style(screen.getByText('Laisse obligatoire')).color).toBe(lightColors.background);
    expect(style(screen.getByText('Liberté possible')).color).toBe(lightColors.text);
  });

  it('draws the same pair as the selected chip in dark: pro and onPro', async () => {
    await renderWithTheme(<Controlled />, 'dark');
    await measure();
    expect(style(screen.getByTestId('seg-selected')).backgroundColor).toBe(darkColors.pro);
    expect(style(screen.getByText('Laisse obligatoire')).color).toBe(darkColors.onPro);
  });

  it('has no shadow and no border', async () => {
    await renderWithTheme(<Controlled />);
    await measure();
    for (const id of ['seg', 'seg-selected']) {
      expect(style(screen.getByTestId(id))).not.toHaveProperty('shadowOpacity');
      expect(style(screen.getByTestId(id))).not.toHaveProperty('borderWidth');
    }
  });

  it('is drawn once measured, a half of the inner width wide, and slides to the segment chosen', async () => {
    await renderWithTheme(<Controlled />);
    expect(screen.queryByTestId('seg-selected')).toBeNull();
    await measure(308);
    const inner = (308 - 2 * 4) / 2;
    expect(given(screen.getByTestId('seg-selected'))).toMatchObject({
      width: inner,
      transform: [{ translateX: 0 }],
      transitionProperty: 'transform',
      transitionDuration: 140,
    });
    await fireEvent.press(screen.getByRole('radio', { name: 'Liberté possible' }));
    expect(given(screen.getByTestId('seg-selected')).transform).toEqual([{ translateX: inner }]);
  });

  it('does not slide with Reduce Motion', async () => {
    jest.mocked(Reanimated.useReducedMotion).mockReturnValue(true);
    await renderWithTheme(<Controlled />);
    await measure();
    expect(given(screen.getByTestId('seg-selected')).transitionDuration).toBe(0);
  });

  it('shares its width between four segments', async () => {
    await renderWithTheme(
      <SegmentedControl
        testID="seg"
        accessibilityLabel="Affichage"
        options={[
          { value: 'a', label: 'A' },
          { value: 'b', label: 'B' },
          { value: 'c', label: 'C' },
          { value: 'd', label: 'D' },
        ]}
        value="c"
        onChange={() => {}}
      />,
    );
    await measure(408);
    expect(given(screen.getByTestId('seg-selected'))).toMatchObject({
      width: 100,
      transform: [{ translateX: 200 }],
    });
  });

  it.each([
    ['ios', 44],
    ['android', 48],
  ] as const)(
    'keeps a touch target of at least %s minimum on each segment',
    async (os, minimum) => {
      Platform.OS = os;
      await renderWithTheme(<Controlled />);
      const slop = screen.getByTestId('seg-required').props.hitSlop as
        { top: number; bottom: number } | undefined;
      expect(controlHeights.sm + (slop?.top ?? 0) + (slop?.bottom ?? 0)).toBeGreaterThanOrEqual(
        minimum,
      );
    },
  );

  it('has no ripple on iOS', async () => {
    await renderWithTheme(<Controlled />);
    expect(screen.getByTestId('seg-free').props.nativeForegroundAndroid).toBeUndefined();
  });

  it('has a ripple inside each segment on Android, in its label colour, clipped to its capsule', async () => {
    Platform.OS = 'android';
    await renderWithTheme(<Controlled />);
    const selected = screen.getByTestId('seg-required');
    const other = screen.getByTestId('seg-free');
    expect(other.props.nativeForegroundAndroid.color).toBe(
      processColor(withAlpha(lightTheme.colors.text, lightTheme.opacity.ripple)),
    );
    expect(selected.props.nativeForegroundAndroid.color).toBe(
      processColor(withAlpha(lightTheme.colors.onPro, lightTheme.opacity.ripple)),
    );
    expect(style(other)).toMatchObject({ overflow: 'hidden', borderRadius: 999 });
  });
});
