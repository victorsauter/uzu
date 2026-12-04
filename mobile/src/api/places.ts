import { keepPreviousData, useQuery, type QueryClient } from '@tanstack/react-query';

import { MAX_SEARCH_RADIUS_KM, radiusForRegion, roundCoordinate, type MapRegion } from '@/lib/geo';

import { api, unwrap } from './client';
import type { CareKind, DogSize, PlaceKind } from './enums';
import { SEARCH_GC_TIME_MS } from './persistence';
import type { GeoPoint } from './types';
import { searchRefetchInterval, type SearchRefreshOptions } from './walks';

/**
 * Always sent: the API's default (50) would silently drop the farthest places
 * of a busy area, and 200 is its maximum (spec V2 §4.14).
 */
export const PLACES_LIMIT = 200;

/** Query of `GET /places`. `kinds` left out means every kind. */
export interface PlaceSearchParams {
  lat: number;
  lng: number;
  radiusKm: number;
  kinds?: PlaceKind[];
  /** Keeps only the carers who accept this dog size (spec V2 §4.17); other places are unaffected. */
  size?: DogSize;
  /** Keeps the carers offering one of these and the care requests of one of them; organisations are unaffected. */
  careKinds?: CareKind[];
  limit: number;
}

export const placeKeys = {
  all: ['places'] as const,
  search: (params: PlaceSearchParams) => ['places', 'search', params] as const,
};

/**
 * Every map and list of places is stale: a care request published or closed, a carer who shows
 * themselves on the map or stops, a block that hides someone. Not awaited, like `walksChanged`.
 */
export function placesChanged(queryClient: QueryClient): void {
  void queryClient.invalidateQueries({ queryKey: placeKeys.all });
}

/**
 * Parameters around a point (the centre of the map, or of the list's circle):
 * the coordinates always go as a pair, rounded like those of the walk search
 * (never stored nor logged by the app), the radius capped to the API maximum.
 */
export function placeParamsAround(
  center: GeoPoint,
  radiusKm: number,
  kinds: PlaceKind[] | undefined,
): PlaceSearchParams {
  const params: PlaceSearchParams = {
    lat: roundCoordinate(center.latitude),
    lng: roundCoordinate(center.longitude),
    radiusKm: Math.min(MAX_SEARCH_RADIUS_KM, radiusKm),
    limit: PLACES_LIMIT,
  };
  if (kinds) params.kinds = kinds;
  return params;
}

/** Parameters for the visible map area: its centre and the radius covering it. */
export function placeParamsFor(
  region: MapRegion,
  kinds: PlaceKind[] | undefined,
): PlaceSearchParams {
  return placeParamsAround(region, radiusForRegion(region), kinds);
}

/**
 * Places around a point, nearest first. `kinds` goes as one comma-separated
 * value (`kinds=Kennel,Professional`), like `careKinds`. Keeps the previous results while a new
 * area loads, like the walk search.
 */
export function usePlaces(params: PlaceSearchParams | null, options?: SearchRefreshOptions) {
  const autoRefreshMs = options?.autoRefreshMs;
  return useQuery({
    queryKey: params ? placeKeys.search(params) : ['places', 'search', 'idle'],
    queryFn: () =>
      unwrap(
        api.GET('/api/v1/places', {
          params: { query: params! },
          querySerializer: { array: { style: 'form', explode: false } },
        }),
      ),
    enabled: params !== null,
    gcTime: SEARCH_GC_TIME_MS,
    placeholderData: keepPreviousData,
    refetchInterval: (query) => searchRefetchInterval(query.state, autoRefreshMs),
  });
}
