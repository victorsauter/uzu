import { View } from 'react-native';

import { useTheme, type ColorTokens } from '@/theme';

import { Button } from './Button';
import { Icon, type IconName } from './Icon';
import { Text } from './Text';

/** `info` is the sand banner (charter 4.15). */
export type BannerTone = 'danger' | 'warning' | 'info';

export interface BannerProps {
  /** One text, or several paragraphs, 8 apart (what was asked, the reason, what to do next). */
  message: string | readonly string[];
  title?: string;
  tone?: BannerTone;
  /**
   * A button under the message (« Ouvrir les réglages »): `surface` fill, `primary` label and an
   * outline in the text colour of the banner, on every tone. `loading`: what it does is under way.
   */
  action?: { label: string; onPress: () => void; loading?: boolean };
  /** Announced when it appears (Android): the refusal of an action the person just made. */
  live?: boolean;
}

const palette: Record<
  BannerTone,
  { background: keyof ColorTokens; text: keyof ColorTokens; icon: IconName }
> = {
  danger: { background: 'dangerSoft', text: 'danger', icon: 'warning' },
  warning: { background: 'warningSoft', text: 'warning', icon: 'warning' },
  info: { background: 'infoSoft', text: 'info', icon: 'info' },
};

/** A sentence (or two) that frames a whole screen: « Cette balade est annulée », « Compte suspendu »… */
export function Banner({ message, title, tone = 'danger', action, live }: BannerProps) {
  const { colors, radii, spacing, iconSizes, typography } = useTheme();
  const { background, text, icon } = palette[tone];
  const paragraphs = typeof message === 'string' ? [message] : message;
  const lines = paragraphs.map((paragraph, index) => (
    <Text key={index} variant={title ? 'body' : 'label'} color={text}>
      {paragraph}
    </Text>
  ));
  return (
    <View
      accessibilityRole={tone === 'info' ? undefined : 'alert'}
      accessibilityLiveRegion={live ? 'polite' : undefined}
      style={{
        flexDirection: 'row',
        alignItems: 'flex-start',
        gap: spacing.sm,
        backgroundColor: colors[background],
        borderRadius: radii.md,
        padding: spacing.md,
      }}
    >
      {/* The icon is centred on the first line: the title (line height 24) or the message (20). */}
      <View
        style={{
          minHeight: title ? typography.subheading.lineHeight : iconSizes.md,
          justifyContent: 'center',
        }}
      >
        <Icon name={icon} size="md" color={text} />
      </View>
      <View style={{ flex: 1, gap: spacing.xs }}>
        {title ? (
          <Text variant="subheading" color={text}>
            {title}
          </Text>
        ) : null}
        {lines.length > 1 ? <View style={{ gap: spacing.sm }}>{lines}</View> : lines}
        {action ? (
          // 12 under the text: the gap of the column (4) and 8 more.
          <View style={{ marginTop: spacing.sm }}>
            <Button
              variant="onBanner"
              outline={text}
              label={action.label}
              loading={action.loading}
              onPress={action.onPress}
            />
          </View>
        ) : null}
      </View>
    </View>
  );
}
