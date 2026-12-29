import { renderRouter } from 'expo-router/testing-library';

import type { AdminChangeRequest, AdminOrganization, UserSummary } from '@/api/types';
import { sessionStore } from '@/auth/sessionStore';
import { frenchSpaces } from '@/strings/frenchSpaces';

import {
  adminChangeRequest,
  adminOrganization,
  authResponse,
  changeRequestFixture,
  testUser,
} from './fixtures';
import { mockApi, ok, type MockHandler } from './mockApi';

/**
 * The organisations of the mock-ups A1 to A7 and the moment they were drawn at, for the tests of the
 * administration (V2 §4.14).
 */

/** Wednesday 23 December 2026, 18:02 in Paris. */
export const DRAWN_AT = new Date('2026-12-23T18:02:00+01:00');
/** An instant of December 2026 in Paris: `december(22, '19:05')`. */
export const december = (day: number, time = '10:00') =>
  `2026-12-${String(day).padStart(2, '0')}T${time}:00+01:00`;

/** A text as a mock-up writes it, with the no-break spaces that the app puts in every text. */
export const drawn = frenchSpaces;

export const LONG_NAME =
  'Association des amis du chien et de la randonnée douce en Alsace et en Lorraine';

/** Someone, told apart by a number. */
export const person = (n: number, displayName: string): UserSummary => ({
  id: `6f1d3c1e-0000-4000-8000-0000000001${String(n).padStart(2, '0')}`,
  displayName,
  photoUrl: null,
  photoThumbnailUrl: null,
  photoPlaceholder: null,
});

export const organizationId = (n: number) =>
  `0a0a0a0a-0000-4000-8000-0000000002${String(n).padStart(2, '0')}`;
export const requestId = (n: number) =>
  `c4a4c4a4-0000-4000-8000-0000000003${String(n).padStart(2, '0')}`;

/** An organisation of the lists, sent on `sent`. */
export function listed(
  n: number,
  name: string,
  city: string,
  owner: string,
  sent: string,
  overrides: Partial<AdminOrganization> = {},
): AdminOrganization {
  const by = person(n, owner);
  return adminOrganization({
    id: organizationId(n),
    name,
    city,
    owner: by,
    createdBy: by,
    createdAt: sent,
    lastEvent: { kind: 'Submitted', at: sent },
    ...overrides,
  });
}

/** « À valider », as drawn: the oldest sending first. */
export const drawnToApprove = () => [
  listed(1, 'Canidés en Sundgau', 'Ferrette', 'Julie Bernard', december(19)),
  listed(2, 'Pension des Trois Chênes', 'Altkirch', 'Thomas Haas', december(21, '09:12'), {
    kind: 'Kennel',
  }),
  listed(3, LONG_NAME, 'Colmar', 'Camille Roth', '2026-11-28T10:00:00+01:00', {
    resubmittedAt: december(22, '19:05'),
    lastEvent: { kind: 'Resubmitted', at: december(22, '19:05') },
  }),
];

const requestOf = (
  n: number,
  owner: string,
  request: Partial<AdminChangeRequest>,
): AdminChangeRequest => {
  const change = { ...changeRequestFixture(), ...request };
  return adminChangeRequest({
    ...change,
    id: requestId(n),
    organization: {
      id: organizationId(n),
      name: change.previousName,
      kind: change.previousKind,
      city: 'Altkirch',
      status: 'Approved',
      approvedAt: '2026-10-03T10:00:00+02:00',
    },
    requestedBy: person(n, owner),
  });
};

/** « Changements demandés », as drawn: a name, then a name and a type. */
export const drawnChanges = () => [
  requestOf(4, 'Léonie Muller', {
    previousName: 'Club canin du Sundgau',
    requestedName: 'Amicale canine du Sundgau',
    createdAt: december(22, '18:42'),
  }),
  requestOf(5, 'Sophie Keller', {
    previousName: 'Éducation canine Keller',
    previousKind: 'Educator',
    requestedName: 'Pension et éducation Keller',
    requestedKind: 'Kennel',
    createdAt: december(23, '14:20'),
  }),
];

export const organizationsPath = '/api/v1/admin/organizations';
export const requestsPath = '/api/v1/admin/organization-change-requests';

/** The two lists of « À traiter », read by the Profile tab and by the screen. */
export const toHandleRoutes = (
  organizations: AdminOrganization[],
  changeRequests: AdminChangeRequest[],
): Record<string, MockHandler> => ({
  [`GET ${organizationsPath}`]: () => ok(organizations),
  [`GET ${requestsPath}`]: () => ok(changeRequests),
});

/**
 * Opens `url` at the moment of the drawings, as an administrator unless told otherwise. The router's
 * renderer sets the clock of the machine: it is put right by the first answer of the API.
 */
export async function openAsAdmin(
  url: string,
  routes: Record<string, MockHandler>,
  { isAdmin = true }: { isAdmin?: boolean } = {},
) {
  let started = false;
  const atDrawnTime = (handler: MockHandler): MockHandler => {
    return (request) => {
      if (!started) jest.setSystemTime(DRAWN_AT);
      started = true;
      return handler(request);
    };
  };
  const all: Record<string, MockHandler> = {
    'GET /api/v1/me': () => ok({ ...testUser, isAdmin }),
    'GET /api/v1/me/organizations': () => ok([]),
    'GET /api/v1/me/dogs': () => ok([]),
    'GET /api/v1/me/blocks': () => ok([]),
    ...routes,
  };
  const mocked = mockApi(
    Object.fromEntries(Object.entries(all).map(([key, handler]) => [key, atDrawnTime(handler)])),
  );
  await sessionStore.set(authResponse({ expiresInMs: 24 * 3_600_000, user: { isAdmin } }));
  await renderRouter('./src/app', { initialUrl: url });
  return mocked;
}
