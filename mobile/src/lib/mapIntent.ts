import { useSyncExternalStore } from 'react';

import type { GeoPoint } from '@/api/types';

import type { MapFamily } from './mapKinds';

/**
 * What the search screen asks of the « Carte » tab when it closes: show one
 * kind (a category shortcut) or move the map to a locality. The tab stays
 * mounted under the search screen, so a tiny store hands the request over
 * (like `pendingInvitation`): the tab takes it as soon as it sees it.
 */
export type MapIntent =
  { type: 'family'; family: MapFamily } | { type: 'center'; point: GeoPoint; label: string };

/** A locality to centre the map on; `id` tells a new request from the one already handled. */
export interface CenterRequest {
  id: number;
  point: GeoPoint;
  label: string;
}

let current: MapIntent | null = null;
const listeners = new Set<() => void>();

function emit() {
  listeners.forEach((listener) => listener());
}

/** Asks the map tab to apply `intent` (the search screen then goes back). */
export function requestMapIntent(intent: MapIntent): void {
  current = intent;
  emit();
}

/** Takes the waiting request, once: taking it forgets it. */
export function takeMapIntent(): MapIntent | null {
  const intent = current;
  if (intent) {
    current = null;
    emit();
  }
  return intent;
}

/** Forgets any waiting request (between tests). */
export function resetMapIntent(): void {
  current = null;
  emit();
}

/** The waiting request, `null` when there is none. */
export function useMapIntent(): MapIntent | null {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => current,
    () => null,
  );
}
