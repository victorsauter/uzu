import { act, fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';
import { Alert } from 'react-native';

import { sessionStore } from '@/auth/sessionStore';
import { config } from '@/lib/config';
import { t } from '@/strings';
import {
  authResponse,
  careFixture,
  careRequestFixture,
  publicUser,
  souvenir,
  testDog,
  testUser,
  walkDetail,
} from '@/test/fixtures';
import { mockApi, ok } from '@/test/mockApi';

import { getPermissionState, offerNotifications, registerDevice, unregisterDevice } from '..';
import { targetForNotification } from '../routing';

type NotificationsMock = typeof import('expo-notifications') & {
  __reset(): void;
  __tap(data: unknown): void;
  __receive(data: unknown): void;
  __renewToken(token: string): void;
  __state: { permission: { granted: boolean; status: string; canAskAgain: boolean } };
};
// eslint-disable-next-line @typescript-eslint/no-require-imports -- the mock of jest.setup.ts
const notifications = require('expo-notifications') as NotificationsMock;

const APP_DIR = './src/app';
const walkId = 'a1a1a1a1-0000-4000-8000-000000000001';
const walkPath = `/api/v1/walks/${walkId}`;
const TOKEN = 'ExponentPushToken[test-token]';
const encodedToken = encodeURIComponent(TOKEN);

function grant() {
  notifications.__state.permission = { granted: true, status: 'granted', canAskAgain: true };
}

beforeEach(() => {
  notifications.__reset();
  jest.clearAllMocks();
  config.easProjectId = 'project-id';
});

afterEach(async () => {
  config.easProjectId = undefined;
  await act(() => sessionStore.clear());
  jest.restoreAllMocks();
});

describe('notification links', () => {
  it('opens the thread for a message and the walk detail for every other type', () => {
    expect(
      targetForNotification({ type: 'message_posted', walkId, url: `uzu://walks/${walkId}` })?.href,
    ).toEqual({ pathname: '/walks/[id]/messages', params: { id: walkId } });
    for (const type of [
      'registration_created',
      'registration_requested',
      'registration_accepted',
      'registration_declined',
      'registration_cancelled_by_owner',
      'walk_updated',
      'walk_cancelled',
      'walk_reminder',
      'series_walk_created',
    ]) {
      expect(targetForNotification({ type, walkId, url: `uzu://walks/${walkId}` })?.href).toEqual({
        pathname: '/walks/[id]',
        params: { id: walkId },
      });
    }
  });

  const conversationId = 'c0c0c0c0-0000-4000-8000-0000000000d1';

  it('opens the conversation of a message (spec V2 §4.15), whatever its kind', () => {
    expect(
      targetForNotification({
        type: 'message_posted',
        conversationId,
        url: `uzu://conversations/${conversationId}`,
      }),
    ).toEqual({
      conversationId,
      type: 'message_posted',
      href: { pathname: '/conversations/[id]', params: { id: conversationId } },
    });
    // Without the payload id, the link alone is enough.
    expect(
      targetForNotification({
        type: 'message_posted',
        url: `uzu://conversations/${conversationId}`,
      })?.href,
    ).toEqual({ pathname: '/conversations/[id]', params: { id: conversationId } });
  });

  it('keeps opening the walk discussion for a message of an older API (walk link, no conversation id)', () => {
    expect(
      targetForNotification({ type: 'message_posted', url: `uzu://walks/${walkId}` })?.href,
    ).toEqual({ pathname: '/walks/[id]/messages', params: { id: walkId } });
  });

  it('refuses a conversation link with another type, another id or a malformed path', () => {
    const bad = [
      { type: 'walk_updated', url: `uzu://conversations/${conversationId}` },
      { url: `uzu://conversations/${conversationId}` },
      {
        type: 'message_posted',
        conversationId: 'other',
        url: `uzu://conversations/${conversationId}`,
      },
      { type: 'message_posted', url: 'uzu://conversations/' },
      { type: 'message_posted', url: `uzu://conversations/${conversationId}/messages` },
      { type: 'message_posted', url: `https://evil.example/conversations/${conversationId}` },
    ];
    for (const data of bad) expect(targetForNotification(data)).toBeNull();
  });

  const organizationId = 'c0c0c0c0-0000-4000-8000-000000000001';
  const organizationUrl = `uzu://organizations/${organizationId}`;

  it('opens the members screen for a membership request, the organisation for the other types', () => {
    expect(
      targetForNotification({ type: 'membership_requested', organizationId, url: organizationUrl }),
    ).toEqual({
      organizationId,
      type: 'membership_requested',
      href: { pathname: '/organizations/[id]/members', params: { id: organizationId } },
    });
    for (const type of [
      'membership_accepted',
      'organization_approved',
      'organization_change_accepted',
      'organization_change_declined',
      'organization_rejected',
    ]) {
      expect(targetForNotification({ type, organizationId, url: organizationUrl })?.href).toEqual({
        pathname: '/organizations/[id]',
        params: { id: organizationId },
      });
    }
  });

  it('applies the same strict validation to organisation links', () => {
    const bad = [
      { url: 'https://evil.example/organizations/abc' },
      { url: 'uzu://evil/organizations/abc' },
      { url: 'uzu://organizations/abc/../../admin' },
      { url: 'uzu://organizations/abc?x=1' },
      { url: 'uzu://organizations/' },
      { url: 'uzu://organizations/abc/members' },
      { url: 'http://organizations/abc' },
      { type: 'membership_accepted', organizationId: 'other', url: 'uzu://organizations/abc' },
      // The type must agree with the kind of link.
      { type: 'membership_accepted', url: `uzu://walks/${walkId}` },
      { type: 'walk_updated', url: 'uzu://organizations/abc' },
    ];
    for (const data of bad) expect(targetForNotification(data)).toBeNull();
  });

  const friendId = '6f1d3c1e-0000-4000-8000-000000000002';

  it('opens « Mes amis » for a friend request and the profile for an accepted one', () => {
    expect(
      targetForNotification({ type: 'friend_request', userId: friendId, url: 'uzu://friends' }),
    ).toEqual({ type: 'friend_request', href: '/friends' });
    expect(
      targetForNotification({
        type: 'friend_accepted',
        userId: friendId,
        url: `uzu://users/${friendId}`,
      }),
    ).toEqual({
      userId: friendId,
      type: 'friend_accepted',
      href: { pathname: '/users/[id]', params: { id: friendId } },
    });
  });

  it('applies the same strict validation to friend links', () => {
    const bad = [
      { url: 'uzu://friends' },
      { url: `uzu://users/${friendId}` },
      { type: 'friend_request', url: 'https://evil.example/friends' },
      { type: 'friend_request', url: 'uzu://evil/friends' },
      { type: 'friend_request', url: 'uzu://friends/../admin' },
      { type: 'friend_request', url: 'uzu://friends?x=1' },
      { type: 'friend_accepted', url: 'uzu://users/abc/../../admin' },
      { type: 'friend_accepted', url: 'uzu://users/' },
      { type: 'friend_accepted', userId: 'other', url: `uzu://users/${friendId}` },
      // The type must agree with the kind of link.
      { type: 'friend_request', url: `uzu://users/${friendId}` },
      { type: 'friend_accepted', url: 'uzu://friends' },
      { type: 'walk_updated', url: `uzu://users/${friendId}` },
      { type: 'friend_request', url: `uzu://walks/${walkId}` },
      { type: 'friend_accepted', url: 'uzu://organizations/abc' },
    ];
    for (const data of bad) expect(targetForNotification(data)).toBeNull();
  });

  const souvenirId = '5e5e5e5e-0000-4000-8000-000000000001';
  const souvenirUrl = `uzu://souvenirs/${souvenirId}`;
  const souvenirTypes = ['souvenir_pawed', 'souvenir_commented', 'dog_tagged'];

  it.each(souvenirTypes)('opens the souvenir for %s', (type) => {
    expect(targetForNotification({ type, souvenirId, url: souvenirUrl })).toEqual({
      souvenirId,
      type,
      href: { pathname: '/souvenirs/[id]', params: { id: souvenirId } },
    });
    // The payload id is optional: the link carries it.
    expect(targetForNotification({ type, url: `${souvenirUrl}/` })?.href).toEqual({
      pathname: '/souvenirs/[id]',
      params: { id: souvenirId },
    });
  });

  it('applies the same strict validation to souvenir links', () => {
    const bad = [
      // The link only goes with one of the three souvenir types.
      { url: souvenirUrl },
      { type: 'walk_updated', url: souvenirUrl },
      { type: 'friend_request', url: souvenirUrl },
      { type: 'membership_requested', url: souvenirUrl },
      { type: 'content_removed', url: souvenirUrl },
      // A souvenir type only goes with its own kind of link.
      { type: 'souvenir_pawed', url: `uzu://walks/${walkId}` },
      { type: 'souvenir_commented', url: 'uzu://organizations/abc' },
      { type: 'dog_tagged', url: `uzu://users/${friendId}` },
      { type: 'dog_tagged', url: 'uzu://friends' },
      // Foreign schemes, hosts, paths and ids.
      { type: 'souvenir_pawed', url: `https://evil.example/souvenirs/${souvenirId}` },
      { type: 'souvenir_pawed', url: `uzu://evil/souvenirs/${souvenirId}` },
      { type: 'souvenir_pawed', url: 'uzu://souvenirs/' },
      { type: 'souvenir_pawed', url: 'uzu://souvenirs/abc/../../admin' },
      { type: 'souvenir_pawed', url: `${souvenirUrl}?x=1` },
      { type: 'souvenir_pawed', souvenirId: 'other', url: souvenirUrl },
    ];
    for (const data of bad) expect(targetForNotification(data)).toBeNull();
  });

  describe('rights on a dog (ADR 0050)', () => {
    const dogId = 'd0d0c1e0-0000-4000-8000-000000000001';

    it('dog_registered_by_carer opens the walk', () => {
      expect(
        targetForNotification({
          type: 'dog_registered_by_carer',
          url: `uzu://walks/${walkId}`,
        }),
      ).toEqual({
        walkId,
        type: 'dog_registered_by_carer',
        href: { pathname: '/walks/[id]', params: { id: walkId } },
      });
    });

    it('dog_primary_changed opens the dog', () => {
      expect(
        targetForNotification({ type: 'dog_primary_changed', dogId, url: `uzu://dogs/${dogId}` }),
      ).toEqual({
        dogId,
        type: 'dog_primary_changed',
        href: { pathname: '/dogs/[id]', params: { id: dogId } },
      });
    });

    it('dog_deleted has no link: nothing opens, even with one', () => {
      expect(targetForNotification({ type: 'dog_deleted' })).toBeNull();
      expect(targetForNotification({ type: 'dog_deleted', url: `uzu://dogs/${dogId}` })).toBeNull();
      expect(
        targetForNotification({ type: 'dog_deleted', url: `uzu://walks/${walkId}` }),
      ).toBeNull();
    });

    it('applies the same strict validation to dog links', () => {
      const bad = [
        // The dog link only goes with its own type.
        { url: `uzu://dogs/${dogId}` },
        { type: 'walk_updated', url: `uzu://dogs/${dogId}` },
        { type: 'dog_registered_by_carer', url: `uzu://dogs/${dogId}` },
        { type: 'souvenir_pawed', url: `uzu://dogs/${dogId}` },
        // And the type only goes with its own link.
        { type: 'dog_primary_changed', url: `uzu://walks/${walkId}` },
        { type: 'dog_primary_changed', url: 'uzu://friends' },
        { type: 'dog_registered_by_carer', url: 'uzu://organizations/abc' },
        // Not one of our links.
        { type: 'dog_primary_changed', url: `https://evil.example/dogs/${dogId}` },
        { type: 'dog_primary_changed', url: `uzu://evil/dogs/${dogId}` },
        { type: 'dog_primary_changed', url: 'uzu://dogs/' },
        { type: 'dog_primary_changed', url: 'uzu://dogs/abc/../../admin' },
        { type: 'dog_primary_changed', dogId: 'other', url: `uzu://dogs/${dogId}` },
      ];
      for (const data of bad) expect(targetForNotification(data)).toBeNull();
    });
  });

  describe('care (spec V2 §4.15)', () => {
    const requestId = 'ca5e0000-0000-4000-8000-000000000001';
    const careId = 'ca5e0000-0000-4000-8000-0000000000c1';

    it.each(['care_invited', 'care_application', 'care_declined', 'care_request_cancelled'])(
      '%s opens the request',
      (type) => {
        expect(
          targetForNotification({
            type,
            careRequestId: requestId,
            url: `uzu://care-requests/${requestId}`,
          }),
        ).toEqual({
          careRequestId: requestId,
          type,
          href: { pathname: '/care-requests/[id]', params: { id: requestId } },
        });
      },
    );

    it.each(['care_accepted', 'care_starting', 'care_cancelled', 'care_completed'])(
      '%s opens the care',
      (type) => {
        expect(targetForNotification({ type, careId, url: `uzu://cares/${careId}` })).toEqual({
          careId,
          type,
          href: { pathname: '/cares/[id]', params: { id: careId } },
        });
      },
    );

    it('opens the reviews of the member when a review is published', () => {
      const userId = '6f1d3c1e-0000-4000-8000-000000000001';
      expect(
        targetForNotification({ type: 'review_published', userId, url: `uzu://reviews/${userId}` }),
      ).toEqual({
        userId,
        type: 'review_published',
        href: { pathname: '/reviews/[userId]', params: { userId } },
      });
      // The payload may leave the user out: the link carries it.
      expect(
        targetForNotification({ type: 'review_published', url: `uzu://reviews/${userId}` })?.href,
      ).toEqual({ pathname: '/reviews/[userId]', params: { userId } });
    });

    it('only follows a reviews link with its own type, and the type never opens another link', () => {
      const userId = 'abc-123';
      const bad = [
        { url: `uzu://reviews/${userId}` },
        { type: 'care_completed', url: `uzu://reviews/${userId}` },
        { type: 'friend_accepted', url: `uzu://reviews/${userId}` },
        { type: 'review_published', url: `uzu://users/${userId}` },
        { type: 'review_published', url: `uzu://cares/${userId}` },
        { type: 'review_published', url: `uzu://walks/${walkId}` },
        { type: 'review_published', url: 'uzu://reviews/' },
        { type: 'review_published', url: 'uzu://reviews/abc/../../admin' },
        { type: 'review_published', url: `https://evil.example/reviews/${userId}` },
        { type: 'review_published', userId: 'other', url: `uzu://reviews/${userId}` },
      ];
      for (const data of bad) expect(targetForNotification(data)).toBeNull();
    });

    it('applies the same strict validation to care links', () => {
      const bad = [
        // Each link only goes with its own types.
        { url: `uzu://care-requests/${requestId}` },
        { url: `uzu://cares/${careId}` },
        { type: 'care_accepted', url: `uzu://care-requests/${requestId}` },
        { type: 'care_invited', url: `uzu://cares/${careId}` },
        { type: 'walk_updated', url: `uzu://cares/${careId}` },
        // And the care types never open another kind of link.
        { type: 'care_invited', url: `uzu://walks/${walkId}` },
        { type: 'care_completed', url: 'uzu://organizations/abc' },
        { type: 'care_starting', url: 'uzu://friends' },
        // Not one of our links.
        { type: 'care_invited', url: `https://evil.example/care-requests/${requestId}` },
        { type: 'care_invited', url: 'uzu://care-requests/' },
        { type: 'care_accepted', url: 'uzu://cares/abc/../../admin' },
        { type: 'care_invited', careRequestId: 'other', url: `uzu://care-requests/${requestId}` },
        { type: 'care_accepted', careId: 'other', url: `uzu://cares/${careId}` },
      ];
      for (const data of bad) expect(targetForNotification(data)).toBeNull();
    });
  });

  describe('report_created (administrators, spec V2 §4.3)', () => {
    const reportId = '6f1d3c1e-0000-4000-8000-000000000009';
    const reportUrl = `uzu://admin/reports/${reportId}`;

    it('opens the report in the moderation screen', () => {
      expect(targetForNotification({ type: 'report_created', reportId, url: reportUrl })).toEqual({
        reportId,
        type: 'report_created',
        href: { pathname: '/admin/reports/[id]', params: { id: reportId } },
      });
      // The payload id is optional: the link carries it.
      expect(targetForNotification({ type: 'report_created', url: `${reportUrl}/` })?.href).toEqual(
        {
          pathname: '/admin/reports/[id]',
          params: { id: reportId },
        },
      );
    });

    it('needs its own link: without one, or with another kind of link, nothing opens', () => {
      const bad = [
        { type: 'report_created' },
        { type: 'report_created', reportId },
        { type: 'report_created', url: `uzu://walks/${walkId}` },
        { type: 'report_created', url: 'uzu://organizations/abc' },
        { type: 'report_created', url: `uzu://souvenirs/${reportId}` },
        { type: 'report_created', url: 'uzu://friends' },
        { type: 'report_created', url: 'uzu://admin/reports' },
        { type: 'report_created', url: 'uzu://admin/reports/' },
        { type: 'report_created', url: 'uzu://admin' },
        // Another id in the payload than in the link.
        { type: 'report_created', reportId: 'other', url: reportUrl },
        // Foreign schemes, hosts and paths.
        { type: 'report_created', url: `https://evil.example/admin/reports/${reportId}` },
        { type: 'report_created', url: `uzu://evil/admin/reports/${reportId}` },
        { type: 'report_created', url: `${reportUrl}?x=1` },
        { type: 'report_created', url: 'uzu://admin/reports/abc/../../x' },
      ];
      for (const data of bad) expect(targetForNotification(data)).toBeNull();
    });

    it('is the only type that follows the report link', () => {
      expect(targetForNotification({ url: reportUrl })).toBeNull();
      for (const type of ['walk_updated', 'message_posted', 'content_removed', 'friend_request']) {
        expect(targetForNotification({ type, url: reportUrl })).toBeNull();
      }
    });
  });

  describe('the administration of the organisations (spec V2 §4.15)', () => {
    const id = '6f1d3c1e-0000-4000-8000-00000000000a';
    const organizationUrl = `uzu://admin/organizations/${id}`;
    const requestUrl = `uzu://admin/organization-change-requests/${id}`;

    it('opens the organisation to validate, and the request to answer', () => {
      expect(
        targetForNotification({
          type: 'organization_submitted',
          organizationId: id,
          url: organizationUrl,
        }),
      ).toEqual({
        organizationId: id,
        type: 'organization_submitted',
        href: { pathname: '/admin/organizations/[id]', params: { id } },
      });
      expect(
        targetForNotification({
          type: 'organization_change_requested',
          changeRequestId: id,
          url: requestUrl,
        }),
      ).toEqual({
        changeRequestId: id,
        type: 'organization_change_requested',
        href: { pathname: '/admin/organization-change-requests/[id]', params: { id } },
      });
    });

    it('follows each link with its own type only, and each type with its own link only', () => {
      const bad = [
        { url: organizationUrl },
        { url: requestUrl },
        { type: 'organization_approved', url: organizationUrl },
        { type: 'organization_rejected', url: organizationUrl },
        { type: 'report_created', url: organizationUrl },
        { type: 'organization_change_requested', url: organizationUrl },
        { type: 'organization_submitted', url: requestUrl },
        { type: 'organization_change_accepted', url: requestUrl },
        { type: 'organization_submitted' },
        { type: 'organization_submitted', url: `uzu://organizations/${id}` },
        { type: 'organization_submitted', url: `uzu://walks/${id}` },
        { type: 'organization_change_requested', url: `uzu://organizations/${id}` },
        { type: 'organization_change_requested', url: `uzu://admin/reports/${id}` },
        { type: 'organization_change_declined', url: `uzu://walks/${id}` },
        // Another id in the payload than in the link.
        { type: 'organization_submitted', organizationId: 'other', url: organizationUrl },
        { type: 'organization_change_requested', changeRequestId: 'other', url: requestUrl },
        // Foreign schemes, hosts and paths.
        { type: 'organization_submitted', url: `https://evil.example/admin/organizations/${id}` },
        { type: 'organization_submitted', url: `uzu://evil/admin/organizations/${id}` },
        { type: 'organization_submitted', url: 'uzu://admin/organizations/' },
        { type: 'organization_submitted', url: `${organizationUrl}/reject` },
        { type: 'organization_change_requested', url: `${requestUrl}?x=1` },
      ];
      for (const data of bad) expect(targetForNotification(data)).toBeNull();
    });
  });

  it('content_removed has no link: nothing opens, even with one', () => {
    expect(targetForNotification({ type: 'content_removed' })).toBeNull();
    expect(
      targetForNotification({ type: 'content_removed', url: `uzu://walks/${walkId}` }),
    ).toBeNull();
  });

  it('ignores anything that is not one of our own walk links', () => {
    const bad = [
      undefined,
      null,
      'uzu://walks/abc',
      {},
      { url: 42 },
      { url: 'https://evil.example/walks/abc' },
      // The former scheme (before the rename to Uzu, ADR 0041) is not followed any more.
      { url: 'dogo://walks/abc' },
      { type: 'walk_updated', walkId: 'abc', url: 'dogo://walks/abc' },
      { url: 'uzu://evil/walks/abc' },
      { url: 'uzu://walks/abc/../../admin' },
      { url: 'uzu://walks/abc?x=1' },
      { url: 'uzu://users/abc' },
      { url: 'http://walks/abc' },
      { url: 'uzu://walks/' },
      { type: 'walk_updated', walkId: 'other', url: 'uzu://walks/abc' },
    ];
    for (const data of bad) expect(targetForNotification(data)).toBeNull();
  });
});

describe('push unavailable (Expo Go, no EAS project)', () => {
  it('never loads the module nor calls the API, and says nothing', async () => {
    config.easProjectId = undefined;
    const { calls } = mockApi({});
    const consoleSpy = [
      jest.spyOn(console, 'error').mockImplementation(() => {}),
      jest.spyOn(console, 'warn').mockImplementation(() => {}),
    ];
    const alert = jest.spyOn(Alert, 'alert');

    await expect(getPermissionState()).resolves.toBe('unavailable');
    await registerDevice();
    await unregisterDevice();
    await offerNotifications();

    expect(calls).toHaveLength(0);
    expect(alert).not.toHaveBeenCalled();
    expect(notifications.getPermissionsAsync).not.toHaveBeenCalled();
    expect(notifications.setNotificationHandler).not.toHaveBeenCalled();
    consoleSpy.forEach((spy) => expect(spy).not.toHaveBeenCalled());
  });

  it('starts the app and signs in without any notification call', async () => {
    config.easProjectId = undefined;
    const { calls } = mockApi({ 'GET /api/v1/me/dogs': () => ok([]) });
    await sessionStore.set(authResponse());
    await renderRouter(APP_DIR, { initialUrl: '/profile' });
    expect(await screen.findByText(t.dog.myDogsEmptyTitle)).toBeTruthy();
    expect(calls.some((c) => c.path.includes('/me/devices'))).toBe(false);
    expect(notifications.addNotificationResponseReceivedListener).not.toHaveBeenCalled();
  });

  it('treats a failing token request as « unavailable », without an error', async () => {
    grant();
    mockApi({});
    jest.mocked(notifications.getExpoPushTokenAsync).mockRejectedValueOnce(new Error('no push'));
    const consoleSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
    const alert = jest.spyOn(Alert, 'alert');

    await expect(registerDevice()).resolves.toBeUndefined();

    expect(consoleSpy).not.toHaveBeenCalled();
    expect(alert).not.toHaveBeenCalled();
  });
});

describe('device registration', () => {
  it('registers the device after sign-in when permission is granted', async () => {
    grant();
    const { calls } = mockApi({
      'PUT /api/v1/me/devices': () => ok({ expoPushToken: TOKEN, platform: 'Ios', updatedAt: 'x' }),
      'GET /api/v1/me/dogs': () => ok([]),
    });
    await sessionStore.set(authResponse());
    await renderRouter(APP_DIR, { initialUrl: '/profile' });

    await waitFor(() => expect(calls.some((c) => c.method === 'PUT')).toBe(true));
    const put = calls.find((c) => c.method === 'PUT')!;
    expect(put.path).toBe('/api/v1/me/devices');
    expect(put.json).toEqual({ expoPushToken: TOKEN, platform: 'Ios' });
    expect(notifications.getExpoPushTokenAsync).toHaveBeenCalledWith({ projectId: 'project-id' });
  });

  it('registers the new token when the system rolls it, and removes the old one', async () => {
    grant();
    const NEW_TOKEN = 'ExponentPushToken[renewed-token]';
    const { calls } = mockApi({
      'PUT /api/v1/me/devices': () => ok({ expoPushToken: TOKEN, platform: 'Ios', updatedAt: 'x' }),
      [`DELETE /api/v1/me/devices/${encodedToken}`]: () => new Response(null, { status: 204 }),
      'GET /api/v1/me/dogs': () => ok([]),
    });
    await sessionStore.set(authResponse());
    await renderRouter(APP_DIR, { initialUrl: '/profile' });
    await waitFor(() => expect(calls.filter((c) => c.method === 'PUT')).toHaveLength(1));

    await act(async () => notifications.__renewToken(NEW_TOKEN));

    await waitFor(() => expect(calls.filter((c) => c.method === 'PUT')).toHaveLength(2));
    expect(calls.filter((c) => c.method === 'PUT')[1]!.json).toEqual({
      expoPushToken: NEW_TOKEN,
      platform: 'Ios',
    });
    await waitFor(() =>
      expect(calls.some((c) => c.method === 'DELETE' && c.path.endsWith(encodedToken))).toBe(true),
    );
  });

  it('ignores a renewed token while nobody is signed in', async () => {
    grant();
    const { calls } = mockApi({});
    await renderRouter(APP_DIR, { initialUrl: '/' });
    await screen.findByText(t.app.tagline);

    await act(async () => notifications.__renewToken('ExponentPushToken[renewed-token]'));
    expect(calls.some((c) => c.path.includes('/me/devices'))).toBe(false);
  });

  it('does not ask for permission nor register when it is not granted', async () => {
    const { calls } = mockApi({ 'GET /api/v1/me/dogs': () => ok([]) });
    await sessionStore.set(authResponse());
    await renderRouter(APP_DIR, { initialUrl: '/profile' });
    await screen.findByText(t.dog.myDogsEmptyTitle);

    expect(notifications.requestPermissionsAsync).not.toHaveBeenCalled();
    expect(calls.some((c) => c.path.includes('/me/devices'))).toBe(false);
  });

  it('removes the device (URL-encoded token) before the session is cleared', async () => {
    grant();
    let sessionAtDelete: unknown = 'unset';
    const { calls } = mockApi({
      'PUT /api/v1/me/devices': () => ok({ expoPushToken: TOKEN, platform: 'Ios', updatedAt: 'x' }),
      'GET /api/v1/me/dogs': () => ok([]),
    });
    const originalFetch = globalThis.fetch;
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const request = input instanceof Request ? input : new Request(input, init);
      if (request.method === 'DELETE') {
        sessionAtDelete = sessionStore.getSession();
        return new Response(null, { status: 204 });
      }
      return originalFetch(input, init);
    }) as typeof fetch;

    await sessionStore.set(authResponse());
    await renderRouter(APP_DIR, { initialUrl: '/profile' });
    await waitFor(() => expect(calls.some((c) => c.method === 'PUT')).toBe(true));

    await fireEvent.press(await screen.findByRole('button', { name: t.auth.signOut }));
    await waitFor(() => expect(sessionAtDelete).not.toBe('unset'));
    expect(sessionAtDelete).not.toBeNull();
    await waitFor(() => expect(sessionStore.getSession()).toBeNull());
  });

  it('builds the DELETE address with the encoded token', async () => {
    grant();
    const { calls } = mockApi({
      'DELETE /api/v1/me/devices/ExponentPushToken%5Btest-token%5D': () =>
        new Response(null, { status: 204 }),
    });
    await sessionStore.set(authResponse());
    await unregisterDevice();
    expect(calls).toHaveLength(1);
    expect(calls[0]!.method).toBe('DELETE');
    expect(calls[0]!.request.url).toContain(`/api/v1/me/devices/${encodedToken}`);
  });

  it('signs out even when the removal fails', async () => {
    grant();
    mockApi({
      'GET /api/v1/me/dogs': () => ok([]),
      'DELETE /api/v1/me/devices/ExponentPushToken%5Btest-token%5D': () =>
        new Response('boom', { status: 500 }),
    });
    await sessionStore.set(authResponse());
    await renderRouter(APP_DIR, { initialUrl: '/profile' });
    await fireEvent.press(await screen.findByRole('button', { name: t.auth.signOut }));
    await waitFor(() => expect(sessionStore.getSession()).toBeNull());
  });
});

describe('asking for permission', () => {
  it('explains first, then asks, once', async () => {
    const { calls } = mockApi({
      'PUT /api/v1/me/devices': () => ok({ expoPushToken: TOKEN, platform: 'Ios', updatedAt: 'x' }),
    });
    await sessionStore.set(authResponse());
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});

    await offerNotifications();
    expect(alert).toHaveBeenCalledWith(
      t.notifications.title,
      t.permissions.notifications,
      expect.any(Array),
    );
    expect(notifications.requestPermissionsAsync).not.toHaveBeenCalled();

    const buttons = alert.mock.calls[0]![2] as { text: string; onPress?: () => void }[];
    await act(async () => buttons.find((b) => b.text === t.notifications.allow)!.onPress!());
    expect(notifications.requestPermissionsAsync).toHaveBeenCalled();
    await waitFor(() => expect(calls.some((c) => c.method === 'PUT')).toBe(true));

    await offerNotifications();
    expect(alert).toHaveBeenCalledTimes(1);
  });

  it('remembers that it asked, even when the answer was « Plus tard »', async () => {
    mockApi({});
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    await offerNotifications();
    await offerNotifications();
    expect(alert).toHaveBeenCalledTimes(1);
    expect(notifications.requestPermissionsAsync).not.toHaveBeenCalled();
  });

  it('does not ask when the permission is already decided', async () => {
    grant();
    mockApi({});
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    await offerNotifications();
    expect(alert).not.toHaveBeenCalled();
  });

  it('is offered after registering to a walk', async () => {
    const dog = testDog;
    mockApi({
      [`GET ${walkPath}`]: () => ok(walkDetail()),
      'GET /api/v1/me/dogs': () => ok([dog]),
      [`POST ${walkPath}/registrations`]: () =>
        ok([{ id: 'r1', walkId, dogId: dog.id, status: 'Accepted' }]),
    });
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    await sessionStore.set(authResponse());
    await renderRouter(APP_DIR, { initialUrl: `/walks/${walkId}` });
    // The first dog that can come is chosen beforehand.
    await screen.findByRole('checkbox', { name: `${dog.name}, choisi` });
    await fireEvent.press(screen.getByRole('button', { name: /^Inscrire/ }));
    await waitFor(() =>
      expect(alert).toHaveBeenCalledWith(
        t.notifications.title,
        t.permissions.notifications,
        expect.any(Array),
      ),
    );
  });
});

describe('receiving and tapping notifications', () => {
  const routes = {
    [`GET ${walkPath}`]: () => ok(walkDetail({ isOrganizer: true })),
    [`GET ${walkPath}/messages`]: () => ok({ hasMore: false, items: [] }),
    'GET /api/v1/me/dogs': () => ok([]),
  };

  async function start() {
    await sessionStore.set(authResponse());
    await renderRouter(APP_DIR, { initialUrl: '/profile' });
    await screen.findByText(t.dog.myDogsEmptyTitle);
  }

  it('reads the dogs again when a notification is received in the foreground', async () => {
    const { calls } = mockApi(routes);
    await start();
    const dogReads = () => calls.filter((c) => c.path === '/api/v1/me/dogs').length;
    const before = dogReads();

    await act(async () => notifications.__receive({ type: 'dog_deleted' }));

    await waitFor(() => expect(dogReads()).toBeGreaterThan(before));
  });

  it('opens the walk detail when the app is running', async () => {
    mockApi(routes);
    await start();
    await act(async () =>
      notifications.__tap({ type: 'walk_updated', walkId, url: `uzu://walks/${walkId}` }),
    );
    await waitFor(() => expect(screen).toHavePathname(`/walks/${walkId}`));
  });

  it('opens the thread for a message', async () => {
    mockApi(routes);
    await start();
    await act(async () =>
      notifications.__tap({ type: 'message_posted', walkId, url: `uzu://walks/${walkId}` }),
    );
    await waitFor(() => expect(screen).toHavePathname(`/walks/${walkId}/messages`));
  });

  it('opens a walk conversation link on the walk discussion', async () => {
    // A walk conversation has the walk's id: the route sends it on to the walk discussion.
    mockApi({
      ...routes,
      [`GET /api/v1/conversations/${walkId}`]: () =>
        ok({
          id: walkId,
          kind: 'Walk',
          title: 'Tour du lac',
          avatars: [],
          lastMessage: null,
          unreadCount: 1,
          walkId,
          careRequestId: null,
          members: [],
          canSend: true,
        }),
    });
    await start();
    await act(async () =>
      notifications.__tap({
        type: 'message_posted',
        conversationId: walkId,
        url: `uzu://conversations/${walkId}`,
      }),
    );
    await waitFor(() => expect(screen).toHavePathname(`/walks/${walkId}/messages`));
  });

  it('opens the right screen when the app was closed', async () => {
    mockApi(routes);
    (notifications as unknown as { __state: { last: unknown } }).__state.last = {
      notification: {
        request: {
          content: {
            data: { type: 'message_posted', walkId, url: `uzu://walks/${walkId}` },
          },
        },
      },
    };
    await sessionStore.set(authResponse());
    await renderRouter(APP_DIR, { initialUrl: '/profile' });
    await waitFor(() => expect(screen).toHavePathname(`/walks/${walkId}/messages`));
    expect(notifications.clearLastNotificationResponse).toHaveBeenCalled();
  });

  it.each([
    ['membership_requested', '/members'],
    ['membership_accepted', ''],
    ['organization_approved', ''],
  ])('opens the organisation for %s', async (type, suffix) => {
    const organizationId = 'c0c0c0c0-0000-4000-8000-000000000001';
    mockApi({
      ...routes,
      [`GET /api/v1/organizations/${organizationId}`]: () =>
        ok({
          id: organizationId,
          name: 'Club canin du lac',
          description: '',
          city: null,
          status: 'Approved',
          createdAt: '2026-11-01T10:00:00Z',
          memberCount: 1,
          educators: [],
          myMembership: { id: 'm', role: 'Owner', status: 'Accepted' },
          upcomingWalks: [],
        }),
      [`GET /api/v1/organizations/${organizationId}/memberships`]: () =>
        ok({ members: [], requests: [] }),
    });
    await start();
    await act(async () =>
      notifications.__tap({
        type,
        organizationId,
        url: `uzu://organizations/${organizationId}`,
      }),
    );
    await waitFor(() => expect(screen).toHavePathname(`/organizations/${organizationId}${suffix}`));
  });

  it('opens the care request, then the care, when care notifications are tapped', async () => {
    const request = careRequestFixture();
    const care = careFixture();
    mockApi({
      ...routes,
      [`GET /api/v1/care-requests/${request.id}`]: () => ok(request),
      [`GET /api/v1/cares/${care.id}`]: () => ok(care),
    });
    await start();
    await act(async () =>
      notifications.__tap({
        type: 'care_invited',
        careRequestId: request.id,
        url: `uzu://care-requests/${request.id}`,
      }),
    );
    await waitFor(() => expect(screen).toHavePathname(`/care-requests/${request.id}`));
    await act(async () =>
      notifications.__tap({
        type: 'care_accepted',
        careId: care.id,
        url: `uzu://cares/${care.id}`,
      }),
    );
    await waitFor(() => expect(screen).toHavePathname(`/cares/${care.id}`));
  });

  it('opens the reviews of the member when « Nouvel avis » is tapped', async () => {
    mockApi({
      ...routes,
      [`GET /api/v1/users/${testUser.id}/reviews`]: () => ok({ items: [], next: null }),
      [`GET /api/v1/users/${testUser.id}`]: () => ok(publicUser({ id: testUser.id })),
    });
    await start();
    await act(async () =>
      notifications.__tap({
        type: 'review_published',
        userId: testUser.id,
        url: `uzu://reviews/${testUser.id}`,
      }),
    );
    await waitFor(() => expect(screen).toHavePathname(`/reviews/${testUser.id}`));
  });

  it('opens « Mes amis » when a friend request notification is tapped', async () => {
    mockApi({
      ...routes,
      'GET /api/v1/me/friends': () => ok({ items: [], next: null }),
      'GET /api/v1/me/friend-requests': () => ok({ items: [], next: null }),
      'GET /api/v1/me/friend-suggestions': () => ok([]),
    });
    await start();
    await act(async () =>
      notifications.__tap({
        type: 'friend_request',
        userId: '6f1d3c1e-0000-4000-8000-000000000002',
        url: 'uzu://friends',
      }),
    );
    await waitFor(() => expect(screen).toHavePathname('/friends'));
  });

  it('opens the profile of the new friend when an accepted request notification is tapped', async () => {
    const userId = '6f1d3c1e-0000-4000-8000-000000000002';
    mockApi({
      ...routes,
      [`GET /api/v1/users/${userId}`]: () => ok(publicUser({ friendshipState: 'Friend' })),
      'GET /api/v1/me/blocks': () => ok([]),
    });
    await start();
    await act(async () =>
      notifications.__tap({ type: 'friend_accepted', userId, url: `uzu://users/${userId}` }),
    );
    await waitFor(() => expect(screen).toHavePathname(`/users/${userId}`));
    expect(await screen.findByText('Hugo Bernard')).toBeTruthy();
  });

  it.each(['souvenir_pawed', 'souvenir_commented', 'dog_tagged'])(
    'opens the souvenir when a %s notification is tapped',
    async (type) => {
      const souvenirId = '5e5e5e5e-0000-4000-8000-000000000001';
      mockApi({
        ...routes,
        [`GET /api/v1/souvenirs/${souvenirId}`]: () => ok(souvenir({ id: souvenirId })),
        [`GET /api/v1/souvenirs/${souvenirId}/comments`]: () => ok({ items: [], next: null }),
      });
      await start();
      await act(async () =>
        notifications.__tap({ type, souvenirId, url: `uzu://souvenirs/${souvenirId}` }),
      );
      await waitFor(() => expect(screen).toHavePathname(`/souvenirs/${souvenirId}`));
      expect(await screen.findByText('Belle balade au bord du lac.')).toBeTruthy();
    },
  );

  it('opens the souvenir when the app was closed', async () => {
    const souvenirId = '5e5e5e5e-0000-4000-8000-000000000001';
    mockApi({
      ...routes,
      [`GET /api/v1/souvenirs/${souvenirId}`]: () => ok(souvenir({ id: souvenirId })),
      [`GET /api/v1/souvenirs/${souvenirId}/comments`]: () => ok({ items: [], next: null }),
    });
    (notifications as unknown as { __state: { last: unknown } }).__state.last = {
      notification: {
        request: {
          content: {
            data: {
              type: 'souvenir_commented',
              souvenirId,
              url: `uzu://souvenirs/${souvenirId}`,
            },
          },
        },
      },
    };
    await sessionStore.set(authResponse());
    await renderRouter(APP_DIR, { initialUrl: '/profile' });
    await waitFor(() => expect(screen).toHavePathname(`/souvenirs/${souvenirId}`));
  });

  it('refreshes the souvenirs when a notification arrives', async () => {
    const souvenirId = '5e5e5e5e-0000-4000-8000-000000000001';
    const path = `/api/v1/souvenirs/${souvenirId}`;
    const { calls } = mockApi({
      ...routes,
      [`GET ${path}`]: () => ok(souvenir({ id: souvenirId })),
      [`GET ${path}/comments`]: () => ok({ items: [], next: null }),
    });
    await start();
    await act(async () =>
      notifications.__tap({
        type: 'souvenir_pawed',
        souvenirId,
        url: `uzu://souvenirs/${souvenirId}`,
      }),
    );
    await waitFor(() => expect(screen).toHavePathname(`/souvenirs/${souvenirId}`));
    const before = calls.filter((c) => c.path === path).length;
    await act(async () =>
      notifications.__receive({
        type: 'souvenir_pawed',
        souvenirId,
        url: `uzu://souvenirs/${souvenirId}`,
      }),
    );
    await waitFor(() =>
      expect(calls.filter((c) => c.path === path).length).toBeGreaterThan(before),
    );
  });

  describe('report_created', () => {
    const reportId = '6f1d3c1e-0000-4000-8000-000000000009';
    const reportData = { type: 'report_created', reportId, url: `uzu://admin/reports/${reportId}` };
    const reportRoutes = {
      ...routes,
      'GET /api/v1/me/organizations': () => ok([]),
      'GET /api/v1/me': () => ok({ ...testUser, isAdmin: true }),
      [`GET /api/v1/admin/reports/${reportId}`]: () =>
        ok({
          id: reportId,
          type: 'Spam',
          facts: 'Publicité répétée.',
          status: 'Open',
          adminNote: null,
          createdAt: '2026-11-20T10:00:00Z',
          reporter: null,
          targetUser: null,
          targetDog: null,
          walk: null,
          contentKind: null,
          contentId: null,
          contentSnapshot: null,
          content: null,
        }),
    };

    it('opens the report when an administrator taps it', async () => {
      mockApi(reportRoutes);
      await sessionStore.set(authResponse({ user: { isAdmin: true } }));
      await renderRouter(APP_DIR, { initialUrl: '/profile' });
      await screen.findByText(t.dog.myDogsEmptyTitle);

      await act(async () => notifications.__tap(reportData));

      await waitFor(() => expect(screen).toHavePathname(`/admin/reports/${reportId}`));
      expect(await screen.findByText('Publicité répétée.')).toBeTruthy();
    });

    it('does nothing for an account that is not an administrator, and fails nowhere', async () => {
      const { calls } = mockApi({
        ...reportRoutes,
        'GET /api/v1/me': () => ok({ ...testUser, isAdmin: false }),
      });
      const consoleSpy = [
        jest.spyOn(console, 'error').mockImplementation(() => {}),
        jest.spyOn(console, 'warn').mockImplementation(() => {}),
      ];
      await start();

      await act(async () => {
        notifications.__receive(reportData);
        notifications.__tap(reportData);
      });
      await expect(
        waitFor(() => expect(screen).toHavePathname(`/admin/reports/${reportId}`), {
          timeout: 400,
        }),
      ).rejects.toBeDefined();

      expect(screen).toHavePathname('/profile');
      expect(calls.some((call) => call.path.startsWith('/api/v1/admin/'))).toBe(false);
      expect(screen.queryByText(t.states.errorTitle)).toBeNull();
      expect(screen.queryByText(t.states.crashTitle)).toBeNull();
      consoleSpy.forEach((spy) => expect(spy).not.toHaveBeenCalled());
    });

    it('is received without a link without navigating or failing', async () => {
      mockApi({ ...routes, 'GET /api/v1/me/organizations': () => ok([]) });
      const consoleSpy = [
        jest.spyOn(console, 'error').mockImplementation(() => {}),
        jest.spyOn(console, 'warn').mockImplementation(() => {}),
      ];
      await start();

      await act(async () => {
        notifications.__receive({ type: 'report_created' });
        notifications.__tap({ type: 'report_created' });
      });

      expect(screen).toHavePathname('/profile');
      expect(screen.queryByText(t.states.errorTitle)).toBeNull();
      expect(screen.queryByText(t.states.crashTitle)).toBeNull();
      expect(notifications.clearLastNotificationResponse).toHaveBeenCalled();
      consoleSpy.forEach((spy) => expect(spy).not.toHaveBeenCalled());
    });
  });

  // The two screens do not exist yet: the path followed is what is checked.
  describe.each([
    ['organization_submitted', 'organizations'],
    ['organization_change_requested', 'organization-change-requests'],
  ])('%s', (type, path) => {
    const id = '6f1d3c1e-0000-4000-8000-00000000000a';
    const data = { type, url: `uzu://admin/${path}/${id}` };
    const startAs = async (isAdmin: boolean) => {
      const mocked = mockApi({
        ...routes,
        'GET /api/v1/me/organizations': () => ok([]),
        'GET /api/v1/me': () => ok({ ...testUser, isAdmin }),
      });
      await sessionStore.set(authResponse({ user: { isAdmin } }));
      await renderRouter(APP_DIR, { initialUrl: '/profile' });
      await screen.findByText(t.dog.myDogsEmptyTitle);
      return mocked;
    };

    it('opens its screen when an administrator taps it', async () => {
      await startAs(true);
      await act(async () => notifications.__tap(data));
      await waitFor(() => expect(screen).toHavePathname(`/admin/${path}/${id}`));
    });

    it('does nothing for an account that is not an administrator', async () => {
      const { calls } = await startAs(false);
      await act(async () => {
        notifications.__receive(data);
        notifications.__tap(data);
      });
      await expect(
        waitFor(() => expect(screen).toHavePathname(`/admin/${path}/${id}`), { timeout: 400 }),
      ).rejects.toBeDefined();
      expect(screen).toHavePathname('/profile');
      expect(calls.some((call) => call.path.startsWith('/api/v1/admin/'))).toBe(false);
    });
  });

  it('receives and taps content_removed without navigating or failing', async () => {
    const { calls } = mockApi({ ...routes, 'GET /api/v1/me/organizations': () => ok([]) });
    const consoleSpy = [
      jest.spyOn(console, 'error').mockImplementation(() => {}),
      jest.spyOn(console, 'warn').mockImplementation(() => {}),
    ];
    await start();
    const before = calls.length;

    await act(async () => {
      notifications.__receive({ type: 'content_removed' });
      notifications.__tap({ type: 'content_removed' });
    });
    await waitFor(() => expect(calls.length).toBeGreaterThanOrEqual(before));

    expect(screen).toHavePathname('/profile');
    expect(screen.queryByText(t.states.errorTitle)).toBeNull();
    expect(screen.queryByText(t.states.crashTitle)).toBeNull();
    consoleSpy.forEach((spy) => expect(spy).not.toHaveBeenCalled());
  });

  it('ignores an organisation link carrying a walk type', async () => {
    mockApi(routes);
    await start();
    await act(async () =>
      notifications.__tap({ type: 'walk_updated', url: 'uzu://organizations/abc' }),
    );
    expect(screen).toHavePathname('/profile');
  });

  it('ignores an unknown or foreign link', async () => {
    mockApi(routes);
    await start();
    await act(async () => {
      notifications.__tap({ type: 'walk_updated', url: 'https://evil.example/walks/1' });
      notifications.__tap({ type: 'walk_updated', url: `https://uzu.example/walks/${walkId}` });
      notifications.__tap({ type: 'walk_updated', walkId, url: `dogo://walks/${walkId}` });
      notifications.__tap({ type: 'walk_updated', url: 'uzu://admin' });
      notifications.__tap({});
    });
    expect(screen).toHavePathname('/profile');
  });

  /** A negative check: the walk the tap pointed to never opens, however long we wait. */
  async function expectToStayOnTheHomeScreen() {
    await expect(
      waitFor(() => expect(screen).toHavePathname(`/walks/${walkId}`), { timeout: 400 }),
    ).rejects.toBeDefined();
    expect(screen).toHavePathname('/');
  }

  it('forgets a tap made while signed out: it may belong to another account', async () => {
    mockApi(routes);
    await renderRouter(APP_DIR, { initialUrl: '/' });
    await screen.findByText(t.app.tagline);

    // Account A's notification is tapped while nobody is signed in…
    await act(async () =>
      notifications.__tap({ type: 'walk_updated', walkId, url: `uzu://walks/${walkId}` }),
    );
    // …then account B signs in: A's walk must not open.
    await act(() => sessionStore.set(authResponse()));
    expect(await screen.findByLabelText(t.discover.mapLabel)).toBeTruthy();
    await expectToStayOnTheHomeScreen();
  });

  it('forgets a tap that waited for the session when it turns out nobody is signed in', async () => {
    mockApi(routes);
    (notifications as unknown as { __state: { last: unknown } }).__state.last = {
      notification: {
        request: {
          content: {
            data: { type: 'walk_updated', walkId, url: `uzu://walks/${walkId}` },
          },
        },
      },
    };
    await renderRouter(APP_DIR, { initialUrl: '/' });
    await screen.findByText(t.app.tagline);

    await act(() => sessionStore.set(authResponse({ user: { displayName: 'Autre compte' } })));
    expect(await screen.findByLabelText(t.discover.mapLabel)).toBeTruthy();
    await expectToStayOnTheHomeScreen();
  });

  it('shows foreground notifications and refreshes the walks', async () => {
    const { calls } = mockApi(routes);
    await start();
    const handler = jest.mocked(notifications.setNotificationHandler).mock.calls[0]![0]!;
    await expect(handler.handleNotification({} as never)).resolves.toMatchObject({
      shouldShowBanner: true,
      shouldShowList: true,
    });

    await act(async () => notifications.__tap({ url: `uzu://walks/${walkId}` }));
    await waitFor(() => expect(screen).toHavePathname(`/walks/${walkId}`));
    const before = calls.filter((c) => c.path === walkPath).length;
    await act(async () => notifications.__receive({ type: 'walk_updated', walkId }));
    await waitFor(() =>
      expect(calls.filter((c) => c.path === walkPath).length).toBeGreaterThan(before),
    );
  });
});
