import type { InfiniteData } from '@tanstack/react-query';

/** Page of an API list with an opaque cursor: `next` goes back unchanged as `before`. */
export interface Page<T> {
  items: T[];
  next: string | null;
}

/** What the cache holds for such a list: the pages read so far. */
export type Pages<T> = InfiniteData<Page<T>, unknown>;

/**
 * The paging options of a list with an opaque cursor, to spread into `useInfiniteQuery` or
 * `infiniteQueryOptions`: the first page is asked for without a cursor, and there is no next page
 * once `next` is null.
 */
export const cursorPaging = {
  initialPageParam: undefined as string | undefined,
  getNextPageParam: (page: Page<unknown> | undefined) => page?.next ?? undefined,
};

/** The items of every loaded page, in order. */
export function flattenPages<T>(data: Pages<T> | undefined): T[] {
  return data?.pages.flatMap((page) => page?.items ?? []) ?? [];
}
