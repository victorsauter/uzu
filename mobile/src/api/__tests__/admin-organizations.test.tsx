import { dehydrate, QueryClientProvider, type QueryClient } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react-native';
import type { PropsWithChildren } from 'react';

import {
  adminChangeRequest,
  adminChangeRequestDetail,
  adminOrganization,
  adminOrganizationDetail,
  changeRequestFixture,
  organizationDetail,
  problemResponse,
  walkDetail,
} from '@/test/fixtures';
import { mockApi, ok, type MockHandler } from '@/test/mockApi';
import { t } from '@/strings';

import {
  ADMIN_ORGANIZATIONS_LIMIT,
  adminOrganizationFilters,
  isAdminOrganizationsListCapped,
  useAcceptChangeRequest,
  useAdminChangeRequest,
  useAdminChangeRequests,
  useAdminOrganization,
  useAdminOrganizations,
  useApproveOrganization,
  useDeclineChangeRequest,
  useOrganizationsToHandle,
  useRejectOrganization,
} from '../adminOrganizations';
import { errorMessage } from '../errors';
import { adminKeys } from '../keys';
import {
  declinedChangeRequest,
  hasLockedNameAndKind,
  wasApprovedOnce,
  useResubmitOrganization,
  waitingChangeRequest,
} from '../organizations';
import { shouldPersistQuery } from '../persistence';
import { createQueryClient } from '../queryClient';
import type { AdminOrganizationDetail, OrganizationDetail } from '../types';

const ORG = 'org-1';
const REQUEST = 'request-1';
const organizationPath = `/api/v1/admin/organizations/${ORG}`;
const requestPath = `/api/v1/admin/organization-change-requests/${REQUEST}`;
const pendingOrganizations = 'GET /api/v1/admin/organizations';
const pendingRequests = 'GET /api/v1/admin/organization-change-requests';

/** One cached query per view that a decision may concern, or must leave alone. */
const views = {
  toHandle: adminKeys.organizationList('Pending'),
  every: adminKeys.organizationList('All'),
  adminPage: adminKeys.organization(ORG),
  requests: adminKeys.changeRequestList('Pending'),
  request: adminKeys.changeRequest(REQUEST),
  reports: ['admin', 'reports', 'list', 'Open'],
  page: ['organizations', ORG],
  members: ['organizations', ORG, 'members'],
  organizationSearch: ['organizations', 'search', 'club'],
  otherPage: ['organizations', 'org-2'],
  mine: ['me', 'organizations'],
  walk: ['walks', 'walk-1'],
  otherWalk: ['walks', 'walk-2'],
  places: ['places', 'search', { lat: 47.5 }],
  typedSearch: ['search', 'club', null, null],
  myDogs: ['me', 'dogs'],
} as const;
type View = keyof typeof views;

const administration: View[] = ['toHandle', 'every', 'adminPage', 'requests', 'request'];
/** V2 §4.14, « In the app »: the page, « Mes organisations », the walks, the map pins, the search. */
const everyoneSees: View[] = [
  'page',
  'members',
  'organizationSearch',
  'mine',
  'walk',
  'places',
  'typedSearch',
];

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
  <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
);

function fillCache(page: Partial<AdminOrganizationDetail> = {}) {
  for (const key of Object.values(views)) queryClient.setQueryData(key, { cached: true });
  const organization = { id: ORG, name: 'Club canin du lac' };
  queryClient.setQueryData(views.walk, walkDetail({ id: 'walk-1', organization }));
  queryClient.setQueryData(views.otherWalk, walkDetail({ id: 'walk-2' }));
  queryClient.setQueryData(views.adminPage, adminOrganizationDetail({ id: ORG, ...page }));
  queryClient.setQueryData(
    views.request,
    adminChangeRequestDetail({
      id: REQUEST,
      earlierRequests: [adminChangeRequest({ id: 'request-0', status: 'Withdrawn' })],
    }),
  );
}

const staleViews = () =>
  (Object.keys(views) as View[]).filter(
    (view) => queryClient.getQueryState(views[view])?.isInvalidated === true,
  );
const adminPage = () => queryClient.getQueryData<AdminOrganizationDetail>(views.adminPage)!;

describe('the lists of the administration', () => {
  it('has the four filters of the mock-ups, in their order', () => {
    expect(adminOrganizationFilters).toEqual(['Pending', 'All', 'Approved', 'Rejected']);
  });

  it.each(adminOrganizationFilters)('reads the organisations of the filter %s', async (filter) => {
    const organization = adminOrganization();
    const { calls } = mockApi({ [pendingOrganizations]: () => ok([organization]) });
    const { result } = await renderHook(() => useAdminOrganizations(filter), { wrapper });

    await waitFor(() => expect(result.current.data).toEqual([organization]));
    expect(calls.map((call) => call.path)).toEqual([
      `/api/v1/admin/organizations?status=${filter}&limit=100`,
    ]);
  });

  it('reads the change requests that wait', async () => {
    const request = adminChangeRequest();
    const { calls } = mockApi({ [pendingRequests]: () => ok([request]) });
    const { result } = await renderHook(() => useAdminChangeRequests(), { wrapper });

    await waitFor(() => expect(result.current.data).toEqual([request]));
    expect(calls.map((call) => call.path)).toEqual([
      '/api/v1/admin/organization-change-requests?status=Pending&limit=100',
    ]);
  });

  it('asks for nothing while it is not enabled (not an administrator)', async () => {
    const { calls } = mockApi({});
    await renderHook(() => useOrganizationsToHandle(false), { wrapper });
    expect(calls).toEqual([]);
  });

  it('does not ask again after a refusal, and says why', async () => {
    const { calls } = mockApi({
      [pendingOrganizations]: () => problemResponse(403, 'admin.forbidden'),
    });
    const { result } = await renderHook(() => useAdminOrganizations('Pending'), { wrapper });

    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(errorMessage(result.current.error)).toBe(t.errors['admin.forbidden']);
    expect(calls).toHaveLength(1);
  });
});

describe('the counts of « À traiter »', () => {
  const many = (count: number) =>
    Array.from({ length: count }, (_, index) => adminOrganization({ id: `org-${index}` }));

  it('are the lengths of the two lists, known once both are read', async () => {
    let answer: () => void = () => {};
    const later = new Promise<void>((resolve) => (answer = resolve));
    mockApi({
      [pendingOrganizations]: () => ok(many(3)),
      [pendingRequests]: async () => {
        await later;
        return ok([adminChangeRequest(), adminChangeRequest({ id: REQUEST })]);
      },
    });
    const { result } = await renderHook(() => useOrganizationsToHandle(), { wrapper });

    await waitFor(() => expect(result.current.organizations.isSuccess).toBe(true));
    expect(result.current.counts).toBeUndefined();
    await act(async () => answer());
    await waitFor(() =>
      expect(result.current.counts).toEqual({ toApprove: 3, changes: 2, total: 5 }),
    );
  });

  it('stay unknown when one of the two lists cannot be read', async () => {
    mockApi({
      [pendingOrganizations]: () => ok(many(3)),
      [pendingRequests]: () => problemResponse(500, 'server_error'),
    });
    const { result } = await renderHook(() => useOrganizationsToHandle(), { wrapper });

    await waitFor(() => expect(result.current.changeRequests.isError).toBe(true));
    await waitFor(() => expect(result.current.organizations.isSuccess).toBe(true));
    expect(result.current.counts).toBeUndefined();
  });

  it('say that there may be more when a list comes back full', async () => {
    mockApi({
      [pendingOrganizations]: () => ok(many(ADMIN_ORGANIZATIONS_LIMIT)),
      [pendingRequests]: () => ok([]),
    });
    const { result } = await renderHook(() => useOrganizationsToHandle(), { wrapper });

    await waitFor(() => expect(result.current.counts?.toApprove).toBe(100));
    expect(isAdminOrganizationsListCapped(100)).toBe(true);
    expect(isAdminOrganizationsListCapped(99)).toBe(false);
  });
});

describe('one organisation, one request', () => {
  it('reads both, and saves nothing read through /admin on the device', async () => {
    const organization = adminOrganizationDetail({ id: ORG, rejectionReason: 'Pas de contact.' });
    const request = adminChangeRequestDetail({ id: REQUEST });
    mockApi({
      [`GET ${organizationPath}`]: () => ok(organization),
      [`GET ${requestPath}`]: () => ok(request),
      [pendingOrganizations]: () => ok([adminOrganization()]),
      [pendingRequests]: () => ok([adminChangeRequest()]),
    });
    const { result } = await renderHook(
      () => ({
        organization: useAdminOrganization(ORG),
        request: useAdminChangeRequest(REQUEST),
        lists: useOrganizationsToHandle(),
        every: useAdminOrganizations('All'),
      }),
      { wrapper },
    );

    await waitFor(() => expect(result.current.organization.data).toEqual(organization));
    await waitFor(() => expect(result.current.request.data).toEqual(request));
    await waitFor(() => expect(result.current.lists.counts?.total).toBe(2));
    await waitFor(() => expect(result.current.every.isSuccess).toBe(true));

    expect(queryClient.getQueryCache().getAll()).toHaveLength(5);
    const saved = dehydrate(queryClient, { shouldDehydrateQuery: shouldPersistQuery });
    expect(saved.queries).toEqual([]);
  });

  it.each([
    ['organisation', () => useAdminOrganization(ORG), organizationPath, 'organization.not_found'],
    ['request', () => useAdminChangeRequest(REQUEST), requestPath, 'organization_change.not_found'],
  ] as const)('says that the %s is gone, without asking again', async (_name, use, path, code) => {
    const { calls } = mockApi({ [`GET ${path}`]: () => problemResponse(404, code) });
    const { result } = await renderHook(use as () => { isError: boolean; error: unknown }, {
      wrapper,
    });
    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(errorMessage(result.current.error)).toBe(t.errors[code]);
    expect(calls).toHaveLength(1);
  });
});

describe('a decision', () => {
  const at = '2026-12-29T08:00:00Z';
  const approved = adminOrganization({
    id: ORG,
    status: 'Approved',
    approvedAt: at,
    lastEvent: { kind: 'Approved', at },
  });
  const refused = adminOrganization({
    id: ORG,
    status: 'Rejected',
    lastEvent: { kind: 'Rejected', at },
  });

  /** Runs one decision over a full cache, and gives what was sent. */
  async function decide<V>(
    use: () => { mutateAsync: (variables: V) => Promise<unknown> },
    variables: V,
    routes: Record<string, MockHandler>,
    page: Partial<AdminOrganizationDetail> = {},
  ) {
    fillCache(page);
    const { calls } = mockApi(routes);
    const { result } = await renderHook(use, { wrapper });
    let error: unknown;
    await act(async () => {
      await result.current.mutateAsync(variables).catch((reason: unknown) => {
        error = reason;
      });
    });
    return { sent: calls.map(({ method, path, json }) => ({ method, path, json })), error };
  }

  const approve = (routes: Record<string, MockHandler>, page?: Partial<AdminOrganizationDetail>) =>
    decide(
      () => useApproveOrganization(ORG),
      { name: 'Club canin du lac', kind: 'Club' },
      routes,
      page,
    );
  const reject = (
    routes: Record<string, MockHandler>,
    page?: Partial<AdminOrganizationDetail>,
    expected: 'Pending' | 'Approved' = 'Pending',
  ) => decide(() => useRejectOrganization(ORG, expected), ' Ajoute un contact. ', routes, page);

  it('approves under the name and kind that were read, and refreshes every view of it', async () => {
    const { sent } = await approve(
      { [`POST ${organizationPath}/approve`]: () => ok(approved) },
      { status: 'Rejected', rejectedAt: '2026-12-02T08:00:00Z', rejectionReason: 'Pas de photo.' },
    );

    expect(sent).toEqual([
      {
        method: 'POST',
        path: `${organizationPath}/approve`,
        json: { name: 'Club canin du lac', kind: 'Club' },
      },
    ]);
    expect(staleViews().sort()).toEqual([...administration, ...everyoneSees].sort());
    // The page says it without waiting to be read again: approved, no longer refused.
    expect(adminPage()).toMatchObject({
      status: 'Approved',
      lastApprovedAt: at,
      rejectedAt: null,
      rejectionReason: null,
      photos: [],
    });
  });

  it('refuses with a reason, and refreshes every view of it', async () => {
    const { sent } = await reject({ [`POST ${organizationPath}/reject`]: () => ok(refused) });

    expect(sent).toEqual([
      {
        method: 'POST',
        path: `${organizationPath}/reject`,
        json: { reason: ' Ajoute un contact. ', expectedStatus: 'Pending' },
      },
    ]);
    expect(staleViews().sort()).toEqual([...administration, ...everyoneSees].sort());
    expect(adminPage()).toMatchObject({
      status: 'Rejected',
      rejectedAt: at,
      rejectionReason: 'Ajoute un contact.',
    });
  });

  it('withdraws an approval with the same call, which says that it was read as approved', async () => {
    const { sent } = await reject(
      {
        [`POST ${organizationPath}/reject`]: () =>
          ok({ ...refused, approvedAt: at, lastEvent: { kind: 'ApprovalWithdrawn', at } }),
      },
      { status: 'Approved', approvedAt: at },
      'Approved',
    );
    expect(sent[0]!.json).toEqual({ reason: ' Ajoute un contact. ', expectedStatus: 'Approved' });
    expect(adminPage()).toMatchObject({ status: 'Rejected', approvedAt: at, rejectedAt: at });
  });

  it('keeps the first reason of an organisation already refused', async () => {
    const first = { rejectedAt: '2026-12-02T08:00:00Z', rejectionReason: 'Pas de photo.' };
    await reject(
      { [`POST ${organizationPath}/reject`]: () => ok(refused) },
      { status: 'Rejected', ...first },
    );
    expect(adminPage()).toMatchObject(first);
  });

  it.each([
    [
      'accepts',
      () => useAcceptChangeRequest(REQUEST),
      undefined,
      'accept',
      undefined,
      { status: 'Accepted', decisionReason: null },
    ],
    [
      'declines, with a reason,',
      () => useDeclineChangeRequest(REQUEST),
      'Trop général.',
      'decline',
      { reason: 'Trop général.' },
      { status: 'Declined', decisionReason: 'Trop général.' },
    ],
  ] as const)(
    '%s a change request, and refreshes every view of its organisation',
    async (_name, use, variables, action, json, outcome) => {
      const { organization } = adminChangeRequest();
      const answer = adminChangeRequest({
        id: REQUEST,
        organization: { ...organization, id: ORG },
        decidedAt: at,
        ...outcome,
      });
      const { sent } = await decide(
        use as () => { mutateAsync: (reason: string | undefined) => Promise<unknown> },
        variables,
        { [`POST ${requestPath}/${action}`]: () => ok(answer) },
      );

      expect(sent).toEqual([{ method: 'POST', path: `${requestPath}/${action}`, json }]);
      expect(staleViews().sort()).toEqual([...administration, ...everyoneSees].sort());
      // Answered at once on the page, which keeps the earlier requests the answer does not give.
      expect(queryClient.getQueryData(views.request)).toMatchObject({
        ...outcome,
        earlierRequests: [{ id: 'request-0' }],
      });
    },
  );

  it.each([
    [409, 'organization.changed_since_review'],
    [409, 'organization.closed'],
    [404, 'organization.not_found'],
  ] as const)(
    'refused (%d %s): the page is read again and nothing on it changes',
    async (status, code) => {
      const { error } = await approve({
        [`POST ${organizationPath}/approve`]: () => problemResponse(status, code),
      });

      expect(errorMessage(error)).toBe(t.errors[code]);
      expect(staleViews().sort()).toEqual([...administration, 'page', 'members'].sort());
      expect(adminPage().status).toBe('Pending');
    },
  );

  it.each(['Pending', 'Approved'] as const)(
    'rejecting one that is no longer %s reads its page and the lists again',
    async (status) => {
      const { error } = await reject(
        {
          [`POST ${organizationPath}/reject`]: () =>
            problemResponse(409, 'organization.decided_meanwhile'),
        },
        { status },
        status,
      );
      expect(errorMessage(error)).toBe(t.errors['organization.decided_meanwhile']);
      expect(staleViews().sort()).toEqual([...administration, 'page', 'members'].sort());
      expect(adminPage()).toMatchObject({ status, rejectionReason: null });
    },
  );

  it.each([
    ['accepting', () => useAcceptChangeRequest(REQUEST), 'accept'],
    ['declining', () => useDeclineChangeRequest(REQUEST), 'decline'],
  ] as const)(
    '%s a request that no longer waits reads the administration again',
    async (_n, use, action) => {
      const { error } = await decide(
        use as () => { mutateAsync: (reason: string) => Promise<unknown> },
        'Motif',
        {
          [`POST ${requestPath}/${action}`]: () =>
            problemResponse(409, 'organization_change.not_pending'),
        },
      );
      expect(errorMessage(error)).toBe(t.errors['organization_change.not_pending']);
      expect(staleViews().sort()).toEqual([...administration].sort());
    },
  );

  it.each([400, 429, 503])('failed with %d: nothing is read again', async (status) => {
    const { error } = await reject({
      [`POST ${organizationPath}/reject`]: () => problemResponse(status, 'validation.failed'),
    });
    expect(error).toBeDefined();
    expect(staleViews()).toEqual([]);
  });

  it('does not bring back a page refused for good (ADR 0079)', async () => {
    fillCache();
    let reads = 0;
    let answer!: (response: Response) => void;
    mockApi({
      // Refused once, then without an answer yet: only the decision could bring the page back.
      [`GET ${organizationPath}`]: () =>
        ++reads === 1
          ? problemResponse(404, 'organization.not_found')
          : new Promise<Response>((resolve) => (answer = resolve)),
      [`POST ${organizationPath}/approve`]: () => ok(approved),
    });
    // Stale, so that the hook reads it again when it mounts, and is refused.
    await queryClient.invalidateQueries({ queryKey: views.adminPage });
    const { result } = await renderHook(
      () => ({ page: useAdminOrganization(ORG), approve: useApproveOrganization(ORG) }),
      { wrapper },
    );
    const refusal = t.errors['organization.not_found'];
    await waitFor(() => expect(errorMessage(result.current.page.error)).toBe(refusal));

    await act(async () => {
      await result.current.approve.mutateAsync({ name: 'Club canin du lac', kind: 'Club' });
    });
    await waitFor(() => expect(reads).toBe(2));
    expect(errorMessage(result.current.page.error)).toBe(refusal);

    // Left without an answer, the read would time out once the tests are over.
    await act(async () => answer(problemResponse(404, 'organization.not_found')));
    await waitFor(() => expect(result.current.page.isFetching).toBe(false));
  });

  it('does not wait for the views to be read again', async () => {
    fillCache();
    let answer!: (response: Response) => void;
    mockApi({
      [`GET ${organizationPath}`]: () => new Promise((resolve) => (answer = resolve)),
      [`POST ${organizationPath}/approve`]: () => ok(approved),
    });
    const { result } = await renderHook(
      () => ({ page: useAdminOrganization(ORG), approve: useApproveOrganization(ORG) }),
      { wrapper },
    );
    await act(async () => {
      await result.current.approve.mutateAsync({ name: 'Club canin du lac', kind: 'Club' });
    });
    // The read has no answer yet: the decision is on the page all the same.
    await waitFor(() => expect(result.current.page.data?.status).toBe('Approved'));
    await waitFor(() => expect(result.current.page.isFetching).toBe(true));

    // Left without an answer, the read would time out once the tests are over.
    await act(async () => answer(ok(adminOrganizationDetail({ id: ORG, status: 'Approved' }))));
    await waitFor(() => expect(result.current.page.isFetching).toBe(false));
  });
});

describe('« Demander une nouvelle validation »', () => {
  const resubmitPath = `/api/v1/organizations/${ORG}/resubmit`;

  it('shows the page as it waits again, and reads my organisations again', async () => {
    fillCache();
    const page = organizationDetail({
      id: ORG,
      status: 'Pending',
      rejectionReason: 'Pas de photo.',
    });
    const { calls } = mockApi({ [`POST ${resubmitPath}`]: () => ok(page) });
    const { result } = await renderHook(() => useResubmitOrganization(ORG), { wrapper });

    await act(() => result.current.mutateAsync());

    expect(calls.map(({ path, json }) => [path, json])).toEqual([[resubmitPath, undefined]]);
    expect(queryClient.getQueryData(views.page)).toEqual(page);
    expect(staleViews()).toEqual(['mine']);
  });

  it.each(['organization.too_many_pending', 'organization.not_rejected'] as const)(
    'refused (%s): the page and my organisations are read again',
    async (code) => {
      fillCache();
      mockApi({ [`POST ${resubmitPath}`]: () => problemResponse(409, code) });
      const { result } = await renderHook(() => useResubmitOrganization(ORG), { wrapper });

      let error: unknown;
      await act(async () => {
        await result.current.mutateAsync().catch((reason: unknown) => (error = reason));
      });

      expect(errorMessage(error)).toBe(t.errors[code]);
      expect(staleViews().sort()).toEqual(['members', 'mine', 'page']);
      expect(queryClient.getQueryData(views.page)).toEqual({ cached: true });
    },
  );
});

describe('what the page of an organisation says of a change request', () => {
  const declined = adminChangeRequest({ status: 'Declined', decisionReason: 'Trop général.' });

  it('tells a request that waits from one that was refused', () => {
    const waiting = organizationDetail({ changeRequest: adminChangeRequest() });
    expect(waitingChangeRequest(waiting)).not.toBeNull();
    expect(declinedChangeRequest(waiting)).toBeNull();
    const refused = organizationDetail({ changeRequest: declined });
    expect(waitingChangeRequest(refused)).toBeNull();
    expect(declinedChangeRequest(refused)).toEqual(declined);
  });

  it('takes a page saved by an earlier version, without the fields, as having none', () => {
    const {
      changeRequest: _r,
      approvedAt: _a,
      ...rest
    } = organizationDetail({
      status: 'Rejected',
    });
    const saved = rest as OrganizationDetail;
    expect(waitingChangeRequest(saved)).toBeNull();
    expect(declinedChangeRequest(saved)).toBeNull();
    expect(wasApprovedOnce(saved)).toBe(false);
    expect(hasLockedNameAndKind(saved)).toBe(false);
    expect(hasLockedNameAndKind({ ...saved, status: 'Approved' })).toBe(true);
    // A request that waits takes a first approval: the page then reads « Validation retirée ».
    expect(wasApprovedOnce({ ...saved, changeRequest: changeRequestFixture() })).toBe(true);
  });

  it('locks the name and the kind of an organisation approved once, whatever its status', () => {
    for (const status of ['Pending', 'Approved', 'Rejected'] as const) {
      expect(hasLockedNameAndKind(organizationDetail({ status }))).toBe(true);
    }
    expect(hasLockedNameAndKind(organizationDetail({ status: 'Pending', approvedAt: null }))).toBe(
      false,
    );
  });
});
