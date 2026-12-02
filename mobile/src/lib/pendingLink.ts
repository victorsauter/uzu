import { useSyncExternalStore } from 'react';

import { APP_URL_SCHEME } from './appLinks';

/**
 * Links to a walk or a care (`uzu://walks/<id>`, `uzu://cares/<id>`), as the events of the
 * calendar feed carry them (ADR 0059). The system hands them to `+native-intent`; the route sits
 * behind the sign-in gate, which would drop the link for a signed-out person (or while the stored
 * session is still being read) and, signed in, would open the screen with nothing under it. The
 * link is kept here instead, and the signed-in area opens it over the tabs once the person is
 * known (`src/app/(app)/_layout.tsx`), exactly like an invitation link (`pendingInvitation`).
 *
 * The id is not a secret (the API decides who may see the walk or the care), but the kept link
 * belongs to the person who tapped it: it is forgotten when a session ends.
 */
export type AppLinkTarget =
  | { pathname: '/walks/[id]'; params: { id: string } }
  | { pathname: '/cares/[id]'; params: { id: string } };

// The app link, the path alone, and the Expo Go form (`exp://host:8081/--/walks/<id>`).
const LINK = new RegExp(
  `^(?:${APP_URL_SCHEME}:\\/\\/|\\/|exps?:\\/\\/[^/]+\\/--\\/)(walks|cares)\\/([A-Za-z0-9-]{1,64})\\/?(?:[?#].*)?$`,
);

/** Where a link to a walk or a care leads, or `null` for any other address (`walks/new` included). */
export function appLinkTarget(url: string): AppLinkTarget | null {
  const match = LINK.exec(url.trim());
  if (!match) return null;
  const [, kind, id] = match;
  if (!id || id === 'new') return null;
  return kind === 'walks'
    ? { pathname: '/walks/[id]', params: { id } }
    : { pathname: '/cares/[id]', params: { id } };
}

let pending: AppLinkTarget | null = null;
const listeners = new Set<() => void>();

function emit() {
  listeners.forEach((listener) => listener());
}

/** Keeps `target` for after the sign-in (replacing the one kept before, if any). */
export function setPendingLink(target: AppLinkTarget): void {
  pending = target;
  emit();
}

/** Returns the kept link and forgets it: a link is opened once. */
export function takePendingLink(): AppLinkTarget | null {
  const target = pending;
  if (target === null) return null;
  pending = null;
  emit();
  return target;
}

/** Forgets the kept link (end of a session, tests). */
export function clearPendingLink(): void {
  if (pending === null) return;
  pending = null;
  emit();
}

/** Re-renders when a link starts or stops waiting. */
export function usePendingLink(): boolean {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => pending !== null,
  );
}
