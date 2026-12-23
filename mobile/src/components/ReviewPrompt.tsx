import { View } from 'react-native';

import { useReviewDuplicateSeen } from '@/api/reviews';
import type { CareRequest, UserSummary } from '@/api/types';
import { formatDate } from '@/lib/dates';
import { reviewPromptState } from '@/lib/reviews';
import { format, t } from '@/strings';
import { useTheme } from '@/theme';

import { Button } from './Button';
import { Card } from './Card';
import { RatingPaws } from './RatingInput';
import { firstName } from './SocialProof';
import { Text } from './Text';

export interface ReviewPromptProps {
  request: Pick<CareRequest, 'id' | 'myReview' | 'reviewDeadline'>;
  /** The person the review is about, when known: named in the invitation. */
  other: UserSummary | null;
  /** « Laisser un avis »: opens the form. */
  onLeave: () => void;
}

/**
 * What the request and care screens say about the review after a care (spec V2 §4.12):
 * - within the window and without a review of mine, an invitation (the tinted card of charter 4.6,
 *   with at most one tonal button) with the deadline and « Laisser un avis » (not offered again
 *   once the API answered `review.duplicate`);
 * - once I wrote mine, my own review, and that it will be published when the other person has
 *   written theirs, or at the deadline (the other person's review is never shown or guessed);
 * - nothing otherwise (no completed care yet, window closed, or someone who is not a party).
 */
export function ReviewPrompt({ request, other, onLeave }: ReviewPromptProps) {
  const { spacing } = useTheme();
  const duplicateSeen = useReviewDuplicateSeen(request.id);
  const state = reviewPromptState(request, { duplicateSeen });
  if (state === 'none' || request.reviewDeadline === null) return null;
  const deadline = formatDate(request.reviewDeadline);

  if (state === 'invite') {
    const name = other ? firstName(other.displayName) : null;
    return (
      <Card variant="tinted">
        <Text variant="heading">{t.review.promptTitle}</Text>
        <Text>
          {name ? format(t.review.promptMessage, { name }) : t.review.promptMessageNoName}
        </Text>
        <Text color="textMuted">{format(t.review.promptDeadline, { date: deadline })}</Text>
        <View style={{ marginTop: spacing.xs }}>
          <Button variant="tonal" size="sm" label={t.review.leave} onPress={onLeave} />
        </View>
      </Card>
    );
  }

  const mine = request.myReview!;
  const name = firstName(mine.subject.displayName);
  return (
    <Card>
      <Text variant="heading">{t.review.myReviewTitle}</Text>
      <View style={{ flexDirection: 'row' }}>
        <RatingPaws value={mine.rating} size="md" />
      </View>
      <Text>{mine.text}</Text>
      <Text color="textMuted" accessibilityLiveRegion="polite">
        {state === 'pending'
          ? format(t.review.pending, { name, date: deadline })
          : t.review.published}
      </Text>
    </Card>
  );
}
