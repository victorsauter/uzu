import { screen } from '@testing-library/react-native';

import { nodesOfType } from '@/test/nodes';
import { renderWithTheme } from '@/test/render';
import { darkTheme, lightTheme, mascotColors } from '@/theme';

import { Mascot, type MascotExpression } from '../Mascot';
import { mascotDrawings, mascotViewBox } from '../mascotDrawings';

// The project has no Node type definitions: only what this test uses is declared.
declare const __dirname: string;
/* eslint-disable @typescript-eslint/no-require-imports */
const { readFileSync } = require('node:fs') as {
  readFileSync(path: string, encoding: 'utf8'): string;
};
const { join } = require('node:path') as { join(...parts: string[]): string };
const drawings = require('../../../scripts/lib/mascotDrawings.cjs') as {
  EXPRESSIONS: string[];
  COLOURS: Record<string, string>;
  readDrawings(dir: string): { viewBox: string; expressions: Record<string, unknown> };
};
/* eslint-enable @typescript-eslint/no-require-imports */

const BRAND_DIR = join(__dirname, '..', '..', '..', 'assets', 'brand');
const source = (expression: string) =>
  readFileSync(join(BRAND_DIR, `mascot-${expression}.svg`), 'utf8');

const expressions = Object.keys(mascotDrawings) as MascotExpression[];

describe('the mascot drawings and the SVG files', () => {
  it('have the five expressions of the charter', () => {
    expect(expressions).toEqual(['neutral', 'happy', 'wink', 'curious', 'asleep']);
    expect(drawings.EXPRESSIONS).toEqual(expressions);
  });

  it('do not drift: mascotDrawings.ts is what the generator makes of the SVG files', () => {
    const generated = drawings.readDrawings(BRAND_DIR);
    expect(mascotDrawings).toEqual(generated.expressions);
    expect(mascotViewBox).toBe(generated.viewBox);
  });

  it('name every colour of the files in mascotColors, with the same value', () => {
    const named = Object.fromEntries(
      Object.entries(drawings.COLOURS).map(([hex, name]) => [name, hex]),
    );
    expect(named).toEqual(mascotColors);
    for (const expression of expressions) {
      const used = [...source(expression).matchAll(/#[0-9A-Fa-f]{6}/g)].map((m) => m[0]);
      for (const hex of used) expect(Object.keys(drawings.COLOURS)).toContain(hex.toUpperCase());
    }
  });
});

describe.each(expressions)('Mascot %s', (expression) => {
  it('draws every path and shape of its file, exactly', async () => {
    await renderWithTheme(<Mascot expression={expression} />);
    const svg = source(expression).replace(/<!--[\s\S]*?-->/g, '');
    const paths = nodesOfType('RNSVGPath').map((node) => node.props.d);
    // Each `d` of the file is drawn as it is written (a polygon is drawn as a path of its own).
    for (const [, d] of svg.matchAll(/\sd="([^"]+)"/g)) expect(paths).toContain(d);
    const count = (tag: string) => (svg.match(new RegExp(`<${tag}[\\s/>]`, 'g')) ?? []).length;
    expect(nodesOfType('RNSVGPath')).toHaveLength(count('path') + count('polygon'));
    expect(nodesOfType('RNSVGRect')).toHaveLength(count('rect'));
    expect(nodesOfType('RNSVGEllipse')).toHaveLength(count('ellipse'));
    expect(nodesOfType('RNSVGCircle')).toHaveLength(count('circle'));
    expect(nodesOfType('RNSVGClipPath')).toHaveLength(1);
  });

  it('draws the viewBox of its file at the size asked', async () => {
    await renderWithTheme(<Mascot expression={expression} size="md" />);
    const [view] = nodesOfType('RNSVGSvgView');
    expect(view!.props).toMatchObject({
      bbWidth: lightTheme.mascotSizes.md,
      bbHeight: lightTheme.mascotSizes.md,
      minX: 181,
      minY: 162,
      vbWidth: 656,
      vbHeight: 656,
    });
  });
});

describe('Mascot', () => {
  it('draws five different faces', async () => {
    const faces = new Set<string>();
    for (const expression of expressions) {
      const { unmount } = await renderWithTheme(<Mascot expression={expression} />);
      // The drawing without the name of its clip path, and the id of the view, which are the only things that name the expression.
      faces.add(JSON.stringify(screen.toJSON()).replaceAll(`mascot-${expression}`, ''));
      await unmount();
    }
    expect(faces.size).toBe(expressions.length);
  });

  it.each([
    ['sm', 44],
    ['md', 56],
    ['lg', 96],
  ] as const)('is a square of the %s size (%p)', async (size, side) => {
    await renderWithTheme(<Mascot expression="curious" size={size} />);
    expect(screen.getByTestId('mascot-curious', { includeHiddenElements: true })).toHaveStyle({
      width: side,
      height: side,
    });
  });

  it('is the empty state size (96) by default', async () => {
    await renderWithTheme(<Mascot expression="curious" />);
    expect(screen.getByTestId('mascot-curious', { includeHiddenElements: true })).toHaveStyle({
      width: 96,
      height: 96,
    });
  });

  it('is decorative by default: hidden from screen readers', async () => {
    await renderWithTheme(<Mascot expression="curious" />);
    const mascot = screen.getByTestId('mascot-curious', { includeHiddenElements: true });
    expect(mascot.props.accessible).toBe(false);
    expect(mascot.props.accessibilityElementsHidden).toBe(true);
    expect(mascot.props.importantForAccessibility).toBe('no-hide-descendants');
    expect(screen.queryByRole('image')).toBeNull();
  });

  it('is an image with a label when it has one', async () => {
    await renderWithTheme(<Mascot expression="wink" accessibilityLabel="Uzu" />);
    expect(screen.getByRole('image', { name: 'Uzu' })).toBeTruthy();
    expect(
      screen.getByTestId('mascot-wink', { includeHiddenElements: true }).props
        .accessibilityElementsHidden,
    ).toBe(false);
  });

  it('keeps its own colours in dark', async () => {
    const colours = async (scheme: 'light' | 'dark') => {
      const { unmount } = await renderWithTheme(<Mascot expression="happy" />, scheme);
      const painted = [
        ...nodesOfType('RNSVGPath'),
        ...nodesOfType('RNSVGRect'),
        ...nodesOfType('RNSVGEllipse'),
      ].map((n) => [n.props.fill, n.props.stroke]);
      await unmount();
      return JSON.stringify(painted);
    };
    expect(await colours('dark')).toBe(await colours('light'));
    expect(darkTheme.mascotColors).toBe(lightTheme.mascotColors);
  });
});
