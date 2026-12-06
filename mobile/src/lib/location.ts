import * as Location from 'expo-location';
import { useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';

import type { GeoPoint } from '@/api/types';
import { distanceMeters } from '@/lib/geo';

/**
 * `pending`: still asking; `granted`: `coords` is the device position;
 * `denied`: permission refused; `unavailable`: no position (services off, timeout).
 */
export type LocationStatus = 'pending' | 'granted' | 'denied' | 'unavailable';

export interface UserLocation {
  status: LocationStatus;
  coords: GeoPoint | null;
}

/** Longest wait for a fresh position before falling back to the default centre. */
const POSITION_TIMEOUT_MS = 8000;

/**
 * A fresh position replaces the one already published only when it is further
 * away than this (metres): a GPS reading that merely differs by a few metres
 * must not make the screens search again.
 */
export const POSITION_REFRESH_DISTANCE_M = 500;

/** `promise`, or `null` after `ms`; the timer never outlives the answer. */
export async function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<null>((resolve) => {
        timer = setTimeout(() => resolve(null), ms);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

/** The position, once the permission is granted (last known first, fresh otherwise). */
async function readPosition(): Promise<UserLocation> {
  const position =
    (await Location.getLastKnownPositionAsync({ maxAge: 5 * 60_000 })) ??
    (await withTimeout(
      Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }),
      POSITION_TIMEOUT_MS,
    ));
  if (!position) return { status: 'unavailable', coords: null };
  const { latitude, longitude } = position.coords;
  return { status: 'granted', coords: { latitude, longitude } };
}

function toPoint(position: Location.LocationObject): GeoPoint {
  const { latitude, longitude } = position.coords;
  return { latitude, longitude };
}

/**
 * Two steps, for the screens that only browse around the person: the last
 * known position, of any age, is published at once; then a fresh reading is
 * published only if it is more than `POSITION_REFRESH_DISTANCE_M` away from it.
 * Without a last known position it waits for the fresh one (`unavailable` after
 * the timeout). Never throws; stops publishing once `cancelled()` is true.
 */
async function readPositionInSteps(
  publish: (location: UserLocation) => void,
  cancelled: () => boolean,
): Promise<void> {
  let published: GeoPoint | null = null;
  try {
    const last = await Location.getLastKnownPositionAsync();
    if (cancelled()) return;
    if (last) {
      published = toPoint(last);
      publish({ status: 'granted', coords: published });
    }
    // The fresh reading is not abandoned at the timeout: « unavailable » is published then (the
    // screen can say so), but a fix that arrives later still replaces it. Android's first fix can
    // take longer than the timeout, and dropping it left the « position unavailable » notice on
    // screen next to a working position.
    const reading = Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
    const timer = setTimeout(() => {
      if (!published && !cancelled()) publish({ status: 'unavailable', coords: null });
    }, POSITION_TIMEOUT_MS);
    let fresh: Location.LocationObject;
    try {
      fresh = await reading;
    } finally {
      clearTimeout(timer);
    }
    if (cancelled()) return;
    const point = toPoint(fresh);
    if (!published || distanceMeters(published, point) > POSITION_REFRESH_DISTANCE_M) {
      publish({ status: 'granted', coords: point });
    }
  } catch {
    // A failure after the first step keeps what is published.
    if (!published && !cancelled()) publish({ status: 'unavailable', coords: null });
  }
}

/**
 * Like `requestUserLocation` (asks once), but in the two steps of
 * `readPositionInSteps`: `publish` is called with each position worth showing.
 * Never throws.
 */
async function requestUserLocationInSteps(
  publish: (location: UserLocation) => void,
  cancelled: () => boolean,
): Promise<void> {
  try {
    const permission = await Location.requestForegroundPermissionsAsync();
    if (cancelled()) return;
    if (!permission.granted) {
      publish({ status: 'denied', coords: null });
      return;
    }
  } catch {
    if (!cancelled()) publish({ status: 'unavailable', coords: null });
    return;
  }
  await readPositionInSteps(publish, cancelled);
}

/**
 * Asks once for the « when in use » location permission, then reads the
 * position (last known first, fresh otherwise). Never throws: on refusal or
 * failure the screen keeps working with a default centre.
 */
export async function requestUserLocation(): Promise<UserLocation> {
  try {
    const permission = await Location.requestForegroundPermissionsAsync();
    if (!permission.granted) return { status: 'denied', coords: null };
    return await readPosition();
  } catch {
    return { status: 'unavailable', coords: null };
  }
}

/**
 * Like `requestUserLocation`, but never asks: it reads the permission as it is
 * now. For when the app comes back to the foreground, after the person may
 * have allowed the location in the system settings.
 */
export async function refreshUserLocation(): Promise<UserLocation> {
  try {
    const permission = await Location.getForegroundPermissionsAsync();
    if (!permission.granted) return { status: 'denied', coords: null };
    return await readPosition();
  } catch {
    return { status: 'unavailable', coords: null };
  }
}

export interface UserLocationOptions {
  /**
   * For a screen that places a point from the position (the pin of a walk or of
   * the home area): no stale position, `coords` is a last known position under
   * 5 minutes old or a fresh reading, and nothing is published before it.
   * Without it the hook is quick: see `useUserLocation`.
   */
  precise?: boolean;
}

/**
 * The user's position for a screen, requested on mount. Quick by default: the
 * last known position (any age) is published at once, and the fresh one only
 * replaces it when it is more than `POSITION_REFRESH_DISTANCE_M` away, so the
 * screens start loading without waiting for the GPS. With `precise`, the
 * position is published once, fresh enough to place a point on.
 * A refusal (or no position) is read again each time the app returns to the
 * foreground, so allowing the location in the settings takes effect without
 * restarting.
 */
export function useUserLocation({ precise = false }: UserLocationOptions = {}): UserLocation {
  const [location, setLocation] = useState<UserLocation>({ status: 'pending', coords: null });
  const statusRef = useRef<LocationStatus>('pending');
  useEffect(() => {
    statusRef.current = location.status;
  }, [location.status]);

  useEffect(() => {
    let active = true;
    let refreshing = false;
    if (precise) {
      void requestUserLocation().then((result) => {
        if (active) setLocation(result);
      });
    } else {
      void requestUserLocationInSteps(
        (result) => setLocation(result),
        () => !active,
      );
    }
    const subscription = AppState.addEventListener('change', (state) => {
      const status = statusRef.current;
      if (state !== 'active' || refreshing || status === 'pending' || status === 'granted') return;
      refreshing = true;
      void refreshUserLocation()
        .then((result) => {
          // Nothing new (still refused): keep the same state, no re-render.
          if (active && result.status !== status) setLocation(result);
        })
        .finally(() => {
          refreshing = false;
        });
    });
    return () => {
      active = false;
      subscription.remove();
    };
  }, [precise]);
  return location;
}

/** How old a last known position may be for the map search (10 minutes). */
const KNOWN_POSITION_MAX_AGE_MS = 10 * 60_000;

/**
 * The device position when the app already has it, `null` otherwise: it reads
 * the permission as it is (never asks) and then the last known position (never
 * starts a fresh reading). For screens that only use a position to order
 * results, such as the search. Nothing is read while `enabled` is false (the
 * map's search is mounted with the map, but only needs the position once open).
 */
export function useKnownPosition(enabled = true): GeoPoint | null {
  const [position, setPosition] = useState<GeoPoint | null>(null);
  // Disabled (signed out, map closed): the position is forgotten, so that enabling it again never
  // shows the old one while the new reading, limited to `KNOWN_POSITION_MAX_AGE_MS`, is pending.
  if (!enabled && position !== null) setPosition(null);
  useEffect(() => {
    if (!enabled) return;
    let active = true;
    void (async () => {
      try {
        const permission = await Location.getForegroundPermissionsAsync();
        if (!permission.granted) return;
        const last = await Location.getLastKnownPositionAsync({
          maxAge: KNOWN_POSITION_MAX_AGE_MS,
        });
        if (active && last) {
          setPosition({ latitude: last.coords.latitude, longitude: last.coords.longitude });
        }
      } catch {
        // No position: the search then only leaves the distance out.
      }
    })();
    return () => {
      active = false;
    };
  }, [enabled]);
  return position;
}

/** The live position moves the « Ta position » dot after this many metres. */
const LIVE_POSITION_DISTANCE_M = 5;

/**
 * The device position, followed as it moves, for the « Ta position » dot the app draws on its
 * maps instead of the system's blue dot (issue #83). It never asks for the permission: it reads
 * it as it is (the screen asked already) and gives `null` without it. It starts from the last
 * known position, then follows the device until `enabled` turns false or the screen goes.
 */
export function useLivePosition(enabled: boolean): GeoPoint | null {
  const [position, setPosition] = useState<GeoPoint | null>(null);
  if (!enabled && position !== null) setPosition(null);
  useEffect(() => {
    if (!enabled) return;
    let active = true;
    let subscription: Location.LocationSubscription | null = null;
    void (async () => {
      try {
        const permission = await Location.getForegroundPermissionsAsync();
        if (!active || !permission.granted) return;
        const last = await Location.getLastKnownPositionAsync();
        if (active && last) setPosition(toPoint(last));
        const watching = await Location.watchPositionAsync(
          { accuracy: Location.Accuracy.Balanced, distanceInterval: LIVE_POSITION_DISTANCE_M },
          (next) => {
            if (active) setPosition(toPoint(next));
          },
        );
        if (active) subscription = watching;
        else watching.remove();
      } catch {
        // No position: no dot, as with the system's.
      }
    })();
    return () => {
      active = false;
      subscription?.remove();
    };
  }, [enabled]);
  return position;
}
