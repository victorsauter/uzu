import { SymbolView } from 'expo-symbols';
import type { ColorValue } from 'react-native';
import Svg, { Circle, Ellipse, Path, Rect } from 'react-native-svg';

import {
  iconGlyphs,
  iconSizes,
  tabBar,
  useTheme,
  type ColorTokens,
  type GlyphShape,
  type IconSize,
} from '@/theme';

/**
 * App icons, mapped to native symbols: SF Symbols on iOS, Material Symbols on
 * Android and web (expo-symbols, no font to load). Add a name here before use.
 */
/** The symbol of each icon per platform (exported for the tests of the platform rules). */
export const icons = {
  map: { ios: 'map', android: 'map', web: 'map' },
  feed: { ios: 'newspaper', android: 'newspaper', web: 'newspaper' },
  calendar: { ios: 'calendar', android: 'calendar_month', web: 'calendar_month' },
  conversations: {
    ios: 'bubble.left.and.bubble.right',
    android: 'forum',
    web: 'forum',
  },
  person: { ios: 'person.crop.circle', android: 'account_circle', web: 'account_circle' },
  paw: { ios: 'pawprint', android: 'pets', web: 'pets' },
  pawFilled: { ios: 'pawprint.fill', android: 'pets', web: 'pets' },
  offline: { ios: 'wifi.slash', android: 'cloud_off', web: 'cloud_off' },
  plus: { ios: 'plus', android: 'add', web: 'add' },
  minus: { ios: 'minus', android: 'remove', web: 'remove' },
  pin: { ios: 'mappin.and.ellipse', android: 'location_on', web: 'location_on' },
  clock: { ios: 'clock', android: 'schedule', web: 'schedule' },
  warning: { ios: 'exclamationmark.triangle', android: 'warning', web: 'warning' },
  repeat: { ios: 'repeat', android: 'repeat', web: 'repeat' },
  info: { ios: 'info.circle', android: 'info', web: 'info' },
  chevron: { ios: 'chevron.right', android: 'chevron_right', web: 'chevron_right' },
  back: { ios: 'chevron.left', android: 'arrow_back', web: 'arrow_back' },
  chevronUp: { ios: 'chevron.up', android: 'expand_less', web: 'expand_less' },
  chevronDown: { ios: 'chevron.down', android: 'expand_more', web: 'expand_more' },
  list: { ios: 'list.bullet', android: 'list', web: 'list' },
  close: { ios: 'xmark', android: 'close', web: 'close' },
  check: { ios: 'checkmark', android: 'check', web: 'check' },
  refresh: { ios: 'arrow.clockwise', android: 'refresh', web: 'refresh' },
  search: { ios: 'magnifyingglass', android: 'search', web: 'search' },
  sliders: { ios: 'slider.horizontal.3', android: 'tune', web: 'tune' },
  more: { ios: 'ellipsis', android: 'more_vert', web: 'more_horiz' },
  locate: { ios: 'location', android: 'my_location', web: 'my_location' },
  gift: { ios: 'gift', android: 'cake', web: 'cake' },
  comment: { ios: 'bubble.left', android: 'chat_bubble', web: 'chat_bubble' },
  group: { ios: 'person.2', android: 'group', web: 'group' },
  photo: { ios: 'photo', android: 'photo_camera', web: 'photo_camera' },
  // Map kinds (ADR 0054): carer, kennel and other professional, club and educator, care request.
  house: { ios: 'house.fill', android: 'home', web: 'home' },
  building: { ios: 'building.2.fill', android: 'apartment', web: 'apartment' },
  school: { ios: 'graduationcap.fill', android: 'school', web: 'school' },
  handRaised: { ios: 'hand.raised.fill', android: 'front_hand', web: 'front_hand' },
} as const;

export type IconName = keyof typeof icons | keyof typeof iconGlyphs;

function isGlyph(name: IconName): name is keyof typeof iconGlyphs {
  return name in iconGlyphs;
}

export interface IconProps {
  name: IconName;
  /** A name of `iconSizes` (charter 3.5): `sm` 16, `md` 20, `lg` 24 (default), `xl` 32. */
  size?: IconSize;
  /** Theme color name, or any color (e.g. the tint given by the tab bar). */
  color?: keyof ColorTokens | ColorValue;
}

/** The size of `iconSizes` closest to `points` (the smaller one on a tie): for a glyph drawn in a box of any size. */
export function nearestIconSize(points: number): IconSize {
  const names = Object.keys(iconSizes) as IconSize[];
  return names.reduce((best, name) =>
    Math.abs(iconSizes[name] - points) < Math.abs(iconSizes[best] - points) ? name : best,
  );
}

export interface GlyphSvgProps {
  name: keyof typeof iconGlyphs;
  /** Side of the drawing in points (the glyph is drawn in a 24 box and scaled to it). */
  side: number;
  /** Theme color name, or any color. */
  color?: keyof ColorTokens | ColorValue;
}

/**
 * A glyph of `iconGlyphs` at any side, for the few drawings the mock-ups give in a size outside the
 * `iconSizes` scale (the 22 paw of a conversation avatar). `Icon` draws the same thing at a size of
 * the scale. Hidden from screen readers.
 */
export function GlyphSvg({ name, side, color = 'text' }: GlyphSvgProps) {
  const { colors } = useTheme();
  const tint = String(
    typeof color === 'string' && color in colors ? colors[color as keyof ColorTokens] : color,
  );
  return (
    <Svg
      testID={`glyph-${name}`}
      width={side}
      height={side}
      viewBox="0 0 24 24"
      fill="none"
      stroke={tint}
      strokeWidth={tabBar.iconStroke}
      strokeLinecap="round"
      strokeLinejoin="round"
      accessible={false}
      importantForAccessibility="no-hide-descendants"
    >
      {(iconGlyphs[name] as readonly GlyphShape[]).map((shape, index) => {
        // A shape may draw its own stroke (the paw of a row, a check) or be filled (the paw mark);
        // the others use the Svg's.
        const look = shape.filled
          ? { fill: tint, stroke: 'none' }
          : shape.strokeWidth === undefined
            ? {}
            : { strokeWidth: shape.strokeWidth };
        if ('path' in shape) return <Path key={index} d={shape.path} {...look} />;
        if ('rect' in shape) return <Rect key={index} {...shape.rect} {...look} />;
        if ('ellipse' in shape) return <Ellipse key={index} {...shape.ellipse} {...look} />;
        return <Circle key={index} {...shape.circle} {...look} />;
      })}
    </Svg>
  );
}

/** Decorative icon: hidden from screen readers, the surrounding text carries the meaning. */
export function Icon({ name, size = 'lg', color = 'text' }: IconProps) {
  const { colors } = useTheme();
  const tint =
    typeof color === 'string' && color in colors ? colors[color as keyof ColorTokens] : color;
  if (isGlyph(name)) return <GlyphSvg name={name} side={iconSizes[size]} color={tint} />;
  return (
    <SymbolView
      name={icons[name]}
      size={iconSizes[size]}
      tintColor={tint}
      accessible={false}
      importantForAccessibility="no-hide-descendants"
    />
  );
}
