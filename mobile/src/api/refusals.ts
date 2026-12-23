import { QueryCache, type QueryClient, type QueryKey } from '@tanstack/react-query';
import { useState } from 'react';

import { isDefinitiveError } from './errors';

/**
 * By query that holds data, its last definitive error, with the number of times its data had been
 * received by then: the refusal stands as long as that number does not change (ADR 0079).
 */
const refusals = new WeakMap<object, { error: unknown; dataUpdateCount: number }>();

/**
 * The query cache of the app: once the API refused for good what a query holds, that error stays
 * the query's error until its data is received again. A later read that fails for a passing reason
 * (429, network, 5xx) says nothing about access, so it does not replace the refusal.
 */
export function createQueryCache(): QueryCache {
  return new QueryCache({
    onError: (error, query) => {
      const { data, dataUpdateCount } = query.state;
      if (data === undefined) return;
      if (isDefinitiveError(error)) {
        refusals.set(query, { error, dataUpdateCount });
        return;
      }
      const refusal = refusals.get(query);
      if (refusal?.dataUpdateCount === dataUpdateCount) query.setState({ error: refusal.error });
    },
  });
}

/**
 * True when what a query holds must no longer be shown: its thing is gone, hidden by a block or
 * closed to me (`isDefinitiveError`). It stays true until the data is received again, by a read or
 * by a write whose answer is the thing itself.
 */
export function isRefusedForGood(query: { error: unknown }): boolean {
  return isDefinitiveError(query.error);
}

/**
 * `setQueryData` for a write that does not prove the thing can be read (an optimistic write, its
 * rollback, the friendship shown on a profile). `setQueryData` alone would clear the error of a
 * query refused for good and bring back what it holds; here the data changes and the refusal stays.
 */
export function setDataKeepingRefusal(
  queryClient: QueryClient,
  queryKey: QueryKey,
  data: unknown,
  options?: { updatedAt?: number },
): void {
  const query = queryClient.getQueryCache().find({ queryKey });
  if (query && isRefusedForGood(query.state)) query.setState({ data });
  else queryClient.setQueryData(queryKey, data, options);
}

/**
 * For the gate of a form about one thing, next to `query.isLoadingError`: true when the thing was
 * already refused for good when the form opened, or is refused by the read that opening it started.
 * Once the form is open on a thing that could be read, a refusal no longer replaces it: what was
 * typed stays, and the next save says why it is refused.
 */
export function useRefusedAtOpening(query: {
  data: unknown;
  error: unknown;
  isFetching: boolean;
}): boolean {
  const [opened, setOpened] = useState(false);
  const refused = isRefusedForGood(query);
  if (!opened && query.data !== undefined && !query.isFetching && !refused) setOpened(true);
  return !opened && refused;
}
