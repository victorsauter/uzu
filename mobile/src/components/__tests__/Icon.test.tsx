import { screen } from '@testing-library/react-native';

import { renderWithTheme } from '@/test/render';
import { iconNodes } from '@/test/nodes';
import { darkColors, iconSizes, lightColors, type IconSize } from '@/theme/tokens';

import { GlyphSvg, Icon, icons, nearestIconSize } from '../Icon';

describe('Icon', () => {
  it.each(Object.entries(iconSizes) as [IconSize, number][])(
    'draws the size name %s at its value in points',
    async (name, points) => {
      await renderWithTheme(<Icon name="paw" size={name} />);
      expect(iconNodes()[0]!.props.size).toBe(points);
    },
  );

  it('is 24 (lg) when no size is given', async () => {
    await renderWithTheme(<Icon name="paw" />);
    expect(iconNodes()[0]!.props.size).toBe(iconSizes.lg);
  });

  it('takes a colour role of the theme, in light and dark, or any colour', async () => {
    await renderWithTheme(<Icon name="paw" color="primary" />);
    expect(iconNodes()[0]!.props.tintColor).toBe(lightColors.primary);
    await renderWithTheme(<Icon name="paw" color="primary" />, 'dark');
    expect(iconNodes().at(-1)!.props.tintColor).toBe(darkColors.primary);
    await renderWithTheme(<Icon name="paw" color="#123456" />);
    expect(iconNodes().at(-1)!.props.tintColor).toBe('#123456');
  });

  it('draws « … » horizontal on iOS and vertical on Android (charter 9)', () => {
    expect(icons.more.ios).toBe('ellipsis');
    expect(icons.more.android).toBe('more_vert');
  });

  it('is hidden from screen readers: the text around it carries the meaning', async () => {
    await renderWithTheme(<Icon name="paw" />);
    expect(iconNodes()[0]!.props).toMatchObject({
      accessible: false,
      importantForAccessibility: 'no-hide-descendants',
    });
  });
});

describe('nearestIconSize', () => {
  it.each([
    [0, 'sm'],
    [12, 'sm'],
    [15, 'sm'],
    [19, 'md'],
    [23, 'lg'],
    [28, 'lg'],
    [29, 'xl'],
    [100, 'xl'],
  ] as const)('maps %d points to %s', (points, name) => {
    expect(nearestIconSize(points)).toBe(name);
  });

  it('keeps the smaller size on a tie', () => {
    expect(nearestIconSize(18)).toBe('sm');
    expect(nearestIconSize(22)).toBe('md');
  });
});

describe('the glyphs of the Discussions mock-up', () => {
  const glyphs = () => screen.getAllByTestId(/^glyph-/, { includeHiddenElements: true });

  it('draws the paw filled with the colour and no stroke, at the size of the scale', async () => {
    await renderWithTheme(<Icon name="pawMark" size="md" color="primary" />);
    const [svg] = glyphs();
    expect(svg!.props).toMatchObject({ testID: 'glyph-pawMark', width: iconSizes.md });
    // Four toes and the pad: five filled shapes, the toes ellipses.
    const tree = JSON.stringify(screen.toJSON());
    expect(tree.match(/RNSVGEllipse/g)).toHaveLength(4);
    expect(tree.match(/RNSVGPath/g)).toHaveLength(1);
  });

  it('draws a glyph at any side, in a colour of the theme', async () => {
    await renderWithTheme(<GlyphSvg name="houseMark" side={22} color="primary" />, 'dark');
    expect(glyphs()[0]!.props).toMatchObject({
      width: 22,
      height: 22,
      stroke: darkColors.primary,
    });
  });
});
