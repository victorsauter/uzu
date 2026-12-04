import type { ReactNode } from 'react';
import { View } from 'react-native';

import { useIntentPrefetch } from '@/api/prefetch';
import type { UserSummary } from '@/api/types';
import { format, t } from '@/strings';
import { useTheme } from '@/theme';

import { Avatar } from './Avatar';
import { ListRow } from './ListRow';
import { Text } from './Text';
import { TextLink } from './TextLink';

export interface FriendRowProps {
  user: UserSummary;
  /** Under the name: the reason of a suggestion, since when a friendship lasts… */
  subtitle?: string;
  /** Short message that came with a request, shown in full under the name. */
  message?: string | null;
  /**
   * Buttons under the row (« Accepter » and « Ignorer », « Ajouter »…). The row is never the place
   * of the screen's `primary`: callers pass `tonal` and `plain` buttons (charter 4.1).
   */
  actions?: ReactNode;
  /** Opens the profile of this person. */
  onPress?: () => void;
  /** Reports the message of a request I received: shown under the message, only with one. */
  onReport?: () => void;
}

/**
 * One person in a list of friends, requests or suggestions: a `ListRow` of 68 inside a `ListGroup`
 * (avatar and name, a tap opens the profile), what links us, then under it the message of a request
 * and the buttons that answer it (charter 4.8).
 */
export function FriendRow({ user, subtitle, message, actions, onPress, onReport }: FriendRowProps) {
  const { spacing } = useTheme();
  const intent = useIntentPrefetch();
  return (
    <View>
      <ListRow
        title={user.displayName}
        subtitle={subtitle}
        avatar={<Avatar name={user.displayName} photo={user} />}
        onPress={onPress}
        onPressIn={onPress ? () => intent.user(user.id) : undefined}
      />
      {message || actions ? (
        <View
          style={{
            gap: spacing.sm,
            paddingHorizontal: spacing.lg,
            paddingBottom: spacing.md,
          }}
        >
          {message ? <Text>{message}</Text> : null}
          {message && onReport ? (
            <View style={{ alignSelf: 'flex-start' }}>
              <TextLink
                label={t.friends.report}
                accessibilityLabel={format(t.friends.reportA11y, { name: user.displayName })}
                accessibilityRole="button"
                onPress={onReport}
              />
            </View>
          ) : null}
          {actions ? (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
              {actions}
            </View>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}
