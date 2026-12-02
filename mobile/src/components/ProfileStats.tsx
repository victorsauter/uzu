import { View } from 'react-native';

import type { UserStats } from '@/api/types';
import { plural, t } from '@/strings';
import { useTheme } from '@/theme';

import { Card } from './Card';
import { Text } from './Text';

function Figure({ count, label }: { count: number; label: string }) {
  const { spacing } = useTheme();
  return (
    <View accessible accessibilityLabel={`${count} ${label}`} style={{ flex: 1 }}>
      <Card style={{ alignItems: 'center', gap: spacing.xs }}>
        <Text variant="title" align="center">
          {count}
        </Text>
        <Text variant="caption" color="textMuted" align="center">
          {label}
        </Text>
      </Card>
    </View>
  );
}

export interface ProfileStatsProps {
  stats: UserStats;
}

/** Row of figures of a profile: walks done and walk buddies. */
export function ProfileStats({ stats }: ProfileStatsProps) {
  const { spacing } = useTheme();
  return (
    <View style={{ flexDirection: 'row', gap: spacing.md }}>
      <Figure count={stats.walksDone} label={plural(t.profile.walksDone, stats.walksDone)} />
      <Figure count={stats.walkBuddies} label={plural(t.profile.walkBuddies, stats.walkBuddies)} />
    </View>
  );
}
