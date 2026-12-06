import { act, fireEvent, screen } from '@testing-library/react-native';
import { isGlassEffectAPIAvailable, isLiquidGlassAvailable } from 'expo-glass-effect';
import { Platform, processColor, StyleSheet, Text, View } from 'react-native';

import { withAlpha } from '@/lib/color';
import { iconNodes } from '@/test/nodes';
import { renderWithTheme } from '@/test/render';
import { darkTheme, lightTheme } from '@/theme';

import { IconButton, type IconButtonVariant } from '..';

afterEach(() => {
  Platform.OS = 'ios';
  jest.mocked(isLiquidGlassAvailable).mockReturnValue(false);
  jest.mocked(isGlassEffectAPIAvailable).mockReturnValue(false);
});

const button = () => screen.getByRole('button');
const boxStyle = () => StyleSheet.flatten(button().props.style);
const face = () => screen.getByTestId('ib-face');
const faceStyle = () => StyleSheet.flatten(face().props.style);
/** The circle drawn inside the face. */
const circle = () =>
  StyleSheet.flatten((face().children[0] as unknown as { props: { style: object } }).props.style);

async function renderButton(
  variant: IconButtonVariant,
  scheme: 'light' | 'dark' = 'light',
  extra: Partial<React.ComponentProps<typeof IconButton>> = {},
) {
  await renderWithTheme(
    <IconButton
      testID="ib"
      icon="more"
      variant={variant}
      accessibilityLabel="Plus d'actions"
      onPress={() => {}}
      {...extra}
    />,
    scheme,
  );
}

describe('IconButton variants', () => {
  it.each([
    ['light', lightTheme],
    ['dark', darkTheme],
  ] as const)(
    'tonal: a primarySoft circle of 44, a primary icon of 20 (%s)',
    async (scheme, theme) => {
      await renderButton('tonal', scheme);
      expect(faceStyle()).toMatchObject({ width: 44, height: 44 });
      expect(circle()).toMatchObject({
        width: 44,
        height: 44,
        borderRadius: 22,
        backgroundColor: theme.colors.primarySoft,
      });
      expect(iconNodes()[0]!.props).toMatchObject({
        name: 'ellipsis',
        size: 20,
        tintColor: theme.colors.primary,
      });
    },
  );

  it('compact: a quiet circle of 36 in a box that is the touch target', async () => {
    await renderButton('compact');
    expect(faceStyle()).toMatchObject({ width: 36, height: 36 });
    expect(circle()).toMatchObject({
      borderRadius: 18,
      backgroundColor: lightTheme.colors.surfaceMuted,
    });
    expect(boxStyle()).toMatchObject({ width: 44, height: 44 });
    expect(iconNodes()[0]!.props.size).toBe(20);
  });

  it('plain: no circle, the three dots at 22 in a box of 44 (the « … » of a post)', async () => {
    await renderButton('plain');
    expect(faceStyle()).toMatchObject({ width: 44, height: 44 });
    expect(circle()).not.toHaveProperty('backgroundColor');
    expect(boxStyle()).toMatchObject({ width: 44, height: 44 });
    const dots = screen.getByTestId('glyph-moreMark', { includeHiddenElements: true });
    expect(dots.props).toMatchObject({ width: 22, height: 22 });
    // The system symbol is not drawn: the glyph of the mock-up is.
    expect(iconNodes()).toHaveLength(0);
  });

  it('material on iOS: 44, on glass where the system has it', async () => {
    jest.mocked(isLiquidGlassAvailable).mockReturnValue(true);
    jest.mocked(isGlassEffectAPIAvailable).mockReturnValue(true);
    await renderButton('material');
    expect(faceStyle()).toMatchObject({ width: 44, height: 44 });
    const glass = face().children[0] as { props: Record<string, unknown> };
    expect(glass.props.glassEffectStyle).toEqual({ style: 'regular', animate: true });
    expect(StyleSheet.flatten(glass.props.style as object)).toMatchObject({
      width: 44,
      height: 44,
      borderRadius: 22,
    });
    expect(iconNodes()[0]!.props.tintColor).toBe(lightTheme.colors.primary);
  });

  it('material on Android: 48, an opaque circle with the floating shadow', async () => {
    Platform.OS = 'android';
    await renderButton('material');
    expect(faceStyle()).toMatchObject({ width: 48, height: 48 });
    expect(circle()).toMatchObject({
      width: 48,
      height: 48,
      borderRadius: 24,
      elevation: lightTheme.shadows.floating.elevation,
    });
    expect(boxStyle()).toMatchObject({ width: 48, height: 48 });
  });
});

describe('IconButton map variant (the round buttons over the Carte)', () => {
  it('on iOS: 44, cream and never glass, with a fawn glyph of 20', async () => {
    jest.mocked(isLiquidGlassAvailable).mockReturnValue(true);
    jest.mocked(isGlassEffectAPIAvailable).mockReturnValue(true);
    await renderButton('map');
    expect(circle()).toMatchObject({ width: 44, height: 44, borderRadius: 22 });
    expect(boxStyle()).toMatchObject({ width: 44, height: 44 });
    expect(
      (face().children[0] as { props: Record<string, unknown> }).props.glassEffectStyle,
    ).toBeUndefined();
    expect(iconNodes()[0]!.props).toMatchObject({
      size: 20,
      tintColor: lightTheme.colors.primary,
    });
  });

  it('on Android: 48, opaque, with the light shadow and a 1 px edge', async () => {
    Platform.OS = 'android';
    await renderButton('map');
    expect(circle()).toMatchObject({ width: 48, height: 48, borderRadius: 24 });
    expect(boxStyle()).toMatchObject({ width: 48, height: 48 });
    expect((circle() as { boxShadow?: string }).boxShadow).toBe(
      lightTheme.boxShadows.mapButtonOpaque,
    );
  });

  it('in dark: a light glyph, and the dark shadow', async () => {
    Platform.OS = 'android';
    await renderButton('map', 'dark');
    expect(iconNodes()[0]!.props.tintColor).toBe(darkTheme.colors.text);
    expect((circle() as { boxShadow?: string }).boxShadow).toBe(
      darkTheme.boxShadows.mapButtonOpaque,
    );
  });
});

describe('IconButton touch target', () => {
  it.each([
    ['ios', 'tonal', 44],
    ['ios', 'material', 44],
    ['ios', 'compact', 44],
    ['android', 'tonal', 48],
    ['android', 'material', 48],
    ['android', 'compact', 48],
  ] as const)('on %s, %s takes a box of %p', async (os, variant, box) => {
    Platform.OS = os;
    await renderButton(variant);
    expect(boxStyle()).toMatchObject({ width: box, height: box });
  });

  it('lets the caller place it, keeping its size', async () => {
    await renderButton('tonal', 'light', { style: { position: 'absolute', right: 8 } });
    expect(boxStyle()).toMatchObject({ position: 'absolute', right: 8, width: 44 });
  });
});

describe('IconButton accessibility', () => {
  it('is a button named in French', async () => {
    await renderButton('tonal');
    expect(screen.getByRole('button', { name: "Plus d'actions" })).toBeTruthy();
  });

  it('hides its icon from the screen reader: the label carries the meaning', async () => {
    await renderButton('tonal');
    expect(iconNodes()[0]!.props.accessible).toBe(false);
  });

  it('calls onPress, and ignores it while disabled', async () => {
    const onPress = jest.fn();
    await renderButton('tonal', 'light', { onPress });
    await fireEvent.press(button());
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('is disabled and says so', async () => {
    const onPress = jest.fn();
    await renderButton('tonal', 'light', { onPress, disabled: true });
    expect(button()).toBeDisabled();
    expect(boxStyle().opacity).toBe(lightTheme.opacity.disabled);
    await fireEvent.press(button());
    expect(onPress).not.toHaveBeenCalled();
  });

  it('keeps the state the caller gives it (an open menu is expanded)', async () => {
    await renderButton('compact', 'light', { accessibilityState: { expanded: true } });
    expect(button().props.accessibilityState).toMatchObject({ expanded: true, disabled: false });
  });

  it('passes the hint and the test id', async () => {
    await renderButton('tonal', 'light', { accessibilityHint: 'Ouvre le menu' });
    expect(button().props.accessibilityHint).toBe('Ouvre le menu');
    expect(button().props.testID).toBe('ib');
  });
});

describe('IconButton hidden', () => {
  it('gives way: inert, with its glass dematerialised and its icon faded', async () => {
    jest.mocked(isLiquidGlassAvailable).mockReturnValue(true);
    jest.mocked(isGlassEffectAPIAvailable).mockReturnValue(true);
    const onPress = jest.fn();
    await renderButton('material', 'light', { hidden: true, onPress });
    expect(button()).toBeDisabled();
    await fireEvent.press(button());
    expect(onPress).not.toHaveBeenCalled();
    expect(
      (face().children[0] as { props: Record<string, unknown> }).props.glassEffectStyle,
    ).toEqual({ style: 'none', animate: true });
  });

  it('comes back when it is no longer hidden', async () => {
    const { rerender } = await renderWithTheme(
      <IconButton
        testID="ib"
        icon="locate"
        variant="material"
        hidden
        accessibilityLabel="Ma position"
      />,
    );
    expect(button()).toBeDisabled();
    await act(async () => {
      rerender(
        <IconButton
          testID="ib"
          icon="locate"
          variant="material"
          accessibilityLabel="Ma position"
        />,
      );
    });
    expect(button()).toBeEnabled();
  });
});

describe('IconButton overlay', () => {
  it('draws what the caller adds (the dot of the Agenda button) over the circle', async () => {
    await renderButton('material', 'light', {
      overlay: (
        <View testID="dot" style={{ position: 'absolute', top: 6, right: 6 }}>
          <Text>•</Text>
        </View>
      ),
    });
    expect(screen.getByTestId('dot')).toBeTruthy();
    expect(face().children).toContain(screen.getByTestId('dot'));
  });
});

describe('IconButton press feedback', () => {
  it('has no ripple on iOS', async () => {
    await renderButton('tonal');
    expect(button().props.nativeForegroundAndroid).toBeUndefined();
  });

  it('has a round ripple spreading from the middle of its box on Android', async () => {
    Platform.OS = 'android';
    await renderButton('compact');
    expect(button().props.nativeForegroundAndroid).toMatchObject({
      type: 'RippleAndroid',
      borderless: true,
      rippleRadius: 24,
      color: processColor(withAlpha(lightTheme.colors.primary, lightTheme.opacity.ripple)),
    });
  });
});

describe('IconButton over the hero map (overMedia, mock-ups « Balade »)', () => {
  const circleOf = () => StyleSheet.flatten(screen.getByTestId('ib-face-circle').props.style);
  /** Every colour drawn in the tree, as text: the fill of the glass sits deep inside the circle. */
  const fills = () => JSON.stringify(screen.toJSON());

  it.each([
    ['light', lightTheme, '#FFFFFF'],
    ['dark', darkTheme, darkTheme.colors.text],
  ] as const)(
    'on iOS: a dark glass circle of 44 with a 1 px edge and a light glyph (%s)',
    async (scheme, theme, glyph) => {
      await renderButton('overMedia', scheme);
      expect(faceStyle()).toMatchObject({ width: 44, height: 44 });
      expect(circleOf()).toMatchObject({
        width: 44,
        borderRadius: 22,
        borderWidth: 1,
        borderColor: theme.colors.overMediaEdge,
        boxShadow: theme.boxShadows.overMedia,
      });
      expect(circleOf().backgroundColor).toBeUndefined();
      // The dark fill is laid over the blur, inside the circle.
      expect(fills()).toContain(theme.colors.overMediaFill);
      expect(iconNodes()[0]!.props).toMatchObject({ size: 24, tintColor: glyph });
    },
  );

  it('on Android: an opaque surface circle of 48, a text glyph, the mock-up shadow', async () => {
    Platform.OS = 'android';
    await renderButton('overMedia');
    expect(faceStyle()).toMatchObject({ width: 48, height: 48 });
    expect(circleOf()).toMatchObject({
      width: 48,
      backgroundColor: lightTheme.colors.surface,
      boxShadow: '0 2px 6px rgba(31,26,23,0.2)',
    });
    expect(circleOf().borderWidth).toBeUndefined();
    expect(fills()).not.toContain(lightTheme.colors.overMediaFill);
    expect(iconNodes()[0]!.props).toMatchObject({ size: 24, tintColor: lightTheme.colors.text });
    expect(boxStyle()).toMatchObject({ width: 48, height: 48 });
  });

  it('on Android in dark: the surface circle gets a 1 px border', async () => {
    Platform.OS = 'android';
    await renderButton('overMedia', 'dark');
    expect(circleOf()).toMatchObject({
      backgroundColor: darkTheme.colors.surface,
      borderWidth: 1,
      borderColor: darkTheme.colors.border,
      boxShadow: darkTheme.boxShadows.overMediaOpaque,
    });
    expect(iconNodes()[0]!.props.tintColor).toBe(darkTheme.colors.text);
  });

  it('leaves the material variant untouched (the map buttons)', async () => {
    Platform.OS = 'android';
    await renderButton('material');
    expect(screen.queryByTestId('ib-face-circle')).toBeNull();
    expect(iconNodes()[0]!.props).toMatchObject({ size: 20, tintColor: lightTheme.colors.primary });
  });
});

describe('IconButton in the compact title bar (bar)', () => {
  it.each([
    ['ios', 44, lightTheme.colors.primary],
    ['android', 48, lightTheme.colors.text],
  ] as const)('on %s: a bare glyph of 24 in a box of %p', async (os, box, tint) => {
    Platform.OS = os;
    await renderButton('bar');
    expect(boxStyle()).toMatchObject({ width: box, height: box });
    expect(circle()).not.toHaveProperty('backgroundColor');
    expect(iconNodes()[0]!.props).toMatchObject({ size: 24, tintColor: tint });
  });
});
