import { QueryClient, QueryClientProvider, useMutation } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react-native';
import type { PropsWithChildren } from 'react';

import { SessionProvider } from '@/auth';
import { refreshAfterNotification } from '@/notifications/NotificationsEffects';
import {
  careRequestFixture,
  careRequestId,
  carerProfile,
  dogWith,
  organizationDetail,
  otherUser,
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
  useRemoveReportContent,
  useRestoreReportContent,
  useSetUserSuspended,
  useUpdateReportStatus,
} from '../admin';
import { useCreateDog, useMyDogs, useUpdateDog } from '../dogs';
import { ApiError } from '../errors';
import { useAcceptFriendRequest, useFriendRequests } from '../friends';
import { useDeleteDraftPhoto } from '../photos';
import { adminKeys } from '../keys';
import { useOrganization } from '../organizations';
import { createQueryClient } from '../queryClient';
import { usePublicUser, useSaveCarerProfile } from '../profile';
import { useCreateReport } from '../reports';
import { useCreateCareReview } from '../reviews';
import { useSetPaw, useSouvenir } from '../souvenirs';
import {
  defaultWalkFilters,
  searchParamsAround,
  useCancelRegistration,
  useMyWalks,
  useRegisterDogs,
  useWalk,
  useWalkSearch,
} from '../walks';

const WALK = 'walk-1';
const OTHER_WALK = 'walk-2';
const organization = { id: 'org-1', name: 'Club canin' };
const near = searchParamsAround({ latitude: 47.5, longitude: 7.2 }, 10, defaultWalkFilters);
const far = searchParamsAround({ latitude: 45, longitude: 5 }, 10, defaultWalkFilters);
const noContent = () => new Response(null, { status: 204 });

/** Every read the screens below send, each answering what a server would. */
function routes(extra: Record<string, (call: MockRequest) => Response> = {}) {
  return {
    [`GET /api/v1/walks/${WALK}`]: () => ok(walkDetail({ id: WALK, organization })),
    [`GET /api/v1/walks/${OTHER_WALK}`]: () => ok(walkDetail({ id: OTHER_WALK })),
    'GET /api/v1/walks': (call: MockRequest) =>
      ok(
        call.path.includes(`lat=${near.lat}`)
          ? [walkResult({ id: WALK, organization })]
          : [walkResult({ id: OTHER_WALK })],
      ),
    'GET /api/v1/me/walks': (call: MockRequest) =>
      ok(call.path.includes('Participant') ? [walkResult({ id: WALK, organization })] : []),
    'GET /api/v1/organizations/org-1': () => ok(organizationDetail({ id: 'org-1' })),
    'GET /api/v1/organizations/org-2': () => ok(organizationDetail({ id: 'org-2' })),
    'GET /api/v1/me/dogs': () => ok([testDog]),
    ...extra,
  };
}

/** The screens a person may have mounted at once: a walk, two searches, my lists, two organisations, my dogs. */
function useScreens() {
  return {
    walk: useWalk(WALK),
    otherWalk: useWalk(OTHER_WALK),
    near: useWalkSearch(near),
    far: useWalkSearch(far),
    participant: useMyWalks('Participant', 'Upcoming'),
    organizer: useMyWalks('Organizer', 'Upcoming'),
    organization: useOrganization('org-1'),
    otherOrganization: useOrganization('org-2'),
    dogs: useMyDogs(),
  };
}

type Screens = ReturnType<typeof useScreens>;

describe('narrowed invalidations refetch what they must and nothing unrelated', () => {
  let queryClient: QueryClient;
  beforeEach(() => {
    queryClient = createQueryClient();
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

  const reads = (calls: MockRequest[], test: (path: string) => boolean) =>
    calls.filter((call) => call.method === 'GET' && test(call.path)).length;

  /** Request counts per screen, from the calls recorded so far. */
  function counts(calls: MockRequest[]) {
    return {
      walk: reads(calls, (p) => p === `/api/v1/walks/${WALK}`),
      otherWalk: reads(calls, (p) => p === `/api/v1/walks/${OTHER_WALK}`),
      near: reads(calls, (p) => p.startsWith('/api/v1/walks?') && p.includes(`lat=${near.lat}`)),
      far: reads(calls, (p) => p.startsWith('/api/v1/walks?') && p.includes(`lat=${far.lat}`)),
      participant: reads(calls, (p) => p === '/api/v1/me/walks?role=Participant&when=Upcoming'),
      organizer: reads(calls, (p) => p === '/api/v1/me/walks?role=Organizer&when=Upcoming'),
      organization: reads(calls, (p) => p === '/api/v1/organizations/org-1'),
      otherOrganization: reads(calls, (p) => p === '/api/v1/organizations/org-2'),
      dogs: reads(calls, (p) => p === '/api/v1/me/dogs'),
    };
  }

  async function mountScreens<T>(useMore: () => T) {
    const view = await renderHook(() => ({ ...useScreens(), more: useMore() }), { wrapper });
    await waitFor(() => {
      for (const name of Object.keys(view.result.current) as (keyof Screens)[]) {
        if (name === ('more' as never)) continue;
        expect(view.result.current[name].isSuccess).toBe(true);
      }
    });
    return view;
  }

  /** What was read since `before`, per screen. */
  const delta = (after: ReturnType<typeof counts>, before: ReturnType<typeof counts>) =>
    Object.fromEntries(
      Object.entries(after).map(([name, value]) => [
        name,
        value - before[name as keyof typeof before],
      ]),
    );

  it('cancelling a registration reads again the walk, the lists that hold it and its organisation only', async () => {
    const { calls } = mockApi(
      routes({ [`DELETE /api/v1/walks/${WALK}/registrations/reg-1`]: noContent }),
    );
    const view = await mountScreens(() => useCancelRegistration(WALK));
    const before = counts(calls);

    await act(() => view.result.current.more.mutateAsync('reg-1'));

    await waitFor(() => expect(counts(calls).organization).toBe(before.organization + 1));
    expect(delta(counts(calls), before)).toEqual({
      walk: 1,
      otherWalk: 0,
      near: 1,
      far: 0,
      participant: 1,
      organizer: 0,
      organization: 1,
      otherOrganization: 0,
      dogs: 0,
    });
  });

  it('a 409 on a registration (walk full) reads again what the walk concerns, not the whole app', async () => {
    const { calls } = mockApi(
      routes({
        [`POST /api/v1/walks/${WALK}/registrations`]: () => problemResponse(409, 'walk.full'),
      }),
    );
    const view = await mountScreens(() => useRegisterDogs(WALK));
    const before = counts(calls);

    await act(async () => {
      await view.result.current.more.mutateAsync([testDog.id]).catch(() => undefined);
    });

    // The screen shows the walk as it is now (full), and the lists of walks follow.
    await waitFor(() => expect(counts(calls).walk).toBe(before.walk + 1));
    await waitFor(() => expect(counts(calls).organization).toBe(before.organization + 1));
    const after = delta(counts(calls), before);
    expect(after).toMatchObject({ walk: 1, near: 1, far: 1, participant: 1, organizer: 1 });
    expect(after.dogs).toBe(0);
    expect(after.otherWalk).toBe(0);
  });

  it('a 404 on a write that declares nothing still reads every query on screen (fallback)', async () => {
    const { calls } = mockApi(
      routes({ 'POST /api/v1/reports': () => problemResponse(404, 'not_found') }),
    );
    const view = await mountScreens(() => useCreateReport());
    const before = counts(calls);

    await act(async () => {
      await view.result.current.more
        .mutateAsync({ type: 'User', facts: 'Spam', targetUserId: otherUser.id } as never)
        .catch(() => undefined);
    });

    await waitFor(() => expect(counts(calls).dogs).toBe(before.dogs + 1));
    await waitFor(() =>
      expect(Object.values(delta(counts(calls), before)).every((n) => n === 1)).toBe(true),
    );
  });

  it('a 404 on a write that declares an empty list reads nothing again', async () => {
    const { calls } = mockApi(
      routes({ 'DELETE /api/v1/photos/photo-1': () => problemResponse(404, 'photo.not_found') }),
    );
    const view = await mountScreens(() => useDeleteDraftPhoto());
    const before = counts(calls);

    await act(async () => {
      await view.result.current.more.mutateAsync('photo-1').catch(() => undefined);
    });
    await act(() => new Promise<void>((resolve) => setTimeout(resolve, 50)));

    expect(Object.values(delta(counts(calls), before)).every((n) => n === 0)).toBe(true);
  });

  it('a 409 on a declared write marks the declared queries stale, never the others', async () => {
    queryClient.setQueryData(['walks', WALK], { cached: true });
    queryClient.setQueryData(['me', 'dogs'], { cached: true });
    const { result } = await renderHook(
      () =>
        useMutation({
          mutationFn: () => Promise.reject(new ApiError({ kind: 'http', status: 409 })),
          meta: { invalidates: [['walks', WALK]] },
        }),
      { wrapper },
    );

    await act(async () => {
      await result.current.mutateAsync().catch(() => undefined);
    });

    expect(queryClient.getQueryState(['walks', WALK])?.isInvalidated).toBe(true);
    expect(queryClient.getQueryState(['me', 'dogs'])?.isInvalidated).toBe(false);
  });

  it('a notification about a walk reads again that walk and its lists, not the rest', async () => {
    const { calls } = mockApi(routes());
    await mountScreens(() => null);
    const before = counts(calls);

    await act(async () =>
      refreshAfterNotification(queryClient, {
        type: 'registration_accepted',
        walkId: WALK,
        url: `uzu://walks/${WALK}`,
      }),
    );

    await waitFor(() => expect(counts(calls).organization).toBe(before.organization + 1));
    expect(delta(counts(calls), before)).toEqual({
      walk: 1,
      otherWalk: 0,
      near: 1,
      far: 0,
      participant: 1,
      organizer: 0,
      organization: 1,
      otherOrganization: 0,
      dogs: 0,
    });
  });

  it('a notification of a type this version does not know reads everything on screen again', async () => {
    const { calls } = mockApi(routes());
    await mountScreens(() => null);
    const before = counts(calls);

    await act(async () =>
      refreshAfterNotification(queryClient, { type: 'something_new', url: 'uzu://x' }),
    );

    await waitFor(() =>
      expect(Object.values(delta(counts(calls), before)).every((n) => n >= 1)).toBe(true),
    );
  });
});

describe('a friendship write reads the two profiles concerned, and marks the others stale', () => {
  let queryClient: QueryClient;
  beforeEach(() => {
    queryClient = createQueryClient();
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

  it('accepting a request', async () => {
    const third = '7a7a7a7a-0000-4000-8000-000000000003';
    const request = {
      id: 'f-1',
      direction: 'Received',
      user: otherUser,
      message: null,
      createdAt: '2026-12-01T10:00:00Z',
    };
    const { calls } = mockApi({
      'GET /api/v1/me/friend-requests': () => ok({ items: [request], next: null }),
      [`GET /api/v1/users/${otherUser.id}`]: () =>
        ok(publicUser({ friendshipState: 'RequestReceived', friendshipId: 'f-1' })),
      [`GET /api/v1/users/${testUser.id}`]: () => ok(publicUser({ id: testUser.id })),
      [`GET /api/v1/users/${third}`]: () => ok(publicUser({ id: third })),
      'POST /api/v1/friend-requests/f-1/accept': () => ok({ id: 'f-1' }),
    });
    queryClient.setQueryData(['me'], testUser);
    const view = await renderHook(
      () => ({
        requests: useFriendRequests('Received'),
        other: usePublicUser(otherUser.id),
        me: usePublicUser(testUser.id),
        third: usePublicUser(third),
        accept: useAcceptFriendRequest(),
      }),
      { wrapper },
    );
    await waitFor(() => expect(view.result.current.third.isSuccess).toBe(true));
    await waitFor(() => expect(view.result.current.other.isSuccess).toBe(true));
    await waitFor(() => expect(view.result.current.me.isSuccess).toBe(true));
    await waitFor(() => expect(view.result.current.requests.isSuccess).toBe(true));
    const read = (id: string) => calls.filter((c) => c.path === `/api/v1/users/${id}`).length;
    const before = { other: read(otherUser.id), me: read(testUser.id), third: read(third) };

    await act(() => view.result.current.accept.mutateAsync('f-1'));

    await waitFor(() => expect(read(otherUser.id)).toBe(before.other + 1));
    await waitFor(() => expect(read(testUser.id)).toBe(before.me + 1));
    expect(read(third)).toBe(before.third);
    expect(queryClient.getQueryState(['users', third])?.isInvalidated).toBe(true);
  });
});

describe('a paw reads again the views of that souvenir only', () => {
  let queryClient: QueryClient;
  beforeEach(() => {
    queryClient = createQueryClient();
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

  it('the souvenir, not another one', async () => {
    const first = souvenir({ id: 's-1' });
    const second = souvenir({ id: 's-2' });
    const { calls } = mockApi({
      'GET /api/v1/souvenirs/s-1': () => ok(first),
      'GET /api/v1/souvenirs/s-2': () => ok(second),
      'PUT /api/v1/souvenirs/s-1/paw': noContent,
    });
    const view = await renderHook(
      () => ({ first: useSouvenir('s-1'), second: useSouvenir('s-2'), paw: useSetPaw('s-1') }),
      { wrapper },
    );
    await waitFor(() => expect(view.result.current.first.isSuccess).toBe(true));
    await waitFor(() => expect(view.result.current.second.isSuccess).toBe(true));
    const read = (id: string) => calls.filter((c) => c.path === `/api/v1/souvenirs/${id}`).length;

    await act(() => view.result.current.paw.mutateAsync(true));

    await waitFor(() => expect(read('s-1')).toBe(2));
    expect(read('s-2')).toBe(1);
  });
});

describe('writes about one person or one dog mark only their profiles stale', () => {
  const third = '7a7a7a7a-0000-4000-8000-000000000003';
  let queryClient: QueryClient;
  beforeEach(() => {
    queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false, staleTime: Infinity } },
    });
    queryClient.setQueryData(['me'], testUser);
    for (const id of [testUser.id, otherUser.id, third]) {
      queryClient.setQueryData(['users', id], publicUser({ id }));
      queryClient.setQueryData(['reviews', 'user', id], { pages: [], pageParams: [] });
    }
    queryClient.setQueryData(['walks', WALK], { cached: true });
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
  const stale = (key: readonly unknown[]) => queryClient.getQueryState(key)?.isInvalidated === true;

  it('saving my carer profile: my public profile only', async () => {
    mockApi({ 'PUT /api/v1/me/carer-profile': () => ok(carerProfile({ showOnMap: true })) });
    const { result } = await renderHook(() => useSaveCarerProfile(), { wrapper });

    await act(() => result.current.mutateAsync(carerProfile() as never));

    expect(stale(['users', testUser.id])).toBe(true);
    expect(stale(['users', otherUser.id]) || stale(['users', third])).toBe(false);
  });

  it('editing a dog: the profiles of its humans and mine, and the walks it is shown on', async () => {
    const shared = dogWith([
      { user: testUser, role: 'Owner', isPrimary: true },
      { user: otherUser, role: 'Owner', isPrimary: false },
    ]);
    queryClient.setQueryData(['dogs', shared.id], shared);
    queryClient.setQueryData(['dogs', 'another-dog'], { cached: true });
    mockApi({ [`PATCH /api/v1/dogs/${shared.id}`]: () => ok(shared) });
    const { result } = await renderHook(() => useUpdateDog(shared.id), { wrapper });

    await act(() => result.current.mutateAsync({ name: 'Nala' } as never));

    expect(stale(['users', testUser.id]) && stale(['users', otherUser.id])).toBe(true);
    expect(stale(['users', third]) || stale(['dogs', 'another-dog'])).toBe(false);
    expect(stale(['walks', WALK])).toBe(true);
  });

  it('creating a dog: my dogs and my profile, no walk', async () => {
    const created = dogWith([{ user: testUser, role: 'Owner', isPrimary: true }], { id: 'new' });
    queryClient.setQueryData(['me', 'dogs'], [testDog]);
    mockApi({ 'POST /api/v1/dogs': () => ok(created) });
    const { result } = await renderHook(() => useCreateDog(), { wrapper });

    await act(() => result.current.mutateAsync({ name: 'Nala' } as never));

    expect(stale(['me', 'dogs']) && stale(['users', testUser.id])).toBe(true);
    expect(stale(['users', otherUser.id]) || stale(['walks', WALK])).toBe(false);
  });

  it('writing a review: the reviews and profiles of the two parties only', async () => {
    queryClient.setQueryData(['care', 'request', careRequestId], careRequestFixture());
    mockApi({
      [`POST /api/v1/care-requests/${careRequestId}/reviews`]: () => ok({ id: 'review-1' }),
    });
    const { result } = await renderHook(() => useCreateCareReview(careRequestId), { wrapper });

    await act(() => result.current.mutateAsync({ rating: 5, text: 'Parfait' }));

    for (const id of [testUser.id, otherUser.id]) {
      expect(stale(['users', id]) && stale(['reviews', 'user', id])).toBe(true);
    }
    expect(stale(['users', third]) || stale(['reviews', 'user', third])).toBe(false);
  });
});

describe('a refused write on a report marks the reports stale, not the organisations to handle', () => {
  const report = '/api/v1/admin/reports/report-1';
  const reports = [adminKeys.list('Open'), adminKeys.report('report-1')];
  const organizations = [
    adminKeys.organizationList('Pending'),
    adminKeys.organization('org-1'),
    adminKeys.changeRequestList('Pending'),
    adminKeys.changeRequest('request-1'),
  ];

  it.each([
    ['its status', () => useUpdateReportStatus('report-1'), 'Closed', `PATCH ${report}`],
    [
      'the removal of its content',
      () => useRemoveReportContent('report-1'),
      'Hors sujet',
      `POST ${report}/remove-content`,
    ],
    [
      'the restoration of its content',
      () => useRestoreReportContent('report-1'),
      undefined,
      `POST ${report}/restore-content`,
    ],
    [
      'the suspension of its author',
      () => useSetUserSuspended(),
      { userId: 'user-1', suspend: true },
      'POST /api/v1/admin/users/user-1/suspend',
    ],
  ] as const)('%s', async (_name, use, variables, route) => {
    const queryClient = createQueryClient();
    for (const key of [...reports, ...organizations]) queryClient.setQueryData(key, []);
    const { calls } = mockApi({ [route]: () => problemResponse(409, 'report.content_purged') });
    const { result } = await renderHook(
      use as () => { mutateAsync: (variables: unknown) => Promise<unknown> },
      {
        wrapper: ({ children }: PropsWithChildren) => (
          <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
        ),
      },
    );

    await act(async () => {
      await expect(result.current.mutateAsync(variables)).rejects.toBeInstanceOf(ApiError);
    });

    expect(calls).toHaveLength(1);
    const stale = (key: readonly unknown[]) => queryClient.getQueryState(key)?.isInvalidated;
    expect(reports.map(stale)).toEqual([true, true]);
    expect(organizations.map(stale)).toEqual([false, false, false, false]);
    queryClient.clear();
  });
});
