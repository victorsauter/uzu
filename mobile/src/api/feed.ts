import { infiniteQueryOptions, useInfiniteQuery, type InfiniteData } from '@tanstack/react-query';

import { roundCoordinate } from '@/lib/geo';

import { api, unwrap } from './client';
import { avatarSource, cardPhotoSource, gridPhotoSource } from './photo';
import { souvenirKeys } from './souvenirs';
import type { FeedFilter, FeedItem, FeedPage, GeoPoint } from './types';

/** Cards per page (the API default): the next page is read at the end of the list. */
export const FEED_PAGE_SIZE = 20;

/**
 * The filter the tab opens on: « Autour de moi » is lit, as in the mock-up M-Fil. Touching the lit
 * chip again goes back to `All`. The launch prefetch reads this one.
 */
export const FEED_DEFAULT_FILTER: FeedFilter = 'Nearby';

/**
 * The feed sits under the souvenirs' root, so a paw, a comment or a new souvenir (which all call
 * `souvenirsChanged`) make it current too. Only whether a position is sent is part of the key: the
 * position itself is never stored, and a small move must not read the feed again.
 */
export const feedKeys = {
  list: (filter: FeedFilter, withPosition: boolean) =>
    [...souvenirKeys.all, 'feed', filter, withPosition] as const,
};

/**
 * `GET /feed`: the news feed, newest first; `next` is opaque and goes back unchanged as `before`.
 * `lat` and `lng` go together from the device position when there is one; without them the API
 * falls back to my area, then to its default point, and the feed still answers. `enabled` holds
 * the first read back until the position is known (or known to be missing). `keyedWithPosition`
 * is what the key says about the position (it follows `position` by default): a position that
 * arrives after the first read goes into the next requests without making the list load again.
 */
export const feedOptions = (
  filter: FeedFilter,
  position: GeoPoint | null,
  keyedWithPosition = position !== null,
) =>
  infiniteQueryOptions({
    queryKey: feedKeys.list(filter, keyedWithPosition),
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam }) =>
      unwrap(
        api.GET('/api/v1/feed', {
          params: {
            query: {
              filter,
              before: pageParam,
              limit: FEED_PAGE_SIZE,
              ...(position
                ? {
                    lat: roundCoordinate(position.latitude),
                    lng: roundCoordinate(position.longitude),
                  }
                : {}),
            },
          },
        }),
      ),
    getNextPageParam: (page) => page?.next ?? undefined,
  });

export function useFeed(
  filter: FeedFilter,
  position: GeoPoint | null,
  enabled = true,
  keyedWithPosition = position !== null,
) {
  return useInfiniteQuery({ ...feedOptions(filter, position, keyedWithPosition), enabled });
}

/**
 * True when the card can be shown: its `kind` is one this app knows (a later version of the API may
 * send a kind this one has never heard of) and the field of that kind is set.
 */
export function isShowableFeedItem(item: FeedItem): boolean {
  switch (item.kind) {
    case 'Souvenir':
      return item.souvenir != null;
    case 'NewWalk':
      return item.walk != null;
    case 'NewDog':
    case 'DogBirthday':
      return item.dog != null;
    case 'CareRequest':
      return item.careRequest != null;
    default:
      return false;
  }
}

/** Stable identity of a card: its kind and what it is about. */
export function feedItemKey(item: FeedItem): string {
  const id = item.souvenir?.id ?? item.walk?.id ?? item.dog?.id ?? item.careRequest?.id ?? '';
  return `${item.kind}:${id}:${item.kind === 'DogBirthday' ? item.occurredAt : ''}`;
}

/**
 * The cards of every loaded page, in order. A card of a kind this version does not know is left out
 * (no hole, no crash), and a card seen twice (a page read again while the feed moves) shows once.
 */
export function feedItems(data: InfiniteData<FeedPage, unknown> | undefined): FeedItem[] {
  const seen = new Set<string>();
  const items: FeedItem[] = [];
  for (const page of data?.pages ?? []) {
    for (const item of page?.items ?? []) {
      if (!isShowableFeedItem(item)) continue;
      const key = feedItemKey(item);
      if (seen.has(key)) continue;
      seen.add(key);
      items.push(item);
    }
  }
  return items;
}

/**
 * The photos a page of cards draws, in the order of the cards: the author's avatar and the
 * thumbnails of a souvenir, the photo of a new or birthday dog, the photo of the first dog of a
 * care request (walks draw none). Missing photos are left out; the originals are not listed: the
 * viewer asks for them when a photo is opened.
 */
export function feedPhotoUrls(page: FeedPage | undefined): string[] {
  const urls: string[] = [];
  for (const item of page?.items ?? []) {
    if (!isShowableFeedItem(item)) continue;
    const add = (url: string | undefined) => {
      if (url) urls.push(url);
    };
    if (item.souvenir) {
      add(avatarSource(item.souvenir.author).uri);
      // One photo is a full-width card (640 px), several are a grid (384 px): as `SouvenirCard` draws them.
      const photos = item.souvenir.photos;
      for (const photo of photos) {
        add((photos.length === 1 ? cardPhotoSource(photo) : gridPhotoSource(photo)).uri);
      }
    } else if (item.dog) {
      add(avatarSource(item.dog).uri);
    } else if (item.careRequest) {
      add(avatarSource(item.careRequest.dogs[0]).uri);
    }
  }
  return urls;
}
