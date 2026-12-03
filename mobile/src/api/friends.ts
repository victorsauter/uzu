import {
  infiniteQueryOptions,
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
  type InfiniteData,
  type QueryClient,
  type QueryKey,
} from '@tanstack/react-query';

import { api, unwrap } from './client';
import { conversationKeys } from './conversations';
import { writeOptimistically, type OptimisticPart } from './optimistic';
import type { FriendRequestDirection } from './enums';
import { cachedMeId, usersChanged } from './profile';
import { souvenirKeys } from './souvenirs';
import type { Friend, FriendRequest, FriendSuggestion, PublicUser } from './types';

/** Items per page of the lists: the API default is 50, the screen shows them in a few sections. */
const PAGE_SIZE = 20;
/** Suggestions asked for: the API default is 20 (50 at most). */
const SUGGESTION_LIMIT = 20;

export const friendKeys = {
  all: ['friends'] as const,
  /** My friends (`userId` undefined) or those of another member. */
  list: (userId?: string) => ['friends', 'list', userId ?? 'me'] as const,
  requests: (direction: FriendRequestDirection) => ['friends', 'requests', direction] as const,
  suggestions: ['friends', 'suggestions'] as const,
  walkBuddies: ['friends', 'walk-buddies'] as const,
};

/** Page of an API list with an opaque cursor: `next` goes back unchanged as `before`. */
interface Page<T> {
  items: T[];
  next: string | null;
}

type Pages<T> = InfiniteData<Page<T>, unknown>;

const nextCursor = (page: Page<unknown> | undefined) => page?.next ?? undefined;

/** Friends of a member (`GET /users/{id}/friends`, 403 `friend.list_private` unless I am their friend) or mine. */
export function useFriends(userId?: string) {
  return useInfiniteQuery({
    queryKey: friendKeys.list(userId),
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam }) =>
      userId
        ? unwrap(
            api.GET('/api/v1/users/{id}/friends', {
              params: { path: { id: userId }, query: { before: pageParam, limit: PAGE_SIZE } },
            }),
          )
        : unwrap(
            api.GET('/api/v1/me/friends', {
              params: { query: { before: pageParam, limit: PAGE_SIZE } },
            }),
          ),
    getNextPageParam: nextCursor,
  });
}

/** Pending requests I received (ignored ones excluded) or sent (ignored ones included, the sender never sees the difference). */
export const friendRequestsOptions = (direction: FriendRequestDirection) =>
  infiniteQueryOptions({
    queryKey: friendKeys.requests(direction),
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam }) =>
      unwrap(
        api.GET('/api/v1/me/friend-requests', {
          params: { query: { direction, before: pageParam, limit: PAGE_SIZE } },
        }),
      ),
    getNextPageParam: nextCursor,
  });

export function useFriendRequests(direction: FriendRequestDirection) {
  return useInfiniteQuery(friendRequestsOptions(direction));
}

/** People I may want to add: walked together, then friends of friends. */
export function useFriendSuggestions() {
  return useQuery({
    queryKey: friendKeys.suggestions,
    queryFn: () =>
      unwrap(
        api.GET('/api/v1/me/friend-suggestions', {
          params: { query: { limit: SUGGESTION_LIMIT } },
        }),
      ),
  });
}

/**
 * The humans I did walks with (`GET /me/walk-buddies`), most shared walks first, hidden people left
 * out: with my friends, the people a care request can be addressed to.
 */
export function useMyWalkBuddies(enabled = true) {
  return useQuery({
    queryKey: friendKeys.walkBuddies,
    queryFn: () => unwrap(api.GET('/api/v1/me/walk-buddies')),
    enabled,
  });
}

/** The items of every loaded page, in order. */
export function flattenPages<T>(data: Pages<T> | undefined): T[] {
  return data?.pages.flatMap((page) => page?.items ?? []) ?? [];
}

/**
 * Every loaded friend list, request list and suggestion list, then every public profile (count,
 * state, `canMessage`), the feed (its « Mes amis » filter follows my friends) and the Discussions
 * tab (accepting a request opens a conversation, removing a friend may close one). For a change
 * whose person is not known (a block, a notification without one).
 */
export function friendsChanged(queryClient: QueryClient): void {
  void queryClient.invalidateQueries({ queryKey: friendKeys.all });
  void queryClient.invalidateQueries({ queryKey: ['users'] });
  void queryClient.invalidateQueries({ queryKey: [...souvenirKeys.all, 'feed'] });
  void queryClient.invalidateQueries({ queryKey: conversationKeys.all });
}

/** What a friendship write changed, for `friendshipChanged`. */
export interface FriendshipChange {
  /** The other person; `undefined` when not known (every public profile is then read again). */
  userId: string | undefined;
  /** The friend lists whose content changed. */
  lists: readonly QueryKey[];
  /**
   * We became friends or stopped being friends: the feed (its « Mes amis » filter) and the
   * Discussions tab (a conversation opens, or may close: the inbox, the badge and `canSend`).
   */
  friendship: boolean;
}

/**
 * Refreshes what one friendship write changed, and only that: the lists given, the profile of the
 * other person (state, count, `canMessage`) and mine (my friend count), the feed and the
 * Discussions tab when the friendship itself changed. Other people's profiles (their friends in
 * common with me may have changed) are only marked stale, read again when next shown. Without the
 * other person, every public profile is read again. Not awaited, like `walksChanged`.
 */
export function friendshipChanged(queryClient: QueryClient, change: FriendshipChange): void {
  for (const queryKey of change.lists) void queryClient.invalidateQueries({ queryKey });
  const me = cachedMeId(queryClient);
  if (change.userId !== undefined && me !== undefined) {
    void queryClient.invalidateQueries({ queryKey: ['users'], refetchType: 'none' });
  }
  usersChanged(queryClient, [change.userId, me]);
  if (!change.friendship) return;
  void queryClient.invalidateQueries({ queryKey: [...souvenirKeys.all, 'feed'] });
  void queryClient.invalidateQueries({ queryKey: conversationKeys.inboxes });
  void queryClient.invalidateQueries({ queryKey: conversationKeys.unread });
  void queryClient.invalidateQueries({ queryKey: ['conversations', 'detail'] });
}

/** The person a friend request is with, read from the loaded request lists and profiles. */
export function userOfFriendship(
  queryClient: QueryClient,
  friendshipId: string,
): string | undefined {
  for (const [, data] of queryClient.getQueriesData<Pages<FriendRequest>>({
    queryKey: ['friends', 'requests'],
  })) {
    const request = flattenPages(data).find((item) => item.id === friendshipId);
    if (request) return request.user.id;
  }
  for (const [, user] of queryClient.getQueriesData<{ id?: string; friendshipId?: string | null }>({
    queryKey: ['users'],
  })) {
    if (user?.friendshipId === friendshipId && typeof user.id === 'string') return user.id;
  }
  return undefined;
}

/** What a 404 or 409 refusal of a friendship write makes stale (`meta.invalidates`). */
const FRIENDSHIP_RECOVERY_KEYS = [friendKeys.all, ['users']] as const;

/** Drops an item from every loaded page of a list at once, before the refetch brings the truth. */
function removeFromPages<T>(
  queryClient: QueryClient,
  queryKey: readonly unknown[],
  drop: (item: T) => boolean,
): void {
  queryClient.setQueryData<Pages<T>>(queryKey, (data) =>
    data
      ? {
          ...data,
          pages: data.pages.map((page) => ({ ...page, items: page.items.filter((i) => !drop(i)) })),
        }
      : data,
  );
}

type ProfileFriendship = Pick<PublicUser, 'friendshipState' | 'friendshipId'>;

/**
 * An answer to a received request, shown before the server's (`onMutate`): the request leaves the
 * list of requests received, and the profile of its sender shows the new state.
 */
function answeredRequestParts(friendshipId: string, next: ProfileFriendship): OptimisticPart[] {
  return [
    {
      filters: { queryKey: friendKeys.requests('Received'), exact: true },
      update: (data) => {
        const pages = data as Pages<FriendRequest> | undefined;
        if (!pages?.pages.some((page) => page.items.some((item) => item.id === friendshipId))) {
          return data;
        }
        return {
          ...pages,
          pages: pages.pages.map((page) => ({
            ...page,
            items: page.items.filter((item) => item.id !== friendshipId),
          })),
        };
      },
    },
    {
      filters: { queryKey: ['users'] },
      update: (data) => {
        const user = data as (ProfileFriendship & { id?: string }) | undefined;
        return user?.friendshipId === friendshipId ? { ...user, ...next } : data;
      },
    },
  ];
}

/**
 * Shows the new state on a loaded profile at once, before the refetch. The answer of a send is the
 * same whatever happened on the other side (ignored, blocked): the app takes it as it comes.
 */
function setProfileState(
  queryClient: QueryClient,
  change: { userId: string } | { friendshipId: string },
  next: ProfileFriendship,
): void {
  queryClient.setQueriesData<ProfileFriendship & { id?: string }>(
    { queryKey: ['users'] },
    (user) => {
      if (!user) return user;
      const concerned =
        'userId' in change ? user.id === change.userId : user.friendshipId === change.friendshipId;
      return concerned ? { ...user, ...next } : user;
    },
  );
}

export interface SendFriendRequestInput {
  userId: string;
  /** At most 300 characters; blank means none. */
  message?: string;
}

/** `POST /friend-requests`: always 200 with the new state, whatever the other side did. */
export function useSendFriendRequest() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ userId, message }: SendFriendRequestInput) =>
      unwrap(
        api.POST('/api/v1/friend-requests', {
          body: { userId, message: message?.trim() ? message.trim() : undefined },
        }),
      ),
    meta: { invalidates: FRIENDSHIP_RECOVERY_KEYS },
    onSuccess: (result, { userId }) => {
      setProfileState(
        queryClient,
        { userId },
        {
          friendshipState: result.state,
          friendshipId: result.friendshipId,
        },
      );
      // The API leaves out anyone with a request in progress: the suggestion goes at once.
      queryClient.setQueryData<FriendSuggestion[]>(friendKeys.suggestions, (suggestions) =>
        suggestions?.filter((suggestion) => suggestion.user.id !== userId),
      );
      // They had sent me a request: we are friends at once.
      const friends = result.state === 'Friend';
      friendshipChanged(queryClient, {
        userId,
        lists: friends
          ? [
              friendKeys.requests('Sent'),
              friendKeys.requests('Received'),
              friendKeys.list(),
              friendKeys.list(userId),
            ]
          : [friendKeys.requests('Sent')],
        friendship: friends,
      });
    },
  });
}

/**
 * `POST /friend-requests/{id}/accept`: both become friends. Optimistic: the request leaves the list
 * and the profile shows « Ami » at once; a refusal (the request was withdrawn meanwhile) puts them
 * back, and in every case the lists and profiles are read again once the server answered.
 */
export function useAcceptFriendRequest() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (friendshipId: string) =>
      unwrap(
        api.POST('/api/v1/friend-requests/{id}/accept', { params: { path: { id: friendshipId } } }),
      ),
    meta: { invalidates: FRIENDSHIP_RECOVERY_KEYS },
    onMutate: async (friendshipId) => {
      // Read before the request leaves the list.
      const userId = userOfFriendship(queryClient, friendshipId);
      const write = await writeOptimistically(
        queryClient,
        answeredRequestParts(friendshipId, { friendshipState: 'Friend', friendshipId }),
      );
      return { userId, write };
    },
    onError: (_error, _friendshipId, context) => context?.write.rollback(),
    onSettled: (_result, _error, friendshipId, context) => {
      const userId = context?.userId ?? userOfFriendship(queryClient, friendshipId);
      friendshipChanged(queryClient, {
        userId,
        lists: [
          friendKeys.requests('Received'),
          friendKeys.list(),
          userId ? friendKeys.list(userId) : ['friends', 'list'],
          friendKeys.suggestions,
        ],
        friendship: true,
      });
      context?.write.release();
    },
  });
}

/**
 * `POST /friend-requests/{id}/ignore` (204): silent, the sender is not told. Optimistic like
 * `useAcceptFriendRequest`: for the person who ignored it, the request counts as none at once.
 */
export function useIgnoreFriendRequest() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (friendshipId: string) =>
      unwrap(
        api.POST('/api/v1/friend-requests/{id}/ignore', { params: { path: { id: friendshipId } } }),
      ),
    meta: { invalidates: FRIENDSHIP_RECOVERY_KEYS },
    onMutate: async (friendshipId) => {
      const userId = userOfFriendship(queryClient, friendshipId);
      const write = await writeOptimistically(
        queryClient,
        answeredRequestParts(friendshipId, { friendshipState: 'None', friendshipId: null }),
      );
      return { userId, write };
    },
    onError: (_error, _friendshipId, context) => context?.write.rollback(),
    onSettled: (_result, _error, friendshipId, context) => {
      friendshipChanged(queryClient, {
        userId: context?.userId ?? userOfFriendship(queryClient, friendshipId),
        lists: [friendKeys.requests('Received')],
        friendship: false,
      });
      context?.write.release();
    },
  });
}

/** `DELETE /friend-requests/{id}` (204): cancels a request I sent. */
export function useCancelFriendRequest() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (friendshipId: string) =>
      unwrap(
        api.DELETE('/api/v1/friend-requests/{id}', { params: { path: { id: friendshipId } } }),
      ),
    meta: { invalidates: FRIENDSHIP_RECOVERY_KEYS },
    onSuccess: (_result, friendshipId) => {
      const userId = userOfFriendship(queryClient, friendshipId);
      setProfileState(
        queryClient,
        { friendshipId },
        { friendshipState: 'None', friendshipId: null },
      );
      removeFromPages<FriendRequest>(
        queryClient,
        friendKeys.requests('Sent'),
        (request) => request.id === friendshipId,
      );
      friendshipChanged(queryClient, {
        userId,
        lists: [friendKeys.requests('Sent'), friendKeys.suggestions],
        friendship: false,
      });
    },
  });
}

/** `DELETE /friends/{userId}` (204): silent, by either person. */
export function useRemoveFriend() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (userId: string) =>
      unwrap(api.DELETE('/api/v1/friends/{userId}', { params: { path: { userId } } })),
    meta: { invalidates: FRIENDSHIP_RECOVERY_KEYS },
    onSuccess: (_result, userId) => {
      setProfileState(queryClient, { userId }, { friendshipState: 'None', friendshipId: null });
      removeFromPages<Friend>(
        queryClient,
        friendKeys.list(),
        (friend) => friend.user.id === userId,
      );
      friendshipChanged(queryClient, {
        userId,
        lists: [friendKeys.list(), friendKeys.list(userId), friendKeys.suggestions],
        friendship: true,
      });
    },
  });
}
