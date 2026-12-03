import {
  queryOptions,
  useMutation,
  useQuery,
  useQueryClient,
  type QueryClient,
} from '@tanstack/react-query';
import { useEffect, useRef } from 'react';
import { AppState } from 'react-native';

import { useSession } from '@/auth';

import { api, unwrap } from './client';
import { ApiError } from './errors';
import type { InterestTag } from './enums';
import { photoForm, type PickedPhoto } from './photoUpload';
import { placesChanged } from './places';
import { userPlaceholder } from './placeholders';
import type { CarerProfile, SaveCarerProfileRequest, SessionUser } from './types';
import { walksChanged } from './walks';

export const queryKeys = {
  me: ['me'] as const,
  myDogs: ['me', 'dogs'] as const,
  myCarerProfile: ['me', 'carer-profile'] as const,
  user: (id: string) => ['users', id] as const,
  dog: (id: string) => ['dogs', id] as const,
  dogInvitations: (id: string) => ['dogs', id, 'invitations'] as const,
  dogBuddies: (id: string) => ['dogs', id, 'buddies'] as const,
  dogInvitation: (token: string) => ['dog-invitations', token] as const,
};

export const fetchMe = () => unwrap(api.GET('/api/v1/me'));

/** Key and function of `GET /me`, shared by the hook, the session sync and the launch prefetch. */
export const meOptions = queryOptions({ queryKey: queryKeys.me, queryFn: fetchMe });

/** The signed-in user's profile (`GET /me`). */
export function useMe() {
  return useQuery(meOptions);
}

const isSuspendedError = (error: unknown) =>
  error instanceof ApiError && error.code === 'account.suspended';

/**
 * Keeps the user stored in the session in step with the server: the session
 * keeps the user returned at sign-in, so a suspension or its lifting (status),
 * made by the team meanwhile, would otherwise only show much later. Reads
 * `GET /me` when the session starts or is restored, when the app returns to
 * the foreground and whenever a request answers `account.suspended`. Failures
 * are ignored (offline: the stored user stays). Mount it once, signed in or not.
 */
export function useSessionUserSync() {
  const queryClient = useQueryClient();
  const { status, user, updateUser } = useSession();
  const signedIn = status === 'signedIn';
  // Read through refs: `updateUser` changes with every session update, which
  // must not restart the effect (and its first sync) each time.
  const latest = useRef({ user, updateUser });
  useEffect(() => {
    latest.current = { user, updateUser };
  });

  useEffect(() => {
    if (!signedIn) return;
    let active = true;
    let running = false;

    async function sync() {
      if (running) return;
      running = true;
      try {
        const fresh = await queryClient.fetchQuery({ ...meOptions, staleTime: 0 });
        const { user: stored, updateUser: update } = latest.current;
        if (active && stored && JSON.stringify(stored) !== JSON.stringify(fresh)) {
          await update(fresh);
        }
      } catch {
        // Offline or server error: keep the stored user.
      } finally {
        running = false;
      }
    }

    void sync();
    const appState = AppState.addEventListener('change', (next) => {
      if (next === 'active') void sync();
    });
    const onEvent = (event: { type: string; action?: { type: string; error?: unknown } }) => {
      if (
        event.type === 'updated' &&
        event.action?.type === 'error' &&
        isSuspendedError(event.action.error)
      ) {
        void sync();
      }
    };
    const unsubscribeQueries = queryClient.getQueryCache().subscribe(onEvent);
    const unsubscribeMutations = queryClient.getMutationCache().subscribe(onEvent);
    return () => {
      active = false;
      appState.remove();
      unsubscribeQueries();
      unsubscribeMutations();
    };
  }, [signedIn, queryClient]);
}

/** Key and function of `GET /users/{id}`, shared by the hook and the prefetch on press. */
export const publicUserOptions = (id: string) =>
  queryOptions({
    queryKey: queryKeys.user(id),
    queryFn: () => unwrap(api.GET('/api/v1/users/{id}', { params: { path: { id } } })),
  });

/**
 * Public profile and dogs of any user (`GET /users/{id}`). With `fromLists` (the profile screen,
 * which shows only the header on a placeholder), a member that a list holds (friends, requests, the
 * inbox, the organisers of walks) answers with name and photo at once (`isPlaceholderData` true)
 * while the profile is read.
 */
export function usePublicUser(
  id: string,
  enabled = true,
  { fromLists = false }: { fromLists?: boolean } = {},
) {
  const queryClient = useQueryClient();
  return useQuery({
    ...publicUserOptions(id),
    placeholderData: fromLists ? () => userPlaceholder(queryClient, id) : undefined,
    enabled,
  });
}

/** Makes every view of my profile current: cache, session, public profiles. */
export function useProfileUpdated() {
  const queryClient = useQueryClient();
  const { updateUser } = useSession();
  return async (user: SessionUser) => {
    queryClient.setQueryData(queryKeys.me, user);
    await updateUser(user);
    void queryClient.invalidateQueries({ queryKey: ['users'] });
    // Walks show my name and photo (organiser, participants, thread authors).
    walksChanged(queryClient);
  };
}

export interface UpdateProfileInput {
  displayName: string;
  /** An empty string clears the bio (API semantics). */
  bio: string;
  /** 8 at most, no duplicate. */
  interestTags: InterestTag[];
  /** Whether others may see « Actif récemment ». */
  showLastActive: boolean;
}

export function useUpdateProfile() {
  const onUpdated = useProfileUpdated();
  return useMutation({
    mutationFn: (body: UpdateProfileInput) => unwrap(api.PATCH('/api/v1/me', { body })),
    onSuccess: onUpdated,
  });
}

/** My carer profile (`GET /me/carer-profile`): an empty one, `isAvailable` false, when I have none. */
export function useCarerProfile() {
  return useQuery({
    queryKey: queryKeys.myCarerProfile,
    queryFn: () => unwrap(api.GET('/api/v1/me/carer-profile')),
  });
}

/** Keeps my carer profile and the public profiles (mine shows it too) current. */
function useCarerProfileUpdated() {
  const queryClient = useQueryClient();
  return (profile: CarerProfile) => {
    queryClient.setQueryData(queryKeys.myCarerProfile, profile);
    void queryClient.invalidateQueries({ queryKey: ['users'] });
    placesChanged(queryClient);
  };
}

/** `PUT /me/carer-profile`: replaces the whole profile. */
export function useSaveCarerProfile() {
  const onUpdated = useCarerProfileUpdated();
  return useMutation({
    mutationFn: (body: SaveCarerProfileRequest) =>
      unwrap(api.PUT('/api/v1/me/carer-profile', { body })),
    onSuccess: onUpdated,
  });
}

/** `DELETE /me/carer-profile` (204, nothing to delete is not an error): back to the empty profile. */
export function useDeleteCarerProfile() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => unwrap(api.DELETE('/api/v1/me/carer-profile')),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.myCarerProfile });
      void queryClient.invalidateQueries({ queryKey: ['users'] });
      placesChanged(queryClient);
    },
  });
}

export function useUploadMyPhoto() {
  const onUpdated = useProfileUpdated();
  return useMutation({
    mutationFn: (photo: PickedPhoto) =>
      unwrap(api.PUT('/api/v1/me/photo', { body: {}, bodySerializer: () => photoForm(photo) })),
    onSuccess: onUpdated,
  });
}

/**
 * Refreshes everything that shows a dog: my list, its detail, public profiles,
 * and the walks (registered dogs: names and photos, places left).
 * Not awaited, like `walksChanged`.
 */
export function invalidateDogs(queryClient: QueryClient): void {
  void queryClient.invalidateQueries({ queryKey: queryKeys.myDogs });
  void queryClient.invalidateQueries({ queryKey: ['dogs'] });
  void queryClient.invalidateQueries({ queryKey: ['users'] });
  walksChanged(queryClient);
}
