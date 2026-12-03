import { keepPreviousData, useQuery } from '@tanstack/react-query';

import { roundCoordinate } from '@/lib/geo';

import { api, unwrap } from './client';
import { SEARCH_GC_TIME_MS } from './persistence';
import type { GeoPoint, SearchResponse } from './types';

/** `GET /search` accepts 2 to 50 characters once trimmed (spec V2 §4.17). */
export const SEARCH_MIN_LENGTH = 2;
export const SEARCH_MAX_LENGTH = 50;

export const searchKeys = {
  all: ['search'] as const,
  query: (q: string, lat: number | null, lng: number | null) => ['search', q, lat, lng] as const,
};

/** The text as the API reads it: trimmed, or `null` when it is too short to search. */
export function searchTextFor(query: string): string | null {
  const text = query.trim();
  return text.length >= SEARCH_MIN_LENGTH ? text.slice(0, SEARCH_MAX_LENGTH) : null;
}

/**
 * Organisations and members matching a text (`GET /search`). Nothing is requested
 * while the trimmed text has fewer than 2 characters. The position, when the app
 * has it, only orders and measures organisations (never stored by the API); it goes
 * as a pair, rounded like the other searches. The previous results stay on screen
 * while the next ones load, so the list does not jump while typing.
 */
export function useSearch(query: string, position?: GeoPoint | null) {
  const q = searchTextFor(query);
  const lat = position ? roundCoordinate(position.latitude) : null;
  const lng = position ? roundCoordinate(position.longitude) : null;
  return useQuery<SearchResponse>({
    queryKey: searchKeys.query(q ?? '', lat, lng),
    queryFn: () =>
      unwrap(
        api.GET('/api/v1/search', {
          params: {
            query: { q: q!, ...(lat !== null && lng !== null ? { lat, lng } : {}) },
          },
        }),
      ),
    enabled: q !== null,
    // Typing the same text again within a minute is answered from the cache.
    staleTime: 60_000,
    gcTime: SEARCH_GC_TIME_MS,
    placeholderData: keepPreviousData,
  });
}
