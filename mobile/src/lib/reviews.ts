import type { CareRequest } from '@/api/types';
import { format, t } from '@/strings';

import type { FieldErrors } from './forms';

/** Bounds of a review (spec V2 §4.12): a rating from 1 to 5, a text of 10 to 500 characters. */
export const reviewLimits = {
  ratingMin: 1,
  ratingMax: 5,
  textMin: 10,
  textMax: 500,
} as const;

/** The values the rating input can take, in order. */
export const ratingValues = [1, 2, 3, 4, 5] as const;

/** « 4,5 »: an average rounded to one decimal, French decimal comma, `4` without a trailing zero. */
export function formatAverage(average: number): string {
  const rounded = Math.round(average * 10) / 10;
  return String(rounded).replace('.', ',');
}

/** « 4,5 sur 5 · 12 avis » (the singular is used for 0 and 1). */
export function reviewSummaryText(summary: { count: number; average: number | null }): string {
  return format(t.review.summary, {
    average: summary.average === null ? '–' : formatAverage(summary.average),
    count: summary.count,
  });
}

/**
 * What the care and request screens say about my review (spec V2 §4.12):
 * - `none`: nothing to say (no completed care yet for me, window closed, or the API told me I
 *   already wrote one: an administrator removed mine, which `myReview` hides);
 * - `invite`: « Laisser un avis », offered within the window;
 * - `pending`: my review is written and still private;
 * - `published`: my review is written and published.
 */
export type ReviewPromptState = 'none' | 'invite' | 'pending' | 'published';

export function reviewPromptState(
  request: Pick<CareRequest, 'myReview' | 'reviewDeadline'>,
  options: { now?: Date; duplicateSeen?: boolean } = {},
): ReviewPromptState {
  const now = options.now ?? new Date();
  // `reviewDeadline` is set for the creator and the carer once a care is completed: anyone else has none.
  if (request.reviewDeadline === null) return 'none';
  if (request.myReview) return request.myReview.publishedAt === null ? 'pending' : 'published';
  if (options.duplicateSeen) return 'none';
  return now.getTime() < new Date(request.reviewDeadline).getTime() ? 'invite' : 'none';
}

export interface ReviewFormValues {
  rating: number | null;
  text: string;
}

export const reviewFields = ['rating', 'text'] as const;

export function validateReview(values: ReviewFormValues) {
  const errors: FieldErrors<keyof ReviewFormValues> = {};
  if (
    values.rating === null ||
    values.rating < reviewLimits.ratingMin ||
    values.rating > reviewLimits.ratingMax
  ) {
    errors.rating = t.review.ratingRequired;
  }
  const length = values.text.trim().length;
  if (length < reviewLimits.textMin || length > reviewLimits.textMax) {
    errors.text = format(t.review.textLength, {
      min: reviewLimits.textMin,
      max: reviewLimits.textMax,
    });
  }
  return errors;
}

/**
 * Refusals that settle the matter: the review cannot be written (or was already), whatever is
 * typed again. The screen then says why instead of keeping the form.
 */
export const finalReviewRefusals: readonly string[] = [
  'review.forbidden',
  'review.not_open',
  'review.duplicate',
  'review.window_closed',
  'user.not_found',
  'care.not_found',
];
