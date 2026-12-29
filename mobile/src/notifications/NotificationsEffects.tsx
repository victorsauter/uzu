import { useQueryClient, type QueryClient } from '@tanstack/react-query';
import { type Href } from 'expo-router';
import { useEffect, useRef } from 'react';

import { useGuardedRouter } from '@/lib/navigation';
import {
  adminKeys,
  careKeys,
  conversationKeys,
  friendKeys,
  messageKeys,
  reviewKeys,
} from '@/api/keys';
import { friendsChanged, friendshipChanged } from '@/api/friends';
import { administrationOfOrganizationsChanged } from '@/api/adminOrganizations';
import {
  organizationChanged,
  organizationDecided,
  organizationsChanged,
} from '@/api/organizations';
import { careChanged } from '@/api/care';
import { conversationsChanged } from '@/api/conversations';
import { invalidateDogs, usersChanged } from '@/api/profile';
import { souvenirCountsChanged, souvenirsChanged } from '@/api/souvenirs';
import { walkChanged, walksChanged } from '@/api/walks';
import { useSession } from '@/auth';

import { devLog, loadNotifications } from './native';
import { registerDevice } from './registration';
import {
  isForAdministrators,
  notificationTypes,
  targetForNotification,
  type NotificationType,
} from './routing';

/** Everything a notification may be about: what every type did refresh before the mapping. */
function refreshEverything(queryClient: QueryClient): void {
  walksChanged(queryClient);
  careChanged(queryClient);
  organizationsChanged(queryClient);
  friendsChanged(queryClient);
  souvenirsChanged(queryClient);
  conversationsChanged(queryClient);
  invalidateDogs(queryClient);
  void queryClient.invalidateQueries({ queryKey: reviewKeys.all });
}

/** The ids a notification carries: from its payload, or read from its link. */
function idsOf(data: unknown) {
  const payload = (typeof data === 'object' && data !== null ? data : {}) as Record<
    string,
    unknown
  >;
  const target = targetForNotification(data);
  const id = (field: string, fromLink: string | undefined) => {
    const value = payload[field];
    return typeof value === 'string' && value.length > 0 ? value : fromLink;
  };
  return {
    walkId: id('walkId', target?.walkId),
    organizationId: id('organizationId', target?.organizationId),
    userId: id('userId', target?.userId),
    souvenirId: id('souvenirId', target?.souvenirId),
    dogId: id('dogId', target?.dogId),
    conversationId: id('conversationId', target?.conversationId),
  };
}

/**
 * Refreshes what a received notification is about, by type: the walk of a registration or a
 * change (`walkChanged`), the conversation of a message, the organisation of a membership, the
 * friend lists and profile of a friend request, the souvenir of a paw or a comment, the dog of a
 * change of rights, the care of a care event, the reviews of a published review. A type this
 * version does not know, or a type whose payload lacks the id it needs, refreshes everything a
 * notification may be about, as every notification did before (`refreshEverything`).
 */
export function refreshAfterNotification(queryClient: QueryClient, data?: unknown): void {
  const rawType = (data as { type?: unknown } | null | undefined)?.type;
  const type = notificationTypes.find((known) => known === rawType);
  const ids = idsOf(data);
  if (!type || !refreshForType(queryClient, type, ids)) refreshEverything(queryClient);
}

/** False when the payload lacks what the type needs: the caller then refreshes everything. */
function refreshForType(
  queryClient: QueryClient,
  type: NotificationType,
  { walkId, organizationId, userId, souvenirId, dogId, conversationId }: ReturnType<typeof idsOf>,
): boolean {
  switch (type) {
    // Someone registered to a walk I organise: its participants and places left.
    case 'registration_created':
    case 'registration_requested':
      if (!walkId) return false;
      walkChanged(queryClient, { walkId, myWalksRole: 'Organizer' });
      return true;
    // One of my registrations changed: the walk and my lists as a participant.
    case 'registration_accepted':
    case 'registration_declined':
    case 'registration_cancelled_by_owner':
    case 'dog_registered_by_carer':
      if (!walkId) return false;
      walkChanged(queryClient, { walkId, myWalksRole: 'Participant' });
      return true;
    // Its place or time may have changed: any search may now hold it.
    case 'walk_updated':
      if (!walkId) return false;
      walkChanged(queryClient, { walkId, everySearch: true });
      return true;
    case 'walk_cancelled':
    case 'walk_reminder':
      if (!walkId) return false;
      walkChanged(queryClient, { walkId });
      return true;
    // A new walk of a series: in the searches and in my lists, whatever my role in it.
    case 'series_walk_created':
      if (!walkId) return false;
      walkChanged(queryClient, { walkId, everySearch: true, myWalksRole: 'all' });
      return true;
    // A message: the inbox, the badge and that thread (a walk's conversation has the walk's id).
    case 'message_posted': {
      const threadId = conversationId ?? walkId;
      if (!threadId) return false;
      void queryClient.invalidateQueries({ queryKey: conversationKeys.inboxes });
      void queryClient.invalidateQueries({ queryKey: conversationKeys.unread });
      void queryClient.invalidateQueries({ queryKey: messageKeys.conversation(threadId) });
      void queryClient.invalidateQueries({ queryKey: messageKeys.thread(threadId) });
      return true;
    }
    // Someone asked to join an organisation I run: its members.
    case 'membership_requested':
      if (!organizationId) return false;
      organizationChanged(queryClient, organizationId, { walks: false });
      return true;
    // I joined: its page, my list, its walks.
    case 'membership_accepted':
      if (!organizationId) return false;
      organizationChanged(queryClient, organizationId, { walks: true });
      return true;
    // The administrators decided on my organisation, or on its change of name or kind.
    case 'organization_approved':
    case 'organization_change_accepted':
    case 'organization_change_declined':
    case 'organization_rejected':
      if (!organizationId) return false;
      organizationDecided(queryClient, organizationId);
      return true;
    // Administrators: something waits for them.
    case 'organization_submitted':
    case 'organization_change_requested':
      administrationOfOrganizationsChanged(queryClient);
      return true;
    case 'report_created':
      void queryClient.invalidateQueries({ queryKey: adminKeys.reports });
      return true;
    case 'friend_request':
      friendshipChanged(queryClient, {
        userId,
        lists: [friendKeys.requests('Received')],
        friendship: false,
      });
      return true;
    case 'friend_accepted':
      friendshipChanged(queryClient, {
        userId,
        lists: [
          friendKeys.requests('Sent'),
          friendKeys.list(),
          userId ? friendKeys.list(userId) : friendKeys.lists,
          friendKeys.suggestions,
        ],
        friendship: true,
      });
      return true;
    case 'souvenir_pawed':
    case 'souvenir_commented':
      if (!souvenirId) return false;
      souvenirCountsChanged(queryClient, souvenirId);
      return true;
    // A dog of mine was tagged: its souvenirs and gallery, and the souvenir.
    case 'dog_tagged':
      souvenirsChanged(queryClient);
      return true;
    // I became the primary owner: the dog and its humans, not what walks show.
    case 'dog_primary_changed':
      if (!dogId) return false;
      invalidateDogs(queryClient, { dogId, walks: false });
      return true;
    // Its registrations and care requests were cancelled with it.
    case 'dog_deleted':
      invalidateDogs(queryClient, dogId ? { dogId } : {});
      careChanged(queryClient);
      return true;
    case 'care_invited':
    case 'care_application':
    case 'care_declined':
    case 'care_request_cancelled':
    case 'care_accepted':
    case 'care_starting':
    case 'care_cancelled':
    case 'care_completed':
      careChanged(queryClient);
      return true;
    // A review about me: my reviews, my profile, and the care request that shows it.
    case 'review_published':
      void queryClient.invalidateQueries({
        queryKey: userId ? reviewKeys.ofUser(userId) : reviewKeys.ofUsers,
      });
      usersChanged(queryClient, [userId]);
      void queryClient.invalidateQueries({ queryKey: careKeys.all });
      return true;
    // The removed content may be anything I published.
    case 'content_removed':
      return false;
  }
}

/**
 * App-wide notification behaviour, mounted once under the providers; renders
 * nothing and does nothing when push is unavailable:
 * - registers the device after sign-in and at app start (permission granted);
 * - shows notifications received in the foreground and refreshes what each is about;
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
  // The administration is for administrators: a link to it is not followed for anyone else.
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
        if (isForAdministrators(target) && statusRef.current !== 'loading' && !isAdminRef.current)
          return;
        if (signedInRef.current) router.push(target.href);
        else if (statusRef.current === 'loading') waiting.current = target.href;
      };

      const received = notifications.addNotificationReceivedListener((notification) => {
        if (signedInRef.current) {
          refreshAfterNotification(queryClient, notification.request.content.data);
        }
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
