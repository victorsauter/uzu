import { useEffect, useState } from 'react';
import { Alert, AppState, View } from 'react-native';

import { errorMessage } from '@/api/errors';
import type { AvatarPhotoFields } from '@/api/photo';
import type { PickedPhoto } from '@/api/photoUpload';
import { openAppSettings } from '@/lib/linking';
import { CameraPermissionError, pickPhoto, type PhotoSource } from '@/lib/photoPicker';
import { t } from '@/strings';
import { useTheme } from '@/theme';

import { Avatar } from './Avatar';
import type { IconName } from './Icon';
import { Button } from './Button';
import { Text } from './Text';

export interface PhotoPickerProps {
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

/** Avatar with « Photothèque » and « Appareil photo » buttons. Uploading is left to the form. */
export function PhotoPicker({
  name,
  photo,
  picked,
  onPick,
  onRemove,
  error,
  disabled,
  placeholderIcon,
}: PhotoPickerProps) {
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
    Alert.alert(t.photo.removeConfirmTitle, t.photo.removeConfirmMessage, [
      { text: t.common.cancel, style: 'cancel' },
      { text: t.photo.removeConfirm, style: 'destructive', onPress: () => void remove() },
    ]);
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
          variant="tonal"
          onPress={() => void openAppSettings()}
        />
      ) : null}
    </View>
  );
}
