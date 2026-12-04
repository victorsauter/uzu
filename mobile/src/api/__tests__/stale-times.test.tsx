import { QueryClientProvider, type QueryClient } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react-native';
import type { PropsWithChildren } from 'react';

import { SessionProvider } from '@/auth';
import { testDog, walkDetail } from '@/test/fixtures';
import { mockApi, ok } from '@/test/mockApi';

import { useBlockUser } from '../blocks';
import { useDog, useMyDogs, useUpdateDog } from '../dogs';
import { createQueryClient } from '../queryClient';
import {
  LIVE_STALE_MS,
  OWN_REFERENCE_STALE_MS,
  SHARED_LIST_STALE_MS,
  staleTimeForKey,
} from '../staleTimes';
import type { UpdateDogRequest } from '../types';
import { useMyWalks, useWalk } from '../walks';

describe('the staleTime table', () => {
  it.each([
    [['me', 'dogs'], OWN_REFERENCE_STALE_MS],
    [['dogs', 'dog-1'], OWN_REFERENCE_STALE_MS],
    [['me', 'organizations'], OWN_REFERENCE_STALE_MS],
    [['me', 'carer-profile'], OWN_REFERENCE_STALE_MS],
    [['me', 'notification-preferences'], OWN_REFERENCE_STALE_MS],
    [['me', 'calendar-feed'], OWN_REFERENCE_STALE_MS],
    [['walks', 'search', { lat: 47.5 }], SHARED_LIST_STALE_MS],
    [['places', 'search', { lat: 47.5 }], SHARED_LIST_STALE_MS],
    [['me', 'walks', 'Participant', 'Upcoming'], SHARED_LIST_STALE_MS],
    [['care', 'me', 'cares', 'Owner', 'Upcoming'], SHARED_LIST_STALE_MS],
    [['organizations', 'org-1'], SHARED_LIST_STALE_MS],
    [['souvenirs', 'feed', 'All', true], SHARED_LIST_STALE_MS],
    [['souvenirs', 'user', 'user-1'], SHARED_LIST_STALE_MS],
    [['souvenirs', 'gallery', 'dog', 'dog-1'], SHARED_LIST_STALE_MS],
    [['reviews', 'user', 'user-1'], SHARED_LIST_STALE_MS],
    [['friends', 'suggestions'], SHARED_LIST_STALE_MS],
    [['friends', 'walk-buddies'], SHARED_LIST_STALE_MS],
  ])('%j is fresh for %d ms', (key, staleTime) => {
    expect(staleTimeForKey(key)).toBe(staleTime);
  });

  it.each([
    [['me']],
    [['walks', 'walk-1']],
    [['walks', 'walk-1', 'messages']],
    [['users', 'user-1']],
    [['friends', 'list', 'me']],
    [['friends', 'requests', 'Received']],
    [['conversations', 'unread']],
    [['conversations', 'inbox', 'All']],
    [['me', 'blocks']],
    [['dogs', 'dog-1', 'invitations']],
    [['dogs', 'dog-1', 'buddies']],
    [['organizations', 'org-1', 'members']],
    [['care', 'request', 'req-1']],
    [['souvenirs', 'detail', 's-1']],
    [['admin', 'reports', 'list', 'Open']],
  ])('%j stays live (30 s, as before)', (key) => {
    expect(staleTimeForKey(key)).toBe(LIVE_STALE_MS);
  });
});

describe('the app query client applies the table', () => {
  let queryClient: QueryClient;

  beforeEach(() => {
    queryClient = createQueryClient();
  });

  /** Makes the data of a query look `ms` older, as if that much time had passed since it was read. */
  function age(queryKey: readonly unknown[], ms: number) {
    const query = queryClient.getQueryCache().find({ queryKey, exact: true })!;
    query.setState({ dataUpdatedAt: query.state.dataUpdatedAt - ms });
  }
  afterEach(async () => {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    queryClient.clear();
  });

  const wrapper = ({ children }: PropsWithChildren) => (
    <QueryClientProvider client={queryClient}>
      <SessionProvider>{children}</SessionProvider>
    </QueryClientProvider>
  );

  const reads = (calls: { method: string; path: string }[], path: string) =>
    calls.filter((call) => call.method === 'GET' && call.path === path).length;

  async function mountMyDogs() {
    const view = await renderHook(() => useMyDogs(), { wrapper });
    await waitFor(() => expect(view.result.current.isSuccess).toBe(true));
    return view;
  }

  it('my dogs are not read again on a remount within 5 minutes', async () => {
    const { calls } = mockApi({ 'GET /api/v1/me/dogs': () => ok([testDog]) });
    const first = await mountMyDogs();
    await first.unmount();

    age(['me', 'dogs'], 4 * 60_000);
    const second = await mountMyDogs();
    await second.unmount();
    expect(reads(calls, '/api/v1/me/dogs')).toBe(1);

    age(['me', 'dogs'], 2 * 60_000);
    await mountMyDogs();
    await waitFor(() => expect(reads(calls, '/api/v1/me/dogs')).toBe(2));
  });

  it("the user's own change to a dog makes my dogs and its page read again at once", async () => {
    const { calls } = mockApi({
      'GET /api/v1/me/dogs': () => ok([testDog]),
      [`GET /api/v1/dogs/${testDog.id}`]: () => ok(testDog),
      [`PATCH /api/v1/dogs/${testDog.id}`]: () => ok({ ...testDog, name: 'Nala' }),
    });
    const views = await renderHook(() => ({ mine: useMyDogs(), dog: useDog(testDog.id) }), {
      wrapper,
    });
    await waitFor(() => expect(views.result.current.dog.isSuccess).toBe(true));
    await waitFor(() => expect(views.result.current.mine.isSuccess).toBe(true));
    await views.unmount();

    const editor = await renderHook(() => useUpdateDog(testDog.id), { wrapper });
    age(['me', 'dogs'], 60_000);
    age(['dogs', testDog.id], 60_000);
    await act(() => editor.result.current.mutateAsync({ name: 'Nala' } as UpdateDogRequest));
    await editor.unmount();

    // Within the 5 minutes, but the write made both stale: the next screen reads them again.
    const again = await renderHook(() => ({ mine: useMyDogs(), dog: useDog(testDog.id) }), {
      wrapper,
    });
    await waitFor(() => expect(reads(calls, '/api/v1/me/dogs')).toBe(2));
    await waitFor(() => expect(reads(calls, `/api/v1/dogs/${testDog.id}`)).toBe(2));
    await again.unmount();
  });

  it('blocking someone makes the dog pages stale (a dog of theirs is hidden)', async () => {
    mockApi({
      [`GET /api/v1/dogs/${testDog.id}`]: () => ok(testDog),
      'POST /api/v1/blocks': () => ok({ user: { id: 'user-2' }, createdAt: '' }),
    });
    const dog = await renderHook(() => useDog(testDog.id), { wrapper });
    await waitFor(() => expect(dog.result.current.isSuccess).toBe(true));
    await dog.unmount();
    const block = await renderHook(() => useBlockUser(), { wrapper });

    await act(() => block.result.current.mutateAsync('user-2'));

    expect(queryClient.getQueryState(['dogs', testDog.id])?.isInvalidated).toBe(true);
  });

  it('a walk stays live (30 s) and my walks wait a minute', async () => {
    const walk = walkDetail();
    const { calls } = mockApi({
      [`GET /api/v1/walks/${walk.id}`]: () => ok(walk),
      'GET /api/v1/me/walks': () => ok([]),
    });
    const mount = async () => {
      const view = await renderHook(
        () => ({ walk: useWalk(walk.id), mine: useMyWalks('Participant', 'Upcoming') }),
        { wrapper },
      );
      await waitFor(() => expect(view.result.current.walk.isSuccess).toBe(true));
      await waitFor(() => expect(view.result.current.mine.isSuccess).toBe(true));
      return view;
    };
    await (await mount()).unmount();

    age(['walks', walk.id], 40_000);
    age(['me', 'walks', 'Participant', 'Upcoming'], 40_000);
    await (await mount()).unmount();
    await waitFor(() => expect(reads(calls, `/api/v1/walks/${walk.id}`)).toBe(2));
    expect(reads(calls, '/api/v1/me/walks?role=Participant&when=Upcoming')).toBe(1);

    age(['me', 'walks', 'Participant', 'Upcoming'], 30_000);
    await mount();
    await waitFor(() =>
      expect(reads(calls, '/api/v1/me/walks?role=Participant&when=Upcoming')).toBe(2),
    );
  });
});
