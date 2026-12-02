import { Pressable, View } from 'react-native';

import type { ReviewSummary, UserStats } from '@/api/types';
import { formatAverage } from '@/lib/reviews';
import { format, plural, t } from '@/strings';
import { useTheme } from '@/theme';

import { Card } from './Card';
import { Icon } from './Icon';
import { Text } from './Text';

interface FigureProps {
  count: number;
  label: string;
  /** Makes the figure a button (the friend count, when the list may be opened). */
  onPress?: () => void;
  accessibilityHint?: string;
}

function Figure({ count, label, onPress, accessibilityHint }: FigureProps) {
  const { spacing } = useTheme();
  const card = (
    <Card style={{ alignItems: 'center', gap: spacing.xs }}>
      <Text variant="title" align="center">
        {count}
      </Text>
      <Text variant="caption" color="textMuted" align="center">
        {label}
      </Text>
    </Card>
  );
  if (!onPress) {
    return (
      <View accessible accessibilityLabel={`${count} ${label}`} style={{ flex: 1 }}>
        {card}
      </View>
    );
  }
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${count} ${label}`}
      accessibilityHint={accessibilityHint}
      onPress={onPress}
      style={{ flex: 1 }}
    >
      {card}
    </Pressable>
  );
}

export interface ProfileStatsProps {
  stats: UserStats;
  /** Number of friends: public, shown on every profile. */
  friendCount?: number;
  /** Opens the friend list; given only when the list is visible (my own, or a friend's). */
  onFriendsPress?: () => void;
  friendsHint?: string;
  /** Reviews received: the « avis » figure with the average, shown when there is at least one. */
  reviews?: ReviewSummary;
  /** Opens the list of reviews. */
  onReviewsPress?: () => void;
  reviewsHint?: string;
}

/**
 * Figures of a profile: walks done, walk buddies and friends, then, when the person has reviews,
 * the « avis » figure with the average, which opens the list.
 */
export function ProfileStats({
  stats,
  friendCount,
  onFriendsPress,
  friendsHint,
  reviews,
  onReviewsPress,
  reviewsHint,
}: ProfileStatsProps) {
  const { spacing } = useTheme();
  return (
    <View style={{ gap: spacing.md }}>
      <View style={{ flexDirection: 'row', gap: spacing.md }}>
        <Figure count={stats.walksDone} label={plural(t.profile.walksDone, stats.walksDone)} />
        <Figure
          count={stats.walkBuddies}
          label={plural(t.profile.walkBuddies, stats.walkBuddies)}
        />
        {friendCount !== undefined ? (
          <Figure
            count={friendCount}
            label={plural(t.friends.figure, friendCount)}
            onPress={onFriendsPress}
            accessibilityHint={friendsHint}
          />
        ) : null}
      </View>
      {reviews && reviews.count > 0 && reviews.average !== null ? (
        <ReviewsFigure summary={reviews} onPress={onReviewsPress} hint={reviewsHint} />
      ) : null}
    </View>
  );
}

/** « 4,5 sur 5 · 12 avis »: a card across the row, a button when the list may be opened. */
function ReviewsFigure({
  summary,
  onPress,
  hint,
}: {
  summary: ReviewSummary;
  onPress?: () => void;
  hint?: string;
}) {
  const { spacing } = useTheme();
  const average = formatAverage(summary.average ?? 0);
  const label = format(t.review.summaryA11y, { count: summary.count, average });
  const card = (
    <Card style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
      <Icon name="pawFilled" size={24} color="primary" />
      <View style={{ flex: 1 }}>
        <Text variant="title">{average}</Text>
        <Text variant="caption" color="textMuted">
          {plural(t.review.count, summary.count)}
        </Text>
      </View>
      {onPress ? <Icon name="chevron" size={16} color="textMuted" /> : null}
    </Card>
  );
  if (!onPress) {
    return (
      <View accessible accessibilityLabel={label}>
        {card}
      </View>
    );
  }
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={hint}
      onPress={onPress}
    >
      {card}
    </Pressable>
  );
}
