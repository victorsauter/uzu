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
import type { CarerProfile, Dog, SaveCarerProfileRequest, SessionUser } from './types';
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

/** The signed-in user's id, as the cache knows it (`GET /me`), or `undefined`. */
export function cachedMeId(queryClient: QueryClient): string | undefined {
  return queryClient.getQueryData<SessionUser>(queryKeys.me)?.id;
}

/**
 * The public profiles of these people are stale (read again when shown). When one of them is not
 * known (`undefined`), every public profile is, as a safe fallback. Not awaited.
 */
export function usersChanged(queryClient: QueryClient, ids: readonly (string | undefined)[]): void {
  if (ids.length === 0 || ids.some((id) => id === undefined)) {
    void queryClient.invalidateQueries({ queryKey: ['users'] });
    return;
  }
  for (const id of new Set(ids))
    void queryClient.invalidateQueries({ queryKey: queryKeys.user(id!) });
}

/** Makes every view of my profile current: cache, session, my public profile, the walks. */
export function useProfileUpdated() {
  const queryClient = useQueryClient();
  const { updateUser } = useSession();
  return async (user: SessionUser) => {
    queryClient.setQueryData(queryKeys.me, user);
    await updateUser(user);
    // Only my own public profile shows my profile; other people's show their friends, not me.
    usersChanged(queryClient, [user.id]);
    // Walks show my name and photo (organiser, participants, thread authors): which ones is not
    // known here, so all of them.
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
    meta: { invalidates: [queryKeys.me] },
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

/** Keeps my carer profile, my public profile (it shows it too) and the map current. */
function useCarerProfileUpdated() {
  const queryClient = useQueryClient();
  const { user } = useSession();
  return (profile: CarerProfile) => {
    queryClient.setQueryData(queryKeys.myCarerProfile, profile);
    usersChanged(queryClient, [user?.id ?? cachedMeId(queryClient)]);
    placesChanged(queryClient);
  };
}

/** `PUT /me/carer-profile`: replaces the whole profile. */
export function useSaveCarerProfile() {
  const onUpdated = useCarerProfileUpdated();
  return useMutation({
    mutationFn: (body: SaveCarerProfileRequest) =>
      unwrap(api.PUT('/api/v1/me/carer-profile', { body })),
    meta: { invalidates: [queryKeys.myCarerProfile] },
    onSuccess: onUpdated,
  });
}

/** `DELETE /me/carer-profile` (204, nothing to delete is not an error): back to the empty profile. */
export function useDeleteCarerProfile() {
  const queryClient = useQueryClient();
  const { user } = useSession();
  return useMutation({
    mutationFn: () => unwrap(api.DELETE('/api/v1/me/carer-profile')),
    meta: { invalidates: [queryKeys.myCarerProfile] },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.myCarerProfile });
      usersChanged(queryClient, [user?.id ?? cachedMeId(queryClient)]);
      placesChanged(queryClient);
    },
  });
}

export function useUploadMyPhoto() {
  const onUpdated = useProfileUpdated();
  return useMutation({
    mutationFn: (photo: PickedPhoto) =>
      unwrap(api.PUT('/api/v1/me/photo', { body: {}, bodySerializer: () => photoForm(photo) })),
    meta: { invalidates: [queryKeys.me] },
    onSuccess: onUpdated,
  });
}

/** What changed about a dog, for `invalidateDogs`. */
export interface DogChange {
  /** The dog concerned; left out, every dog page is stale. */
  dogId?: string;
  /**
   * Its humans before the change, when the cached dog no longer holds them (a deleted dog). By
   * default they are read from the cached dog; when it is not cached, every public profile is
   * stale.
   */
  humans?: readonly string[];
  /**
   * Whether walks show the change (its name, photo or registrations): every walk is then stale,
   * since the walks a dog is registered to are not known here. True by default.
   */
  walks?: boolean;
}

/** The ids of the humans of a cached dog, or `undefined` when the dog is not cached. */
export function cachedDogHumans(queryClient: QueryClient, dogId: string): string[] | undefined {
  return queryClient.getQueryData<Dog>(queryKeys.dog(dogId))?.members?.map((m) => m.user.id);
}

/**
 * Refreshes what shows a dog: my list, its page (with its buddies and invitations), the public
 * profiles of its humans and mine (they list their dogs), and, unless `walks` is false, the walks
 * (registered dogs: names and photos, places left). Without `dogId`, every dog page and public
 * profile. Not awaited, like `walksChanged`.
 */
export function invalidateDogs(queryClient: QueryClient, change: DogChange = {}): void {
  const { dogId, walks = true } = change;
  void queryClient.invalidateQueries({ queryKey: queryKeys.myDogs });
  void queryClient.invalidateQueries({ queryKey: dogId ? queryKeys.dog(dogId) : ['dogs'] });
  const humans = change.humans ?? (dogId ? cachedDogHumans(queryClient, dogId) : undefined);
  usersChanged(queryClient, humans ? [...humans, cachedMeId(queryClient)] : [undefined]);
  if (walks) walksChanged(queryClient);
}
