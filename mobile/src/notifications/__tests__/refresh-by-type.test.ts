import { QueryClient } from '@tanstack/react-query';

import { testUser } from '@/test/fixtures';

import { refreshAfterNotification } from '../NotificationsEffects';

const W = 'walk-1';
const C = 'conv-1';
const U = 'user-2';
const S = 'souvenir-1';
const D = 'dog-1';

/** One cached query per view a notification may concern. */
const views = {
  walk: ['walks', W],
  thread: ['walks', W, 'messages'],
  otherWalk: ['walks', 'walk-2'],
  search: ['walks', 'search', { lat: 47.5 }],
  myParticipant: ['me', 'walks', 'Participant', 'Upcoming'],
  myOrganizer: ['me', 'walks', 'Organizer', 'Upcoming'],
  inbox: ['conversations', 'inbox', 'All'],
  unread: ['conversations', 'unread'],
  conversation: ['conversations', 'messages', C],
  otherConversation: ['conversations', 'messages', 'conv-2'],
  organization: ['organizations', 'org-1'],
  otherOrganization: ['organizations', 'org-2'],
  myOrganizations: ['me', 'organizations'],
  received: ['friends', 'requests', 'Received'],
  sent: ['friends', 'requests', 'Sent'],
  friends: ['friends', 'list', 'me'],
  user: ['users', U],
  souvenir: ['souvenirs', 'detail', S],
  otherSouvenir: ['souvenirs', 'detail', 'souvenir-2'],
  myDogs: ['me', 'dogs'],
  dog: ['dogs', D],
  otherDog: ['dogs', 'dog-2'],
  care: ['care', 'me', 'cares', 'Owner', 'Upcoming'],
  reviews: ['reviews', 'user', U],
  admin: ['admin', 'reports', 'list', 'Open'],
  adminOrganizations: ['admin', 'organizations', 'list', 'Pending'],
  adminOrganization: ['admin', 'organizations', 'detail', 'org-1'],
  adminChangeRequests: ['admin', 'organization-change-requests', 'list', 'Pending'],
  organizationSearch: ['organizations', 'search', 'club'],
  organizationWalk: ['walks', 'walk-3'],
  places: ['places', 'search', { lat: 47.5 }],
  typedSearch: ['search', 'club', null, null],
} as const;
type View = keyof typeof views;

function setup() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: Infinity } },
  });
  for (const key of Object.values(views)) queryClient.setQueryData(key, { cached: true });
  queryClient.setQueryData(['me'], testUser);
  queryClient.setQueryData(views.search, [{ id: W }]);
  queryClient.setQueryData(views.myParticipant, [{ id: W }]);
  queryClient.setQueryData(views.myOrganizer, []);
  queryClient.setQueryData(views.organizationWalk, { id: 'walk-3', organization: { id: 'org-1' } });
  const stale = (name: View) => queryClient.getQueryState(views[name])?.isInvalidated === true;
  return { queryClient, stale };
}

const everything: View[] = [
  'walk',
  'otherWalk',
  'inbox',
  'otherConversation',
  'otherOrganization',
  'friends',
  'user',
  'otherSouvenir',
  'myDogs',
  'otherDog',
  'care',
  'reviews',
];

describe('a received notification refreshes the families of its type', () => {
  it.each<[string, Record<string, unknown>, View[], View[]]>([
    [
      'a registration of mine accepted: the walk and my lists as a participant',
      { type: 'registration_accepted', walkId: W, url: `uzu://walks/${W}` },
      ['walk', 'thread', 'search', 'myParticipant'],
      ['otherWalk', 'myOrganizer', 'inbox', 'friends', 'souvenir', 'myDogs', 'care', 'admin'],
    ],
    [
      'a registration to my walk: the walk and my lists as an organiser',
      { type: 'registration_requested', walkId: W, url: `uzu://walks/${W}` },
      ['walk', 'myOrganizer', 'search'],
      ['otherWalk', 'care', 'friends', 'conversation'],
    ],
    [
      'a walk edited: the walk and every search',
      { type: 'walk_updated', walkId: W, url: `uzu://walks/${W}` },
      ['walk', 'search', 'myParticipant'],
      ['otherWalk', 'care', 'friends', 'myDogs'],
    ],
    [
      'a message in a conversation: the inbox, the badge and that thread',
      { type: 'message_posted', conversationId: C, url: `uzu://conversations/${C}` },
      ['inbox', 'unread', 'conversation'],
      ['otherConversation', 'walk', 'friends', 'care', 'souvenir'],
    ],
    [
      "a message of an older API (a walk's thread)",
      { type: 'message_posted', walkId: W, url: `uzu://walks/${W}` },
      ['thread', 'inbox', 'unread'],
      ['walk', 'otherConversation', 'care'],
    ],
    [
      'a membership accepted: the organisation and my list',
      { type: 'membership_accepted', organizationId: 'org-1', url: 'uzu://organizations/org-1' },
      ['organization', 'myOrganizations'],
      ['otherOrganization', 'care', 'friends', 'myDogs'],
    ],
    [
      'a friend request: the requests received and the profile of the sender',
      { type: 'friend_request', userId: U, url: 'uzu://friends' },
      ['received', 'user'],
      ['friends', 'inbox', 'walk', 'care'],
    ],
    [
      'a request accepted: my friends, my requests sent, the profile, the Discussions tab',
      { type: 'friend_accepted', userId: U, url: `uzu://users/${U}` },
      ['friends', 'sent', 'user', 'inbox'],
      ['received', 'walk', 'care', 'souvenir'],
    ],
    [
      'a paw on my souvenir: that souvenir',
      { type: 'souvenir_pawed', souvenirId: S, url: `uzu://souvenirs/${S}` },
      ['souvenir'],
      ['otherSouvenir', 'walk', 'friends'],
    ],
    [
      'I became the primary owner: the dog and my dogs, not the walks',
      { type: 'dog_primary_changed', dogId: D, url: `uzu://dogs/${D}` },
      ['dog', 'myDogs'],
      ['otherDog', 'walk', 'care', 'friends'],
    ],
    [
      'a care event: the care family',
      { type: 'care_accepted', careId: 'care-1', url: 'uzu://cares/care-1' },
      ['care'],
      ['walk', 'friends', 'myDogs', 'inbox'],
    ],
    [
      'a review published: my reviews, my profile and the cares',
      { type: 'review_published', userId: U, url: `uzu://reviews/${U}` },
      ['reviews', 'user', 'care'],
      ['walk', 'friends', 'myDogs'],
    ],
    [
      'a report for the administrators: the reports, not the organisations',
      { type: 'report_created', reportId: 'r-1', url: 'uzu://admin/reports/r-1' },
      ['admin'],
      ['walk', 'care', 'friends', 'adminOrganizations', 'adminOrganization', 'adminChangeRequests'],
    ],
    ...(
      [
        ['approved', 'organization_approved'],
        ['refused, or its approval withdrawn', 'organization_rejected'],
        ['given its new name or kind', 'organization_change_accepted'],
        ['refused its new name or kind', 'organization_change_declined'],
      ] as const
    ).map(([what, type]): [string, Record<string, unknown>, View[], View[]] => [
      `my organisation ${what}: its page, my list, its walks, the map pins and the searches`,
      { type, organizationId: 'org-1', url: 'uzu://organizations/org-1' },
      [
        'organization',
        'myOrganizations',
        'organizationSearch',
        'organizationWalk',
        'places',
        'typedSearch',
      ],
      ['otherOrganization', 'walk', 'care', 'friends', 'admin', 'adminOrganizations'],
    ]),
    [
      'an organisation to validate: what the administrators read, not the reports',
      {
        type: 'organization_submitted',
        organizationId: 'org-1',
        url: 'uzu://admin/organizations/org-1',
      },
      ['adminOrganizations', 'adminOrganization', 'adminChangeRequests'],
      ['admin', 'organization', 'walk', 'places', 'myOrganizations'],
    ],
    [
      'a change asked for: what the administrators read, not the reports',
      {
        type: 'organization_change_requested',
        changeRequestId: 'request-1',
        url: 'uzu://admin/organization-change-requests/request-1',
      },
      ['adminOrganizations', 'adminOrganization', 'adminChangeRequests'],
      ['admin', 'organization', 'walk', 'places', 'myOrganizations'],
    ],
  ])('%s', (_name, data, staleViews, freshViews) => {
    const { queryClient, stale } = setup();

    refreshAfterNotification(queryClient, data);

    for (const view of staleViews) expect([view, stale(view)]).toEqual([view, true]);
    for (const view of freshViews) expect([view, stale(view)]).toEqual([view, false]);
  });

  it.each<[string, unknown]>([
    ['no payload', undefined],
    ['a type this version does not know', { type: 'something_new', url: 'uzu://x' }],
    ['removed content (could be anything)', { type: 'content_removed' }],
    ['a walk type without its walk', { type: 'walk_updated', url: 'uzu://x' }],
    ['a decision without its organisation', { type: 'organization_rejected', url: 'uzu://x' }],
  ])('%s refreshes everything, as before', (_name, data) => {
    const { queryClient, stale } = setup();

    refreshAfterNotification(queryClient, data);

    for (const view of everything) expect([view, stale(view)]).toEqual([view, true]);
  });
});
