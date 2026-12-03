import { View } from 'react-native';

import type { SocialProof as SocialProofData } from '@/api/types';
import { format, plural, t } from '@/strings';
import { useTheme } from '@/theme';

import { Avatar } from './Avatar';
import { AvatarStack } from './AvatarStack';
import { Card } from './Card';
import { Icon } from './Icon';
import { Text } from './Text';

/** « Léa », from « Léa Martin »: how the screen names someone in a sentence. */
export function firstName(displayName: string): string {
  return displayName.trim().split(/\s+/)[0] ?? displayName;
}

/** « Léa », « Léa et Hugo », « Léa, Hugo et Sam », « Léa, Hugo, Sam et 2 autres » (`total` counts everyone). */
export function joinNames(names: string[], total = names.length): string {
  const others = total - names.length;
  const parts = names.map(firstName);
  if (others > 0) parts.push(plural(t.friends.othersCount, others));
  if (parts.length < 2) return parts[0] ?? '';
  return `${parts.slice(0, -1).join(', ')} ${t.friends.and} ${parts[parts.length - 1]}`;
}

export interface SocialProofProps {
  /** `socialProof` of the public profile of someone else. */
  proof: SocialProofData;
  /** Display name of the person whose profile it is. */
  name: string;
}

/**
 * « Ce qui vous relie »: the friends in common (stacked avatars and names), the walks done together
 * and my friends who walked with this person. With no link at all, one quiet line and the idea of
 * proposing a walk. Never shown on one's own profile (the API sends no proof there).
 */
export function SocialProof({ proof, name }: SocialProofProps) {
  const { spacing } = useTheme();
  const { mutualFriendCount, mutualFriends, walksTogether, friendsWhoWalkedWith } = proof;
  const alsoWalked = friendsWhoWalkedWith.count - friendsWhoWalkedWith.friends.length;
  const linked = mutualFriendCount > 0 || walksTogether > 0 || friendsWhoWalkedWith.count > 0;
  const first = firstName(name);

  return (
    <View style={{ gap: spacing.md }}>
      <Text variant="heading">{t.friends.proofTitle}</Text>
      <Card>
        {!linked ? (
          <>
            <Text color="textMuted">{t.friends.noLink}</Text>
            <Text color="textMuted">{t.friends.proposeWalk}</Text>
          </>
        ) : null}
        {mutualFriendCount > 0 ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
            <AvatarStack
              users={mutualFriends}
              accessibilityLabel={format(t.friends.mutualFriendsWith, {
                names: joinNames(
                  mutualFriends.map((friend) => friend.displayName),
                  mutualFriendCount,
                ),
              })}
            />
            <View style={{ flex: 1 }}>
              <Text variant="subheading">{plural(t.friends.mutualFriends, mutualFriendCount)}</Text>
              <Text variant="caption" color="textMuted">
                {joinNames(
                  mutualFriends.map((friend) => friend.displayName),
                  mutualFriendCount,
                )}
              </Text>
            </View>
          </View>
        ) : null}
        {walksTogether > 0 ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
            <Icon name="paw" size={24} color="primary" />
            <Text variant="subheading" style={{ flex: 1 }}>
              {plural(t.friends.walksTogether, walksTogether)}
            </Text>
          </View>
        ) : null}
        {friendsWhoWalkedWith.friends.map((friend) => (
          <View
            key={friend.id}
            style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}
          >
            <Avatar name={friend.displayName} photoUrl={friend.photoUrl} size={28} />
            <Text style={{ flex: 1 }}>
              {format(t.friends.walkedWith, { friend: firstName(friend.displayName), name: first })}
            </Text>
          </View>
        ))}
        {alsoWalked > 0 ? (
          <Text color="textMuted">
            {plural(t.friends.walkedWithOthers, alsoWalked, { name: first })}
          </Text>
        ) : null}
      </Card>
    </View>
  );
}
