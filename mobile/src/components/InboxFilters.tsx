import { enumValues } from '@/api/enums';
import type { ConversationFilter } from '@/api/types';
import { enumLabel, t } from '@/strings';
import { buttonPaddings, spacing } from '@/theme';

import { Chip, ChipRow } from './Chip';
import type { IconName } from './Icon';

export interface InboxFiltersProps {
  value: ConversationFilter;
  onChange: (filter: ConversationFilter) => void;
}

/** The glyph before each label (mock-up `M-Discussions`): « Toutes » has none. */
const filterIcons: Partial<Record<ConversationFilter, IconName>> = {
  Walks: 'pawMark',
  Direct: 'personMark',
  Care: 'houseMark',
};

/**
 * « Toutes », « Balades », « Privées », « Gardes »: exactly one chip is lit. The chips are drawn as
 * in the mock-up: 14 of padding, 8 between the icon and the label, and a long fade where the row
 * runs past the edge.
 */
export function InboxFilters({ value, onChange }: InboxFiltersProps) {
  return (
    <ChipRow longFade accessibilityRole="radiogroup" accessibilityLabel={t.inbox.filtersA11y}>
      {enumValues.ConversationFilter.map((filter) => (
        <Chip
          key={filter}
          label={enumLabel('ConversationFilter', filter)}
          icon={filterIcons[filter]}
          gap={spacing.sm}
          paddingHorizontal={buttonPaddings.sm}
          role="radio"
          selected={value === filter}
          onPress={() => onChange(filter)}
        />
      ))}
    </ChipRow>
  );
}
