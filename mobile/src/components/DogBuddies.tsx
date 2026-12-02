import { Pressable, View } from 'react-native';

import type { DogBuddy } from '@/api/types';
import { format, plural, t } from '@/strings';
import { useLineLimit, useTheme } from '@/theme';

import { Avatar } from './Avatar';
import { Text } from './Text';

const AVATAR = 64;

export interface DogBuddiesProps {
  /** Already ordered by the API (most shared walks first). */
  buddies: readonly DogBuddy[] | undefined;
  /** Opens a buddy's page. */
  onOpenDog: (dogId: string) => void;
}

/**
 * « Ses copains de balade »: round pictures of the other dogs met on walks, each with its name
 * and « 7 balades » (the walks done together). Touching one opens its page. The whole block is
 * absent when there is no buddy (or while they are not known yet).
 */
export function DogBuddies({ buddies, onOpenDog }: DogBuddiesProps) {
  const { spacing } = useTheme();
  const lines = useLineLimit(1);
  if (!buddies || buddies.length === 0) return null;

  return (
    <View testID="dog-buddies" style={{ gap: spacing.md }}>
      <Text variant="heading">{t.dog.buddiesTitle}</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md }}>
        {buddies.map(({ dog, sharedWalks }) => {
          const walks = plural(t.dog.buddyWalks, sharedWalks);
          return (
            <Pressable
              key={dog.id}
              accessibilityRole="button"
              accessibilityLabel={format(t.dog.buddyA11y, { name: dog.name, walks })}
              accessibilityHint={t.dog.buddyHint}
              onPress={() => onOpenDog(dog.id)}
              hitSlop={4}
              style={{ width: AVATAR + spacing.lg, alignItems: 'center', gap: spacing.xs }}
            >
              <Avatar name={dog.name} photoUrl={dog.photoUrl} size={AVATAR} placeholderIcon="paw" />
              <Text variant="label" align="center" numberOfLines={lines}>
                {dog.name}
              </Text>
              <Text variant="caption" color="textMuted" align="center" numberOfLines={lines}>
                {walks}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}
