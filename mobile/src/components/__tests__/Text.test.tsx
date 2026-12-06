import { render, screen } from '@testing-library/react-native';
import { StyleSheet, type TextStyle } from 'react-native';

import { Text } from '@/components';
import {
  DisplayFontProvider,
  displayLetterSpacing,
  fonts,
  ThemeProvider,
  typography,
  type DisplayFontState,
  type TypographyVariant,
} from '@/theme';

/** The flattened style of the text, with the display font in the given state (not provided: no font). */
async function styleOf(
  variant: TypographyVariant,
  state?: DisplayFontState,
  face?: 'display',
): Promise<TextStyle> {
  const text = (
    <Text variant={variant} face={face}>
      Écran
    </Text>
  );
  await render(
    <ThemeProvider scheme="light">
      {state ? <DisplayFontProvider state={state}>{text}</DisplayFontProvider> : text}
    </ThemeProvider>,
  );
  return StyleSheet.flatten(screen.getByText('Écran').props.style) as TextStyle;
}

const otherRoles = (Object.keys(typography) as TypographyVariant[]).filter(
  (role) =>
    role !== 'display' && role !== 'displayCompact' && role !== 'title' && role !== 'tileTitle',
);

describe('Text, display typeface (ADR 0067)', () => {
  it.each([
    ['display', 34, 40],
    ['displayCompact', 30, 34],
    ['title', 28, 34],
    ['tileTitle', 18, 22],
  ] as const)(
    'draws %s in the display family with its metrics, no synthetic weight and −0.02 em',
    async (variant, fontSize, lineHeight) => {
      const style = await styleOf(variant, 'ready');
      expect(style.fontFamily).toBe(fonts.display);
      expect(style.fontFamily).toBe('BricolageGrotesque_800ExtraBold');
      expect(style).toMatchObject({ fontSize, lineHeight });
      // The weight is the family's: nothing asks for a bold on top of it.
      expect(style.fontWeight).toBe('normal');
      expect(style.letterSpacing).toBeCloseTo(fontSize * displayLetterSpacing, 5);
      expect(displayLetterSpacing).toBe(-0.02);
    },
  );

  it('puts another role in the display face with face="display", keeping its metrics', async () => {
    const heading = await styleOf('heading', 'ready', 'display');
    expect(heading).toMatchObject({
      fontFamily: fonts.display,
      fontSize: 22,
      lineHeight: 28,
      fontWeight: 'normal',
    });
    expect(heading.letterSpacing).toBeCloseTo(22 * -0.02, 5);
  });

  it('scales the letter spacing with the size of the role', async () => {
    const big = await styleOf('title', 'ready', 'display');
    expect(big).toMatchObject({ fontSize: 28 });
    expect(big.letterSpacing).toBeCloseTo(-0.56, 5);
  });

  it.each(otherRoles)('keeps %s in the system face, with its token weight', async (role) => {
    const style = await styleOf(role, 'ready');
    expect(style.fontFamily).toBeUndefined();
    expect(style.letterSpacing).toBeUndefined();
    expect(style.fontWeight).toBe(typography[role].fontWeight);
  });

  it.each<DisplayFontState | undefined>(['loading', 'failed', undefined])(
    'uses the system face with the token metrics and weights when the font is %s',
    async (state) => {
      const display = await styleOf('display', state);
      expect(display.fontFamily).toBeUndefined();
      expect(display).toMatchObject({ fontSize: 34, lineHeight: 40, fontWeight: '800' });
      expect(display.letterSpacing).toBeUndefined();
    },
  );

  it('falls back to the system 700 for title, and ignores face="display", without the font', async () => {
    const title = await styleOf('title', 'failed');
    expect(title.fontFamily).toBeUndefined();
    expect(title).toMatchObject({ fontSize: 28, lineHeight: 34, fontWeight: '700' });

    const heading = await styleOf('heading', 'loading', 'display');
    expect(heading.fontFamily).toBeUndefined();
    expect(heading).toMatchObject({ fontSize: 22, lineHeight: 28, fontWeight: '700' });
  });

  it('lets a caller style override the face', async () => {
    await render(
      <ThemeProvider scheme="light">
        <DisplayFontProvider state="ready">
          <Text variant="title" style={{ letterSpacing: 0 }}>
            Écran
          </Text>
        </DisplayFontProvider>
      </ThemeProvider>,
    );
    const style = StyleSheet.flatten(screen.getByText('Écran').props.style) as TextStyle;
    expect(style.letterSpacing).toBe(0);
    expect(style.fontFamily).toBe(fonts.display);
  });

  it('registers one family per weight, named like the package exports', () => {
    expect(fonts).toEqual({
      displayBold: 'BricolageGrotesque_700Bold',
      display: 'BricolageGrotesque_800ExtraBold',
    });
  });
});
