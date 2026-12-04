import { useRef, useState, type PropsWithChildren } from 'react';
import { TextInput, View, type LayoutChangeEvent, type TextInputInstance } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { MESSAGE_MAX_LENGTH } from '@/api/messages';
import { format, t } from '@/strings';
import { scaledSize, useFontScale, useTheme } from '@/theme';

import { actionBarBottomPadding, useKeyboardVisible } from './ActionBar';
import { Button } from './Button';
import { Material } from './Material';
import { Text } from './Text';
import { useToastClearance } from './Toast';

/** The counter only shows when the limit gets close. */
const COUNTER_FROM = MESSAGE_MAX_LENGTH - 200;

/**
 * The docked bar of a thread (charter 4.17, material `dock`): glass on iOS, opaque `surface` with a
 * hairline and an upward shadow on Android. It runs to the bottom edge and keeps its content clear
 * of the safe area, rides on the keyboard through `Screen`'s `footer`, and keeps the toast above it.
 */
export function ThreadDock({ children }: PropsWithChildren) {
  const { spacing } = useTheme();
  const insets = useSafeAreaInsets();
  const keyboardVisible = useKeyboardVisible();
  const [height, setHeight] = useState(0);
  useToastClearance(height);
  return (
    <View
      onLayout={(event: LayoutChangeEvent) =>
        setHeight(Math.round(event.nativeEvent.layout.height))
      }
    >
      <Material
        variant="dock"
        style={{
          paddingTop: spacing.md,
          paddingHorizontal: spacing.lg,
          paddingBottom: actionBarBottomPadding({
            safeBottom: insets.bottom,
            keyboardVisible,
            minimum: spacing.md,
          }),
          gap: spacing.xs,
        }}
      >
        {children}
      </Material>
    </View>
  );
}

export interface MessageComposerProps {
  /** Receives the trimmed text; the field empties at once (the message shows as « Envoi… »). */
  onSend: (text: string) => void;
}

/**
 * Text field and « Envoyer » button of the thread, limited to 1 000 characters, in the docked bar
 * (`ThreadDock`). Place it with `Screen`'s `footer`.
 */
export function MessageComposer({ onSend }: MessageComposerProps) {
  const { colors, radii, spacing, typography, controlHeights, borderWidths } = useTheme();
  const fontScale = useFontScale();
  const [text, setText] = useState('');
  const inputRef = useRef<TextInputInstance>(null);
  const canSend = text.trim().length > 0;

  function send() {
    if (!canSend) return;
    onSend(text.trim());
    // `clear()` also drops text still being composed (autocorrect), which `setText('')` can miss on iOS.
    inputRef.current?.clear();
    setText('');
  }

  return (
    <ThreadDock>
      <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: spacing.sm }}>
        <TextInput
          ref={inputRef}
          accessibilityLabel={t.thread.composerLabel}
          placeholder={t.thread.placeholder}
          placeholderTextColor={colors.textMuted}
          value={text}
          onChangeText={setText}
          maxLength={MESSAGE_MAX_LENGTH}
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
              paddingTop: spacing.md,
              paddingBottom: spacing.md,
            },
          ]}
        />
        <Button label={t.thread.send} size="lg" disabled={!canSend} onPress={send} />
      </View>
      {text.length >= COUNTER_FROM ? (
        <Text variant="caption" color="textMuted" align="right" accessibilityLiveRegion="polite">
          {format(t.thread.counter, { count: text.length, max: MESSAGE_MAX_LENGTH })}
        </Text>
      ) : null}
    </ThreadDock>
  );
}
