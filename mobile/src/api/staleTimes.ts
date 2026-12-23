import type { QueryKey } from '@tanstack/react-query';

import {
  calendarFeedKeys,
  careKeys,
  feedKeys,
  friendKeys,
  organizationKeys,
  placeKeys,
  preferenceKeys,
  profileKeys,
  reviewKeys,
  souvenirKeys,
  walkKeys,
} from './keys';

/**
 * How long a query's data counts as fresh (`staleTime`), by family of query key: the one place of
 * this rule. Fresh data is shown without a request when a screen mounts, when the app comes back to
 * the foreground and when the network comes back; stale data is shown and read again in the
 * background. An invalidation makes a query stale at once, whatever its family.
 *
 * - **Live** (`LIVE_STALE_MS`, the default, unchanged): whatever another person or the server can
 *   change and that matters right away: my account (`me`, read with `staleTime: 0` by
 *   `useSessionUserSync`), a walk and its thread, public profiles (friendship state), friend lists
 *   and requests, conversations and the unread count, blocks, cares and care requests, souvenirs,
 *   comments and paws, moderation. Every key not in the table below.
 * - **Shared lists** (`SHARED_LIST_STALE_MS`): lists that other people change, where a minute of
 *   delay is harmless and the user's own writes invalidate them: the searches of the map (which also
 *   refresh every minute while shown, ADR 0060), the feed, « Mes balades », the Agenda's care lists,
 *   an organisation's page (its upcoming walks and places left), the souvenirs and galleries of a
 *   person or a dog, reviews, friend suggestions and walk buddies.
 * - **My own reference data** (`OWN_REFERENCE_STALE_MS`): what changes only through the user's own
 *   writes, each of which updates or invalidates it (checked mutation by mutation, README « Data
 *   freshness »): my dogs, a dog's page, my organisations, my carer profile, my notification
 *   preferences, the calendar feed.
 *
 * A query may still set its own `staleTime` (it wins over this table): the search as you type
 * (1 minute) and the session sync of `GET /me` (0) do.
 */

/** Default: unchanged from before the table. */
export const LIVE_STALE_MS = 30_000;
/** Lists that other people change. */
export const SHARED_LIST_STALE_MS = 60_000;
/** Data that only the user's own writes change. */
export const OWN_REFERENCE_STALE_MS = 5 * 60_000;

/** Stands for any one id in a pattern of the table. */
const ANY_ID = Symbol('any id');

interface StaleTimeRule {
  /** What the README calls it. */
  family: string;
  /** Matched part by part from the start of the key; `ANY_ID` matches any string. */
  pattern: readonly (string | typeof ANY_ID)[];
  /** True: the key must have exactly the pattern's length (`['dogs', id]`, not `['dogs', id, 'buddies']`). */
  exact: boolean;
  staleTime: number;
}

/** The table, first match wins. Keys of no family are live (`LIVE_STALE_MS`). */
export const STALE_TIME_RULES: readonly StaleTimeRule[] = [
  // My own reference data.
  {
    family: 'my dogs',
    pattern: profileKeys.myDogs,
    exact: true,
    staleTime: OWN_REFERENCE_STALE_MS,
  },
  {
    family: 'a dog',
    pattern: [...profileKeys.dogs, ANY_ID],
    exact: true,
    staleTime: OWN_REFERENCE_STALE_MS,
  },
  {
    family: 'my organisations',
    pattern: organizationKeys.mine,
    exact: true,
    staleTime: OWN_REFERENCE_STALE_MS,
  },
  {
    family: 'my carer profile',
    pattern: profileKeys.myCarerProfile,
    exact: true,
    staleTime: OWN_REFERENCE_STALE_MS,
  },
  {
    family: 'my notification preferences',
    pattern: preferenceKeys.all,
    exact: true,
    staleTime: OWN_REFERENCE_STALE_MS,
  },
  {
    family: 'the calendar feed',
    pattern: calendarFeedKeys.feed,
    exact: true,
    staleTime: OWN_REFERENCE_STALE_MS,
  },
  // Shared lists.
  {
    family: 'walk searches',
    pattern: walkKeys.searches,
    exact: false,
    staleTime: SHARED_LIST_STALE_MS,
  },
  { family: 'places', pattern: placeKeys.all, exact: false, staleTime: SHARED_LIST_STALE_MS },
  { family: 'my walks', pattern: walkKeys.myLists, exact: false, staleTime: SHARED_LIST_STALE_MS },
  {
    family: 'my care lists',
    pattern: careKeys.myLists,
    exact: false,
    staleTime: SHARED_LIST_STALE_MS,
  },
  {
    family: 'an organisation page',
    pattern: [...organizationKeys.all, ANY_ID],
    exact: true,
    staleTime: SHARED_LIST_STALE_MS,
  },
  {
    family: 'the feed',
    pattern: feedKeys.all,
    exact: false,
    staleTime: SHARED_LIST_STALE_MS,
  },
  {
    family: 'souvenirs of a person',
    pattern: souvenirKeys.ofUsers,
    exact: false,
    staleTime: SHARED_LIST_STALE_MS,
  },
  {
    family: 'souvenirs of a dog',
    pattern: souvenirKeys.ofDogs,
    exact: false,
    staleTime: SHARED_LIST_STALE_MS,
  },
  {
    family: 'galleries',
    pattern: souvenirKeys.galleries,
    exact: false,
    staleTime: SHARED_LIST_STALE_MS,
  },
  {
    family: 'reviews of a person',
    pattern: reviewKeys.ofUsers,
    exact: false,
    staleTime: SHARED_LIST_STALE_MS,
  },
  {
    family: 'friend suggestions',
    pattern: friendKeys.suggestions,
    exact: true,
    staleTime: SHARED_LIST_STALE_MS,
  },
  {
    family: 'walk buddies',
    pattern: friendKeys.walkBuddies,
    exact: true,
    staleTime: SHARED_LIST_STALE_MS,
  },
];

function matches(key: QueryKey, rule: StaleTimeRule): boolean {
  if (rule.exact ? key.length !== rule.pattern.length : key.length < rule.pattern.length) {
    return false;
  }
  return rule.pattern.every((part, index) =>
    part === ANY_ID ? typeof key[index] === 'string' : key[index] === part,
  );
}

/** The `staleTime` of a query key, from the table. */
export function staleTimeForKey(key: QueryKey): number {
  return STALE_TIME_RULES.find((rule) => matches(key, rule))?.staleTime ?? LIVE_STALE_MS;
}
