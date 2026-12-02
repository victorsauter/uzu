import * as Location from 'expo-location';
import { Platform } from 'react-native';
import { useEffect, useState } from 'react';

import type { GeoPoint } from '@/api/types';

import { useDebouncedValue } from './hooks';
import { withTimeout } from './location';
import { normalizeSearchText } from './searchCategories';

/**
 * Localities for the search screen, from the phone's own geocoder
 * (`expo-location`, no third-party service: ADR 0047). `geocodeAsync` turns the
 * text into points (it gives no name), `reverseGeocodeAsync` names each point.
 *
 * What the SDK documents (expo-location 58): on Android both calls need the
 * location permission to have been granted already, and they are rate-limited
 * and "resource consuming", so requests must not pile up. Hence: a long
 * debounce, at most one lookup in flight (a stale one is dropped, not shown),
 * a timeout, and no permission prompt from the search screen: without the
 * permission on Android the lookup simply gives nothing. Every failure gives
 * nothing, silently.
 */

/** Typing pause before the geocoder is asked. */
export const LOCALITY_DEBOUNCE_MS = 600;
/** Shortest text sent to the geocoder. */
export const LOCALITY_MIN_LENGTH = 3;
/** Most localities offered. */
export const MAX_LOCALITIES = 2;
/** Longest wait for the geocoder. */
const GEOCODE_TIMEOUT_MS = 6000;

export interface Locality {
  /** The locality's name (a commune, else the next largest name the geocoder gave). */
  label: string;
  point: GeoPoint;
}

type Address = Partial<
  Pick<
    Location.LocationGeocodedAddress,
    'city' | 'subregion' | 'district' | 'region' | 'postalCode'
  >
>;

/** The name to show for an address: its commune, else the next largest name. */
function nameOf(address: Address | null | undefined): string | null {
  if (!address) return null;
  for (const candidate of [address.city, address.district, address.subregion, address.region]) {
    const name = candidate?.replace(/\s+/g, ' ').trim();
    if (name) return name;
  }
  return null;
}

/**
 * Whether the name answers what was typed: the geocoder also resolves streets
 * and businesses, and naming their commune would show a row that has nothing
 * to do with the text. The typed text must be part of the name, the name part
 * of the text (« mulhouse centre »), or the text the address's postal code.
 */
function answers(typed: string, name: string, postalCode: string | null | undefined): boolean {
  const text = normalizeSearchText(typed);
  const label = normalizeSearchText(name);
  if (!text || !label) return false;
  return (
    label.includes(text) || text.includes(label) || (!!postalCode && text === postalCode.trim())
  );
}

/** Android needs the permission already granted; it is never asked for here. */
async function geocoderAllowed(): Promise<boolean> {
  if (Platform.OS !== 'android') return true;
  const permission = await Location.getForegroundPermissionsAsync();
  return permission.granted;
}

/**
 * Up to `MAX_LOCALITIES` localities matching `text`, without duplicates. Never
 * throws: `[]` when the geocoder is unavailable, fails, takes too long or
 * finds nothing that matches.
 */
export async function findLocalities(text: string): Promise<Locality[]> {
  const typed = text.trim();
  if (typed.length < LOCALITY_MIN_LENGTH) return [];
  try {
    if (!(await geocoderAllowed())) return [];
    const points = await withTimeout(Location.geocodeAsync(typed), GEOCODE_TIMEOUT_MS);
    const found: Locality[] = [];
    for (const point of (points ?? []).slice(0, MAX_LOCALITIES)) {
      const addresses = await withTimeout(
        Location.reverseGeocodeAsync({ latitude: point.latitude, longitude: point.longitude }),
        GEOCODE_TIMEOUT_MS,
      );
      const address = addresses?.[0];
      const label = nameOf(address);
      if (!label || !answers(typed, label, address?.postalCode)) continue;
      if (
        found.some((locality) => normalizeSearchText(locality.label) === normalizeSearchText(label))
      )
        continue;
      found.push({ label, point: { latitude: point.latitude, longitude: point.longitude } });
    }
    return found;
  } catch {
    return [];
  }
}

/**
 * The localities of a text being typed: waits for a pause (`LOCALITY_DEBOUNCE_MS`),
 * needs 3 characters, and drops the answer of a lookup that the typing has since
 * made stale. Nothing while the text is too short.
 */
export function useLocalities(text: string): Locality[] {
  const typed = useDebouncedValue(text.trim(), LOCALITY_DEBOUNCE_MS);
  const [result, setResult] = useState<{ text: string; localities: Locality[] }>({
    text: '',
    localities: [],
  });
  useEffect(() => {
    if (typed.length < LOCALITY_MIN_LENGTH) return;
    let current = true;
    void findLocalities(typed).then((localities) => {
      if (current) setResult({ text: typed, localities });
    });
    return () => {
      current = false;
    };
  }, [typed]);
  // While the next lookup is pending the previous row stays (no jump) as long as the text
  // is still an extension or a shortening of what it was found for; anything else is dropped.
  const live = normalizeSearchText(text);
  const previous = normalizeSearchText(result.text);
  const related = live.startsWith(previous) || previous.startsWith(live);
  return live.length >= LOCALITY_MIN_LENGTH && previous.length > 0 && related
    ? result.localities
    : [];
}
