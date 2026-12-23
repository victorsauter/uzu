import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen } from '@testing-library/react-native';
import type { ReactElement } from 'react';
import { StyleSheet } from 'react-native';

import { format, t } from '@/strings';
import { careRequestFixture, careReviewFixture, otherUser } from '@/test/fixtures';
import { lightTheme, ThemeProvider } from '@/theme';

import { RatingInput, ReviewPrompt } from '..';

const { colors, touchTarget } = lightTheme;

function renderThemed(ui: ReactElement) {
  return render(
    <QueryClientProvider client={new QueryClient()}>
      <ThemeProvider scheme="light">{ui}</ThemeProvider>
    </QueryClientProvider>,
  );
}

describe('RatingInput', () => {
  it('is a radio group of five targets of at least the touch target', async () => {
    const onChange = jest.fn();
    await renderThemed(<RatingInput value={3} onChange={onChange} />);

    expect(screen.getByLabelText(t.review.ratingLabel).props.accessibilityRole).toBe('radiogroup');
    const radios = screen.getAllByRole('radio');
    expect(radios).toHaveLength(5);
    for (const radio of radios) {
      const style = StyleSheet.flatten(radio.props.style);
      expect(style.minWidth).toBeGreaterThanOrEqual(touchTarget);
      expect(style.minHeight).toBeGreaterThanOrEqual(touchTarget);
    }
    await fireEvent.press(
      screen.getByRole('radio', { name: format(t.review.ratingOption, { value: 5 }) }),
    );
    expect(onChange).toHaveBeenCalledWith(5);
  });

  it('says the chosen value in its state, not by colour alone', async () => {
    await renderThemed(<RatingInput value={2} onChange={() => {}} />);
    expect(screen.getByRole('radio', { name: '2 sur 5', selected: true })).toBeTruthy();
    expect(screen.getAllByRole('radio', { selected: true })).toHaveLength(1);
  });
});

describe('ReviewPrompt', () => {
  const other = { ...otherUser, photoUrl: null, photoThumbnailUrl: null, photoPlaceholder: null };
  const inTenDays = new Date(Date.now() + 10 * 24 * 3_600_000).toISOString();

  /** The fill of the nearest ancestor that paints a background. */
  function backgroundAround(node: { parent: unknown }): string | undefined {
    let current = node.parent as { props?: { style?: unknown }; parent: unknown } | null;
    while (current) {
      const fill = StyleSheet.flatten(current.props?.style as never)?.backgroundColor;
      if (fill) return fill;
      current = current.parent as typeof current;
    }
    return undefined;
  }

  it('invites with the tinted card and one tonal button', async () => {
    const request = careRequestFixture({ status: 'Completed', reviewDeadline: inTenDays });
    const onLeave = jest.fn();
    await renderThemed(<ReviewPrompt request={request} other={other} onLeave={onLeave} />);

    expect(backgroundAround(screen.getByText(t.review.promptTitle))).toBe(colors.primarySoft);
    const leave = screen.getByRole('button', { name: t.review.leave });
    expect(StyleSheet.flatten(leave.props.style)).toMatchObject({
      backgroundColor: colors.primarySoft,
      minHeight: lightTheme.controlHeights.sm,
    });
    await fireEvent.press(leave);
    expect(onLeave).toHaveBeenCalled();
  });

  it('shows my own review on a plain card, with no button', async () => {
    const request = careRequestFixture({
      status: 'Completed',
      reviewDeadline: inTenDays,
      myReview: careReviewFixture({ subject: other, publishedAt: null }),
    });
    await renderThemed(<ReviewPrompt request={request} other={other} onLeave={() => {}} />);

    expect(screen.getByText(t.review.myReviewTitle)).toBeTruthy();
    expect(screen.queryByRole('button')).toBeNull();
    expect(backgroundAround(screen.getByText(t.review.myReviewTitle))).toBe(colors.surface);
  });
});
