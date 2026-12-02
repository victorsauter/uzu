import type { DogLegalCategory } from '@/api/enums';
import { enumLabel, format, t } from '@/strings';

import { Badge } from './Badge';

export interface LegalCategoryBadgeProps {
  category: DogLegalCategory | null | undefined;
}

/** « Catégorie 1 · muselière » for a category 1 or 2 dog; nothing for any other dog. */
export function LegalCategoryBadge({ category }: LegalCategoryBadgeProps) {
  if (!category || category === 'None') return null;
  return (
    <Badge
      tone="warning"
      icon="warning"
      label={format(t.dog.legalBadge, { category: enumLabel('DogLegalCategory', category) })}
    />
  );
}
