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
 * that they are there when a screen draws them. Takes `photoUrl`s of the API or absolute URIs;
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
