import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { api, unwrap } from './client';
import { careChanged } from './care';
import { friendsChanged } from './friends';
import { blockKeys, profileKeys } from './keys';
import { placesChanged } from './places';
import { souvenirsChanged } from './souvenirs';
import { walksChanged } from './walks';

export { blockKeys };

/** The API returns a plain array: 50 by default, 100 at most. */
export const BLOCKS_LIMIT = 100;

/** The people I blocked, most recent first (`GET /me/blocks`). */
export function useBlockedUsers() {
  return useQuery({
    queryKey: blockKeys.mine,
    queryFn: () =>
      unwrap(api.GET('/api/v1/me/blocks', { params: { query: { limit: BLOCKS_LIMIT } } })),
  });
}

/**
 * On the server a block also ends the friendship, closes the pending applications and cancels the
 * cares between the two people, and hides each from the other everywhere: the walks (the
 * « Participant bloqué » warning), the profiles, friends and discussions, the souvenirs and the
 * feed, the cares and the map are all refreshed along with the list of blocks, and so are the dog
 * pages (a dog of the other person is hidden too; a dog's page stays fresh for 5 minutes otherwise).
 */
function useBlocksChanged() {
  const queryClient = useQueryClient();
  return () => {
    void queryClient.invalidateQueries({ queryKey: blockKeys.mine });
    void queryClient.invalidateQueries({ queryKey: profileKeys.dogs });
    walksChanged(queryClient);
    friendsChanged(queryClient);
    souvenirsChanged(queryClient);
    careChanged(queryClient);
    placesChanged(queryClient);
  };
}

export function useBlockUser() {
  const changed = useBlocksChanged();
  return useMutation({
    mutationFn: (userId: string) => unwrap(api.POST('/api/v1/blocks', { body: { userId } })),
    onSuccess: changed,
  });
}

export function useUnblockUser() {
  const changed = useBlocksChanged();
  return useMutation({
    mutationFn: (userId: string) =>
      unwrap(api.DELETE('/api/v1/blocks/{userId}', { params: { path: { userId } } })),
    onSuccess: changed,
  });
}
