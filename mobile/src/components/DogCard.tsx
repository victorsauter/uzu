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
import { PressableScale } from './PressableScale';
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

/**
 * Dog as a tile of the two-column grid of « Mes chiens » (charter 6.4, mock-up M-Profil): a centred
 * `surface` tile (radius 12, padding 12 and 8) with the picture (64), the name in the display face
 * and, on two lines, the breed (when known) and the size. What the row card adds only when it
 * applies stays, centred under them: « Gardien régulier », the legal category, « aussi avec … ».
 * The whole tile is the target.
 */
export function DogTile({ dog, onPress, profileUserId, showMyRole = false }: DogCardProps) {
  const { colors, radii, spacing } = useTheme();
  const intent = useIntentPrefetch();
  const lines = useLineLimit(1);
  const size = enumLabel('DogSize', dog.size);
  const also = profileUserId ? alsoWithPhrase(dog.members, profileUserId) : null;
  const carerLabel = showMyRole && dog.myRole === 'Carer' ? enumLabel('DogMyRole', 'Carer') : null;
  return (
    <PressableScale
      size="large"
      onPress={onPress}
      onPressIn={onPress ? () => intent.dog(dog.id) : undefined}
      accessibilityRole={onPress ? 'button' : undefined}
      accessibilityLabel={[dog.name, dog.breed, size, carerLabel, also].filter(Boolean).join(', ')}
      style={{
        flex: 1,
        alignItems: 'center',
        gap: spacing.sm,
        paddingVertical: spacing.md,
        paddingHorizontal: spacing.sm,
        borderRadius: radii.md,
        backgroundColor: colors.surface,
      }}
    >
      <Avatar name={dog.name} photo={dog} size="lg" kind="dog" decorative />
      <View style={{ alignItems: 'center', gap: spacing.xs / 2, alignSelf: 'stretch' }}>
        <Text variant="tileTitle" align="center" numberOfLines={lines}>
          {dog.name}
        </Text>
        <Text variant="caption" color="textMuted" align="center">
          {dog.breed ? `${dog.breed}\n${size}` : size}
        </Text>
      </View>
      {carerLabel ? (
        <View>
          <Badge label={carerLabel} tone="primary" />
        </View>
      ) : null}
      {dog.legalCategory && dog.legalCategory !== 'None' ? (
        <View>
          <LegalCategoryBadge category={dog.legalCategory} />
        </View>
      ) : null}
      {also ? (
        <Text
          testID="dog-also-with"
          variant="caption"
          color="textMuted"
          align="center"
          numberOfLines={lines}
        >
          {also}
        </Text>
      ) : null}
    </PressableScale>
  );
}
