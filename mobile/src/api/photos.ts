import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';

import { api, unwrap } from './client';
import { photoForm, type PickedPhoto } from './photoUpload';
import { fetchMe, invalidateDogs, queryKeys, useProfileUpdated } from './profile';
import type { Dog } from './types';

/**
 * Uploads a photo as a draft (`POST /photos`): it belongs to nothing until a
 * souvenir or an organization attaches it, and the API deletes it after 24 h.
 * At most 20 drafts at a time (`photo.draft_limit`). Resolves the `Photo` with
 * its thumbnail.
 */
export function useUploadDraftPhoto() {
  return useMutation({
    mutationFn: (photo: PickedPhoto) =>
      unwrap(api.POST('/api/v1/photos', { body: {}, bodySerializer: () => photoForm(photo) })),
    // A draft belongs to no screen's data.
    meta: { invalidates: [] },
  });
}

/** Deletes one of my drafts (`photo.not_found` if it is attached or not mine). */
export function useDeleteDraftPhoto() {
  return useMutation({
    mutationFn: (id: string) =>
      unwrap(api.DELETE('/api/v1/photos/{id}', { params: { path: { id } } })),
    meta: { invalidates: [] },
  });
}

/**
 * Deletes drafts nobody is going to use (best effort, silently: the API deletes them after 24 h
 * anyway, they only count toward the cap of 20 until then).
 */
export function discardDraftPhotos(ids: readonly string[]): void {
  for (const id of ids) {
    void Promise.resolve()
      .then(() => unwrap(api.DELETE('/api/v1/photos/{id}', { params: { path: { id } } })))
      .catch(() => undefined);
  }
}

/**
 * Keeps the drafts a screen uploaded from piling up: those still unused when the screen is left
 * are deleted (`track` each draft once uploaded, `forget` it once it is deleted or attached by the
 * screen itself). `hold` before using them (publishing), and the screen no longer deletes anything,
 * whether or not it is left while the write is under way; `release` if the write failed, so that
 * leaving the screen cleans up after all. A draft that arrives after the screen was left is
 * deleted at once.
 */
export function useDraftPhotoCleanup() {
  const open = useRef(new Set<string>());
  const mounted = useRef(false);
  const held = useRef(false);

  useEffect(() => {
    mounted.current = true;
    const pending = open.current;
    return () => {
      mounted.current = false;
      if (!held.current) discardDraftPhotos([...pending]);
      pending.clear();
    };
  }, []);

  const [handle] = useState(() => ({
    track(id: string) {
      if (mounted.current || held.current) open.current.add(id);
      else discardDraftPhotos([id]);
    },
    forget(id: string) {
      open.current.delete(id);
    },
    hold() {
      held.current = true;
    },
    release() {
      held.current = false;
    },
  }));
  return handle;
}

/** Sets my cover photo (`PUT /me/cover`, multipart) and refreshes my profile. */
export function useUploadMyCover() {
  const onUpdated = useProfileUpdated();
  return useMutation({
    mutationFn: (photo: PickedPhoto) =>
      unwrap(api.PUT('/api/v1/me/cover', { body: {}, bodySerializer: () => photoForm(photo) })),
    meta: { invalidates: [queryKeys.me] },
    onSuccess: onUpdated,
  });
}

/**
 * Deletes my cover (`DELETE /me/cover`, idempotent: 204 even without a cover),
 * then reads my profile again: the response carries nothing.
 */
export function useDeleteMyCover() {
  const onUpdated = useProfileUpdated();
  return useMutation({
    mutationFn: async () => {
      await unwrap(api.DELETE('/api/v1/me/cover'));
      return fetchMe();
    },
    meta: { invalidates: [queryKeys.me] },
    onSuccess: onUpdated,
  });
}

/** Deletes my profile photo (`DELETE /me/photo`, idempotent), then reads my profile again. */
export function useDeleteMyPhoto() {
  const onUpdated = useProfileUpdated();
  return useMutation({
    mutationFn: async () => {
      await unwrap(api.DELETE('/api/v1/me/photo'));
      return fetchMe();
    },
    meta: { invalidates: [queryKeys.me] },
    onSuccess: onUpdated,
  });
}

/**
 * Deletes a dog's photo (`DELETE /dogs/{id}/photo`, idempotent; its owners only,
 * `dog.forbidden` otherwise). The dog shows no photo at once, then every view
 * of it is refreshed.
 */
export function useDeleteDogPhoto() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      await unwrap(api.DELETE('/api/v1/dogs/{id}/photo', { params: { path: { id } } }));
      return id;
    },
    meta: { invalidates: [queryKeys.myDogs, ['dogs']] },
    onSuccess: (id) => {
      queryClient.setQueryData<Dog>(queryKeys.dog(id), (dog) =>
        dog ? { ...dog, photoUrl: null, photoThumbnailUrl: null, photoPlaceholder: null } : dog,
      );
      invalidateDogs(queryClient, { dogId: id });
    },
  });
}
