import { useQueryClient, type QueryClient } from '@tanstack/react-query';
import { type Href } from 'expo-router';
import { useEffect, useRef } from 'react';

import { useGuardedRouter } from '@/lib/navigation';
import { friendsChanged } from '@/api/friends';
import { organizationsChanged } from '@/api/organizations';
import { careChanged } from '@/api/care';
import { conversationsChanged } from '@/api/conversations';
import { invalidateDogs } from '@/api/profile';
import { reviewKeys } from '@/api/reviews';
import { souvenirsChanged } from '@/api/souvenirs';
import { walksChanged } from '@/api/walks';
import { useSession } from '@/auth';

import { devLog, loadNotifications } from './native';
import { registerDevice } from './registration';
import { targetForNotification } from './routing';

/**
 * Whatever a notification says, what it may be about is stale: the walks, cares, organisations,
 * friend lists, souvenirs, conversations (with the tab badge), dogs (`dog_deleted`,
 * `dog_primary_changed`) and reviews (`review_published`). Refetch them.
 */
export function refreshAfterNotification(queryClient: QueryClient): void {
  void walksChanged(queryClient);
  careChanged(queryClient);
  void organizationsChanged(queryClient);
  friendsChanged(queryClient);
  souvenirsChanged(queryClient);
  conversationsChanged(queryClient);
  invalidateDogs(queryClient);
  void queryClient.invalidateQueries({ queryKey: reviewKeys.all });
}

/**
 * App-wide notification behaviour, mounted once under the providers; renders
 * nothing and does nothing when push is unavailable:
 * - registers the device after sign-in and at app start (permission granted);
 * - shows notifications received in the foreground and refreshes the walks;
 * - opens the right screen when a notification is tapped, whether the app was
 *   running, in the background or closed (a tap while the stored session is
 *   still being read waits for it; once the person is known to be signed out, a
 *   tap is dropped, and so is one that was waiting: it belongs to an account
 *   that may not be the one signing in next);
 * - registers the device again when the system renews its push token.
 */
export function NotificationsEffects() {
  const { status, user } = useSession();
  const router = useGuardedRouter();
  const queryClient = useQueryClient();
  const signedIn = status === 'signedIn';
  const signedInRef = useRef(signedIn);
  const statusRef = useRef(status);
  // The moderation screen is for administrators: a report link is not followed for anyone else.
  const isAdminRef = useRef(user?.isAdmin === true);
  const waiting = useRef<Href | null>(null);

  useEffect(() => {
    signedInRef.current = signedIn;
    statusRef.current = status;
    isAdminRef.current = user?.isAdmin === true;
    // Signed out for good: a tap kept from before belongs to some other session.
    if (status === 'signedOut') waiting.current = null;
  }, [signedIn, status, user]);

  useEffect(() => {
    if (signedIn) void registerDevice();
  }, [signedIn]);

  // A tap that arrived before the session was ready opens once it is.
  useEffect(() => {
    if (!signedIn || !waiting.current) return;
    const href = waiting.current;
    waiting.current = null;
    const timer = setTimeout(() => router.push(href), 0);
    return () => clearTimeout(timer);
  }, [signedIn, router]);

  useEffect(() => {
    const notifications = loadNotifications();
    if (!notifications) return;
    try {
      notifications.setNotificationHandler({
        handleNotification: async () => ({
          shouldShowBanner: true,
          shouldShowList: true,
          shouldPlaySound: false,
          shouldSetBadge: false,
        }),
      });

      const open = (data: unknown) => {
        const target = targetForNotification(data);
        if (!target) return;
        // While the session is still being read the role is not known yet: the screen checks it too.
        if (target.reportId && statusRef.current !== 'loading' && !isAdminRef.current) return;
        if (signedInRef.current) router.push(target.href);
        else if (statusRef.current === 'loading') waiting.current = target.href;
      };

      const received = notifications.addNotificationReceivedListener((notification) => {
        if (signedInRef.current) refreshAfterNotification(queryClient);
        devLog('received', notification.request.content.data);
      });
      const tapped = notifications.addNotificationResponseReceivedListener((response) => {
        open(response.notification.request.content.data);
        notifications.clearLastNotificationResponse();
      });

      // A rolled push token makes the registered one useless: register the new one.
      const renewed = notifications.addPushTokenListener(() => {
        if (signedInRef.current) void registerDevice();
      });

      const last = notifications.getLastNotificationResponse();
      if (last) {
        open(last.notification.request.content.data);
        notifications.clearLastNotificationResponse();
      }
      return () => {
        received.remove();
        tapped.remove();
        renewed.remove();
      };
    } catch (error) {
      devLog('cannot listen to notifications', error);
    }
  }, [router, queryClient]);

  return null;
}
