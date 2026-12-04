import { View } from 'react-native';

import { useTheme } from '@/theme';

import { Chip } from './Chip';

export interface TagListProps {
  /** Labels to show, already in French. */
  labels: readonly string[];
}

/** Read-only tags (chips of 28, not buttons) that wrap over several lines (interests of a member). */
export function TagList({ labels }: TagListProps) {
  const { spacing } = useTheme();
  if (labels.length === 0) return null;
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
      {labels.map((label) => (
        <Chip key={label} kind="tag" label={label} />
      ))}
    </View>
  );
}
