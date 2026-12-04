import { act, screen, waitFor } from '@testing-library/react-native';
import { AccessibilityInfo, Animated } from 'react-native';

import { t } from '@/strings';
import { renderWithTheme } from '@/test/render';
import { darkColors } from '@/theme/tokens';

import { Skeleton, SkeletonGroup, SkeletonList, type SkeletonShape } from '../Skeleton';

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
