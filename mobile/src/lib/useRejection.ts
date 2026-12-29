import type { UseQueryResult } from '@tanstack/react-query';

import { useRejectOrganization } from '@/api/adminOrganizations';
import type { RejectableOrganizationStatus } from '@/api/enums';
import { ApiError } from '@/api/errors';
import type { AdminOrganizationDetail } from '@/api/types';
import type { DecisionFormProps } from '@/components/DecisionForm';

const isDecidedMeanwhile = (error: unknown) =>
  error instanceof ApiError && error.code === 'organization.decided_meanwhile';

/**
 * « Refuser l’organisation » and « Retirer la validation » are one call, and each is for one status
 * (V2 §4.14): `expectedStatus`. Someone else may decide while the reason is written, and the same
 * call would then do the other thing. So the page is read again just before sending, and the API
 * compares the status once more, for a decision taken after that read. Either way `changed` says
 * why nothing can be sent.
 */
export function useRejection(
  page: Pick<UseQueryResult<AdminOrganizationDetail>, 'dataUpdatedAt' | 'refetch'>,
  organization: AdminOrganizationDetail,
  expectedStatus: RejectableOrganizationStatus,
  changed: string,
): Pick<DecisionFormProps, 'blocked' | 'checkFirst' | 'onSend' | 'refusalText'> {
  const reject = useRejectOrganization(organization.id, expectedStatus);
  const whyNot = (read?: AdminOrganizationDetail) =>
    read?.status === expectedStatus ? undefined : changed;
  const refusalText = (error: unknown) => (isDecidedMeanwhile(error) ? changed : undefined);
  // Not the decision just sent, which the page already shows while the form leaves.
  const mine = reject.isPending || reject.isSuccess;
  // Until the page is read again, it still shows the status that the API says is over.
  const notReadSince = page.dataUpdatedAt <= reject.submittedAt;
  return {
    blocked: mine
      ? undefined
      : (whyNot(organization) ?? (notReadSince ? refusalText(reject.error) : undefined)),
    checkFirst: async () => whyNot((await page.refetch({ throwOnError: true })).data),
    onSend: reject.mutateAsync,
    refusalText,
  };
}
