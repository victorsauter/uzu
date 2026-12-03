import { useEffect, useState } from 'react';
import { Alert, AppState, View } from 'react-native';

import { errorMessage } from '@/api/errors';
import {
  coverSource,
  type AvatarPhotoFields,
  type CoverPhotoFields,
  type PhotoImage,
} from '@/api/photo';
import type { PickedPhoto } from '@/api/photoUpload';
import { openAppSettings } from '@/lib/linking';
import { CameraPermissionError, pickPhoto, type PhotoSource } from '@/lib/photoPicker';
import { t } from '@/strings';
import { useTheme } from '@/theme';

import { Avatar } from './Avatar';
import type { IconName } from './Icon';
import { Icon } from './Icon';
import { RemoteImage } from './RemoteImage';
import { Button } from './Button';
import { Text } from './Text';

/** Crop ratio offered for a cover photo. */
const COVER_ASPECT: [number, number] = [16, 9];

export interface PhotoPickerProps {
  /** Name of the person or dog (initials and accessibility label). */
  name: string;
  /**
   * Current photo from the API: the member or the dog (`photoUrl`, or `coverUrl` for the `cover`
   * variant, and the variants of each), shown at the size of the variant.
   */
  photo?: (AvatarPhotoFields & CoverPhotoFields) | null;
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
  /**
   * `avatar` (default): round picture, square crop. `cover`: wide 16:9 banner
   * and its own button labels, so both can be on one screen.
   */
  variant?: 'avatar' | 'cover';
}

/** Avatar (or cover) with « Photothèque » and « Appareil photo » buttons. Uploading is left to the form. */
export function PhotoPicker({
  name,
  photo,
  picked,
  onPick,
  onRemove,
  error,
  disabled,
  placeholderIcon,
  variant = 'avatar',
}: PhotoPickerProps) {
  const { colors, radii, spacing } = useTheme();
  const [pickError, setPickError] = useState<string | null>(null);
  const [cameraDenied, setCameraDenied] = useState(false);
  const [removing, setRemoving] = useState(false);
  const cover = variant === 'cover';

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
      const photo = await (cover ? pickPhoto(source, { aspect: COVER_ASPECT }) : pickPhoto(source));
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
    Alert.alert(
      cover ? t.photo.removeCoverConfirmTitle : t.photo.removeConfirmTitle,
      t.photo.removeConfirmMessage,
      [
        { text: t.common.cancel, style: 'cancel' },
        { text: t.photo.removeConfirm, style: 'destructive', onPress: () => void remove() },
      ],
    );
  }

  const message = pickError ?? error;
  const currentUrl = cover ? photo?.coverUrl : photo?.photoUrl;
  // A photo picked on the device is a local file: no variant, no preview.
  const coverImage: PhotoImage = picked
    ? { uri: picked.uri, placeholder: undefined }
    : coverSource(photo);
  return (
    <View style={{ alignItems: 'center', gap: spacing.md }}>
      {cover ? (
        <View
          style={{
            alignSelf: 'stretch',
            aspectRatio: COVER_ASPECT[0] / COVER_ASPECT[1],
            borderRadius: radii.md,
            overflow: 'hidden',
            backgroundColor: colors.surfaceMuted,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          {coverImage.uri ? (
            <RemoteImage
              {...coverImage}
              accessibilityRole="image"
              accessibilityLabel={name}
              style={{ width: '100%', height: '100%' }}
            />
          ) : (
            <Icon name={placeholderIcon ?? 'paw'} size={32} color="textMuted" />
          )}
        </View>
      ) : (
        <Avatar
          name={name}
          photo={picked ? { photoUrl: picked.uri } : photo}
          size={112}
          placeholderIcon={placeholderIcon}
        />
      )}
      <View style={{ gap: spacing.sm, alignSelf: 'stretch' }}>
        <Button
          label={cover ? t.photo.coverFromLibrary : t.photo.fromLibrary}
          variant="secondary"
          disabled={disabled || removing}
          onPress={() => choose('library')}
        />
        <Button
          label={cover ? t.photo.coverTakePhoto : t.photo.takePhoto}
          variant="secondary"
          disabled={disabled || removing}
          onPress={() => choose('camera')}
        />
        {onRemove && currentUrl ? (
          <Button
            label={cover ? t.photo.removeCover : t.photo.remove}
            variant="danger"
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
          variant="secondary"
          onPress={() => void openAppSettings()}
        />
      ) : null}
    </View>
  );
}
