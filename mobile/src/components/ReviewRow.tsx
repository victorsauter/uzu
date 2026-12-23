import { View } from 'react-native';

import type { CareReview } from '@/api/types';
import { formatDate } from '@/lib/dates';
import { format, t } from '@/strings';
import { useTheme } from '@/theme';

import { Avatar } from './Avatar';
import { useListGroupPosition } from './ListGroup';
import { PressableScale } from './PressableScale';
import { RatingPaws } from './RatingInput';
import { Text } from './Text';
import { TextLink } from './TextLink';

export interface ReviewRowProps {
  review: CareReview;
  /** Opens the author's profile; absent when the author deleted their account or wrote it. */
  onOpenAuthor?: () => void;
  /** « Signaler »: given for anyone else's review (never the reader's own, 409 `report.self`). */
  onReport?: () => void;
}

/**
 * One published review of a person, as a row of a `ListGroup` (charter 4.8, 5.3: a list is one
 * grouped card, not a card per row): the author (a deleted account stays « Compte supprimé »), the
 * rating in paws, the date and the text, then « Signaler » as a text link. The review does not name
 * the kind of care: the API gives the request id only, and nothing here reads it for each row.
 * The hairline above it is drawn here, as the rows of the group do.
 */
export function ReviewRow({ review, onOpenAuthor, onReport }: ReviewRowProps) {
  const { colors, spacing, borderWidths, touchTarget } = useTheme();
  const { first } = useListGroupPosition();
  const { author } = review;
  const name = author?.displayName ?? t.review.deletedAuthor;
  const date = formatDate(review.publishedAt ?? review.createdAt);
  const head = (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
      {author ? (
        <Avatar name={author.displayName} photo={author} size="md" />
      ) : (
        <Avatar name="" size="md" />
      )}
      <View style={{ flex: 1 }}>
        <Text variant="subheading" color={author ? 'text' : 'textMuted'}>
          {name}
        </Text>
        <Text variant="caption" color="textMuted">
          {date}
        </Text>
      </View>
      <RatingPaws value={review.rating} />
    </View>
  );
  return (
    <View style={{ padding: spacing.lg, gap: spacing.sm }}>
      {first ? null : (
        <View
          testID="review-separator"
          pointerEvents="none"
          style={{
            position: 'absolute',
            top: 0,
            right: 0,
            left: spacing.lg,
            height: borderWidths.hairline,
            backgroundColor: colors.border,
          }}
        />
      )}
      {onOpenAuthor && author ? (
        <PressableScale
          accessibilityRole="button"
          accessibilityLabel={format(t.review.authorA11y, { name })}
          onPress={onOpenAuthor}
          style={{ minHeight: touchTarget }}
        >
          {head}
        </PressableScale>
      ) : (
        head
      )}
      <Text selectable>{review.text}</Text>
      {onReport ? (
        <View style={{ alignItems: 'flex-start' }}>
          <TextLink
            label={t.review.report}
            accessibilityRole="button"
            accessibilityLabel={format(t.review.reportA11y, { name })}
            onPress={onReport}
          />
        </View>
      ) : null}
    </View>
  );
}
