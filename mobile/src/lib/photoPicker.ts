import * as ImageManipulator from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';

import type { PickedPhoto } from '@/api/photoUpload';

export type PhotoSource = 'library' | 'camera';

/** Camera access was refused: show `t.photo.cameraDenied`. */
export class CameraPermissionError extends Error {
  constructor() {
    super('Camera permission denied');
    this.name = 'CameraPermissionError';
  }
}

/** Longest side of the uploaded image, in pixels (photos are shown small, whatever their use). */
export const MAX_PHOTO_SIDE = 1280;
const JPEG_QUALITY = 0.8;

export interface PickPhotoOptions {
  /**
   * Crop ratio offered while choosing: square by default (avatar, dog photo),
   * 16:9 for a cover. `null` skips the cropping step and keeps the
   * photo as it is.
   */
  aspect?: [number, number] | null;
}

/** Resizes and re-encodes a chosen asset as JPEG, ready for `photoForm`. */
async function toUpload(asset: ImagePicker.ImagePickerAsset): Promise<PickedPhoto> {
  const context = ImageManipulator.ImageManipulator.manipulate(asset.uri);
  const longest = Math.max(asset.width, asset.height);
  if (longest > MAX_PHOTO_SIDE) {
    context.resize(
      asset.width >= asset.height ? { width: MAX_PHOTO_SIDE } : { height: MAX_PHOTO_SIDE },
    );
  }
  const image = await context.renderAsync();
  const saved = await image.saveAsync({
    format: ImageManipulator.SaveFormat.JPEG,
    compress: JPEG_QUALITY,
  });
  return { uri: saved.uri, name: 'photo.jpg', type: 'image/jpeg' };
}

/**
 * Lets the person choose a photo from the library or take one, crops it (to a
 * square unless `options.aspect` says otherwise), then resizes and re-encodes
 * it as JPEG: well under the API's 5 MB limit, and HEIC from iPhones becomes a
 * format every client reads. Resolves `null` when the person cancels.
 */
export async function pickPhoto(
  source: PhotoSource,
  { aspect = [1, 1] }: PickPhotoOptions = {},
): Promise<PickedPhoto | null> {
  const options: ImagePicker.ImagePickerOptions = {
    mediaTypes: ['images'],
    allowsEditing: aspect !== null,
    ...(aspect ? { aspect } : {}),
    quality: 1,
  };
  let result: ImagePicker.ImagePickerResult;
  if (source === 'camera') {
    const permission = await ImagePicker.requestCameraPermissionsAsync();
    if (!permission.granted) throw new CameraPermissionError();
    result = await ImagePicker.launchCameraAsync(options);
  } else {
    result = await ImagePicker.launchImageLibraryAsync(options);
  }
  const asset = result.canceled ? undefined : result.assets[0];
  return asset ? toUpload(asset) : null;
}

/**
 * Lets the person choose several photos from the library at once, at most
 * `limit` (what is left of the draft quota, for instance). The photos are not
 * cropped: they keep their proportions. Never returns more than `limit`, even
 * where the system picker ignores `selectionLimit` (older Android). Resolves
 * `[]` when the person cancels, or without opening the picker when `limit` is
 * below 1.
 */
export async function pickPhotos(limit: number): Promise<PickedPhoto[]> {
  const count = Math.floor(limit);
  if (!(count >= 1)) return [];
  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images'],
    allowsMultipleSelection: true,
    selectionLimit: count,
    orderedSelection: true,
    quality: 1,
  });
  if (result.canceled) return [];
  return Promise.all(result.assets.slice(0, count).map(toUpload));
}
