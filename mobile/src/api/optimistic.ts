import type { QueryClient, QueryFilters, QueryKey } from '@tanstack/react-query';

import { keepOffDisk } from './persistence';
import { setDataKeepingRefusal } from './refusals';

/** One part of an optimistic write: the queries it may touch and how their data changes. */
export interface OptimisticPart {
  filters: QueryFilters;
  /** Returns the data unchanged (the same reference) for a query the write does not concern. */
  update: (data: unknown) => unknown;
}

/** What `writeOptimistically` did, to undo it or to let it go once the write is settled. */
export interface OptimisticWrite {
  /** Puts back the data each touched query had before (for `onError`). */
  rollback(): void;
  /**
   * The write is settled (for `onSettled`, after its invalidations): the touched queries go back
   * into the saved cache. Safe to call twice.
   */
  release(): void;
}

interface Touched {
  queryKey: QueryKey;
  previous: unknown;
  updatedAt: number;
}

/**
 * Shows the result of a write before the server answers (`onMutate`): for each part, the queries
 * whose data the update changes are cancelled (a read in flight would overwrite the new state),
 * then set to their new data. Queries the update leaves alone are neither cancelled nor touched.
 *
 * What an optimistic write sets is never taken for confirmed data:
 * - each touched query keeps its previous `dataUpdatedAt`: the new state is no fresher than the
 *   server data it was made from;
 * - the touched queries stay out of the saved cache (`keepOffDisk`) until `release()`: an app
 *   killed before the answer restores the last confirmed data, or nothing, and reads it again,
 *   never the optimistic state. After `rollback()` and the invalidation of `onSettled`, the next
 *   save writes the server's state;
 * - a query the API refused for good stays refused, through the write and its rollback
 *   (`setDataKeepingRefusal`).
 */
export async function writeOptimistically(
  queryClient: QueryClient,
  parts: readonly OptimisticPart[],
): Promise<OptimisticWrite> {
  const concerned = parts.flatMap(({ filters, update }) =>
    queryClient
      .getQueryCache()
      .findAll(filters)
      .filter(
        (query) => query.state.data !== undefined && update(query.state.data) !== query.state.data,
      )
      .map((query) => ({ queryKey: query.queryKey, update })),
  );
  await Promise.all(
    concerned.map(({ queryKey }) => queryClient.cancelQueries({ queryKey, exact: true })),
  );

  const touched: (Touched & { next: unknown })[] = [];
  for (const { queryKey, update } of concerned) {
    const state = queryClient.getQueryState(queryKey);
    if (state?.data === undefined) continue;
    const next = update(state.data);
    if (next === state.data) continue;
    touched.push({ queryKey, previous: state.data, updatedAt: state.dataUpdatedAt, next });
  }
  const release = keepOffDisk(touched.map(({ queryKey }) => queryKey));
  for (const { queryKey, next, updatedAt } of touched) {
    setDataKeepingRefusal(queryClient, queryKey, next, { updatedAt });
  }

  return {
    rollback() {
      for (const { queryKey, previous, updatedAt } of touched) {
        setDataKeepingRefusal(queryClient, queryKey, previous, { updatedAt });
      }
    },
    release,
  };
}
