import { useState } from 'react';
import { Alert, Pressable, View } from 'react-native';

import { cardPhotoSource } from '@/api/photo';
import { useDeleteSouvenir, useDeleteSouvenirPhoto } from '@/api/souvenirs';
import type { Photo, Souvenir } from '@/api/types';
import { useSession } from '@/auth';
import { formatRelative } from '@/lib/dates';
import { useGuardedRouter } from '@/lib/navigation';
import { reportHref } from '@/lib/report';
import { currentTouchTarget, hitSlopFor } from '@/lib/touchTarget';
import { format, plural, t } from '@/strings';
import { useTheme } from '@/theme';

import { ActionMenu, type ActionMenuAction } from './ActionMenu';
import { Avatar } from './Avatar';
import { Badge } from './Badge';
import { Card } from './Card';
import { ChipFace } from './Chip';
import { GlyphSvg, Icon } from './Icon';
import { PawButton, usePaw, type PawState } from './PawButton';
import { PhotoGrid } from './PhotoGrid';
import { PhotoViewer } from './PhotoViewer';
import { PhotoTarget } from './PhotoTarget';
import { PressableScale } from './PressableScale';
import { RemoteImage } from './RemoteImage';
import { Text } from './Text';

/** A single photo is shown large, in its own proportions kept within these bounds. */
const MIN_RATIO = 0.8;
const MAX_RATIO = 1.6;

export interface SouvenirCardProps {
  souvenir: Souvenir;
  /**
   * Opens the souvenir: the whole card becomes the target (what is not a control of its own opens
   * it), and the text and the comments count are buttons for a screen reader. Left out on the
   * souvenir's own screen, where the card is the detail (the author may then delete a photo from
   * the viewer).
   */
  onOpen?: () => void;
}

/**
 * A souvenir, the post card of the feed (charter 4.6 `media`, 6.1; mock-up M-Fil): a header of 68
 * with its author, how long ago and, when the card opens the souvenir, the « … » menu; the linked
 * walk and the audience when there are some; the photos edge to edge across the card (one large, a
 * pair 180 high, or a grid; a double tap on one gives a paw), then the text and one row of
 * reactions: the paw, the comments count and, pushed to the right, the tagged dogs (each opens its
 * page). A photo opens full screen, where « Signaler » reports it (someone else's souvenir) and
 * « Supprimer » deletes it (mine, on the souvenir's own screen, except the last one).
 *
 * The « … » menu offers what the souvenir's own screen offers in its menu: « Modifier le souvenir »
 * (opens the souvenir in edit mode) and « Supprimer le souvenir » on mine, « Signaler » on someone
 * else's. The souvenir's own screen (no `onOpen`) draws its menu above the card, so the card has none.
 */
export function SouvenirCard({ souvenir, onOpen }: SouvenirCardProps) {
  const { spacing, radii, postCard, typography } = useTheme();
  const router = useGuardedRouter();
  const { user } = useSession();
  const deletePhoto = useDeleteSouvenirPhoto(souvenir.id);
  const { author, walk, dogs, photos } = souvenir;
  const mine = user?.id === author.id;
  const detail = onOpen === undefined;
  const paw = usePaw(souvenir.id, souvenir.pawedByMe, souvenir.pawCount);
  const openAuthor = () => router.push({ pathname: '/users/[id]', params: { id: author.id } });

  const photoActions = {
    onReport: mine
      ? undefined
      : (photo: Photo) => router.push(reportHref('photo', photo.id, author.displayName)),
    onDelete: mine && detail ? (photo: Photo) => deletePhoto.mutateAsync(photo.id) : undefined,
    canDelete: () => photos.length > 1,
  };
  const showsLinks = walk !== null || souvenir.audience === 'Friends';

  return (
    // The whole card opens the souvenir, but it is not one grouped button: the author, the walk,
    // the dogs and the paw must stay reachable by a screen reader (`accessible={false}`), which
    // opens the souvenir through the text or the comments count.
    <Card variant="media" onPress={onOpen} accessible={false} testID="souvenir-card">
      <View
        testID="souvenir-header"
        style={{
          minHeight: postCard.headerHeight,
          flexDirection: 'row',
          alignItems: 'center',
          gap: spacing.md,
          paddingLeft: spacing.lg,
          paddingRight: detail ? spacing.lg : postCard.headerPaddingRight,
        }}
      >
        {/* The name beside it is the one link to the profile: a screen reader skips the avatar. */}
        <PressableScale
          testID="souvenir-avatar"
          onPress={openAuthor}
          accessible={false}
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          hitSlop={hitSlopFor(postCard.avatar)}
          style={{ borderRadius: radii.pill }}
        >
          <Avatar name={author.displayName} photo={author} size="post" decorative />
        </PressableScale>
        <View style={{ flex: 1 }}>
          <PressableScale
            accessibilityRole="button"
            accessibilityLabel={format(t.souvenir.authorA11y, { name: author.displayName })}
            onPress={openAuthor}
            hitSlop={hitSlopFor(typography.bodyStrong.lineHeight)}
          >
            <Text variant="bodyStrong">{author.displayName}</Text>
          </PressableScale>
          <Text variant="caption" color="textMuted">
            {souvenir.editedAt
              ? `${formatRelative(souvenir.createdAt)} · ${t.souvenir.editedMark}`
              : formatRelative(souvenir.createdAt)}
          </Text>
        </View>
        {detail ? null : <PostMenu souvenir={souvenir} mine={mine} />}
      </View>

      {showsLinks ? (
        <View style={{ paddingHorizontal: spacing.lg, paddingBottom: spacing.md, gap: spacing.sm }}>
          {walk ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={format(t.souvenir.openWalkA11y, { title: walk.title })}
              onPress={() => router.push({ pathname: '/walks/[id]', params: { id: walk.id } })}
              style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.xs }}
            >
              <Icon name="pin" size="sm" color="primary" />
              <Text variant="captionStrong" color="primary" style={{ flexShrink: 1 }}>
                {format(t.souvenir.onWalk, { title: walk.title })}
              </Text>
            </Pressable>
          ) : null}

          {souvenir.audience === 'Friends' ? (
            <Badge tone="info" icon="group" label={t.souvenir.friendsOnly} />
          ) : null}
        </View>
      ) : null}

      <SouvenirPhotos photos={photos} paw={paw} {...photoActions} />

      <View style={{ padding: spacing.lg, gap: spacing.md }}>
        {souvenir.text ? (
          onOpen ? (
            <Pressable accessibilityRole="button" onPress={onOpen}>
              <Text>{souvenir.text}</Text>
            </Pressable>
          ) : (
            <Text selectable>{souvenir.text}</Text>
          )
        ) : null}

        <View
          testID="souvenir-reactions"
          style={{ flexDirection: 'row', alignItems: 'center', gap: postCard.reactionsGap }}
        >
          <PawButton paw={paw} />
          <CommentsCount count={souvenir.commentCount} onPress={onOpen} />
          {dogs.length > 0 ? (
            // Pushed to the right of the row; several dogs wrap, still at the right.
            <View
              testID="souvenir-dogs"
              style={{
                flex: 1,
                flexDirection: 'row',
                flexWrap: 'wrap',
                justifyContent: 'flex-end',
                gap: spacing.sm,
              }}
            >
              {dogs.map((dog) => (
                <DogTag key={dog.id} dog={dog} />
              ))}
            </View>
          ) : null}
        </View>
        {paw.error ? (
          <Text variant="caption" color="danger" accessibilityLiveRegion="polite">
            {paw.error}
          </Text>
        ) : null}
      </View>
    </Card>
  );
}

/**
 * The « … » of a post header: the actions the souvenir's own screen already offers in its menu
 * (« Modifier le souvenir » and « Supprimer le souvenir » on mine, « Signaler » on someone else's).
 * « Modifier » opens the souvenir in edit mode (`edit=1`), since the form lives there; « Supprimer »
 * asks to confirm, then deletes it, and the feed is read again.
 */
function PostMenu({ souvenir, mine }: { souvenir: Souvenir; mine: boolean }) {
  const router = useGuardedRouter();
  const remove = useDeleteSouvenir(souvenir.id);
  const actions: ActionMenuAction[] = mine
    ? [
        { id: 'edit', label: t.souvenir.edit },
        { id: 'delete', label: t.souvenir.delete, destructive: true },
      ]
    : [{ id: 'report', label: t.souvenir.report }];

  function confirmDelete() {
    Alert.alert(t.souvenir.deleteConfirmTitle, t.souvenir.deleteConfirmMessage, [
      { text: t.common.cancel, style: 'cancel' },
      {
        text: t.common.delete,
        style: 'destructive',
        onPress: () =>
          remove.mutate(undefined, { onError: () => Alert.alert(t.souvenir.deleteFailed) }),
      },
    ]);
  }

  function onAction(action: string) {
    if (action === 'edit')
      router.push({ pathname: '/souvenirs/[id]', params: { id: souvenir.id, edit: '1' } });
    else if (action === 'delete') confirmDelete();
    else if (action === 'report')
      router.push(reportHref('souvenir', souvenir.id, souvenir.author.displayName));
  }

  return (
    <ActionMenu
      testID="souvenir-card-menu"
      variant="plain"
      label={format(t.souvenir.actionsA11y, { name: souvenir.author.displayName })}
      actions={actions}
      onAction={onAction}
    />
  );
}

/**
 * A tagged dog: the dog tag of the post card (32 high, thumbnail 24, `surfaceMuted`, mock-up M-Fil).
 * The mock-up draws it as a link; it opens the dog's page, with a target brought up to `touchTarget`.
 */
function DogTag({ dog }: { dog: Souvenir['dogs'][number] }) {
  const router = useGuardedRouter();
  const { postCard } = useTheme();
  return (
    <PressableScale
      accessibilityRole="button"
      accessibilityLabel={dog.name}
      onPress={() => router.push({ pathname: '/dogs/[id]', params: { id: dog.id } })}
      hitSlop={hitSlopFor(postCard.tag.height)}
    >
      <ChipFace
        kind="dog"
        label={dog.name}
        leading={<Avatar name={dog.name} photo={dog} size="postTag" kind="dog" />}
      />
    </PressableScale>
  );
}

function CommentsCount({ count, onPress }: { count: number; onPress?: () => void }) {
  const { postCard } = useTheme();
  const label = plural(t.souvenir.commentCount, count);
  const content = (
    <>
      <GlyphSvg name="tabInbox" side={postCard.glyph} color="text" />
      <Text variant="label">{String(count)}</Text>
    </>
  );
  const style = {
    minHeight: currentTouchTarget(),
    flexDirection: 'row',
    alignItems: 'center',
    gap: postCard.reactionGap,
    paddingHorizontal: postCard.reactionPadding,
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
  /** The souvenir's paw: a double tap on a photo gives it (charter 4.22). */
  paw: PawState;
  onReport?: (photo: Photo) => void;
  onDelete?: (photo: Photo) => void | Promise<unknown>;
  canDelete?: (photo: Photo) => boolean;
}

/**
 * One photo large, two side by side, more in a grid of three columns, all edge to edge across the
 * card; each opens the viewer.
 */
function SouvenirPhotos({ photos, paw, ...actions }: SouvenirPhotosProps) {
  const { colors, postCard } = useTheme();
  const [opened, setOpened] = useState(false);
  if (photos.length === 0) return null;
  if (photos.length > 1) {
    return (
      <PhotoGrid
        photos={photos}
        columns={photos.length === 2 ? 2 : 3}
        flush
        // A pair is 180 high, 2 apart (mock-up M-Fil); more photos stay a grid of squares.
        {...(photos.length === 2
          ? { cellHeight: postCard.photoHeight, gap: postCard.photoGap }
          : null)}
        onDoubleTap={paw.give}
        {...actions}
      />
    );
  }
  const photo = photos[0]!;
  const ratio = Math.min(MAX_RATIO, Math.max(MIN_RATIO, photo.width / Math.max(1, photo.height)));
  return (
    <>
      <PhotoTarget
        accessibilityLabel={format(t.photo.openPhoto, { index: 1, total: 1 })}
        onOpen={() => setOpened(true)}
        onDoubleTap={paw.give}
        style={{
          aspectRatio: ratio,
          overflow: 'hidden',
          backgroundColor: colors.surfaceMuted,
        }}
      >
        <RemoteImage
          {...cardPhotoSource(photo)}
          testID="photo-thumbnail"
          recyclingKey={photo.id}
          accessibilityIgnoresInvertColors
          // Decorative: the parent carries the accessible name.
          accessible={false}
          style={{ width: '100%', height: '100%' }}
        />
      </PhotoTarget>
      <PhotoViewer photos={photos} visible={opened} onClose={() => setOpened(false)} {...actions} />
    </>
  );
}
