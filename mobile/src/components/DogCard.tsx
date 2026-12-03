import { View } from 'react-native';

import { useIntentPrefetch } from '@/api/prefetch';
import type { Dog } from '@/api/types';
import { alsoWithPhrase, otherHumans } from '@/lib/dogMembers';
import { enumLabel, format, t } from '@/strings';
import { useLineLimit, useTheme } from '@/theme';

import { Avatar } from './Avatar';
import { Badge } from './Badge';
import { Card } from './Card';
import { LegalCategoryBadge } from './LegalCategoryBadge';
import { Text } from './Text';

export function dogSummary(dog: Dog): string {
  return format(t.dog.summary, {
    size: enumLabel('DogSize', dog.size),
    sociability: enumLabel('Sociability', dog.sociability),
  });
}

export interface DogCardProps {
  dog: Dog;
  onPress?: () => void;
  /**
   * The human whose profile lists the dog. When the dog has other humans, a line
   * « aussi avec Camille » says so; without it the line is never shown.
   */
  profileUserId?: string;
  /**
   * My own list of dogs: a dog I only look after is marked « Gardien régulier » (the dogs I own
   * carry no mark: being their owner is the rule).
   */
  showMyRole?: boolean;
}

/**
 * Dog as a card: photo, name, size and sociability on one line, breed when known,
 * and « aussi avec … » when the dog has other humans than the profile's.
 */
export function DogCard({ dog, onPress, profileUserId, showMyRole = false }: DogCardProps) {
  const { spacing } = useTheme();
  const intent = useIntentPrefetch();
  const lines = useLineLimit(1);
  const summary = dogSummary(dog);
  const also = profileUserId ? alsoWithPhrase(dog.members, profileUserId) : null;
  const firstOther = profileUserId ? otherHumans(dog.members, profileUserId)[0] : undefined;
  const carerLabel = showMyRole && dog.myRole === 'Carer' ? enumLabel('DogMyRole', 'Carer') : null;
  return (
    <Card
      onPress={onPress}
      onPressIn={onPress ? () => intent.dog(dog.id) : undefined}
      accessibilityLabel={[dog.name, summary, carerLabel, also].filter(Boolean).join(', ')}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
        <Avatar name={dog.name} photoUrl={dog.photoUrl} size={64} />
        <View style={{ flex: 1 }}>
          <Text variant="subheading" numberOfLines={lines}>
            {dog.name}
          </Text>
          <Text color="textMuted" numberOfLines={lines}>
            {summary}
          </Text>
          {carerLabel ? <Badge label={carerLabel} tone="primary" /> : null}
          <LegalCategoryBadge category={dog.legalCategory} />
          {dog.breed ? (
            <Text variant="caption" color="textMuted" numberOfLines={lines}>
              {dog.breed}
            </Text>
          ) : null}
          {also && firstOther ? (
            <View
              testID="dog-also-with"
              style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginTop: 2 }}
            >
              <Avatar name={firstOther.displayName} photoUrl={firstOther.photoUrl} size={20} />
              <Text
                variant="caption"
                color="textMuted"
                numberOfLines={lines}
                style={{ flexShrink: 1 }}
              >
                {also}
              </Text>
            </View>
          ) : null}
        </View>
      </View>
    </Card>
  );
}
