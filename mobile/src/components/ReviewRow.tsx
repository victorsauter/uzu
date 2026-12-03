import { Pressable, View } from 'react-native';

import type { CareReview } from '@/api/types';
import { formatDate } from '@/lib/dates';
import { format, t } from '@/strings';
import { useTheme } from '@/theme';

import { Avatar } from './Avatar';
import { Button } from './Button';
import { Card } from './Card';
import { RatingPaws } from './RatingInput';
import { Text } from './Text';

export interface ReviewRowProps {
  review: CareReview;
  /** Opens the author's profile; absent when the author deleted their account or wrote it. */
  onOpenAuthor?: () => void;
  /** « Signaler »: given for anyone else's review (never the reader's own, 409 `report.self`). */
  onReport?: () => void;
}

/**
 * One published review of a person: the author (a deleted account stays « Compte supprimé »), the
 * rating in paws, the date and the text, each reportable. The review does not name the kind of
 * care: the API gives the request id only, and nothing here reads it for each row.
 */
export function ReviewRow({ review, onOpenAuthor, onReport }: ReviewRowProps) {
  const { spacing } = useTheme();
  const { author } = review;
  const name = author?.displayName ?? t.review.deletedAuthor;
  const date = formatDate(review.publishedAt ?? review.createdAt);
  return (
    <Card style={{ gap: spacing.sm }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
        {author ? (
          <Avatar name={author.displayName} photoUrl={author.photoUrl} size={40} />
        ) : (
          <Avatar name="" photoUrl={null} size={40} />
        )}
        <View style={{ flex: 1 }}>
          {onOpenAuthor && author ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={format(t.review.authorA11y, { name })}
              onPress={onOpenAuthor}
            >
              <Text variant="subheading">{name}</Text>
            </Pressable>
          ) : (
            <Text variant="subheading" color={author ? 'text' : 'textMuted'}>
              {name}
            </Text>
          )}
          <Text variant="caption" color="textMuted">
            {date}
          </Text>
        </View>
        <RatingPaws value={review.rating} />
      </View>
      <Text selectable>{review.text}</Text>
      {onReport ? (
        <Button
          label={t.review.report}
          accessibilityLabel={format(t.review.reportA11y, { name })}
          variant="secondary"
          onPress={onReport}
        />
      ) : null}
    </Card>
  );
}
