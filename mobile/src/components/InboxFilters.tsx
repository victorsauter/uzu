import { ScrollView } from 'react-native';

import { enumValues } from '@/api/enums';
import type { ConversationFilter } from '@/api/types';
import { enumLabel, t } from '@/strings';
import { useTheme } from '@/theme';

import { Chip } from './Chip';

export interface InboxFiltersProps {
  value: ConversationFilter;
  onChange: (filter: ConversationFilter) => void;
}

/** « Toutes », « Balades », « Privées », « Gardes »: exactly one chip is lit. */
export function InboxFilters({ value, onChange }: InboxFiltersProps) {
  const { spacing } = useTheme();
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      accessibilityRole="radiogroup"
      accessibilityLabel={t.inbox.filtersA11y}
      contentContainerStyle={{ gap: spacing.sm }}
    >
      {enumValues.ConversationFilter.map((filter) => (
        <Chip
          key={filter}
          label={enumLabel('ConversationFilter', filter)}
          role="radio"
          selected={value === filter}
          onPress={() => onChange(filter)}
        />
      ))}
    </ScrollView>
  );
}
