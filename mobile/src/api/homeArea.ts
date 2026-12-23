import { useMutation, useQueryClient } from '@tanstack/react-query';

import { useSession } from '@/auth';

import { api, unwrap } from './client';
import { profileKeys } from './keys';
import { useProfileUpdated } from './profile';
import type { HomeArea, SessionUser } from './types';

/**
 * Keeps my profile in step with an area just saved or cleared: the cache and
 * the session hold what the server answered (the cell centre and its radius),
 * never the position that was sent.
 */
function useStoreHomeArea() {
  const queryClient = useQueryClient();
  const { user } = useSession();
  const onUpdated = useProfileUpdated();
  return async (homeArea: HomeArea | null) => {
    const current = queryClient.getQueryData<SessionUser>(profileKeys.me) ?? user;
    if (current) await onUpdated({ ...current, homeArea });
    // Clearing the area turns « Me montrer sur la carte » off on the server.
    void queryClient.invalidateQueries({ queryKey: profileKeys.myCarerProfile });
  };
}

export interface SetHomeAreaInput {
  latitude: number;
  longitude: number;
  /** Commune: 2 to 80 characters. */
  label: string;
}

/**
 * `PUT /me/home-area`: the only call that carries the position. The server
 * rounds it to a grid cell and answers the cell centre; that answer is all the
 * app keeps and shows.
 */
export function useSetHomeArea() {
  const store = useStoreHomeArea();
  return useMutation({
    mutationFn: (body: SetHomeAreaInput) => unwrap(api.PUT('/api/v1/me/home-area', { body })),
    meta: { invalidates: [profileKeys.me, profileKeys.myCarerProfile] },
    onSuccess: (area) => store(area),
  });
}

/** `DELETE /me/home-area` (204, nothing to clear is not an error). */
export function useDeleteHomeArea() {
  const store = useStoreHomeArea();
  return useMutation({
    mutationFn: () => unwrap(api.DELETE('/api/v1/me/home-area')),
    meta: { invalidates: [profileKeys.me, profileKeys.myCarerProfile] },
    onSuccess: () => store(null),
  });
}
