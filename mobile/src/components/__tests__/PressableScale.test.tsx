import { fireEvent, screen } from '@testing-library/react-native';
import { Platform, processColor, StyleSheet, Text } from 'react-native';
import * as Reanimated from 'react-native-reanimated';

import { withAlpha } from '@/lib/color';
import { renderWithTheme } from '@/test/render';
import { darkTheme, lightTheme } from '@/theme';

import { PressableScale, type PressableScaleProps } from '..';

// `withSpring` and `useReducedMotion` are spied on: the springs run on the UI thread, out of reach
// of a test, so what is checked is what the component asks for.
jest.mock('react-native-reanimated', () => {
  const actual = jest.requireActual('react-native-reanimated');
  return {
    ...actual,
    __esModule: true,
    withSpring: jest.fn(actual.withSpring),
    useReducedMotion: jest.fn(actual.useReducedMotion),
  };
});

const spring = jest.mocked(Reanimated.withSpring);
const reducedMotion = jest.mocked(Reanimated.useReducedMotion);

afterEach(() => {
  Platform.OS = 'ios';
  reducedMotion.mockReset();
  reducedMotion.mockReturnValue(false);
});

async function renderPressable(props: Partial<PressableScaleProps> = {}, scheme?: 'dark') {
  await renderWithTheme(
    <PressableScale accessibilityRole="button" accessibilityLabel="Cible" {...props}>
      <Text>Cible</Text>
    </PressableScale>,
    scheme,
  );
  return screen.getByRole('button', { name: 'Cible' });
}

describe('PressableScale on iOS', () => {
  it('shrinks to the pressed scale with the press spring, and springs back', async () => {
    const target = await renderPressable();

    await fireEvent(target, 'pressIn');
    expect(spring).toHaveBeenLastCalledWith(lightTheme.motion.pressedScale, {
      ...lightTheme.motion.springs.press,
    });
    await fireEvent(target, 'pressOut');
    expect(spring).toHaveBeenLastCalledWith(1, { ...lightTheme.motion.springs.press });
  });

  it('shrinks a large surface less', async () => {
    const target = await renderPressable({ size: 'large' });
    await fireEvent(target, 'pressIn');
    expect(spring).toHaveBeenLastCalledWith(lightTheme.motion.pressedScaleLarge, expect.anything());
    expect(lightTheme.motion.pressedScale).toBe(0.96);
    expect(lightTheme.motion.pressedScaleLarge).toBe(0.98);
  });

  it('does not animate with Reduce Motion, but still reports the press', async () => {
    reducedMotion.mockReturnValue(true);
    const onPressIn = jest.fn();
    const onPress = jest.fn();
    const target = await renderPressable({ onPressIn, onPress });

    await fireEvent(target, 'pressIn');
    await fireEvent.press(target);
    expect(spring).not.toHaveBeenCalled();
    expect(onPressIn).toHaveBeenCalledTimes(1);
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('has no ripple', async () => {
    const target = await renderPressable();
    expect(target.props.nativeForegroundAndroid).toBeUndefined();
    expect(target.props.nativeBackgroundAndroid).toBeUndefined();
  });

  it('gives its style the pressed state, like Pressable', async () => {
    const target = await renderPressable({
      style: ({ pressed }) => ({ opacity: pressed ? lightTheme.opacity.pressed : 1 }),
    });
    expect(StyleSheet.flatten(target.props.style).opacity).toBe(1);
    await fireEvent(target, 'pressIn');
    expect(StyleSheet.flatten(screen.getByRole('button').props.style).opacity).toBe(
      lightTheme.opacity.pressed,
    );
    await fireEvent(target, 'pressOut');
    expect(StyleSheet.flatten(screen.getByRole('button').props.style).opacity).toBe(1);
  });

  it('ignores presses while disabled', async () => {
    const onPress = jest.fn();
    const target = await renderPressable({ onPress, disabled: true });
    await fireEvent.press(target);
    expect(onPress).not.toHaveBeenCalled();
  });
});

describe('PressableScale on Android', () => {
  beforeEach(() => {
    Platform.OS = 'android';
  });

  it('does not scale: no spring, a ripple instead', async () => {
    const onPressIn = jest.fn();
    const target = await renderPressable({ onPressIn });

    await fireEvent(target, 'pressIn');
    await fireEvent(target, 'pressOut');
    expect(spring).not.toHaveBeenCalled();
    expect(onPressIn).toHaveBeenCalledTimes(1);
    expect(target.props.nativeForegroundAndroid).toMatchObject({
      type: 'RippleAndroid',
      borderless: false,
    });
  });

  it.each([
    ['light', lightTheme],
    ['dark', darkTheme],
  ] as const)('tints the ripple from the %s theme', async (scheme, theme) => {
    const target = await renderPressable({}, scheme === 'dark' ? 'dark' : undefined);
    expect(target.props.nativeForegroundAndroid.color).toBe(
      processColor(withAlpha(theme.colors.text, theme.opacity.ripple)),
    );
  });

  it('takes the tint of the caller, and a round borderless ripple for an icon button', async () => {
    const target = await renderPressable({
      ripple: { color: lightTheme.colors.primary, borderless: true, radius: 22 },
    });
    expect(target.props.nativeForegroundAndroid).toMatchObject({
      borderless: true,
      rippleRadius: 22,
      color: processColor(withAlpha(lightTheme.colors.primary, lightTheme.opacity.ripple)),
    });
  });

  it('can do without a ripple', async () => {
    const target = await renderPressable({ ripple: false });
    expect(target.props.nativeForegroundAndroid).toBeUndefined();
  });
});
