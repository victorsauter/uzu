import type { ThreadSource } from '@/lib/thread';

import type {
  AdminOrganizationFilter,
  FriendRequestDirection,
  MyCareRole,
  MyWalksPeriod,
  MyWalksRole,
  OrganizationChangeRequestStatus,
  ReportStatus,
} from './enums';
import type { PlaceSearchParams } from './places';
import type { ConversationFilter, FeedFilter } from './types';
import type { WalkSearchParams } from './walks';

/**
 * Every query key of the app: the one place where a key is spelled. Invalidations, stale times
 * (`staleTimes.ts`) and what is saved on the device (`persistence.ts`) match keys by prefix, so they
 * use the members below, never an array typed again: a literal that no longer matches fails silently.
 *
 * The module imports types only, so that any module of `src/api/` can use it at load time without an
 * import cycle. Each feature module exports its own factory again (`walkKeys` from `walks.ts`).
 *
 * The values are saved on people's phones: changing one means raising `CACHE_SCHEMA_VERSION`
 * (`persistence.ts`). `__tests__/keys.test.ts` pins them all.
 */

// ---- Me, members and dogs

export const profileKeys = {
  me: ['me'] as const,
  myDogs: ['me', 'dogs'] as const,
  myCarerProfile: ['me', 'carer-profile'] as const,
  /** Prefix of every public profile. */
  users: ['users'] as const,
  user: (id: string) => ['users', id] as const,
  /** Prefix of every dog's page, with its invitations and buddies (not of my list, `myDogs`). */
  dogs: ['dogs'] as const,
  dog: (id: string) => ['dogs', id] as const,
  dogInvitations: (id: string) => ['dogs', id, 'invitations'] as const,
  dogBuddies: (id: string) => ['dogs', id, 'buddies'] as const,
  /** Prefix of every invitation read from its link: the key holds the secret token. */
  dogInvitationPreviews: ['dog-invitations'] as const,
  dogInvitation: (token: string) => ['dog-invitations', token] as const,
};

export const blockKeys = {
  mine: ['me', 'blocks'] as const,
};

export const calendarFeedKeys = {
  feed: ['me', 'calendar-feed'] as const,
};

export const preferenceKeys = {
  all: ['me', 'notification-preferences'] as const,
};

// ---- Walks, places, organisations

export const walkKeys = {
  all: ['walks'] as const,
  /** Prefix of every search. */
  searches: ['walks', 'search'] as const,
  search: (params: WalkSearchParams) => ['walks', 'search', params] as const,
  /** The search that waits for its parameters (never read). */
  idleSearch: ['walks', 'search', 'idle'] as const,
  detail: (id: string) => ['walks', id] as const,
  /** Prefix of every « Mes balades » list. */
  myLists: ['me', 'walks'] as const,
  mine: (role: MyWalksRole, when: MyWalksPeriod) => ['me', 'walks', role, when] as const,
};

export const placeKeys = {
  all: ['places'] as const,
  /** Prefix of every search. */
  searches: ['places', 'search'] as const,
  search: (params: PlaceSearchParams) => ['places', 'search', params] as const,
  /** The search that waits for its parameters (never read). */
  idleSearch: ['places', 'search', 'idle'] as const,
};

export const organizationKeys = {
  all: ['organizations'] as const,
  /** Prefix of every search. */
  searches: ['organizations', 'search'] as const,
  search: (query: string) => ['organizations', 'search', query] as const,
  detail: (id: string) => ['organizations', id] as const,
  members: (id: string) => ['organizations', id, 'members'] as const,
  mine: ['me', 'organizations'] as const,
};

/** The search as you type (`GET /search`). */
export const searchKeys = {
  all: ['search'] as const,
  query: (q: string, lat: number | null, lng: number | null) => ['search', q, lat, lng] as const,
};

// ---- Friends, conversations, messages

export const friendKeys = {
  all: ['friends'] as const,
  /** Prefix of every friend list, mine and those of other members. */
  lists: ['friends', 'list'] as const,
  /** My friends (`userId` undefined) or those of another member. */
  list: (userId?: string) => ['friends', 'list', userId ?? 'me'] as const,
  /** Prefix of both request lists. */
  requestLists: ['friends', 'requests'] as const,
  requests: (direction: FriendRequestDirection) => ['friends', 'requests', direction] as const,
  suggestions: ['friends', 'suggestions'] as const,
  walkBuddies: ['friends', 'walk-buddies'] as const,
};

/**
 * Every key starts with `conversations`: `conversationsChanged` refreshes the inbox, the unread
 * counts, the opened conversations and their messages at once.
 */
export const conversationKeys = {
  all: ['conversations'] as const,
  inbox: (filter: ConversationFilter) => ['conversations', 'inbox', filter] as const,
  /** Prefix of the inbox, whatever the filter. */
  inboxes: ['conversations', 'inbox'] as const,
  unread: ['conversations', 'unread'] as const,
  /** Prefix of every opened conversation. */
  details: ['conversations', 'detail'] as const,
  detail: (id: string) => ['conversations', 'detail', id] as const,
};

/**
 * A walk's thread is under the walk key, so a change of the walk (`walksChanged`) refreshes it too;
 * a conversation's under the conversations key (`conversationsChanged`).
 */
export const messageKeys = {
  thread: (walkId: string) => ['walks', walkId, 'messages'] as const,
  /** Prefix of the messages of every conversation (not of the threads of walks). */
  conversations: ['conversations', 'messages'] as const,
  conversation: (conversationId: string) => ['conversations', 'messages', conversationId] as const,
  of: (source: ThreadSource) =>
    source.kind === 'walk' ? messageKeys.thread(source.id) : messageKeys.conversation(source.id),
};

// ---- Souvenirs and the feed

/** Everything about souvenirs sits under one root, so one call refreshes every view of them. */
export const souvenirKeys = {
  all: ['souvenirs'] as const,
  detail: (id: string) => ['souvenirs', 'detail', id] as const,
  /** Prefix of the souvenirs of every person. */
  ofUsers: ['souvenirs', 'user'] as const,
  ofUser: (userId: string) => ['souvenirs', 'user', userId] as const,
  /** Prefix of the souvenirs of every dog. */
  ofDogs: ['souvenirs', 'dog'] as const,
  ofDog: (dogId: string) => ['souvenirs', 'dog', dogId] as const,
  /** The journal of a care: the souvenirs linked to it. */
  ofCare: (careId: string) => ['souvenirs', 'care', careId] as const,
  /** Prefix of every gallery, of a person or of a dog. */
  galleries: ['souvenirs', 'gallery'] as const,
  galleryOfUser: (userId: string) => ['souvenirs', 'gallery', 'user', userId] as const,
  galleryOfDog: (dogId: string) => ['souvenirs', 'gallery', 'dog', dogId] as const,
  paws: (id: string) => ['souvenirs', 'paws', id] as const,
  comments: (id: string) => ['souvenirs', 'comments', id] as const,
};

/**
 * The feed sits under the souvenirs' root, so a paw, a comment or a new souvenir (which all call
 * `souvenirsChanged`) make it current too. Only whether a position is sent is part of the key: the
 * position itself is never stored, and a small move must not read the feed again.
 */
export const feedKeys = {
  /** Prefix of the feed, whatever the filter. */
  all: ['souvenirs', 'feed'] as const,
  /** Prefix of the feed with one filter, with or without a position. */
  ofFilter: (filter: FeedFilter) => ['souvenirs', 'feed', filter] as const,
  list: (filter: FeedFilter, withPosition: boolean) =>
    ['souvenirs', 'feed', filter, withPosition] as const,
};

/**
 * Held in the query cache so that signing out (which clears it) forgets it; never saved to disk
 * (`persistence.ts`), so the 30-minute rule applies per app launch.
 */
export const feedVisitKeys = {
  all: ['feed-visit'] as const,
  last: ['feed-visit', 'last'] as const,
};

// ---- Care and reviews

/** Everything about care sits under one root, so one call refreshes every view of it. */
export const careKeys = {
  all: ['care'] as const,
  request: (id: string) => ['care', 'request', id] as const,
  candidates: (id: string) => ['care', 'request', id, 'candidates'] as const,
  care: (id: string) => ['care', 'care', id] as const,
  /** Prefix of my lists (the Agenda): requests and cares. */
  myLists: ['care', 'me'] as const,
  myRequests: (role: MyCareRole, when: MyWalksPeriod) =>
    ['care', 'me', 'requests', role, when] as const,
  myCares: (role: MyCareRole, when: MyWalksPeriod) => ['care', 'me', 'cares', role, when] as const,
};

export const reviewKeys = {
  all: ['reviews'] as const,
  /** Prefix of the reviews received by every person. */
  ofUsers: ['reviews', 'user'] as const,
  ofUser: (userId: string) => ['reviews', 'user', userId] as const,
  /** Marker: the API answered 409 `review.duplicate` for this request (see `useReviewDuplicateSeen`). */
  duplicate: (requestId: string) => ['reviews', 'duplicate', requestId] as const,
};

// ---- Administration

/** Everything read through `/admin`: never saved on the device (`persistence.ts`). */
export const adminKeys = {
  all: ['admin'] as const,
  /** Prefix of the reports: every list and every report. */
  reports: ['admin', 'reports'] as const,
  list: (status: ReportStatus) => ['admin', 'reports', 'list', status] as const,
  /** Prefix of every list of reports. */
  lists: ['admin', 'reports', 'list'] as const,
  report: (id: string) => ['admin', 'reports', 'detail', id] as const,
  /** Prefix of the organisations as an administrator reads them: every list and every page. */
  organizations: ['admin', 'organizations'] as const,
  organizationList: (filter: AdminOrganizationFilter) =>
    ['admin', 'organizations', 'list', filter] as const,
  organization: (id: string) => ['admin', 'organizations', 'detail', id] as const,
  /** Prefix of the change requests: every list and every request. */
  changeRequests: ['admin', 'organization-change-requests'] as const,
  changeRequestList: (status: OrganizationChangeRequestStatus) =>
    ['admin', 'organization-change-requests', 'list', status] as const,
  changeRequest: (id: string) => ['admin', 'organization-change-requests', 'detail', id] as const,
};
