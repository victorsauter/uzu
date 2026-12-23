import { Pressable, View } from 'react-native';

import type { PendingMessage } from '@/api/messages';
import type { Message } from '@/api/types';
import { formatTime } from '@/lib/dates';
import { hitSlopFor } from '@/lib/touchTarget';
import { format, t } from '@/strings';
import { useTheme } from '@/theme';

import { Avatar } from './Avatar';
import { Button } from './Button';
import { PressableScale } from './PressableScale';
import { Text } from './Text';

export interface MessageBubbleProps {
  message: Message;
  /** Opens the profile of the author (never called for a deleted account). */
  onOpenAuthor: (userId: string) => void;
  /**
   * Reports someone else's message: long press (or the « Signaler » accessibility
   * action) on its bubble. Never offered for my own, a removed or a hidden message.
   */
  onReport?: (message: Message) => void;
}

/**
 * A message of the thread. Mine are on the right, in the primary colour; the
 * others on the left with their author's avatar and name, which open the profile.
 * A message the moderation removed, or one from a person hidden by a block, is a
 * grey placeholder: the API sends neither its text nor its author.
 */
export function MessageBubble({ message, onOpenAuthor, onReport }: MessageBubbleProps) {
  const { colors, radii, spacing, avatarSizes, typography } = useTheme();
  const { author } = message;
  if (message.removed || message.hidden) return <MessagePlaceholder message={message} />;
  const name = author?.displayName ?? t.thread.deletedAccount;
  const time = formatTime(message.createdAt);

  const bubble = (
    <View
      style={{
        // Mine in fawn, the others on the muted surface: no border (charter 3.6, 4.6).
        backgroundColor: message.isMine ? colors.primary : colors.surfaceMuted,
        borderRadius: radii.lg,
        paddingHorizontal: spacing.md,
        paddingVertical: spacing.sm,
        gap: spacing.xs,
        flexShrink: 1,
      }}
    >
      {/* Selecting text would take the long press that opens « Signaler » on the others' messages. */}
      <Text color={message.isMine ? 'onPrimary' : 'text'} selectable={message.isMine || !onReport}>
        {message.text}
      </Text>
      <Text
        variant="caption"
        color={message.isMine ? 'onPrimary' : 'textMuted'}
        align={message.isMine ? 'right' : 'left'}
      >
        {time}
      </Text>
    </View>
  );

  if (message.isMine) {
    return (
      <View
        accessible
        accessibilityLabel={`${t.thread.mine}, ${format(t.thread.sentAt, { time })} : ${message.text}`}
        style={{ alignItems: 'flex-end', paddingLeft: spacing.xxl * 2 }}
      >
        {bubble}
      </View>
    );
  }

  return (
    <View style={{ flexDirection: 'row', gap: spacing.sm, paddingRight: spacing.xxl * 2 }}>
      {/* The name beside it is the one link to the profile: a screen reader skips the avatar. */}
      <PressableScale
        testID="message-avatar"
        disabled={!author}
        onPress={() => author && onOpenAuthor(author.id)}
        accessible={false}
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        hitSlop={hitSlopFor(avatarSizes.sm)}
        style={{ alignSelf: 'flex-start', borderRadius: radii.pill }}
      >
        <Avatar name={author?.displayName ?? ''} photo={author} size="sm" decorative />
      </PressableScale>
      <View style={{ gap: spacing.xs, flexShrink: 1 }}>
        <PressableScale
          hitSlop={hitSlopFor(typography.captionStrong.lineHeight)}
          disabled={!author}
          onPress={() => author && onOpenAuthor(author.id)}
          accessibilityRole={author ? 'link' : undefined}
          accessibilityLabel={author ? format(t.thread.authorA11y, { name }) : name}
        >
          <Text
            variant="captionStrong"
            color="textMuted"
            style={{ fontStyle: author ? 'normal' : 'italic' }}
          >
            {name}
          </Text>
        </PressableScale>
        {onReport ? (
          <Pressable
            onLongPress={() => onReport(message)}
            accessibilityActions={[{ name: 'report', label: t.report.action }]}
            onAccessibilityAction={(event) => {
              if (event.nativeEvent.actionName === 'report') onReport(message);
            }}
          >
            {bubble}
          </Pressable>
        ) : (
          bubble
        )}
      </View>
    </View>
  );
}

/** « Message retiré » (removed by the moderation) or « Message masqué » (hidden by a block); removed wins. */
function MessagePlaceholder({ message }: { message: Message }) {
  const { colors, radii, spacing, borderWidths } = useTheme();
  const label = message.removed ? t.thread.removed : t.thread.hidden;
  return (
    <View style={{ paddingRight: spacing.xxl * 2 }}>
      <View
        accessible
        accessibilityLabel={label}
        style={{
          alignSelf: 'flex-start',
          borderColor: colors.border,
          borderWidth: borderWidths.hairline,
          borderRadius: radii.lg,
          paddingHorizontal: spacing.md,
          paddingVertical: spacing.sm,
        }}
      >
        <Text color="textMuted" style={{ fontStyle: 'italic' }}>
          {label}
        </Text>
      </View>
    </View>
  );
}

export interface PendingBubbleProps {
  pending: PendingMessage;
  onRetry: () => void;
  onDiscard: () => void;
}

/** My message while it is being sent, or after it failed (with « Réessayer » and « Supprimer »). */
export function PendingBubble({ pending, onRetry, onDiscard }: PendingBubbleProps) {
  const { colors, opacity, radii, spacing } = useTheme();
  const failed = pending.status === 'failed';
  return (
    <View style={{ alignItems: 'flex-end', gap: spacing.xs, paddingLeft: spacing.xxl * 2 }}>
      <View
        style={{
          backgroundColor: failed ? colors.dangerSoft : colors.primary,
          opacity: failed ? 1 : opacity.sending,
          borderRadius: radii.lg,
          paddingHorizontal: spacing.md,
          paddingVertical: spacing.sm,
          flexShrink: 1,
        }}
      >
        <Text color={failed ? 'danger' : 'onPrimary'}>{pending.text}</Text>
      </View>
      {failed ? (
        <View accessibilityRole="alert" style={{ alignItems: 'flex-end', gap: spacing.xs }}>
          <Text variant="caption" color="danger">
            {`${t.thread.failed}${pending.error ? ` : ${pending.error}` : ''}`}
          </Text>
          <View style={{ flexDirection: 'row', gap: spacing.sm }}>
            <Button label={t.thread.retry} variant="tonal" size="sm" onPress={onRetry} />
            <Button label={t.thread.discard} variant="tonal" size="sm" onPress={onDiscard} />
          </View>
        </View>
      ) : (
        <Text variant="caption" color="textMuted">
          {t.thread.sending}
        </Text>
      )}
    </View>
  );
}
