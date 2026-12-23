import { View } from 'react-native';

import type { SocialProof as SocialProofData } from '@/api/types';
import { firstName, joinNames } from '@/lib/names';
import { format, plural, t } from '@/strings';
import { useTheme } from '@/theme';

import { Avatar } from './Avatar';
import { AvatarStack } from './AvatarStack';
import { Card } from './Card';
import { Icon } from './Icon';
import { Text } from './Text';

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
  const mutualNames = joinNames(
    mutualFriends.map((friend) => firstName(friend.displayName)),
    { total: mutualFriendCount },
  );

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
                names: mutualNames,
              })}
            />
            <View style={{ flex: 1 }}>
              <Text variant="subheading">{plural(t.friends.mutualFriends, mutualFriendCount)}</Text>
              <Text variant="caption" color="textMuted">
                {mutualNames}
              </Text>
            </View>
          </View>
        ) : null}
        {walksTogether > 0 ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
            <Icon name="paw" size="lg" color="primary" />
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
            <Avatar name={friend.displayName} photo={friend} size="xs" />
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
