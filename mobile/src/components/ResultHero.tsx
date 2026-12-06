import { View } from 'react-native';

import type { MapKindStyle } from '@/lib/mapKinds';
import { displayLetterSpacing, useLineLimit, useTheme, type ColorTokens } from '@/theme';

import { Icon } from './Icon';
import { PressableScale } from './PressableScale';
import { StickerBadge } from './StickerBadge';
import { Text } from './Text';

export interface ResultHeroProps {
  /** What it is: its glyph opens the kicker row. */
  kind: MapKindStyle;
  /** Over-title, 13 semi-bold: « Balade », « Gardien ». */
  kicker: string;
  /** The small status on the right of the kicker row (« 8 places restantes »); none for a place. */
  sticker?: string;
  title: string;
  /** Under the title, 15: the date of a walk, the subtitle of a place. */
  detail?: string;
  /** The last line, 13 medium: where and how far. */
  place?: string;
  onPress: () => void;
  /** The finger goes down: the moment to start what `onPress` will need. */
  onPressIn?: () => void;
  accessibilityLabel: string;
  testID?: string;
}

interface HeroColors {
  fill: keyof ColorTokens;
  kicker: keyof ColorTokens;
  title: keyof ColorTokens;
  body: keyof ColorTokens;
}

/** The coat of the fawn block in light (white text) and the quiet dark block (ADR 0066 decision 15). */
const LIGHT: HeroColors = {
  fill: 'primary',
  kicker: 'onPrimary',
  title: 'onPrimary',
  body: 'onPrimary',
};
const DARK: HeroColors = {
  fill: 'primarySoft',
  kicker: 'primary',
  title: 'text',
  body: 'textMuted',
};

/**
 * The first result of the map's panel as a coat block (mock-up « Carte », charter 4.7): the fawn
 * block, radius 28, padding 16, gap 4. A kicker row with the kind's glyph and the sticker, the title
 * in the display face on one line, a line of detail, then where it is. The one strong element of the
 * panel; the whole block opens the result. In dark the block stays dark and quiet.
 *
 * It is its own component and not a `CoatBlock`: the block of the feed has a map strip and a button,
 * and spaces and sizes its lines differently (gap 8, title 22).
 */
export function ResultHero({
  kind,
  kicker,
  sticker,
  title,
  detail,
  place,
  onPress,
  onPressIn,
  accessibilityLabel,
  testID = 'result-hero',
}: ResultHeroProps) {
  const { dark, colors, radii, spacing, stickerBadge, mapPanel } = useTheme();
  const lines = useLineLimit(1);
  const palette = dark ? DARK : LIGHT;
  return (
    <PressableScale
      testID={testID}
      size="large"
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      onPress={onPress}
      onPressIn={onPressIn}
      ripple={{ color: colors[palette.title] }}
      style={{
        // Clips the Android ripple to the radius of the block.
        overflow: 'hidden',
        gap: mapPanel.hero.gap,
        padding: spacing.lg,
        borderRadius: radii.xl,
        backgroundColor: colors[palette.fill],
      }}
    >
      <View
        style={{
          minHeight: mapPanel.hero.kickerHeight,
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: spacing.sm,
        }}
      >
        <View
          style={{
            flexShrink: 1,
            flexDirection: 'row',
            alignItems: 'center',
            gap: mapPanel.hero.kickerGap,
          }}
        >
          <Icon name={kind.markGlyph} size="sm" color={palette.kicker} />
          <Text variant="captionStrong" color={palette.kicker} style={{ flexShrink: 1 }}>
            {kicker}
          </Text>
        </View>
        {sticker ? (
          // The sticker's hard shadow sticks out of it: the face, not the shadow, sits on the padding.
          <View
            style={{
              marginRight: -stickerBadge.shadowOffset,
              marginBottom: -stickerBadge.shadowOffset,
            }}
          >
            <StickerBadge label={sticker} compact />
          </View>
        ) : null}
      </View>
      <Text
        variant="heading"
        face="display"
        color={palette.title}
        numberOfLines={lines}
        style={[
          mapPanel.hero.title,
          { letterSpacing: mapPanel.hero.title.fontSize * displayLetterSpacing },
        ]}
      >
        {title}
      </Text>
      {detail ? (
        <Text variant="detail" color={palette.body}>
          {detail}
        </Text>
      ) : null}
      {place ? (
        <Text
          variant="caption"
          color={palette.body}
          numberOfLines={lines}
          style={{ fontWeight: mapPanel.hero.placeWeight }}
        >
          {place}
        </Text>
      ) : null}
    </PressableScale>
  );
}
