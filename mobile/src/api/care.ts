import {
  queryOptions,
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
  type QueryClient,
} from '@tanstack/react-query';

import { api, unwrap } from './client';
import type { MyCareRole, MyWalksPeriod } from './enums';
import { souvenirKeys } from './souvenirs';
import { placesChanged } from './places';
import type { Care, CreateCareRequest } from './types';

/** Items asked for in the Agenda lists (the API maximum is 100). */
export const AGENDA_CARE_LIMIT = 50;

/** Everything about care sits under one root, so one call refreshes every view of it. */
export const careKeys = {
  all: ['care'] as const,
  request: (id: string) => ['care', 'request', id] as const,
  candidates: (id: string) => ['care', 'request', id, 'candidates'] as const,
  care: (id: string) => ['care', 'care', id] as const,
  myRequests: (role: MyCareRole, when: MyWalksPeriod) =>
    ['care', 'me', 'requests', role, when] as const,
  myCares: (role: MyCareRole, when: MyWalksPeriod) => ['care', 'me', 'cares', role, when] as const,
};

/**
 * Makes every view of care current: requests, candidates, cares, the Agenda lists, the feed (a
 * request that is no longer open leaves it) and the map (open requests and available carers are
 * places on it). Not awaited: the write has succeeded, and a mutation
 * that waited for the refetches would keep its button spinning.
 */
export function careChanged(queryClient: QueryClient): void {
  void queryClient.invalidateQueries({ queryKey: careKeys.all });
  void queryClient.invalidateQueries({ queryKey: [...souvenirKeys.all, 'feed'] });
  placesChanged(queryClient);
}

// ---- Reads

/** A request as I may see it (`GET /care-requests/{id}`); 404 `care.not_found` otherwise. */
export const careRequestOptions = (id: string) =>
  queryOptions({
    queryKey: careKeys.request(id),
    queryFn: () => unwrap(api.GET('/api/v1/care-requests/{id}', { params: { path: { id } } })),
  });

export function useCareRequest(id: string) {
  return useQuery(careRequestOptions(id));
}

/** The ranked candidates of a request, for its creator and the owners of its dogs. */
export function useCareCandidates(id: string, enabled: boolean) {
  return useQuery({
    queryKey: careKeys.candidates(id),
    queryFn: () =>
      unwrap(api.GET('/api/v1/care-requests/{id}/applications', { params: { path: { id } } })),
    enabled,
  });
}

/** A care (`GET /cares/{id}`): its carer, the request's creator and the humans of its dogs only. */
export const careOptions = (id: string) =>
  queryOptions({
    queryKey: careKeys.care(id),
    queryFn: () => unwrap(api.GET('/api/v1/cares/{id}', { params: { path: { id } } })),
  });

export function useCare(id: string, enabled = true) {
  return useQuery({ ...careOptions(id), enabled });
}

/** Souvenirs per page of a care journal. */
export const JOURNAL_PAGE_SIZE = 10;

/**
 * The care journal (`GET /cares/{id}/journal`): the souvenirs linked to the care, newest first, for
 * its carer, the request's creator and the humans of its dogs, whatever the souvenir's audience (an
 * opaque cursor: `next` goes back as `before`). It sits under the souvenirs root, so publishing,
 * editing or deleting a souvenir refreshes it.
 */
export function useCareJournal(careId: string) {
  return useInfiniteQuery({
    queryKey: souvenirKeys.ofCare(careId),
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam }) =>
      unwrap(
        api.GET('/api/v1/cares/{id}/journal', {
          params: { path: { id: careId }, query: { before: pageParam, limit: JOURNAL_PAGE_SIZE } },
        }),
      ),
    getNextPageParam: (page) => page?.next ?? undefined,
  });
}

/**
 * `GET /me/care-requests`: my requests (`Owner`: created by me or for dogs I own) or the requests I
 * applied or was invited to (`Carer`), upcoming or past.
 */
export const myCareRequestsOptions = (role: MyCareRole, when: MyWalksPeriod) =>
  queryOptions({
    queryKey: careKeys.myRequests(role, when),
    queryFn: () =>
      unwrap(
        api.GET('/api/v1/me/care-requests', {
          params: { query: { role, when, limit: AGENDA_CARE_LIMIT } },
        }),
      ),
  });

export function useMyCareRequests(role: MyCareRole, when: MyWalksPeriod, enabled = true) {
  return useQuery({ ...myCareRequestsOptions(role, when), enabled });
}

/**
 * `GET /me/cares`: my cares as owner or as carer; `Upcoming` includes the ongoing ones, soonest
 * first. The Agenda reads the cares here rather than through the requests: a long weekly series
 * leaves the upcoming requests after its first week, its next care does not.
 */
export const myCaresOptions = (role: MyCareRole, when: MyWalksPeriod) =>
  queryOptions({
    queryKey: careKeys.myCares(role, when),
    queryFn: () =>
      unwrap(
        api.GET('/api/v1/me/cares', {
          params: { query: { role, when, limit: AGENDA_CARE_LIMIT } },
        }),
      ),
  });

export function useMyCares(role: MyCareRole, when: MyWalksPeriod, enabled = true) {
  return useQuery({ ...myCaresOptions(role, when), enabled });
}

/** True for a care that is `Scheduled` and already started: « En cours » (spec V2 §2). */
export function isCareOngoing(
  care: Pick<Care, 'status' | 'startsAt' | 'endsAt'>,
  now: Date = new Date(),
): boolean {
  return (
    care.status === 'Scheduled' &&
    new Date(care.startsAt).getTime() <= now.getTime() &&
    now.getTime() < new Date(care.endsAt).getTime()
  );
}

/**
 * The care in progress for a dog, among my upcoming cares as owner (`Owner`) or as carer (`Carer`):
 * the dog page shows « En garde chez {prénom} ». `null` when there is none.
 */
export function useOngoingCareForDog(dogId: string, role: MyCareRole | null) {
  const cares = useMyCares(role ?? 'Owner', 'Upcoming', role !== null);
  const now = new Date();
  return (
    cares.data?.find(
      (care) => care.dogs.some((dog) => dog.id === dogId) && isCareOngoing(care, now),
    ) ?? null
  );
}

// ---- Writes: the request

/**
 * `POST /care-requests` (201): a target receives an invitation (`care_invited`), a published request
 * appears in the feed around my area.
 */
export function useCreateCareRequest() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: CreateCareRequest) => unwrap(api.POST('/api/v1/care-requests', { body })),
    meta: { invalidates: [careKeys.all] },
    onSuccess: (request) => {
      queryClient.setQueryData(careKeys.request(request.id), request);
      careChanged(queryClient);
    },
  });
}

/** `POST /care-requests/{id}/cancel`: candidates and carer are told; upcoming cares are cancelled. */
export function useCancelCareRequest(id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () =>
      unwrap(api.POST('/api/v1/care-requests/{id}/cancel', { params: { path: { id } } })),
    meta: { invalidates: [careKeys.all] },
    onSuccess: () => careChanged(queryClient),
  });
}

/** `POST /care-requests/{id}/stop-series`: the upcoming care stays, no other is created. */
export function useStopCareSeries(id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () =>
      unwrap(api.POST('/api/v1/care-requests/{id}/stop-series', { params: { path: { id } } })),
    meta: { invalidates: [careKeys.all] },
    onSuccess: () => careChanged(queryClient),
  });
}

// ---- Writes: applications (each answers a `CareApplicationResponse`; the request is read again)

/** `POST /care-requests/{id}/applications { message }`: 409 `care.already_applied` the second time. */
export function useApplyToCareRequest(id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (message: string) =>
      unwrap(
        api.POST('/api/v1/care-requests/{id}/applications', {
          params: { path: { id } },
          body: { message: message.trim() || null },
        }),
      ),
    meta: { invalidates: [careKeys.all] },
    onSuccess: () => careChanged(queryClient),
  });
}

/**
 * Accepts a pending application (an invitation: its target; an application: the creator). Creates
 * the care and confirms the request: reading the request again gives `currentCareId`.
 */
export function useAcceptCareApplication(id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (applicationId: string) =>
      unwrap(
        api.POST('/api/v1/care-requests/{id}/applications/{applicationId}/accept', {
          params: { path: { id, applicationId } },
        }),
      ),
    meta: { invalidates: [careKeys.all] },
    onSuccess: () => careChanged(queryClient),
  });
}

/** Declines a pending application; the other party receives `care_declined`. */
export function useDeclineCareApplication(id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (applicationId: string) =>
      unwrap(
        api.POST('/api/v1/care-requests/{id}/applications/{applicationId}/decline', {
          params: { path: { id, applicationId } },
        }),
      ),
    meta: { invalidates: [careKeys.all] },
    onSuccess: () => careChanged(queryClient),
  });
}

/** The candidate withdraws their pending application, without notification. */
export function useWithdrawCareApplication(id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (applicationId: string) =>
      unwrap(
        api.DELETE('/api/v1/care-requests/{id}/applications/{applicationId}', {
          params: { path: { id, applicationId } },
        }),
      ),
    meta: { invalidates: [careKeys.all] },
    onSuccess: () => careChanged(queryClient),
  });
}

// ---- Writes: the care

/** `POST /cares/{id}/cancel { reason }` (500 characters at most): the other party is told. */
export function useCancelCare(id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (reason: string) =>
      unwrap(
        api.POST('/api/v1/cares/{id}/cancel', {
          params: { path: { id } },
          body: { reason: reason.trim() || null },
        }),
      ),
    meta: { invalidates: [careKeys.all] },
    onSuccess: (care) => {
      queryClient.setQueryData(careKeys.care(care.id), care);
      careChanged(queryClient);
    },
  });
}
