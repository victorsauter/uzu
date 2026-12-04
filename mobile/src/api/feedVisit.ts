import { useMutation, useQueryClient } from '@tanstack/react-query';

import { roundCoordinate } from '@/lib/geo';

import { api, unwrap } from './client';
import { ApiError } from './errors';
import type { FeedVisit, GeoPoint } from './types';

/** A visit is posted at most once in this time; in between, the last count stays on screen. */
export const FEED_VISIT_MIN_INTERVAL_MS = 30 * 60 * 1000;

/**
 * The 30-minute rule of the feed greeting: true when no visit was posted yet, or the previous one
 * was posted at least 30 minutes ago. A previous time in the future (the clock moved back) counts
 * as a new visit rather than blocking the greeting until the clock catches up.
 */
export function shouldPostFeedVisit(lastPostedAt: number | null, now: number): boolean {
  if (lastPostedAt === null) return true;
  const elapsed = now - lastPostedAt;
  return elapsed < 0 || elapsed >= FEED_VISIT_MIN_INTERVAL_MS;
}

/** What is remembered of the last visit: when it was posted and what it answered. */
export interface LastFeedVisit {
  postedAt: number;
  visit: FeedVisit | null;
}

/**
 * Held in the query cache so that signing out (which clears it) forgets it; never saved to disk
 * (`persistence.ts`), so the rule applies per app launch.
 */
export const feedVisitKeys = {
  last: ['feed-visit', 'last'] as const,
};

/** `POST /feed/visit`: `null` when the API has no such route (404, an older hosted demo). */
export async function postFeedVisit(position: GeoPoint | null): Promise<FeedVisit | null> {
  try {
    return await unwrap(
      api.POST('/api/v1/feed/visit', {
        // `lat` and `lng` go together, rounded as the feed does, or neither.
        body: position
          ? {
              lat: roundCoordinate(position.latitude),
              lng: roundCoordinate(position.longitude),
            }
          : {},
      }),
    );
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) return null;
    throw error;
  }
}

/**
 * Records a visit to the feed and answers `{ newCount, capped }`, or `null` for « no count »: the
 * API is older (404), the call failed (never an error for the person, the feed is not affected),
 * or no count is known yet. `mutate(position)` takes the same position the feed query uses (or
 * `null`).
 *
 * The 30-minute rule is applied here: when the previous visit was posted less than 30 minutes ago,
 * nothing is posted and the last answer (possibly `null`) is returned. A 404 counts as posted (the
 * older API will not change within the session); any other failure is not remembered, so the next
 * opening of the tab tries again, and meanwhile the last count (if any) stays.
 */
export function useVisitFeed() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (position: GeoPoint | null): Promise<FeedVisit | null> => {
      const last = queryClient.getQueryData<LastFeedVisit>(feedVisitKeys.last);
      const now = Date.now();
      if (!shouldPostFeedVisit(last?.postedAt ?? null, now)) return last?.visit ?? null;
      let visit: FeedVisit | null;
      try {
        visit = await postFeedVisit(position);
      } catch {
        // Not recorded: the next opening of the tab tries again.
        return last?.visit ?? null;
      }
      queryClient.setQueryData<LastFeedVisit>(feedVisitKeys.last, { postedAt: now, visit });
      return visit;
    },
  });
}
