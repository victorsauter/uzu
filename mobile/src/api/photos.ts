import { useMutation, useQueryClient } from '@tanstack/react-query';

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
  });
}

/** Deletes one of my drafts (`photo.not_found` if it is attached or not mine). */
export function useDeleteDraftPhoto() {
  return useMutation({
    mutationFn: (id: string) =>
      unwrap(api.DELETE('/api/v1/photos/{id}', { params: { path: { id } } })),
  });
}

/** Sets my cover photo (`PUT /me/cover`, multipart) and refreshes my profile. */
export function useUploadMyCover() {
  const onUpdated = useProfileUpdated();
  return useMutation({
    mutationFn: (photo: PickedPhoto) =>
      unwrap(api.PUT('/api/v1/me/cover', { body: {}, bodySerializer: () => photoForm(photo) })),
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
    onSuccess: (id) => {
      queryClient.setQueryData<Dog>(queryKeys.dog(id), (dog) =>
        dog ? { ...dog, photoUrl: null } : dog,
      );
      invalidateDogs(queryClient);
    },
  });
}
