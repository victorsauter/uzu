import { act, screen, waitFor } from '@testing-library/react-native';
import { AccessibilityInfo, Animated, StyleSheet } from 'react-native';

import { t } from '@/strings';
import { renderWithTheme } from '@/test/render';
import {
  avatarSizes,
  darkColors,
  rowHeights,
  typography,
  type AvatarSize,
  type TypographyVariant,
} from '@/theme/tokens';

import {
  Skeleton,
  SkeletonAvatar,
  SkeletonGroup,
  SkeletonList,
  SkeletonText,
  type SkeletonShape,
} from '../Skeleton';

afterEach(() => {
  jest.restoreAllMocks();
});

describe('the skeleton kit', () => {
  it('is announced once as loading, with the blocks hidden from the screen reader', async () => {
    await renderWithTheme(<SkeletonList shape="conversation" count={3} testID="rows" />);

    expect(screen.getAllByRole('progressbar', { name: t.a11y.loading })).toHaveLength(1);
    expect(screen.getByTestId('rows')).toBeTruthy();
    // Hidden from assistive technologies, so the queries that respect it do not see the blocks.
    expect(screen.queryAllByTestId('skeleton-block')).toHaveLength(0);
    expect(screen.getAllByTestId('skeleton-block', { includeHiddenElements: true })).toHaveLength(
      12,
    );
  });

  it.each<SkeletonShape>([
    'card',
    'conversation',
    'feed',
    'dog',
    'listItem',
    'profileHeader',
    'profileDetail',
    'detail',
  ])('draws the %s shape', async (shape) => {
    await renderWithTheme(<SkeletonList shape={shape} count={2} />);
    expect(screen.getByRole('progressbar')).toBeTruthy();
  });

  it('follows the dark theme', async () => {
    await renderWithTheme(<SkeletonList shape="card" count={1} />, 'dark');
    const block = screen.getAllByTestId('skeleton-block', { includeHiddenElements: true })[0]!;
    expect(block.props.style[0].backgroundColor).toBe(darkColors.surfaceMuted);
  });

  it('sizes a block as asked', async () => {
    await renderWithTheme(
      <SkeletonGroup>
        <Skeleton width={40} height={10} />
      </SkeletonGroup>,
      'dark',
    );
    const block = screen.getByTestId('skeleton-block', { includeHiddenElements: true });
    expect(block.props.style).toEqual(
      expect.arrayContaining([expect.objectContaining({ width: 40, height: 10 })]),
    );
  });

  it('pulses', async () => {
    jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(false);
    const loop = jest.spyOn(Animated, 'loop');
    await renderWithTheme(<SkeletonList shape="card" count={1} />);
    await waitFor(() => expect(loop).toHaveBeenCalled());
  });

  it('stays still with « Réduire les animations »', async () => {
    jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(true);
    const loop = jest.spyOn(Animated, 'loop');
    await renderWithTheme(<SkeletonList shape="card" count={1} />);
    await act(async () => {
      await Promise.resolve();
    });
    expect(screen.getByTestId('skeleton')).toBeTruthy();
    expect(loop).not.toHaveBeenCalled();
  });
});

const blocks = () =>
  screen
    .getAllByTestId('skeleton-block', { includeHiddenElements: true })
    .map((block) => StyleSheet.flatten(block.props.style));

describe('skeleton sizes', () => {
  it.each(Object.keys(avatarSizes) as AvatarSize[])(
    'draws an avatar circle of the size %s',
    async (size) => {
      await renderWithTheme(
        <SkeletonGroup>
          <SkeletonAvatar size={size} />
        </SkeletonGroup>,
      );
      expect(blocks()[0]).toMatchObject({
        width: avatarSizes[size],
        height: avatarSizes[size],
        borderRadius: 999,
      });
    },
  );

  it.each(Object.keys(typography) as TypographyVariant[])(
    'draws a line of the role %s as high as the font in a box of the line height',
    async (variant) => {
      await renderWithTheme(
        <SkeletonGroup>
          <SkeletonText variant={variant} />
        </SkeletonGroup>,
      );
      const bar = screen.getByTestId('skeleton-block', { includeHiddenElements: true });
      expect(blocks()[0]!.height).toBe(typography[variant].fontSize);
      expect(StyleSheet.flatten(bar.parent!.props.style).height).toBe(
        typography[variant].lineHeight,
      );
    },
  );

  it.each([
    ['conversation', avatarSizes.md, rowHeights.lg],
    ['listItem', avatarSizes.md, rowHeights.lg],
    ['feed', avatarSizes.md, undefined],
    ['dog', avatarSizes.lg, undefined],
    ['profileHeader', avatarSizes.xl, undefined],
  ] as const)('the %s shape draws its avatar at %i', async (shape, avatar, row) => {
    await renderWithTheme(<SkeletonList shape={shape} count={1} />);
    const circles = blocks().filter((style) => style.borderRadius === 999);
    expect(circles[0]).toMatchObject({ width: avatar, height: avatar });
    if (row) {
      const root = screen.getAllByTestId('skeleton-block', { includeHiddenElements: true })[0]!
        .parent!;
      expect(StyleSheet.flatten(root.props.style).minHeight).toBe(row);
    }
  });

  it('keeps every shape hidden from screen readers behind one « loading » announcement', async () => {
    await renderWithTheme(<SkeletonList shape="profileDetail" count={1} />);
    expect(screen.getAllByRole('progressbar')).toHaveLength(1);
    expect(screen.queryAllByTestId('skeleton-block')).toHaveLength(0);
  });
});
