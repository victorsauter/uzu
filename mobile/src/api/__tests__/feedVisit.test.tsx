import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook } from '@testing-library/react-native';
import type { PropsWithChildren } from 'react';

import {
  FEED_VISIT_MIN_INTERVAL_MS,
  feedVisitKeys,
  postFeedVisit,
  shouldPostFeedVisit,
  useVisitFeed,
} from '@/api/feedVisit';
import { jsonResponse, problemResponse } from '@/test/fixtures';
import { mockApi, ok } from '@/test/mockApi';

describe('shouldPostFeedVisit (30-minute rule)', () => {
  const t0 = 1_700_000_000_000;

  it('posts when no visit was posted yet', () => {
    expect(shouldPostFeedVisit(null, t0)).toBe(true);
  });

  it('does not post less than 30 minutes after the previous visit', () => {
    expect(shouldPostFeedVisit(t0, t0)).toBe(false);
    expect(shouldPostFeedVisit(t0, t0 + FEED_VISIT_MIN_INTERVAL_MS - 1)).toBe(false);
  });

  it('posts again from 30 minutes on', () => {
    expect(shouldPostFeedVisit(t0, t0 + FEED_VISIT_MIN_INTERVAL_MS)).toBe(true);
    expect(shouldPostFeedVisit(t0, t0 + 3 * FEED_VISIT_MIN_INTERVAL_MS)).toBe(true);
  });

  it('posts when the clock went back', () => {
    expect(shouldPostFeedVisit(t0, t0 - 1)).toBe(true);
  });
});

describe('postFeedVisit', () => {
  const position = { latitude: 47.53391234, longitude: 7.18441234 };

  it('sends the rounded position, both coordinates, and returns the answer', async () => {
    const api = mockApi({
      'POST /api/v1/feed/visit': () => ok({ newCount: 3, capped: false }),
    });
    await expect(postFeedVisit(position)).resolves.toEqual({ newCount: 3, capped: false });
    expect(api.calls[0]?.json).toEqual({ lat: 47.5339, lng: 7.1844 });
  });

  it('sends neither coordinate without a position', async () => {
    const api = mockApi({ 'POST /api/v1/feed/visit': () => ok({ newCount: 0, capped: false }) });
    await postFeedVisit(null);
    expect(api.calls[0]?.json).toEqual({});
  });

  it('answers null on a 404 (older API)', async () => {
    mockApi({});
    await expect(postFeedVisit(null)).resolves.toBeNull();
  });

  it('raises other errors', async () => {
    mockApi({ 'POST /api/v1/feed/visit': () => problemResponse(500, 'server_error') });
    await expect(postFeedVisit(null)).rejects.toMatchObject({ status: 500 });
  });
});

describe('useVisitFeed', () => {
  const clients: QueryClient[] = [];
  afterEach(() => {
    clients.splice(0).forEach((client) => client.clear());
    jest.restoreAllMocks();
  });

  function setup() {
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    clients.push(queryClient);
    const wrapper = ({ children }: PropsWithChildren) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );
    return { queryClient, wrapper };
  }

  it('returns { newCount, capped } and remembers when it was posted', async () => {
    const api = mockApi({ 'POST /api/v1/feed/visit': () => ok({ newCount: 20, capped: true }) });
    const { queryClient, wrapper } = setup();
    const { result } = await renderHook(() => useVisitFeed(), { wrapper });

    const visit = await act(() => result.current.mutateAsync({ latitude: 47.5, longitude: 7.2 }));

    expect(visit).toEqual({ newCount: 20, capped: true });
    expect(api.calls).toHaveLength(1);
    expect(queryClient.getQueryData(feedVisitKeys.last)).toMatchObject({
      visit: { newCount: 20, capped: true },
    });
  });

  it('does not post again within 30 minutes and keeps the last count', async () => {
    const now = jest.spyOn(Date, 'now').mockReturnValue(1_700_000_000_000);
    const api = mockApi({ 'POST /api/v1/feed/visit': () => ok({ newCount: 4, capped: false }) });
    const { wrapper } = setup();
    const { result } = await renderHook(() => useVisitFeed(), { wrapper });

    await act(() => result.current.mutateAsync(null));
    now.mockReturnValue(1_700_000_000_000 + FEED_VISIT_MIN_INTERVAL_MS - 1);
    const again = await act(() => result.current.mutateAsync(null));

    expect(again).toEqual({ newCount: 4, capped: false });
    expect(api.calls).toHaveLength(1);

    now.mockReturnValue(1_700_000_000_000 + FEED_VISIT_MIN_INTERVAL_MS);
    await act(() => result.current.mutateAsync(null));
    expect(api.calls).toHaveLength(2);
  });

  it('gives null on a 404, without raising, and does not retry within 30 minutes', async () => {
    const api = mockApi({});
    const { wrapper } = setup();
    const { result } = await renderHook(() => useVisitFeed(), { wrapper });

    expect(await act(() => result.current.mutateAsync(null))).toBeNull();
    expect(await act(() => result.current.mutateAsync(null))).toBeNull();
    expect(api.calls).toHaveLength(1);
    expect(result.current.isError).toBe(false);
  });

  it('gives null on any other error, without raising, and tries again next time', async () => {
    let fail = true;
    const api = mockApi({
      'POST /api/v1/feed/visit': () =>
        fail ? problemResponse(500, 'server_error') : jsonResponse({ newCount: 1, capped: false }),
    });
    const { wrapper } = setup();
    const { result } = await renderHook(() => useVisitFeed(), { wrapper });

    expect(await act(() => result.current.mutateAsync(null))).toBeNull();
    expect(result.current.isError).toBe(false);

    fail = false;
    expect(await act(() => result.current.mutateAsync(null))).toEqual({
      newCount: 1,
      capped: false,
    });
    expect(api.calls).toHaveLength(2);
  });

  it('keeps the last count when a later post fails', async () => {
    const now = jest.spyOn(Date, 'now').mockReturnValue(1_700_000_000_000);
    let fail = false;
    mockApi({
      'POST /api/v1/feed/visit': () =>
        fail ? problemResponse(500, 'server_error') : ok({ newCount: 7, capped: false }),
    });
    const { wrapper } = setup();
    const { result } = await renderHook(() => useVisitFeed(), { wrapper });

    await act(() => result.current.mutateAsync(null));
    fail = true;
    now.mockReturnValue(1_700_000_000_000 + FEED_VISIT_MIN_INTERVAL_MS);
    expect(await act(() => result.current.mutateAsync(null))).toEqual({
      newCount: 7,
      capped: false,
    });
  });
});
