import {
  keepPreviousData,
  queryOptions,
  useMutation,
  useQuery,
  useQueryClient,
  type QueryClient,
} from '@tanstack/react-query';

import { endOfDay, toApiDateTime } from '@/lib/dates';
import { MAX_SEARCH_RADIUS_KM, radiusForRegion, roundCoordinate, type MapRegion } from '@/lib/geo';

import { api, unwrap } from './client';
import type { CareKind, DogSize, MyWalksPeriod, MyWalksRole } from './enums';
import { walkPlaceholder } from './placeholders';
import type { CreateWalkRequest, GeoPoint, UpdateWalkRequest, WalkDetail } from './types';

export const walkKeys = {
  all: ['walks'] as const,
  search: (params: WalkSearchParams) => ['walks', 'search', params] as const,
  detail: (id: string) => ['walks', id] as const,
  mine: (role: MyWalksRole, when: MyWalksPeriod) => ['me', 'walks', role, when] as const,
};

// ---- Search

export type PeriodFilter = 'today' | 'week' | 'all';
export type SizeFilter = DogSize | 'all';

/**
 * The filters of the « Filtres » sheet. `period` only concerns walks; `size`
 * concerns walks and carers; `careKinds` (empty: no filter) concerns carers and
 * care requests, so it is never sent to `GET /walks`.
 */
export interface WalkFilters {
  period: PeriodFilter;
  size: SizeFilter;
  careKinds: CareKind[];
}

export const defaultWalkFilters: WalkFilters = { period: 'week', size: 'all', careKinds: [] };

/** Query of `GET /walks`. */
export interface WalkSearchParams {
  lat: number;
  lng: number;
  radiusKm: number;
  to?: string;
  size?: DogSize;
  limit: number;
}

/** Results shown at once on the map and the list (the API maximum). */
export const SEARCH_LIMIT = 100;

/**
 * True when a search came back full: the API stops at `SEARCH_LIMIT`, so there
 * may be more walks in the area than the list shows. The screens then say the
 * list is partial instead of announcing « 100 balades » as the total.
 */
export function isSearchCapped(resultCount: number): boolean {
  return resultCount >= SEARCH_LIMIT;
}
const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * Search parameters for the visible map area and the filters: centre of the
 * region, radius covering it (capped to the API maximum), end of the period
 * (the API starts at « now » by itself) and dog size.
 */
export function searchParamsFor(
  region: MapRegion,
  filters: WalkFilters,
  now: Date = new Date(),
): WalkSearchParams {
  return searchParamsAround(region, radiusForRegion(region), filters, now);
}

/** Radius choices of the list-first layout (« autour de moi »), in km. */
export const SEARCH_RADII_KM = [5, 10, 25] as const;
export type SearchRadiusKm = (typeof SEARCH_RADII_KM)[number];
export const DEFAULT_SEARCH_RADIUS_KM: SearchRadiusKm = 10;

/** Search parameters for a circle around a point (the user, or the default centre). */
export function searchParamsAround(
  center: GeoPoint,
  radiusKm: number,
  filters: WalkFilters,
  now: Date = new Date(),
): WalkSearchParams {
  const params: WalkSearchParams = {
    lat: roundCoordinate(center.latitude),
    lng: roundCoordinate(center.longitude),
    radiusKm: Math.min(MAX_SEARCH_RADIUS_KM, radiusKm),
    limit: SEARCH_LIMIT,
  };
  if (filters.period === 'today') params.to = toApiDateTime(endOfDay(now));
  // Rounded to the minute so the query key does not change on every render.
  if (filters.period === 'week') {
    params.to = toApiDateTime(new Date(Math.ceil((now.getTime() + WEEK_MS) / 60_000) * 60_000));
  }
  if (filters.size !== 'all') params.size = filters.size;
  return params;
}

/** How often a search whose refresh failed, with older walks on screen, tries again. */
export const STALE_SEARCH_RETRY_MS = 30_000;

/**
 * How often the searches that follow the map refresh by themselves, silently,
 * while the map is shown (ADR 0060).
 */
export const MAP_AUTO_REFRESH_MS = 60_000;

/**
 * Refetch interval of a search whose last refresh failed over walks loaded
 * earlier (« Impossible d'actualiser… »): every `STALE_SEARCH_RETRY_MS`, so the
 * notice goes away by itself once the API answers again, instead of waiting for
 * the tab to regain focus. `false` otherwise.
 */
export function staleSearchRetryInterval(state: { status: string; data: unknown }): number | false {
  return state.status === 'error' && state.data !== undefined ? STALE_SEARCH_RETRY_MS : false;
}

/** Options of the searches that follow the map (`useWalkSearch`, `usePlaces`). */
export interface SearchRefreshOptions {
  /**
   * Searches again every this many milliseconds (the map passes
   * `MAP_AUTO_REFRESH_MS` while it is shown). Nothing by default.
   */
  autoRefreshMs?: number | false;
}

/**
 * Refetch interval of a search: the retry of a failed refresh (30 s) while it
 * lasts, since it takes priority; otherwise the periodic refresh the caller
 * asked for; otherwise none.
 */
export function searchRefetchInterval(
  state: { status: string; data: unknown },
  autoRefreshMs: number | false = false,
): number | false {
  return staleSearchRetryInterval(state) || autoRefreshMs;
}

/** Nearby walks. Keeps the previous results while a new area loads (no flicker). */
export function useWalkSearch(params: WalkSearchParams | null, options?: SearchRefreshOptions) {
  const autoRefreshMs = options?.autoRefreshMs;
  return useQuery({
    queryKey: params ? walkKeys.search(params) : ['walks', 'search', 'idle'],
    queryFn: () => unwrap(api.GET('/api/v1/walks', { params: { query: params! } })),
    enabled: params !== null,
    placeholderData: keepPreviousData,
    refetchInterval: (query) => searchRefetchInterval(query.state, autoRefreshMs),
  });
}

// ---- Detail and my walks

/** Key and function of `GET /walks/{id}`, shared by the hook and the prefetch on press. */
export const walkOptions = (id: string) =>
  queryOptions({
    queryKey: walkKeys.detail(id),
    queryFn: () => unwrap(api.GET('/api/v1/walks/{id}', { params: { path: { id } } })),
  });

/**
 * The walk. With `fromLists` (the detail screen, which holds back what a list does not know), a
 * walk that a list holds (search, my walks, the feed, an organisation) answers with its header at
 * once (`isPlaceholderData` true) while the detail is read. Without it, nothing is shown before
 * the detail itself (the edit form, the thread).
 */
export function useWalk(id: string, { fromLists = false }: { fromLists?: boolean } = {}) {
  const queryClient = useQueryClient();
  return useQuery({
    ...walkOptions(id),
    placeholderData: fromLists ? () => walkPlaceholder(queryClient, id) : undefined,
  });
}

/** Key and function of `GET /me/walks`, shared by the hook and the launch prefetch. */
export const myWalksOptions = (role: MyWalksRole, when: MyWalksPeriod) =>
  queryOptions({
    queryKey: walkKeys.mine(role, when),
    queryFn: () => unwrap(api.GET('/api/v1/me/walks', { params: { query: { role, when } } })),
  });

export function useMyWalks(role: MyWalksRole, when: MyWalksPeriod, enabled = true) {
  return useQuery({ ...myWalksOptions(role, when), enabled });
}

/**
 * Keeps every view of walks consistent after a change: the detail (set from
 * the response when there is one), the search results, « Mes balades » and the
 * organisation pages (their upcoming walks, with their places left). Also what
 * to call when something a walk displays changes: a participant's name or
 * photo, a dog, the name of the organisation.
 * The refetches start but are not awaited: the write has succeeded, and a
 * mutation that waited for them would keep its button spinning (and invite a
 * second tap, so a second walk) for as long as a slow network takes.
 */
export function walksChanged(queryClient: QueryClient, detail?: WalkDetail): void {
  if (detail) queryClient.setQueryData(walkKeys.detail(detail.id), detail);
  void queryClient.invalidateQueries({ queryKey: walkKeys.all });
  void queryClient.invalidateQueries({ queryKey: ['me', 'walks'] });
  void queryClient.invalidateQueries({ queryKey: ['organizations'] });
}

// ---- Organizer: create, edit, cancel

export function useCreateWalk() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: CreateWalkRequest) => unwrap(api.POST('/api/v1/walks', { body })),
    onSuccess: (detail) => walksChanged(queryClient, detail),
  });
}

export function useUpdateWalk(id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: UpdateWalkRequest) =>
      unwrap(api.PATCH('/api/v1/walks/{id}', { params: { path: { id } }, body })),
    onSuccess: (detail) => walksChanged(queryClient, detail),
  });
}

export function useCancelWalk(id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => unwrap(api.POST('/api/v1/walks/{id}/cancel', { params: { path: { id } } })),
    onSuccess: (detail) => walksChanged(queryClient, detail),
  });
}

/** The organizer stops the weekly series: this walk stays, no further one is created. */
export function useStopSeries(id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () =>
      unwrap(api.POST('/api/v1/walks/{id}/stop-series', { params: { path: { id } } })),
    onSuccess: (detail) => walksChanged(queryClient, detail),
  });
}

// ---- Registrations

export function useRegisterDogs(walkId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (dogIds: string[]) =>
      unwrap(
        api.POST('/api/v1/walks/{id}/registrations', {
          params: { path: { id: walkId } },
          body: { dogIds },
        }),
      ),
    onSuccess: () => walksChanged(queryClient),
  });
}

/** The owner cancels a registration (frees the place). */
export function useCancelRegistration(walkId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (registrationId: string) =>
      unwrap(
        api.DELETE('/api/v1/walks/{id}/registrations/{registrationId}', {
          params: { path: { id: walkId, registrationId } },
        }),
      ),
    onSuccess: () => walksChanged(queryClient),
  });
}

/** The organizer accepts a pending request. */
export function useAcceptRegistration(walkId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (registrationId: string) =>
      unwrap(
        api.POST('/api/v1/walks/{id}/registrations/{registrationId}/accept', {
          params: { path: { id: walkId, registrationId } },
        }),
      ),
    onSuccess: () => walksChanged(queryClient),
  });
}

/** The organizer declines a request or removes a participant (both become `Declined`). */
export function useDeclineRegistration(walkId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (registrationId: string) =>
      unwrap(
        api.POST('/api/v1/walks/{id}/registrations/{registrationId}/decline', {
          params: { path: { id: walkId, registrationId } },
        }),
      ),
    onSuccess: () => walksChanged(queryClient),
  });
}
