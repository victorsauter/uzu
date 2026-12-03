import { useState } from 'react';
import { Pressable, View } from 'react-native';

import { photoUri } from '@/api/photo';
import { useDeleteSouvenirPhoto } from '@/api/souvenirs';
import type { Photo, Souvenir } from '@/api/types';
import { useSession } from '@/auth';
import { formatRelative } from '@/lib/dates';
import { useGuardedRouter } from '@/lib/navigation';
import { reportHref } from '@/lib/report';
import { format, plural, t } from '@/strings';
import { useTheme } from '@/theme';

import { Avatar } from './Avatar';
import { Badge } from './Badge';
import { Card } from './Card';
import { Chip } from './Chip';
import { Icon } from './Icon';
import { PawButton } from './PawButton';
import { PhotoGrid } from './PhotoGrid';
import { PhotoViewer } from './PhotoViewer';
import { PressableScale } from './PressableScale';
import { RemoteImage } from './RemoteImage';
import { Text } from './Text';

/** A single photo is shown large, in its own proportions kept within these bounds. */
const MIN_RATIO = 0.8;
const MAX_RATIO = 1.6;

export interface SouvenirCardProps {
  souvenir: Souvenir;
  /**
   * Opens the souvenir: the text and the comments count become buttons. Left out on the souvenir's
   * own screen, where the card is the detail (the author may then delete a photo from the viewer).
   */
  onOpen?: () => void;
}

/**
 * A souvenir: its author, how long ago and the linked walk, the photo (one large) or photos (a
 * small grid), the text, the tagged dogs (each opens its page), the audience when it is « Amis
 * seulement », and the footer with the paw and the comments count. A photo opens full screen,
 * where « Signaler » reports it (someone else's souvenir) and « Supprimer » deletes it (mine,
 * on the souvenir's own screen, except the last one).
 */
export function SouvenirCard({ souvenir, onOpen }: SouvenirCardProps) {
  const { spacing } = useTheme();
  const router = useGuardedRouter();
  const { user } = useSession();
  const deletePhoto = useDeleteSouvenirPhoto(souvenir.id);
  const { author, walk, dogs, photos } = souvenir;
  const mine = user?.id === author.id;
  const detail = onOpen === undefined;

  const photoActions = {
    onReport: mine
      ? undefined
      : (photo: Photo) => router.push(reportHref('photo', photo.id, author.displayName)),
    onDelete: mine && detail ? (photo: Photo) => deletePhoto.mutateAsync(photo.id) : undefined,
    canDelete: () => photos.length > 1,
  };

  return (
    <Card style={{ gap: spacing.md }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={format(t.souvenir.authorA11y, { name: author.displayName })}
          onPress={() => router.push({ pathname: '/users/[id]', params: { id: author.id } })}
        >
          <Avatar name={author.displayName} photoUrl={author.photoUrl} size={44} />
        </Pressable>
        <View style={{ flex: 1 }}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={format(t.souvenir.authorA11y, { name: author.displayName })}
            onPress={() => router.push({ pathname: '/users/[id]', params: { id: author.id } })}
          >
            <Text variant="subheading">{author.displayName}</Text>
          </Pressable>
          <Text variant="caption" color="textMuted">
            {souvenir.editedAt
              ? `${formatRelative(souvenir.createdAt)} · ${t.souvenir.editedMark}`
              : formatRelative(souvenir.createdAt)}
          </Text>
        </View>
      </View>

      {walk ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={format(t.souvenir.openWalkA11y, { title: walk.title })}
          onPress={() => router.push({ pathname: '/walks/[id]', params: { id: walk.id } })}
          style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.xs }}
        >
          <Icon name="pin" size={14} color="primary" />
          <Text variant="caption" color="primary" style={{ flexShrink: 1, fontWeight: '600' }}>
            {format(t.souvenir.onWalk, { title: walk.title })}
          </Text>
        </Pressable>
      ) : null}

      {souvenir.audience === 'Friends' ? (
        <Badge tone="info" icon="group" label={t.souvenir.friendsOnly} />
      ) : null}

      <SouvenirPhotos photos={photos} {...photoActions} />

      {souvenir.text ? (
        onOpen ? (
          <Pressable accessibilityRole="button" onPress={onOpen}>
            <Text>{souvenir.text}</Text>
          </Pressable>
        ) : (
          <Text selectable>{souvenir.text}</Text>
        )
      ) : null}

      {dogs.length > 0 ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
          {dogs.map((dog) => (
            <Chip
              key={dog.id}
              label={dog.name}
              onPress={() => router.push({ pathname: '/dogs/[id]', params: { id: dog.id } })}
            />
          ))}
        </View>
      ) : null}

      <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
        <PawButton souvenirId={souvenir.id} pawed={souvenir.pawedByMe} count={souvenir.pawCount} />
        <CommentsCount count={souvenir.commentCount} onPress={onOpen} />
      </View>
    </Card>
  );
}

function CommentsCount({ count, onPress }: { count: number; onPress?: () => void }) {
  const { spacing, minTouchSize } = useTheme();
  const label = plural(t.souvenir.commentCount, count);
  const content = (
    <>
      <Icon name="comment" size={20} color="textMuted" />
      <Text variant="label" color="textMuted">
        {String(count)}
      </Text>
    </>
  );
  const style = {
    minHeight: minTouchSize,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    paddingHorizontal: spacing.md,
  } as const;
  if (!onPress) {
    return (
      <View accessible accessibilityLabel={label} style={style}>
        {content}
      </View>
    );
  }
  return (
    <PressableScale
      accessibilityRole="button"
      accessibilityLabel={`${label}. ${t.souvenir.openComments}`}
      onPress={onPress}
      style={style}
    >
      {content}
    </PressableScale>
  );
}

interface SouvenirPhotosProps {
  photos: readonly Photo[];
  onReport?: (photo: Photo) => void;
  onDelete?: (photo: Photo) => void | Promise<unknown>;
  canDelete?: (photo: Photo) => boolean;
}

/** One photo large, two side by side, more in a grid of three columns; each opens the viewer. */
function SouvenirPhotos({ photos, ...actions }: SouvenirPhotosProps) {
  const { colors, radii } = useTheme();
  const [opened, setOpened] = useState(false);
  if (photos.length === 0) return null;
  if (photos.length > 1) {
    return <PhotoGrid photos={photos} columns={photos.length === 2 ? 2 : 3} {...actions} />;
  }
  const photo = photos[0]!;
  const ratio = Math.min(MAX_RATIO, Math.max(MIN_RATIO, photo.width / Math.max(1, photo.height)));
  return (
    <>
      <PressableScale
        accessibilityRole="button"
        accessibilityLabel={format(t.photo.openPhoto, { index: 1, total: 1 })}
        onPress={() => setOpened(true)}
        style={{
          aspectRatio: ratio,
          borderRadius: radii.md,
          overflow: 'hidden',
          backgroundColor: colors.surfaceMuted,
        }}
      >
        <RemoteImage
          uri={photoUri(photo.thumbnailUrl)}
          testID="photo-thumbnail"
          recyclingKey={photo.id}
          accessibilityIgnoresInvertColors
          // Decorative: the parent carries the accessible name.
          accessible={false}
          style={{ width: '100%', height: '100%' }}
        />
      </PressableScale>
      <PhotoViewer photos={photos} visible={opened} onClose={() => setOpened(false)} {...actions} />
    </>
  );
}
