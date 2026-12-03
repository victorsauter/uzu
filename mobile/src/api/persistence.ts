import { createAsyncStoragePersister } from '@tanstack/query-async-storage-persister';
import {
  removeOldestQuery,
  type PersistedClient,
  type Persister,
} from '@tanstack/react-query-persist-client';
import { hashKey, type Query, type QueryKey } from '@tanstack/react-query';
import Constants from 'expo-constants';
import KeyValueStore from 'expo-sqlite/kv-store';

/**
 * The query cache saved on the device and restored at launch (ADR 0063): a
 * restored query is shown at once, then refreshed in the background by the
 * usual rules. Everything about what is saved, for whom, for how long and how it
 * is erased lives in this file; `QueryCacheProvider` only wires it to the session.
 *
 * Stored in the key-value storage of `expo-sqlite`, not encrypted by the app. The
 * session tokens stay in `expo-secure-store` (`src/auth/sessionStore.ts`) and are
 * never part of a query: a test checks the saved payload.
 */

/** A saved cache older than this is discarded at launch; every query's `gcTime` is at least this long. */
export const PERSIST_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * Raise it by hand when the shape of what the queries return changes in a way
 * that an old saved cache would break the screens (a renamed field, a changed
 * query key). A cache saved with another number is discarded at launch.
 */
export const CACHE_SCHEMA_VERSION = 1;

/** Storage key of the saved cache (`uzu.` like the other keys of the app, ADR 0041). */
export const CACHE_STORAGE_KEY = 'uzu.queryCache';

/** Writes are throttled: at most one per second, with the latest state of the cache. */
const WRITE_THROTTLE_MS = 1000;

/**
 * Version key of a saved cache: app version, schema number and the signed-in
 * user. A cache with another key is discarded before anything is shown, so the
 * cache of another account, or of another version of the app, is never restored.
 */
export function cacheBuster(userId: string, appVersion = currentAppVersion()): string {
  return `${appVersion}:${CACHE_SCHEMA_VERSION}:${userId}`;
}

function currentAppVersion(): string {
  try {
    return Constants.expoConfig?.version ?? 'unknown';
  } catch {
    return 'unknown';
  }
}

// ---- What is saved

/** Queries of the first element of their key that are never saved. */
const EXCLUDED_KEY_ROOTS: readonly string[] = [
  // Moderation screens (`src/api/admin.ts`): reports of other people.
  'admin',
  // Search as you type (`src/api/search.ts`): results change with every letter, and are worthless once the screen is closed.
  'search',
  // Keyed by the secret token of an invitation link (`useDogInvitationPreview`).
  'dog-invitations',
];

/** Queries whose key starts with one of these are never saved. */
const EXCLUDED_KEY_PREFIXES: readonly (readonly string[])[] = [
  // Organisations typed by the user (`useOrganizationSearch`).
  ['organizations', 'search'],
  // The address of the calendar feed is a secret (`src/api/calendarFeed.ts`): it must not leave the secure storage's protection.
  ['me', 'calendar-feed'],
];

/** Hashes of the queries an optimistic write holds off the saved cache, with how many writes hold each. */
const heldOffDisk = new Map<string, number>();

/**
 * Keeps these queries out of the saved cache until the returned function is called: what an
 * optimistic write shows before the server answers (`writeOptimistically`) must never be restored
 * after a restart as if it were confirmed. Meanwhile each save leaves them out; an app killed
 * before the answer restores nothing for them, so they are read again. Several writes may hold
 * the same query; it goes back once all of them let it go.
 */
export function keepOffDisk(queryKeys: readonly QueryKey[]): () => void {
  const hashes = queryKeys.map((queryKey) => hashKey(queryKey));
  for (const hash of hashes) heldOffDisk.set(hash, (heldOffDisk.get(hash) ?? 0) + 1);
  let released = false;
  return () => {
    if (released) return;
    released = true;
    for (const hash of hashes) {
      const holders = (heldOffDisk.get(hash) ?? 1) - 1;
      if (holders > 0) heldOffDisk.set(hash, holders);
      else heldOffDisk.delete(hash);
    }
  };
}

/**
 * True when a query goes into the saved cache: it succeeded, it did not opt out
 * with `meta: { persist: false }`, its key is not in the lists above and no
 * optimistic write is waiting for the server about it (`keepOffDisk`). The one
 * place of this rule; to keep a new query out, give it `meta: { persist: false }`.
 */
export function shouldPersistQuery(query: Pick<Query, 'queryKey' | 'state' | 'meta'>): boolean {
  if (query.state.status !== 'success') return false;
  if (query.meta?.persist === false) return false;
  if (heldOffDisk.has(hashKey(query.queryKey))) return false;
  const [root] = query.queryKey;
  if (typeof root === 'string' && EXCLUDED_KEY_ROOTS.includes(root)) return false;
  return !EXCLUDED_KEY_PREFIXES.some((prefix) =>
    prefix.every((part, index) => query.queryKey[index] === part),
  );
}

// ---- Storage and persister

/** What the persistence needs from a key-value storage; `expo-sqlite/kv-store` fits. */
export interface KeyValueStorage {
  getItemAsync(key: string): Promise<string | null>;
  setItemAsync(key: string, value: string): Promise<unknown>;
  removeItemAsync(key: string): Promise<unknown>;
}

export interface QueryCachePersistence {
  /** To give to `persistQueryClientRestore` and `persistQueryClientSubscribe`. */
  persister: Persister;
  /**
   * Erases the saved cache and makes every write that is still waiting or in
   * progress (a throttled write that was scheduled before the clear) end without
   * writing. Never rejects.
   */
  clear(): Promise<void>;
}

/**
 * The first line of what is written carries the `epoch` at which the cache was
 * taken from memory (raised by every `clear()`). A write whose epoch is no longer
 * the current one is dropped, wherever it is: waiting for the throttle, or queued
 * behind another storage operation.
 */
const EPOCH_SEPARATOR = '\n';

export function createQueryCachePersistence(
  storage: KeyValueStorage,
  {
    key = CACHE_STORAGE_KEY,
    throttleMs = WRITE_THROTTLE_MS,
  }: { key?: string; throttleMs?: number } = {},
): QueryCachePersistence {
  let epoch = 0;
  let queue: Promise<unknown> = Promise.resolve();

  /** Storage operations run one after the other, in call order, whatever happens to the previous one. */
  function enqueue<T>(operation: () => Promise<T>): Promise<T> {
    const run = queue.then(operation);
    queue = run.catch(() => undefined);
    return run;
  }

  const inner = createAsyncStoragePersister({
    storage: {
      getItem: (storageKey) => enqueue(() => storage.getItemAsync(storageKey)),
      setItem: (storageKey, stamped) => {
        const separator = stamped.indexOf(EPOCH_SEPARATOR);
        const writeEpoch = Number(stamped.slice(0, separator));
        const value = stamped.slice(separator + 1);
        return enqueue(async () => {
          if (writeEpoch === epoch) await storage.setItemAsync(storageKey, value);
        });
      },
      removeItem: (storageKey) =>
        enqueue(async () => {
          await storage.removeItemAsync(storageKey);
        }),
    },
    key,
    throttleTime: throttleMs,
    serialize: (client) =>
      `${(client as StampedClient).epoch}${EPOCH_SEPARATOR}${JSON.stringify({
        timestamp: client.timestamp,
        buster: client.buster,
        clientState: client.clientState,
      })}`,
    // A save that fails (storage full, a value that cannot be written) is tried again without the oldest query.
    retry: removeOldestQuery,
  });

  const persister: Persister = {
    persistClient: (client) => inner.persistClient({ ...client, epoch } as StampedClient),
    // Read for a user who signed out meanwhile: nothing is restored.
    restoreClient: async () => {
      const readAt = epoch;
      const client = await inner.restoreClient();
      return readAt === epoch ? client : undefined;
    },
    removeClient: async () => {
      await inner.removeClient();
    },
  };

  return {
    persister,
    async clear() {
      epoch += 1;
      try {
        await inner.removeClient();
      } catch {
        // The storage refuses to delete: overwrite with an empty value, which restores as nothing.
        try {
          await enqueue(() => storage.setItemAsync(key, ''));
        } catch (error) {
          if (__DEV__) console.warn('Saved cache: could not be erased', error);
        }
      }
    },
  };
}

type StampedClient = PersistedClient & { epoch: number };

/** The saved cache of the app. */
export const queryCachePersistence = createQueryCachePersistence(KeyValueStore);

/**
 * Erases the saved cache. Called with the in-memory cache clear whenever a
 * session ends: sign-out, a session closed by the API (expired or refused), a
 * deleted account, another account signing in. In development, it is also the way
 * to reset the saved cache by hand.
 */
export function clearPersistedCache(): Promise<void> {
  return queryCachePersistence.clear();
}
