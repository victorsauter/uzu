import { View } from 'react-native';

import { useTheme } from '@/theme';

import { Chip } from './Chip';

export interface TagListProps {
  /** Labels to show, already in French. */
  labels: readonly string[];
  /**
   * `interest` (default): the quiet `surfaceMuted` capsules of a member's interests (mock-up M-Profil);
   * `tag`: the soft fawn capsules of a short list of highlights (a candidate's row).
   */
  kind?: 'interest' | 'tag';
}

/** Read-only tags (chips of 28, not buttons) that wrap over several lines (interests of a member). */
export function TagList({ labels, kind = 'interest' }: TagListProps) {
  const { spacing } = useTheme();
  if (labels.length === 0) return null;
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
      {labels.map((label) => (
        <Chip key={label} kind={kind} label={label} />
      ))}
    </View>
  );
}
