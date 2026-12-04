import {
  persistQueryClientRestore,
  persistQueryClientSubscribe,
  type PersistQueryClientOptions,
} from '@tanstack/react-query-persist-client';
import { IsRestoringProvider, QueryClientProvider, type QueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState, type PropsWithChildren } from 'react';

import { useSession } from '@/auth';

import {
  cacheBuster,
  PERSIST_MAX_AGE_MS,
  queryCachePersistence,
  shouldPersistMutation,
  shouldPersistQuery,
  type QueryCachePersistence,
} from './persistence';

/**
 * `QueryClientProvider` that saves the cache of the signed-in user on the device
 * and restores it when the session starts (ADR 0063). It sits inside
 * `SessionProvider`: nothing is read before the session, and so the user, is known.
 *
 * - While the cache of a signed-in user is being restored, `useIsRestoring()` is
 *   true: queries stay paused, so none fires and is then overwritten by older
 *   restored data. The root layout keeps the splash screen up for that time (a
 *   read of the storage), so a restored screen appears at once.
 * - Saving starts once the restore is done, and only for a signed-in user.
 * - The saved cache is tied to the user id (through its buster): one that belongs
 *   to another account is discarded before anything is shown.
 * - Ending a session erases the saved cache with the memory cache (`clearPersistedCache`,
 *   called by `AppProviders`). A user replaced by another one, with no sign-out in between,
 *   is handled here.
 *
 * `persistence` is only given by tests.
 */
export function QueryCacheProvider({
  client,
  persistence = queryCachePersistence,
  children,
}: PropsWithChildren<{ client: QueryClient; persistence?: QueryCachePersistence }>) {
  const { user } = useSession();
  const userId = user?.id ?? null;
  const [restoredFor, setRestoredFor] = useState<string | null>(null);
  const previousUserId = useRef<string | null>(null);

  useEffect(() => {
    const previous = previousUserId.current;
    previousUserId.current = userId;
    if (!userId) return;

    // Another account replaces the previous one with no sign-out in between: nothing of it stays.
    if (previous && previous !== userId) {
      client.clear();
      void persistence.clear();
    }

    let cancelled = false;
    let unsubscribe: (() => void) | undefined;
    const options: PersistQueryClientOptions = {
      queryClient: client,
      persister: persistence.persister,
      buster: cacheBuster(userId),
      maxAge: PERSIST_MAX_AGE_MS,
      dehydrateOptions: {
        shouldDehydrateQuery: shouldPersistQuery,
        shouldDehydrateMutation: shouldPersistMutation,
      },
    };
    persistQueryClientRestore(options)
      // A cache that cannot be read is already erased by the library: the app starts as if there was none.
      .catch(() => undefined)
      .then(() => {
        if (cancelled) return;
        unsubscribe = persistQueryClientSubscribe(options);
        setRestoredFor(userId);
      });

    return () => {
      cancelled = true;
      unsubscribe?.();
    };
  }, [client, persistence, userId]);

  // Signed out: the next sign-in, even of the same person, restores again.
  if (userId === null && restoredFor !== null) setRestoredFor(null);

  const isRestoring = userId !== null && restoredFor !== userId;

  return (
    <QueryClientProvider client={client}>
      <IsRestoringProvider value={isRestoring}>{children}</IsRestoringProvider>
    </QueryClientProvider>
  );
}
