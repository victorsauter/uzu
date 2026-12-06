import { View } from 'react-native';

import { formatNextWalkStart } from '@/lib/dates';
import { withAlpha } from '@/lib/color';
import { displayLetterSpacing, useTheme } from '@/theme';
import { format, t } from '@/strings';

import { GlyphSvg } from './Icon';
import { PressableScale } from './PressableScale';
import { Text } from './Text';

export interface NextWalkCardProps {
  title: string;
  /** ISO instant the walk starts. */
  startsAt: string;
  /** Opens the walk's discussion. */
  onPress: () => void;
  /** The finger goes down on the block: the moment to start what `onPress` will need. */
  onPressIn?: () => void;
  /** Reference time of « Demain » (tests). */
  now?: Date;
}

/**
 * « Ta prochaine balade » (mock-up `M-Discussions`), the dark block at the top of the Discussions
 * tab: the walk's title in the display face, a kicker with a paw and the date, and a pill
 * « Ouvrir la discussion ». The warm-black coat block (charter 4.7) in the same colours: light is
 * `pro` with a sand kicker and a cream pill, dark is `surfaceMuted` with a fawn kicker and the
 * outlined tonal pill. The whole block is the target; the pill only repeats it.
 */
export function NextWalkCard({ title, startsAt, onPress, onPressIn, now }: NextWalkCardProps) {
  const {
    dark,
    colors,
    radii,
    spacing,
    controlHeights,
    iconSizes,
    borderWidths,
    coatBlock,
    nextWalkCard,
  } = useTheme();
  const when = formatNextWalkStart(startsAt, now);
  const fill = dark ? colors.surfaceMuted : colors.pro;
  const ink = dark ? colors.text : colors.onPro;
  const kicker = dark ? colors.primary : colors.infoSoft;
  const pillFill = dark ? colors.coatButton : colors.background;
  const pillInk = dark ? colors.onCoatButton : colors.text;

  return (
    <PressableScale
      testID="next-walk-card"
      size="large"
      accessibilityRole="button"
      accessibilityLabel={`${format(t.inbox.nextWalkA11y, { title, when })}. ${t.inbox.nextWalkOpen}`}
      onPress={onPress}
      onPressIn={onPressIn}
      ripple={{ color: ink }}
      style={{
        minHeight: nextWalkCard.minHeight,
        paddingTop: nextWalkCard.paddingTop,
        paddingBottom: nextWalkCard.paddingBottom,
        paddingHorizontal: spacing.lg,
        gap: spacing.xs,
        borderRadius: radii.xl,
        backgroundColor: fill,
        // Clips the Android ripple to the radius of the block.
        overflow: 'hidden',
      }}
    >
      <Text
        variant="heading"
        face="display"
        numberOfLines={1}
        style={{
          ...nextWalkCard.title,
          letterSpacing: nextWalkCard.title.fontSize * displayLetterSpacing,
          color: ink,
        }}
      >
        {title}
      </Text>
      <View
        style={{
          minHeight: nextWalkCard.bodyHeight,
          flexDirection: 'row',
          alignItems: 'center',
          gap: spacing.md,
        }}
      >
        <View style={{ flex: 1, minWidth: 0 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: nextWalkCard.kickerGap }}>
            <GlyphSvg name="pawMark" side={iconSizes.sm} color={kicker} />
            <Text variant="captionStrong" style={{ color: kicker, flexShrink: 1 }}>
              {t.inbox.nextWalk}
            </Text>
          </View>
          <Text variant="caption" style={{ color: ink }}>
            {when}
          </Text>
        </View>
        {/* Repeats the action of the block: drawn, not a second target. */}
        <View
          testID="next-walk-card-pill"
          pointerEvents="none"
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          style={{
            height: controlHeights.sm,
            justifyContent: 'center',
            paddingHorizontal: nextWalkCard.pill.paddingHorizontal,
            borderRadius: radii.pill,
            backgroundColor: pillFill,
            ...(dark
              ? {
                  borderWidth: borderWidths.thin,
                  borderColor: withAlpha(colors.primary, coatBlock.darkButtonOutlineOpacity),
                }
              : null),
          }}
        >
          <Text style={[nextWalkCard.pill.label, { color: pillInk }]}>{t.inbox.nextWalkOpen}</Text>
        </View>
      </View>
    </PressableScale>
  );
}
