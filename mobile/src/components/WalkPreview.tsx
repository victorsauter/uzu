import { View } from 'react-native';

import { t } from '@/strings';
import { useTheme } from '@/theme';

import { StickerBadge } from './StickerBadge';
import { Text } from './Text';

export interface WalkPreviewProps {
  /** The title typed so far; empty shows the placeholder « Ta balade ». */
  title: string;
  /** The start and the duration in words: « jeudi 10 décembre à 18:30 · 1 h ». */
  when: string;
}

/**
 * The preview block at the top of the walk form (mock-ups « Formulaire »): the strong element of the
 * screen, a fawn block (the quiet dark one in dark) that shows the walk as it is typed: its title in
 * the display face on one line, the day and the time under it, and the « Aperçu » sticker at the
 * bottom right. 88 high at least, radius 28, padding 20, the lines 4 apart. It is not a button.
 */
export function WalkPreview({ title, when }: WalkPreviewProps) {
  const { dark, colors, radii, walkForm, stickerBadge } = useTheme();
  const { preview } = walkForm;
  const titleColor = dark ? 'text' : 'onPrimary';
  const dateColor = dark ? 'textMuted' : 'onPrimary';
  return (
    <View
      testID="walk-preview"
      accessible
      accessibilityLabel={`${t.walk.previewKicker} : ${title}, ${when}`}
      style={{
        minHeight: preview.minHeight,
        padding: preview.padding,
        gap: preview.gap,
        borderRadius: radii.xl,
        backgroundColor: dark ? colors.primarySoft : colors.primary,
      }}
    >
      <Text
        variant="heading"
        face="display"
        color={titleColor}
        numberOfLines={1}
        style={preview.title}
      >
        {title}
      </Text>
      <Text variant="body" color={dateColor} numberOfLines={1} style={preview.date}>
        {when}
      </Text>
      <View
        pointerEvents="none"
        style={{
          position: 'absolute',
          // The sticker's own 2 of room for its shadow count in its box.
          right: preview.sticker.right - stickerBadge.shadowOffset,
          bottom: preview.sticker.bottom - stickerBadge.shadowOffset,
        }}
      >
        <StickerBadge label={t.walk.previewKicker} measures={preview.sticker} />
      </View>
    </View>
  );
}
