import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { useSession } from '@/auth';

import { api, unwrap } from './client';
import type { ReportStatus } from './enums';
import { useMe } from './profile';
import type { AdminReport } from './types';

/** Longest list the API gives (`limit`, 1 to 100): there is no cursor, so this is all one status shows. */
export const REPORTS_LIMIT = 100;

export const adminKeys = {
  all: ['admin'] as const,
  list: (status: ReportStatus) => ['admin', 'reports', 'list', status] as const,
  lists: ['admin', 'reports', 'list'] as const,
  report: (id: string) => ['admin', 'reports', 'detail', id] as const,
};

/**
 * True when the signed-in account is an administrator (`MeResponse.isAdmin`, ADR 0020). The fresh
 * `GET /me` wins over the user kept in the session: an account can lose the role between two
 * launches. Screens of the moderation area show nothing and ask nothing when it is false.
 */
export function useIsAdmin(): boolean {
  const { user } = useSession();
  const me = useMe();
  return (me.data ?? user)?.isAdmin === true;
}

/**
 * The reports in one status, oldest first (`GET /admin/reports`). `retry` is off: a 403
 * (`admin.forbidden`) will not change by asking again.
 */
export function useAdminReports(status: ReportStatus, enabled = true) {
  return useQuery({
    queryKey: adminKeys.list(status),
    queryFn: () =>
      unwrap(
        api.GET('/api/v1/admin/reports', { params: { query: { status, limit: REPORTS_LIMIT } } }),
      ),
    enabled,
    retry: false,
  });
}

/** One report with the copy of its content and the content's current state. */
export function useAdminReport(id: string) {
  return useQuery({
    queryKey: adminKeys.report(id),
    queryFn: () => unwrap(api.GET('/api/v1/admin/reports/{id}', { params: { path: { id } } })),
    retry: false,
  });
}

/**
 * After a write on a report: the report that came back replaces the cached one, and every list
 * (they are grouped by status, which may have changed) is read again, without waiting for it.
 */
function useReportSaved() {
  const queryClient = useQueryClient();
  return (report: AdminReport) => {
    queryClient.setQueryData(adminKeys.report(report.id), report);
    void queryClient.invalidateQueries({ queryKey: adminKeys.lists });
  };
}

/** Changes the status of a report (`PATCH /admin/reports/{id}`): open, reviewed or closed. */
export function useUpdateReportStatus(id: string) {
  const saved = useReportSaved();
  return useMutation({
    mutationFn: (status: ReportStatus) =>
      unwrap(
        api.PATCH('/api/v1/admin/reports/{id}', { params: { path: { id } }, body: { status } }),
      ),
    meta: { invalidates: [adminKeys.all] },
    onSuccess: saved,
  });
}

/**
 * Removes the reported content (reason of 3 to 500 characters). Its author is told the reason,
 * never who reported; removing twice changes nothing.
 */
export function useRemoveReportContent(id: string) {
  const saved = useReportSaved();
  return useMutation({
    mutationFn: (reason: string) =>
      unwrap(
        api.POST('/api/v1/admin/reports/{id}/remove-content', {
          params: { path: { id } },
          body: { reason },
        }),
      ),
    meta: { invalidates: [adminKeys.all] },
    onSuccess: saved,
  });
}

/** Puts removed content back, while its files still exist (409 `report.content_purged` after). */
export function useRestoreReportContent(id: string) {
  const saved = useReportSaved();
  return useMutation({
    mutationFn: () =>
      unwrap(api.POST('/api/v1/admin/reports/{id}/restore-content', { params: { path: { id } } })),
    meta: { invalidates: [adminKeys.all] },
    onSuccess: saved,
  });
}

/** Suspends (`suspend: true`) or reinstates an account; answers with the status it now has. */
export function useSetUserSuspended() {
  return useMutation({
    mutationFn: ({ userId, suspend }: { userId: string; suspend: boolean }) =>
      unwrap(
        api.POST(
          suspend ? '/api/v1/admin/users/{id}/suspend' : '/api/v1/admin/users/{id}/unsuspend',
          { params: { path: { id: userId } } },
        ),
      ),
    meta: { invalidates: [adminKeys.all] },
  });
}
