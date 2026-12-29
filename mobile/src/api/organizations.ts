import {
  keepPreviousData,
  queryOptions,
  useMutation,
  useQuery,
  useQueryClient,
  type QueryClient,
} from '@tanstack/react-query';

import { api, unwrap } from './client';
import type { MembershipRole } from './enums';
import { organizationKeys, searchKeys } from './keys';
import { SEARCH_GC_TIME_MS } from './persistence';
import { organizationPlaceholder } from './placeholders';
import { placesChanged } from './places';
import { setDataKeepingRefusal } from './refusals';
import type {
  CreateOrganizationChangeRequest,
  CreateOrganizationRequest,
  MyOrganization,
  OrganizationChangeRequest,
  OrganizationDetail,
  UpdateOrganizationRequest,
} from './types';
import { organizationWalksChanged, walksChanged } from './walks';

export { organizationKeys };

// ---- Reading

/** Approved organisations whose name or city contains `query` (all of them when empty). */
export function useOrganizationSearch(query: string) {
  return useQuery({
    queryKey: organizationKeys.search(query),
    queryFn: () => unwrap(api.GET('/api/v1/organizations', { params: { query: { query } } })),
    gcTime: SEARCH_GC_TIME_MS,
    placeholderData: keepPreviousData,
  });
}

/** Key and function of `GET /me/organizations`, shared by the hook and the launch prefetch. */
export const myOrganizationsOptions = queryOptions({
  queryKey: organizationKeys.mine,
  queryFn: () => unwrap(api.GET('/api/v1/me/organizations')),
});

/** Every membership of mine, whatever its status, with its organisation. */
export function useMyOrganizations() {
  return useQuery(myOrganizationsOptions);
}

/** Key and function of `GET /organizations/{id}`, shared by the hook and the prefetch on press. */
export const organizationOptions = (id: string) =>
  queryOptions({
    queryKey: organizationKeys.detail(id),
    queryFn: () => unwrap(api.GET('/api/v1/organizations/{id}', { params: { path: { id } } })),
  });

/**
 * One organisation. With `fromLists` (the organisation's page, which holds back what a list does
 * not know), an organisation that a list holds (mine, the search) answers with its name, city,
 * description and member count at once (`isPlaceholderData` true) while the page is read.
 */
export function useOrganization(id: string, { fromLists = false }: { fromLists?: boolean } = {}) {
  const queryClient = useQueryClient();
  return useQuery({
    ...organizationOptions(id),
    placeholderData: fromLists ? () => organizationPlaceholder(queryClient, id) : undefined,
  });
}

/**
 * The change of name or kind that waits for the Uzu team; the API gives it to the owner and the
 * educators only. A page saved on the phone by an earlier version has no `changeRequest`: none.
 */
export function waitingChangeRequest(
  page: Partial<Pick<OrganizationDetail, 'changeRequest'>>,
): OrganizationChangeRequest | null {
  return page.changeRequest?.status === 'Pending' ? page.changeRequest : null;
}

/**
 * The latest change of name or kind when it was refused, with its reason (`decisionReason`): the API
 * gives it to the owner only, for 30 days or until they send another request. None on a page saved
 * by an earlier version.
 */
export function declinedChangeRequest(page: OrganizationDetail): OrganizationChangeRequest | null {
  return page.changeRequest?.status === 'Declined' ? page.changeRequest : null;
}

/**
 * Whether the organisation was approved at least once: `approvedAt`, which a withdrawal does not
 * clear, tells a withdrawn approval from a refusal. A page saved by an earlier version has no
 * `approvedAt`: a waiting request, which takes a first approval, says it too. A badge or a card
 * passes the date alone.
 */
export function wasApprovedOnce(
  page: Pick<OrganizationDetail, 'approvedAt'> & Partial<Pick<OrganizationDetail, 'changeRequest'>>,
): boolean {
  return Boolean(page.approvedAt) || waitingChangeRequest(page) !== null;
}

/**
 * Whether the name and the kind change through a request only (ADR 0078): the organisation was
 * approved once, or is approved (a page saved by an earlier version does not say since when).
 * Otherwise the refusal of a save says so (`organization.review_required`), and the edit form then
 * locks them.
 */
export function hasLockedNameAndKind(page: OrganizationDetail): boolean {
  return page.status === 'Approved' || wasApprovedOnce(page);
}

/**
 * Largest page the API gives for each of the two lists (members, requests);
 * its default is 50, which would silently hide the rest of a big organisation.
 */
export const MEMBERS_LIMIT = 100;

/** True when a list came back full: the API stops at `MEMBERS_LIMIT`, so there may be more people. */
export function isMembersListCapped(count: number): boolean {
  return count >= MEMBERS_LIMIT;
}

/** Members and requests: only the owner and the educators may read them (403 otherwise). */
export function useOrganizationMembers(id: string) {
  return useQuery({
    queryKey: organizationKeys.members(id),
    queryFn: () =>
      unwrap(
        api.GET('/api/v1/organizations/{id}/memberships', {
          params: { path: { id }, query: { limit: MEMBERS_LIMIT } },
        }),
      ),
    retry: false,
  });
}

/**
 * Organisations in which I may organise professional walks: approved ones
 * where I am the owner or an educator and my membership is accepted.
 */
export function organizingOrganizations(mine: MyOrganization[] | undefined) {
  return (mine ?? []).filter(
    ({ organization, membership }) =>
      organization.status === 'Approved' &&
      membership.status === 'Accepted' &&
      (membership.role === 'Owner' || membership.role === 'Educator'),
  );
}

/**
 * Refreshes every view of every organisation (search, detail, members, my list) and every walk:
 * for a change whose organisation is not known (a notification without one). Not awaited, like
 * `walksChanged`.
 */
export function organizationsChanged(queryClient: QueryClient): void {
  void queryClient.invalidateQueries({ queryKey: organizationKeys.all });
  void queryClient.invalidateQueries({ queryKey: organizationKeys.mine });
  walksChanged(queryClient);
}

/**
 * Refreshes the views of one organisation: its page and members, the search (name, city, member
 * count), my list (my membership, its member count) and, with `walks`, the walks it organises (its
 * name on them, and those its members may join). Other organisations are left alone. Not awaited,
 * like `walksChanged`.
 */
export function organizationChanged(
  queryClient: QueryClient,
  organizationId: string,
  { walks }: { walks: boolean },
): void {
  void queryClient.invalidateQueries({ queryKey: organizationKeys.detail(organizationId) });
  void queryClient.invalidateQueries({ queryKey: organizationKeys.searches });
  void queryClient.invalidateQueries({ queryKey: organizationKeys.mine });
  if (walks) organizationWalksChanged(queryClient, organizationId);
}

/**
 * After a decision of the administrators on the organisation or on its change request, taken on this
 * phone or learnt from a notification: its name, its kind or its place among the approved ones may
 * have changed, so its page, the search of the organisations, my list, its walks, the pins of the
 * map and the search as you type are read again (V2 §4.14, « In the app »).
 */
export function organizationDecided(queryClient: QueryClient, organizationId: string): void {
  organizationChanged(queryClient, organizationId, { walks: true });
  placesChanged(queryClient);
  void queryClient.invalidateQueries({ queryKey: searchKeys.all });
}

/** What a 404 or 409 refusal of a write on the organisation `id` makes stale (`meta.invalidates`). */
const organizationRecoveryKeys = (id: string) =>
  [organizationKeys.detail(id), organizationKeys.mine] as const;

// ---- Writing

export function useCreateOrganization() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: CreateOrganizationRequest) =>
      unwrap(api.POST('/api/v1/organizations', { body })),
    meta: { invalidates: [organizationKeys.mine, organizationKeys.searches] },
    // Waiting for approval: no walk shows it yet.
    onSuccess: (created) => organizationChanged(queryClient, created.id, { walks: false }),
  });
}

/** Owner only. An empty string clears `description` or `city` (API semantics). */
export function useUpdateOrganization(id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: UpdateOrganizationRequest) =>
      unwrap(api.PATCH('/api/v1/organizations/{id}', { params: { path: { id } }, body })),
    meta: { invalidates: organizationRecoveryKeys(id) },
    // Its walks show its name.
    onSuccess: () => organizationChanged(queryClient, id, { walks: true }),
  });
}

/**
 * After a change request was sent or taken back: the page says so at once, then is read again.
 * No other screen of the owner shows a waiting request (V2 §4.14), so nothing else is refreshed.
 */
function changeRequestChanged(
  queryClient: QueryClient,
  organizationId: string,
  changeRequest: OrganizationChangeRequest | null,
): void {
  const queryKey = organizationKeys.detail(organizationId);
  const page = queryClient.getQueryData<OrganizationDetail>(queryKey);
  if (page) setDataKeepingRefusal(queryClient, queryKey, { ...page, changeRequest });
  void queryClient.invalidateQueries({ queryKey, exact: true });
}

/** « Envoyer la demande »: asks for another name, another kind or both (owner only). */
export function useCreateChangeRequest(organizationId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: CreateOrganizationChangeRequest) =>
      unwrap(
        api.POST('/api/v1/organizations/{id}/change-requests', {
          params: { path: { id: organizationId } },
          body,
        }),
      ),
    meta: { invalidates: organizationRecoveryKeys(organizationId) },
    onSuccess: (created) => changeRequestChanged(queryClient, organizationId, created),
  });
}

/** « Annuler la demande »: takes back the request that waits (owner only, 204). */
export function useWithdrawChangeRequest(organizationId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (requestId: string) => {
      await unwrap(
        api.DELETE('/api/v1/organizations/{id}/change-requests/{requestId}', {
          params: { path: { id: organizationId, requestId } },
        }),
      );
    },
    meta: { invalidates: organizationRecoveryKeys(organizationId) },
    onSuccess: () => changeRequestChanged(queryClient, organizationId, null),
  });
}

/**
 * « Demander une nouvelle validation » (owner only), after a refusal or a withdrawn approval: the
 * organisation waits again. The answer is the page, shown at once; my list shows its state too.
 * Nothing public changes: only its members saw it, and still do.
 */
export function useResubmitOrganization(id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () =>
      unwrap(api.POST('/api/v1/organizations/{id}/resubmit', { params: { path: { id } } })),
    meta: { invalidates: organizationRecoveryKeys(id) },
    onSuccess: (page) => {
      queryClient.setQueryData<OrganizationDetail>(organizationKeys.detail(id), page);
      void queryClient.invalidateQueries({ queryKey: organizationKeys.mine });
    },
  });
}

/** « Demander à rejoindre ». */
export function useRequestMembership(organizationId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () =>
      unwrap(
        api.POST('/api/v1/organizations/{id}/memberships', {
          params: { path: { id: organizationId } },
        }),
      ),
    meta: { invalidates: organizationRecoveryKeys(organizationId) },
    // Its walks are for its members.
    onSuccess: () => organizationChanged(queryClient, organizationId, { walks: true }),
  });
}

/** Withdraws my request, leaves the organisation, or (staff) removes a member. */
export function useRemoveMembership(organizationId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (membershipId: string) =>
      unwrap(
        api.DELETE('/api/v1/organizations/{id}/memberships/{membershipId}', {
          params: { path: { id: organizationId, membershipId } },
        }),
      ),
    meta: { invalidates: organizationRecoveryKeys(organizationId) },
    onSuccess: () => organizationChanged(queryClient, organizationId, { walks: true }),
  });
}

export function useDecideMembership(organizationId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ membershipId, accept }: { membershipId: string; accept: boolean }) =>
      unwrap(
        api.POST(
          accept
            ? '/api/v1/organizations/{id}/memberships/{membershipId}/accept'
            : '/api/v1/organizations/{id}/memberships/{membershipId}/decline',
          { params: { path: { id: organizationId, membershipId } } },
        ),
      ),
    meta: { invalidates: organizationRecoveryKeys(organizationId) },
    // Another person's membership: the page, its members and counts, not the walks.
    onSuccess: () => organizationChanged(queryClient, organizationId, { walks: false }),
  });
}

// ---- Showcase photos

/** Photos of a showcase page (`organization.photo_limit` beyond it). */
export const ORGANIZATION_MAX_PHOTOS = 10;

/**
 * Attaches a draft (`useUploadDraftPhoto`) to an organisation's page: owner only. The API answers
 * with the attached photo, not the page, so it is added to the page already in the cache (then the
 * page is read again): no flicker between the draft and the photo.
 */
export function useAddOrganizationPhoto() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ organizationId, photoId }: { organizationId: string; photoId: string }) =>
      unwrap(
        api.POST('/api/v1/organizations/{id}/photos', {
          params: { path: { id: organizationId } },
          body: { photoId },
        }),
      ),
    meta: { invalidates: [organizationKeys.all] },
    onSuccess: (photo, { organizationId }) => {
      queryClient.setQueryData<OrganizationDetail>(
        organizationKeys.detail(organizationId),
        (page) =>
          page && !page.photos.some((item) => item.id === photo.id)
            ? { ...page, photos: [...page.photos, photo] }
            : page,
      );
      void queryClient.invalidateQueries({ queryKey: organizationKeys.detail(organizationId) });
    },
  });
}

/** Removes a photo from the page (owner only, 204): it leaves the page in the cache at once. */
export function useRemoveOrganizationPhoto() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({
      organizationId,
      photoId,
    }: {
      organizationId: string;
      photoId: string;
    }) => {
      await unwrap(
        api.DELETE('/api/v1/organizations/{id}/photos/{photoId}', {
          params: { path: { id: organizationId, photoId } },
        }),
      );
    },
    meta: { invalidates: [organizationKeys.all] },
    onSuccess: (_, { organizationId, photoId }) => {
      queryClient.setQueryData<OrganizationDetail>(
        organizationKeys.detail(organizationId),
        (page) =>
          page ? { ...page, photos: page.photos.filter((item) => item.id !== photoId) } : page,
      );
      void queryClient.invalidateQueries({ queryKey: organizationKeys.detail(organizationId) });
    },
  });
}

/** Owner only: promote a member to educator or bring an educator back to member. */
export function useChangeRole(organizationId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      membershipId,
      role,
    }: {
      membershipId: string;
      role: Exclude<MembershipRole, 'Owner'>;
    }) =>
      unwrap(
        api.PATCH('/api/v1/organizations/{id}/memberships/{membershipId}', {
          params: { path: { id: organizationId, membershipId } },
          body: { role },
        }),
      ),
    meta: { invalidates: organizationRecoveryKeys(organizationId) },
    onSuccess: () => organizationChanged(queryClient, organizationId, { walks: false }),
  });
}
