import type { ReactNode } from 'react';
import {
  Platform,
  Pressable,
  Switch,
  View,
  type AccessibilityActionEvent,
  type AccessibilityActionInfo,
} from 'react-native';

import { withAlpha } from '@/lib/color';
import { useLineLimit, useTheme } from '@/theme';

import { useCardFills } from './Card';
import { Icon, type IconName } from './Icon';
import { useListGroupPosition } from './ListGroup';
import { switchThumbColor } from './SwitchRow';
import { Text } from './Text';

export interface ListRowToggle {
  value: boolean;
  onValueChange: (value: boolean) => void;
  disabled?: boolean;
}

export interface ListRowProps {
  title: string;
  /** Lines of the title at most (default 1): 2 for names that run long (an organisation, 80 characters). */
  titleLines?: 1 | 2;
  /** Under the title, `caption`, `textMuted`. */
  subtitle?: string;
  /** Leading icon (24): the simple row. */
  icon?: IconName;
  /**
   * Leading avatar (`Avatar` at `avatarSizes.md`, or a paw): the row grows to 68. The hairline of
   * a group is inset past it, which assumes 44.
   */
  avatar?: ReactNode;
  /** Colour of the leading icon: `text` (default), or `primary` for the fawn icons of the profile lists. */
  iconColor?: 'text' | 'primary';
  /** Trailing value (`caption`, `textMuted`): « Activées », « 3 ». */
  value?: string;
  /**
   * How the value is drawn: `caption` (default), `detail` (15, regular, `textMuted`: « Altkirch »,
   * « 8 amis »), or `figure` (17, 600, `text`: a count that stands as the row's answer).
   */
  valueVariant?: 'caption' | 'detail' | 'figure';
  /**
   * Trailing chevron. Shown by default on a row that navigates (`onPress`, no `toggle`, no
   * `trailing`); pass `false` to hide it.
   */
  chevron?: boolean;
  /** Trailing switch: the row is the switch (role `switch`), title in `body`, height 56. */
  toggle?: ListRowToggle;
  /** Trailing custom slot (time and count, a status badge, a check): in place of the chevron. */
  trailing?: ReactNode;
  /** Element under the title (a `Badge`), after the subtitle. */
  below?: ReactNode;
  /**
   * Lines of the subtitle at most (default 2): a conversation preview keeps to one, so the row
   * stays 68; a setting whose explanation runs long (notifications) asks for 4.
   */
  subtitleLines?: 1 | 2 | 3 | 4;
  /**
   * The row stands out (an unread conversation): the subtitle is read in `text` and in
   * `captionStrong` instead of `textMuted`, so that it is not marked by colour alone.
   */
  emphasized?: boolean;
  onPress?: () => void;
  /** The finger goes down on a pressable row: the moment to start what `onPress` will need. */
  onPressIn?: () => void;
  /** Read instead of « title, subtitle, value ». */
  accessibilityLabel?: string;
  /** What the row does, read after its label (« Active la synchronisation, puis ouvre Calendrier »). */
  accessibilityHint?: string;
  /**
   * What a screen reader can do on the row besides pressing it (« Voir Marie », « Retirer »). A row
   * is one element: the buttons it holds in `trailing` are reached through these actions.
   */
  accessibilityActions?: readonly AccessibilityActionInfo[];
  onAccessibilityAction?: (event: AccessibilityActionEvent) => void;
  /** A pressable row that cannot be pressed for now (an action is running): muted title, state `disabled`. */
  disabled?: boolean;
  /** A destructive entry: the title (and the icon) in `danger`, nothing filled. */
  danger?: boolean;
  /**
   * `radio` for a row that is one choice among several (`selected` says which one is chosen); a
   * pressable row is a `button` otherwise.
   */
  role?: 'button' | 'radio';
  selected?: boolean;
  /** `md` (56) or `lg` (68); `lg` when there is an avatar, `md` otherwise. */
  size?: 'md' | 'lg';
  testID?: string;
}

/**
 * One row of a `ListGroup` (charter 4.8): minimum height 56 (one line) or 68 (avatar and two lines),
 * leading icon or avatar, title, optional subtitle, optional value, then a chevron, a switch or a
 * custom slot at the right. The whole row is the target: its role is `button` (or `radio`, or
 * `switch`), its label the text it shows. Pressed: `surfaceMuted` on iOS (`surface` in a dark
 * group `onSheet`, whose card is `surfaceMuted`), a ripple on Android.
 * Heights are minimums: at large text the row grows and the lines are no longer limited.
 */
export function ListRow({
  title,
  titleLines: titleLimit = 1,
  subtitle,
  icon,
  iconColor = 'text',
  avatar,
  value,
  valueVariant = 'caption',
  chevron,
  toggle,
  trailing,
  below,
  subtitleLines: subtitleLimit = 2,
  emphasized = false,
  onPress,
  onPressIn,
  accessibilityLabel,
  accessibilityHint,
  accessibilityActions,
  onAccessibilityAction,
  disabled,
  danger = false,
  role = 'button',
  selected,
  size,
  testID,
}: ListRowProps) {
  const { colors, spacing, rowHeights, iconSizes, avatarSizes, borderWidths, opacity } = useTheme();
  const { first, onSheet } = useListGroupPosition();
  const fills = useCardFills(onSheet);
  const titleLines = useLineLimit(titleLimit);
  const subtitleLines = useLineLimit(subtitleLimit);

  const rowSize = size ?? (avatar ? 'lg' : 'md');
  const press = toggle ? () => toggle.onValueChange(!toggle.value) : onPress;
  const showChevron = chevron ?? (Boolean(onPress) && !toggle && !trailing);
  // The hairline starts where the text starts: past the icon or the avatar, plus the gap.
  const leadingWidth = icon ? iconSizes.lg : avatar ? avatarSizes.md : 0;
  const inset = spacing.lg + (leadingWidth > 0 ? leadingWidth + spacing.md : 0);

  const a11yRole = toggle ? 'switch' : onPress ? role : undefined;
  const a11yState = toggle
    ? { checked: toggle.value, disabled: toggle.disabled }
    : selected === undefined && disabled === undefined
      ? undefined
      : { selected, disabled, checked: role === 'radio' ? selected : undefined };
  const label =
    accessibilityLabel ?? [title, subtitle, value].filter((part) => Boolean(part)).join(', ');

  const rowStyle = {
    minHeight: rowHeights[rowSize],
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.lg,
    opacity: toggle?.disabled ? opacity.disabled : undefined,
  } as const;

  const content = (
    <>
      {first ? null : (
        <View
          testID="list-row-separator"
          pointerEvents="none"
          style={{
            position: 'absolute',
            top: 0,
            right: 0,
            left: inset,
            height: borderWidths.hairline,
            backgroundColor: colors.border,
          }}
        />
      )}
      {icon ? <Icon name={icon} size="lg" color={danger ? 'danger' : iconColor} /> : avatar}
      <View style={{ flex: 1 }}>
        <Text
          variant={toggle ? 'body' : 'subheading'}
          numberOfLines={titleLines}
          color={danger ? 'danger' : disabled ? 'textMuted' : 'text'}
        >
          {title}
        </Text>
        {subtitle ? (
          <Text
            variant={emphasized ? 'captionStrong' : 'caption'}
            color={emphasized ? 'text' : 'textMuted'}
            numberOfLines={subtitleLines}
          >
            {subtitle}
          </Text>
        ) : null}
        {below}
      </View>
      {value ? (
        <Text
          variant={valueVariant === 'figure' ? 'subheading' : valueVariant}
          color={valueVariant === 'figure' ? 'text' : 'textMuted'}
          style={{ flexShrink: 1, textAlign: 'right' }}
        >
          {value}
        </Text>
      ) : null}
      {toggle ? (
        <Switch
          value={toggle.value}
          onValueChange={toggle.onValueChange}
          disabled={toggle.disabled}
          trackColor={{ true: colors.primary, false: colors.border }}
          thumbColor={switchThumbColor(colors, toggle.value)}
          // The row is the one element for a screen reader.
          accessible={false}
          importantForAccessibility="no-hide-descendants"
          accessibilityElementsHidden
        />
      ) : trailing ? (
        trailing
      ) : showChevron ? (
        <Icon name="chevron" size="sm" color="textMuted" />
      ) : null}
    </>
  );

  if (!press) {
    return (
      <View testID={testID} style={rowStyle}>
        {content}
      </View>
    );
  }
  return (
    <Pressable
      testID={testID}
      disabled={Boolean(toggle?.disabled || disabled)}
      onPress={press}
      onPressIn={onPressIn}
      accessibilityRole={a11yRole}
      accessibilityState={a11yState}
      accessibilityLabel={label}
      accessibilityHint={accessibilityHint}
      accessibilityActions={accessibilityActions}
      onAccessibilityAction={onAccessibilityAction}
      // The ripple of `PressableScale` (same tint, drawn over the content). A row does not
      // scale: its press feedback is a fill on iOS and this ripple on Android (charter 4.8), so
      // it is a `Pressable` and not a `PressableScale`.
      android_ripple={
        Platform.OS === 'android'
          ? { color: withAlpha(colors.text, opacity.ripple), foreground: true }
          : undefined
      }
      style={({ pressed }) => [
        rowStyle,
        Platform.OS !== 'android' && pressed
          ? { backgroundColor: colors[fills.pressed] }
          : undefined,
      ]}
    >
      {content}
    </Pressable>
  );
}
