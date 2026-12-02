import { Pressable, View } from 'react-native';

import type { UserStats } from '@/api/types';
import { plural, t } from '@/strings';
import { useTheme } from '@/theme';

import { Card } from './Card';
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
}

/** Row of figures of a profile: walks done, walk buddies and friends. */
export function ProfileStats({
  stats,
  friendCount,
  onFriendsPress,
  friendsHint,
}: ProfileStatsProps) {
  const { spacing } = useTheme();
  return (
    <View style={{ flexDirection: 'row', gap: spacing.md }}>
      <Figure count={stats.walksDone} label={plural(t.profile.walksDone, stats.walksDone)} />
      <Figure count={stats.walkBuddies} label={plural(t.profile.walkBuddies, stats.walkBuddies)} />
      {friendCount !== undefined ? (
        <Figure
          count={friendCount}
          label={plural(t.friends.figure, friendCount)}
          onPress={onFriendsPress}
          accessibilityHint={friendsHint}
        />
      ) : null}
    </View>
  );
}
