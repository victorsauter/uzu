import type { ReportStatus } from '@/api/enums';
import type { AdminReport } from '@/api/types';
import { enumLabel, format, plural, t } from '@/strings';

/**
 * Length of the reason an administrator writes, after trimming: sent to the author of a removed
 * content (spec V2 §4.3), or to the owner of an organisation (§4.14).
 */
export const ADMIN_REASON_MIN = 3;
export const ADMIN_REASON_MAX = 500;
export const adminReasonLimits = { min: ADMIN_REASON_MIN, max: ADMIN_REASON_MAX };

/** The error to show under the reason field, or `undefined` when it is acceptable. */
export function validateAdminReason(reason: string): string | undefined {
  const length = reason.trim().length;
  return length < ADMIN_REASON_MIN || length > ADMIN_REASON_MAX
    ? format(t.adminOrganizations.reasonLength, adminReasonLimits)
    : undefined;
}

/** Content that exists and is visible: the only content an administrator can still remove. */
export function canRemoveContent(report: AdminReport): boolean {
  const { content } = report;
  return content !== null && content.exists && content.removedAt === null;
}

/**
 * Content that was removed and whose files are still there. Once the files are erased (`purged`),
 * or the content was deleted, the API answers 409: the action is not offered.
 */
export function canRestoreContent(report: AdminReport): boolean {
  const { content } = report;
  return content !== null && content.exists && content.removedAt !== null && !content.purged;
}

/** True when closing this report may end the chance to restore: the files of removed content are erased once every report on it is closed. */
export const closingMayErase = (report: AdminReport): boolean => canRestoreContent(report);

/** What a report is about, in one line: « Message de Hugo », « Chien : Biscotte », « Balade : … ». */
export function reportSubject(report: AdminReport): string {
  if (report.contentKind) {
    const kind = enumLabel('ReportContentKind', report.contentKind);
    return report.targetUser
      ? format(t.admin.subjectContent, { kind, name: report.targetUser.displayName })
      : format(t.admin.subjectContentNoAuthor, { kind });
  }
  if (report.targetDog) return format(t.admin.subjectDog, { name: report.targetDog.name });
  if (report.walk) return format(t.admin.subjectWalk, { title: report.walk.title });
  if (report.targetUser) {
    return format(t.admin.subjectPerson, { name: report.targetUser.displayName });
  }
  return t.admin.subjectUnknown;
}

/** The statuses a report can move to from `status`, in the order they are offered. */
export function nextStatuses(status: ReportStatus): ReportStatus[] {
  return (['Reviewed', 'Closed', 'Open'] as const).filter((next) => next !== status);
}

/** « 3 signalements ouverts »; at the size of a full list there may be more (« 100 signalements ouverts ou plus »). */
export function openReportsSummary(count: number, limit: number): string {
  if (count === 0) return t.admin.entryNone;
  return count >= limit
    ? format(t.admin.entryOpenAtLeast, { count })
    : plural(t.admin.entryOpen, count);
}

/**
 * « 3 à valider · 2 changements demandés », under « Organisations » in the section « Administration »
 * of the Profile tab: the lengths of the two lists of « À traiter ». A list with nothing is left out;
 * one that came back full may hold more (« 100 à valider ou plus »).
 */
export function organizationsToHandleSummary(
  { toApprove, changes }: { toApprove: number; changes: number },
  limit: number,
): string {
  const parts = [
    toApprove >= limit
      ? format(t.admin.entryToApproveAtLeast, { count: toApprove })
      : toApprove > 0 && format(t.admin.entryToApprove, { count: toApprove }),
    changes >= limit
      ? format(t.admin.entryChangesAtLeast, { count: changes })
      : changes > 0 && plural(t.admin.entryChanges, changes),
  ].filter((part) => part !== false);
  return parts.length > 0 ? parts.join(' · ') : t.admin.entryNothingToHandle;
}
