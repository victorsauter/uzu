import { useState } from 'react';
import { TextInput, View } from 'react-native';

import { COMMENT_MAX_LENGTH } from '@/api/souvenirs';
import { format, t } from '@/strings';
import { scaledSize, useFontScale, useTheme } from '@/theme';

import { Button } from './Button';
import { ThreadDock } from './MessageComposer';
import { Text } from './Text';

/** The counter only shows when the limit gets close. */
const COUNTER_FROM = COMMENT_MAX_LENGTH - 100;

export interface CommentComposerProps {
  /**
   * Publishes the trimmed text. The field empties once it resolves; a rejection keeps the text,
   * and `error` (given by the caller) says why.
   */
  onSubmit: (text: string) => Promise<unknown>;
  /** Why the last publication failed (French). */
  error?: string | null;
}

/**
 * Field and « Publier » button of a comment, limited to 500 characters, in the docked bar of the
 * thread (`ThreadDock`, charter 4.17): place it with `Screen`'s `footer`, as the message composer.
 * « Publier » is the one primary button of the souvenir screen.
 */
export function CommentComposer({ onSubmit, error }: CommentComposerProps) {
  const { colors, radii, spacing, typography, controlHeights, borderWidths } = useTheme();
  const fontScale = useFontScale();
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const canSend = text.trim().length > 0 && !sending;

  async function submit() {
    if (!canSend) return;
    setSending(true);
    try {
      await onSubmit(text.trim());
      setText('');
    } catch {
      // The caller shows the reason; the text stays so that nothing is lost.
    } finally {
      setSending(false);
    }
  }

  return (
    <ThreadDock>
      <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: spacing.sm }}>
        <TextInput
          accessibilityLabel={t.souvenir.commentLabel}
          placeholder={t.souvenir.commentPlaceholder}
          placeholderTextColor={colors.textMuted}
          value={text}
          onChangeText={setText}
          maxLength={COMMENT_MAX_LENGTH}
          multiline
          style={[
            typography.body,
            {
              flex: 1,
              // Both follow the text size: enlarged text keeps a few lines visible.
              minHeight: scaledSize(controlHeights.lg, fontScale),
              maxHeight: scaledSize(controlHeights.lg * 2, fontScale, 3),
              color: colors.text,
              backgroundColor: colors.background,
              borderColor: colors.border,
              borderWidth: borderWidths.control,
              borderRadius: radii.md,
              paddingHorizontal: spacing.md,
              paddingVertical: spacing.md,
            },
          ]}
        />
        <Button
          label={t.souvenir.commentSend}
          size="lg"
          disabled={!canSend}
          loading={sending}
          onPress={() => void submit()}
        />
      </View>
      {text.length >= COUNTER_FROM ? (
        <Text variant="caption" color="textMuted" align="right" accessibilityLiveRegion="polite">
          {format(t.souvenir.commentCounter, { count: text.length, max: COMMENT_MAX_LENGTH })}
        </Text>
      ) : null}
      {error ? (
        <Text variant="caption" color="danger" accessibilityLiveRegion="polite">
          {error}
        </Text>
      ) : null}
    </ThreadDock>
  );
}
