import {
  declinedChangeRequest,
  hasLockedNameAndKind,
  waitingChangeRequest,
} from '@/api/organizations';
import type { OrganizationChangeRequest, OrganizationDetail } from '@/api/types';
import { formatSentAt } from '@/lib/dates';
import { enumLabel, format, t } from '@/strings';

/** What a request asks to change: it picks the sentences about it. */
export function askedChange(request: OrganizationChangeRequest): 'name' | 'kind' | 'both' {
  if (request.requestedKind === request.previousKind) return 'name';
  return request.requestedName === request.previousName ? 'kind' : 'both';
}

/** The banner under the name of an organisation: what is going on, why, and what can be done. */
export interface OrganizationSituation {
  tone: 'warning' | 'danger';
  title?: string;
  message: string | string[];
  /** What its button does, for the owner only. */
  action?: 'cancelChange' | 'askAnotherChange' | 'resubmit';
}

/** What was asked, one line for each value that would change. */
function askedLines(request: OrganizationChangeRequest, texts: { name: string; kind: string }) {
  const change = askedChange(request);
  return [
    ...(change === 'kind' ? [] : [format(texts.name, { name: request.requestedName })]),
    ...(change === 'name'
      ? []
      : [format(texts.kind, { kind: enumLabel('OrganizationKind', request.requestedKind) })]),
  ].join('\n');
}

/** The change that waits (O3) or was refused (O4): its title and its paragraphs. */
function changeTexts(waiting: OrganizationChangeRequest | null, declined: typeof waiting) {
  const { change, answer } = t.organization;
  if (waiting) {
    return {
      title: change.waitingTitle,
      paragraphs: [
        askedLines(waiting, { name: change.waitingName, kind: change.waitingKind }),
        format(change.sent[askedChange(waiting)], { when: formatSentAt(waiting.createdAt) }),
      ],
    };
  }
  if (declined) {
    const reason = declined.decisionReason;
    return {
      title: answer.declinedTitle,
      paragraphs: [
        askedLines(declined, { name: answer.declinedName, kind: answer.declinedKind }),
        ...(reason ? [format(answer.reason, { reason })] : []),
      ],
    };
  }
  return null;
}

/** The state of an organisation that is not approved today (O5). */
function stateOf(page: OrganizationDetail, owner: boolean): OrganizationSituation {
  const { answer, statusBanner } = t.organization;
  if (page.status === 'Rejected') {
    // `approvedAt` tells a withdrawn approval from a refusal.
    const withdrawn = hasLockedNameAndKind(page);
    const title = withdrawn ? answer.withdrawnTitle : answer.refusedTitle;
    if (!owner) {
      return {
        tone: 'danger',
        title,
        message: [withdrawn ? answer.withdrawnForMembers : answer.refusedForMembers],
      };
    }
    // Absent from a page saved by an earlier version, which does not know whether there is a reason.
    const reason = page.rejectionReason as string | null | undefined;
    return {
      tone: 'danger',
      title,
      message: [
        ...(reason === undefined
          ? []
          : [reason ? format(answer.reason, { reason }) : answer.noReason]),
        answer.fix,
        ...(withdrawn ? [answer.withdrawnEffects] : []),
      ],
      action: 'resubmit',
    };
  }
  if (page.status === 'Pending' && page.resubmittedAt) {
    return {
      tone: 'warning',
      title: answer.sentAgainTitle,
      message: [owner ? answer.sentAgain : answer.sentAgainForMembers],
    };
  }
  return page.status === 'Pending'
    ? { tone: 'warning', message: statusBanner.Pending }
    : { tone: 'danger', message: statusBanner.Closed };
}

/**
 * The one banner that explains the situation of an organisation (charter 6.8, mock-ups O3 to O5),
 * or `null` when there is nothing to explain. The state of the organisation comes first: a change
 * that waits, or was refused, while it is not approved is the last paragraph of the same banner.
 *
 * The API already gives the reasons and the requests to the right people only; `owner` and `staff`
 * also cover a page saved before my role changed.
 */
export function organizationSituation(
  page: OrganizationDetail,
  { owner, staff }: { owner: boolean; staff: boolean },
): OrganizationSituation | null {
  const waiting = staff ? waitingChangeRequest(page) : null;
  const change = changeTexts(waiting, owner ? declinedChangeRequest(page) : null);

  if (page.status === 'Approved') {
    if (!change) return null;
    const action = waiting ? 'cancelChange' : 'askAnotherChange';
    return {
      tone: waiting ? 'warning' : 'danger',
      title: change.title,
      message: change.paragraphs,
      action: owner ? action : undefined,
    };
  }

  const state = stateOf(page, owner);
  if (!change || page.status === 'Closed') return state;
  const second = [change.title, ...change.paragraphs].join('\n');
  return { ...state, message: [state.message, second].flat() };
}
