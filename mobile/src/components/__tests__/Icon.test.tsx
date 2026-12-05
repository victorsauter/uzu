import { renderWithTheme } from '@/test/render';
import { iconNodes } from '@/test/nodes';
import { darkColors, iconSizes, lightColors, type IconSize } from '@/theme/tokens';

import { Icon, icons, nearestIconSize } from '../Icon';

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
