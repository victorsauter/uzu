import { useRef, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, View } from 'react-native';

import { errorMessage } from '@/api/errors';
import { gridPhotoSource, type PhotoImage } from '@/api/photo';
import {
  ORGANIZATION_MAX_PHOTOS,
  useAddOrganizationPhoto,
  useRemoveOrganizationPhoto,
} from '@/api/organizations';
import type { PickedPhoto } from '@/api/photoUpload';
import { useDeleteDraftPhoto, useDraftPhotoCleanup, useUploadDraftPhoto } from '@/api/photos';
import type { Photo } from '@/api/types';
import { pickPhotos } from '@/lib/photoPicker';
import type { PhotoDraft } from '@/lib/souvenirs';
import { format, t } from '@/strings';
import { useTheme } from '@/theme';

import { Button } from './Button';
import { Icon } from './Icon';
import { RemoteImage } from './RemoteImage';
import { Text } from './Text';

const GRID_COLUMNS = 3;

/** What keeps the form from being sent while photos are on their way, in French; `null` when nothing does. */
export function photosBlocker(drafts: readonly PhotoDraft[], organizationExists: boolean) {
  if (drafts.some((draft) => draft.status === 'uploading')) return t.organization.photosWait;
  // On an existing page a failed photo is just not added; on a new one it would be lost.
  if (!organizationExists && drafts.some((draft) => draft.status === 'failed')) {
    return t.organization.photosFix;
  }
  return null;
}

/** The ids of the drafts uploaded so far, in the order they were chosen. */
export function uploadedDraftIds(drafts: readonly PhotoDraft[]): string[] {
  return drafts.flatMap((draft) =>
    draft.status === 'done' && draft.photo ? [draft.photo.id] : [],
  );
}

/**
 * The photos of a showcase page being edited. Each photo is uploaded as a draft as soon as it is
 * chosen (with its progress, « Réessayer » on failure). On an existing page (`organizationId`) a
 * draft is attached at once and becomes one of the page's photos; on a page being created it waits
 * in `drafts` for the form to attach it once the organisation exists.
 */
export function useOrganizationPhotoDrafts(organizationId: string | undefined, attached: number) {
  const upload = useUploadDraftPhoto();
  const deleteDraft = useDeleteDraftPhoto();
  const attach = useAddOrganizationPhoto();
  // The drafts still unattached when the form is left are deleted, so they do not count toward the cap.
  const cleanup = useDraftPhotoCleanup();
  const [drafts, setDrafts] = useState<PhotoDraft[]>([]);
  const [pickError, setPickError] = useState<string | null>(null);
  const nextId = useRef(0);
  // Photos removed while their upload was still under way: the draft they became is deleted when it arrives.
  const removed = useRef(new Set<string>());

  const patch = (localId: string, changes: Partial<PhotoDraft>) =>
    setDrafts((current) =>
      current.map((draft) => (draft.localId === localId ? { ...draft, ...changes } : draft)),
    );
  const drop = (localId: string) =>
    setDrafts((current) => current.filter((draft) => draft.localId !== localId));

  /** Uploads the draft (unless it already is), then attaches it when the page exists. */
  async function send(draft: PhotoDraft) {
    patch(draft.localId, { status: 'uploading', error: undefined });
    let photo = draft.photo;
    try {
      photo ??= await upload.mutateAsync(draft.picked);
      if (removed.current.has(draft.localId)) {
        deleteDraft.mutate(photo.id);
        return;
      }
      cleanup.track(photo.id);
      if (!organizationId) {
        patch(draft.localId, { status: 'done', photo });
        return;
      }
      patch(draft.localId, { photo });
      await attach.mutateAsync({ organizationId, photoId: photo.id });
      cleanup.forget(photo.id);
      // The page in the cache has the photo now: the draft gives way to it.
      drop(draft.localId);
    } catch (error) {
      if (!removed.current.has(draft.localId)) {
        patch(draft.localId, { status: 'failed', error: errorMessage(error) });
      }
    }
  }

  async function add() {
    setPickError(null);
    let picked: PickedPhoto[];
    try {
      picked = await pickPhotos(ORGANIZATION_MAX_PHOTOS - attached - drafts.length);
    } catch {
      setPickError(t.organization.photosPickFailed);
      return;
    }
    const added = picked.map<PhotoDraft>((photo) => ({
      localId: `draft-${nextId.current++}`,
      picked: photo,
      status: 'uploading',
    }));
    if (added.length === 0) return;
    setDrafts((current) => [...current, ...added].slice(0, ORGANIZATION_MAX_PHOTOS));
    // One after the other: the API processes one image at a time, and the order stays the chosen one.
    for (const draft of added) await send(draft);
  }

  function remove(draft: PhotoDraft) {
    if (draft.status === 'uploading') removed.current.add(draft.localId);
    // A draft that never made it to the page is deleted (a failed attachment leaves it behind).
    if (draft.photo) {
      deleteDraft.mutate(draft.photo.id);
      cleanup.forget(draft.photo.id);
    }
    drop(draft.localId);
  }

  return {
    drafts,
    pickError,
    add,
    remove,
    retry: send,
    /** The drafts are about to be attached by the form's submit: leaving the form must not delete them. */
    hold: cleanup.hold,
    release: cleanup.release,
    room: ORGANIZATION_MAX_PHOTOS - attached - drafts.length,
  };
}

export type OrganizationPhotoDrafts = ReturnType<typeof useOrganizationPhotoDrafts>;

export interface OrganizationPhotosProps {
  /** Photos already on the page (none for an organisation being created), in order. */
  photos: readonly Photo[];
  /** The page being edited; absent while it is being created. */
  organizationId?: string;
  state: OrganizationPhotoDrafts;
}

/** « Photos » of the form: the page's photos and the ones on their way, each removable, and the add button. */
export function OrganizationPhotos({ photos, organizationId, state }: OrganizationPhotosProps) {
  const { spacing } = useTheme();
  const removePhoto = useRemoveOrganizationPhoto();
  const [error, setError] = useState<string | null>(null);
  const { drafts, room } = state;
  const total = photos.length + drafts.length;
  const uploading = drafts.filter((draft) => draft.status === 'uploading').length;
  // Why the first failed photo did not go through (the limit, the rate limit…).
  const failure = drafts.find((draft) => draft.status === 'failed')?.error;

  function confirmRemove(photo: Photo) {
    if (!organizationId) return;
    setError(null);
    Alert.alert(t.photo.removeConfirmTitle, t.photo.removeConfirmMessage, [
      { text: t.common.cancel, style: 'cancel' },
      {
        text: t.photo.removeConfirm,
        style: 'destructive',
        onPress: () =>
          removePhoto.mutate(
            { organizationId, photoId: photo.id },
            { onError: (e) => setError(errorMessage(e)) },
          ),
      },
    ]);
  }

  const tiles: Tile[] = [
    ...photos.map<Tile>((photo) => ({
      key: photo.id,
      image: gridPhotoSource(photo),
      status: 'done',
      onRemove: () => confirmRemove(photo),
    })),
    ...drafts.map<Tile>((draft) => ({
      key: draft.localId,
      image: { uri: draft.picked.uri, placeholder: undefined },
      status: draft.status,
      onRemove: () => state.remove(draft),
      onRetry: () => void state.retry(draft),
    })),
  ];

  return (
    <View style={{ gap: spacing.sm }}>
      <Text variant="heading">{t.organization.photosTitle}</Text>
      <Text color="textMuted">
        {format(t.organization.photosHint, { max: ORGANIZATION_MAX_PHOTOS })}
        {organizationId ? '' : ` ${t.organization.photosCreateHint}`}
      </Text>
      {tiles.length > 0 ? <TileGrid tiles={tiles} /> : null}
      {uploading > 0 ? (
        <Text
          variant="caption"
          color="textMuted"
          accessibilityRole="progressbar"
          accessibilityLiveRegion="polite"
        >
          {format(t.organization.photosUploadingCount, {
            done: total - uploading,
            total,
          })}
        </Text>
      ) : null}
      {room > 0 ? (
        <Button
          label={total === 0 ? t.organization.photosAdd : t.organization.photosAddMore}
          variant="secondary"
          onPress={() => void state.add()}
        />
      ) : (
        <Text variant="caption" color="textMuted">
          {format(t.organization.photosFull, { max: ORGANIZATION_MAX_PHOTOS })}
        </Text>
      )}
      {state.pickError || error || failure ? (
        <Text variant="caption" color="danger" accessibilityLiveRegion="polite">
          {state.pickError ?? error ?? failure}
        </Text>
      ) : null}
    </View>
  );
}

interface Tile {
  key: string;
  /** What to draw: a variant of an attached photo, or the local file of a draft. */
  image: PhotoImage;
  status: PhotoDraft['status'];
  onRemove: () => void;
  onRetry?: () => void;
}

/** Small squares: upload in progress, failure with « Réessayer », and a button to remove each. */
function TileGrid({ tiles }: { tiles: readonly Tile[] }) {
  const { colors, radii, spacing } = useTheme();
  const gap = spacing.xs;
  return (
    <View
      accessibilityLabel={t.organization.photosTitle}
      style={{ flexDirection: 'row', flexWrap: 'wrap', marginHorizontal: -gap / 2 }}
    >
      {tiles.map((tile, index) => {
        const position = index + 1;
        return (
          <View key={tile.key} style={{ width: `${100 / GRID_COLUMNS}%`, padding: gap / 2 }}>
            <View
              accessible
              accessibilityLabel={format(t.organization.photoPreviewA11y, {
                index: position,
                total: tiles.length,
              })}
              style={{
                aspectRatio: 1,
                borderRadius: radii.sm,
                overflow: 'hidden',
                borderWidth: tile.status === 'failed' ? 2 : 0,
                borderColor: colors.danger,
                backgroundColor: colors.surfaceMuted,
              }}
            >
              <RemoteImage
                {...tile.image}
                testID="organization-photo-tile"
                recyclingKey={tile.key}
                accessibilityIgnoresInvertColors
                // Decorative: the parent carries the accessible name.
                accessible={false}
                style={{ width: '100%', height: '100%' }}
              />
              {tile.status === 'uploading' ? (
                <View
                  accessibilityLabel={t.organization.photoUploading}
                  style={{
                    ...fill,
                    alignItems: 'center',
                    justifyContent: 'center',
                    backgroundColor: colors.materialFallback,
                  }}
                >
                  <ActivityIndicator color={colors.primary} />
                </View>
              ) : null}
              {tile.status === 'failed' ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`${t.organization.photoFailed} ${t.organization.photoRetry}`}
                  onPress={tile.onRetry}
                  style={{
                    ...fill,
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: spacing.xs,
                    padding: spacing.xs,
                    backgroundColor: colors.dangerSoft,
                  }}
                >
                  <Icon name="refresh" size={20} color="danger" />
                  <Text variant="caption" color="danger" align="center">
                    {t.organization.photoRetry}
                  </Text>
                </Pressable>
              ) : null}
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={format(t.organization.photoRemoveA11y, { index: position })}
              hitSlop={8}
              onPress={tile.onRemove}
              style={{
                position: 'absolute',
                top: gap / 2 + 4,
                right: gap / 2 + 4,
                width: 28,
                height: 28,
                borderRadius: 14,
                alignItems: 'center',
                justifyContent: 'center',
                backgroundColor: colors.surface,
                borderWidth: 1,
                borderColor: colors.border,
              }}
            >
              <Icon name="close" size={14} color="text" />
            </Pressable>
          </View>
        );
      })}
    </View>
  );
}

const fill = { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 } as const;
