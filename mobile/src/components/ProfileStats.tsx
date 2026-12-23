import { View } from 'react-native';

import type { ReviewSummary, UserStats } from '@/api/types';
import { formatAverage } from '@/lib/reviews';
import { format, plural, t } from '@/strings';
import { useLargeText, useTheme } from '@/theme';

import { Card } from './Card';
import { Icon } from './Icon';
import { PressableScale } from './PressableScale';
import { Text } from './Text';

interface FigureProps {
  count: number;
  label: string;
  /** Text enlarged: the figure takes the whole width, number and label on one line. */
  stacked: boolean;
  /** Makes the figure a button (the friend count, when the list may be opened). */
  onPress?: () => void;
  accessibilityHint?: string;
}

function Figure({ count, label, stacked, onPress, accessibilityHint }: FigureProps) {
  const { spacing, radii } = useTheme();
  // Side by side the three cards have the same height (the cell stretches, the card fills it) and
  // their label wraps between words, and the three figures sit on one line whatever the labels
  // (flex-start: a label on two lines does not push its figure down); stacked, each one is a line
  // across the screen.
  const card = (
    <Card
      style={
        stacked
          ? { flexDirection: 'row', alignItems: 'center', gap: spacing.md }
          : { flex: 1, alignItems: 'center', justifyContent: 'flex-start', gap: spacing.xs }
      }
    >
      <Text variant="title" align={stacked ? 'left' : 'center'}>
        {count}
      </Text>
      <Text
        variant="caption"
        color="textMuted"
        align={stacked ? 'left' : 'center'}
        style={stacked ? { flex: 1 } : undefined}
      >
        {label}
      </Text>
    </Card>
  );
  const cell = stacked ? undefined : { flex: 1 };
  if (!onPress) {
    return (
      <View accessible accessibilityLabel={`${count} ${label}`} style={cell}>
        {card}
      </View>
    );
  }
  return (
    <PressableScale
      size="large"
      accessibilityRole="button"
      accessibilityLabel={`${count} ${label}`}
      accessibilityHint={accessibilityHint}
      onPress={onPress}
      style={[cell, { borderRadius: radii.lg }]}
    >
      {card}
    </PressableScale>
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
  const stacked = useLargeText();
  return (
    <View style={{ gap: spacing.md }}>
      <View
        testID="profile-stats-figures"
        style={{ flexDirection: stacked ? 'column' : 'row', gap: spacing.md }}
      >
        <Figure
          count={stats.walksDone}
          label={plural(t.profile.walksDone, stats.walksDone)}
          stacked={stacked}
        />
        <Figure
          stacked={stacked}
          count={stats.walkBuddies}
          label={plural(t.profile.walkBuddies, stats.walkBuddies)}
        />
        {friendCount !== undefined ? (
          <Figure
            stacked={stacked}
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
  const { spacing, radii } = useTheme();
  const average = formatAverage(summary.average ?? 0);
  const label = format(t.review.summaryA11y, { count: summary.count, average });
  const card = (
    <Card style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
      <Icon name="pawFilled" size="lg" color="primary" />
      <View style={{ flex: 1 }}>
        <Text variant="title">{average}</Text>
        <Text variant="caption" color="textMuted">
          {plural(t.review.count, summary.count)}
        </Text>
      </View>
      {onPress ? <Icon name="chevron" size="sm" color="textMuted" /> : null}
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
    <PressableScale
      size="large"
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={hint}
      onPress={onPress}
      style={{ borderRadius: radii.lg }}
    >
      {card}
    </PressableScale>
  );
}
