import type { InfiniteData, QueryClient } from '@tanstack/react-query';

import { conversationKeys } from './conversations';
import { friendKeys } from './friends';
import { organizationKeys } from './organizations';
import { queryKeys } from './profile';
import { souvenirKeys } from './souvenirs';
import type {
  Conversation,
  ConversationPage,
  Dog,
  FeedPage,
  OrganizationDetail,
  OrganizationSummary,
  PublicUser,
  UserSummary,
  WalkDetail,
  WalkSummary,
} from './types';
import { walkKeys } from './walks';

/**
 * What a detail screen can show at once, from the matching item that a list already holds in the
 * cache (`placeholderData` of the detail queries: the detail is still read, `isPlaceholderData`
 * tells the screen the data is not the real one yet).
 *
 * A list item has fewer fields than its detail. A builder fills the fields the list has and gives
 * the others a neutral empty value (`''`, `[]`, `false`, `null`) that **no screen shows**: with
 * `isPlaceholderData` a screen renders only what the list knew, a small loading state in place of
 * the rest, and none of its actions (register, cancel, edit, message, join, send…), which wait
 * for the real detail. Nothing here is invented: a value is either read from the list or left
 * empty for the screen to hold back. A detail that no list can honestly start is not seeded: the
 * screen shows its loading state as before.
 */

type Pages<T> = InfiniteData<T, unknown> | undefined;

/** Every cached query under `queryKey`, as `[key, data]` pairs with data. */
function cached<T>(queryClient: QueryClient, queryKey: readonly unknown[]): T[] {
  return queryClient
    .getQueriesData<T>({ queryKey })
    .flatMap(([, data]) => (data === undefined ? [] : [data]));
}

// ---- Walk

/** A walk as the lists hold it (search, my walks, the feed, the walks of an organisation). */
function findWalkSummary(queryClient: QueryClient, id: string): WalkSummary | undefined {
  const lists: WalkSummary[][] = [
    ...cached<WalkSummary[]>(queryClient, [...walkKeys.all, 'search']),
    ...cached<WalkSummary[]>(queryClient, ['me', 'walks']),
    ...cached<OrganizationDetail>(queryClient, organizationKeys.all)
      .filter((organization) => Array.isArray(organization?.upcomingWalks))
      .map((organization) => organization.upcomingWalks),
    ...cached<Pages<FeedPage>>(queryClient, [...souvenirKeys.all, 'feed']).map(
      (data) =>
        data?.pages.flatMap((page) =>
          (page?.items ?? []).flatMap((item) => (item.walk ? [item.walk] : [])),
        ) ?? [],
    ),
  ];
  for (const list of lists) {
    const found = Array.isArray(list) ? list.find((walk) => walk?.id === id) : undefined;
    if (found) return found;
  }
  return undefined;
}

/**
 * The header of a walk: title, day, place, places taken, sizes, leash, access, organiser and
 * organisation. Left empty: description, rules, participants, my registrations and whether I
 * organise it (the screen holds back everything that reads them).
 */
export function walkPlaceholder(queryClient: QueryClient, id: string): WalkDetail | undefined {
  const walk = findWalkSummary(queryClient, id);
  if (!walk) return undefined;
  return {
    id: walk.id,
    title: walk.title,
    startsAt: walk.startsAt,
    durationMinutes: walk.durationMinutes,
    location: walk.location,
    locationLabel: walk.locationLabel,
    maxDogs: walk.maxDogs,
    acceptedDogsCount: walk.acceptedDogsCount,
    allowedSizes: walk.allowedSizes,
    leashRule: walk.leashRule,
    access: walk.access,
    status: walk.status,
    organizer: walk.organizer,
    isProfessional: walk.isProfessional,
    organization: walk.organization,
    repeatsWeekly: walk.repeatsWeekly,
    hasBlockedParticipant: walk.hasBlockedParticipant,
    description: '',
    rules: '',
    createdAt: '',
    isOrganizer: false,
    participants: [],
    myRegistrations: [],
    pendingRegistrations: [],
    myDogsRegistrations: [],
  };
}

// ---- Dog

/** A full dog, as the lists of dogs hold it: mine, and the dogs of a member's public profile. */
function findDog(queryClient: QueryClient, id: string): Dog | undefined {
  const mine = cached<Dog[]>(queryClient, queryKeys.myDogs).flatMap((dogs) =>
    Array.isArray(dogs) ? dogs : [],
  );
  const ofMembers = cached<PublicUser>(queryClient, ['users']).flatMap((user) =>
    Array.isArray(user?.dogs) ? user.dogs : [],
  );
  return [...mine, ...ofMembers].find((dog) => dog?.id === id);
}

/**
 * The dog as the list has it: the lists carry the whole `Dog`, so nothing is missing, but it
 * stays a placeholder: the rights and the humans it shows (`myRole`) are those of the list, and
 * the screen offers no action until the dog itself has been read.
 */
export function dogPlaceholder(queryClient: QueryClient, id: string): Dog | undefined {
  return findDog(queryClient, id);
}

// ---- Member

/** A member as lists hold them: friends, requests, the avatars of the inbox, the organisers of walks. */
function findUserSummary(queryClient: QueryClient, id: string): UserSummary | undefined {
  const people: (UserSummary | null | undefined)[] = [
    ...cached<Pages<{ items: { user: UserSummary }[] }>>(queryClient, friendKeys.all).flatMap(
      (data) =>
        data?.pages?.flatMap((page) => (page?.items ?? []).map((entry) => entry.user)) ?? [],
    ),
    ...cached<Pages<ConversationPage>>(queryClient, conversationKeys.inboxes).flatMap(
      (data) => data?.pages?.flatMap((page) => (page?.items ?? []).flatMap((c) => c.avatars)) ?? [],
    ),
    ...cached<WalkSummary[]>(queryClient, [...walkKeys.all, 'search']).flatMap((walks) =>
      Array.isArray(walks) ? walks.map((walk) => walk.organizer) : [],
    ),
    ...cached<WalkSummary[]>(queryClient, ['me', 'walks']).flatMap((walks) =>
      Array.isArray(walks) ? walks.map((walk) => walk.organizer) : [],
    ),
  ];
  return people.find((person) => person?.id === id) ?? undefined;
}

/**
 * Name and photo of a member, which is all a list knows. Left empty: bio, figures, interests,
 * dogs, what links us, the friendship and whether I may write (the screen shows the header and a
 * loading state, no friend, message, block or report button).
 */
export function userPlaceholder(queryClient: QueryClient, id: string): PublicUser | undefined {
  const person = findUserSummary(queryClient, id);
  if (!person) return undefined;
  return {
    id: person.id,
    displayName: person.displayName,
    // The variants and the preview too: the seeded header draws the very image the list row drew.
    photoUrl: person.photoUrl,
    photoThumbnailUrl: person.photoThumbnailUrl,
    photoPlaceholder: person.photoPlaceholder,
    bio: '',
    coverUrl: null,
    coverThumbnailUrl: null,
    coverPlaceholder: null,
    homeAreaLabel: null,
    interestTags: [],
    memberSince: '',
    activeRecently: false,
    stats: { walksDone: 0, walkBuddies: 0 },
    carerProfile: null,
    dogs: [],
    reviews: { count: 0, average: null },
    friendCount: 0,
    friendshipState: 'None',
    friendshipId: null,
    socialProof: null,
    canMessage: false,
  };
}

// ---- Organisation

/** An organisation as the lists hold it: mine (with my membership) and the search of the organisations. */
function findOrganizationSummary(
  queryClient: QueryClient,
  id: string,
): OrganizationSummary | undefined {
  const mine = cached<{ organization: OrganizationSummary }[]>(queryClient, organizationKeys.mine)
    .flatMap((entries) => (Array.isArray(entries) ? entries : []))
    .map((entry) => entry.organization);
  const searched = cached<OrganizationSummary[]>(queryClient, [
    ...organizationKeys.all,
    'search',
  ]).flatMap((organizations) => (Array.isArray(organizations) ? organizations : []));
  return [...mine, ...searched].find((organization) => organization?.id === id);
}

/**
 * Name, city, description, status and member count. Left empty: kind, address, contact, photos,
 * educators, my membership and the upcoming walks (the screen holds them back).
 */
export function organizationPlaceholder(
  queryClient: QueryClient,
  id: string,
): OrganizationDetail | undefined {
  const organization = findOrganizationSummary(queryClient, id);
  if (!organization) return undefined;
  return {
    id: organization.id,
    name: organization.name,
    description: organization.description,
    city: organization.city,
    status: organization.status,
    memberCount: organization.memberCount,
    createdAt: organization.createdAt,
    kind: 'Club',
    latitude: null,
    longitude: null,
    addressLabel: null,
    phone: null,
    website: null,
    publicEmail: null,
    photos: [],
    educators: [],
    myMembership: null,
    upcomingWalks: [],
  };
}

// ---- Conversation

/**
 * A conversation: its row of the inbox says everything but its members and whether I may still
 * write. `canSend` stays false: the screen shows the messages and no composer until the
 * conversation itself has been read.
 */
export function conversationPlaceholder(
  queryClient: QueryClient,
  id: string,
): Conversation | undefined {
  for (const data of cached<Pages<ConversationPage>>(queryClient, conversationKeys.inboxes)) {
    for (const page of data?.pages ?? []) {
      const summary = page?.items?.find((item) => item.id === id);
      if (summary) return { ...summary, members: [], canSend: false };
    }
  }
  return undefined;
}
