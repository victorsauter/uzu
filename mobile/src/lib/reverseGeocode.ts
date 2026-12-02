import * as Location from 'expo-location';

import type { GeoPoint } from '@/api/types';

import { limits } from './forms';
import { withTimeout } from './location';

/** Longest wait for the phone's geocoder before the person types the label. */
const GEOCODE_TIMEOUT_MS = 6000;

/** The part of an address `expo-location` returns that names a place. */
type Place = Partial<
  Pick<Location.LocationGeocodedAddress, 'city' | 'subregion' | 'district' | 'region'>
>;

/**
 * The label to propose for a place: its commune, else the next largest name
 * the geocoder gave. `null` when none fits the label rules (2 to 80 characters).
 */
export function labelFromPlace(place: Place | null | undefined): string | null {
  if (!place) return null;
  for (const candidate of [place.city, place.subregion, place.district, place.region]) {
    const label = candidate?.replace(/\s+/g, ' ').trim();
    if (label && label.length >= limits.homeAreaLabelMin) {
      return label.slice(0, limits.homeAreaLabel);
    }
  }
  return null;
}

/**
 * Suggests a commune label for a point, with the phone's own reverse geocoder
 * (`expo-location`, no third-party service: ADR 0047). The point stays on the
 * phone and is not logged. `null` when the geocoder is unavailable, fails,
 * answers nothing or takes too long: the person then types the label.
 */
export async function reverseGeocode(point: GeoPoint): Promise<string | null> {
  try {
    const places = await withTimeout(
      Location.reverseGeocodeAsync({ latitude: point.latitude, longitude: point.longitude }),
      GEOCODE_TIMEOUT_MS,
    );
    return labelFromPlace(places?.[0]);
  } catch {
    return null;
  }
}
