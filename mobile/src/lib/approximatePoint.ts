import type { GeoPoint, PlaceResponse } from '@/api/types';

import { isApproximate } from './mapKinds';

/**
 * Radius used if the API ever sent an approximate place without one: half the
 * diagonal of the default 2 km cell (ADR 0047). The API always sends it.
 */
export const FALLBACK_RADIUS_M = 1415;

/** How far from the cell centre a marker may be, as a share of `radiusMeters`. */
export const MAX_OFFSET_SHARE = 0.75;

const METRES_PER_DEGREE_OF_LATITUDE = 111_320;

/** FNV-1a, 32 bits: a small, stable string hash (the same on every device). */
function hashString(value: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < value.length; i += 1) {
    hash ^= value.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

/** Mulberry32: a tiny seeded generator, so the same seed always gives the same numbers in [0, 1). */
function seededRandom(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4_294_967_296;
  };
}

export type ApproximatePlace = Pick<
  PlaceResponse,
  'id' | 'kind' | 'approximate' | 'latitude' | 'longitude' | 'radiusMeters'
>;

/**
 * Where a place is drawn on the map. An exact place (kennel, professional,
 * club, educator) is at its own point. A carer or a care request is only known
 * by the centre of a grid cell of about 2 km, which several people share: the
 * marker is moved to a pseudo-random point of the zone, so that nobody can tell
 * where people live and two people of the same cell do not overlap.
 *
 * The offset is **deterministic** and derived from `place.id` alone (never
 * `Math.random`, the device position or anything else about the person): the
 * same place is at the same spot on every device and after every reload. Two
 * numbers u1, u2 in [0, 1) come from a generator seeded with a hash of the id;
 * the point is at distance `0.75 × radiusMeters × √u1` from the centre (the
 * square root spreads points evenly over the disc) at bearing `2π × u2`,
 * converted to degrees with the latitude.
 *
 * Only for drawing: the lists, the cards and the distances keep the API's values.
 */
export function approximatePoint(place: ApproximatePlace): GeoPoint {
  const centre = { latitude: place.latitude, longitude: place.longitude };
  if (!isApproximate(place)) return centre;
  const next = seededRandom(hashString(place.id));
  const distance = (place.radiusMeters ?? FALLBACK_RADIUS_M) * MAX_OFFSET_SHARE * Math.sqrt(next());
  const bearing = 2 * Math.PI * next();
  const metresNorth = distance * Math.cos(bearing);
  const metresEast = distance * Math.sin(bearing);
  const metresPerDegreeOfLongitude =
    METRES_PER_DEGREE_OF_LATITUDE * Math.max(0.01, Math.cos((place.latitude * Math.PI) / 180));
  return {
    latitude: centre.latitude + metresNorth / METRES_PER_DEGREE_OF_LATITUDE,
    longitude: centre.longitude + metresEast / metresPerDegreeOfLongitude,
  };
}
