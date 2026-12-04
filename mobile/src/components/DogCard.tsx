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
 * Dog as a card (charter 6.4): avatar 64, name, breed when known, then size and sociability on one
 * line, and « aussi avec … » when the dog has other humans than the profile's. On a profile it sits
 * in the sand coat block (« Mes chiens ») or on the page, as a plain card.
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
        <Avatar name={dog.name} photo={dog} size="lg" kind="dog" />
        <View style={{ flex: 1 }}>
          <Text variant="subheading" numberOfLines={lines}>
            {dog.name}
          </Text>
          {dog.breed ? (
            <Text color="textMuted" numberOfLines={lines}>
              {dog.breed}
            </Text>
          ) : null}
          <Text variant="caption" color="textMuted" numberOfLines={lines}>
            {summary}
          </Text>
          {carerLabel ? <Badge label={carerLabel} tone="primary" /> : null}
          <LegalCategoryBadge category={dog.legalCategory} />
          {also && firstOther ? (
            <View
              testID="dog-also-with"
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: spacing.sm,
                marginTop: spacing.xs,
              }}
            >
              <Avatar name={firstOther.displayName} photo={firstOther} size="tag" />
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
