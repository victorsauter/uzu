import { View } from 'react-native';

import { SOUVENIR_MAX_DOGS } from '@/api/souvenirs';
import type { DogSummary } from '@/api/types';
import { format, t } from '@/strings';
import { useTheme } from '@/theme';

import { ChoiceGroup } from './Chip';
import { Text } from './Text';

export interface DogTagPickerProps {
  /** The dogs the person may tag (their own). */
  dogs: readonly Pick<DogSummary, 'id' | 'name'>[];
  /** Ids of the dogs tagged. */
  value: readonly string[];
  onChange: (ids: string[]) => void;
  /** At most this many dogs (10 for a souvenir). */
  max?: number;
}

/** « Chiens sur les photos »: one chip per dog, several can be tagged, up to `max`. */
export function DogTagPicker({
  dogs,
  value,
  onChange,
  max = SOUVENIR_MAX_DOGS,
}: DogTagPickerProps) {
  const { spacing } = useTheme();
  if (dogs.length === 0) return <Text color="textMuted">{t.souvenir.dogsNone}</Text>;
  return (
    <View style={{ gap: spacing.sm }}>
      <ChoiceGroup
        multiple
        accessibilityLabel={t.souvenir.dogsGroup}
        options={dogs.map((dog) => ({ value: dog.id, label: dog.name }))}
        value={value}
        onChange={(ids) => {
          // A tag added past the limit is ignored; removing one is always possible.
          if (ids.length <= max || ids.length < value.length) onChange(ids);
        }}
      />
      {value.length >= max ? (
        <Text variant="caption" color="textMuted" accessibilityLiveRegion="polite">
          {format(t.souvenir.dogsMax, { max })}
        </Text>
      ) : null}
    </View>
  );
}
