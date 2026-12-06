import type { ReactNode } from 'react';
import { View, type TextStyle } from 'react-native';

import { hitSlopFor, currentTouchTarget } from '@/lib/touchTarget';
import { withAlpha } from '@/lib/color';
import { displayLetterSpacing, useTheme, type ColorTokens } from '@/theme';

import { Button } from './Button';
import { Icon, type IconName } from './Icon';
import { PressableScale } from './PressableScale';
import { Text } from './Text';

/** The three coats of the charter (4.7): fawn, warm black (the « Rendez-vous » block) and sand. */
export type CoatBlockCoat = 'fawn' | 'warmBlack' | 'sand';

/**
 * `stacked` (default): kicker, title, text, then the button row, 8 apart. `split` (the « Rendez-vous »
 * block, mock-ups « Balade »): a first row with the kicker over the title at the left and `titleEnd`
 * at the right, both 26/30 in the display face and bottom-aligned; a second row with the text at the
 * left (it wraps) and the button at the right; 12 between the rows. `feed`: the roomier new walk of the
 * feed (mock-up M-Fil): padding 20, three groups 14 apart (kicker with a paw, title 24/28 and date; map
 * strip and place line; button), the sticker laid over the top right corner of the strip, the place
 * line in 13/500 and the button as wide as the block.
 */
export type CoatBlockLayout = 'stacked' | 'split' | 'feed';

export interface CoatBlockProps {
  coat?: CoatBlockCoat;
  layout?: CoatBlockLayout;
  /** With `layout="split"`: drawn at the right of the title, in the same style (the time of the walk). */
  titleEnd?: string;
  /** Over-title, in `captionStrong`. */
  kicker?: string;
  /** In the display face (`Text` with `face="display"`, charter 3.2). */
  title: string;
  text?: string;
  /** The button inside the block, at the bottom (beside the text in the `split` layout), with an optional icon before its label. */
  button?: { label: string; onPress: () => void; icon?: IconName };
  /**
   * A link with a plus at the right of the title, on a row of 44 (« + Ajouter un chien » of the
   * sand block of « Mes chiens »): the block's header, not a button at its foot. With it the block
   * is 12 from the top instead of 16, the row being 44 high.
   */
  action?: { label: string; onPress: () => void };
  /** A `StickerBadge` (a small status), drawn beside the button. */
  sticker?: ReactNode;
  /** The map strip slot (a map with its pin), drawn above the button with the radius of a photo in a block. */
  strip?: ReactNode;
  /**
   * When the block opens something, the whole block is the target. Its button then repeats the same
   * action and is only drawn: a screen reader reads the block as one element, and `button.onPress`
   * is not called.
   */
  onPress?: () => void;
  /** The finger goes down on a block that is a target: the moment to start what `onPress` will need. */
  onPressIn?: () => void;
  /** What a screen reader says for a block that is a target; by default the kicker, title and text. */
  accessibilityLabel?: string;
  /** A line under the strip (the place of a walk), in `caption`, in the colour of `text`. */
  caption?: string;
  /**
   * Content drawn between the text and the strip: the cards of « Mes chiens » in the sand block
   * (charter 6.4). Cards inside use `surface`; the block keeps its own gap between them.
   */
  children?: ReactNode;
}

interface Palette {
  fill: keyof ColorTokens;
  kicker: keyof ColorTokens;
  title: keyof ColorTokens;
  text: keyof ColorTokens;
}

/** Light values of charter 4.7, then the dark ones (ADR 0066 decision 15: dark, quiet blocks). */
const palettes: Record<'light' | 'dark', Record<CoatBlockCoat, Palette>> = {
  light: {
    fawn: { fill: 'primary', kicker: 'onPrimary', title: 'onPrimary', text: 'onPrimary' },
    warmBlack: { fill: 'pro', kicker: 'infoSoft', title: 'onPro', text: 'onPro' },
    sand: { fill: 'infoSoft', kicker: 'info', title: 'text', text: 'text' },
  },
  dark: {
    fawn: { fill: 'primarySoft', kicker: 'primary', title: 'text', text: 'textMuted' },
    warmBlack: { fill: 'surfaceMuted', kicker: 'primary', title: 'text', text: 'text' },
    sand: { fill: 'surfaceMuted', kicker: 'textMuted', title: 'text', text: 'textMuted' },
  },
};

interface CoatButtonProps {
  label: string;
  /** Drawn before the label (20), the capsule then 14 from its left and 16 from its right. */
  icon?: IconName;
  fill: string;
  labelColor: string;
  /** Colour of a 1 px outline, when the button has one. */
  outline?: string;
  /** The label's own size (the feed's block draws 16 / 600, one step over `buttonLabels.md`). */
  labelStyle?: TextStyle;
  onPress: () => void;
}

/**
 * The button of a block whose colours no `Button` variant has: the light button of the fawn block
 * (`background` fill, `text` label), and the tonal button of the warm-black block (`coatButton`,
 * `onCoatButton`, outlined in dark). Same size, capsule and press feedback as `Button` at `md`.
 */
function CoatButton({
  label,
  icon,
  fill,
  labelColor,
  outline,
  labelStyle,
  onPress,
}: CoatButtonProps) {
  const { radii, spacing, controlHeights, buttonLabels, buttonPaddings, borderWidths } = useTheme();
  return (
    <PressableScale
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      ripple={{ color: labelColor }}
      hitSlop={hitSlopFor(controlHeights.md)}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: spacing.xs + spacing.xs / 2,
        // Clips the Android ripple to the capsule.
        overflow: 'hidden',
        minHeight: controlHeights.md,
        minWidth: currentTouchTarget(),
        borderRadius: radii.pill,
        paddingHorizontal: buttonPaddings.md,
        // With an icon (mock-up « Itinéraire »): 14 before it, 16 after the label.
        ...(icon ? { paddingLeft: buttonPaddings.sm, paddingRight: spacing.lg } : null),
        paddingVertical: spacing.xs,
        backgroundColor: fill,
        ...(outline ? { borderWidth: borderWidths.thin, borderColor: outline } : null),
      }}
    >
      {icon ? <Icon name={icon} size="md" color={labelColor} /> : null}
      <Text
        variant="label"
        align="center"
        style={[buttonLabels.md, labelStyle, { color: labelColor, flexShrink: 1 }]}
      >
        {label}
      </Text>
    </PressableScale>
  );
}

/**
 * The coat block (charter 4.7): the one strong element of a screen, a solid block in a colour of the
 * dog's coat, radius 28, padding 16, gap 8. Kicker, title in the display face, text, then a map strip,
 * and a line with its button and a sticker badge. At most one per screen. In dark the blocks stay dark
 * and quiet: the button and the small accents carry the colour.
 *
 * `layout="split"` draws the « Rendez-vous » block of the walk page (two rows, gap 12, see
 * `CoatBlockLayout`); `button.icon` puts a glyph before the label (the navigation arrow of
 * « Itinéraire »).
 *
 * Used by the feed (the new walk, phase D1); the other screens adopt it in the rest of phase D.
 */
export function CoatBlock({
  coat = 'fawn',
  layout = 'stacked',
  titleEnd,
  kicker,
  title,
  text,
  button,
  action,
  sticker,
  strip,
  onPress,
  onPressIn,
  accessibilityLabel,
  caption,
  children,
}: CoatBlockProps) {
  const { dark, colors, radii, spacing, coatBlock, controlHeights, stickerBadge } = useTheme();
  const palette = palettes[dark ? 'dark' : 'light'][coat];

  function drawButton(label: string, press: () => void, icon?: IconName) {
    if (layout === 'feed' && coat === 'fawn') {
      // The feed's new walk (mock-up M-Fil): the button across the block, 16 / 600; the light
      // cream capsule in light, the fawn one in dark.
      return (
        <CoatButton
          label={label}
          fill={dark ? colors.primary : colors.background}
          labelColor={dark ? colors.onPrimary : colors.text}
          labelStyle={coatBlock.feed.buttonLabel}
          onPress={press}
        />
      );
    }
    if (coat === 'sand' || (coat === 'fawn' && dark)) {
      return (
        <Button
          label={label}
          icon={icon}
          variant={coat === 'sand' ? 'tonal' : 'primary'}
          onPress={press}
        />
      );
    }
    if (coat === 'fawn') {
      return (
        <CoatButton
          label={label}
          icon={icon}
          fill={colors.background}
          labelColor={colors.text}
          onPress={press}
        />
      );
    }
    return (
      <CoatButton
        label={label}
        icon={icon}
        fill={colors.coatButton}
        labelColor={colors.onCoatButton}
        outline={dark ? withAlpha(colors.primary, coatBlock.darkButtonOutlineOpacity) : undefined}
        onPress={press}
      />
    );
  }

  // The day and the time of the split layout: 26/30 in the display face (the weight is the face's).
  const splitTitle = {
    fontSize: coatBlock.splitTitle.fontSize,
    lineHeight: coatBlock.splitTitle.lineHeight,
    letterSpacing: coatBlock.splitTitle.fontSize * displayLetterSpacing,
  };
  const buttonElement = button ? (
    onPress ? (
      // Repeats the action of the block: drawn, not a second target.
      <View
        testID="coat-block-button-face"
        pointerEvents="none"
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
      >
        {drawButton(button.label, () => {}, button.icon)}
      </View>
    ) : (
      drawButton(button.label, button.onPress, button.icon)
    )
  ) : null;

  const splitInner = (
    <>
      <View
        testID="coat-split-title-row"
        style={{
          flexDirection: 'row',
          alignItems: 'flex-end',
          justifyContent: 'space-between',
          gap: spacing.md,
        }}
      >
        <View style={{ flexShrink: 1, gap: coatBlock.kickerGap }}>
          {kicker ? (
            <Text variant="captionStrong" color={palette.kicker}>
              {kicker}
            </Text>
          ) : null}
          <Text variant="heading" face="display" color={palette.title} style={splitTitle}>
            {title}
          </Text>
        </View>
        {titleEnd ? (
          <Text variant="heading" face="display" color={palette.title} style={splitTitle}>
            {titleEnd}
          </Text>
        ) : null}
      </View>
      {text || buttonElement ? (
        <View
          testID="coat-split-text-row"
          style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}
        >
          {text ? (
            <Text variant="detail" color={palette.text} style={{ flex: 1, minWidth: 0 }}>
              {text}
            </Text>
          ) : (
            <View style={{ flex: 1 }} />
          )}
          {buttonElement}
        </View>
      ) : null}
      {children}
    </>
  );

  const feedLayout = layout === 'feed';
  const feedBlock = feedLayout ? (
    <>
      <View style={{ gap: coatBlock.feed.titleGap }}>
        {kicker ? (
          <View
            style={{ flexDirection: 'row', alignItems: 'center', gap: coatBlock.feed.kickerGap }}
          >
            <Icon name="pawMark" size="sm" color={palette.kicker} />
            <Text variant="captionStrong" color={palette.kicker}>
              {kicker}
            </Text>
          </View>
        ) : null}
        <Text variant="blockTitle" face="display" color={palette.title}>
          {title}
        </Text>
        {text ? (
          <Text variant="detail" color={palette.text}>
            {text}
          </Text>
        ) : null}
      </View>
      {children}
      {strip || caption ? (
        <View style={{ gap: coatBlock.feed.mapGap }}>
          {strip ? (
            <View testID="coat-block-strip" style={{ height: coatBlock.stripHeight }}>
              <View
                style={{
                  flex: 1,
                  borderRadius: coatBlock.feed.stripRadius,
                  overflow: 'hidden',
                }}
              >
                {strip}
              </View>
              {sticker ? (
                // Over the top right corner of the strip; the badge's own margin (the room of its
                // shadow) is taken off, so that its face is `stickerInset` from the edges.
                <View
                  testID="coat-block-strip-sticker"
                  style={{
                    position: 'absolute',
                    top: coatBlock.feed.stickerInset,
                    right: coatBlock.feed.stickerInset - stickerBadge.shadowOffset,
                  }}
                >
                  {sticker}
                </View>
              ) : null}
            </View>
          ) : null}
          {caption ? (
            <Text variant="captionMedium" color={palette.text}>
              {caption}
            </Text>
          ) : null}
        </View>
      ) : null}
      {buttonElement}
    </>
  ) : null;

  const stackedInner = (
    <>
      {kicker ? (
        <Text variant="captionStrong" color={palette.kicker}>
          {kicker}
        </Text>
      ) : null}
      {action ? (
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
            minHeight: controlHeights.md,
            gap: spacing.md,
          }}
        >
          <Text variant="heading" face="display" color={palette.title} style={{ flexShrink: 1 }}>
            {title}
          </Text>
          {/* The link takes the block's title colour, and the fawn one in dark. */}
          <PressableScale
            accessibilityRole="button"
            accessibilityLabel={action.label}
            onPress={action.onPress}
            ripple={{ color: colors[palette.title] }}
            hitSlop={hitSlopFor(controlHeights.md)}
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: spacing.xs + spacing.xs / 2,
              minHeight: controlHeights.md,
              paddingHorizontal: spacing.sm,
              // The label ends at the block's padding: the target reaches past it.
              marginRight: -spacing.sm,
            }}
          >
            <Icon name="plusStrong" size="md" color={dark ? 'primary' : palette.title} />
            <Text variant="label" color={dark ? 'primary' : palette.title}>
              {action.label}
            </Text>
          </PressableScale>
        </View>
      ) : (
        <Text variant="heading" face="display" color={palette.title}>
          {title}
        </Text>
      )}
      {text ? <Text color={palette.text}>{text}</Text> : null}
      {children}
      {strip ? (
        <View
          testID="coat-block-strip"
          style={{
            height: coatBlock.stripHeight,
            borderRadius: radii.md,
            overflow: 'hidden',
          }}
        >
          {strip}
        </View>
      ) : null}
      {caption ? (
        <Text variant="caption" color={palette.text}>
          {caption}
        </Text>
      ) : null}
      {button || sticker ? (
        <View
          style={{
            flexDirection: 'row',
            flexWrap: 'wrap',
            alignItems: 'center',
            gap: spacing.md,
          }}
        >
          {buttonElement}
          {sticker}
        </View>
      ) : null}
    </>
  );

  const frame = {
    backgroundColor: colors[palette.fill],
    borderRadius: radii.xl,
    padding: feedLayout ? coatBlock.feed.padding : spacing.lg,
    // With a header row of 44 the block is 12 from the top: the row's own height makes up the rest.
    ...(action ? { paddingTop: spacing.md } : null),
    gap: layout === 'split' ? spacing.md : feedLayout ? coatBlock.feed.groupGap : spacing.sm,
  };
  const inner = layout === 'split' ? splitInner : feedLayout ? feedBlock : stackedInner;

  if (!onPress) {
    return (
      <View testID={`coat-block-${coat}`} style={frame}>
        {inner}
      </View>
    );
  }
  return (
    <PressableScale
      testID={`coat-block-${coat}`}
      size="large"
      accessibilityRole="button"
      accessibilityLabel={
        accessibilityLabel ?? [kicker, title, titleEnd, text].filter(Boolean).join('. ')
      }
      onPress={onPress}
      onPressIn={onPressIn}
      ripple={{ color: colors[palette.title] }}
      // Clips the Android ripple to the radius of the block.
      style={[frame, { overflow: 'hidden' }]}
    >
      {inner}
    </PressableScale>
  );
}
