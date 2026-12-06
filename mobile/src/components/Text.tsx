import { Text as RNText, type TextProps as RNTextProps } from 'react-native';

import {
  displayLetterSpacing,
  useDisplayFontState,
  useTheme,
  type ColorTokens,
  type TypographyVariant,
} from '@/theme';

export interface TextProps extends RNTextProps {
  variant?: TypographyVariant;
  color?: keyof ColorTokens;
  align?: 'auto' | 'left' | 'center' | 'right';
  /**
   * `"display"` sets the role in the display face (Bricolage Grotesque 800, letter spacing −0.02 em),
   * for the two places the charter allows besides `display` and `title`, which already use it: the
   * title of a coat block (`heading` metrics) and a big number (`title` metrics). Nowhere else
   * (charter 3.2). Without the font (loading, failed) the system font and the token weight are used.
   */
  face?: 'display';
}

/**
 * Themed text, and the one place where the typeface is chosen (ADR 0067). Headings (`display`,
 * `title`, `heading`) are announced as headers by screen readers.
 */
export function Text({
  variant = 'body',
  color = 'text',
  align,
  face,
  style,
  accessibilityRole,
  ...props
}: TextProps) {
  const theme = useTheme();
  const fontState = useDisplayFontState();
  const isDisplay = variant === 'display' || variant === 'displayCompact';
  const isHeader =
    isDisplay || variant === 'title' || variant === 'heading' || variant === 'blockTitle';
  const wantsDisplayFace =
    face === 'display' || isDisplay || variant === 'title' || variant === 'tileTitle';
  const role = theme.typography[variant];
  // The weight is chosen by the family (one file per weight): no `fontWeight` of the role, which
  // could make Android or iOS add a synthetic bold on top of an already bold file.
  const displayFace =
    wantsDisplayFace && fontState === 'ready'
      ? {
          fontFamily: theme.fonts.display,
          fontWeight: 'normal' as const,
          letterSpacing: role.fontSize * displayLetterSpacing,
        }
      : null;
  return (
    <RNText
      accessibilityRole={accessibilityRole ?? (isHeader ? 'header' : undefined)}
      style={[role, displayFace, { color: theme.colors[color], textAlign: align }, style]}
      {...props}
    />
  );
}
