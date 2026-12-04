import { View } from 'react-native';

import { useIntentPrefetch } from '@/api/prefetch';
import type { ConversationSummary } from '@/api/types';
import { formatRelative } from '@/lib/dates';
import { enumLabel, format, plural, t } from '@/strings';
import { useTheme } from '@/theme';

import { Avatar } from './Avatar';
import { Badge } from './Badge';
import { CountBadge } from './CountBadge';
import { ListRow } from './ListRow';
import { Text } from './Text';

export interface ConversationRowProps {
  conversation: ConversationSummary;
  onPress: () => void;
  /** Reference time of « Il y a 5 min » (tests). */
  now?: Date;
}

/**
 * The last message of a row: « Hugo : on se gare où ? », « Message indisponible » when it was
 * removed or hidden (the API sends neither its text nor its author), « Pas encore de message »
 * without any.
 */
export function lastMessagePreview(conversation: ConversationSummary): string {
  const last = conversation.lastMessage;
  if (!last) return t.inbox.noMessage;
  if (!last.text) return t.inbox.lastMessageUnavailable;
  return last.authorName
    ? format(t.inbox.lastMessage, { name: last.authorName, text: last.text })
    : last.text;
}

/**
 * One conversation of the Discussions tab (charter 6.5), a `ListRow` of 68 for a `ListGroup`: a
 * paw on a fawn circle for a walk discussion, the other person's avatar for a private or care
 * conversation (with the « Garde » tag), the title, the last message on one line, and at the right
 * when it was written and the unread count. An unread conversation is not marked by colour alone:
 * its last message is in `captionStrong` and `text`, its time is in fawn next to a fawn
 * `CountBadge`, and its accessibility label says how many messages are unread.
 */
export function ConversationRow({ conversation, onPress, now }: ConversationRowProps) {
  const { spacing } = useTheme();
  const intent = useIntentPrefetch();
  const { kind, title, avatars, lastMessage, unreadCount } = conversation;
  const person = kind === 'Walk' ? undefined : avatars[0];
  const preview = lastMessagePreview(conversation);
  const unread = unreadCount > 0;
  const unreadLabel = unread ? plural(t.inbox.unread, unreadCount) : null;
  const when = lastMessage ? formatRelative(lastMessage.createdAt, now) : null;
  const label = [
    title,
    kind === 'Care' ? enumLabel('ConversationKind', kind) : null,
    preview,
    when,
    unreadLabel,
  ]
    .filter(Boolean)
    .join(', ');

  const trailing =
    when || unread || kind === 'Care' ? (
      <View style={{ alignItems: 'flex-end', gap: spacing.xs }}>
        {when ? (
          <Text
            variant={unread ? 'captionStrong' : 'caption'}
            color={unread ? 'primary' : 'textMuted'}
          >
            {when}
          </Text>
        ) : null}
        {unread || kind === 'Care' ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.xs }}>
            {kind === 'Care' ? (
              <Badge label={enumLabel('ConversationKind', kind)} tone="primary" />
            ) : null}
            <CountBadge count={unreadCount} tone="primary" accessibilityLabel={unreadLabel ?? ''} />
          </View>
        ) : null}
      </View>
    ) : undefined;

  return (
    <ListRow
      avatar={
        person ? (
          <Avatar name={person.displayName} photo={person} decorative />
        ) : kind === 'Walk' ? (
          // A walk discussion: a paw on a fawn circle.
          <Avatar
            name=""
            placeholderIcon="paw"
            background="primary"
            foreground="onPrimary"
            decorative
          />
        ) : (
          // A person whose account is gone: the initials of the title.
          <Avatar name={title} decorative />
        )
      }
      title={title}
      subtitle={preview}
      subtitleLines={1}
      emphasized={unread}
      trailing={trailing}
      chevron={false}
      accessibilityLabel={label}
      onPress={onPress}
      // A walk discussion opens the walk's own thread, not a conversation detail.
      onPressIn={kind === 'Walk' ? undefined : () => intent.conversation(conversation.id)}
    />
  );
}
