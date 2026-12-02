import { format, plural, t } from '@/strings';
import { careReviewFixture } from '@/test/fixtures';

import {
  finalReviewRefusals,
  formatAverage,
  reviewLimits,
  reviewPromptState,
  reviewSummaryText,
  validateReview,
} from '../reviews';

const NOW = new Date(2026, 11, 2, 12, 0);
const inDays = (days: number) => new Date(NOW.getTime() + days * 86_400_000).toISOString();

describe('the review prompt state (spec V2 §4.12)', () => {
  it('invites to review within the window, when I have no review', () => {
    expect(reviewPromptState({ myReview: null, reviewDeadline: inDays(5) }, { now: NOW })).toBe(
      'invite',
    );
  });

  it('says nothing once the window is closed', () => {
    expect(reviewPromptState({ myReview: null, reviewDeadline: inDays(-1) }, { now: NOW })).toBe(
      'none',
    );
    // The deadline itself is the end: it is no longer open.
    expect(
      reviewPromptState({ myReview: null, reviewDeadline: NOW.toISOString() }, { now: NOW }),
    ).toBe('none');
  });

  it('says nothing without a deadline: no care is completed yet, or I am not a party', () => {
    expect(reviewPromptState({ myReview: null, reviewDeadline: null }, { now: NOW })).toBe('none');
    // Even with a review: a request without deadline never shows one.
    expect(
      reviewPromptState(
        { myReview: careReviewFixture({ publishedAt: null }), reviewDeadline: null },
        { now: NOW },
      ),
    ).toBe('none');
  });

  it('is pending while my review is private and published once it is', () => {
    expect(
      reviewPromptState(
        { myReview: careReviewFixture({ publishedAt: null }), reviewDeadline: inDays(5) },
        { now: NOW },
      ),
    ).toBe('pending');
    expect(
      reviewPromptState(
        { myReview: careReviewFixture(), reviewDeadline: inDays(-3) },
        { now: NOW },
      ),
    ).toBe('published');
  });

  it('stops inviting once the API answered review.duplicate', () => {
    expect(
      reviewPromptState(
        { myReview: null, reviewDeadline: inDays(5) },
        { now: NOW, duplicateSeen: true },
      ),
    ).toBe('none');
  });
});

describe('the review form rules', () => {
  it('asks for a rating from 1 to 5 and a text of 10 to 500 characters', () => {
    expect(validateReview({ rating: null, text: 'Très bien passé !' })).toEqual({
      rating: t.review.ratingRequired,
    });
    expect(validateReview({ rating: 0, text: 'Très bien passé !' }).rating).toBeDefined();
    expect(validateReview({ rating: 6, text: 'Très bien passé !' }).rating).toBeDefined();
    expect(validateReview({ rating: 5, text: 'Très bien passé !' })).toEqual({});
    const lengthError = format(t.review.textLength, { min: 10, max: 500 });
    expect(validateReview({ rating: 3, text: 'court' }).text).toBe(lengthError);
    // Spaces do not count.
    expect(validateReview({ rating: 3, text: `  ${'a'.repeat(9)}   ` }).text).toBe(lengthError);
    expect(validateReview({ rating: 3, text: 'a'.repeat(10) })).toEqual({});
    expect(validateReview({ rating: 3, text: 'a'.repeat(reviewLimits.textMax) })).toEqual({});
    expect(validateReview({ rating: 3, text: 'a'.repeat(reviewLimits.textMax + 1) }).text).toBe(
      lengthError,
    );
  });

  it('treats the refusals that settle the matter as final', () => {
    for (const code of [
      'review.forbidden',
      'review.not_open',
      'review.duplicate',
      'review.window_closed',
    ]) {
      expect(finalReviewRefusals).toContain(code);
      expect((t.errors as Record<string, string>)[code]).toMatch(/\S/);
    }
    expect(finalReviewRefusals).not.toContain('validation.failed');
  });
});

describe('the average', () => {
  it('is written with a French decimal comma, one decimal at most', () => {
    expect(formatAverage(4.5)).toBe('4,5');
    expect(formatAverage(4.25)).toBe('4,3');
    expect(formatAverage(5)).toBe('5');
    expect(formatAverage(3.04)).toBe('3');
  });

  it('is summarised with its count', () => {
    expect(reviewSummaryText({ count: 12, average: 4.5 })).toBe('4,5 sur 5 · 12 avis');
    expect(plural(t.review.count, 1)).toBe('1 avis');
  });
});
