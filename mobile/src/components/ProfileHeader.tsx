import type { ReactNode } from 'react';
import { View } from 'react-native';

import type { AvatarPhotoFields } from '@/api/photo';
import { formatMonthYear } from '@/lib/dates';
import { format, t } from '@/strings';
import { useTheme } from '@/theme';

import { Avatar } from './Avatar';
import { Badge } from './Badge';
import { Icon } from './Icon';
import { Text } from './Text';

export interface ProfileHeaderProps {
  /** Display name: the avatar's initials and the default title. */
  name: string;
  /** Shown instead of `name` as the title (« Bonjour Léa ! » on my own profile). */
  title?: string;
  /** The member (`photoUrl` and its variants): the avatar. */
  photo?: AvatarPhotoFields | null;
  /** Commune label (`homeAreaLabel`): never a point. */
  areaLabel?: string | null;
  /** API calendar date (`2026-11-17`). */
  memberSince?: string | null;
  activeRecently?: boolean;
  /** A round control at the top right, above the avatar (my own profile: the Agenda button). */
  action?: ReactNode;
}

/**
 * Top of a member's profile (charter 6.4): no cover photo. The avatar (96) and, on the same row,
 * the name (`title`), the commune and « Membre depuis … »; the « Actif récemment » chip under the
 * row when it applies. A round control sits at the top right when `action` is given.
 */
export function ProfileHeader({
  name,
  title,
  photo,
  areaLabel,
  memberSince,
  activeRecently = false,
  action,
}: ProfileHeaderProps) {
  const { spacing } = useTheme();
  return (
    <View style={{ gap: spacing.sm }}>
      {action ? (
        <View testID="profile-header-action" style={{ alignItems: 'flex-end' }}>
          {action}
        </View>
      ) : null}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.lg }}>
        <Avatar name={name} photo={photo} size="xl" />
        <View style={{ flex: 1, gap: spacing.xs }}>
          <Text variant="title">{title ?? name}</Text>
          {areaLabel ? (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.xs }}>
              <Icon name="pin" size="sm" color="textMuted" />
              <Text color="textMuted" style={{ flexShrink: 1 }}>
                {areaLabel}
              </Text>
            </View>
          ) : null}
          {memberSince ? (
            <Text variant="caption" color="textMuted">
              {format(t.profile.memberSince, { date: formatMonthYear(memberSince) })}
            </Text>
          ) : null}
        </View>
      </View>
      {activeRecently ? (
        <View style={{ alignItems: 'flex-start' }}>
          <Badge label={t.profile.activeRecently} tone="primary" icon="check" />
        </View>
      ) : null}
    </View>
  );
}
