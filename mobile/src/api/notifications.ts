import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { api, unwrap } from './client';
import { writeOptimistically } from './optimistic';
import type { DevicePlatform, NotificationPreferences } from './types';

export const preferenceKeys = {
  all: ['me', 'notification-preferences'] as const,
};

export const preferenceNames = [
  'registrations',
  'walkChanges',
  'messages',
  'reminders',
  'social',
  'care',
] as const;
export type PreferenceName = (typeof preferenceNames)[number];

export function useNotificationPreferences() {
  return useQuery({
    queryKey: preferenceKeys.all,
    queryFn: () => unwrap(api.GET('/api/v1/me/notification-preferences')),
  });
}

const PREFERENCES_MUTATION = ['me', 'notification-preferences', 'save'] as const;

/**
 * Saves a change to the preferences (the API wants every value, so the body is
 * the values in the cache plus the change). The switch changes at once; a
 * failure puts the previous values back and the caller shows the error.
 *
 * Two quick toggles must not reach the server out of order, or the older one
 * would win: the saves share a `scope`, so they run one after the other, and
 * each one sends the values as they are when its turn comes (the second
 * includes the first change, even when both happened within one frame). While
 * another save is waiting, a finished one leaves the screen alone: the newer
 * optimistic values stay, and the last answer is the one that is written.
 */
export function useUpdateNotificationPreferences() {
  const queryClient = useQueryClient();
  const othersPending = () => queryClient.isMutating({ mutationKey: PREFERENCES_MUTATION }) > 1;
  return useMutation({
    mutationKey: PREFERENCES_MUTATION,
    scope: { id: 'notification-preferences' },
    mutationFn: (change: Partial<NotificationPreferences>) => {
      const current = queryClient.getQueryData<NotificationPreferences>(preferenceKeys.all);
      return unwrap(
        api.PUT('/api/v1/me/notification-preferences', {
          body: { ...current, ...change } as NotificationPreferences,
        }),
      );
    },
    meta: { invalidates: [preferenceKeys.all] },
    // Shown at once, never taken for confirmed data (`writeOptimistically`): the preferences stay
    // out of the saved cache until the save is settled, so an app killed meanwhile does not
    // restore a value the server never confirmed. `release()` comes before the final write, so
    // that write is saved.
    onMutate: (change) =>
      writeOptimistically(queryClient, [
        {
          filters: { queryKey: preferenceKeys.all, exact: true },
          update: (data) => ({ ...(data as NotificationPreferences), ...change }),
        },
      ]),
    onError: (_error, _next, write) => {
      write?.release();
      // A later save, still waiting, carries every value: it will set things right.
      if (!othersPending()) write?.rollback();
    },
    onSuccess: (saved, _next, write) => {
      write?.release();
      if (!othersPending()) queryClient.setQueryData(preferenceKeys.all, saved);
    },
    onSettled: (_saved, _error, _next, write) => write?.release(),
  });
}

/** `PUT /me/devices`: the Expo push token of this device, for the signed-in user. */
export function putDevice(expoPushToken: string, platform: DevicePlatform) {
  return unwrap(api.PUT('/api/v1/me/devices', { body: { expoPushToken, platform } }));
}

/** `DELETE /me/devices/{token}` (the client URL-encodes the token). */
export async function deleteDevice(token: string) {
  const { response } = await api.DELETE('/api/v1/me/devices/{token}', {
    params: { path: { token } },
  });
  return response;
}
