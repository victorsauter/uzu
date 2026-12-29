import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook } from '@testing-library/react-native';
import type { PropsWithChildren } from 'react';

import { useUpdateDog, useUploadDogPhoto } from '@/api/dogs';
import { ApiError } from '@/api/errors';
import {
  useCreateChangeRequest,
  useRequestMembership,
  useUpdateOrganization,
  useWithdrawChangeRequest,
} from '@/api/organizations';
import { useUpdateProfile } from '@/api/profile';
import type { ProblemDetails, UpdateDogRequest } from '@/api/types';
import { useRegisterDogs } from '@/api/walks';
import { SessionProvider } from '@/auth';
import { sessionStore } from '@/auth/sessionStore';
import {
  authResponse,
  changeRequestFixture,
  testDog,
  walkDetail,
  walkResult,
} from '@/test/fixtures';
import { mockApi, ok } from '@/test/mockApi';

/**
 * Walks display other people's data (names and photos of participants, dogs,
 * the name of an organisation): when that data changes, every walk query is
 * stale, and so is the page of an organisation, which lists its upcoming walks.
 * A write on one walk or one organisation makes only its own views stale.
 */
describe('mutations mark the views that show their data as stale', () => {
  const clients: QueryClient[] = [];
  afterEach(() => {
    clients.splice(0).forEach((client) => client.clear());
  });

  /** A client holding one cached query per view, none of them stale yet. */
  function setup() {
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false, staleTime: Infinity } },
    });
    clients.push(queryClient);
    const views = {
      search: ['walks', 'search', { lat: 47.5 }],
      otherSearch: ['walks', 'search', { lat: 45 }],
      detail: ['walks', 'walk-1'],
      thread: ['walks', 'walk-1', 'messages'],
      otherWalk: ['walks', 'walk-2'],
      mine: ['me', 'walks', 'Participant', 'Upcoming'],
      organization: ['organizations', 'org-1'],
      members: ['organizations', 'org-1', 'members'],
      otherOrganization: ['organizations', 'org-2'],
      organizationSearch: ['organizations', 'search', 'club'],
      myOrganizations: ['me', 'organizations'],
    } as const;
    for (const key of Object.values(views)) queryClient.setQueryData(key, { cached: true });
    // walk-1, a walk of org-1, is in the first search and in my walks; walk-2 is elsewhere.
    const organization = { id: 'org-1', name: 'Club canin' };
    queryClient.setQueryData(views.detail, walkDetail({ id: 'walk-1', organization }));
    queryClient.setQueryData(views.otherWalk, walkDetail({ id: 'walk-2' }));
    queryClient.setQueryData(views.search, [walkResult({ id: 'walk-1', organization })]);
    queryClient.setQueryData(views.otherSearch, [walkResult({ id: 'walk-2' })]);
    queryClient.setQueryData(views.mine, [walkResult({ id: 'walk-1', organization })]);
    const wrapper = ({ children }: PropsWithChildren) => (
      <QueryClientProvider client={queryClient}>
        <SessionProvider>{children}</SessionProvider>
      </QueryClientProvider>
    );
    const stale = (name: keyof typeof views) =>
      queryClient.getQueryState(views[name])?.isInvalidated === true;
    const staleViews = () => (Object.keys(views) as (keyof typeof views)[]).filter(stale);
    return { queryClient, wrapper, stale, staleViews };
  }

  it('a profile change refreshes walks and organisation pages (names, photos)', async () => {
    mockApi({
      'PATCH /api/v1/me': () => ok({ ...authResponse().user, displayName: 'Léa M.' }),
    });
    await sessionStore.set(authResponse());
    const { wrapper, stale } = setup();
    const { result } = await renderHook(() => useUpdateProfile(), { wrapper });

    await act(() =>
      result.current.mutateAsync({
        displayName: 'Léa M.',
        bio: '',
        interestTags: [],
        showLastActive: true,
      }),
    );

    expect(stale('search') && stale('detail') && stale('thread') && stale('mine')).toBe(true);
    expect(stale('organization') && stale('members')).toBe(true);
    // Which walks show me is not known: all of them.
    expect(stale('otherSearch') && stale('otherWalk') && stale('otherOrganization')).toBe(true);
  });

  it('updating a dog refreshes the walks it is registered to', async () => {
    mockApi({ [`PATCH /api/v1/dogs/${testDog.id}`]: () => ok(testDog) });
    const { wrapper, stale } = setup();
    const { result } = await renderHook(() => useUpdateDog(testDog.id), { wrapper });

    await act(() => result.current.mutateAsync({ name: 'Nala' } as UpdateDogRequest));

    expect(stale('search') && stale('detail') && stale('mine') && stale('organization')).toBe(true);
  });

  it('sending a dog photo refreshes the walks', async () => {
    mockApi({ [`PUT /api/v1/dogs/${testDog.id}/photo`]: () => ok(testDog) });
    const { wrapper, stale } = setup();
    const { result } = await renderHook(() => useUploadDogPhoto(), { wrapper });

    await act(() =>
      result.current.mutateAsync({
        id: testDog.id,
        photo: { uri: 'file:///tmp/dog.jpg', name: 'dog.jpg', type: 'image/jpeg' },
      } as never),
    );

    expect(stale('search') && stale('detail') && stale('mine')).toBe(true);
  });

  it('registering to a walk refreshes the organisation page that lists it', async () => {
    mockApi({ 'POST /api/v1/walks/walk-1/registrations': () => ok([]) });
    const { wrapper, stale } = setup();
    const { result } = await renderHook(() => useRegisterDogs('walk-1'), { wrapper });

    await act(() => result.current.mutateAsync([testDog.id]));

    expect(stale('detail') && stale('search') && stale('mine') && stale('organization')).toBe(true);
    expect(stale('thread')).toBe(true);
    // Nothing that does not show this walk.
    expect(stale('otherSearch') || stale('otherWalk') || stale('otherOrganization')).toBe(false);
    expect(stale('members')).toBe(false);
  });

  it('editing an organisation refreshes the walks that carry its name', async () => {
    mockApi({ 'PATCH /api/v1/organizations/org-1': () => ok({ id: 'org-1' }) });
    const { wrapper, stale } = setup();
    const { result } = await renderHook(() => useUpdateOrganization('org-1'), { wrapper });

    await act(() => result.current.mutateAsync({ name: 'Nouveau nom' }));

    expect(stale('organization') && stale('search') && stale('detail') && stale('mine')).toBe(true);
    expect(stale('members')).toBe(true);
    // Other organisations and the walks that do not show this one are left alone.
    expect(stale('otherOrganization') || stale('otherSearch') || stale('otherWalk')).toBe(false);
  });

  it('joining an organisation refreshes the walks its members may now register to', async () => {
    mockApi({ 'POST /api/v1/organizations/org-1/memberships': () => ok({ id: 'm-1' }) });
    const { wrapper, stale } = setup();
    const { result } = await renderHook(() => useRequestMembership('org-1'), { wrapper });

    await act(() => result.current.mutateAsync());

    expect(stale('search') && stale('detail') && stale('organization')).toBe(true);
    expect(stale('otherOrganization') || stale('otherSearch') || stale('otherWalk')).toBe(false);
  });

  it('asking for another name or kind, then cancelling, refreshes the page of the organisation only', async () => {
    const request = changeRequestFixture();
    mockApi({
      'POST /api/v1/organizations/org-1/change-requests': () => ok(request),
      [`DELETE /api/v1/organizations/org-1/change-requests/${request.id}`]: () =>
        new Response(null, { status: 204 }),
    });
    const { queryClient, wrapper, staleViews } = setup();
    const { result } = await renderHook(
      () => ({ ask: useCreateChangeRequest('org-1'), cancel: useWithdrawChangeRequest('org-1') }),
      { wrapper },
    );
    const page = () => queryClient.getQueryData(['organizations', 'org-1']);

    await act(() => result.current.ask.mutateAsync({ name: request.requestedName }));
    expect(staleViews()).toEqual(['organization']);
    // The page says it without waiting to be read again.
    expect(page()).toEqual({ cached: true, changeRequest: request });

    await act(() => result.current.cancel.mutateAsync(request.id));
    expect(staleViews()).toEqual(['organization']);
    expect(page()).toEqual({ cached: true, changeRequest: null });
  });

  it('cancelling a request does not bring back a page refused for good (ADR 0079)', async () => {
    const request = changeRequestFixture();
    mockApi({
      [`DELETE /api/v1/organizations/org-1/change-requests/${request.id}`]: () =>
        new Response(null, { status: 204 }),
    });
    const { queryClient, wrapper } = setup();
    const queryKey = ['organizations', 'org-1'];
    const refusal = new ApiError({
      kind: 'http',
      status: 404,
      problem: { code: 'organization.not_found' } as ProblemDetails,
    });
    queryClient.setQueryData(queryKey, { cached: true, changeRequest: request });
    queryClient.getQueryCache().find({ queryKey })!.setState({ status: 'error', error: refusal });
    const { result } = await renderHook(() => useWithdrawChangeRequest('org-1'), { wrapper });

    await act(() => result.current.mutateAsync(request.id));

    expect(queryClient.getQueryData(queryKey)).toEqual({ cached: true, changeRequest: null });
    // The answer (204) does not prove that the page can be read: it keeps saying why it is closed.
    expect(queryClient.getQueryState(queryKey)?.error).toBe(refusal);
  });
});
