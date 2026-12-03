import { dehydrate, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react-native';
import type { PropsWithChildren } from 'react';

import { SessionProvider } from '@/auth';
import {
  otherUser,
  participant,
  problemResponse,
  publicUser,
  souvenir,
  testDog,
  testUser,
  walkDetail,
  walkResult,
} from '@/test/fixtures';
import { mockApi, ok, type MockRequest } from '@/test/mockApi';

import {
  preferenceKeys,
  useNotificationPreferences,
  useUpdateNotificationPreferences,
} from '../notifications';
import { useAcceptFriendRequest, useFriendRequests, useIgnoreFriendRequest } from '../friends';
import { shouldPersistQuery } from '../persistence';
import { usePublicUser } from '../profile';
import { useSetPaw, useSouvenir } from '../souvenirs';
import type { FriendRequest, MyWalk, Souvenir, WalkDetail } from '../types';
import { useCancelRegistration, useMyWalks, useWalk } from '../walks';

/** A response the test sends when it wants, to look at the screen while the write is in flight. */
function deferred() {
  let send!: (response: Response) => void;
  const response = new Promise<Response>((resolve) => {
    send = resolve;
  });
  return { response, send };
}

const noContent = () => new Response(null, { status: 204 });

/** Reads that wait until the test opens the gate, to look at the screen between a rollback and the read. */
function gate() {
  let open!: () => void;
  const opened = new Promise<void>((resolve) => {
    open = resolve;
  });
  return {
    open,
    after: (answer: () => Response) => async () => {
      await opened;
      return answer();
    },
  };
}

let queryClient: QueryClient;
beforeEach(() => {
  queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: Infinity }, mutations: { retry: false } },
  });
  queryClient.setQueryData(['me'], testUser);
});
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

/** True when the query would go into the saved cache now. */
const persisted = (queryKey: readonly unknown[]) =>
  dehydrate(queryClient, { shouldDehydrateQuery: shouldPersistQuery }).queries.some(
    (query) => JSON.stringify(query.queryKey) === JSON.stringify(queryKey),
  );

describe('cancelling a registration is shown at once', () => {
  const WALK = 'walk-1';
  const detailKey = ['walks', WALK];
  const mineKey = ['me', 'walks', 'Participant', 'Upcoming'];
  const otherKey = ['walks', 'walk-2'];
  const registered = walkDetail({
    id: WALK,
    acceptedDogsCount: 3,
    myRegistrations: [{ id: 'reg-1', dogId: testDog.id, status: 'Accepted' }],
    myDogsRegistrations: [
      { id: 'reg-1', dogId: testDog.id, status: 'Accepted', registeredBy: testUser },
    ],
    participants: [
      participant(testDog, 'reg-1', { ...otherUser, id: testUser.id }),
      participant(testDog, 'reg-9'),
    ],
  });
  const myRow: MyWalk = {
    ...walkResult({ id: WALK, acceptedDogsCount: 3 }),
    myRegistrations: [{ id: 'reg-1', dogId: testDog.id, status: 'Accepted' }],
  };

  /** `refused`: the server keeps the registration, and its reads wait for `reads.open()`. */
  function setup(
    answer: (call: MockRequest) => Response | Promise<Response>,
    refused?: ReturnType<typeof gate>,
  ) {
    queryClient.setQueryData(detailKey, registered);
    queryClient.setQueryData(mineKey, [myRow]);
    queryClient.setQueryData(otherKey, walkDetail({ id: 'walk-2' }));
    const cancelled = walkDetail({
      id: WALK,
      acceptedDogsCount: 1,
      myRegistrations: [{ id: 'reg-1', dogId: testDog.id, status: 'Cancelled' }],
    });
    return mockApi({
      [`DELETE /api/v1/walks/${WALK}/registrations/reg-1`]: answer,
      [`GET /api/v1/walks/${WALK}`]: refused
        ? refused.after(() => ok({ ...registered, acceptedDogsCount: 4 }))
        : () => ok(cancelled),
      'GET /api/v1/me/walks': refused ? refused.after(() => ok([myRow])) : () => ok([]),
    });
  }

  it('the walk and my row show it cancelled before the answer, then the server state', async () => {
    const pending = deferred();
    setup(() => pending.response);
    const { result } = await renderHook(
      () => ({
        walk: useWalk(WALK),
        mine: useMyWalks('Participant', 'Upcoming'),
        write: useCancelRegistration(WALK),
      }),
      { wrapper },
    );

    await act(async () => {
      result.current.write.mutate('reg-1');
    });

    await waitFor(() =>
      expect(queryClient.getQueryData<WalkDetail>(detailKey)?.myRegistrations[0]?.status).toBe(
        'Cancelled',
      ),
    );
    const shown = queryClient.getQueryData<WalkDetail>(detailKey)!;
    expect(shown.acceptedDogsCount).toBe(2);
    expect(shown.participants.map((p) => p.registrationId)).toEqual(['reg-9']);
    expect(shown.myDogsRegistrations).toEqual([]);
    const row = queryClient.getQueryData<MyWalk[]>(mineKey)![0]!;
    expect(row.myRegistrations[0]!.status).toBe('Cancelled');
    expect(row.acceptedDogsCount).toBe(2);
    // Not confirmed: kept out of the saved cache while the server has not answered.
    expect(persisted(detailKey) || persisted(mineKey)).toBe(false);
    expect(persisted(otherKey)).toBe(true);

    await act(async () => pending.send(noContent()));

    // The walk is read again: the server's numbers replace the ones worked out here.
    await waitFor(() =>
      expect(queryClient.getQueryData<WalkDetail>(detailKey)?.acceptedDogsCount).toBe(1),
    );
    expect(persisted(detailKey)).toBe(true);
    expect(queryClient.getQueryState(otherKey)?.isInvalidated).toBe(false);
  });

  it('a refusal puts the walk and my row back, then shows what the server says', async () => {
    const pending = deferred();
    const reads = gate();
    setup(() => pending.response, reads);
    const { result } = await renderHook(
      () => ({
        walk: useWalk(WALK),
        mine: useMyWalks('Participant', 'Upcoming'),
        write: useCancelRegistration(WALK),
      }),
      { wrapper },
    );

    await act(async () => {
      result.current.write.mutate('reg-1');
    });
    await waitFor(() =>
      expect(queryClient.getQueryData<WalkDetail>(detailKey)?.acceptedDogsCount).toBe(2),
    );
    // The server refuses (the walk has started): the GET then reads what it says.
    await act(async () => pending.send(problemResponse(409, 'walk.not_open')));

    await waitFor(() => expect(result.current.write.isError).toBe(true));
    // Rolled back at once, before any read: what the screen showed before the tap.
    expect(queryClient.getQueryData<WalkDetail>(detailKey)).toEqual(registered);
    expect(queryClient.getQueryData<MyWalk[]>(mineKey)?.[0]?.myRegistrations[0]?.status).toBe(
      'Accepted',
    );
    // Back in the saved cache, with the stale mark that makes it read again after a restart.
    expect(persisted(mineKey) && persisted(detailKey)).toBe(true);
    expect(queryClient.getQueryState(detailKey)?.isInvalidated).toBe(true);

    await act(async () => reads.open());

    await waitFor(() =>
      expect(queryClient.getQueryData<WalkDetail>(detailKey)?.acceptedDogsCount).toBe(4),
    );
  });
});

describe('answering a friend request is shown at once', () => {
  const request: FriendRequest = {
    id: 'f-1',
    direction: 'Received',
    user: otherUser,
    message: null,
    createdAt: '2026-12-01T10:00:00Z',
  };
  const other: FriendRequest = { ...request, id: 'f-2', user: { ...otherUser, id: 'user-3' } };
  const requestsKey = ['friends', 'requests', 'Received'];
  const profileKey = ['users', otherUser.id];
  const requestsOf = () =>
    queryClient
      .getQueryData<{ pages: { items: FriendRequest[] }[] }>(requestsKey)!
      .pages.flatMap((page) => page.items.map((item) => item.id));

  /** `refused`: the server keeps the request, and its reads wait for `reads.open()`. */
  function setup(
    path: string,
    answer: () => Response | Promise<Response>,
    refused?: ReturnType<typeof gate>,
  ) {
    queryClient.setQueryData(requestsKey, {
      pages: [{ items: [request, other], next: null }],
      pageParams: [undefined],
    });
    queryClient.setQueryData(
      profileKey,
      publicUser({ friendshipState: 'RequestReceived', friendshipId: 'f-1' }),
    );
    if (refused) {
      return mockApi({
        [`POST ${path}`]: answer,
        'GET /api/v1/me/friend-requests': refused.after(() =>
          ok({ items: [{ ...request, message: 'Toujours là' }, other], next: null }),
        ),
        [`GET /api/v1/users/${otherUser.id}`]: refused.after(() =>
          ok(publicUser({ friendshipState: 'RequestReceived', friendshipId: 'f-1' })),
        ),
      });
    }
    return mockApi({
      [`POST ${path}`]: answer,
      'GET /api/v1/me/friend-requests': () => ok({ items: [other], next: null }),
      [`GET /api/v1/users/${otherUser.id}`]: () =>
        ok(publicUser({ friendshipState: 'Friend', friendshipId: 'f-1', friendCount: 1 })),
    });
  }

  it('accepting: the request leaves the list and the profile says « Ami » before the answer', async () => {
    const pending = deferred();
    setup('/api/v1/friend-requests/f-1/accept', () => pending.response);
    const { result } = await renderHook(
      () => ({
        requests: useFriendRequests('Received'),
        profile: usePublicUser(otherUser.id),
        write: useAcceptFriendRequest(),
      }),
      { wrapper },
    );

    await act(async () => {
      result.current.write.mutate('f-1');
    });

    await waitFor(() => expect(requestsOf()).toEqual(['f-2']));
    expect(queryClient.getQueryData<{ friendshipState: string }>(profileKey)?.friendshipState).toBe(
      'Friend',
    );
    expect(persisted(requestsKey) || persisted(profileKey)).toBe(false);

    await act(async () => pending.send(ok({ id: 'f-1' })));

    await waitFor(() =>
      expect(queryClient.getQueryData<{ friendCount: number }>(profileKey)?.friendCount).toBe(1),
    );
    expect(persisted(profileKey)).toBe(true);
  });

  it('a refused acceptance: the request and the profile come back, then the server state', async () => {
    const pending = deferred();
    const reads = gate();
    setup('/api/v1/friend-requests/f-1/accept', () => pending.response, reads);
    const { result } = await renderHook(
      () => ({
        requests: useFriendRequests('Received'),
        profile: usePublicUser(otherUser.id),
        write: useAcceptFriendRequest(),
      }),
      { wrapper },
    );

    await act(async () => {
      result.current.write.mutate('f-1');
    });
    await waitFor(() => expect(requestsOf()).toEqual(['f-2']));
    await act(async () => pending.send(problemResponse(500)));

    await waitFor(() => expect(result.current.write.isError).toBe(true));
    // Rolled back at once, before any read: what the screen showed before the tap.
    expect(requestsOf()).toEqual(['f-1', 'f-2']);
    expect(queryClient.getQueryData<{ friendshipState: string }>(profileKey)?.friendshipState).toBe(
      'RequestReceived',
    );
    expect(persisted(requestsKey) && persisted(profileKey)).toBe(true);

    await act(async () => reads.open());

    await waitFor(() =>
      expect(
        queryClient.getQueryData<{ pages: { items: FriendRequest[] }[] }>(requestsKey)?.pages[0]
          ?.items[0]?.message,
      ).toBe('Toujours là'),
    );
  });

  it('ignoring: the request leaves the list at once and comes back on a refusal', async () => {
    const pending = deferred();
    const reads = gate();
    setup('/api/v1/friend-requests/f-1/ignore', () => pending.response, reads);
    const { result } = await renderHook(
      () => ({
        requests: useFriendRequests('Received'),
        profile: usePublicUser(otherUser.id),
        write: useIgnoreFriendRequest(),
      }),
      { wrapper },
    );

    await act(async () => {
      result.current.write.mutate('f-1');
    });
    await waitFor(() => expect(requestsOf()).toEqual(['f-2']));
    expect(queryClient.getQueryData<{ friendshipState: string }>(profileKey)?.friendshipState).toBe(
      'None',
    );

    await act(async () => pending.send(problemResponse(500)));

    await waitFor(() => expect(result.current.write.isError).toBe(true));
    expect(requestsOf()).toEqual(['f-1', 'f-2']);
    expect(queryClient.getQueryData<{ friendshipState: string }>(profileKey)?.friendshipState).toBe(
      'RequestReceived',
    );
    await act(async () => reads.open());
  });
});

describe('a paw is shown at once in every view of the souvenir', () => {
  const detailKey = ['souvenirs', 'detail', 's-1'];
  const listKey = ['souvenirs', 'user', otherUser.id];
  const feedKey = ['souvenirs', 'feed', 'All', true];
  const otherKey = ['souvenirs', 'detail', 's-2'];

  function setup(answer: () => Response | Promise<Response>) {
    const first = souvenir({ id: 's-1', pawCount: 2 });
    queryClient.setQueryData(detailKey, first);
    queryClient.setQueryData(otherKey, souvenir({ id: 's-2', pawCount: 5 }));
    queryClient.setQueryData(listKey, { pages: [{ items: [first], next: null }], pageParams: [] });
    queryClient.setQueryData(feedKey, {
      pages: [{ items: [{ kind: 'Souvenir', souvenir: first }], next: null }],
      pageParams: [],
    });
    return mockApi({
      'PUT /api/v1/souvenirs/s-1/paw': answer,
      'GET /api/v1/souvenirs/s-1': () => ok(souvenir({ id: 's-1', pawCount: 7, pawedByMe: true })),
    });
  }
  const detail = () => queryClient.getQueryData<Souvenir>(detailKey)!;
  const inList = () =>
    queryClient.getQueryData<{ pages: { items: Souvenir[] }[] }>(listKey)!.pages[0]!.items[0]!;
  const inFeed = () =>
    queryClient.getQueryData<{ pages: { items: { souvenir: Souvenir }[] }[] }>(feedKey)!.pages[0]!
      .items[0]!.souvenir;

  it('detail, list and feed before the answer, then the server count', async () => {
    const pending = deferred();
    setup(() => pending.response);
    const { result } = await renderHook(
      () => ({ souvenir: useSouvenir('s-1'), write: useSetPaw('s-1') }),
      { wrapper },
    );

    await act(async () => {
      result.current.write.mutate(true);
    });

    await waitFor(() => expect(detail().pawedByMe).toBe(true));
    for (const shown of [detail(), inList(), inFeed()]) {
      expect([shown.pawedByMe, shown.pawCount]).toEqual([true, 3]);
    }
    expect(queryClient.getQueryData<Souvenir>(otherKey)?.pawCount).toBe(5);
    expect(persisted(detailKey) || persisted(feedKey)).toBe(false);

    await act(async () => pending.send(noContent()));

    await waitFor(() => expect(detail().pawCount).toBe(7));
    expect(persisted(detailKey)).toBe(true);
  });

  it('a refusal puts every view back', async () => {
    const pending = deferred();
    setup(() => pending.response);
    const { result } = await renderHook(
      () => ({ souvenir: useSouvenir('s-1'), write: useSetPaw('s-1') }),
      { wrapper },
    );

    await act(async () => {
      result.current.write.mutate(true);
    });
    await waitFor(() => expect(inFeed().pawedByMe).toBe(true));
    await act(async () => pending.send(problemResponse(500)));

    await waitFor(() => expect(result.current.write.isError).toBe(true));
    expect([inList().pawedByMe, inList().pawCount]).toEqual([false, 2]);
    expect([inFeed().pawedByMe, inFeed().pawCount]).toEqual([false, 2]);
  });
});

describe('a notification preference is shown at once, and not saved before the server confirms it', () => {
  const key = preferenceKeys.all;
  const before = {
    registrations: true,
    walkChanges: true,
    messages: true,
    reminders: true,
    social: true,
    care: true,
  };
  const dehydrated = () =>
    dehydrate(queryClient, { shouldDehydrateQuery: shouldPersistQuery }).queries.find(
      (query) => JSON.stringify(query.queryKey) === JSON.stringify(key),
    )?.state.data as typeof before | undefined;

  function setup(answer: () => Promise<Response>) {
    mockApi({
      'GET /api/v1/me/notification-preferences': () => ok(before),
      'PUT /api/v1/me/notification-preferences': answer,
    });
  }

  it('keeps the unconfirmed value out of the saved cache while the request is pending, then saves the server value', async () => {
    const pending = deferred();
    setup(() => pending.response);
    const { result } = await renderHook(
      () => ({ read: useNotificationPreferences(), write: useUpdateNotificationPreferences() }),
      { wrapper },
    );
    await waitFor(() => expect(result.current.read.isSuccess).toBe(true));
    expect(dehydrated()?.messages).toBe(true);

    await act(async () => {
      result.current.write.mutate({ messages: false });
    });

    await waitFor(() => expect(queryClient.getQueryData<typeof before>(key)?.messages).toBe(false));
    // An app killed now restores nothing for it, not the unconfirmed « false ».
    expect(dehydrated()).toBeUndefined();

    await act(async () => pending.send(ok({ ...before, messages: false })));
    await waitFor(() => expect(result.current.write.isSuccess).toBe(true));
    expect(dehydrated()?.messages).toBe(false);
  });

  it('a refusal puts the previous values back, and they are saved again', async () => {
    const pending = deferred();
    setup(() => pending.response);
    const { result } = await renderHook(
      () => ({ read: useNotificationPreferences(), write: useUpdateNotificationPreferences() }),
      { wrapper },
    );
    await waitFor(() => expect(result.current.read.isSuccess).toBe(true));

    await act(async () => {
      result.current.write.mutate({ messages: false });
    });
    await waitFor(() => expect(queryClient.getQueryData<typeof before>(key)?.messages).toBe(false));
    expect(dehydrated()).toBeUndefined();

    await act(async () => pending.send(problemResponse(500)));
    await waitFor(() => expect(result.current.write.isError).toBe(true));

    expect(queryClient.getQueryData(key)).toEqual(before);
    expect(dehydrated()).toEqual(before);
  });

  it('two quick changes: nothing is saved until both are settled', async () => {
    const first = deferred();
    const second = deferred();
    const answers = [first, second];
    setup(() => answers.shift()!.response);
    const { result } = await renderHook(
      () => ({ read: useNotificationPreferences(), write: useUpdateNotificationPreferences() }),
      { wrapper },
    );
    await waitFor(() => expect(result.current.read.isSuccess).toBe(true));

    await act(async () => {
      result.current.write.mutate({ messages: false });
      result.current.write.mutate({ social: false });
    });
    await waitFor(() => expect(queryClient.getQueryData<typeof before>(key)?.social).toBe(false));

    await act(async () => first.send(ok({ ...before, messages: false })));
    await waitFor(() => expect(answers).toHaveLength(0));
    // The second request is still on its way: its values are not confirmed.
    expect(dehydrated()).toBeUndefined();

    await act(async () => second.send(ok({ ...before, messages: false, social: false })));
    await waitFor(() => expect(dehydrated()?.social).toBe(false));
    expect(dehydrated()?.messages).toBe(false);
  });
});
