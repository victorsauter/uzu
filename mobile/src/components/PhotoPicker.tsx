import { useEffect, useState } from 'react';
import { ActivityIndicator, AppState, Image, Pressable, StyleSheet, View } from 'react-native';

import { errorMessage } from '@/api/errors';
import type { AvatarPhotoFields } from '@/api/photo';
import type { PickedPhoto } from '@/api/photoUpload';
import { confirmDestructive } from '@/lib/confirm';
import { openAppSettings } from '@/lib/linking';
import { CameraPermissionError, pickPhoto, type PhotoSource } from '@/lib/photoPicker';
import { t } from '@/strings';
import { useTheme } from '@/theme';

import { Avatar } from './Avatar';
import { Button } from './Button';
import { Icon, type IconName } from './Icon';
import { IconButton } from './IconButton';
import { Text } from './Text';

/** The avatar of a person or a dog: the current photo, « Photothèque » and « Appareil photo ». */
export interface AvatarPhotoPickerProps {
  variant?: 'avatar';
  /** Name of the person or dog (initials and accessibility label). */
  name: string;
  /** Current photo from the API: the member or the dog (`photoUrl` and its variants). */
  photo?: AvatarPhotoFields | null;
  /** Photo chosen in this form, not uploaded yet: shown instead of the current one. */
  picked: PickedPhoto | null;
  onPick: (photo: PickedPhoto) => void;
  /**
   * Deletes the current photo on the server. When given, a « Supprimer la photo »
   * button shows while the photo is set, and asks for a confirmation first. A
   * rejection is shown under the buttons (French message of the `ApiError`).
   */
  onRemove?: () => Promise<unknown>;
  /** Error from the upload (French), shown under the buttons. */
  error?: string;
  disabled?: boolean;
  /** Shown in the avatar while `name` is empty. */
  placeholderIcon?: IconName;
}

/** One photo of a gallery being composed: its local file and where its upload stands. */
export interface GalleryPhotoTile {
  key: string;
  /** The local file, drawn while (and after) it is sent. */
  uri: string;
  status: 'uploading' | 'done' | 'failed';
  onRemove: () => void;
  /** Sends a failed photo again. */
  onRetry?: () => void;
}

/** Words of the gallery, so that each screen keeps its own French (the picker holds none). */
export interface GalleryPhotoLabels {
  /** Accessibility label of the grid. */
  group: string;
  add: string;
  addMore: string;
  /** Said instead of the add button once the maximum is reached. */
  full: string;
  /** « Envoi des photos : 1 sur 3 », shown while a photo is on its way. */
  uploadingCount: (done: number, total: number) => string;
  uploading: string;
  failed: string;
  retry: string;
  remove: (index: number) => string;
  preview: (index: number, total: number) => string;
}

/** Up to `max` photos, as a grid of squares with « Ajouter des photos » under it (a souvenir). */
export interface GalleryPhotoPickerProps {
  variant: 'gallery';
  tiles: readonly GalleryPhotoTile[];
  max: number;
  /** Opens the system picker. The screen uploads, and owns the tiles. */
  onAdd: () => void;
  labels: GalleryPhotoLabels;
  /** Error of the picker or of an upload (French), under the grid. */
  error?: string | null;
}

/**
 * Picks photos (charter 5.2). `avatar` (default): one round photo of a person or a dog, with the
 * library and camera buttons. `gallery`: a grid of up to `max` photos. There is no cover variant:
 * a profile and a walk have no cover photo. Uploading is left to the form.
 */
export function PhotoPicker(props: PhotoPickerProps) {
  return props.variant === 'gallery' ? (
    <GalleryPhotoPicker {...props} />
  ) : (
    <AvatarPhotoPicker {...props} />
  );
}

export type PhotoPickerProps = AvatarPhotoPickerProps | GalleryPhotoPickerProps;

const GALLERY_COLUMNS = 3;

function GalleryPhotoPicker({ tiles, max, onAdd, labels, error }: GalleryPhotoPickerProps) {
  const { colors, radii, spacing, borderWidths } = useTheme();
  const gap = spacing.xs;
  const uploading = tiles.some((tile) => tile.status === 'uploading');
  const done = tiles.filter((tile) => tile.status === 'done').length;
  return (
    <View style={{ gap: spacing.sm }}>
      {tiles.length > 0 ? (
        <View
          accessibilityLabel={labels.group}
          style={{ flexDirection: 'row', flexWrap: 'wrap', marginHorizontal: -gap / 2 }}
        >
          {tiles.map((tile, index) => (
            <View key={tile.key} style={{ width: `${100 / GALLERY_COLUMNS}%`, padding: gap / 2 }}>
              <View
                accessible
                accessibilityLabel={labels.preview(index + 1, tiles.length)}
                style={{
                  aspectRatio: 1,
                  borderRadius: radii.md,
                  overflow: 'hidden',
                  borderWidth: tile.status === 'failed' ? borderWidths.control : 0,
                  borderColor: colors.danger,
                  backgroundColor: colors.surfaceMuted,
                }}
              >
                <Image
                  source={{ uri: tile.uri }}
                  resizeMode="cover"
                  accessibilityIgnoresInvertColors
                  // Decorative: the parent carries the accessible name.
                  accessible={false}
                  style={StyleSheet.absoluteFill}
                />
                {tile.status === 'uploading' ? (
                  <View
                    accessibilityLabel={labels.uploading}
                    style={[
                      StyleSheet.absoluteFill,
                      {
                        alignItems: 'center',
                        justifyContent: 'center',
                        backgroundColor: colors.materialFallback,
                      },
                    ]}
                  >
                    <ActivityIndicator color={colors.primary} />
                  </View>
                ) : null}
                {tile.status === 'failed' ? (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`${labels.failed} ${labels.retry}`}
                    onPress={tile.onRetry}
                    style={[
                      StyleSheet.absoluteFill,
                      {
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: spacing.xs,
                        padding: spacing.xs,
                        backgroundColor: colors.dangerSoft,
                      },
                    ]}
                  >
                    <Icon name="refresh" size="md" color="danger" />
                    <Text variant="caption" color="danger" align="center">
                      {labels.retry}
                    </Text>
                  </Pressable>
                ) : null}
              </View>
              <View style={{ position: 'absolute', top: gap / 2, right: gap / 2 }}>
                <IconButton
                  icon="close"
                  variant="compact"
                  accessibilityLabel={labels.remove(index + 1)}
                  onPress={tile.onRemove}
                />
              </View>
            </View>
          ))}
        </View>
      ) : null}
      {uploading ? (
        <Text
          variant="caption"
          color="textMuted"
          accessibilityRole="progressbar"
          accessibilityLiveRegion="polite"
        >
          {labels.uploadingCount(done, tiles.length)}
        </Text>
      ) : null}
      {max - tiles.length > 0 ? (
        <Button
          label={tiles.length === 0 ? labels.add : labels.addMore}
          variant="tonal"
          onPress={onAdd}
        />
      ) : (
        <Text variant="caption" color="textMuted">
          {labels.full}
        </Text>
      )}
      {error ? (
        <Text variant="caption" color="danger" accessibilityLiveRegion="polite">
          {error}
        </Text>
      ) : null}
    </View>
  );
}

/** Avatar with « Photothèque » and « Appareil photo » buttons. */
function AvatarPhotoPicker({
  name,
  photo,
  picked,
  onPick,
  onRemove,
  error,
  disabled,
  placeholderIcon,
}: AvatarPhotoPickerProps) {
  const { spacing } = useTheme();
  const [pickError, setPickError] = useState<string | null>(null);
  const [cameraDenied, setCameraDenied] = useState(false);
  const [removing, setRemoving] = useState(false);

  // Back from the system settings, where the camera may have been allowed: the
  // refusal no longer holds until the camera is tried again.
  useEffect(() => {
    if (!cameraDenied) return;
    const subscription = AppState.addEventListener('change', (state) => {
      if (state !== 'active') return;
      setCameraDenied(false);
      setPickError(null);
    });
    return () => subscription.remove();
  }, [cameraDenied]);

  async function choose(source: PhotoSource) {
    setPickError(null);
    setCameraDenied(false);
    try {
      const photo = await pickPhoto(source);
      if (photo) onPick(photo);
    } catch (e) {
      const denied = e instanceof CameraPermissionError;
      setCameraDenied(denied);
      setPickError(denied ? t.photo.cameraDenied : t.photo.pickFailed);
    }
  }

  async function remove() {
    setPickError(null);
    setRemoving(true);
    try {
      await onRemove?.();
    } catch (e) {
      setPickError(errorMessage(e));
    } finally {
      setRemoving(false);
    }
  }

  function confirmRemove() {
    confirmDestructive({
      title: t.photo.removeConfirmTitle,
      message: t.photo.removeConfirmMessage,
      confirmLabel: t.photo.removeConfirm,
      onConfirm: () => void remove(),
    });
  }

  const message = pickError ?? error;
  const currentUrl = photo?.photoUrl;
  return (
    <View style={{ alignItems: 'center', gap: spacing.md }}>
      <Avatar
        name={name}
        photo={picked ? { photoUrl: picked.uri } : photo}
        size="xl"
        placeholderIcon={placeholderIcon}
      />
      <View style={{ gap: spacing.sm, alignSelf: 'stretch' }}>
        <Button
          label={t.photo.fromLibrary}
          variant="tonal"
          disabled={disabled || removing}
          onPress={() => choose('library')}
        />
        <Button
          label={t.photo.takePhoto}
          variant="tonal"
          disabled={disabled || removing}
          onPress={() => choose('camera')}
        />
        {onRemove && currentUrl ? (
          <Button
            label={t.photo.remove}
            variant="dangerSoft"
            loading={removing}
            disabled={disabled}
            onPress={confirmRemove}
          />
        ) : null}
      </View>
      {message ? (
        <Text variant="caption" color="danger" align="center" accessibilityLiveRegion="polite">
          {message}
        </Text>
      ) : null}
      {cameraDenied ? (
        <Button
          label={t.common.openSettings}
          variant="tonal"
          onPress={() => void openAppSettings()}
        />
      ) : null}
    </View>
  );
}
