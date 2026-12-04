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
import type { CareKind, DogSize, MyWalksPeriod, MyWalksRole, RegistrationStatus } from './enums';
import { writeOptimistically } from './optimistic';
import { SEARCH_GC_TIME_MS } from './persistence';
import { walkPlaceholder } from './placeholders';
import type { CreateWalkRequest, GeoPoint, MyWalk, UpdateWalkRequest, WalkDetail } from './types';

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
    gcTime: SEARCH_GC_TIME_MS,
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

/** True when a list query (an array of items with an `id`) holds the item `id`. */
export function listHolds(data: unknown, id: string): boolean {
  return (
    Array.isArray(data) &&
    data.some((item) => typeof item === 'object' && item !== null && item.id === id)
  );
}

/**
 * Every view of walks is stale: what to call when something a walk displays changes while the
 * walks that show it are not known (a participant's name or photo, a dog, the name of an
 * organisation, a block): every walk and its thread, the searches, « Mes balades » and the
 * organisation pages (their upcoming walks, their members). The refetches start but are not
 * awaited: the write has succeeded, and a mutation that waited for them would keep its button
 * spinning (and invite a second tap) for as long as a slow network takes (ADR 0034).
 */
export function walksChanged(queryClient: QueryClient): void {
  void queryClient.invalidateQueries({ queryKey: walkKeys.all });
  void queryClient.invalidateQueries({ queryKey: ['me', 'walks'] });
  void queryClient.invalidateQueries({ queryKey: ['organizations'] });
}

/** True when a walk, or a list of walks, shows the organisation `id`. */
function showsOrganization(data: unknown, id: string): boolean {
  const walks = Array.isArray(data) ? (data as unknown[]) : [data];
  return walks.some(
    (walk) =>
      typeof walk === 'object' &&
      walk !== null &&
      (walk as { organization?: { id?: string } | null }).organization?.id === id,
  );
}

/**
 * The walks of an organisation are stale (its name changed, or who may join them): the details,
 * searches and « Mes balades » lists that show one of them. Not awaited, like `walksChanged`.
 */
export function organizationWalksChanged(queryClient: QueryClient, organizationId: string): void {
  void queryClient.invalidateQueries({
    queryKey: walkKeys.all,
    predicate: (query) => showsOrganization(query.state.data, organizationId),
  });
  void queryClient.invalidateQueries({
    queryKey: ['me', 'walks'],
    predicate: (query) => showsOrganization(query.state.data, organizationId),
  });
}

/** What changed about one walk, for `walkChanged`. */
export interface WalkChange {
  walkId: string;
  /** The walk as the API answered it: set as its detail, which is then not read again. */
  detail?: WalkDetail;
  /**
   * The walk may have entered searches that did not hold it (created, or its place, time or sizes
   * edited): every search is read again. Otherwise only the searches that hold it are.
   */
  everySearch?: boolean;
  /**
   * The « Mes balades » lists of this role may now hold the walk (`Organizer` after a creation,
   * `Participant` after a registration; `all` when unknown). The lists that already hold it are
   * read again in every case.
   */
  myWalksRole?: MyWalksRole | 'all';
}

/**
 * Keeps the views of one walk consistent after a change, and only those: its detail (from the
 * answer when there is one, otherwise read again with its thread, whose access follows the
 * registrations), the searches and « Mes balades » lists that hold it (plus those it may join, see
 * `WalkChange`), and the page of its organisation (upcoming walks with their places left; every
 * organisation page when the walk is not known). Not awaited, like `walksChanged`.
 *
 * `invalidateQueries` only refetches what a screen shows; the other matching queries are marked
 * stale, a mark the saved cache keeps, and are read again when a screen next shows them.
 */
export function walkChanged(queryClient: QueryClient, change: WalkChange): void {
  const { walkId, detail, everySearch = false, myWalksRole } = change;
  const before = queryClient.getQueryData<WalkDetail>(walkKeys.detail(walkId));
  if (detail) queryClient.setQueryData(walkKeys.detail(walkId), detail);
  else void queryClient.invalidateQueries({ queryKey: walkKeys.detail(walkId) });
  void queryClient.invalidateQueries({
    queryKey: ['walks', 'search'],
    predicate: everySearch ? undefined : (query) => listHolds(query.state.data, walkId),
  });
  void queryClient.invalidateQueries({
    queryKey: ['me', 'walks'],
    predicate: (query) =>
      myWalksRole === 'all' ||
      (myWalksRole !== undefined && query.queryKey[2] === myWalksRole) ||
      listHolds(query.state.data, walkId),
  });
  const known = [before, detail].filter(
    (walk): walk is WalkDetail => walk !== undefined && walk.organization !== undefined,
  );
  if (known.length === 0) {
    // The walk is not known here: any organisation page may list it.
    void queryClient.invalidateQueries({
      queryKey: ['organizations'],
      predicate: (query) => query.queryKey.length === 2 && query.queryKey[1] !== 'search',
    });
    return;
  }
  const organizationIds = new Set(known.flatMap((walk) => walk.organization?.id ?? []));
  for (const id of organizationIds) {
    void queryClient.invalidateQueries({ queryKey: ['organizations', id], exact: true });
  }
}

/** What a 404 or 409 refusal of a write on the walk `id` makes stale (`meta.invalidates`). */
const walkRecoveryKeys = (id: string) =>
  [walkKeys.detail(id), ['walks', 'search'], ['me', 'walks'], ['organizations']] as const;

// ---- Organizer: create, edit, cancel

export function useCreateWalk() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: CreateWalkRequest) => unwrap(api.POST('/api/v1/walks', { body })),
    meta: { invalidates: [['walks', 'search'], ['me', 'walks'], ['organizations']] },
    onSuccess: (detail) =>
      walkChanged(queryClient, {
        walkId: detail.id,
        detail,
        everySearch: true,
        myWalksRole: 'Organizer',
      }),
  });
}

export function useUpdateWalk(id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: UpdateWalkRequest) =>
      unwrap(api.PATCH('/api/v1/walks/{id}', { params: { path: { id } }, body })),
    meta: { invalidates: walkRecoveryKeys(id) },
    // Its place, time or sizes may have changed: it may now be in other searches.
    onSuccess: (detail) => walkChanged(queryClient, { walkId: id, detail, everySearch: true }),
  });
}

export function useCancelWalk(id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => unwrap(api.POST('/api/v1/walks/{id}/cancel', { params: { path: { id } } })),
    meta: { invalidates: walkRecoveryKeys(id) },
    onSuccess: (detail) => walkChanged(queryClient, { walkId: id, detail }),
  });
}

/** The organizer stops the weekly series: this walk stays, no further one is created. */
export function useStopSeries(id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () =>
      unwrap(api.POST('/api/v1/walks/{id}/stop-series', { params: { path: { id } } })),
    meta: { invalidates: walkRecoveryKeys(id) },
    onSuccess: (detail) => walkChanged(queryClient, { walkId: id, detail }),
  });
}

// ---- Registrations

const isActiveRegistration = (status: RegistrationStatus | undefined) =>
  status === 'Pending' || status === 'Accepted';

/**
 * The walk as it is once the registration `registrationId` is cancelled: `Cancelled` in my
 * registrations (the API keeps them, whatever their status), gone from my dogs' registrations, the
 * participants and the pending requests, and one place freed if it was accepted. The walk
 * unchanged (same object) when it holds no such active registration.
 */
export function walkWithoutRegistration(walk: WalkDetail, registrationId: string): WalkDetail {
  if (!Array.isArray(walk.myRegistrations)) return walk;
  const status =
    walk.myRegistrations.find((r) => r.id === registrationId)?.status ??
    walk.myDogsRegistrations.find((r) => r.id === registrationId)?.status ??
    (walk.participants.some((p) => p.registrationId === registrationId) ? 'Accepted' : undefined);
  if (!isActiveRegistration(status)) return walk;
  return {
    ...walk,
    acceptedDogsCount:
      status === 'Accepted' ? Math.max(0, walk.acceptedDogsCount - 1) : walk.acceptedDogsCount,
    myRegistrations: walk.myRegistrations.map((r) =>
      r.id === registrationId ? { ...r, status: 'Cancelled' } : r,
    ),
    myDogsRegistrations: walk.myDogsRegistrations.filter((r) => r.id !== registrationId),
    participants: walk.participants.filter((p) => p.registrationId !== registrationId),
    pendingRegistrations: walk.pendingRegistrations.filter(
      (p) => p.registrationId !== registrationId,
    ),
  };
}

/** The same in a « Mes balades » list: the row of the walk, when it holds that registration of mine. */
function myWalksWithoutRegistration(
  data: unknown,
  walkId: string,
  registrationId: string,
): unknown {
  if (!Array.isArray(data)) return data;
  let changed = false;
  const next = (data as MyWalk[]).map((walk) => {
    const status = walk.myRegistrations?.find((r) => r.id === registrationId)?.status;
    if (walk.id !== walkId || !isActiveRegistration(status)) return walk;
    changed = true;
    return {
      ...walk,
      acceptedDogsCount:
        status === 'Accepted' ? Math.max(0, walk.acceptedDogsCount - 1) : walk.acceptedDogsCount,
      myRegistrations: walk.myRegistrations.map((r) =>
        r.id === registrationId ? { ...r, status: 'Cancelled' as const } : r,
      ),
    };
  });
  return changed ? next : data;
}

/**
 * Registers dogs. Not optimistic: the server often refuses a registration in ordinary use (a walk
 * that filled up, a size not allowed, members only, a dog already registered by another owner) and
 * decides alone between `Accepted` and `Pending` (`Approval` access, capacity rechecked), so a
 * state shown before its answer would often be wrong.
 */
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
    meta: { invalidates: walkRecoveryKeys(walkId) },
    onSuccess: () => walkChanged(queryClient, { walkId, myWalksRole: 'Participant' }),
  });
}

/**
 * The owner cancels a registration (frees the place). Optimistic: the walk and my « Mes balades »
 * rows show it cancelled at once (`walkWithoutRegistration`); a refusal puts them back, and in
 * every case the walk and its lists are read again once the server answered.
 */
export function useCancelRegistration(walkId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (registrationId: string) =>
      unwrap(
        api.DELETE('/api/v1/walks/{id}/registrations/{registrationId}', {
          params: { path: { id: walkId, registrationId } },
        }),
      ),
    meta: { invalidates: walkRecoveryKeys(walkId) },
    onMutate: (registrationId) =>
      writeOptimistically(queryClient, [
        {
          filters: { queryKey: walkKeys.detail(walkId), exact: true },
          update: (walk) => walkWithoutRegistration(walk as WalkDetail, registrationId),
        },
        {
          filters: { queryKey: ['me', 'walks'] },
          update: (list) => myWalksWithoutRegistration(list, walkId, registrationId),
        },
      ]),
    onError: (_error, _registrationId, write) => write?.rollback(),
    onSettled: (_result, _error, _registrationId, write) => {
      walkChanged(queryClient, { walkId });
      write?.release();
    },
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
    meta: { invalidates: walkRecoveryKeys(walkId) },
    onSuccess: () => walkChanged(queryClient, { walkId }),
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
    meta: { invalidates: walkRecoveryKeys(walkId) },
    onSuccess: () => walkChanged(queryClient, { walkId }),
  });
}
