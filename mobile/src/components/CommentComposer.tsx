import { useState } from 'react';
import { TextInput, View } from 'react-native';

import { COMMENT_MAX_LENGTH } from '@/api/souvenirs';
import { format, t } from '@/strings';
import { scaledSize, useFontScale, useTheme } from '@/theme';

import { Button } from './Button';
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

/** Field and « Publier » button of a comment, limited to 500 characters. */
export function CommentComposer({ onSubmit, error }: CommentComposerProps) {
  const { colors, radii, spacing, typography, minTouchSize } = useTheme();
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
    <View style={{ gap: spacing.xs }}>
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
              minHeight: scaledSize(minTouchSize, fontScale),
              maxHeight: scaledSize(120, fontScale, 3),
              color: colors.text,
              backgroundColor: colors.surface,
              borderColor: colors.border,
              borderWidth: 1,
              borderRadius: radii.md,
              paddingHorizontal: spacing.md,
              paddingVertical: spacing.md,
            },
          ]}
        />
        <Button
          label={t.souvenir.commentSend}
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
    </View>
  );
}
