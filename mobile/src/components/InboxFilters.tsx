import { enumValues } from '@/api/enums';
import type { ConversationFilter } from '@/api/types';
import { enumLabel, t } from '@/strings';

import { Chip, ChipRow } from './Chip';

export interface InboxFiltersProps {
  value: ConversationFilter;
  onChange: (filter: ConversationFilter) => void;
}

/** « Toutes », « Balades », « Privées », « Gardes »: exactly one chip is lit. */
export function InboxFilters({ value, onChange }: InboxFiltersProps) {
  return (
    <ChipRow accessibilityRole="radiogroup" accessibilityLabel={t.inbox.filtersA11y}>
      {enumValues.ConversationFilter.map((filter) => (
        <Chip
          key={filter}
          label={enumLabel('ConversationFilter', filter)}
          role="radio"
          selected={value === filter}
          onPress={() => onChange(filter)}
        />
      ))}
    </ChipRow>
  );
}
