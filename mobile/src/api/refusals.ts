import { QueryCache } from '@tanstack/react-query';

import { isDefinitiveError } from './errors';

/**
 * The cached data whose last read was refused for good, with the time that data was received: the
 * same object received again (a read that succeeded, a write to the cache) is no longer refused.
 */
const refusedData = new WeakMap<object, number>();

/** The query cache of the app: it notes which cached data the API then refused for good. */
export function createQueryCache(): QueryCache {
  return new QueryCache({
    onError: (error, query) => {
      const { data, dataUpdatedAt } = query.state;
      if (isDefinitiveError(error) && typeof data === 'object' && data !== null) {
        refusedData.set(data, dataUpdatedAt);
      }
    },
  });
}

/**
 * True when what a query holds must no longer be shown: its thing is gone, hidden by a block or
 * closed to me (`isDefinitiveError`). It stays true when the next read fails for a passing reason
 * (429, network, 5xx), which says nothing about access; only a read that succeeds ends it.
 */
export function isRefusedForGood(query: {
  error: unknown;
  data: unknown;
  dataUpdatedAt: number;
}): boolean {
  const { error, data, dataUpdatedAt } = query;
  if (error === null) return false;
  if (isDefinitiveError(error)) return true;
  return typeof data === 'object' && data !== null && refusedData.get(data) === dataUpdatedAt;
}
