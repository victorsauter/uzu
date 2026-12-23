import { queryOptions, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { careChanged } from './care';
import { api, unwrap } from './client';
import { profileKeys } from './keys';
import { photoForm, type PickedPhoto } from './photoUpload';
import { dogPlaceholder } from './placeholders';
import { cachedDogHumans, invalidateDogs } from './profile';
import type { CreateDogRequest, Dog, DogMemberRole, UpdateDogRequest } from './types';

/** Key and function of `GET /me/dogs`, shared by the hook and the launch prefetch. */
export const myDogsOptions = queryOptions({
  queryKey: profileKeys.myDogs,
  queryFn: () => unwrap(api.GET('/api/v1/me/dogs')),
});

export function useMyDogs() {
  return useQuery(myDogsOptions);
}

/** Key and function of `GET /dogs/{id}`, shared by the hook and the prefetch on press. */
export const dogOptions = (id: string) =>
  queryOptions({
    queryKey: profileKeys.dog(id),
    queryFn: () => unwrap(api.GET('/api/v1/dogs/{id}', { params: { path: { id } } })),
  });

/**
 * Any dog (`GET /dogs/{id}`). With `fromLists` (the dog's page, which offers no action on a
 * placeholder), a dog that my list of dogs or a member's profile holds answers at once
 * (`isPlaceholderData` true) while the dog itself is read.
 */
export function useDog(id: string, { fromLists = false }: { fromLists?: boolean } = {}) {
  const queryClient = useQueryClient();
  return useQuery({
    ...dogOptions(id),
    placeholderData: fromLists ? () => dogPlaceholder(queryClient, id) : undefined,
  });
}

/** The dog's walk buddies (`GET /dogs/{id}/buddies`), most shared walks first (6 by default). */
export function useDogBuddies(id: string) {
  return useQuery({
    queryKey: profileKeys.dogBuddies(id),
    queryFn: () => unwrap(api.GET('/api/v1/dogs/{id}/buddies', { params: { path: { id } } })),
  });
}

export function useCreateDog() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: CreateDogRequest) => unwrap(api.POST('/api/v1/dogs', { body })),
    meta: { invalidates: [profileKeys.myDogs] },
    onSuccess: (dog) => {
      queryClient.setQueryData(profileKeys.dog(dog.id), dog);
      // A new dog is registered to no walk yet.
      invalidateDogs(queryClient, { dogId: dog.id, walks: false });
    },
  });
}

export function useUpdateDog(id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: UpdateDogRequest) =>
      unwrap(api.PATCH('/api/v1/dogs/{id}', { params: { path: { id } }, body })),
    meta: { invalidates: [profileKeys.myDogs, profileKeys.dog(id)] },
    onSuccess: () => invalidateDogs(queryClient, { dogId: id }),
  });
}

/**
 * Sets the fields `POST /dogs` does not accept (« Il adore », legal category) right after the
 * dog is created: the id is known only then, so unlike `useUpdateDog` it is given per call.
 */
export function useCompleteNewDog() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, body }: { id: string; body: UpdateDogRequest }) =>
      unwrap(api.PATCH('/api/v1/dogs/{id}', { params: { path: { id } }, body })),
    meta: { invalidates: [profileKeys.myDogs, profileKeys.dogs] },
    // Just created: registered to no walk yet.
    onSuccess: (_dog, { id }) => invalidateDogs(queryClient, { dogId: id, walks: false }),
  });
}

/**
 * Deleting a dog cancels its upcoming registrations (spec §4.1): `invalidateDogs` refreshes the walks
 * too, and `careChanged` the care requests the server cancels or changes.
 */
export function useDeleteDog() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      await unwrap(api.DELETE('/api/v1/dogs/{id}', { params: { path: { id } } }));
      return id;
    },
    meta: { invalidates: [profileKeys.myDogs, profileKeys.dogs] },
    onSuccess: (id) => {
      const humans = cachedDogHumans(queryClient, id);
      queryClient.removeQueries({ queryKey: profileKeys.dog(id) });
      invalidateDogs(queryClient, { dogId: id, humans });
      careChanged(queryClient);
    },
  });
}

export function useUploadDogPhoto() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, photo }: { id: string; photo: PickedPhoto }) =>
      unwrap(
        api.PUT('/api/v1/dogs/{id}/photo', {
          params: { path: { id } },
          body: {},
          bodySerializer: () => photoForm(photo),
        }),
      ),
    meta: { invalidates: [profileKeys.myDogs, profileKeys.dogs] },
    onSuccess: (dog, { id }) => {
      // The response carries the new photo and its variants: every cached copy of the dog shows
      // it at once, before the views are read again.
      if (dog) {
        const photo = {
          photoUrl: dog.photoUrl,
          photoThumbnailUrl: dog.photoThumbnailUrl,
          photoPlaceholder: dog.photoPlaceholder,
        };
        queryClient.setQueryData<Dog>(profileKeys.dog(id), (cached) =>
          cached ? { ...cached, ...photo } : cached,
        );
        queryClient.setQueryData<Dog[]>(profileKeys.myDogs, (cached) =>
          Array.isArray(cached)
            ? cached.map((mine) => (mine.id === id ? { ...mine, ...photo } : mine))
            : cached,
        );
      }
      invalidateDogs(queryClient, { dogId: id });
    },
  });
}

// ---- Humans of a dog: invitations, removing, handing over and leaving (ADR 0042, ADR 0050)

/**
 * Pending invitations of a dog, for the humans who may manage carers (primary owner and
 * co-owners; a co-owner's list only holds carer invitations). No token: it is only shown once,
 * at creation.
 */
export function useDogInvitations(dogId: string, enabled = true) {
  return useQuery({
    queryKey: profileKeys.dogInvitations(dogId),
    queryFn: () =>
      unwrap(api.GET('/api/v1/dogs/{id}/invitations', { params: { path: { id: dogId } } })),
    enabled,
  });
}

/** Creates an invitation; the response carries the `link` to share (the token is never shown again). */
export function useCreateDogInvitation(dogId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (role: DogMemberRole) =>
      unwrap(
        api.POST('/api/v1/dogs/{id}/invitations', {
          params: { path: { id: dogId } },
          body: { role },
        }),
      ),
    meta: { invalidates: [profileKeys.dog(dogId)] },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: profileKeys.dogInvitations(dogId) });
    },
  });
}

export function useRevokeDogInvitation(dogId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (invitationId: string) =>
      unwrap(
        api.DELETE('/api/v1/dogs/{id}/invitations/{invitationId}', {
          params: { path: { id: dogId, invitationId } },
        }),
      ),
    meta: { invalidates: [profileKeys.dog(dogId)] },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: profileKeys.dogInvitations(dogId) });
    },
  });
}

/** What an invitation offers, read from its link (`uzu://invitation/{token}`) before accepting. */
export function useDogInvitationPreview(token: string) {
  return useQuery({
    queryKey: profileKeys.dogInvitation(token),
    queryFn: () =>
      unwrap(api.GET('/api/v1/dog-invitations/{token}', { params: { path: { token } } })),
  });
}

/** Accepting makes me a co-owner or a regular carer of the dog: my dogs, its profile and the walks change. */
export function useAcceptDogInvitation(token: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () =>
      unwrap(api.POST('/api/v1/dog-invitations/{token}/accept', { params: { path: { token } } })),
    // Already used or revoked: the preview says so.
    meta: { invalidates: [profileKeys.dogInvitation(token), profileKeys.myDogs] },
    onSuccess: (dog) => {
      queryClient.setQueryData(profileKeys.dog(dog.id), dog);
      // The invitation preview is left alone: refetching it now would answer « déjà utilisée »
      // for a moment, before the screen is replaced by the dog's profile. The walks change: my
      // walks now show the dog's registrations.
      invalidateDogs(queryClient, { dogId: dog.id });
    },
  });
}

/**
 * I stop being one of the dog's humans, whatever my role. A primary owner who leaves hands the
 * role to the oldest co-owner; `dog.last_owner` when I am the only owner.
 */
export function useLeaveDog(dogId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () =>
      unwrap(api.DELETE('/api/v1/dogs/{id}/members/me', { params: { path: { id: dogId } } })),
    meta: { invalidates: [profileKeys.myDogs, profileKeys.dog(dogId)] },
    onSuccess: () => {
      invalidateDogs(queryClient, { dogId });
      careChanged(queryClient);
    },
  });
}

/**
 * Removes a human from the dog: the primary owner removes a co-owner or a carer, a co-owner
 * removes a carer (`dog.not_primary_owner`, `dog.cannot_remove_primary`, `dog.member_not_found`).
 */
export function useRemoveDogMember(dogId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (userId: string) =>
      unwrap(
        api.DELETE('/api/v1/dogs/{id}/members/{userId}', {
          params: { path: { id: dogId, userId } },
        }),
      ),
    meta: { invalidates: [profileKeys.myDogs, profileKeys.dog(dogId)] },
    onSuccess: (_result, userId) => {
      // The person removed is no longer in the dog's humans: their profile is stale too.
      invalidateDogs(queryClient, {
        dogId,
        humans: [...(cachedDogHumans(queryClient, dogId) ?? []), userId],
      });
      careChanged(queryClient);
    },
  });
}

/**
 * The primary owner hands the role to a co-owner, who becomes the primary owner while I become a
 * co-owner (`dog.target_not_owner` when the target is not a co-owner).
 */
export function useHandOverDogPrimaryOwner(dogId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (userId: string) =>
      unwrap(
        api.POST('/api/v1/dogs/{id}/primary-owner', {
          params: { path: { id: dogId } },
          body: { userId },
        }),
      ),
    meta: { invalidates: [profileKeys.myDogs, profileKeys.dog(dogId)] },
    onSuccess: (dog) => {
      queryClient.setQueryData(profileKeys.dog(dogId), dog);
      // Roles change, not what walks show.
      invalidateDogs(queryClient, { dogId, walks: false });
    },
  });
}
