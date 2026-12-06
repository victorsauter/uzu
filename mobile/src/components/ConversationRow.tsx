import { Platform, Pressable, View } from 'react-native';

import { useIntentPrefetch } from '@/api/prefetch';
import type { ConversationSummary } from '@/api/types';
import { formatRelative } from '@/lib/dates';
import { withAlpha } from '@/lib/color';
import { previewAuthor } from '@/lib/inbox';
import { enumLabel, format, plural, t } from '@/strings';
import { useLineLimit, useTheme } from '@/theme';

import { Avatar } from './Avatar';
import { CountBadge } from './CountBadge';
import { GlyphSvg } from './Icon';
import { useListGroupPosition } from './ListGroup';
import { Text } from './Text';

export interface ConversationRowProps {
  conversation: ConversationSummary;
  onPress: () => void;
  /** My display name: a last message written by me reads « Toi : … » (the API sends no author id). */
  meName?: string | null;
  /** Reference time of « Il y a 5 min » (tests). */
  now?: Date;
}

/**
 * The last message of a row (mock-up `M-Discussions`): « Toi : Bien sûr » for my own message,
 * « Julie : Bottes prêtes » (first name) in a walk or care conversation, the bare text in a private
 * one. « Message indisponible » when it was removed or hidden (the API sends neither its text nor
 * its author), « Pas encore de message » without any.
 */
export function lastMessagePreview(
  conversation: ConversationSummary,
  meName?: string | null,
): string {
  const last = conversation.lastMessage;
  if (!last) return t.inbox.noMessage;
  if (!last.text) return t.inbox.lastMessageUnavailable;
  const author = previewAuthor(conversation.kind, last.authorName, meName);
  if (author.own) return format(t.inbox.lastMessageOwn, { text: last.text });
  return author.name
    ? format(t.inbox.lastMessage, { name: author.name, text: last.text })
    : last.text;
}

/**
 * One conversation of the Discussions tab (charter 6.5, mock-up `M-Discussions`), a row of 68 for a
 * `ListGroup`. At the left a 44 avatar: the other person's picture (or initials) for a private
 * conversation, a filled paw on a fawn circle for a walk, a house on a soft fawn circle for a care
 * conversation. Line 1 is the title and, on its baseline, when the last message was written; line 2
 * the preview and the unread count. An unread conversation is not marked by colour alone: its
 * preview is in 600 and `text`, its time is in fawn 600 next to a fawn `CountBadge`, and its
 * accessibility label says how many messages are unread. A care conversation says « Garde » in its
 * accessibility label, not on the row.
 */
export function ConversationRow({ conversation, onPress, meName, now }: ConversationRowProps) {
  const { colors, spacing, rowHeights, avatarSizes, borderWidths, opacity, conversationRow } =
    useTheme();
  const { first } = useListGroupPosition();
  const intent = useIntentPrefetch();
  const titleLines = useLineLimit(1);
  const previewLines = useLineLimit(1);
  const { kind, title, avatars, lastMessage, unreadCount } = conversation;
  const person = kind === 'Direct' || kind === 'Care' ? avatars[0] : undefined;
  const preview = lastMessagePreview(conversation, meName);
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

  const circle = {
    width: avatarSizes.md,
    height: avatarSizes.md,
    borderRadius: avatarSizes.md / 2,
    alignItems: 'center',
    justifyContent: 'center',
  } as const;

  const avatar =
    kind === 'Walk' ? (
      // A walk discussion: a filled paw on a fawn circle.
      <View style={[circle, { backgroundColor: colors.primary }]}>
        <GlyphSvg name="pawMark" side={conversationRow.glyph} color="onPrimary" />
      </View>
    ) : kind === 'Care' ? (
      // A care conversation: a house on a soft fawn circle, as the mock-up has no « Garde » badge.
      <View style={[circle, { backgroundColor: colors.primarySoft }]}>
        <GlyphSvg name="houseMark" side={conversationRow.glyph} color="primary" />
      </View>
    ) : person ? (
      <Avatar name={person.displayName} photo={person} decorative />
    ) : (
      // A person whose account is gone: the initials of the title.
      <Avatar name={title} decorative />
    );

  return (
    <Pressable
      onPress={onPress}
      // A walk discussion opens the walk's own thread, not a conversation detail.
      onPressIn={kind === 'Walk' ? undefined : () => intent.conversation(conversation.id)}
      accessibilityRole="button"
      accessibilityLabel={label}
      // The ripple of the list rows (same tint, drawn over the content); a fill on iOS.
      android_ripple={
        Platform.OS === 'android'
          ? { color: withAlpha(colors.text, opacity.ripple), foreground: true }
          : undefined
      }
      style={({ pressed }) => [
        {
          minHeight: rowHeights.lg,
          flexDirection: 'row',
          alignItems: 'center',
          gap: spacing.md,
          paddingVertical: spacing.sm,
          paddingHorizontal: spacing.lg,
        },
        Platform.OS !== 'android' && pressed ? { backgroundColor: colors.surfaceMuted } : undefined,
      ]}
    >
      {first ? null : (
        <View
          testID="list-row-separator"
          pointerEvents="none"
          style={{
            position: 'absolute',
            top: 0,
            right: 0,
            // The hairline starts where the text starts: past the avatar, plus the gap.
            left: spacing.lg + avatarSizes.md + spacing.md,
            height: borderWidths.hairline,
            backgroundColor: colors.rowHairline,
          }}
        />
      )}
      {avatar}
      <View style={{ flex: 1, minWidth: 0, gap: conversationRow.lineGap }}>
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'baseline',
            gap: conversationRow.metaGap,
          }}
        >
          <Text
            numberOfLines={titleLines}
            style={[conversationRow.title, { flex: 1, minWidth: 0 }]}
          >
            {title}
          </Text>
          {when ? (
            <Text
              variant={unread ? 'captionStrong' : 'caption'}
              color={unread ? 'primary' : 'textMuted'}
              style={{ flexShrink: 0 }}
            >
              {when}
            </Text>
          ) : null}
        </View>
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            gap: conversationRow.metaGap,
          }}
        >
          <Text
            numberOfLines={previewLines}
            color={unread ? 'text' : 'textMuted'}
            style={[
              unread ? conversationRow.previewUnread : conversationRow.preview,
              { flex: 1, minWidth: 0 },
            ]}
          >
            {preview}
          </Text>
          {unread ? (
            <CountBadge
              count={unreadCount}
              tone="primary"
              variant="row"
              accessibilityLabel={unreadLabel ?? ''}
            />
          ) : null}
        </View>
      </View>
    </Pressable>
  );
}
