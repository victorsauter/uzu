import { BlurView } from 'expo-blur';
import type { ReactNode } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import Animated, { FadeIn, FadeOut } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useTheme } from '@/theme';

import { IconButton, useIconButtonMetrics } from '../IconButton';
import { useReduceTransparency } from '../Material';
import { Text } from '../Text';

/** The two looks of the navigation buttons of a detail screen: over its media, or in the compact bar. */
export type DetailTopBarVariant = 'overMedia' | 'bar';

export interface DetailTopBarProps {
  /** The media is scrolled away: the compact bar with the title replaces the round buttons. */
  compact: boolean;
  /** The title of the compact bar (the walk's title). */
  title: string;
  /** « Retour »; without it the screen offers its own way back (a walk that cannot be found). */
  onBack?: () => void;
  backLabel: string;
  /** The « … » menu, drawn in the look asked: round over the media, a bare glyph in the bar. */
  menu?: (variant: DetailTopBarVariant) => ReactNode;
}

/**
 * Whether the compact bar is shown: once the sheet's top edge reaches the bottom of the bar, that is
 * when the media under it is scrolled away (`mediaHeight` less the bar and the status bar).
 */
export function isTopBarCompact(
  offset: number,
  mediaHeight: number,
  barHeight: number,
  topInset: number,
): boolean {
  return offset >= mediaHeight - barHeight - topInset;
}

/**
 * The navigation layer of a detail screen with a media header (charter 5.1, mock-ups « Balade »):
 * the round « Retour » and « … » buttons floating over the media (`IconButton` `overMedia`), then,
 * once the media is scrolled away, the compact title bar under the status bar. iOS: the cream glass
 * of the bars (blur under `capsuleFill`, `compactBarEdge` at the bottom, `boxShadows.compactBar`),
 * 48 high, the glyphs `primary` without a circle and the title centred 16/22/600. Android: the
 * opaque small top app bar, 64 high, in the colour of the sheet (`background`, `surface` in dark),
 * a 1 px `border` hairline, `text` glyphs and the title 20/28/500 at the left. With « Réduire la
 * transparence » the iOS bar is opaque too. The two cross-fade (Reanimated honours Reduce Motion).
 */
export function DetailTopBar({ compact, title, onBack, backLabel, menu }: DetailTopBarProps) {
  const { colors, dark, spacing, borderWidths, boxShadows, detailTopBar, material, motion } =
    useTheme();
  const insets = useSafeAreaInsets();
  const reduceTransparency = useReduceTransparency();
  const barButton = useIconButtonMetrics('bar');
  const ios = Platform.OS === 'ios';
  const glass = ios && !reduceTransparency;
  const fadeIn = FadeIn.duration(motion.durations.fade);
  const fadeOut = FadeOut.duration(motion.durations.fade);

  if (!compact) {
    return (
      <Animated.View
        key="floating"
        entering={fadeIn}
        exiting={fadeOut}
        testID="detail-floating-bar"
        pointerEvents="box-none"
        style={{
          position: 'absolute',
          top: insets.top + spacing.sm,
          left: spacing.lg,
          right: spacing.lg,
          flexDirection: 'row',
          justifyContent: 'space-between',
          alignItems: 'center',
        }}
      >
        {onBack ? (
          <IconButton
            icon="back"
            variant="overMedia"
            accessibilityLabel={backLabel}
            onPress={onBack}
          />
        ) : (
          <View />
        )}
        {menu?.('overMedia')}
      </Animated.View>
    );
  }

  return (
    <Animated.View
      key="compact"
      entering={fadeIn}
      exiting={fadeOut}
      testID="detail-compact-bar"
      style={{
        position: 'absolute',
        top: 0,
        left: 0,
        right: 0,
        height: insets.top + detailTopBar.height + borderWidths.thin,
        paddingTop: insets.top,
        paddingHorizontal: ios ? spacing.sm : spacing.xs,
        flexDirection: 'row',
        alignItems: 'center',
        gap: ios ? spacing.sm : spacing.xs,
        borderBottomWidth: borderWidths.thin,
        borderColor: glass ? colors.compactBarEdge : colors.border,
        backgroundColor: glass ? undefined : colors[dark ? 'surface' : 'background'],
        boxShadow: glass ? boxShadows.compactBar : undefined,
      }}
    >
      {glass ? (
        <View pointerEvents="none" style={StyleSheet.absoluteFill}>
          <BlurView
            tint={material.tint}
            intensity={material.intensity}
            style={StyleSheet.absoluteFill}
          />
          <View style={[StyleSheet.absoluteFill, { backgroundColor: colors.capsuleFill }]} />
        </View>
      ) : null}
      {onBack ? (
        <IconButton icon="back" variant="bar" accessibilityLabel={backLabel} onPress={onBack} />
      ) : null}
      <Text
        testID="detail-compact-title"
        accessibilityRole="header"
        numberOfLines={1}
        align={ios ? 'center' : 'left'}
        style={[
          { flex: 1, minWidth: 0 },
          ios ? detailTopBar.iosTitle : [detailTopBar.androidTitle, { paddingLeft: spacing.xs }],
        ]}
      >
        {title}
      </Text>
      {/* Without a menu, iOS keeps the room of one button at the right: the title stays centred. */}
      {menu ? menu('bar') : ios ? <View style={{ width: barButton.box }} /> : null}
    </Animated.View>
  );
}
