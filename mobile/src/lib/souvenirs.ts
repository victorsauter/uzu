import type { PickedPhoto } from '@/api/photoUpload';
import type { MyWalk, Photo, WalkDetail } from '@/api/types';
import { t } from '@/strings';

import { walkTiming } from './dates';
import { canUseThread } from './thread';

/** A photo chosen for a souvenir that is being uploaded as a draft, or already is. */
export interface PhotoDraft {
  /** Local identity (the draft only gets an id from the API once uploaded). */
  localId: string;
  picked: PickedPhoto;
  status: 'uploading' | 'done' | 'failed';
  /** The draft the API created, once `status` is `done`. */
  photo?: Photo;
  /** Why the upload failed (French). */
  error?: string;
}

/** What keeps « Publier » from being pressed, in French; `null` when the souvenir can be published. */
export function publishBlocker(drafts: readonly PhotoDraft[]): string | null {
  if (drafts.length === 0) return t.souvenir.publishNeedsPhoto;
  if (drafts.some((draft) => draft.status === 'uploading')) return t.souvenir.publishWaitUploads;
  if (drafts.some((draft) => draft.status === 'failed')) return t.souvenir.publishFixPhotos;
  return null;
}

/** Ids of the uploaded drafts, in the order the photos are shown: the order of `photoIds`. */
export function draftPhotoIds(drafts: readonly PhotoDraft[]): string[] {
  return drafts.flatMap((draft) => (draft.photo ? [draft.photo.id] : []));
}

/**
 * The walks a souvenir can be linked to: those I organized, and those where a dog of mine was
 * accepted, that have started and are not cancelled (the API refuses any other with
 * `souvenir.walk_not_attended`). Newest first, each walk once.
 */
export function attendedWalks(
  organized: readonly MyWalk[] | undefined,
  joined: readonly MyWalk[] | undefined,
): MyWalk[] {
  const byId = new Map<string, MyWalk>();
  for (const walk of organized ?? []) byId.set(walk.id, walk);
  for (const walk of joined ?? []) {
    if (walk.myRegistrations.some((registration) => registration.status === 'Accepted')) {
      byId.set(walk.id, walk);
    }
  }
  return [...byId.values()]
    .filter((walk) => walk.status !== 'Cancelled')
    .sort((a, b) => Date.parse(b.startsAt) - Date.parse(a.startsAt));
}

/** « Partager un souvenir » after a walk: I took part in it (the thread rule), it has started, it was not cancelled. */
export function canShareSouvenirFromWalk(walk: WalkDetail, now: Date = new Date()): boolean {
  return walk.status !== 'Cancelled' && walkTiming(walk, now) !== 'upcoming' && canUseThread(walk);
}
