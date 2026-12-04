import { Pressable, View } from 'react-native';

import { useIntentPrefetch } from '@/api/prefetch';
import type { ConversationSummary } from '@/api/types';
import { formatRelative } from '@/lib/dates';
import { BADGE_MAX } from '@/lib/unread';
import { enumLabel, format, plural, t } from '@/strings';
import { useLineLimit, useTheme } from '@/theme';

import { Avatar } from './Avatar';
import { Badge } from './Badge';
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
 * One conversation of the Discussions tab: a paw for a walk discussion, the other person's avatar
 * for a private or care conversation (with the « Garde » tag), the title, the last message, when it
 * was written and the unread count. Unread conversations have their title and message in bold.
 */
export function ConversationRow({ conversation, onPress, now }: ConversationRowProps) {
  const { colors, spacing, rowHeights } = useTheme();
  const intent = useIntentPrefetch();
  const titleLines = useLineLimit(1);
  const messageLines = useLineLimit(2);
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

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      // A walk discussion opens the walk's own thread, not a conversation detail.
      onPressIn={kind === 'Walk' ? undefined : () => intent.conversation(conversation.id)}
      style={({ pressed }) => ({
        minHeight: rowHeights.lg,
        flexDirection: 'row',
        alignItems: 'center',
        gap: spacing.md,
        paddingVertical: spacing.sm,
        paddingHorizontal: spacing.lg,
        backgroundColor: pressed ? colors.surfaceMuted : 'transparent',
      })}
    >
      {person ? (
        <Avatar name={person.displayName} photo={person} />
      ) : (
        // A walk discussion has a paw; a person whose account is gone, the initials of the title.
        <Avatar name={kind === 'Walk' ? '' : title} placeholderIcon="paw" />
      )}
      <View style={{ flex: 1, gap: 2 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
          <Text
            variant="subheading"
            numberOfLines={titleLines}
            style={{ flexShrink: 1, fontWeight: unread ? '700' : '600' }}
          >
            {title}
          </Text>
          {kind === 'Care' ? (
            <Badge label={enumLabel('ConversationKind', kind)} tone="primary" />
          ) : null}
        </View>
        <Text
          variant="caption"
          color={unread ? 'text' : 'textMuted'}
          numberOfLines={messageLines}
          style={unread ? { fontWeight: '600' } : undefined}
        >
          {preview}
        </Text>
      </View>
      <View style={{ alignItems: 'flex-end', gap: spacing.xs }}>
        {when ? (
          <Text variant="caption" color="textMuted">
            {when}
          </Text>
        ) : null}
        {unread ? (
          <Badge
            label={unreadCount > BADGE_MAX ? `${BADGE_MAX}+` : String(unreadCount)}
            accessibilityLabel={unreadLabel ?? undefined}
            tone="primary"
          />
        ) : null}
      </View>
    </Pressable>
  );
}
