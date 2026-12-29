import {
  dehydrate,
  MutationObserver,
  onlineManager,
  QueryClient,
  type InfiniteData,
} from '@tanstack/react-query';
import { waitFor } from '@testing-library/react-native';
import {
  persistQueryClientRestore,
  persistQueryClientSave,
} from '@tanstack/react-query-persist-client';

import { adminKeys } from '../admin';
import type { KeyValueStorage } from '../cacheStorage';
import { calendarFeedKeys } from '../calendarFeed';
import { messageKeys, MESSAGES_PAGE_SIZE } from '../messages';
import { organizationKeys } from '../organizations';
import {
  cacheBuster,
  CACHE_STORAGE_KEY,
  createQueryCachePersistence,
  PERSIST_MAX_AGE_MS,
  keepOffDisk,
  MAX_SAVED_PAGES,
  MAX_SAVED_QUERIES,
  prepareForSaving,
  shouldPersistMutation,
  shouldPersistQuery,
  type QueryCachePersistence,
} from '../persistence';
import { placeKeys } from '../places';
import { profileKeys } from '../profile';
import { searchKeys } from '../search';
import { walkKeys } from '../walks';
import type { Message } from '../types';

const DAY_MS = 24 * 60 * 60 * 1000;
const USER = 'user-1';

/** In-memory storage; `hold()` makes the next writes wait until `release()`. */
function createStorage() {
  const data = new Map<string, string>();
  let gate: Promise<void> | null = null;
  let open: (() => void) | null = null;
  const writesStarted: string[] = [];
  const storage: KeyValueStorage = {
    getItemAsync: async (key) => data.get(key) ?? null,
    setItemAsync: async (key, value) => {
      writesStarted.push(value);
      await gate;
      data.set(key, value);
    },
    removeItemAsync: async (key) => data.delete(key),
  };
  return {
    storage,
    data,
    writesStarted,
    hold() {
      gate = new Promise<void>((resolve) => (open = resolve));
    },
    release() {
      open?.();
      gate = null;
    },
  };
}

type Setup = ReturnType<typeof createStorage> & { persistence: QueryCachePersistence };

function setup(throttleMs = 0): Setup {
  const fake = createStorage();
  return {
    ...fake,
    persistence: createQueryCachePersistence(fake.storage, { throttleMs }),
  };
}

const newClient = () =>
  new QueryClient({ defaultOptions: { queries: { gcTime: PERSIST_MAX_AGE_MS } } });

const options = (client: QueryClient, persistence: QueryCachePersistence, userId = USER) => ({
  queryClient: client,
  persister: persistence.persister,
  buster: cacheBuster(userId, '1.0.0'),
  maxAge: PERSIST_MAX_AGE_MS,
  dehydrateOptions: {
    shouldDehydrateQuery: shouldPersistQuery,
    shouldDehydrateMutation: shouldPersistMutation,
  },
});

const save = (client: QueryClient, persistence: QueryCachePersistence, userId = USER) =>
  persistQueryClientSave(options(client, persistence, userId));

const restore = (client: QueryClient, persistence: QueryCachePersistence, userId = USER) =>
  persistQueryClientRestore(options(client, persistence, userId));

/** The queries keys inside the payload written to the storage. */
function savedKeys(data: Map<string, string>): unknown[] {
  const payload = JSON.parse(data.get(CACHE_STORAGE_KEY) ?? '{"clientState":{"queries":[]}}') as {
    clientState: { queries: { queryKey: unknown }[] };
  };
  return payload.clientState.queries.map((query) => query.queryKey);
}

describe('saved query cache', () => {
  afterEach(() => jest.restoreAllMocks());

  it('restores what was saved into a new client, as after a restart', async () => {
    const { persistence } = setup();
    const before = newClient();
    before.setQueryData(['me', 'dogs'], [{ id: 'dog-1', name: 'Uzu' }]);
    await save(before, persistence);

    const after = newClient();
    expect(after.getQueryData(['me', 'dogs'])).toBeUndefined();
    await restore(after, persistence);

    expect(after.getQueryData(['me', 'dogs'])).toEqual([{ id: 'dog-1', name: 'Uzu' }]);
    // Restored data is old: the usual rules refresh it.
    expect(after.getQueryState(['me', 'dogs'])?.dataUpdatedAt).toBeGreaterThan(0);
  });

  it('saves only the queries that succeeded', async () => {
    const { persistence, data } = setup();
    const client = newClient();
    client.setQueryData(['ok'], 1);
    await client
      .fetchQuery({
        queryKey: ['failed'],
        queryFn: () => Promise.reject(new Error('x')),
        retry: false,
      })
      .catch(() => {});
    void client.fetchQuery({ queryKey: ['pending'], queryFn: () => new Promise(() => {}) });
    expect(client.getQueryState(['failed'])?.status).toBe('error');
    expect(client.getQueryState(['pending'])?.status).toBe('pending');

    await save(client, persistence);

    expect(savedKeys(data)).toEqual([['ok']]);
  });

  describe('queries that are never saved', () => {
    const excluded: [string, readonly unknown[]][] = [
      ['administration list', adminKeys.list('Open')],
      ['administration report', adminKeys.report('report-1')],
      ['organisations of the administration', adminKeys.organizationList('Pending')],
      ['an organisation of the administration', adminKeys.organization('org-1')],
      ['change requests of the administration', adminKeys.changeRequestList('Pending')],
      ['a change request of the administration', adminKeys.changeRequest('request-1')],
      ['search as you type', searchKeys.query('rex', 47.5, 7.2)],
      ['search without a position', searchKeys.query('rex', null, null)],
      ['organisation search typed by the user', organizationKeys.search('club')],
      ['calendar feed address (a secret)', calendarFeedKeys.feed],
      ['dog invitation (token in the key)', profileKeys.dogInvitation('secret-token')],
    ];
    const included: [string, readonly unknown[]][] = [
      ['my dogs', profileKeys.myDogs],
      ['an organisation page', organizationKeys.detail('org-1')],
      ['my organisations', organizationKeys.mine],
      ['a walk search', ['walks', 'search', { lat: 47.5 }]],
    ];

    it.each(excluded)('%s', async (_name, key) => {
      const { persistence, data } = setup();
      const client = newClient();
      client.setQueryData(key, { value: 1 });
      client.setQueryData(['kept'], 1);
      await save(client, persistence);
      expect(savedKeys(data)).toEqual([['kept']]);
    });

    it.each(included)('%s is saved', async (_name, key) => {
      const { persistence, data } = setup();
      const client = newClient();
      client.setQueryData(key, { value: 1 });
      await save(client, persistence);
      expect(savedKeys(data)).toEqual([key]);
    });

    it('a query with meta persist false', async () => {
      const { persistence, data } = setup();
      const client = newClient();
      await client.fetchQuery({
        queryKey: ['private'],
        queryFn: async () => 1,
        meta: { persist: false },
      });
      await client.fetchQuery({ queryKey: ['public'], queryFn: async () => 1 });
      await save(client, persistence);
      expect(savedKeys(data)).toEqual([['public']]);
    });

    it('rule is the one that dehydration uses', () => {
      const query = (queryKey: unknown[], status: string, meta?: object) =>
        ({ queryKey, state: { status }, meta }) as never;
      expect(shouldPersistQuery(query(['x'], 'success'))).toBe(true);
      expect(shouldPersistQuery(query(['x'], 'pending'))).toBe(false);
      expect(shouldPersistQuery(query(['x'], 'error'))).toBe(false);
      expect(shouldPersistQuery(query(['x'], 'success', { persist: false }))).toBe(false);
      expect(shouldPersistQuery(query(['x'], 'success', { persist: true }))).toBe(true);
    });

    it('a query held by an optimistic write, until every write holding it lets it go', async () => {
      const { persistence, data } = setup();
      const client = newClient();
      client.setQueryData(['walks', 'w-1'], { value: 1 });
      client.setQueryData(['other'], { value: 1 });
      const first = keepOffDisk([['walks', 'w-1']]);
      const second = keepOffDisk([['walks', 'w-1']]);
      await save(client, persistence);
      expect(savedKeys(data)).toEqual([['other']]);

      first();
      first();
      expect(
        shouldPersistQuery({ queryKey: ['walks', 'w-1'], state: { status: 'success' } } as never),
      ).toBe(false);
      second();
      expect(
        shouldPersistQuery({ queryKey: ['walks', 'w-1'], state: { status: 'success' } } as never),
      ).toBe(true);
    });
  });

  describe('is discarded at launch', () => {
    it('when older than 7 days, and erased', async () => {
      const { persistence, data } = setup();
      const client = newClient();
      client.setQueryData(['a'], 1);
      const now = Date.now();
      const clock = jest.spyOn(Date, 'now').mockReturnValue(now - 7 * DAY_MS - 1000);
      await save(client, persistence);
      clock.mockReturnValue(now);

      const after = newClient();
      await restore(after, persistence);

      expect(after.getQueryData(['a'])).toBeUndefined();
      expect(data.has(CACHE_STORAGE_KEY)).toBe(false);
    });

    it('but kept when 6 days old', async () => {
      const { persistence } = setup();
      const client = newClient();
      client.setQueryData(['a'], 1);
      const now = Date.now();
      const clock = jest.spyOn(Date, 'now').mockReturnValue(now - 6 * DAY_MS);
      await save(client, persistence);
      clock.mockReturnValue(now);

      const after = newClient();
      await restore(after, persistence);

      expect(after.getQueryData(['a'])).toBe(1);
    });

    it.each([
      ['another app version', () => cacheBuster(USER, '2.0.0')],
      ['another user', () => cacheBuster('user-2', '1.0.0')],
    ])('when the key is that of %s', async (_name, otherBuster) => {
      const { persistence, data } = setup();
      const client = newClient();
      client.setQueryData(['a'], 1);
      await save(client, persistence);

      const after = newClient();
      await persistQueryClientRestore({ ...options(after, persistence), buster: otherBuster() });

      expect(after.getQueryData(['a'])).toBeUndefined();
      expect(data.has(CACHE_STORAGE_KEY)).toBe(false);
    });

    it('when the schema number is not the same', async () => {
      const { persistence } = setup();
      const client = newClient();
      client.setQueryData(['a'], 1);
      await save(client, persistence);

      const after = newClient();
      await persistQueryClientRestore({
        ...options(after, persistence),
        buster: cacheBuster(USER, '1.0.0').replace(':1:', ':2:'),
      });

      expect(after.getQueryData(['a'])).toBeUndefined();
    });

    it('when it cannot be read', async () => {
      const { persistence, data } = setup();
      data.set(CACHE_STORAGE_KEY, '{ not json');
      jest.spyOn(console, 'error').mockImplementation(() => {});
      jest.spyOn(console, 'warn').mockImplementation(() => {});

      await expect(restore(newClient(), persistence)).rejects.toThrow();

      expect(data.has(CACHE_STORAGE_KEY)).toBe(false);
    });
  });

  describe('clear', () => {
    it('erases the saved cache: nothing is restored afterwards', async () => {
      const { persistence, data } = setup();
      const client = newClient();
      client.setQueryData(['a'], 1);
      await save(client, persistence);
      expect(data.has(CACHE_STORAGE_KEY)).toBe(true);

      await persistence.clear();

      expect(data.has(CACHE_STORAGE_KEY)).toBe(false);
      const after = newClient();
      await restore(after, persistence);
      expect(after.getQueryData(['a'])).toBeUndefined();
    });

    it('overwrites with an empty value when the storage refuses to delete, and never rejects', async () => {
      const { persistence, data, storage } = setup();
      const client = newClient();
      client.setQueryData(['a'], 1);
      await save(client, persistence);
      storage.removeItemAsync = async () => {
        throw new Error('locked');
      };

      await expect(persistence.clear()).resolves.toBeUndefined();

      expect(data.get(CACHE_STORAGE_KEY)).toBe('');
      const after = newClient();
      await restore(after, persistence);
      expect(after.getQueryData(['a'])).toBeUndefined();
    });

    it('is not undone by a write that was still waiting for the throttle', async () => {
      const { persistence, data } = setup(50);
      const client = newClient();
      client.setQueryData(['a'], 1);
      await save(client, persistence); // first write: immediate
      client.setQueryData(['a'], 2);
      const late = save(client, persistence); // second one waits for the throttle
      await persistence.clear();

      await late;

      expect(data.has(CACHE_STORAGE_KEY)).toBe(false);
    });

    it('is not undone by a write that is already in progress', async () => {
      const { persistence, data, writesStarted, hold, release } = setup();
      const client = newClient();
      client.setQueryData(['a'], 1);
      hold();
      const inFlight = save(client, persistence);
      await waitFor(() => expect(writesStarted).toHaveLength(1));

      const cleared = persistence.clear();
      release();
      await Promise.all([inFlight, cleared]);

      // The in-flight write finished, then the clear came after it.
      expect(data.has(CACHE_STORAGE_KEY)).toBe(false);
    });

    it('is not undone by a write queued behind another storage operation', async () => {
      const { persistence, data, writesStarted, hold, release } = setup();
      const client = newClient();
      client.setQueryData(['a'], 1);
      hold();
      const first = save(client, persistence);
      await waitFor(() => expect(writesStarted).toHaveLength(1));
      client.setQueryData(['a'], 2);
      const second = save(client, persistence); // queued behind the first, which is held

      const cleared = persistence.clear();
      release();
      await Promise.all([first, second, cleared]);

      expect(data.has(CACHE_STORAGE_KEY)).toBe(false);
      expect(writesStarted).toHaveLength(1);
    });

    it('lets the next user save again', async () => {
      const { persistence, data } = setup();
      const client = newClient();
      client.setQueryData(['a'], 1);
      await save(client, persistence);
      await persistence.clear();

      const next = newClient();
      next.setQueryData(['b'], 2);
      await save(next, persistence, 'user-2');

      expect(savedKeys(data)).toEqual([['b']]);
    });

    it('stops a restore that was reading when it happened', async () => {
      const { persistence, storage } = setup();
      const client = newClient();
      client.setQueryData(['a'], 1);
      await save(client, persistence);
      const read = storage.getItemAsync;
      let finishRead!: () => void;
      storage.getItemAsync = async (key) => {
        const value = await read(key);
        await new Promise<void>((resolve) => (finishRead = resolve));
        return value;
      };
      const after = newClient();
      const restoring = restore(after, persistence);
      await Promise.resolve();
      await Promise.resolve();

      const cleared = persistence.clear();
      finishRead();
      await Promise.all([restoring, cleared]);

      expect(after.getQueryData(['a'])).toBeUndefined();
    });
  });

  it('never writes anything but the cache of the queries (no session token)', async () => {
    const { persistence, data } = setup();
    const client = newClient();
    client.setQueryData(['me'], { id: USER, displayName: 'Léa' });
    await save(client, persistence);

    const payload = data.get(CACHE_STORAGE_KEY) ?? '';
    expect(Object.keys(JSON.parse(payload))).toEqual(['timestamp', 'buster', 'clientState']);
    expect(payload).not.toMatch(/accessToken|refreshToken/);
  });
});

/** The saved payload, parsed. */
function savedState(data: Map<string, string>) {
  return (
    JSON.parse(data.get(CACHE_STORAGE_KEY)!) as {
      clientState: {
        mutations: unknown[];
        queries: { queryKey: unknown[]; state: { data: unknown; dataUpdatedAt: number } }[];
      };
    }
  ).clientState;
}

const savedQuery = (data: Map<string, string>, key: unknown[]) =>
  savedState(data).queries.find((query) => JSON.stringify(query.queryKey) === JSON.stringify(key));

const walkSearch = (lat: number) => walkKeys.search({ lat, lng: 7.18, radiusKm: 10, limit: 100 });
const placeSearch = (lat: number) => placeKeys.search({ lat, lng: 7.18, radiusKm: 10, limit: 200 });

describe('what is written, bounded', () => {
  describe('map searches (keyed by the rounded coordinates of the map)', () => {
    it('saves only the latest search of each family, so the map still has content at launch', async () => {
      const { persistence, data } = setup();
      const client = newClient();
      // Five pans: each adds an entry; the third one is the most recent.
      [47.1, 47.2, 47.5, 47.3, 47.4].forEach((lat, index) => {
        const updatedAt = Date.now() - (index === 2 ? 0 : 1000 * (index + 1));
        client.setQueryData(walkSearch(lat), [{ id: `walk-${lat}` }], { updatedAt });
        client.setQueryData(placeSearch(lat), [{ id: `place-${lat}` }], { updatedAt });
      });
      client.setQueryData(['me', 'dogs'], []);

      await save(client, persistence);

      const keys = savedKeys(data).map((key) => JSON.stringify(key));
      expect(keys).toHaveLength(3);
      expect(keys).toContain(JSON.stringify(walkSearch(47.5)));
      expect(keys).toContain(JSON.stringify(placeSearch(47.5)));
      expect(keys).toContain(JSON.stringify(['me', 'dogs']));
      // The memory cache is untouched.
      expect(client.getQueryCache().findAll({ queryKey: ['walks', 'search'] })).toHaveLength(5);

      // Restored at launch: the latest map search is there, and is not dropped at once.
      const after = newClient();
      await restore(after, persistence);
      expect(after.getQueryData(walkSearch(47.5))).toEqual([{ id: 'walk-47.5' }]);
      expect(after.getQueryData(placeSearch(47.5))).toEqual([{ id: 'place-47.5' }]);
      expect(after.getQueryCache().find({ queryKey: walkSearch(47.5) })?.gcTime).toBe(
        PERSIST_MAX_AGE_MS,
      );
    });
  });

  describe('infinite queries', () => {
    const page = (n: number) => ({ items: [{ id: `item-${n}` }], next: `cursor-${n}` });
    const pages: InfiniteData<ReturnType<typeof page>, string | undefined> = {
      pages: [page(1), page(2), page(3)],
      pageParams: [undefined, 'cursor-1', 'cursor-2'],
    };

    it('saves the first page only, with its page parameter, and leaves the memory cache whole', async () => {
      const { persistence, data } = setup();
      const client = newClient();
      client.setQueryData(['souvenirs', 'feed', 'All', true], pages);
      const inMemory = client.getQueryData(['souvenirs', 'feed', 'All', true]);

      await save(client, persistence);

      const saved = savedQuery(data, ['souvenirs', 'feed', 'All', true])!.state
        .data as typeof pages;
      expect(MAX_SAVED_PAGES).toBe(1);
      expect(saved.pages).toEqual([page(1)]);
      // `undefined` becomes `null` in JSON, as before this change.
      expect(saved.pageParams).toEqual([null]);
      expect(client.getQueryData(['souvenirs', 'feed', 'All', true])).toBe(inMemory);
      expect(pages.pages).toHaveLength(3);
      expect(pages.pageParams).toHaveLength(3);

      // After a restart the next page is the one after the first.
      const after = newClient();
      await restore(after, persistence);
      const restored = after.getQueryData<typeof pages>(['souvenirs', 'feed', 'All', true])!;
      expect(restored.pages).toHaveLength(1);
      expect(restored.pages[0]!.next).toBe('cursor-1');
    });

    it('leaves a single page as it is', () => {
      const client = newClient();
      client.setQueryData(['souvenirs', 'feed', 'All', true], {
        pages: [page(1)],
        pageParams: [undefined],
      });
      const state = dehydrate(client);
      expect(prepareForSaving(state).queries[0]).toBe(state.queries[0]);
    });
  });

  describe('message threads (ADR 0034: cumulative, oldest first)', () => {
    const messages = (count: number): Message[] =>
      Array.from({ length: count }, (_, index) => ({
        id: `message-${index + 1}`,
        text: `text ${index + 1}`,
        createdAt: new Date(Date.UTC(2026, 11, 1, 10, index)).toISOString(),
      })) as unknown as Message[];

    it.each([
      ['walk', messageKeys.thread('walk-1')],
      ['conversation', messageKeys.conversation('conversation-1')],
    ])(
      'saves the latest messages of a %s thread and says that older ones exist',
      async (_name, key) => {
        const { persistence, data } = setup();
        const client = newClient();
        client.setQueryData(key, { items: messages(120), hasMore: false });

        await save(client, persistence);

        const saved = savedQuery(data, [...key])!.state.data as {
          items: Message[];
          hasMore: boolean;
        };
        expect(saved.items).toHaveLength(MESSAGES_PAGE_SIZE);
        // The most recent messages are kept: the end of the thread.
        expect(saved.items[0]!.id).toBe('message-71');
        expect(saved.items.at(-1)!.id).toBe('message-120');
        expect(saved.hasMore).toBe(true);
        expect(client.getQueryData<{ items: Message[] }>(key)!.items).toHaveLength(120);

        // Restored: "load older" starts from the oldest message kept.
        const after = newClient();
        await restore(after, persistence);
        const restored = after.getQueryData<{ items: Message[]; hasMore: boolean }>(key)!;
        expect(restored.items[0]!.id).toBe('message-71');
        expect(restored.hasMore).toBe(true);
      },
    );

    it('keeps a short thread whole, with its own hasMore', async () => {
      const { persistence, data } = setup();
      const client = newClient();
      const thread = { items: messages(10), hasMore: false };
      client.setQueryData(messageKeys.thread('walk-1'), thread);

      await save(client, persistence);

      expect(savedQuery(data, [...messageKeys.thread('walk-1')])!.state.data).toEqual(thread);
    });
  });

  describe('number of queries', () => {
    it('keeps the most recently updated ones, at most MAX_SAVED_QUERIES', async () => {
      const { persistence, data } = setup();
      const client = newClient();
      const now = Date.now();
      for (let index = 0; index < MAX_SAVED_QUERIES + 50; index++) {
        // `index` 0 is the oldest.
        client.setQueryData(
          ['walks', `walk-${index}`],
          { id: index },
          { updatedAt: now - 10_000 + index },
        );
      }

      await save(client, persistence);

      const keys = savedKeys(data).map((key) => (key as string[])[1]);
      expect(keys).toHaveLength(MAX_SAVED_QUERIES);
      expect(keys).toContain(`walk-${MAX_SAVED_QUERIES + 49}`);
      expect(keys).toContain('walk-50');
      expect(keys).not.toContain('walk-49');
      expect(client.getQueryCache().getAll()).toHaveLength(MAX_SAVED_QUERIES + 50);
    });
  });

  describe('mutations', () => {
    it('are never saved, even paused offline', async () => {
      const { persistence, data } = setup();
      const client = newClient();
      client.setQueryData(['me', 'dogs'], []);
      onlineManager.setOnline(false);
      try {
        new MutationObserver(client, {
          mutationKey: ['me', 'notification-preferences', 'save'],
          scope: { id: 'notification-preferences' },
          mutationFn: () => Promise.resolve('never'),
        }).mutate();
        await waitFor(() =>
          expect(client.getMutationCache().getAll()[0]?.state.isPaused).toBe(true),
        );
        // Without the rule, the library saves the paused mutation.
        expect(dehydrate(client).mutations).toHaveLength(1);

        await save(client, persistence);

        expect(savedState(data).mutations).toEqual([]);
        expect(shouldPersistMutation()).toBe(false);

        // Restored: nothing is waiting in the scope, a later write is not blocked.
        const after = newClient();
        await restore(after, persistence);
        expect(after.getMutationCache().getAll()).toHaveLength(0);
      } finally {
        onlineManager.setOnline(true);
      }
    });
  });
});
