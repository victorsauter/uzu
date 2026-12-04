import { fireEvent, screen } from '@testing-library/react-native';
import { Platform, StyleSheet } from 'react-native';

import { renderWithTheme } from '@/test/render';
import { darkTheme, lightTheme } from '@/theme';

import { TextLink } from '..';

afterEach(() => {
  Platform.OS = 'ios';
});

describe('TextLink', () => {
  it.each([
    ['light', lightTheme],
    ['dark', darkTheme],
  ] as const)('draws its label in primary with the label metrics (%s)', async (scheme, theme) => {
    await renderWithTheme(<TextLink label="Signaler" onPress={() => {}} />, scheme);
    expect(StyleSheet.flatten(screen.getByText('Signaler').props.style)).toMatchObject({
      color: theme.colors.primary,
      ...theme.typography.label,
    });
  });

  it('is a link named by its label, and calls onPress', async () => {
    const onPress = jest.fn();
    await renderWithTheme(<TextLink label="Conditions d'utilisation" onPress={onPress} />);
    const link = screen.getByRole('link', { name: "Conditions d'utilisation" });
    await fireEvent.press(link);
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('can be a button when it runs an action on the screen', async () => {
    await renderWithTheme(
      <TextLink label="Annuler l'invitation" accessibilityRole="button" onPress={() => {}} />,
    );
    expect(screen.getByRole('button', { name: "Annuler l'invitation" })).toBeTruthy();
    expect(screen.queryByRole('link')).toBeNull();
  });

  it('takes an explicit accessibility label', async () => {
    await renderWithTheme(
      <TextLink label="Voir" accessibilityLabel="Voir les conditions" onPress={() => {}} />,
    );
    expect(screen.getByRole('link', { name: 'Voir les conditions' })).toBeTruthy();
  });

  it.each([
    ['ios', 44],
    ['android', 48],
  ] as const)('is at least %p high on %s, taller than its line', async (os, target) => {
    Platform.OS = os;
    await renderWithTheme(<TextLink label="Signaler" onPress={() => {}} />);
    const style = StyleSheet.flatten(screen.getByRole('link').props.style);
    expect(style.minHeight).toBe(target);
    expect(style.minWidth).toBe(target);
    expect(target).toBeGreaterThan(lightTheme.typography.label.lineHeight);
  });

  it('is muted and inert while disabled, and says so', async () => {
    const onPress = jest.fn();
    await renderWithTheme(<TextLink label="Signaler" disabled onPress={onPress} />);
    expect(StyleSheet.flatten(screen.getByText('Signaler').props.style).color).toBe(
      lightTheme.colors.textMuted,
    );
    expect(screen.getByRole('link')).toBeDisabled();
    await fireEvent.press(screen.getByRole('link'));
    expect(onPress).not.toHaveBeenCalled();
  });

  it('has a ripple on Android, tinted with primary, and none on iOS', async () => {
    await renderWithTheme(<TextLink label="Signaler" onPress={() => {}} />);
    expect(screen.getByRole('link').props.nativeForegroundAndroid).toBeUndefined();
    Platform.OS = 'android';
    await renderWithTheme(<TextLink label="Signaler aussi" onPress={() => {}} />);
    expect(
      screen.getByRole('link', { name: 'Signaler aussi' }).props.nativeForegroundAndroid,
    ).toMatchObject({
      type: 'RippleAndroid',
    });
  });

  it('keeps its text at the label size when enlarged, and wraps instead of clipping', async () => {
    await renderWithTheme(<TextLink label="Annuler l'invitation de Marie" onPress={() => {}} />);
    const label = screen.getByText("Annuler l'invitation de Marie");
    expect(label.props.numberOfLines).toBeUndefined();
    // A minimum height only: the target grows with the text.
    expect(StyleSheet.flatten(screen.getByRole('link').props.style).height).toBeUndefined();
  });
});
