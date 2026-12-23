import { View } from 'react-native';

import type { Comment } from '@/api/types';
import { formatRelative } from '@/lib/dates';
import { hitSlopFor } from '@/lib/touchTarget';
import { format, t } from '@/strings';
import { useTheme } from '@/theme';

import { ActionMenu, type ActionMenuAction } from './ActionMenu';
import { Avatar } from './Avatar';
import { PressableScale } from './PressableScale';
import { Text } from './Text';

export interface CommentRowProps {
  comment: Comment;
  /** Opens the profile of the author (never called for a deleted account). */
  onOpenAuthor: (userId: string) => void;
  /** Deletes the comment: given for its author and for the author of the souvenir. */
  onDelete?: (comment: Comment) => void;
  /** Reports the comment: given for someone else's comment. */
  onReport?: (comment: Comment) => void;
}

/**
 * A comment of a souvenir: the author's avatar and name (which open the profile), how long ago, the
 * text, and a « … » menu (charter 5.1) with « Signaler » or « Supprimer » when they are allowed. A
 * comment whose author deleted their account shows « Compte supprimé » and stays.
 */
export function CommentRow({ comment, onOpenAuthor, onDelete, onReport }: CommentRowProps) {
  const { spacing, radii, avatarSizes, typography } = useTheme();
  const { author } = comment;
  const name = author?.displayName ?? t.souvenir.commentDeletedAccount;
  const open = () => author && onOpenAuthor(author.id);
  const openLabel = author ? format(t.souvenir.authorA11y, { name }) : name;
  const actions: ActionMenuAction[] = [
    ...(onReport ? [{ id: 'report', label: t.souvenir.commentReport }] : []),
    ...(onDelete ? [{ id: 'delete', label: t.souvenir.commentDelete, destructive: true }] : []),
  ];

  return (
    <View style={{ flexDirection: 'row', gap: spacing.sm }}>
      {/* The name beside it is the one link to the profile: a screen reader skips the avatar. */}
      <PressableScale
        testID="comment-avatar"
        disabled={!author}
        onPress={open}
        accessible={false}
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        hitSlop={hitSlopFor(avatarSizes.sm)}
        style={{ alignSelf: 'flex-start', borderRadius: radii.pill }}
      >
        <Avatar name={author?.displayName ?? ''} photo={author} size="sm" decorative />
      </PressableScale>
      <View style={{ flex: 1, gap: spacing.xs }}>
        <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: spacing.sm }}>
          <PressableScale
            hitSlop={hitSlopFor(typography.label.lineHeight)}
            disabled={!author}
            onPress={open}
            accessibilityRole={author ? 'button' : undefined}
            accessibilityLabel={openLabel}
            style={{ flexShrink: 1 }}
          >
            <Text
              variant="label"
              style={{ fontStyle: author ? 'normal' : 'italic' }}
              color={author ? 'text' : 'textMuted'}
            >
              {name}
            </Text>
          </PressableScale>
          <Text variant="caption" color="textMuted">
            {formatRelative(comment.createdAt)}
          </Text>
        </View>
        <Text selectable>{comment.text}</Text>
      </View>
      {actions.length > 0 ? (
        <ActionMenu
          label={format(t.souvenir.commentActionsA11y, { name })}
          actions={actions}
          onAction={(id) => (id === 'delete' ? onDelete?.(comment) : onReport?.(comment))}
        />
      ) : null}
    </View>
  );
}
