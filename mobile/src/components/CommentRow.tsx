import { Pressable, View } from 'react-native';

import type { Comment } from '@/api/types';
import { formatRelative } from '@/lib/dates';
import { format, t } from '@/strings';
import { useTheme } from '@/theme';

import { Avatar } from './Avatar';
import { Text } from './Text';

const AVATAR_SIZE = 36;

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
 * text, and « Signaler » or « Supprimer » when they are allowed. A comment whose author deleted
 * their account shows « Compte supprimé » and stays.
 */
export function CommentRow({ comment, onOpenAuthor, onDelete, onReport }: CommentRowProps) {
  const { spacing } = useTheme();
  const { author } = comment;
  const name = author?.displayName ?? t.souvenir.commentDeletedAccount;
  const open = () => author && onOpenAuthor(author.id);
  const openLabel = author ? format(t.souvenir.authorA11y, { name }) : name;

  return (
    <View style={{ flexDirection: 'row', gap: spacing.sm }}>
      <Pressable
        disabled={!author}
        onPress={open}
        accessibilityRole={author ? 'button' : undefined}
        accessibilityLabel={openLabel}
      >
        <Avatar name={author?.displayName ?? ''} photoUrl={author?.photoUrl} size={AVATAR_SIZE} />
      </Pressable>
      <View style={{ flex: 1, gap: 2 }}>
        <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: spacing.sm }}>
          <Pressable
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
          </Pressable>
          <Text variant="caption" color="textMuted">
            {formatRelative(comment.createdAt)}
          </Text>
        </View>
        <Text selectable>{comment.text}</Text>
        {onReport || onDelete ? (
          <View style={{ flexDirection: 'row', gap: spacing.lg }}>
            {onReport ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={format(t.souvenir.commentReportA11y, { name })}
                hitSlop={8}
                onPress={() => onReport(comment)}
              >
                <Text variant="caption" color="textMuted" style={{ fontWeight: '600' }}>
                  {t.souvenir.commentReport}
                </Text>
              </Pressable>
            ) : null}
            {onDelete ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={format(t.souvenir.commentDeleteA11y, { name })}
                hitSlop={8}
                onPress={() => onDelete(comment)}
              >
                <Text variant="caption" color="danger" style={{ fontWeight: '600' }}>
                  {t.souvenir.commentDelete}
                </Text>
              </Pressable>
            ) : null}
          </View>
        ) : null}
      </View>
    </View>
  );
}
