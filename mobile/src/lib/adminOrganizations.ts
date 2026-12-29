import type { OrganizationChangeRequestStatus, OrganizationKind } from '@/api/enums';
import { ApiError, errorMessage } from '@/api/errors';
import type {
  AdminChangeRequest,
  AdminOrganization,
  AdminOrganizationDetail,
  OrganizationChangeRequest,
} from '@/api/types';
import type { BadgeTone } from '@/components/Badge';
import type { Fact } from '@/components/FactGrid';
import { enumLabel, format, t } from '@/strings';

import { REMOVAL_REASON_MAX, REMOVAL_REASON_MIN } from './admin';
import { formatDate, formatFieldDate, formatShortWalkStart, formatSince, LOCALE } from './dates';

/** What the administration of the organisations says about them (V2 §4.14, mock-ups A1 to A7). */

const texts = t.adminOrganizations;

export interface BadgeText {
  label: string;
  tone: BadgeTone;
}

// ---- State

/** The status, with a withdrawn approval told apart from a refusal: `approvedAt` outlives both. */
export type OrganizationState = 'Pending' | 'Approved' | 'Rejected' | 'Withdrawn' | 'Closed';

type Stated = Pick<AdminOrganization, 'status' | 'approvedAt'>;

export function organizationState({ status, approvedAt }: Stated): OrganizationState {
  return status === 'Rejected' && approvedAt !== null ? 'Withdrawn' : status;
}

const stateTone: Record<OrganizationState, BadgeTone> = {
  Pending: 'warning',
  Approved: 'success',
  Rejected: 'danger',
  Withdrawn: 'danger',
  Closed: 'neutral',
};

/** « En attente », « Validée », « Refusée », « Validation retirée », « Fermée ». */
export function stateBadge(organization: Stated): BadgeText {
  const state = organizationState(organization);
  return {
    label: state === 'Withdrawn' ? texts.withdrawnBadge : enumLabel('OrganizationStatus', state),
    tone: stateTone[state],
  };
}

/** What stands beside the state, never in its place (charter 4.5): a waiting change, a new sending. */
export function besideStateBadges(
  organization: Stated & Pick<AdminOrganization, 'changeRequested' | 'resubmittedAt'>,
): BadgeText[] {
  const badges: BadgeText[] = [];
  if (organization.changeRequested) badges.push({ label: texts.changeBadge, tone: 'warning' });
  if (organization.status === 'Pending' && organization.resubmittedAt !== null) {
    badges.push({
      // Approved once: it was sent again after a withdrawal, not after a refusal.
      label: organization.approvedAt ? texts.sentAgainAfterWithdrawalBadge : texts.sentAgainBadge,
      tone: 'info',
    });
  }
  return badges;
}

const requestTone: Record<OrganizationChangeRequestStatus, BadgeTone> = {
  Pending: 'warning',
  Accepted: 'success',
  Declined: 'danger',
  Withdrawn: 'neutral',
  Cancelled: 'neutral',
};

/** « En attente », « Acceptée », « Refusée », « Annulée ». */
export function requestBadge(status: OrganizationChangeRequestStatus): BadgeText {
  return {
    label: enumLabel('OrganizationChangeRequestStatus', status),
    tone: requestTone[status],
  };
}

// ---- Dates

/** « le 9 décembre »; a date the API does not know is said to be unknown, never replaced (V2 §4.14). */
const onDate = (at: string | null) =>
  at === null ? texts.since.unknown : format(texts.since.date, { date: formatDate(at) });

/** « le 3 octobre 2026 »: always with the year, for the approval. */
const onFullDate = (at: string | null) =>
  at === null
    ? texts.since.unknown
    : format(texts.since.date, { date: formatFieldDate(new Date(at)) });

/**
 * The last thing that happened to an organisation, on its row of « Toutes », « Validées » and
 * « Refusées »: how long ago for a sending (« Renvoyée hier à 19:05 »), the day for a decision
 * (« Refusée le 9 décembre »).
 */
export function lastEventText({ lastEvent: { kind, at } }: Pick<AdminOrganization, 'lastEvent'>) {
  const sending = kind === 'Submitted' || kind === 'Resubmitted' || kind === 'ChangeRequested';
  const when = sending && at !== null ? formatSince(at, { time: true }) : onDate(at);
  return format(texts.events[kind], { when });
}

/** When the organisation was sent, the last time: the last event may be a change request filed since. */
type Sent = Pick<AdminOrganization, 'createdAt' | 'resubmittedAt'>;
const sentAt = ({ createdAt, resubmittedAt }: Sent) => resubmittedAt ?? createdAt;
const sending = ({ resubmittedAt }: Sent) =>
  resubmittedAt === null ? texts.events.Submitted : texts.events.Resubmitted;

/** On a row of « À valider »: « Envoyée hier », for a new sending too (as drawn, A2). */
export const waitingSinceText = (organization: Sent) =>
  format(texts.events.Submitted, { when: formatSince(sentAt(organization)) });

/** Under who created it: « Envoyée lun. 21 déc. à 09:12 », « Renvoyée hier à 19:05 » (A4). */
export const sentMomentText = (organization: Sent) =>
  format(sending(organization), {
    when: formatShortWalkStart(sentAt(organization)).toLocaleLowerCase(LOCALE),
  });

/** Under who runs it (A7): the approval, or the sending when there never was one. */
export function ownerDateText(organization: AdminOrganizationDetail): string {
  return organizationState(organization) === 'Rejected'
    ? format(sending(organization), { when: onDate(sentAt(organization)) })
    : format(texts.approvedOn, { when: onFullDate(organization.lastApprovedAt) });
}

// ---- The page of one organisation

/**
 * The latest refusal or withdrawal, for the sand banner under the badges: of an organisation refused
 * or withdrawn, and of one sent again since. `null` when there is none.
 */
export function refusalBanner(
  organization: AdminOrganizationDetail,
): { title: string; message: string } | null {
  const { status, approvedAt, resubmittedAt, rejectedAt, rejectionReason } = organization;
  if (status !== 'Rejected' && !(status === 'Pending' && resubmittedAt !== null)) return null;
  const title = approvedAt === null ? texts.refusedTitle : texts.withdrawnTitle;
  return {
    title: format(title, { when: onDate(rejectedAt) }),
    // The reason is shown exactly as it was typed.
    message: rejectionReason ? format(texts.reason, { reason: rejectionReason }) : texts.noReason,
  };
}

/** « Aucune photo, aucune adresse, aucun contact. », or `null` when the page lacks nothing. */
export function missingFromPage(organization: AdminOrganizationDetail): string | null {
  const { photos, description, city, addressLabel, latitude, longitude } = organization;
  const { phone, website, publicEmail } = organization;
  const filled = (value: string | null) => Boolean(value?.trim());
  const point = latitude !== null && longitude !== null;
  const missing = [
    photos.length === 0 && texts.missing.photo,
    !filled(description) && texts.missing.description,
    !filled(city) && texts.missing.city,
    !point && (filled(addressLabel) ? texts.missing.point : texts.missing.address),
    ![phone, website, publicEmail].some(filled) && texts.missing.contact,
  ].filter((item) => item !== false);
  if (missing.length === 0) return null;
  const sentence = `${missing.join(', ')}.`;
  return sentence.charAt(0).toLocaleUpperCase(LOCALE) + sentence.slice(1);
}

/** The name and the kind that the administrator read when they pressed « Valider ». */
export interface ReadValues {
  name: string;
  kind: OrganizationKind;
}

const isChangedSinceReview = (error: unknown) =>
  error instanceof ApiError && error.code === 'organization.changed_since_review';

/**
 * Why « Valider » was refused. When what was read is no longer current, it names what changed, as soon
 * as the page shows the new values; until then the message of the API says « le nom ou le type ».
 */
export function refusedApprovalText(error: unknown, read: ReadValues, current: ReadValues): string {
  if (isChangedSinceReview(error)) {
    const name = read.name !== current.name;
    const kind = read.kind !== current.kind;
    if (name || kind) return texts.changedMeanwhile[name && kind ? 'both' : name ? 'name' : 'kind'];
  }
  return errorMessage(error);
}

// ---- Change requests

type Change = Pick<
  OrganizationChangeRequest,
  'previousName' | 'previousKind' | 'requestedName' | 'requestedKind'
>;

/** What a request asks to change: it picks the sentences about it. */
export function askedChange(request: Change): 'name' | 'kind' | 'both' {
  if (request.requestedKind === request.previousKind) return 'name';
  return request.requestedName === request.previousName ? 'kind' : 'both';
}

const kindLabel = (kind: OrganizationKind) => enumLabel('OrganizationKind', kind);

/** What is asked, one line each: « Nouveau nom : … », « Nouveau type : … ». */
export function askedLines(request: Change): string[] {
  const change = askedChange(request);
  const { waitingName, waitingKind } = t.organization.change;
  return [
    ...(change === 'kind' ? [] : [format(waitingName, { name: request.requestedName })]),
    ...(change === 'name' ? [] : [format(waitingKind, { kind: kindLabel(request.requestedKind) })]),
  ];
}

/**
 * « Ce qui change » (charter 4.24): today's value at the left of the requested one, which is on sand
 * while it waits for an answer; a value that does not change takes the whole line and says so. Once
 * accepted, the requested values are today's: the ones at the left are the former ones.
 */
export function changeFacts(request: AdminChangeRequest): Fact[] {
  const change = askedChange(request);
  const accepted = request.status === 'Accepted';
  const highlighted = request.status === 'Pending';
  const { previousName, previousKind, organization } = request;
  const name = accepted ? previousName : organization.name;
  const kind = kindLabel(accepted ? previousKind : organization.kind);
  return [
    ...(change === 'kind'
      ? [{ label: texts.sameName, value: name, wide: true }]
      : [
          { label: accepted ? texts.formerName : texts.currentName, value: name },
          { label: texts.requestedName, value: request.requestedName, highlighted },
        ]),
    ...(change === 'name'
      ? [{ label: texts.sameKind, value: kind, wide: true }]
      : [
          { label: accepted ? texts.formerKind : texts.currentKind, value: kind },
          { label: texts.requestedKind, value: kindLabel(request.requestedKind), highlighted },
        ]),
  ];
}

/** Only what is asked, for the screen that refuses it (A6). */
export function requestedFacts(request: Change): Fact[] {
  const change = askedChange(request);
  return [
    ...(change === 'kind' ? [] : [{ label: texts.requestedName, value: request.requestedName }]),
    ...(change === 'name'
      ? []
      : [{ label: texts.requestedKind, value: kindLabel(request.requestedKind) }]),
  ];
}

/** An earlier request on its row: what was asked, when, and what it replaced once accepted. */
export function earlierRequestTexts(request: OrganizationChangeRequest) {
  const change = askedChange(request);
  const kind = kindLabel(request.requestedKind);
  return {
    asked: {
      name: request.requestedName,
      kind,
      both: `${request.requestedName} · ${kind}`,
    }[change],
    when: format(
      request.status === 'Accepted' ? texts.earlierAccepted[change] : texts.earlier[change],
      {
        date: formatFieldDate(new Date(request.createdAt)),
        name: request.previousName,
        kind: kindLabel(request.previousKind),
      },
    ),
    reason: request.decisionReason
      ? format(texts.reason, { reason: request.decisionReason })
      : null,
  };
}

/**
 * Why a request has no button any more, or `null`: while it waits, and when the reader answered it,
 * whose badge says enough. `sawItWait`: it was waiting on this very screen, so what ended it has just
 * happened.
 */
export function notWaitingText(
  request: AdminChangeRequest,
  { me, sawItWait }: { me: string | undefined; sawItWait: boolean },
): string | null {
  const { status, decidedBy } = request;
  if (status === 'Pending') return null;
  if (status === 'Withdrawn' && sawItWait) return texts.notWaiting.justWithdrawn;
  const answered = status === 'Accepted' || status === 'Declined';
  return answered && decidedBy !== null && decidedBy.id === me ? null : texts.notWaiting[status];
}

/** Why « Accepter » was refused. */
export function refusedAcceptanceText(error: unknown): string {
  return isChangedSinceReview(error) ? texts.changeOutdated : errorMessage(error);
}

// ---- The reason of a decision

const reasonLimits = { min: REMOVAL_REASON_MIN, max: REMOVAL_REASON_MAX };

export const DECISION_REASON_MAX = REMOVAL_REASON_MAX;
export const decisionReasonHint = format(texts.reasonHint, reasonLimits);
export const withdrawalReasonHint = format(texts.withdrawReasonHint, reasonLimits);

/** The error to show under the reason, or `undefined` when it is acceptable (3 to 500, V2 §4.14). */
export function validateDecisionReason(reason: string): string | undefined {
  const length = reason.trim().length;
  return length < reasonLimits.min || length > reasonLimits.max
    ? format(texts.reasonLength, reasonLimits)
    : undefined;
}
