import { screen } from '@testing-library/react-native';
import { StyleSheet, type ViewStyle } from 'react-native';

import { renderWithTheme } from '@/test/render';
import { darkColors, lightColors } from '@/theme';

import { SheetBackground, SheetHandle, sheetChrome } from '..';

function flat(testID: string) {
  return StyleSheet.flatten(screen.getByTestId(testID).props.style) as ViewStyle | undefined;
}

describe('the shared sheet chrome (charter 3.7 and 4.20)', () => {
  it.each([
    ['light', lightColors],
    ['dark', darkColors],
  ] as const)('is an opaque surface with a top radius of 28 in %s', async (scheme, colors) => {
    await renderWithTheme(
      <SheetBackground
        style={{}}
        animatedIndex={undefined as never}
        animatedPosition={undefined as never}
      />,
      scheme,
    );
    const style = flat('sheet-background')!;
    expect(style.backgroundColor).toBe(colors.surface);
    expect(style.borderTopLeftRadius).toBe(28);
    expect(style.borderTopRightRadius).toBe(28);
  });

  it('draws a 32 × 4 handle, hidden from screen readers', async () => {
    await renderWithTheme(<SheetHandle />);
    const bar = screen.getByTestId('sheet-handle', { includeHiddenElements: true })
      .children[0] as unknown as {
      props: { style: ViewStyle };
    };
    const style = StyleSheet.flatten(bar.props.style)!;
    expect(style.width).toBe(32);
    expect(style.height).toBe(4);
    expect(style.backgroundColor).toBe(lightColors.border);
    expect(
      screen.getByTestId('sheet-handle', { includeHiddenElements: true }).props
        .importantForAccessibility,
    ).toBe('no-hide-descendants');
  });

  it('gives a sheet its three parts', () => {
    expect(sheetChrome.backgroundComponent).toBe(SheetBackground);
    expect(sheetChrome.handleComponent).toBe(SheetHandle);
    expect(typeof sheetChrome.backdropComponent).toBe('function');
  });
});
