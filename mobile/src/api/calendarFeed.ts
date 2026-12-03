import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { api, unwrap } from './client';
import type { CalendarFeed } from './types';

export const calendarFeedKeys = {
  feed: ['me', 'calendar-feed'] as const,
};

/** The feed turned off: what the cache holds after `DELETE /calendar-feed`. */
export const DISABLED_CALENDAR_FEED: CalendarFeed = {
  enabled: false,
  url: null,
  webcalUrl: null,
  createdAt: null,
};

/**
 * `GET /calendar-feed`: whether the feed is on and its addresses. The addresses are a secret:
 * they live in the query cache only, never in a route, a log or an error report.
 */
export function useCalendarFeed() {
  return useQuery({
    queryKey: calendarFeedKeys.feed,
    queryFn: () => unwrap(api.GET('/api/v1/calendar-feed')),
  });
}

/** `POST /calendar-feed`: turns the feed on (idempotent) and caches the answer. */
export function useEnableCalendarFeed() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => unwrap(api.POST('/api/v1/calendar-feed')),
    meta: { invalidates: [calendarFeedKeys.feed] },
    onSuccess: (feed) => queryClient.setQueryData(calendarFeedKeys.feed, feed),
  });
}

/** `POST /calendar-feed/reset`: a new address, the old one stops working at once (409 when off). */
export function useResetCalendarFeed() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => unwrap(api.POST('/api/v1/calendar-feed/reset')),
    meta: { invalidates: [calendarFeedKeys.feed] },
    onSuccess: (feed) => queryClient.setQueryData(calendarFeedKeys.feed, feed),
  });
}

/** `DELETE /calendar-feed` (204): the address stops working at once. */
export function useDisableCalendarFeed() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => unwrap(api.DELETE('/api/v1/calendar-feed')),
    meta: { invalidates: [calendarFeedKeys.feed] },
    onSuccess: () => queryClient.setQueryData(calendarFeedKeys.feed, DISABLED_CALENDAR_FEED),
  });
}
