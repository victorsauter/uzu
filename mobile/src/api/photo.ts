import { Image } from 'expo-image';

import { config } from '@/lib/config';

/**
 * Turns a `photoUrl` from the API (relative path such as `/photos/abc.jpg`)
 * into an absolute URI for `RemoteImage`. Returns `undefined` when there is no photo.
 */
export function photoUri(
  photoUrl: string | null | undefined,
  apiUrl: string = config.apiUrl,
): string | undefined {
  if (!photoUrl) return undefined;
  // Absolute or local URIs (a photo just picked on the device) are used as they are.
  if (/^(https?|file|content|data|blob):/i.test(photoUrl)) return photoUrl;
  return `${apiUrl}${photoUrl.startsWith('/') ? '' : '/'}${photoUrl}`;
}

/** What `RemoteImage` needs to draw a photo: where to download it and what to show meanwhile. */
export interface PhotoImage {
  /** Absolute URI of the variant to request; `undefined` when there is no photo. */
  uri: string | undefined;
  /** A ThumbHash preview, or `undefined` when the API sent none (older photo, older API). */
  placeholder: { thumbhash: string } | undefined;
}

/** What the API tells about the photo of a member, a dog, an organisation or a place. */
export interface AvatarPhotoFields {
  photoUrl?: string | null;
  /** WebP fitting a 256 px box. */
  photoThumbnailUrl?: string | null;
  photoPlaceholder?: string | null;
}

/** What the API tells about the cover of a member. */
export interface CoverPhotoFields {
  coverUrl?: string | null;
  /** WebP fitting 828 × 466. */
  coverThumbnailUrl?: string | null;
  coverPlaceholder?: string | null;
}

/** What the API tells about a `Photo` (souvenir, organisation, report). */
export interface GalleryPhotoFields {
  /** The original. */
  url?: string | null;
  /** WebP fitting a 640 px box. */
  thumbnailUrl?: string | null;
  /** WebP fitting a 384 px box. */
  smallThumbnailUrl?: string | null;
  placeholder?: string | null;
}

/**
 * Every new field of the API can be `null` (a photo whose variants are not generated yet) or
 * absent (an API that is not updated): both mean « fall back to what was used before », and
 * `''` is treated the same way.
 */
function source(
  variant: string | null | undefined,
  original: string | null | undefined,
  hash: string | null | undefined,
): PhotoImage {
  return {
    uri: photoUri(variant || original),
    placeholder: hash ? { thumbhash: hash } : undefined,
  };
}

/**
 * Avatars and dog photos (never drawn larger than 112 pt): the 256 px variant, else the original.
 * `entity` can be `null`/`undefined` (no photo).
 */
export function avatarSource(entity: AvatarPhotoFields | null | undefined): PhotoImage {
  return source(entity?.photoThumbnailUrl, entity?.photoUrl, entity?.photoPlaceholder);
}

/** Covers (full width of the screen): the 828 × 466 variant, else the original. */
export function coverSource(entity: CoverPhotoFields | null | undefined): PhotoImage {
  return source(entity?.coverThumbnailUrl, entity?.coverUrl, entity?.coverPlaceholder);
}

/** Grids of 2 or 3 columns: the 384 px variant, else the 640 px thumbnail. */
export function gridPhotoSource(photo: GalleryPhotoFields | null | undefined): PhotoImage {
  return source(photo?.smallThumbnailUrl || photo?.thumbnailUrl, undefined, photo?.placeholder);
}

/** Full-width cards: the 640 px thumbnail. */
export function cardPhotoSource(photo: GalleryPhotoFields | null | undefined): PhotoImage {
  return source(photo?.thumbnailUrl, undefined, photo?.placeholder);
}

/** The viewer: the original, with the blurred preview until it is there. */
export function fullPhotoSource(photo: GalleryPhotoFields | null | undefined): PhotoImage {
  return source(photo?.url, undefined, photo?.placeholder);
}

/** Most photos handed to one `prefetchPhotos` call: what the first screen shows, not the whole page. */
export const PREFETCH_PHOTO_LIMIT = 30;
/** Bound of the memory of what was already prefetched (the names are random, so it only grows). */
const REMEMBERED_LIMIT = 500;
const prefetched = new Set<string>();

/** Forgets what was prefetched (tests, and a cleared image cache in development). */
export function forgetPrefetchedPhotos(): void {
  prefetched.clear();
}

/**
 * Starts downloading photos into the image cache (`memory-disk`, the policy of `RemoteImage`) so
 * that they are there when a screen draws them. Takes `photoUrl`s of the API or absolute URIs (the variant a component will request: ask the
 * helpers above for it, never the original);
 * missing values and local files are skipped, a photo already prefetched is skipped (a feed that
 * refreshes every minute must not ask the native side again), and a call handles at most `limit`
 * photos (the rest is picked up by a later call). It never waits and never throws: a failure only
 * means the photo is downloaded when it is drawn, as it would have been anyway.
 */
export function prefetchPhotos(
  urls: Iterable<string | null | undefined>,
  limit: number = PREFETCH_PHOTO_LIMIT,
): void {
  const batch: string[] = [];
  for (const url of urls) {
    const uri = photoUri(url);
    if (!uri || !/^https?:/i.test(uri) || prefetched.has(uri) || batch.includes(uri)) continue;
    batch.push(uri);
    if (batch.length >= limit) break;
  }
  if (batch.length === 0) return;
  if (prefetched.size + batch.length > REMEMBERED_LIMIT) prefetched.clear();
  for (const uri of batch) prefetched.add(uri);
  const forget = () => {
    for (const uri of batch) prefetched.delete(uri);
  };
  try {
    Image.prefetch(batch, 'memory-disk').then((done) => {
      if (!done) forget();
    }, forget);
  } catch {
    forget();
  }
}
