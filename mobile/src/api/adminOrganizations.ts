import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';

import { api, unwrap } from './client';
import type { AdminOrganizationFilter, RejectableOrganizationStatus } from './enums';
import { adminKeys, organizationKeys } from './keys';
import { organizationDecided } from './organizations';
import { setDataKeepingRefusal } from './refusals';
import type {
  AdminChangeRequest,
  AdminChangeRequestDetail,
  AdminOrganization,
  AdminOrganizationDetail,
  ApproveOrganizationRequest,
} from './types';

/**
 * The administration of the organisations (V2 §4.14, ADR 0078), for administrators only: what waits
 * for them, every organisation, and their decisions. Like the reports (`admin.ts`), every key starts
 * with `admin`, so nothing read here is saved on the device, and a read is not tried again (a 403
 * `admin.forbidden` will not change by asking again). A screen checks `useIsAdmin` first.
 */

/**
 * Longest list the API gives (`limit`, 1 to 100), for the organisations and for the change requests:
 * there is no cursor, so this is all a filter, or a section of « À traiter », can show.
 */
export const ADMIN_ORGANIZATIONS_LIMIT = 100;

/** True when a list came back full: there may be more (« … ou plus »). */
export function isAdminOrganizationsListCapped(count: number): boolean {
  return count >= ADMIN_ORGANIZATIONS_LIMIT;
}

/**
 * The four filters of « Organisations », in the order of the mock-ups (A2, A3): « À traiter »,
 * « Toutes », « Validées », « Refusées ». « À traiter » also shows the change requests that wait
 * (`useOrganizationsToHandle`). Closed organisations are in « Toutes ».
 */
export const adminOrganizationFilters = [
  'Pending',
  'All',
  'Approved',
  'Rejected',
] as const satisfies readonly AdminOrganizationFilter[];

// ---- Reading

/** The organisations of a filter: `Pending`, the oldest sending first; the others, the last event first. */
export function useAdminOrganizations(filter: AdminOrganizationFilter, enabled = true) {
  return useQuery({
    queryKey: adminKeys.organizationList(filter),
    queryFn: () =>
      unwrap(
        api.GET('/api/v1/admin/organizations', {
          params: { query: { status: filter, limit: ADMIN_ORGANIZATIONS_LIMIT } },
        }),
      ),
    enabled,
    retry: false,
  });
}

/** The change requests that wait for an answer, the oldest first. */
export function useAdminChangeRequests(enabled = true) {
  return useQuery({
    queryKey: adminKeys.changeRequestList('Pending'),
    queryFn: () =>
      unwrap(
        api.GET('/api/v1/admin/organization-change-requests', {
          params: { query: { status: 'Pending', limit: ADMIN_ORGANIZATIONS_LIMIT } },
        }),
      ),
    enabled,
    retry: false,
  });
}

/** How much waits in « À traiter »; each count stops at `ADMIN_ORGANIZATIONS_LIMIT`. */
export interface OrganizationsToHandle {
  /** « À valider ». */
  toApprove: number;
  /** « Changements demandés ». */
  changes: number;
  /** Both: an organisation sent again that also asks for a change counts twice (V2 §4.14). */
  total: number;
}

/**
 * The two sections of « À traiter », and their counts for its chip and for the entry of the Profile
 * tab: the counts are the lengths of the two lists the screen itself reads, so no request exists just
 * for a figure. `counts` is undefined until both lists are there: half of it would read as all of it.
 */
export function useOrganizationsToHandle(enabled = true) {
  const organizations = useAdminOrganizations('Pending', enabled);
  const changeRequests = useAdminChangeRequests(enabled);
  const toApprove = organizations.data?.length;
  const changes = changeRequests.data?.length;
  const counts: OrganizationsToHandle | undefined =
    toApprove === undefined || changes === undefined
      ? undefined
      : { toApprove, changes, total: toApprove + changes };
  return { organizations, changeRequests, counts };
}

/** One organisation, whatever its status, with its dates, its latest refusal and its change requests. */
export function useAdminOrganization(id: string) {
  return useQuery({
    queryKey: adminKeys.organization(id),
    queryFn: () =>
      unwrap(api.GET('/api/v1/admin/organizations/{id}', { params: { path: { id } } })),
    retry: false,
  });
}

/** One change request, with its organisation as it is now and the requests it sent before. */
export function useAdminChangeRequest(id: string) {
  return useQuery({
    queryKey: adminKeys.changeRequest(id),
    queryFn: () =>
      unwrap(
        api.GET('/api/v1/admin/organization-change-requests/{id}', { params: { path: { id } } }),
      ),
    retry: false,
  });
}

// ---- After a change

/**
 * Every list and page of the administration of the organisations is stale: a decision changes both
 * families (an organisation shows its requests, a request shows its organisation). The reports are
 * left alone. Not awaited, like `walksChanged`.
 */
export function administrationOfOrganizationsChanged(queryClient: QueryClient): void {
  void queryClient.invalidateQueries({ queryKey: adminKeys.organizations });
  void queryClient.invalidateQueries({ queryKey: adminKeys.changeRequests });
}

/** After a decision: the administration, and what everyone sees of the organisation. */
function decided(queryClient: QueryClient, organizationId: string): void {
  administrationOfOrganizationsChanged(queryClient);
  organizationDecided(queryClient, organizationId);
}

/** What a 404 or 409 refusal of a decision makes stale: what the administrator was reading. */
const refusedDecisionKeys = [adminKeys.organizations, adminKeys.changeRequests] as const;

/** Shows a decision on the cached page at once (its buttons must not stay); it is then read again. */
function showOnPage(
  queryClient: QueryClient,
  answer: AdminOrganization,
  rest: (page: AdminOrganizationDetail) => Partial<AdminOrganizationDetail>,
): void {
  const queryKey = adminKeys.organization(answer.id);
  const page = queryClient.getQueryData<AdminOrganizationDetail>(queryKey);
  if (page) setDataKeepingRefusal(queryClient, queryKey, { ...page, ...answer, ...rest(page) });
}

// ---- Decisions on an organisation

/**
 * « Valider » and « Valider à nouveau »: approves the organisation under the name and the kind that
 * the administrator read, which the screen gives as it showed them. Refused when they changed since
 * (409 `organization.changed_since_review`): the page is then read again.
 */
export function useApproveOrganization(id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ name, kind }: ApproveOrganizationRequest) =>
      unwrap(
        api.POST('/api/v1/admin/organizations/{id}/approve', {
          params: { path: { id } },
          body: { name, kind },
        }),
      ),
    meta: { invalidates: [...refusedDecisionKeys, organizationKeys.detail(id)] },
    onSuccess: (answer) => {
      // The answer has no `lastApprovedAt`: the event dates it. An approval clears the refusal.
      showOnPage(queryClient, answer, (page) => ({
        rejectedAt: null,
        rejectionReason: null,
        lastApprovedAt:
          answer.lastEvent.kind === 'Approved' ? answer.lastEvent.at : page.lastApprovedAt,
      }));
      decided(queryClient, id);
    },
  });
}

/**
 * « Refuser » and « Retirer la validation »: the same call, with a reason of 3 to 500 characters that
 * the owner receives. `expectedStatus` tells them apart: refused when it is no longer the status of the
 * organisation (409 `organization.decided_meanwhile`), and the page is then read again. An
 * organisation already refused keeps its first reason.
 */
export function useRejectOrganization(id: string, expectedStatus: RejectableOrganizationStatus) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (reason: string) =>
      unwrap(
        api.POST('/api/v1/admin/organizations/{id}/reject', {
          params: { path: { id } },
          body: { reason, expectedStatus },
        }),
      ),
    meta: { invalidates: [...refusedDecisionKeys, organizationKeys.detail(id)] },
    onSuccess: (answer, reason) => {
      const { kind, at } = answer.lastEvent;
      showOnPage(queryClient, answer, (page) =>
        page.status === 'Rejected'
          ? {}
          : {
              rejectedAt: kind === 'Rejected' || kind === 'ApprovalWithdrawn' ? at : null,
              rejectionReason: reason.trim(),
            },
      );
      decided(queryClient, id);
    },
  });
}

// ---- Decisions on a change request

/** The answer is the request but its earlier ones: the cached one takes it, then is read again. */
function changeRequestDecided(queryClient: QueryClient, answer: AdminChangeRequest): void {
  const queryKey = adminKeys.changeRequest(answer.id);
  const request = queryClient.getQueryData<AdminChangeRequestDetail>(queryKey);
  if (request) setDataKeepingRefusal(queryClient, queryKey, { ...request, ...answer });
  decided(queryClient, answer.organization.id);
}

/** « Accepter »: applies the name and the kind asked for, together. */
export function useAcceptChangeRequest(id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () =>
      unwrap(
        api.POST('/api/v1/admin/organization-change-requests/{id}/accept', {
          params: { path: { id } },
        }),
      ),
    meta: { invalidates: refusedDecisionKeys },
    onSuccess: (answer) => changeRequestDecided(queryClient, answer),
  });
}

/** « Refuser le changement », with a reason of 3 to 500 characters that the owner receives. */
export function useDeclineChangeRequest(id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (reason: string) =>
      unwrap(
        api.POST('/api/v1/admin/organization-change-requests/{id}/decline', {
          params: { path: { id } },
          body: { reason },
        }),
      ),
    meta: { invalidates: refusedDecisionKeys },
    onSuccess: (answer) => changeRequestDecided(queryClient, answer),
  });
}
