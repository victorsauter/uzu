import { View } from 'react-native';

import { useTheme } from '@/theme';

import { Icon, type IconName } from './Icon';
import { Text } from './Text';

/** Light only: sand (`infoSoft`) or off-white (`background`). Dark always draws the sand one. */
export type StickerBadgeTone = 'sand' | 'offWhite';

export interface StickerBadgeProps {
  label: string;
  tone?: StickerBadgeTone;
  icon?: IconName;
  /** Read by screen readers instead of `label`. */
  accessibilityLabel?: string;
  /** The smaller form of the map's first result (`mapPanel.sticker`: 26 high, 10 each side). */
  compact?: boolean;
  /** Another height and side padding, when the screen's mock-up draws them (the preview of the walk form: 26, 12). */
  measures?: { height: number; paddingHorizontal: number };
}

/**
 * The one badge with the brand's character (charter 4.5): outlined, slanted by 2 degrees, with a
 * hard shadow of 2 by 2 and no blur. For a small status only (« Chaque semaine »), at most two per
 * screen. Not a button.
 *
 * The shadow is a second capsule behind, offset by 2, so that it looks the same on iOS and on
 * Android (a view has no offset shadow without blur there).
 */
export function StickerBadge({
  label,
  tone = 'sand',
  icon,
  accessibilityLabel,
  compact = false,
  measures,
}: StickerBadgeProps) {
  const { dark, colors, radii, spacing, badgeSizes, borderWidths, stickerBadge, mapPanel } =
    useTheme();
  const offset = stickerBadge.shadowOffset;
  // Dark (ADR 0066 decision 16): sand fill, outline in `info`, shadow in `info` at 55 %.
  const fill = dark || tone === 'sand' ? colors.infoSoft : colors.background;
  const outline = dark ? colors.info : colors.text;
  return (
    <View
      accessible
      accessibilityLabel={accessibilityLabel ?? label}
      style={{
        alignSelf: 'flex-start',
        // Room for the shadow, so that it does not overlap what comes next.
        marginRight: offset,
        marginBottom: offset,
        transform: [{ rotate: stickerBadge.rotation }],
      }}
    >
      <View
        testID="sticker-badge-shadow"
        importantForAccessibility="no-hide-descendants"
        style={{
          position: 'absolute',
          top: offset,
          left: offset,
          right: -offset,
          bottom: -offset,
          borderRadius: radii.pill,
          backgroundColor: outline,
          opacity: dark ? stickerBadge.darkShadowOpacity : 1,
        }}
      />
      <View
        testID="sticker-badge-face"
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: spacing.xs,
          minHeight: measures?.height ?? (compact ? mapPanel.sticker.height : badgeSizes.sticker),
          paddingHorizontal:
            measures?.paddingHorizontal ??
            (compact ? mapPanel.sticker.paddingHorizontal : spacing.md),
          borderRadius: radii.pill,
          borderWidth: borderWidths.control,
          borderColor: outline,
          backgroundColor: fill,
        }}
      >
        {icon ? <Icon name={icon} size="sm" color="text" /> : null}
        <Text variant="captionStrong" style={{ flexShrink: 1 }}>
          {label}
        </Text>
      </View>
    </View>
  );
}
