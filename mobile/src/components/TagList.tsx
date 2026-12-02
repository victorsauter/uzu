import { View } from 'react-native';

import { useTheme } from '@/theme';

import { Badge } from './Badge';

export interface TagListProps {
  /** Labels to show, already in French. */
  labels: readonly string[];
}

/** Read-only chips that wrap over several lines (interests of a member). */
export function TagList({ labels }: TagListProps) {
  const { spacing } = useTheme();
  if (labels.length === 0) return null;
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
      {labels.map((label) => (
        <Badge key={label} label={label} tone="primary" />
      ))}
    </View>
  );
}
