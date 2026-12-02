import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react-native';
import type { PropsWithChildren } from 'react';

import { useBlockedUsers, useBlockUser, useUnblockUser } from '@/api/blocks';
import { useCancelCareRequest } from '@/api/care';
import { useDeleteDog, useLeaveDog, useRemoveDogMember } from '@/api/dogs';
import { useAcceptFriendRequest, useRemoveFriend } from '@/api/friends';
import { useDeleteCarerProfile, useSaveCarerProfile } from '@/api/profile';
import { SessionProvider } from '@/auth';
import { refreshAfterNotification } from '@/notifications/NotificationsEffects';
import { carerProfile, testDog } from '@/test/fixtures';
import { mockApi, ok } from '@/test/mockApi';

/**
 * Each write marks stale every view that shows what the server changed on its side (a block ends a
 * friendship, deleting a dog cancels care requests, a published request is a place on the map...).
 */
describe('writes mark the views that show their consequences as stale', () => {
  const clients: QueryClient[] = [];
  afterEach(async () => {
    // TanStack Query notifies the hooks on a timer: let it run inside act.
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    clients.splice(0).forEach((client) => client.clear());
  });

  function setup() {
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false, staleTime: Infinity } },
    });
    clients.push(queryClient);
    const views = {
      walks: ['walks', 'search', { lat: 47.5 }],
      profile: ['users', 'user-1'],
      friends: ['friends', 'list', 'me'],
      conversations: ['conversations', 'list'],
      souvenirs: ['souvenirs', 'user', 'user-1'],
      feed: ['souvenirs', 'feed', 'Friends', true],
      care: ['care', 'me', 'requests', 'Owner', 'Upcoming'],
      candidates: ['care', 'request', 'req-1', 'candidates'],
      places: ['places', 'search', { lat: 47.5 }],
      dogs: ['me', 'dogs'],
      reviews: ['reviews', 'user', 'user-1'],
      blocks: ['me', 'blocks'],
    } as const;
    for (const key of Object.values(views)) queryClient.setQueryData(key, { cached: true });
    // Lists of pages are edited in place by the friend writes: give it the shape they expect.
    queryClient.setQueryData(views.friends, {
      pages: [{ items: [], next: null }],
      pageParams: [undefined],
    });
    const wrapper = ({ children }: PropsWithChildren) => (
      <QueryClientProvider client={queryClient}>
        <SessionProvider>{children}</SessionProvider>
      </QueryClientProvider>
    );
    const stale = (...names: (keyof typeof views)[]) =>
      names.every((name) => queryClient.getQueryState(views[name])?.isInvalidated === true);
    return { queryClient, wrapper, stale };
  }

  it('blocking refreshes the profiles, friends, souvenirs, feed, cares and map', async () => {
    mockApi({ 'POST /api/v1/blocks': () => ok({ user: { id: 'user-1' }, createdAt: '' }) });
    const { wrapper, stale } = setup();
    const { result } = await renderHook(() => useBlockUser(), { wrapper });

    await act(() => result.current.mutateAsync('user-1'));

    expect(stale('blocks', 'walks', 'profile', 'friends', 'conversations')).toBe(true);
    expect(stale('souvenirs', 'feed', 'care', 'candidates', 'places')).toBe(true);
  });

  it('unblocking refreshes the profiles, friends, souvenirs, feed, cares and map', async () => {
    mockApi({ 'DELETE /api/v1/blocks/user-1': () => new Response(null, { status: 204 }) });
    const { wrapper, stale } = setup();
    const { result } = await renderHook(() => useUnblockUser(), { wrapper });

    await act(() => result.current.mutateAsync('user-1'));

    expect(stale('blocks', 'walks', 'profile', 'friends', 'conversations')).toBe(true);
    expect(stale('souvenirs', 'feed', 'care', 'candidates', 'places')).toBe(true);
  });

  it('accepting a friend request refreshes the feed (« Mes amis » filter)', async () => {
    mockApi({ 'POST /api/v1/friend-requests/f-1/accept': () => ok({ id: 'f-1' }) });
    const { wrapper, stale } = setup();
    const { result } = await renderHook(() => useAcceptFriendRequest(), { wrapper });

    await act(() => result.current.mutateAsync('f-1'));

    expect(stale('feed', 'friends', 'profile')).toBe(true);
  });

  it('removing a friend refreshes the feed (« Mes amis » filter)', async () => {
    mockApi({ 'DELETE /api/v1/friends/user-1': () => new Response(null, { status: 204 }) });
    const { wrapper, stale } = setup();
    const { result } = await renderHook(() => useRemoveFriend(), { wrapper });

    await act(() => result.current.mutateAsync('user-1'));

    expect(stale('feed', 'friends', 'profile')).toBe(true);
  });

  it('deleting a dog refreshes the care requests the server cancels or changes', async () => {
    mockApi({ [`DELETE /api/v1/dogs/${testDog.id}`]: () => new Response(null, { status: 204 }) });
    const { wrapper, stale } = setup();
    const { result } = await renderHook(() => useDeleteDog(), { wrapper });

    await act(() => result.current.mutateAsync(testDog.id));

    expect(stale('care', 'candidates')).toBe(true);
  });

  it('leaving a dog refreshes the care requests', async () => {
    mockApi({
      [`DELETE /api/v1/dogs/${testDog.id}/members/me`]: () => new Response(null, { status: 204 }),
    });
    const { wrapper, stale } = setup();
    const { result } = await renderHook(() => useLeaveDog(testDog.id), { wrapper });

    await act(() => result.current.mutateAsync());

    expect(stale('care', 'candidates')).toBe(true);
  });

  it('removing a member of a dog refreshes the care requests', async () => {
    mockApi({
      [`DELETE /api/v1/dogs/${testDog.id}/members/user-1`]: () =>
        new Response(null, { status: 204 }),
    });
    const { wrapper, stale } = setup();
    const { result } = await renderHook(() => useRemoveDogMember(testDog.id), { wrapper });

    await act(() => result.current.mutateAsync('user-1'));

    expect(stale('care', 'candidates')).toBe(true);
  });

  it('a care write refreshes the map', async () => {
    mockApi({ 'POST /api/v1/care-requests/req-1/cancel': () => ok({ id: 'req-1' }) });
    const { wrapper, stale } = setup();
    const { result } = await renderHook(() => useCancelCareRequest('req-1'), { wrapper });

    await act(() => result.current.mutateAsync());

    expect(stale('places', 'care', 'feed')).toBe(true);
  });

  it('saving the carer profile refreshes the map', async () => {
    mockApi({ 'PUT /api/v1/me/carer-profile': () => ok(carerProfile({ showOnMap: true })) });
    const { wrapper, stale } = setup();
    const { result } = await renderHook(() => useSaveCarerProfile(), { wrapper });

    await act(() =>
      result.current.mutateAsync({
        isAvailable: true,
        showOnMap: true,
        careKinds: [],
        places: [],
        acceptedSizes: [],
        housing: null,
        hasEnclosedGarden: false,
        otherAnimals: '',
        usualDays: [],
        note: '',
      }),
    );

    expect(stale('places', 'profile')).toBe(true);
  });

  it('deleting the carer profile refreshes the map', async () => {
    mockApi({ 'DELETE /api/v1/me/carer-profile': () => new Response(null, { status: 204 }) });
    const { wrapper, stale } = setup();
    const { result } = await renderHook(() => useDeleteCarerProfile(), { wrapper });

    await act(() => result.current.mutateAsync());

    expect(stale('places', 'profile')).toBe(true);
  });

  it('a received notification refreshes the dogs and the reviews, with the rest', () => {
    const { queryClient, stale } = setup();

    refreshAfterNotification(queryClient);

    expect(stale('dogs', 'reviews', 'walks', 'care', 'friends', 'souvenirs', 'conversations')).toBe(
      true,
    );
  });
});

describe('the list of blocked people', () => {
  it('asks for 100 people, the API maximum, not its default of 50', async () => {
    const { calls } = mockApi({ 'GET /api/v1/me/blocks': () => ok([]) });
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const wrapper = ({ children }: PropsWithChildren) => (
      <QueryClientProvider client={queryClient}>
        <SessionProvider>{children}</SessionProvider>
      </QueryClientProvider>
    );
    const { result } = await renderHook(() => useBlockedUsers(), { wrapper });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    expect(calls.find((c) => c.path.startsWith('/api/v1/me/blocks'))!.path).toContain('limit=100');
    queryClient.clear();
  });
});
