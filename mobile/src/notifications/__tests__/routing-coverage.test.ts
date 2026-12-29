import { notificationTypes, targetForNotification, type NotificationType } from '../routing';

const id = 'a1a1a1a1-0000-4000-8000-000000000001';

/**
 * Where every type of notification leads (final navigation, task 63): a sample payload as the API
 * sends it, and the screen it opens. A new type must be added here, or the test fails.
 */
const destinations: Record<NotificationType, { data: object; pathname: string | null }> = {
  registration_created: { data: { url: `uzu://walks/${id}` }, pathname: '/walks/[id]' },
  registration_requested: { data: { url: `uzu://walks/${id}` }, pathname: '/walks/[id]' },
  registration_accepted: { data: { url: `uzu://walks/${id}` }, pathname: '/walks/[id]' },
  registration_declined: { data: { url: `uzu://walks/${id}` }, pathname: '/walks/[id]' },
  registration_cancelled_by_owner: { data: { url: `uzu://walks/${id}` }, pathname: '/walks/[id]' },
  walk_updated: { data: { url: `uzu://walks/${id}` }, pathname: '/walks/[id]' },
  walk_cancelled: { data: { url: `uzu://walks/${id}` }, pathname: '/walks/[id]' },
  message_posted: {
    data: { url: `uzu://conversations/${id}` },
    pathname: '/conversations/[id]',
  },
  walk_reminder: { data: { url: `uzu://walks/${id}` }, pathname: '/walks/[id]' },
  series_walk_created: { data: { url: `uzu://walks/${id}` }, pathname: '/walks/[id]' },
  membership_requested: {
    data: { url: `uzu://organizations/${id}` },
    pathname: '/organizations/[id]/members',
  },
  membership_accepted: {
    data: { url: `uzu://organizations/${id}` },
    pathname: '/organizations/[id]',
  },
  organization_approved: {
    data: { url: `uzu://organizations/${id}` },
    pathname: '/organizations/[id]',
  },
  organization_change_accepted: {
    data: { url: `uzu://organizations/${id}` },
    pathname: '/organizations/[id]',
  },
  organization_change_declined: {
    data: { url: `uzu://organizations/${id}` },
    pathname: '/organizations/[id]',
  },
  organization_rejected: {
    data: { url: `uzu://organizations/${id}` },
    pathname: '/organizations/[id]',
  },
  organization_submitted: {
    data: { url: `uzu://admin/organizations/${id}`, organizationId: id },
    pathname: '/admin/organizations/[id]',
  },
  organization_change_requested: {
    data: { url: `uzu://admin/organization-change-requests/${id}`, changeRequestId: id },
    pathname: '/admin/organization-change-requests/[id]',
  },
  report_created: {
    data: { url: `uzu://admin/reports/${id}` },
    pathname: '/admin/reports/[id]',
  },
  // Shown by the system only: nothing opens.
  content_removed: { data: { url: `uzu://souvenirs/${id}` }, pathname: null },
  friend_request: { data: { url: 'uzu://friends' }, pathname: '/friends' },
  friend_accepted: { data: { url: `uzu://users/${id}` }, pathname: '/users/[id]' },
  souvenir_pawed: { data: { url: `uzu://souvenirs/${id}` }, pathname: '/souvenirs/[id]' },
  souvenir_commented: { data: { url: `uzu://souvenirs/${id}` }, pathname: '/souvenirs/[id]' },
  dog_tagged: { data: { url: `uzu://souvenirs/${id}` }, pathname: '/souvenirs/[id]' },
  dog_registered_by_carer: { data: { url: `uzu://walks/${id}` }, pathname: '/walks/[id]' },
  dog_primary_changed: { data: { url: `uzu://dogs/${id}` }, pathname: '/dogs/[id]' },
  dog_deleted: { data: { url: `uzu://dogs/${id}` }, pathname: null },
  care_invited: {
    data: { url: `uzu://care-requests/${id}` },
    pathname: '/care-requests/[id]',
  },
  care_application: {
    data: { url: `uzu://care-requests/${id}` },
    pathname: '/care-requests/[id]',
  },
  care_declined: {
    data: { url: `uzu://care-requests/${id}` },
    pathname: '/care-requests/[id]',
  },
  care_request_cancelled: {
    data: { url: `uzu://care-requests/${id}` },
    pathname: '/care-requests/[id]',
  },
  care_accepted: { data: { url: `uzu://cares/${id}` }, pathname: '/cares/[id]' },
  care_starting: { data: { url: `uzu://cares/${id}` }, pathname: '/cares/[id]' },
  care_cancelled: { data: { url: `uzu://cares/${id}` }, pathname: '/cares/[id]' },
  care_completed: { data: { url: `uzu://cares/${id}` }, pathname: '/cares/[id]' },
  review_published: {
    data: { url: `uzu://reviews/${id}` },
    pathname: '/reviews/[userId]',
  },
};

describe('where every notification type leads', () => {
  it('has a destination for each type the app knows', () => {
    expect(Object.keys(destinations).sort()).toEqual([...notificationTypes].sort());
  });

  it.each(notificationTypes)('%s', (type) => {
    const { data, pathname } = destinations[type];
    const target = targetForNotification({ ...data, type });
    if (pathname === null) {
      expect(target).toBeNull();
      return;
    }
    expect(target).not.toBeNull();
    expect(target!.href as { pathname: string } | string as unknown).toEqual(
      pathname === '/friends' ? '/friends' : expect.objectContaining({ pathname }),
    );
  });
});
