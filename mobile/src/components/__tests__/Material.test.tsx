import { act, screen, waitFor } from '@testing-library/react-native';
import { isGlassEffectAPIAvailable, isLiquidGlassAvailable } from 'expo-glass-effect';
import {
  AccessibilityInfo,
  Platform,
  StyleSheet,
  type StyleProp,
  type ViewStyle,
} from 'react-native';

import { renderWithTheme } from '@/test/render';
import { boxShadows, darkBoxShadows, darkColors, lightColors } from '@/theme/tokens';

import { Material } from '..';

const surface = () => screen.getByTestId('surface');
const style = () => StyleSheet.flatten(surface().props.style);
/** The layer drawn under the content, in the blur and solid materials. */
const layerElement = () => surface().children[0] as { props: object; children: unknown[] };
const layer = (): ViewStyle =>
  StyleSheet.flatten((layerElement().props as { style: StyleProp<ViewStyle> }).style) ?? {};
/** The tint of the system blur in that layer, if it holds one. */
const blurTint = () =>
  (layerElement().children[0] as { props?: { tint?: string } } | undefined)?.props?.tint;

function withGlass(available: boolean) {
  jest.mocked(isLiquidGlassAvailable).mockReturnValue(available);
  jest.mocked(isGlassEffectAPIAvailable).mockReturnValue(available);
}

afterEach(() => {
  withGlass(false);
  jest.mocked(AccessibilityInfo.isReduceTransparencyEnabled).mockResolvedValue(false);
  Platform.OS = 'ios';
});

describe('Material', () => {
  it('is the system Liquid Glass where available, following the theme', async () => {
    withGlass(true);
    await renderWithTheme(<Material testID="surface" style={{ borderRadius: 22 }} />, 'dark');
    expect(surface().props.glassEffectStyle).toEqual({ style: 'regular', animate: true });
    expect(surface().props.colorScheme).toBe('dark');
    // Untinted glass leans towards the warm background, not the green of the map.
    expect(surface().props.tintColor).toBe(darkColors.glassTint);
    expect(style().borderRadius).toBe(22);
  });

  it.each([
    ['light', lightColors, 'systemChromeMaterialLight'],
    ['dark', darkColors, 'systemChromeMaterialDark'],
  ] as const)(
    'draws the cream capsule on the blur, never on glass, under `capsuleFill` with a 1 px edge (%s)',
    async (scheme, colors, blur) => {
      withGlass(true);
      await renderWithTheme(
        <Material testID="surface" tint="cream" style={{ borderRadius: 32 }} />,
        scheme,
      );
      expect(surface().props.glassEffectStyle).toBeUndefined();
      expect(blurTint()).toBe(blur);
      const fill = (
        layerElement().children[1] as unknown as { props: { style: StyleProp<ViewStyle> } }
      ).props.style;
      expect(StyleSheet.flatten(fill)?.backgroundColor).toBe(colors.capsuleFill);
      expect(layer()).toMatchObject({
        borderWidth: 1,
        borderColor: colors.capsuleEdge,
        borderRadius: 32,
      });
      expect(style().boxShadow).toBe(
        scheme === 'light' ? boxShadows.capsule : darkBoxShadows.capsule,
      );
    },
  );

  it.each([
    ['light', lightColors, boxShadows],
    ['dark', darkColors, darkBoxShadows],
  ] as const)(
    'draws the cream capsule opaque on Android: `surface`, 1 px `border`, mock-up shadow (%s)',
    async (scheme, colors, shades) => {
      Platform.OS = 'android';
      await renderWithTheme(<Material testID="surface" tint="cream" />, scheme);
      expect(layer().backgroundColor).toBe(colors.surface);
      expect(layer()).toMatchObject({ borderWidth: 1, borderColor: colors.border });
      expect(blurTint()).toBeUndefined();
      expect(style().boxShadow).toBe(shades.capsuleOpaque);
    },
  );

  it('draws the cream capsule opaque with « Réduire la transparence »', async () => {
    jest.mocked(AccessibilityInfo.isReduceTransparencyEnabled).mockResolvedValue(true);
    await renderWithTheme(<Material testID="surface" tint="cream" />);
    await waitFor(() => expect(layer().backgroundColor).toBe(lightColors.surface));
    expect(style().boxShadow).toBe(boxShadows.capsuleOpaque);
  });

  it('gives a round map button the light shadow of the mock-up when it is opaque', async () => {
    Platform.OS = 'android';
    await renderWithTheme(<Material testID="surface" tint="cream" mapButton />);
    expect(layer().backgroundColor).toBe(lightColors.surface);
    expect(layer().borderColor).toBe(lightColors.border);
    expect(style().boxShadow).toBe(boxShadows.mapButtonOpaque);
    expect(boxShadows.mapButtonOpaque).toBe('0 2px 8px rgba(31,26,23,0.16)');
  });

  it('keeps the tab bar shadow for the other opaque cream capsules, and the dark shadow in dark', async () => {
    Platform.OS = 'android';
    await renderWithTheme(<Material testID="surface" tint="cream" />);
    expect(style().boxShadow).toBe(boxShadows.capsuleOpaque);
    await renderWithTheme(<Material testID="surface" tint="cream" mapButton />, 'dark');
    expect(style().boxShadow).toBe(darkBoxShadows.mapButtonOpaque);
    expect(layer().backgroundColor).toBe(darkColors.surface);
  });

  it('tints the glass with the primary colour for the main action or an active filter', async () => {
    withGlass(true);
    await renderWithTheme(<Material testID="surface" tinted />);
    expect(surface().props.tintColor).toBe(lightColors.primary);
  });

  it('dematerialises the glass instead of lowering its opacity', async () => {
    withGlass(true);
    await renderWithTheme(<Material testID="surface" hidden />);
    expect(surface().props.glassEffectStyle).toEqual({ style: 'none', animate: true });
    expect(StyleSheet.flatten(surface().props.style)?.opacity).toBeUndefined();
  });

  it('falls back on the blur with a light edge and a soft shadow (iOS before 26)', async () => {
    await renderWithTheme(<Material testID="surface" style={{ borderRadius: 22 }} />);
    expect(surface().props.glassEffectStyle).toBeUndefined();
    expect(blurTint()).toBe('systemChromeMaterialLight');
    expect(layer()).toMatchObject({ borderRadius: 22, borderColor: lightColors.glassEdge });
    expect(style().shadowOpacity).toBeGreaterThan(0);
  });

  it('draws bars on the blur even with glass, with a hairline at the bottom and no shadow', async () => {
    withGlass(true);
    await renderWithTheme(<Material testID="surface" variant="bar" />);
    expect(surface().props.glassEffectStyle).toBeUndefined();
    expect(layer()).toMatchObject({ borderColor: lightColors.separator });
    expect(layer().borderBottomWidth).toBeGreaterThan(0);
    expect(style().shadowOpacity).toBeUndefined();
  });

  it('is a nearly opaque background of the theme on Android', async () => {
    Platform.OS = 'android';
    await renderWithTheme(<Material testID="surface" />, 'dark');
    expect(layer().backgroundColor).toBe(darkColors.materialFallback);
    expect(blurTint()).toBeUndefined();
  });

  it('becomes opaque with « Réduire la transparence », glass included', async () => {
    withGlass(true);
    jest.mocked(AccessibilityInfo.isReduceTransparencyEnabled).mockResolvedValue(true);
    await renderWithTheme(<Material testID="surface" />);
    await waitFor(() => expect(layer().backgroundColor).toBe(lightColors.surface));
    expect(surface().props.glassEffectStyle).toBeUndefined();
  });

  it('follows the setting when it changes while shown', async () => {
    await renderWithTheme(<Material testID="surface" />);
    const [, onChange] = jest
      .mocked(AccessibilityInfo.addEventListener)
      .mock.calls.find(([event]) => event === 'reduceTransparencyChanged')!;
    await act(() => (onChange as (enabled: boolean) => void)(true));
    expect(layer().backgroundColor).toBe(lightColors.surface);
    await act(() => (onChange as (enabled: boolean) => void)(false));
    expect(layer().backgroundColor).toBeUndefined();
  });

  describe('docked bar (`dock`, the ActionBar: charter 3.7 and 4.17)', () => {
    it('is the cream material on iOS, on the blur even where glass is available', async () => {
      withGlass(true);
      await renderWithTheme(<Material testID="surface" variant="dock" />);
      expect(surface().props.glassEffectStyle).toBeUndefined();
      expect(blurTint()).toBe('systemChromeMaterialLight');
    });

    it('has a 1 px edge at the top and sides, none at the bottom, and the upward shadow of the mock-up', async () => {
      await renderWithTheme(
        <Material
          testID="surface"
          variant="dock"
          style={{ borderTopLeftRadius: 24, borderTopRightRadius: 24 }}
        />,
      );
      expect(layer()).toMatchObject({
        borderTopWidth: 1,
        borderLeftWidth: 1,
        borderRightWidth: 1,
        borderColor: lightColors.capsuleEdge,
        borderTopLeftRadius: 24,
        borderTopRightRadius: 24,
      });
      expect(layer().borderBottomWidth).toBeUndefined();
      expect(style().boxShadow).toBe(boxShadows.dock);
      expect(boxShadows.dock).toContain('-8px');
    });

    it.each([
      ['light', lightColors, boxShadows, '0 -2px 12px rgba(31,26,23,0.08)'],
      ['dark', darkColors, darkBoxShadows, '0 -6px 18px rgba(0,0,0,0.5)'],
    ] as const)(
      'is the opaque surface on Android (%s), with a 1 px top border and an upward shadow',
      async (scheme, colors, shades, shadow) => {
        Platform.OS = 'android';
        await renderWithTheme(<Material testID="surface" variant="dock" />, scheme);
        expect(layer().backgroundColor).toBe(colors.surface);
        expect(layer()).toMatchObject({ borderColor: colors.border, borderTopWidth: 1 });
        expect(layer().borderLeftWidth).toBeUndefined();
        expect(blurTint()).toBeUndefined();
        expect(style().boxShadow).toBe(shades.dockOpaque);
        expect(shades.dockOpaque).toBe(shadow);
      },
    );

    it('becomes the opaque surface with « Réduire la transparence »', async () => {
      withGlass(true);
      jest.mocked(AccessibilityInfo.isReduceTransparencyEnabled).mockResolvedValue(true);
      await renderWithTheme(<Material testID="surface" variant="dock" />);
      await waitFor(() => expect(layer().backgroundColor).toBe(lightColors.surface));
      expect(surface().props.glassEffectStyle).toBeUndefined();
    });
  });
});
