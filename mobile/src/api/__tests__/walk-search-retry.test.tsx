import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react-native';
import type { PropsWithChildren } from 'react';

import { placeParamsAround, usePlaces } from '@/api/places';
import {
  MAP_AUTO_REFRESH_MS,
  searchRefetchInterval,
  STALE_SEARCH_RETRY_MS,
  staleSearchRetryInterval,
  useWalkSearch,
  type WalkSearchParams,
} from '@/api/walks';
import { SessionProvider } from '@/auth';
import { sessionStore } from '@/auth/sessionStore';
import { authResponse, placeResult, walkResult } from '@/test/fixtures';
import { mockApi, ok, problemResponse } from '@/test/mockApi';

describe('a search whose refresh failed over older walks', () => {
  it('tries again on its own only while it shows older walks after a failure', () => {
    expect(staleSearchRetryInterval({ status: 'success', data: [] })).toBe(false);
    expect(staleSearchRetryInterval({ status: 'error', data: undefined })).toBe(false);
    expect(staleSearchRetryInterval({ status: 'pending', data: undefined })).toBe(false);
    expect(staleSearchRetryInterval({ status: 'error', data: [] })).toBe(STALE_SEARCH_RETRY_MS);
  });

  describe('once the API answers again', () => {
    const clients: QueryClient[] = [];
    afterEach(async () => {
      jest.useRealTimers();
      clients.splice(0).forEach((client) => client.clear());
      await act(() => sessionStore.clear());
    });

    it('forgets the failure without waiting for the tab to regain focus', async () => {
      // Fake timers that still move on their own: the interval can be skipped ahead.
      jest.useFakeTimers({ advanceTimers: true });
      let failing = false;
      mockApi({
        'GET /api/v1/walks': () =>
          failing ? problemResponse(503, 'server.error') : ok([walkResult()]),
      });
      await sessionStore.set(authResponse());
      const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
      clients.push(queryClient);
      const wrapper = ({ children }: PropsWithChildren) => (
        <QueryClientProvider client={queryClient}>
          <SessionProvider>{children}</SessionProvider>
        </QueryClientProvider>
      );
      const params: WalkSearchParams = { lat: 47.53, lng: 7.18, radiusKm: 10, limit: 100 };
      const { result } = await renderHook(() => useWalkSearch(params), { wrapper });
      await waitFor(() => expect(result.current.isSuccess).toBe(true));

      failing = true;
      await act(async () => void (await result.current.refetch()));
      await waitFor(() => expect(result.current.isRefetchError).toBe(true));

      // The API is back; nobody touches the screen.
      failing = false;
      await act(async () => void jest.advanceTimersByTime(STALE_SEARCH_RETRY_MS));
      await waitFor(() => expect(result.current.isRefetchError).toBe(false));
      expect(result.current.isSuccess).toBe(true);
    });
  });
});

describe('the periodic refresh of a search', () => {
  it('is a minute for the map, and never started by default', () => {
    expect(MAP_AUTO_REFRESH_MS).toBe(60_000);
    expect(searchRefetchInterval({ status: 'success', data: [] })).toBe(false);
    expect(searchRefetchInterval({ status: 'success', data: [] }, false)).toBe(false);
    expect(searchRefetchInterval({ status: 'pending', data: undefined }, false)).toBe(false);
  });

  it('is the interval asked for while the search is up to date, or has nothing to retry over', () => {
    expect(searchRefetchInterval({ status: 'success', data: [] }, MAP_AUTO_REFRESH_MS)).toBe(
      MAP_AUTO_REFRESH_MS,
    );
    expect(searchRefetchInterval({ status: 'pending', data: undefined }, 5000)).toBe(5000);
    // A failure with nothing to show is not retried over older data: the periodic refresh goes on.
    expect(searchRefetchInterval({ status: 'error', data: undefined }, 5000)).toBe(5000);
  });

  it('gives way to the 30 s retry while a refresh failed over older walks', () => {
    expect(searchRefetchInterval({ status: 'error', data: [] }, MAP_AUTO_REFRESH_MS)).toBe(
      STALE_SEARCH_RETRY_MS,
    );
    expect(searchRefetchInterval({ status: 'error', data: [] })).toBe(STALE_SEARCH_RETRY_MS);
  });

  describe('as the queries use it', () => {
    const clients: QueryClient[] = [];
    afterEach(async () => {
      jest.useRealTimers();
      clients.splice(0).forEach((client) => client.clear());
      await act(() => sessionStore.clear());
    });

    async function setup() {
      jest.useFakeTimers({ advanceTimers: true });
      let failing = false;
      const { calls } = mockApi({
        'GET /api/v1/walks': () =>
          failing ? problemResponse(503, 'server.error') : ok([walkResult()]),
        'GET /api/v1/places': () => ok([placeResult()]),
      });
      await sessionStore.set(authResponse());
      const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
      clients.push(queryClient);
      const wrapper = ({ children }: PropsWithChildren) => (
        <QueryClientProvider client={queryClient}>
          <SessionProvider>{children}</SessionProvider>
        </QueryClientProvider>
      );
      const count = (prefix: string) =>
        calls.filter((c) => c.method === 'GET' && c.path.startsWith(prefix)).length;
      return { wrapper, count, fail: (value: boolean) => (failing = value) };
    }
    const walkParams: WalkSearchParams = { lat: 47.53, lng: 7.18, radiusKm: 10, limit: 100 };
    const placeParams = placeParamsAround({ latitude: 47.53, longitude: 7.18 }, 10, undefined);

    it('searches again every minute when asked to, walks and places', async () => {
      const { wrapper, count } = await setup();
      const walks = await renderHook(
        () => useWalkSearch(walkParams, { autoRefreshMs: MAP_AUTO_REFRESH_MS }),
        { wrapper },
      );
      const places = await renderHook(
        () => usePlaces(placeParams, { autoRefreshMs: MAP_AUTO_REFRESH_MS }),
        { wrapper },
      );
      await waitFor(() => expect(walks.result.current.isSuccess).toBe(true));
      await waitFor(() => expect(places.result.current.isSuccess).toBe(true));
      expect(count('/api/v1/walks')).toBe(1);
      expect(count('/api/v1/places')).toBe(1);

      await act(async () => void jest.advanceTimersByTime(MAP_AUTO_REFRESH_MS));
      await waitFor(() => expect(count('/api/v1/walks')).toBe(2));
      await waitFor(() => expect(count('/api/v1/places')).toBe(2));
    });

    it('does not search again by itself when nothing is asked for', async () => {
      const { wrapper, count } = await setup();
      const walks = await renderHook(() => useWalkSearch(walkParams), { wrapper });
      const places = await renderHook(() => usePlaces(placeParams), { wrapper });
      await waitFor(() => expect(walks.result.current.isSuccess).toBe(true));
      await waitFor(() => expect(places.result.current.isSuccess).toBe(true));

      await act(async () => void jest.advanceTimersByTime(MAP_AUTO_REFRESH_MS * 3));
      expect(count('/api/v1/walks')).toBe(1);
      expect(count('/api/v1/places')).toBe(1);
    });

    it('stops when the option is withdrawn (the screen lost the focus)', async () => {
      const { wrapper, count } = await setup();
      const { result, rerender } = await renderHook(
        (props: { autoRefreshMs: number | false }) => useWalkSearch(walkParams, props),
        { wrapper, initialProps: { autoRefreshMs: MAP_AUTO_REFRESH_MS as number | false } },
      );
      await waitFor(() => expect(result.current.isSuccess).toBe(true));

      await rerender({ autoRefreshMs: false });
      await act(async () => void jest.advanceTimersByTime(MAP_AUTO_REFRESH_MS * 3));
      expect(count('/api/v1/walks')).toBe(1);

      await rerender({ autoRefreshMs: MAP_AUTO_REFRESH_MS });
      await act(async () => void jest.advanceTimersByTime(MAP_AUTO_REFRESH_MS));
      await waitFor(() => expect(count('/api/v1/walks')).toBe(2));
    });

    it('retries a failed refresh after 30 s, not after the minute', async () => {
      const { wrapper, count, fail } = await setup();
      const { result } = await renderHook(
        () => useWalkSearch(walkParams, { autoRefreshMs: MAP_AUTO_REFRESH_MS }),
        { wrapper },
      );
      await waitFor(() => expect(result.current.isSuccess).toBe(true));

      fail(true);
      await act(async () => void jest.advanceTimersByTime(MAP_AUTO_REFRESH_MS));
      await waitFor(() => expect(result.current.isRefetchError).toBe(true));
      const afterFailure = count('/api/v1/walks');

      fail(false);
      await act(async () => void jest.advanceTimersByTime(STALE_SEARCH_RETRY_MS));
      await waitFor(() => expect(result.current.isRefetchError).toBe(false));
      expect(count('/api/v1/walks')).toBe(afterFailure + 1);
    });
  });
});
