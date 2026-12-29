import type {
  AdminChangeRequest,
  AdminChangeRequestDetail,
  AdminOrganization,
  AdminOrganizationDetail,
  AuthResponse,
  Care,
  CareApplication,
  CareCandidate,
  CareRequest,
  CareReview,
  Comment,
  DogSummary,
  Dog,
  DogMember,
  DogMyRole,
  Membership,
  MyMembership,
  OrganizationChangeRequest,
  OrganizationDetail,
  OrganizationSummary,
  Participant,
  Photo,
  PlaceResponse,
  PublicUser,
  CarerProfile,
  SearchMember,
  SearchOrganization,
  SessionUser,
  Souvenir,
  WalkDetail,
  WalkSearchResult,
} from '@/api/types';

export const testUser: SessionUser = {
  id: '6f1d3c1e-0000-4000-8000-000000000001',
  displayName: 'Léa Martin',
  bio: '',
  photoUrl: null,
  photoThumbnailUrl: null,
  photoPlaceholder: null,
  interestTags: [],
  showLastActive: true,
  homeArea: null,
  email: 'lea@example.test',
  status: 'Active',
  isAdmin: false,
  createdAt: '2026-11-01T10:00:00Z',
};

let counter = 0;

/** A sign-in/refresh response whose access token expires `expiresInMs` after `now`. */
export function authResponse(
  options: { expiresInMs?: number; now?: number; user?: Partial<SessionUser> } = {},
): AuthResponse {
  counter += 1;
  const now = options.now ?? Date.now();
  return {
    accessToken: `access-${counter}`,
    accessTokenExpiresAt: new Date(now + (options.expiresInMs ?? 15 * 60_000)).toISOString(),
    refreshToken: `refresh-${counter}`,
    user: { ...testUser, ...options.user },
  };
}

export function jsonResponse(body: unknown, status = 200, contentType = 'application/json') {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': contentType } });
}

export function problemResponse(status: number, code?: string, extra: object = {}) {
  return jsonResponse(
    { type: 'about:blank', title: 'Problem', status, ...(code ? { code } : {}), ...extra },
    status,
    'application/problem+json',
  );
}

export const testDog: Dog = {
  id: 'd0d0c1e0-0000-4000-8000-000000000001',
  members: [{ user: testUser, role: 'Owner', isPrimary: true }],
  name: 'Biscotte',
  photoUrl: null,
  photoThumbnailUrl: null,
  photoPlaceholder: null,
  size: 'Medium',
  birthDate: '2022-03-15',
  breed: 'Border collie',
  sociability: 'Easygoing',
  reactivity: 'Mild',
  leashHabit: 'LongLine',
  description: 'Adore les balades en forêt.',
  favoriteToy: null,
  favoriteTreat: null,
  favoriteTerrain: null,
  legalCategory: 'None',
  createdAt: '2026-11-02T10:00:00Z',
  myRole: 'PrimaryOwner',
};

const inDays = (days: number, hour = 10) => {
  const date = new Date();
  date.setDate(date.getDate() + days);
  date.setHours(hour, 0, 0, 0);
  return date.toISOString();
};

export const otherUser = {
  id: '6f1d3c1e-0000-4000-8000-000000000002',
  displayName: 'Hugo Bernard',
  photoUrl: null,
  photoThumbnailUrl: null,
  photoPlaceholder: null,
};

/** The public profile of `otherUser`: no dog, no carer block, no figure. */
export function publicUser(overrides: Partial<PublicUser> = {}): PublicUser {
  return {
    ...otherUser,
    bio: '',
    homeAreaLabel: null,
    interestTags: [],
    memberSince: '2026-09-14',
    activeRecently: false,
    stats: { walksDone: 0, walkBuddies: 0 },
    carerProfile: null,
    dogs: [],
    friendCount: 0,
    friendshipState: 'None',
    friendshipId: null,
    socialProof: null,
    reviews: { count: 0, average: null },
    canMessage: false,
    ...overrides,
  };
}

/** What `GET /me/carer-profile` answers when there is no profile (`updatedAt` null). */
export function carerProfile(overrides: Partial<CarerProfile> = {}): CarerProfile {
  return {
    isAvailable: false,
    showOnMap: false,
    careKinds: [],
    places: [],
    acceptedSizes: [],
    housing: null,
    hasEnclosedGarden: false,
    otherAnimals: '',
    usualDays: [],
    note: '',
    updatedAt: null,
    ...overrides,
  };
}

/** One human of a dog; `isPrimary` only goes with the `Owner` role. */
export function dogMember(
  user: DogMember['user'],
  kind: 'primary' | 'coOwner' | 'carer' = 'coOwner',
): DogMember {
  return {
    user: {
      id: user.id,
      displayName: user.displayName,
      photoUrl: user.photoUrl,
      photoThumbnailUrl: user.photoThumbnailUrl,
      photoPlaceholder: user.photoPlaceholder,
    },
    role: kind === 'carer' ? 'Carer' : 'Owner',
    isPrimary: kind === 'primary',
  };
}

/** What the API computes as `myRole` for `userId` among the dog's `members`. */
export function myRoleIn(members: DogMember[], userId: string = testUser.id): DogMyRole | null {
  const mine = members.find((member) => member.user.id === userId);
  if (!mine) return null;
  if (mine.role === 'Carer') return 'Carer';
  return mine.isPrimary ? 'PrimaryOwner' : 'CoOwner';
}

/** `testDog` with these humans, and the `myRole` the API would give the signed-in test user. */
export function dogWith(members: DogMember[], overrides: Partial<Dog> = {}): Dog {
  return { ...testDog, members, myRole: myRoleIn(members), ...overrides };
}

export const otherDog: Dog = {
  ...testDog,
  id: 'd0d0c1e0-0000-4000-8000-000000000002',
  members: [{ user: otherUser, role: 'Owner', isPrimary: true }],
  myRole: null,
  name: 'Pixel',
  size: 'Small',
};

/** A search result, organised by someone else, in two days. */
export function walkResult(overrides: Partial<WalkSearchResult> = {}): WalkSearchResult {
  return {
    id: 'a1a1a1a1-0000-4000-8000-000000000001',
    title: 'Tour du lac',
    startsAt: inDays(2),
    durationMinutes: 90,
    location: { latitude: 47.5324, longitude: 7.1858 },
    locationLabel: 'Entrée du parc',
    distanceMeters: 1250,
    maxDogs: 6,
    acceptedDogsCount: 2,
    allowedSizes: ['Small', 'Medium'],
    leashRule: 'LeashRequired',
    access: 'Open',
    status: 'Scheduled',
    organizer: otherUser,
    isProfessional: false,
    organization: null,
    repeatsWeekly: false,
    hasBlockedParticipant: false,
    ...overrides,
  };
}

/**
 * A place of the map (`GET /places`): a kennel at an exact point by default.
 * Pass `kind: 'Carer'` or `'CareRequest'` with `approximate`, `radiusMeters` and
 * the matching id for an approximate one (see `carerPlace`, `requestPlace`).
 */
export function placeResult(overrides: Partial<PlaceResponse> = {}): PlaceResponse {
  return {
    kind: 'Kennel',
    id: 'b1b1b1b1-0000-4000-8000-000000000001',
    title: 'Pension des Collines',
    subtitle: 'Pension · Altkirch',
    latitude: 47.62,
    longitude: 7.24,
    approximate: false,
    radiusMeters: null,
    photoUrl: null,
    photoThumbnailUrl: null,
    photoPlaceholder: null,
    userId: null,
    organizationId: 'c1c1c1c1-0000-4000-8000-000000000001',
    careRequestId: null,
    ...overrides,
  };
}

/** A member available to look after dogs: the centre of their cell, never their address. */
export function carerPlace(overrides: Partial<PlaceResponse> = {}): PlaceResponse {
  return placeResult({
    kind: 'Carer',
    id: 'b1b1b1b1-0000-4000-8000-000000000002',
    title: 'Léa M.',
    subtitle: 'Disponible pour garder · Altkirch',
    latitude: 47.6271,
    longitude: 7.2402,
    approximate: true,
    radiusMeters: 1414,
    userId: otherUser.id,
    organizationId: null,
    ...overrides,
  });
}

/** A professional found by `GET /search`: a kennel with a position and a distance by default. */
export function searchOrganization(
  overrides: Partial<SearchOrganization> = {},
): SearchOrganization {
  return {
    id: 'c1c1c1c1-0000-4000-8000-000000000001',
    name: 'Pension des Collines',
    kind: 'Kennel',
    city: 'Altkirch',
    photoUrl: null,
    photoThumbnailUrl: null,
    photoPlaceholder: null,
    latitude: 47.62,
    longitude: 7.24,
    distanceMeters: 3200,
    ...overrides,
  };
}

/** A member found by `GET /search`: never a position, by design. */
export function searchMember(overrides: Partial<SearchMember> = {}): SearchMember {
  return {
    id: '6f1d3c1e-0000-4000-8000-000000000042',
    displayName: 'Marie Schmitt',
    photoUrl: null,
    photoThumbnailUrl: null,
    photoPlaceholder: null,
    isFriend: false,
    mutualFriendsCount: 0,
    dogs: [],
    ...overrides,
  };
}

/** A published care request, at the centre of its creator's cell. */
export function requestPlace(overrides: Partial<PlaceResponse> = {}): PlaceResponse {
  return placeResult({
    kind: 'CareRequest',
    id: 'b1b1b1b1-0000-4000-8000-000000000003',
    title: 'Promenade pour Filou',
    subtitle: 'Samedi 5 décembre · Carspach',
    latitude: 47.6091,
    longitude: 7.2183,
    approximate: true,
    radiusMeters: 1414,
    organizationId: null,
    careRequestId: 'e1e1e1e1-0000-4000-8000-000000000001',
    ...overrides,
  });
}

/** A walk detail, organised by someone else (not me), in two days. */
export function walkDetail(overrides: Partial<WalkDetail> = {}): WalkDetail {
  const { distanceMeters: _distance, ...base } = walkResult();
  return {
    ...base,
    description: 'Une boucle tranquille.',
    rules: 'Ramasser derrière son chien.',
    createdAt: '2026-11-10T10:00:00Z',
    isOrganizer: false,
    participants: [],
    myRegistrations: [],
    myDogsRegistrations: [],
    pendingRegistrations: [],
    ...overrides,
  };
}

export function participant(dog: Dog, registrationId: string, owner = otherUser): Participant {
  return { registrationId, dog, owner, broughtAs: 'Owner' };
}

// ---- Organisations (lot 4)

export const orgId = 'c0c0c0c0-0000-4000-8000-000000000001';

export function organizationSummary(
  overrides: Partial<OrganizationSummary> = {},
): OrganizationSummary {
  return {
    id: orgId,
    name: 'Club canin du lac',
    description: 'Éducation positive, cours collectifs.',
    city: 'Annecy',
    status: 'Approved',
    memberCount: 12,
    createdAt: '2026-11-01T10:00:00Z',
    ...overrides,
  };
}

/** The detail of an organisation, seen by someone who is not a member. */
export function organizationDetail(
  overrides: Partial<OrganizationDetail> = {},
): OrganizationDetail {
  const { id, name, description, city, status, memberCount, createdAt } = organizationSummary();
  return {
    id,
    name,
    description,
    city,
    status,
    memberCount,
    createdAt,
    educators: [{ user: otherUser, role: 'Owner' }],
    myMembership: null,
    upcomingWalks: [],
    // An existing organisation is a club with no showcase content (V2 §4.14).
    kind: 'Club',
    latitude: null,
    longitude: null,
    addressLabel: null,
    phone: null,
    website: null,
    publicEmail: null,
    photos: [],
    changeRequest: null,
    approvedAt: '2026-11-02T10:00:00Z',
    resubmittedAt: null,
    rejectionReason: null,
    ...overrides,
  };
}

/** A change request that waits: a new name for the organisation above, the kind unchanged. */
export function changeRequestFixture(
  overrides: Partial<OrganizationChangeRequest> = {},
): OrganizationChangeRequest {
  return {
    id: 'c4a4c4a4-0000-4000-8000-000000000001',
    previousName: 'Club canin du lac',
    previousKind: 'Club',
    requestedName: 'Amicale canine du lac',
    requestedKind: 'Club',
    status: 'Pending',
    decisionReason: null,
    createdAt: '2026-11-17T17:42:00Z',
    decidedAt: null,
    ...overrides,
  };
}

/** An organisation as the lists of the administration give it: new, it waits for its validation. */
export function adminOrganization(overrides: Partial<AdminOrganization> = {}): AdminOrganization {
  const { id, name, description, city, createdAt } = organizationSummary();
  return {
    id,
    name,
    description,
    city,
    status: 'Pending',
    createdBy: otherUser,
    memberCount: 1,
    createdAt,
    kind: 'Club',
    owner: otherUser,
    phone: null,
    website: null,
    publicEmail: null,
    approvedAt: null,
    resubmittedAt: null,
    lastEvent: { kind: 'Submitted', at: createdAt },
    changeRequested: false,
    ...overrides,
  };
}

/** The same organisation, read alone (`GET /admin/organizations/{id}`). */
export function adminOrganizationDetail(
  overrides: Partial<AdminOrganizationDetail> = {},
): AdminOrganizationDetail {
  return {
    ...adminOrganization(),
    addressLabel: null,
    latitude: null,
    longitude: null,
    photos: [],
    rejectedAt: null,
    rejectionReason: null,
    lastApprovedAt: null,
    changeRequests: [],
    ...overrides,
  };
}

/** The change request above as an administrator reads it in the list. */
export function adminChangeRequest(
  overrides: Partial<AdminChangeRequest> = {},
): AdminChangeRequest {
  return {
    ...changeRequestFixture(),
    organization: {
      id: orgId,
      name: 'Club canin du lac',
      kind: 'Club',
      city: 'Annecy',
      status: 'Approved',
      approvedAt: '2026-11-02T10:00:00Z',
    },
    requestedBy: otherUser,
    decidedBy: null,
    ...overrides,
  };
}

/** The same request, read alone, without an earlier one. */
export function adminChangeRequestDetail(
  overrides: Partial<AdminChangeRequestDetail> = {},
): AdminChangeRequestDetail {
  return { ...adminChangeRequest(), earlierRequests: [], ...overrides };
}

export function myMembership(
  role: MyMembership['role'] = 'Member',
  status: MyMembership['status'] = 'Accepted',
): MyMembership {
  return { id: 'e0e0e0e0-0000-4000-8000-0000000000aa', role, status };
}

export function membership(overrides: Partial<Membership> = {}): Membership {
  return {
    id: 'e0e0e0e0-0000-4000-8000-000000000001',
    organizationId: orgId,
    user: otherUser,
    role: 'Member',
    status: 'Accepted',
    createdAt: '2026-11-05T10:00:00Z',
    ...overrides,
  };
}

// ---- Souvenirs (lot 3)

export const souvenirId = '5e5e5e5e-0000-4000-8000-000000000001';

/** A photo with its thumbnail, numbered so that several can be told apart. */
export function photoFixture(n = 1): Photo {
  return {
    id: `f0f0f0f0-0000-4000-8000-0000000000${String(n).padStart(2, '0')}`,
    url: `/photos/original-${n}.jpg`,
    thumbnailUrl: `/photos/thumb-${n}.jpg`,
    smallThumbnailUrl: null,
    placeholder: null,
    width: 2048,
    height: 1536,
  };
}

/** The compact dog of a souvenir. */
export function dogSummary(dog: Dog = testDog): DogSummary {
  return {
    id: dog.id,
    name: dog.name,
    photoUrl: dog.photoUrl,
    photoThumbnailUrl: dog.photoThumbnailUrl,
    photoPlaceholder: dog.photoPlaceholder,
    size: dog.size,
    legalCategory: dog.legalCategory,
  };
}

/** A souvenir by `otherUser`, one photo, no dog, no walk, no paw, no comment, for every member. */
export function souvenir(overrides: Partial<Souvenir> = {}): Souvenir {
  return {
    id: souvenirId,
    author: otherUser,
    text: 'Belle balade au bord du lac.',
    photos: [photoFixture(1)],
    dogs: [],
    walk: null,
    careId: null,
    createdAt: new Date(Date.now() - 3 * 3_600_000).toISOString(),
    editedAt: null,
    showInFeed: true,
    audience: 'Members',
    pawCount: 0,
    pawedByMe: false,
    commentCount: 0,
    ...overrides,
  };
}

/** A comment by `otherUser`. */
export function comment(overrides: Partial<Comment> = {}): Comment {
  return {
    id: 'c1c1c1c1-0000-4000-8000-000000000001',
    author: otherUser,
    text: 'Superbe photo !',
    createdAt: new Date(Date.now() - 3_600_000).toISOString(),
    isMine: false,
    ...overrides,
  };
}

// ---- Care (spec V2 §4.11)

export const careRequestId = 'ca5e0000-0000-4000-8000-000000000001';
export const careId = 'ca5e0000-0000-4000-8000-0000000000c1';

/** An instant `days` from now at `hour`:00, local time. */
export const careInDays = inDays;

/** An open, published day care for `otherDog`, created by `otherUser`, in two days 9:00 to 17:00. */
export function careRequestFixture(overrides: Partial<CareRequest> = {}): CareRequest {
  return {
    id: careRequestId,
    createdBy: otherUser,
    kind: 'DayCare',
    place: 'CarerHome',
    startsAt: inDays(2, 9),
    endsAt: inDays(2, 17),
    repeatWeekly: false,
    dogs: [dogSummary(otherDog)],
    areaLabel: 'Altkirch',
    status: 'Open',
    note: '',
    repeatUntil: null,
    seriesStopped: false,
    isPublished: true,
    target: null,
    myApplication: null,
    currentCareId: null,
    myReview: null,
    reviewDeadline: null,
    createdAt: '2026-11-20T10:00:00Z',
    ...overrides,
  };
}

/** An application to the request, `Applied` and pending, by `user`. */
export function careApplicationFixture(
  user: CareApplication['carer'] = otherUser,
  overrides: Partial<CareApplication> = {},
): CareApplication {
  return {
    id: `app-${user.id}`,
    carer: user,
    origin: 'Applied',
    message: '',
    status: 'Pending',
    createdAt: '2026-11-21T10:00:00Z',
    conversationId: null,
    ...overrides,
  };
}

/** A ranked candidate (`CandidateResponse`) for `user`: a stranger (no friendship, no walk together). */
export function candidateFixture(
  user: CareApplication['carer'] = otherUser,
  overrides: Partial<CareCandidate> = {},
): CareCandidate {
  return {
    application: careApplicationFixture(user),
    carer: user,
    isFriend: false,
    mutualFriendCount: 0,
    walksTogether: 0,
    suggestWalkFirst: true,
    reviews: null,
    ...overrides,
  };
}

/** A scheduled day care of `testDog` (mine) by `otherUser`, in two days 9:00 to 17:00. */
export function careFixture(overrides: Partial<Care> = {}): Care {
  return {
    id: careId,
    careRequestId,
    kind: 'DayCare',
    place: 'CarerHome',
    carer: otherUser,
    createdBy: {
      id: testUser.id,
      displayName: testUser.displayName,
      photoUrl: null,
      photoThumbnailUrl: null,
      photoPlaceholder: null,
    },
    dogs: [dogSummary(testDog)],
    startsAt: inDays(2, 9),
    endsAt: inDays(2, 17),
    status: 'Scheduled',
    cancelledBy: null,
    cancelReason: null,
    ...overrides,
  };
}

/** A published review of `otherUser` about me, five paws, written two days ago. */
export function careReviewFixture(overrides: Partial<CareReview> = {}): CareReview {
  const written = new Date(Date.now() - 2 * 24 * 3_600_000).toISOString();
  return {
    id: 'e1e1e1e1-0000-4000-8000-000000000001',
    careRequestId,
    author: otherUser,
    subject: {
      id: testUser.id,
      displayName: testUser.displayName,
      photoUrl: null,
      photoThumbnailUrl: null,
      photoPlaceholder: null,
    },
    rating: 5,
    text: 'Tout s’est très bien passé, merci !',
    createdAt: written,
    publishedAt: written,
    ...overrides,
  };
}
