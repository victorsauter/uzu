import { View } from 'react-native';

import type { FeedFilter } from '@/api/types';
import { t } from '@/strings';
import { useTheme } from '@/theme';

import { Chip } from './Chip';

export interface FeedFilterChipsProps {
  /** The active filter; `All` when no chip is lit. */
  value: FeedFilter;
  onChange: (filter: FeedFilter) => void;
}

const chips: { filter: Exclude<FeedFilter, 'All'>; label: string }[] = [
  { filter: 'Nearby', label: t.feed.nearby },
  { filter: 'Friends', label: t.feed.friends },
];

/**
 * « Autour de moi » and « Mes amis »: one chip lit at most. Touching the lit chip again turns it off
 * and the feed goes back to everything (`All`), so there is no « Tout » chip.
 */
export function FeedFilterChips({ value, onChange }: FeedFilterChipsProps) {
  const { spacing } = useTheme();
  return (
    <View
      accessibilityLabel={t.feed.filtersA11y}
      style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}
    >
      {chips.map(({ filter, label }) => (
        <Chip
          key={filter}
          label={label}
          selected={value === filter}
          onPress={() => onChange(value === filter ? 'All' : filter)}
        />
      ))}
    </View>
  );
}
