import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderHook, waitFor } from '@testing-library/react-native';
import type { PropsWithChildren } from 'react';

import { sessionStore } from '@/auth/sessionStore';
import { authResponse } from '@/test/fixtures';
import { mockApi, ok } from '@/test/mockApi';

import { createQueryClient } from '../queryClient';
import { useOrganizationSearch } from '../organizations';
import { PERSIST_MAX_AGE_MS, SEARCH_GC_TIME_MS, SHORT_LIVED_FAMILIES } from '../persistence';
import { placeParamsAround, usePlaces } from '../places';
import { useSearch } from '../search';
import { useWalkSearch, type WalkSearchParams } from '../walks';

/**
 * The families whose key follows a continuous input are dropped from memory after 5 minutes: with
 * the 7 days of the saved cache, every pan of the map would stay in memory (and be saved).
 */
describe('searches keyed by a continuous input', () => {
  const clients: QueryClient[] = [];
  afterEach(async () => {
    clients.splice(0).forEach((client) => client.clear());
    await sessionStore.clear();
  });

  async function setup() {
    mockApi({
      'GET /api/v1/walks': () => ok([]),
      'GET /api/v1/places': () => ok([]),
      'GET /api/v1/search': () => ok({ organizations: [], members: [] }),
      'GET /api/v1/organizations': () => ok([]),
    });
    await sessionStore.set(authResponse());
    // The real client of the app: the default `gcTime` is 7 days.
    const queryClient = createQueryClient();
    clients.push(queryClient);
    const wrapper = ({ children }: PropsWithChildren) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );
    return { queryClient, wrapper };
  }

  const gcTimeOf = (queryClient: QueryClient, queryKey: readonly unknown[]) =>
    queryClient.getQueryCache().find({ queryKey })?.gcTime;

  it('keeps everything else 7 days in memory, and these 5 minutes', () => {
    expect(SEARCH_GC_TIME_MS).toBe(5 * 60_000);
    expect(SEARCH_GC_TIME_MS).toBeLessThan(PERSIST_MAX_AGE_MS);
    expect(createQueryClient().getDefaultOptions().queries?.gcTime).toBe(PERSIST_MAX_AGE_MS);
  });

  it('keeps a walk search 5 minutes in memory', async () => {
    const { queryClient, wrapper } = await setup();
    const params: WalkSearchParams = { lat: 47.53, lng: 7.18, radiusKm: 10, limit: 100 };
    const { result } = await renderHook(() => useWalkSearch(params), { wrapper });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(gcTimeOf(queryClient, ['walks', 'search', params])).toBe(SEARCH_GC_TIME_MS);
  });

  it('keeps a place search 5 minutes in memory', async () => {
    const { queryClient, wrapper } = await setup();
    const params = placeParamsAround({ latitude: 47.53, longitude: 7.18 }, 10, undefined);
    const { result } = await renderHook(() => usePlaces(params), { wrapper });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(gcTimeOf(queryClient, ['places', 'search', params])).toBe(SEARCH_GC_TIME_MS);
  });

  it('keeps the search as you type and the organisation search 5 minutes in memory', async () => {
    const { queryClient, wrapper } = await setup();
    const typed = await renderHook(() => useSearch('rex'), { wrapper });
    const organisations = await renderHook(() => useOrganizationSearch('club'), { wrapper });
    await waitFor(() => expect(typed.result.current.isSuccess).toBe(true));
    await waitFor(() => expect(organisations.result.current.isSuccess).toBe(true));

    for (const queryKey of [['search'], ['organizations', 'search']]) {
      const found = queryClient.getQueryCache().findAll({ queryKey });
      expect(found).toHaveLength(1);
      expect(found[0]!.gcTime).toBe(SEARCH_GC_TIME_MS);
    }
  });

  it('lists exactly these families', () => {
    expect(SHORT_LIVED_FAMILIES).toEqual([
      ['walks', 'search'],
      ['places', 'search'],
      ['search'],
      ['organizations', 'search'],
    ]);
  });
});
