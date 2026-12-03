import type { ReactNode } from 'react';
import { Pressable, View } from 'react-native';

import { useIntentPrefetch } from '@/api/prefetch';
import type { UserSummary } from '@/api/types';
import { format, t } from '@/strings';
import { useTheme } from '@/theme';

import { Avatar } from './Avatar';
import { Icon } from './Icon';
import { ListItem } from './ListItem';
import { Text } from './Text';

export interface FriendRowProps {
  user: UserSummary;
  /** Under the name: the reason of a suggestion, since when a friendship lasts… */
  subtitle?: string;
  /** Short message that came with a request, shown in full under the name. */
  message?: string | null;
  /** Buttons under the row (« Accepter » and « Ignorer », « Ajouter »…). */
  actions?: ReactNode;
  /** Opens the profile of this person. */
  onPress?: () => void;
  /** Reports the message of a request I received: shown under the message, only with one. */
  onReport?: () => void;
}

/**
 * One person in a list of friends, requests or suggestions: avatar and name (a tap opens the
 * profile), what links us, the message of a request and the buttons that answer it.
 */
export function FriendRow({ user, subtitle, message, actions, onPress, onReport }: FriendRowProps) {
  const { spacing } = useTheme();
  const intent = useIntentPrefetch();
  return (
    <View>
      <ListItem
        title={user.displayName}
        subtitle={subtitle}
        left={<Avatar name={user.displayName} photoUrl={user.photoUrl} />}
        right={onPress ? <Icon name="chevron" size={16} color="textMuted" /> : undefined}
        onPress={onPress}
        onPressIn={onPress ? () => intent.user(user.id) : undefined}
      />
      {message || actions ? (
        <View
          style={{
            gap: spacing.md,
            paddingHorizontal: spacing.lg,
            paddingBottom: spacing.md,
          }}
        >
          {message ? <Text>{message}</Text> : null}
          {message && onReport ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={format(t.friends.reportA11y, { name: user.displayName })}
              hitSlop={8}
              onPress={onReport}
              style={{ alignSelf: 'flex-start' }}
            >
              <Text variant="caption" color="textMuted" style={{ fontWeight: '600' }}>
                {t.friends.report}
              </Text>
            </Pressable>
          ) : null}
          {actions ? (
            <View style={{ flexDirection: 'row', gap: spacing.md }}>{actions}</View>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}
