import type { ReactNode } from 'react';
import { Pressable, View } from 'react-native';

import { useLineLimit, useTheme } from '@/theme';

import { Text } from './Text';

export interface ListItemProps {
  title: string;
  subtitle?: string;
  /** Leading element, typically an `Avatar`. */
  left?: ReactNode;
  /** Trailing element, typically a chevron or a status chip. */
  right?: ReactNode;
  /** Element under the title (a `Badge`), in place of the subtitle. */
  below?: ReactNode;
  onPress?: () => void;
  /** The finger goes down on a pressable row: the moment to start what `onPress` will need. */
  onPressIn?: () => void;
  accessibilityLabel?: string;
  /** Title in the danger color (a destructive entry such as « Supprimer mon compte »). */
  danger?: boolean;
  /**
   * `radio` for a row that is one choice among several (`selected` says which one is chosen);
   * a pressable row is a `button` otherwise.
   */
  role?: 'button' | 'radio';
  selected?: boolean;
}

export function ListItem({
  title,
  subtitle,
  left,
  right,
  below,
  onPress,
  onPressIn,
  accessibilityLabel,
  danger = false,
  role = 'button',
  selected,
}: ListItemProps) {
  const { colors, spacing, rowHeights } = useTheme();
  const titleLines = useLineLimit(1);
  const subtitleLines = useLineLimit(2);
  return (
    <Pressable
      disabled={!onPress}
      onPress={onPress}
      onPressIn={onPressIn}
      accessibilityRole={onPress ? role : undefined}
      accessibilityState={
        selected === undefined
          ? undefined
          : { selected, checked: role === 'radio' ? selected : undefined }
      }
      accessibilityLabel={accessibilityLabel ?? (subtitle ? `${title}, ${subtitle}` : title)}
      style={({ pressed }) => ({
        minHeight: rowHeights.md,
        flexDirection: 'row',
        alignItems: 'center',
        gap: spacing.md,
        paddingVertical: spacing.sm,
        paddingHorizontal: spacing.lg,
        backgroundColor: pressed ? colors.surfaceMuted : 'transparent',
      })}
    >
      {left}
      <View style={{ flex: 1 }}>
        <Text variant="subheading" numberOfLines={titleLines} color={danger ? 'danger' : 'text'}>
          {title}
        </Text>
        {subtitle ? (
          <Text variant="caption" color="textMuted" numberOfLines={subtitleLines}>
            {subtitle}
          </Text>
        ) : null}
        {below}
      </View>
      {right}
    </Pressable>
  );
}
