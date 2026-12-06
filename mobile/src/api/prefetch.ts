import {
  QueryClientContext,
  matchQuery,
  useIsRestoring,
  useQueryClient,
  type InfiniteData,
  type Query,
  type QueryClient,
} from '@tanstack/react-query';
import { use, useEffect, useMemo, useRef } from 'react';

import { useSession } from '@/auth';
import { useKnownPosition } from '@/lib/location';

import { careOptions, careRequestOptions, myCareRequestsOptions, myCaresOptions } from './care';
import {
  conversationKeys,
  conversationOptions,
  inboxOptions,
  inboxPhotoUrls,
  unreadCountOptions,
} from './conversations';
import { dogOptions, myDogsOptions } from './dogs';
import { FEED_DEFAULT_FILTER, feedOptions, feedPhotoUrls } from './feed';
import { friendRequestsOptions } from './friends';
import { myOrganizationsOptions, organizationOptions } from './organizations';
import { prefetchPhotos } from './photo';
import { meOptions, publicUserOptions } from './profile';
import { souvenirKeys } from './souvenirs';
import type { ConversationPage, FeedPage, GeoPoint } from './types';
import { myWalksOptions, walkOptions } from './walks';

/**
 * Data started before a screen asks for it, so that it is already there (or on its way) when the
 * screen mounts: the tabs at launch, a detail when the finger goes down on its row.
 *
 * Every prefetch uses the same options (key, function) as the hook of the screen, exported by
 * `src/api/*.ts`: a screen that mounts later finds the data, or joins the request in flight, and
 * sends none of its own. `prefetchQuery` respects `staleTime`: data that is still fresh (restored
 * from the saved cache a few seconds ago, or just prefetched) is not read again, and nothing is
 * forced. A failed prefetch is silent: the screen reads the data again on its own and shows the
 * error then.
 */

/**
 * What the tabs show first, started in parallel: my profile, the unread count of the Discussions
 * badge, the inbox (« Toutes ») and the friend requests I received, my dogs and organisations (the
 * Profil tab) and the Agenda's default view (« Tout », upcoming: my walks, my cares and my open
 * requests, as a carer and as an owner). The feed needs the position: see `prefetchFeed`.
 * The map tab loads its own searches when it mounts: not repeated here.
 */
export function prefetchLaunchQueries(queryClient: QueryClient): void {
  // `prefetchQuery` and `prefetchInfiniteQuery` never reject.
  void queryClient.prefetchQuery(meOptions);
  void queryClient.prefetchQuery(unreadCountOptions);
  void queryClient.prefetchInfiniteQuery(inboxOptions('All'));
  void queryClient.prefetchInfiniteQuery(friendRequestsOptions('Received'));
  void queryClient.prefetchQuery(myDogsOptions);
  void queryClient.prefetchQuery(myOrganizationsOptions);
  void queryClient.prefetchQuery(myWalksOptions('Organizer', 'Upcoming'));
  void queryClient.prefetchQuery(myWalksOptions('Participant', 'Upcoming'));
  void queryClient.prefetchQuery(myCaresOptions('Owner', 'Upcoming'));
  void queryClient.prefetchQuery(myCaresOptions('Carer', 'Upcoming'));
  void queryClient.prefetchQuery(myCareRequestsOptions('Owner', 'Upcoming'));
  void queryClient.prefetchQuery(myCareRequestsOptions('Carer', 'Upcoming'));
}

/**
 * The first page of the feed (the tab's own filter, `FEED_DEFAULT_FILTER`), started once the device position is known: it is sent
 * with the request and the key says so, as on the screen (`useFeed`). Without a position the
 * screen decides by itself how long to wait for one, so nothing is started here.
 *
 * Nothing is started either when the screen was quicker: a feed (that filter, with or without a
 * position) that is being read, or that was read since `since`, would only be read a second time
 * under the other key.
 */
export function prefetchFeed(queryClient: QueryClient, position: GeoPoint, since = 0): void {
  const screenWasFirst = queryClient
    .getQueryCache()
    .findAll({ queryKey: [...souvenirKeys.all, 'feed', FEED_DEFAULT_FILTER] })
    .some((query) => query.state.fetchStatus === 'fetching' || query.state.dataUpdatedAt >= since);
  if (screenWasFirst) return;
  void queryClient.prefetchInfiniteQuery(feedOptions(FEED_DEFAULT_FILTER, position));
}

/**
 * The photos of the first page of the feed (its default filter, whichever way the key says the position) and
 * of the inbox (« Toutes »), when `query` is one of them and holds data; nothing for any other query.
 */
function firstPagePhotoUrls(query: Query): string[] {
  const data = query.state.data as InfiniteData<unknown, unknown> | undefined;
  const first = data?.pages?.[0];
  if (!first) return [];
  if (matchQuery({ queryKey: [...souvenirKeys.all, 'feed', FEED_DEFAULT_FILTER] }, query)) {
    return feedPhotoUrls(first as FeedPage);
  }
  if (matchQuery({ queryKey: conversationKeys.inbox('All') }, query)) {
    return inboxPhotoUrls(first as ConversationPage);
  }
  return [];
}

/**
 * Downloads the photos the first screens draw as soon as the data is in the query cache: the
 * cards of the first page of the feed and the avatars of the first page of the inbox. It covers
 * the page read by the launch prefetch, the one the screen reads, a refresh, and a page restored
 * from the saved cache (looked at once when `enabled` turns true, then on every update). Never
 * blocks anything, skips what was already prefetched and ignores failures (`prefetchPhotos`).
 */
export function usePrefetchFirstPagePhotos(enabled: boolean): void {
  const queryClient = useQueryClient();
  useEffect(() => {
    if (!enabled) return;
    const cache = queryClient.getQueryCache();
    const prefetch = (query: Query) => prefetchPhotos(firstPagePhotoUrls(query));
    for (const query of cache.getAll()) prefetch(query);
    return cache.subscribe((event) => {
      if (event.type === 'updated' && event.action.type === 'success') prefetch(event.query);
    });
  }, [queryClient, enabled]);
}

/**
 * Starts the prefetches of the launch, once per sign-in: when the session is known and the user is
 * signed in, and the saved cache has been restored (`useIsRestoring`: a query started while
 * restoring would be overwritten by older data, and the queries are paused then). Mount it once,
 * under the providers. It starts nothing while signed out or restoring, and again after a sign-out
 * and a new sign-in (the cache was cleared), never on a re-render or a tab change.
 *
 * The access token is not handled here: the first call that needs a new one refreshes it, and the
 * others share that refresh (`authFetch`); see `useSessionUserSync`, which starts it as soon as the
 * session is known.
 */
export function usePrefetchAtLaunch(): void {
  const queryClient = useQueryClient();
  const restoring = useIsRestoring();
  const { status, user } = useSession();
  const userId = status === 'signedIn' ? (user?.id ?? null) : null;
  const ready = userId !== null && !restoring;
  // Reads the permission and the last known position, never asks and never starts a reading.
  const position = useKnownPosition(ready);
  usePrefetchFirstPagePhotos(ready);
  const started = useRef<{ launch: string | null; feed: string | null; at: number }>({
    launch: null,
    feed: null,
    at: 0,
  });

  useEffect(() => {
    if (userId === null) {
      // Signed out: the next sign-in starts again.
      started.current = { launch: null, feed: null, at: 0 };
      return;
    }
    if (!ready || started.current.launch === userId) return;
    started.current.launch = userId;
    started.current.at = Date.now();
    prefetchLaunchQueries(queryClient);
  }, [queryClient, userId, ready]);

  useEffect(() => {
    if (!ready || !position || started.current.feed === userId) return;
    started.current.feed = userId;
    prefetchFeed(queryClient, position, started.current.at);
  }, [queryClient, userId, ready, position]);
}

/**
 * The detail screens a row can open, each started with the id of the row: call it from `onPressIn`
 * so the request is already in flight when the navigation happens. Without a `QueryClientProvider`
 * (a component rendered alone in a test) every function does nothing. Not called on mere
 * visibility: only a finger going down on a row starts a request.
 */
export interface IntentPrefetch {
  walk(id: string): void;
  dog(id: string): void;
  user(id: string): void;
  organization(id: string): void;
  conversation(id: string): void;
  care(id: string): void;
  careRequest(id: string): void;
}

export function useIntentPrefetch(): IntentPrefetch {
  const queryClient = use(QueryClientContext);
  return useMemo<IntentPrefetch>(
    () => ({
      walk: (id) => void queryClient?.prefetchQuery(walkOptions(id)),
      dog: (id) => void queryClient?.prefetchQuery(dogOptions(id)),
      user: (id) => void queryClient?.prefetchQuery(publicUserOptions(id)),
      organization: (id) => void queryClient?.prefetchQuery(organizationOptions(id)),
      conversation: (id) => void queryClient?.prefetchQuery(conversationOptions(id)),
      care: (id) => void queryClient?.prefetchQuery(careOptions(id)),
      careRequest: (id) => void queryClient?.prefetchQuery(careRequestOptions(id)),
    }),
    [queryClient],
  );
}
