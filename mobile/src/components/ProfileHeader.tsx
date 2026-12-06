import type { ReactNode } from 'react';
import { View } from 'react-native';

import type { AvatarPhotoFields } from '@/api/photo';
import { formatMonthYear } from '@/lib/dates';
import { format, t } from '@/strings';
import { useLineLimit, useTheme } from '@/theme';

import { Avatar } from './Avatar';
import { Badge } from './Badge';
import { Icon } from './Icon';
import { Text } from './Text';

export interface ProfileHeaderProps {
  /** Display name: the avatar's initials and the title. */
  name: string;
  /** The member (`photoUrl` and its variants): the avatar. */
  photo?: AvatarPhotoFields | null;
  /** Commune label (`homeAreaLabel`): never a point. */
  areaLabel?: string | null;
  /** API calendar date (`2026-11-17`). */
  memberSince?: string | null;
  activeRecently?: boolean;
  /** A round control at the top right, beside the name (another member's profile: the « … » menu). */
  action?: ReactNode;
}

/**
 * Top of a member's profile (charter 6.4, mock-up M-Profil): no cover photo. A row 108 high with
 * the avatar (96) and a column of text: the name (`title`, one line), the commune with its pin,
 * « Membre depuis … » and, when it applies, the green « Actif récemment » badge. A round control
 * sits at the top right, on the line of the name, when `action` is given (my own profile has its
 * Agenda button in a row above instead).
 */
export function ProfileHeader({
  name,
  photo,
  areaLabel,
  memberSince,
  activeRecently = false,
  action,
}: ProfileHeaderProps) {
  const { spacing, profileLayout } = useTheme();
  const oneLine = useLineLimit(1);
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: spacing.lg,
        minHeight: profileLayout.headerRowHeight,
      }}
    >
      <Avatar name={name} photo={photo} size="xl" />
      <View style={{ flex: 1, alignItems: 'flex-start', gap: spacing.xs }}>
        <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm }}>
          <Text variant="title" numberOfLines={oneLine} style={{ flex: 1 }}>
            {name}
          </Text>
          {action ? (
            <View testID="profile-header-action" style={{ alignItems: 'flex-end' }}>
              {action}
            </View>
          ) : null}
        </View>
        {areaLabel ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.xs }}>
            <Icon name="mapPin" size="sm" color="textMuted" />
            <Text variant="detail" style={{ flexShrink: 1 }}>
              {areaLabel}
            </Text>
          </View>
        ) : null}
        {memberSince ? (
          <Text variant="caption" color="textMuted">
            {format(t.profile.memberSince, { date: formatMonthYear(memberSince) })}
          </Text>
        ) : null}
        {activeRecently ? (
          <Badge label={t.profile.activeRecently} tone="success" icon="checkStrong" />
        ) : null}
      </View>
    </View>
  );
}
