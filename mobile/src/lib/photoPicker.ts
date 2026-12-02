import * as ImageManipulator from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import { Platform } from 'react-native';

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
   * Crop ratio asked for: square by default (avatar, dog photo), 16:9 for a
   * cover. `null` skips the cropping step and keeps the photo as it is.
   * Android's system editor honours the ratio; on iOS its crop frame is always
   * square, so for any other ratio the photo is taken as picked and cropped
   * here, around its centre.
   */
  aspect?: [number, number] | null;
}

/** A crop rectangle, in pixels of the source image. */
export interface CropRect {
  originX: number;
  originY: number;
  width: number;
  height: number;
}

/**
 * The largest rectangle of ratio `ratio` (width over height) centred in an image of
 * `width` x `height`: the sides are cut, never stretched. An image already at that ratio
 * is kept whole.
 */
export function centeredCrop(width: number, height: number, ratio: number): CropRect {
  if (width / height > ratio) {
    const cropWidth = Math.min(width, Math.round(height * ratio));
    return {
      originX: Math.floor((width - cropWidth) / 2),
      originY: 0,
      width: cropWidth,
      height,
    };
  }
  const cropHeight = Math.min(height, Math.round(width / ratio));
  return {
    originX: 0,
    originY: Math.floor((height - cropHeight) / 2),
    width,
    height: cropHeight,
  };
}

/** Resizes and re-encodes a chosen asset as JPEG, ready for `photoForm`; cropped first when `cropRatio` is given. */
async function toUpload(
  asset: ImagePicker.ImagePickerAsset,
  cropRatio?: number,
): Promise<PickedPhoto> {
  const context = ImageManipulator.ImageManipulator.manipulate(asset.uri);
  let { width, height } = asset;
  if (cropRatio && width > 0 && height > 0) {
    const rect = centeredCrop(width, height, cropRatio);
    context.crop(rect);
    ({ width, height } = rect);
  }
  const longest = Math.max(width, height);
  if (longest > MAX_PHOTO_SIDE) {
    context.resize(width >= height ? { width: MAX_PHOTO_SIDE } : { height: MAX_PHOTO_SIDE });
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
 * square unless `options.aspect` says otherwise: by the system editor, or on iOS
 * for a ratio other than square, by this function), then resizes and re-encodes
 * it as JPEG: well under the API's 5 MB limit, and HEIC from iPhones becomes a
 * format every client reads. Resolves `null` when the person cancels.
 */
export async function pickPhoto(
  source: PhotoSource,
  { aspect = [1, 1] }: PickPhotoOptions = {},
): Promise<PickedPhoto | null> {
  // The `aspect` option only applies on Android: on iOS the editor's frame is always square.
  const cropHere = Platform.OS === 'ios' && aspect !== null && aspect[0] !== aspect[1];
  const options: ImagePicker.ImagePickerOptions = {
    mediaTypes: ['images'],
    allowsEditing: aspect !== null && !cropHere,
    ...(aspect && !cropHere ? { aspect } : {}),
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
  return asset ? toUpload(asset, cropHere && aspect ? aspect[0] / aspect[1] : undefined) : null;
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
