import { Platform, Pressable, View } from 'react-native';

import { withAlpha } from '@/lib/color';
import { t } from '@/strings';
import { useLineLimit, useTheme } from '@/theme';

import { Card, useCardFills } from './Card';
import { GlyphSvg, Icon } from './Icon';
import { Text } from './Text';

export interface ThreadEntryCardProps {
  onPress: () => void;
  testID?: string;
}

/**
 * « Ouvrir la discussion » on a walk I joined (owner's extra mock-up « Fiche balade (inscrit) »,
 * #81): one card holding one row of 68, a tonal disc of 44 (`primarySoft`) with the bubble (22,
 * `primary`), the title 16/22/600 over « Échange avec l'organisateur et les personnes inscrites. »
 * 14/20 `textMuted`, and a chevron. The whole card is the target.
 */
export function ThreadEntryCard({ onPress, testID }: ThreadEntryCardProps) {
  const { colors, spacing, rowHeights, avatarSizes, opacity, participantsBlock } = useTheme();
  const titleLines = useLineLimit(1);
  const hintLines = useLineLimit(2);
  // It sits on the walk sheet.
  const fills = useCardFills(true);
  return (
    <Card variant="list" testID={testID} onSheet>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t.thread.open}
        accessibilityHint={t.thread.entryHint}
        onPress={onPress}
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
            paddingVertical: spacing.md,
            paddingLeft: spacing.lg,
            paddingRight: spacing.md,
          },
          Platform.OS !== 'android' && pressed
            ? { backgroundColor: colors[fills.pressed] }
            : undefined,
        ]}
      >
        <View
          testID="thread-entry-disc"
          style={{
            width: avatarSizes.md,
            height: avatarSizes.md,
            borderRadius: avatarSizes.md / 2,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: colors.primarySoft,
          }}
        >
          <GlyphSvg name="tabInbox" side={participantsBlock.threadGlyph} color="primary" />
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text numberOfLines={titleLines} style={participantsBlock.rowTitle}>
            {t.thread.open}
          </Text>
          <Text color="textMuted" numberOfLines={hintLines} style={participantsBlock.rowSubtitle}>
            {t.thread.entryHint}
          </Text>
        </View>
        <Icon name="chevron" size="md" color="textMuted" />
      </Pressable>
    </Card>
  );
}
