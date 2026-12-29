import { FRIEND_MESSAGE_MAX } from '@/components/FriendButton';
import { careLimits } from '@/lib/care';
import { limits } from '@/lib/forms';
import { MAX_SEARCH_RADIUS_KM } from '@/lib/geo';
import { reviewLimits } from '@/lib/reviews';

import { REPORTS_LIMIT } from '../admin';
import { ADMIN_ORGANIZATIONS_LIMIT } from '../adminOrganizations';
import { BLOCKS_LIMIT } from '../blocks';
import { AGENDA_CARE_LIMIT, JOURNAL_PAGE_SIZE } from '../care';
import { DIRECT_LOOKUP_SIZE, INBOX_PAGE_SIZE } from '../conversations';
import { FEED_PAGE_SIZE } from '../feed';
import { FRIENDS_PAGE_SIZE, SUGGESTION_LIMIT } from '../friends';
import { MESSAGES_PAGE_SIZE } from '../messages';
import { MEMBERS_LIMIT } from '../organizations';
import { PLACES_LIMIT } from '../places';
import { REVIEW_PAGE_SIZE } from '../reviews';
import {
  COMMENT_PAGE_SIZE,
  GALLERY_PAGE_SIZE,
  SOUVENIR_MAX_DOGS,
  SOUVENIR_MAX_PHOTOS,
  SOUVENIR_PAGE_SIZE,
  SOUVENIR_TEXT_MAX,
} from '../souvenirs';
import { SEARCH_LIMIT } from '../walks';

// The project has no Node type definitions: only what this test uses is declared.
declare const __dirname: string;
/* eslint-disable @typescript-eslint/no-require-imports */
const { readFileSync } = require('node:fs') as {
  readFileSync(path: string, encoding: 'utf8'): string;
};
const { join } = require('node:path') as { join(...parts: string[]): string };
/* eslint-enable @typescript-eslint/no-require-imports */

/**
 * The limits of the API that the app copies by hand, compared with the contract
 * (`api/openapi.json`): a limit changed on one side only fails here.
 */

type Bound =
  'minLength' | 'maxLength' | 'minItems' | 'maxItems' | 'minimum' | 'maximum' | 'default';
type Schema = Partial<Record<Bound, number>>;

interface Contract {
  paths: Record<string, { get?: { parameters?: { name: string; schema?: Schema }[] } }>;
  components: { schemas: Record<string, { properties?: Record<string, Schema> }> };
}

const contract = JSON.parse(
  readFileSync(join(__dirname, '../../../../api/openapi.json'), 'utf8'),
) as Contract;

/** `CreateDogRequest.name`: the schema of a field of a request body. */
function bodyField(path: string): Schema {
  const [schema, field] = path.split('.') as [string, string];
  const found = contract.components.schemas[schema]?.properties?.[field];
  if (!found) throw new Error(`${path} is not in api/openapi.json`);
  return found;
}

/** The schema of a query parameter of `GET /api/v1{path}`. */
function queryParameter(path: string, name: string): Schema {
  const parameters = contract.paths[`/api/v1${path}`]?.get?.parameters;
  const found = parameters?.find((parameter) => parameter.name === name)?.schema;
  if (!found) throw new Error(`GET ${path} has no parameter ${name} in api/openapi.json`);
  return found;
}

/** Limits of `limits` (`lib/forms.ts`) that the contract declares. */
const formLimits: [keyof typeof limits, Bound, string[]][] = [
  ['displayName', 'maxLength', ['UpdateMeRequest.displayName', 'DevSignInRequest.displayName']],
  ['bio', 'maxLength', ['UpdateMeRequest.bio']],
  ['interestTags', 'maxItems', ['UpdateMeRequest.interestTags']],
  ['carerOtherAnimals', 'maxLength', ['CarerProfileRequest.otherAnimals']],
  ['carerNote', 'maxLength', ['CarerProfileRequest.note']],
  ['dogName', 'maxLength', ['CreateDogRequest.name', 'UpdateDogRequest.name']],
  ['dogBreed', 'maxLength', ['CreateDogRequest.breed', 'UpdateDogRequest.breed']],
  ['dogDescription', 'maxLength', ['CreateDogRequest.description', 'UpdateDogRequest.description']],
  [
    'dogFavorite',
    'maxLength',
    [
      'UpdateDogRequest.favoriteToy',
      'UpdateDogRequest.favoriteTreat',
      'UpdateDogRequest.favoriteTerrain',
    ],
  ],
  [
    'walkDescription',
    'maxLength',
    ['CreateWalkRequest.description', 'UpdateWalkRequest.description'],
  ],
  [
    'walkLocationLabel',
    'maxLength',
    ['CreateWalkRequest.locationLabel', 'UpdateWalkRequest.locationLabel'],
  ],
  ['walkRules', 'maxLength', ['CreateWalkRequest.rules', 'UpdateWalkRequest.rules']],
  [
    'walkDurationMin',
    'minimum',
    ['CreateWalkRequest.durationMinutes', 'UpdateWalkRequest.durationMinutes'],
  ],
  [
    'walkDurationMax',
    'maximum',
    ['CreateWalkRequest.durationMinutes', 'UpdateWalkRequest.durationMinutes'],
  ],
  ['walkDogsMin', 'minimum', ['CreateWalkRequest.maxDogs', 'UpdateWalkRequest.maxDogs']],
  ['walkDogsMax', 'maximum', ['CreateWalkRequest.maxDogs', 'UpdateWalkRequest.maxDogs']],
  [
    'organizationDescription',
    'maxLength',
    ['CreateOrganizationRequest.description', 'UpdateOrganizationRequest.description'],
  ],
  [
    'organizationCity',
    'maxLength',
    ['CreateOrganizationRequest.city', 'UpdateOrganizationRequest.city'],
  ],
  ['devSubject', 'maxLength', ['DevSignInRequest.subject']],
  ['devEmail', 'maxLength', ['DevSignInRequest.email']],
];

/** Limits of `limits` that the contract declares on a query parameter. */
const queryLimits: [keyof typeof limits, string, string][] = [
  ['organizationSearch', '/organizations', 'query'],
];

/** Limits of the other modules that the contract declares. */
const otherLimits: [string, number, Bound, string[]][] = [
  [
    'SOUVENIR_TEXT_MAX',
    SOUVENIR_TEXT_MAX,
    'maxLength',
    ['CreateSouvenirRequest.text', 'UpdateSouvenirRequest.text'],
  ],
  ['SOUVENIR_MAX_PHOTOS', SOUVENIR_MAX_PHOTOS, 'maxItems', ['CreateSouvenirRequest.photoIds']],
  ['SOUVENIR_MAX_DOGS', SOUVENIR_MAX_DOGS, 'maxItems', ['CreateSouvenirRequest.dogIds']],
  ['FRIEND_MESSAGE_MAX', FRIEND_MESSAGE_MAX, 'maxLength', ['SendFriendRequestRequest.message']],
  ['careLimits.dogsMin', careLimits.dogsMin, 'minItems', ['CreateCareRequestRequest.dogIds']],
  ['careLimits.dogsMax', careLimits.dogsMax, 'maxItems', ['CreateCareRequestRequest.dogIds']],
  [
    'careLimits.note',
    careLimits.note,
    'maxLength',
    ['CreateCareRequestRequest.note', 'UpdateCareRequestRequest.note'],
  ],
  [
    'careLimits.applicationMessage',
    careLimits.applicationMessage,
    'maxLength',
    ['ApplyToCareRequestRequest.message'],
  ],
  ['careLimits.cancelReason', careLimits.cancelReason, 'maxLength', ['CancelCareRequest.reason']],
  ['reviewLimits.ratingMin', reviewLimits.ratingMin, 'minimum', ['CreateCareReviewRequest.rating']],
  ['reviewLimits.ratingMax', reviewLimits.ratingMax, 'maximum', ['CreateCareReviewRequest.rating']],
];

/**
 * Limits the API checks in its code only: the contract says nothing of them, so they stay copied by
 * hand. The test below fails once the contract declares a length for the field: compare it above.
 * Not listed: rules that are no bound of a field (`limits.dogsMax`, `limits.walkDurationStep`,
 * `ORGANIZATION_MAX_PHOTOS`, the durations of `careLimits`).
 */
const undeclared: [string, () => Schema][] = [
  ['limits.walkTitle', () => bodyField('CreateWalkRequest.title')],
  ['limits.organizationName', () => bodyField('CreateOrganizationRequest.name')],
  [
    'limits.organizationName (change request)',
    () => bodyField('CreateOrganizationChangeRequestRequest.name'),
  ],
  ['limits.organizationAddressLabel', () => bodyField('CreateOrganizationRequest.addressLabel')],
  ['limits.organizationPhone', () => bodyField('CreateOrganizationRequest.phone')],
  ['limits.organizationWebsite', () => bodyField('CreateOrganizationRequest.website')],
  ['limits.organizationEmail', () => bodyField('CreateOrganizationRequest.publicEmail')],
  ['limits.homeAreaLabel', () => bodyField('HomeAreaRequest.label')],
  ['limits.reportFacts', () => bodyField('CreateReportRequest.facts')],
  ['reviewLimits.textMax', () => bodyField('CreateCareReviewRequest.text')],
  ['ADMIN_REASON_MAX', () => bodyField('RemoveContentRequest.reason')],
  ['ADMIN_REASON_MAX (organization)', () => bodyField('RejectOrganizationRequest.reason')],
  [
    'ADMIN_REASON_MAX (change request)',
    () => bodyField('DeclineOrganizationChangeRequestRequest.reason'),
  ],
  ['COMMENT_MAX_LENGTH', () => bodyField('CreateCommentRequest.text')],
  ['MESSAGE_MAX_LENGTH', () => bodyField('CreateMessageRequest.text')],
  ['SEARCH_MAX_LENGTH', () => queryParameter('/search', 'q')],
];

/** Lists asked for at the largest size the API gives: the screens say when such a list is full. */
const largestPages: [string, number, string[]][] = [
  ['SEARCH_LIMIT', SEARCH_LIMIT, ['/walks']],
  ['PLACES_LIMIT', PLACES_LIMIT, ['/places']],
  ['MEMBERS_LIMIT', MEMBERS_LIMIT, ['/organizations/{id}/memberships']],
  ['BLOCKS_LIMIT', BLOCKS_LIMIT, ['/me/blocks']],
  ['REPORTS_LIMIT', REPORTS_LIMIT, ['/admin/reports']],
  [
    'ADMIN_ORGANIZATIONS_LIMIT',
    ADMIN_ORGANIZATIONS_LIMIT,
    ['/admin/organizations', '/admin/organization-change-requests'],
  ],
];

/** Lists read by smaller pages: the API refuses a size above its maximum. */
const pageSizes: [string, number, string[]][] = [
  ['AGENDA_CARE_LIMIT', AGENDA_CARE_LIMIT, ['/me/care-requests', '/me/cares']],
  ['JOURNAL_PAGE_SIZE', JOURNAL_PAGE_SIZE, ['/cares/{id}/journal']],
  ['INBOX_PAGE_SIZE', INBOX_PAGE_SIZE, ['/me/conversations']],
  ['DIRECT_LOOKUP_SIZE', DIRECT_LOOKUP_SIZE, ['/me/conversations']],
  ['FEED_PAGE_SIZE', FEED_PAGE_SIZE, ['/feed']],
  [
    'FRIENDS_PAGE_SIZE',
    FRIENDS_PAGE_SIZE,
    ['/me/friends', '/users/{id}/friends', '/me/friend-requests'],
  ],
  ['SUGGESTION_LIMIT', SUGGESTION_LIMIT, ['/me/friend-suggestions']],
  [
    'MESSAGES_PAGE_SIZE',
    MESSAGES_PAGE_SIZE,
    ['/walks/{id}/messages', '/conversations/{id}/messages'],
  ],
  ['REVIEW_PAGE_SIZE', REVIEW_PAGE_SIZE, ['/users/{id}/reviews']],
  ['SOUVENIR_PAGE_SIZE', SOUVENIR_PAGE_SIZE, ['/users/{id}/souvenirs', '/dogs/{id}/souvenirs']],
  ['GALLERY_PAGE_SIZE', GALLERY_PAGE_SIZE, ['/users/{id}/photos', '/dogs/{id}/photos']],
  ['COMMENT_PAGE_SIZE', COMMENT_PAGE_SIZE, ['/souvenirs/{id}/comments']],
];

describe('the limits copied from the API contract', () => {
  it.each(formLimits)('limits.%s is the %s of %j', (name, bound, fields) => {
    for (const field of fields)
      expect([field, bodyField(field)[bound]]).toEqual([field, limits[name]]);
  });

  it.each(queryLimits)('limits.%s is the maxLength of GET %s?%s', (name, path, parameter) => {
    expect(queryParameter(path, parameter).maxLength).toBe(limits[name]);
  });

  it.each(otherLimits)('%s (%d) is the %s of %j', (_name, value, bound, fields) => {
    for (const field of fields) expect([field, bodyField(field)[bound]]).toEqual([field, value]);
  });

  it('checks every limit of `limits`, or says why not', () => {
    const checked = [...formLimits, ...queryLimits].map(([name]) => name);
    const byHand = [
      ...['walkTitleMin', 'walkTitle', 'organizationNameMin', 'organizationName'],
      ...['organizationAddressLabel', 'organizationPhone', 'organizationWebsite'],
      ...['organizationEmail', 'homeAreaLabelMin', 'homeAreaLabel'],
      ...['reportFactsMin', 'reportFacts', 'dogsMax', 'walkDurationStep'],
    ];
    expect([...checked, ...byHand].sort()).toEqual(Object.keys(limits).sort());
  });

  it.each(undeclared)(
    '%s has no length in the contract yet, so it stays by hand',
    (_name, field) => {
      const { minLength, maxLength } = field();
      expect({ minLength, maxLength }).toEqual({});
    },
  );

  it.each(largestPages)('%s (%d) is the largest page of %j', (_name, value, paths) => {
    for (const path of paths) expect(queryParameter(path, 'limit').maximum).toBe(value);
  });

  it.each(pageSizes)('%s (%d) is a page the API accepts for %j', (_name, value, paths) => {
    for (const path of paths) {
      const { minimum, maximum } = queryParameter(path, 'limit');
      expect(value).toBeGreaterThanOrEqual(minimum!);
      expect(value).toBeLessThanOrEqual(maximum!);
    }
  });

  it.each(['/walks', '/places'])('MAX_SEARCH_RADIUS_KM is the largest radius of %s', (path) => {
    expect(queryParameter(path, 'radiusKm').maximum).toBe(MAX_SEARCH_RADIUS_KM);
  });
});
