import { View } from 'react-native';

import { inEnumOrder } from '@/api/enums';
import type { CarerProfile } from '@/api/types';
import { enumLabel, t } from '@/strings';
import { useTheme } from '@/theme';

import { Card } from './Card';
import { Text } from './Text';

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <View accessible accessibilityLabel={`${label} : ${value}`}>
      <Text variant="caption" color="textMuted">
        {label}
      </Text>
      <Text>{value}</Text>
    </View>
  );
}

export interface CarerCardProps {
  profile: CarerProfile;
}

/**
 * « Garde » block of a public profile: what the person offers (kinds, places, dog sizes,
 * housing, garden, other animals, usual days, a word). The days start on Monday.
 */
export function CarerCard({ profile }: CarerCardProps) {
  const { spacing } = useTheme();
  const facts: { label: string; value: string }[] = [];
  const kinds = inEnumOrder('CareKind', profile.careKinds);
  if (kinds.length > 0) {
    facts.push({
      label: t.carer.factKinds,
      value: kinds.map((kind) => enumLabel('CareKind', kind)).join(', '),
    });
  }
  const places = inEnumOrder('CarePlace', profile.places);
  if (places.length > 0) {
    facts.push({
      label: t.carer.factPlaces,
      value: places.map((place) => enumLabel('CarePlace', place)).join(', '),
    });
  }
  const sizes = inEnumOrder('DogSize', profile.acceptedSizes);
  if (sizes.length > 0) {
    facts.push({
      label: t.carer.factSizes,
      value: sizes.map((size) => enumLabel('DogSize', size)).join(', '),
    });
  }
  if (profile.housing) {
    facts.push({ label: t.carer.factHousing, value: enumLabel('Housing', profile.housing) });
  }
  if (profile.hasEnclosedGarden) {
    facts.push({ label: t.carer.factGarden, value: t.carer.factGardenYes });
  }
  if (profile.otherAnimals) {
    facts.push({ label: t.carer.factOtherAnimals, value: profile.otherAnimals });
  }
  const days = inEnumOrder('DayOfWeek', profile.usualDays);
  if (days.length > 0) {
    facts.push({
      label: t.carer.factDays,
      value: days.map((day) => enumLabel('DayOfWeek', day)).join(', '),
    });
  }

  return (
    <Card style={{ gap: spacing.md }}>
      {facts.map((fact) => (
        <Fact key={fact.label} {...fact} />
      ))}
      {profile.note ? <Text color="textMuted">{profile.note}</Text> : null}
    </Card>
  );
}
