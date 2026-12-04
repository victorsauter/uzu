import type { ReactNode } from 'react';
import { View } from 'react-native';

import { coverSource, type AvatarPhotoFields, type CoverPhotoFields } from '@/api/photo';
import { formatMonthYear } from '@/lib/dates';
import { format, t } from '@/strings';
import { avatarSizes, useTheme } from '@/theme';

import { Avatar } from './Avatar';
import { Badge } from './Badge';
import { Icon } from './Icon';
import { RemoteImage } from './RemoteImage';
import { Text } from './Text';

/** Wide cover, as the one `PhotoPicker` crops. */
const COVER_ASPECT = 16 / 9;
const AVATAR_SIZE = avatarSizes.xl;
/** Ring of the background colour that cuts the avatar out of the cover. */
const AVATAR_RING = 4;

export interface ProfileHeaderProps {
  /** Display name: the avatar's initials and the default title. */
  name: string;
  /** Shown instead of `name` as the title (« Bonjour Léa ! » on my own profile). */
  title?: string;
  /** The member (`photoUrl` and its variants): the avatar. */
  photo?: AvatarPhotoFields | null;
  /** The member (`coverUrl` and its variants): the cover. */
  cover?: CoverPhotoFields | null;
  /** Commune label (`homeAreaLabel`): never a point. */
  areaLabel?: string | null;
  /** API calendar date (`2026-11-17`). */
  memberSince?: string | null;
  activeRecently?: boolean;
  /** A control floating at the top right of the cover (my own profile: the Agenda button). */
  action?: ReactNode;
}

/**
 * Top of a member's profile: the cover photo, the avatar overlapping it, the name, the
 * commune, « Membre depuis … » and the « Actif récemment » chip when it applies.
 */
export function ProfileHeader({
  name,
  title,
  photo,
  cover,
  areaLabel,
  memberSince,
  activeRecently = false,
  action,
}: ProfileHeaderProps) {
  const { colors, radii, spacing } = useTheme();
  const coverImage = coverSource(cover);
  return (
    <View style={{ gap: spacing.sm }}>
      <View
        style={{
          aspectRatio: COVER_ASPECT,
          borderRadius: radii.lg,
          overflow: 'hidden',
          backgroundColor: colors.surfaceMuted,
        }}
      >
        {coverImage.uri ? (
          <RemoteImage
            {...coverImage}
            accessibilityRole="image"
            accessibilityLabel={format(t.profile.coverA11y, { name })}
            style={{ width: '100%', height: '100%' }}
          />
        ) : null}
      </View>
      {action ? (
        <View style={{ position: 'absolute', top: spacing.xs, right: spacing.xs }}>{action}</View>
      ) : null}
      <View
        style={{
          alignSelf: 'flex-start',
          marginTop: -(AVATAR_SIZE / 2 + AVATAR_RING),
          marginLeft: spacing.lg,
          borderWidth: AVATAR_RING,
          borderColor: colors.background,
          borderRadius: radii.pill,
          backgroundColor: colors.background,
        }}
      >
        <Avatar name={name} photo={photo} size="xl" />
      </View>
      <View style={{ gap: spacing.xs }}>
        <Text variant="heading">{title ?? name}</Text>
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
      {activeRecently ? (
        <Badge label={t.profile.activeRecently} tone="primary" icon="check" />
      ) : null}
    </View>
  );
}
