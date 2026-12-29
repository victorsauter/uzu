import type { QueryKey } from '@tanstack/react-query';

import * as factories from '../keys';
import { EXCLUDED_KEY_PREFIXES, SHORT_LIVED_FAMILIES } from '../persistence';
import type { PlaceSearchParams } from '../places';
import { STALE_TIME_RULES } from '../staleTimes';
import type { WalkSearchParams } from '../walks';

const {
  adminKeys,
  blockKeys,
  calendarFeedKeys,
  careKeys,
  conversationKeys,
  feedKeys,
  feedVisitKeys,
  friendKeys,
  messageKeys,
  organizationKeys,
  placeKeys,
  preferenceKeys,
  profileKeys,
  reviewKeys,
  searchKeys,
  souvenirKeys,
  walkKeys,
} = factories;

const walkSearch: WalkSearchParams = { lat: 47.5, lng: 7.6, radiusKm: 10, limit: 100 };
const placeSearch: PlaceSearchParams = { lat: 47.5, lng: 7.6, radiusKm: 10, limit: 200 };

type PinnedKey = readonly [member: string, key: QueryKey, value: QueryKey];

/**
 * The keys that queries are stored under. The values are written out on purpose: they are saved on
 * people's phones, so a change here also needs a new `CACHE_SCHEMA_VERSION`.
 */
const queryKeys: readonly PinnedKey[] = [
  ['profileKeys.me', profileKeys.me, ['me']],
  ['profileKeys.myDogs', profileKeys.myDogs, ['me', 'dogs']],
  ['profileKeys.myCarerProfile', profileKeys.myCarerProfile, ['me', 'carer-profile']],
  ['profileKeys.user', profileKeys.user('u1'), ['users', 'u1']],
  ['profileKeys.dog', profileKeys.dog('d1'), ['dogs', 'd1']],
  ['profileKeys.dogInvitations', profileKeys.dogInvitations('d1'), ['dogs', 'd1', 'invitations']],
  ['profileKeys.dogBuddies', profileKeys.dogBuddies('d1'), ['dogs', 'd1', 'buddies']],
  ['profileKeys.dogInvitation', profileKeys.dogInvitation('token'), ['dog-invitations', 'token']],
  ['blockKeys.mine', blockKeys.mine, ['me', 'blocks']],
  ['calendarFeedKeys.feed', calendarFeedKeys.feed, ['me', 'calendar-feed']],
  ['preferenceKeys.all', preferenceKeys.all, ['me', 'notification-preferences']],
  ['walkKeys.search', walkKeys.search(walkSearch), ['walks', 'search', walkSearch]],
  ['walkKeys.idleSearch', walkKeys.idleSearch, ['walks', 'search', 'idle']],
  ['walkKeys.detail', walkKeys.detail('w1'), ['walks', 'w1']],
  [
    'walkKeys.mine',
    walkKeys.mine('Organizer', 'Upcoming'),
    ['me', 'walks', 'Organizer', 'Upcoming'],
  ],
  ['placeKeys.search', placeKeys.search(placeSearch), ['places', 'search', placeSearch]],
  ['placeKeys.idleSearch', placeKeys.idleSearch, ['places', 'search', 'idle']],
  ['organizationKeys.search', organizationKeys.search('club'), ['organizations', 'search', 'club']],
  ['organizationKeys.detail', organizationKeys.detail('o1'), ['organizations', 'o1']],
  ['organizationKeys.members', organizationKeys.members('o1'), ['organizations', 'o1', 'members']],
  ['organizationKeys.mine', organizationKeys.mine, ['me', 'organizations']],
  ['searchKeys.query', searchKeys.query('rex', 47.5, 7.6), ['search', 'rex', 47.5, 7.6]],
  ['friendKeys.list', friendKeys.list('u1'), ['friends', 'list', 'u1']],
  ['friendKeys.list', friendKeys.list(), ['friends', 'list', 'me']],
  ['friendKeys.requests', friendKeys.requests('Received'), ['friends', 'requests', 'Received']],
  ['friendKeys.suggestions', friendKeys.suggestions, ['friends', 'suggestions']],
  ['friendKeys.walkBuddies', friendKeys.walkBuddies, ['friends', 'walk-buddies']],
  ['conversationKeys.inbox', conversationKeys.inbox('All'), ['conversations', 'inbox', 'All']],
  ['conversationKeys.unread', conversationKeys.unread, ['conversations', 'unread']],
  ['conversationKeys.detail', conversationKeys.detail('c1'), ['conversations', 'detail', 'c1']],
  ['messageKeys.thread', messageKeys.thread('w1'), ['walks', 'w1', 'messages']],
  ['messageKeys.conversation', messageKeys.conversation('c1'), ['conversations', 'messages', 'c1']],
  ['messageKeys.of', messageKeys.of({ kind: 'walk', id: 'w1' }), ['walks', 'w1', 'messages']],
  [
    'messageKeys.of',
    messageKeys.of({ kind: 'conversation', id: 'c1' }),
    ['conversations', 'messages', 'c1'],
  ],
  ['souvenirKeys.detail', souvenirKeys.detail('s1'), ['souvenirs', 'detail', 's1']],
  ['souvenirKeys.ofUser', souvenirKeys.ofUser('u1'), ['souvenirs', 'user', 'u1']],
  ['souvenirKeys.ofDog', souvenirKeys.ofDog('d1'), ['souvenirs', 'dog', 'd1']],
  ['souvenirKeys.ofCare', souvenirKeys.ofCare('k1'), ['souvenirs', 'care', 'k1']],
  [
    'souvenirKeys.galleryOfUser',
    souvenirKeys.galleryOfUser('u1'),
    ['souvenirs', 'gallery', 'user', 'u1'],
  ],
  [
    'souvenirKeys.galleryOfDog',
    souvenirKeys.galleryOfDog('d1'),
    ['souvenirs', 'gallery', 'dog', 'd1'],
  ],
  ['souvenirKeys.paws', souvenirKeys.paws('s1'), ['souvenirs', 'paws', 's1']],
  ['souvenirKeys.comments', souvenirKeys.comments('s1'), ['souvenirs', 'comments', 's1']],
  ['feedKeys.list', feedKeys.list('Nearby', true), ['souvenirs', 'feed', 'Nearby', true]],
  ['feedVisitKeys.last', feedVisitKeys.last, ['feed-visit', 'last']],
  ['careKeys.request', careKeys.request('r1'), ['care', 'request', 'r1']],
  ['careKeys.candidates', careKeys.candidates('r1'), ['care', 'request', 'r1', 'candidates']],
  ['careKeys.care', careKeys.care('k1'), ['care', 'care', 'k1']],
  [
    'careKeys.myRequests',
    careKeys.myRequests('Owner', 'Upcoming'),
    ['care', 'me', 'requests', 'Owner', 'Upcoming'],
  ],
  ['careKeys.myCares', careKeys.myCares('Carer', 'Past'), ['care', 'me', 'cares', 'Carer', 'Past']],
  ['reviewKeys.ofUser', reviewKeys.ofUser('u1'), ['reviews', 'user', 'u1']],
  ['reviewKeys.duplicate', reviewKeys.duplicate('r1'), ['reviews', 'duplicate', 'r1']],
  ['adminKeys.list', adminKeys.list('Open'), ['admin', 'reports', 'list', 'Open']],
  ['adminKeys.report', adminKeys.report('p1'), ['admin', 'reports', 'detail', 'p1']],
  [
    'adminKeys.organizationList',
    adminKeys.organizationList('All'),
    ['admin', 'organizations', 'list', 'All'],
  ],
  [
    'adminKeys.organization',
    adminKeys.organization('o1'),
    ['admin', 'organizations', 'detail', 'o1'],
  ],
  [
    'adminKeys.changeRequestList',
    adminKeys.changeRequestList('Pending'),
    ['admin', 'organization-change-requests', 'list', 'Pending'],
  ],
  [
    'adminKeys.changeRequest',
    adminKeys.changeRequest('q1'),
    ['admin', 'organization-change-requests', 'detail', 'q1'],
  ],
];

/** The members that only serve to match other keys by prefix. */
const prefixes: readonly PinnedKey[] = [
  ['profileKeys.users', profileKeys.users, ['users']],
  ['profileKeys.dogs', profileKeys.dogs, ['dogs']],
  ['profileKeys.dogInvitationPreviews', profileKeys.dogInvitationPreviews, ['dog-invitations']],
  ['walkKeys.all', walkKeys.all, ['walks']],
  ['walkKeys.searches', walkKeys.searches, ['walks', 'search']],
  ['walkKeys.myLists', walkKeys.myLists, ['me', 'walks']],
  ['placeKeys.all', placeKeys.all, ['places']],
  ['placeKeys.searches', placeKeys.searches, ['places', 'search']],
  ['organizationKeys.all', organizationKeys.all, ['organizations']],
  ['organizationKeys.searches', organizationKeys.searches, ['organizations', 'search']],
  ['searchKeys.all', searchKeys.all, ['search']],
  ['friendKeys.all', friendKeys.all, ['friends']],
  ['friendKeys.lists', friendKeys.lists, ['friends', 'list']],
  ['friendKeys.requestLists', friendKeys.requestLists, ['friends', 'requests']],
  ['conversationKeys.all', conversationKeys.all, ['conversations']],
  ['conversationKeys.inboxes', conversationKeys.inboxes, ['conversations', 'inbox']],
  ['conversationKeys.details', conversationKeys.details, ['conversations', 'detail']],
  ['messageKeys.conversations', messageKeys.conversations, ['conversations', 'messages']],
  ['souvenirKeys.all', souvenirKeys.all, ['souvenirs']],
  ['souvenirKeys.ofUsers', souvenirKeys.ofUsers, ['souvenirs', 'user']],
  ['souvenirKeys.ofDogs', souvenirKeys.ofDogs, ['souvenirs', 'dog']],
  ['souvenirKeys.galleries', souvenirKeys.galleries, ['souvenirs', 'gallery']],
  ['feedKeys.all', feedKeys.all, ['souvenirs', 'feed']],
  ['feedKeys.ofFilter', feedKeys.ofFilter('Nearby'), ['souvenirs', 'feed', 'Nearby']],
  ['feedVisitKeys.all', feedVisitKeys.all, ['feed-visit']],
  ['careKeys.all', careKeys.all, ['care']],
  ['careKeys.myLists', careKeys.myLists, ['care', 'me']],
  ['reviewKeys.all', reviewKeys.all, ['reviews']],
  ['reviewKeys.ofUsers', reviewKeys.ofUsers, ['reviews', 'user']],
  ['adminKeys.all', adminKeys.all, ['admin']],
  ['adminKeys.reports', adminKeys.reports, ['admin', 'reports']],
  ['adminKeys.lists', adminKeys.lists, ['admin', 'reports', 'list']],
  ['adminKeys.organizations', adminKeys.organizations, ['admin', 'organizations']],
  ['adminKeys.changeRequests', adminKeys.changeRequests, ['admin', 'organization-change-requests']],
];

/** Whether `key` starts with `prefix`; a symbol in a stale-time pattern stands for any id. */
const startsWith = (key: QueryKey, prefix: readonly (string | symbol)[]) =>
  key.length >= prefix.length &&
  prefix.every((part, index) =>
    typeof part === 'symbol' ? typeof key[index] === 'string' : key[index] === part,
  );

const matchesOf = (prefix: readonly (string | symbol)[]) =>
  queryKeys.filter(([, key]) => startsWith(key, prefix)).map(([member]) => member);

describe('the query keys', () => {
  it.each([...queryKeys, ...prefixes])('%s keeps its value', (_member, key, value) => {
    expect(key).toEqual(value);
  });

  it('are all pinned above', () => {
    const members = Object.entries(factories).flatMap(([factory, keys]) =>
      Object.keys(keys).map((member) => `${factory}.${member}`),
    );
    const pinned = new Set([...queryKeys, ...prefixes].map(([member]) => member));
    expect([...pinned].sort()).toEqual(members.sort());
  });
});

// Checked against the keys of real queries only: a prefix that matches none does nothing.
describe('the prefixes that keys are matched with', () => {
  it.each(prefixes)('%s is the prefix of a query key', (_member, prefix) => {
    expect(matchesOf(prefix as readonly string[])).not.toEqual([]);
  });

  it.each(SHORT_LIVED_FAMILIES.map((prefix) => [prefix]))(
    'short-lived family %j is the prefix of a query key',
    (prefix) => {
      expect(matchesOf(prefix)).not.toEqual([]);
    },
  );

  it.each(EXCLUDED_KEY_PREFIXES.map((prefix) => [prefix]))(
    'never-saved prefix %j is the prefix of a query key',
    (prefix) => {
      expect(matchesOf(prefix)).not.toEqual([]);
    },
  );

  it.each(STALE_TIME_RULES.map((rule) => [rule.family, rule] as const))(
    'the stale-time rule of %s matches a query key',
    (_family, { pattern, exact }) => {
      const matching = queryKeys.filter(
        ([, key]) => startsWith(key, pattern) && (!exact || key.length === pattern.length),
      );
      expect(matching).not.toEqual([]);
    },
  );

  it('keeps the same keys off the disk, the calendar feed secret included', () => {
    const excluded = queryKeys
      .filter(([, key]) => EXCLUDED_KEY_PREFIXES.some((prefix) => startsWith(key, prefix)))
      .map(([member]) => member);
    expect(excluded).toEqual([
      'profileKeys.dogInvitation',
      'calendarFeedKeys.feed',
      'organizationKeys.search',
      'searchKeys.query',
      'feedVisitKeys.last',
      'adminKeys.list',
      'adminKeys.report',
      'adminKeys.organizationList',
      'adminKeys.organization',
      'adminKeys.changeRequestList',
      'adminKeys.changeRequest',
    ]);
  });
});
