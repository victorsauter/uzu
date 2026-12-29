import type { Href } from 'expo-router';

import { adminRoutes } from '@/lib/adminRoutes';
import { APP_URL_SCHEME } from '@/lib/appLinks';

/** Types of notification the API sends (api/README.md, « Notifications »). */
export const notificationTypes = [
  'registration_created',
  'registration_requested',
  'registration_accepted',
  'registration_declined',
  // Another owner of my dog cancelled its registration (ADR 0042): opens the walk.
  'registration_cancelled_by_owner',
  'walk_updated',
  'walk_cancelled',
  'message_posted',
  'walk_reminder',
  'series_walk_created',
  'membership_requested',
  'membership_accepted',
  'organization_approved',
  // The owner of an organisation (spec V2 §4.15): their change of name or kind was accepted or
  // declined, the organisation was refused or its approval withdrawn: all open its page.
  'organization_change_accepted',
  'organization_change_declined',
  'organization_rejected',
  // Administrators only (spec V2 §4.15): an organisation waits for its validation
  // (`uzu://admin/organizations/<id>`), or asks for another name or kind
  // (`uzu://admin/organization-change-requests/<id>`).
  'organization_submitted',
  'organization_change_requested',
  // Administrators only (ADR 0036): carries `uzu://admin/reports/<id>`, which opens the report in
  // « Signalements » (spec V2 §4.3).
  'report_created',
  // Sent to the author of a removed content (ADR 0049): shown by the system, the content no longer opens.
  'content_removed',
  // Friends (spec V2 §4.6): a request received opens « Mes amis », an acceptance the friend's profile.
  'friend_request',
  'friend_accepted',
  // Souvenirs (spec V2 §4.15): a paw, a comment, or a dog of mine tagged: all open the souvenir.
  'souvenir_pawed',
  'souvenir_commented',
  'dog_tagged',
  // Rights on a dog (ADR 0050): a carer registered my dog (opens the walk), I became its primary
  // owner (opens the dog), the dog was deleted (no link: shown by the system, nothing to open).
  'dog_registered_by_carer',
  'dog_primary_changed',
  'dog_deleted',
  // Care (spec V2 §4.15): an invitation, an application, a decline or a cancelled request open the
  // request (`uzu://care-requests/<id>`); an acceptance, a reminder, a cancelled or completed care
  // open the care (`uzu://cares/<id>`).
  'care_invited',
  'care_application',
  'care_declined',
  'care_request_cancelled',
  'care_accepted',
  'care_starting',
  'care_cancelled',
  'care_completed',
  // Reviews (spec V2 §4.12, §4.15): a review about me was published: opens the list of my reviews
  // (`uzu://reviews/<userId>`). `care_completed` already opens the care, which invites to review.
  'review_published',
] as const;

export type NotificationType = (typeof notificationTypes)[number];

/**
 * Types shown by the system and never followed: a tap leads nowhere, whatever link they carry.
 * `content_removed` has no link either: the content it tells about no longer opens (spec V2 §4.15).
 */
const informationOnlyTypes: readonly NotificationType[] = ['content_removed', 'dog_deleted'];

/** Types whose link points to an organisation (payload `organizationId`), not to a walk. */
const organizationTypes: readonly NotificationType[] = [
  'membership_requested',
  'membership_accepted',
  'organization_approved',
  'organization_change_accepted',
  'organization_change_declined',
  'organization_rejected',
];

/** Types sent to administrators only, whose link opens a screen of the administration. */
const administratorTypes: readonly NotificationType[] = [
  'report_created',
  'organization_submitted',
  'organization_change_requested',
];

/** True when a target is for administrators only: the app ignores it for anyone else. */
export function isForAdministrators({ type }: NotificationTarget): boolean {
  return type !== null && administratorTypes.includes(type);
}

/** Types whose link points to a member (`uzu://users/<id>`) or to the friends screen (`uzu://friends`): never a walk or an organisation. */
const friendTypes: readonly NotificationType[] = ['friend_request', 'friend_accepted'];

/** Types whose link points to a souvenir (`uzu://souvenirs/<id>`, payload `souvenirId`). */
const souvenirTypes: readonly NotificationType[] = [
  'souvenir_pawed',
  'souvenir_commented',
  'dog_tagged',
];

/** Types whose link points to a care request (`uzu://care-requests/<id>`, payload `careRequestId`). */
const careRequestTypes: readonly NotificationType[] = [
  'care_invited',
  'care_application',
  'care_declined',
  'care_request_cancelled',
];

/** Types whose link points to a care (`uzu://cares/<id>`, payload `careId`). */
const careTypes: readonly NotificationType[] = [
  'care_accepted',
  'care_starting',
  'care_cancelled',
  'care_completed',
];

/** Types whose link points to the reviews of a member (`uzu://reviews/<userId>`, payload `userId`). */
const reviewTypes: readonly NotificationType[] = ['review_published'];

/**
 * The only links a notification may carry (the scheme is `APP_URL_SCHEME`): `uzu://walks/<id>`,
 * `uzu://organizations/<id>`, `uzu://souvenirs/<id>`, `uzu://dogs/<id>`, `uzu://users/<id>`,
 * `uzu://friends`, `uzu://care-requests/<id>`, `uzu://cares/<id>`, `uzu://reviews/<userId>`,
 * `uzu://conversations/<id>` and, for administrators only, `uzu://admin/reports/<id>`,
 * `uzu://admin/organizations/<id>` and `uzu://admin/organization-change-requests/<id>`.
 */
const WALK_URL = new RegExp(`^${APP_URL_SCHEME}:\\/\\/walks\\/([A-Za-z0-9-]{1,64})\\/?$`);
const ORGANIZATION_URL = new RegExp(
  `^${APP_URL_SCHEME}:\\/\\/organizations\\/([A-Za-z0-9-]{1,64})\\/?$`,
);

const SOUVENIR_URL = new RegExp(`^${APP_URL_SCHEME}:\\/\\/souvenirs\\/([A-Za-z0-9-]{1,64})\\/?$`);

const DOG_URL = new RegExp(`^${APP_URL_SCHEME}:\\/\\/dogs\\/([A-Za-z0-9-]{1,64})\\/?$`);

const USER_URL = new RegExp(`^${APP_URL_SCHEME}:\\/\\/users\\/([A-Za-z0-9-]{1,64})\\/?$`);
const FRIENDS_URL = new RegExp(`^${APP_URL_SCHEME}:\\/\\/friends\\/?$`);
const CARE_REQUEST_URL = new RegExp(
  `^${APP_URL_SCHEME}:\\/\\/care-requests\\/([A-Za-z0-9-]{1,64})\\/?$`,
);
const CARE_URL = new RegExp(`^${APP_URL_SCHEME}:\\/\\/cares\\/([A-Za-z0-9-]{1,64})\\/?$`);
const REVIEWS_URL = new RegExp(`^${APP_URL_SCHEME}:\\/\\/reviews\\/([A-Za-z0-9-]{1,64})\\/?$`);
const ADMIN_REPORT_URL = new RegExp(
  `^${APP_URL_SCHEME}:\\/\\/admin\\/reports\\/([A-Za-z0-9-]{1,64})\\/?$`,
);
const ADMIN_ORGANIZATION_URL = new RegExp(
  `^${APP_URL_SCHEME}:\\/\\/admin\\/organizations\\/([A-Za-z0-9-]{1,64})\\/?$`,
);
const ADMIN_CHANGE_REQUEST_URL = new RegExp(
  `^${APP_URL_SCHEME}:\\/\\/admin\\/organization-change-requests\\/([A-Za-z0-9-]{1,64})\\/?$`,
);
const CONVERSATION_URL = new RegExp(
  `^${APP_URL_SCHEME}:\\/\\/conversations\\/([A-Za-z0-9-]{1,64})\\/?$`,
);

export interface NotificationTarget {
  /** Set for a walk link. */
  walkId?: string;
  /** Set for an organisation link, its page (`uzu://organizations/<id>`) or the administrators' one. */
  organizationId?: string;
  /** Set for a member link (`uzu://users/<id>`) and for the reviews of a member (`uzu://reviews/<id>`). */
  userId?: string;
  /** Set for a souvenir link (`uzu://souvenirs/<id>`). */
  souvenirId?: string;
  /** Set for a dog link (`uzu://dogs/<id>`). */
  dogId?: string;
  /** Set for a care request link (`uzu://care-requests/<id>`). */
  careRequestId?: string;
  /** Set for a care link (`uzu://cares/<id>`). */
  careId?: string;
  /** Set for a conversation link (`uzu://conversations/<id>`). */
  conversationId?: string;
  /** Set for a report link (`uzu://admin/reports/<id>`, administrators only). */
  reportId?: string;
  /** Set for a change request link (`uzu://admin/organization-change-requests/<id>`, administrators only). */
  changeRequestId?: string;
  type: NotificationType | null;
  href: Href;
}

/**
 * Where tapping a notification leads, or `null` to ignore it (a `content_removed`
 * has no link: it is only shown, and a tap on it changes nothing). Only links that
 * match the app's own routes are followed (anything else, other schemes and
 * hosts included, is dropped), and the type must agree with the kind of link.
 * Walks: a `message_posted` opens the thread, every other type the walk
 * detail. Organisations: a `membership_requested` opens the members screen
 * (that is where the request is answered), the other types the organisation.
 * Friends: a `friend_request` opens « Mes amis » (`uzu://friends`), a `friend_accepted` the
 * profile of the person who accepted (`uzu://users/<id>`).
 * Souvenirs: `souvenir_pawed`, `souvenir_commented` and `dog_tagged` open the souvenir
 * (`uzu://souvenirs/<id>`); the link only goes with one of these types.
 * Dogs: `dog_registered_by_carer` opens the walk (`uzu://walks/<id>`), `dog_primary_changed` the dog
 * (`uzu://dogs/<id>`, only with that type); `dog_deleted` has no link and opens nothing.
 * Care: `care_invited`, `care_application`, `care_declined` and `care_request_cancelled` open the
 * request (`uzu://care-requests/<id>`); `care_accepted`, `care_starting`, `care_cancelled` and
 * `care_completed` open the care (`uzu://cares/<id>`); each link only goes with its own types.
 * Reviews: `review_published` opens the reviews of the member it is about (`uzu://reviews/<userId>`).
 * Moderation (spec V2 §4.3): `report_created` opens the report (`uzu://admin/reports/<id>`, payload
 * `reportId`); the link only goes with that type, and the type needs its link. Only administrators
 * receive it: the app also ignores it for anyone else (`NotificationsEffects`).
 * Administration of the organisations (spec V2 §4.15): `organization_submitted` opens the organisation
 * to validate (`uzu://admin/organizations/<id>`, payload `organizationId`) and
 * `organization_change_requested` the request (`uzu://admin/organization-change-requests/<id>`, payload
 * `changeRequestId`), under the same rules as `report_created`.
 * Conversations (spec V2 §4.15): `message_posted` carries `uzu://conversations/<id>` (payload
 * `conversationId`) for every conversation; the route sends a walk conversation on to the walk's
 * discussion. A `message_posted` of an older API (`uzu://walks/<id>`, payload `walkId`) still opens
 * the walk's discussion.
 */
export function targetForNotification(data: unknown): NotificationTarget | null {
  if (typeof data !== 'object' || data === null) return null;
  const {
    url,
    type,
    walkId,
    organizationId,
    userId,
    souvenirId,
    dogId,
    careRequestId,
    careId,
    conversationId,
    reportId,
    changeRequestId,
  } = data as Record<string, unknown>;
  if (typeof url !== 'string') return null;
  const link = url.trim();
  const known = notificationTypes.find((value) => value === type) ?? null;
  if (known !== null && informationOnlyTypes.includes(known)) return null;
  const isOrganizationType = known !== null && organizationTypes.includes(known);
  const isFriendType = known !== null && friendTypes.includes(known);
  const isSouvenirType = known !== null && souvenirTypes.includes(known);
  const isDogType = known === 'dog_primary_changed';
  const isCareRequestType = known !== null && careRequestTypes.includes(known);
  const isCareType = known !== null && careTypes.includes(known);
  const isReviewType = known !== null && reviewTypes.includes(known);
  const isAdministratorType = known !== null && administratorTypes.includes(known);

  const walk = WALK_URL.exec(link)?.[1];
  if (walk) {
    if (
      isOrganizationType ||
      isFriendType ||
      isSouvenirType ||
      isDogType ||
      isCareRequestType ||
      isCareType ||
      isReviewType ||
      isAdministratorType ||
      (walkId !== undefined && walkId !== walk)
    ) {
      return null;
    }
    const href: Href =
      known === 'message_posted'
        ? { pathname: '/walks/[id]/messages', params: { id: walk } }
        : { pathname: '/walks/[id]', params: { id: walk } };
    return { walkId: walk, type: known, href };
  }

  const organization = ORGANIZATION_URL.exec(link)?.[1];
  if (organization) {
    if (
      (known !== null && !isOrganizationType) ||
      (organizationId !== undefined && organizationId !== organization)
    ) {
      return null;
    }
    const href: Href =
      known === 'membership_requested'
        ? { pathname: '/organizations/[id]/members', params: { id: organization } }
        : { pathname: '/organizations/[id]', params: { id: organization } };
    return { organizationId: organization, type: known, href };
  }

  // The friend links only go with their own type: the API always sends it, and a link of this
  // kind without it, or with another type, is not one of ours.
  const user = USER_URL.exec(link)?.[1];
  if (user) {
    if (known !== 'friend_accepted' || (userId !== undefined && userId !== user)) return null;
    return { userId: user, type: known, href: { pathname: '/users/[id]', params: { id: user } } };
  }

  const dog = DOG_URL.exec(link)?.[1];
  if (dog) {
    if (!isDogType || (dogId !== undefined && dogId !== dog)) return null;
    return {
      dogId: dog,
      type: known,
      href: { pathname: '/dogs/[id]', params: { id: dog } },
    };
  }

  const souvenir = SOUVENIR_URL.exec(link)?.[1];
  if (souvenir) {
    if (!isSouvenirType || (souvenirId !== undefined && souvenirId !== souvenir)) return null;
    return {
      souvenirId: souvenir,
      type: known,
      href: { pathname: '/souvenirs/[id]', params: { id: souvenir } },
    };
  }

  const careRequest = CARE_REQUEST_URL.exec(link)?.[1];
  if (careRequest) {
    if (!isCareRequestType || (careRequestId !== undefined && careRequestId !== careRequest)) {
      return null;
    }
    return {
      careRequestId: careRequest,
      type: known,
      href: { pathname: '/care-requests/[id]', params: { id: careRequest } },
    };
  }

  const care = CARE_URL.exec(link)?.[1];
  if (care) {
    if (!isCareType || (careId !== undefined && careId !== care)) return null;
    return { careId: care, type: known, href: { pathname: '/cares/[id]', params: { id: care } } };
  }

  const reviews = REVIEWS_URL.exec(link)?.[1];
  if (reviews) {
    if (!isReviewType || (userId !== undefined && userId !== reviews)) return null;
    return {
      userId: reviews,
      type: known,
      href: { pathname: '/reviews/[userId]', params: { userId: reviews } },
    };
  }

  // The report link only goes with `report_created`, which only goes with this link.
  const report = ADMIN_REPORT_URL.exec(link)?.[1];
  if (report) {
    if (known !== 'report_created' || (reportId !== undefined && reportId !== report)) return null;
    return {
      reportId: report,
      type: known,
      href: { pathname: '/admin/reports/[id]', params: { id: report } },
    };
  }

  // The same for the two links to the administration of the organisations.
  const submitted = ADMIN_ORGANIZATION_URL.exec(link)?.[1];
  if (submitted) {
    if (
      known !== 'organization_submitted' ||
      (organizationId !== undefined && organizationId !== submitted)
    ) {
      return null;
    }
    return {
      organizationId: submitted,
      type: known,
      href: { pathname: adminRoutes.organization, params: { id: submitted } },
    };
  }

  const changeRequest = ADMIN_CHANGE_REQUEST_URL.exec(link)?.[1];
  if (changeRequest) {
    if (
      known !== 'organization_change_requested' ||
      (changeRequestId !== undefined && changeRequestId !== changeRequest)
    ) {
      return null;
    }
    return {
      changeRequestId: changeRequest,
      type: known,
      href: { pathname: adminRoutes.changeRequest, params: { id: changeRequest } },
    };
  }

  // The conversation link only goes with `message_posted`.
  const conversation = CONVERSATION_URL.exec(link)?.[1];
  if (conversation) {
    if (
      known !== 'message_posted' ||
      (conversationId !== undefined && conversationId !== conversation)
    ) {
      return null;
    }
    return {
      conversationId: conversation,
      type: known,
      href: { pathname: '/conversations/[id]', params: { id: conversation } },
    };
  }

  if (FRIENDS_URL.test(link)) {
    if (known !== 'friend_request') return null;
    return { type: known, href: '/friends' };
  }
  return null;
}
