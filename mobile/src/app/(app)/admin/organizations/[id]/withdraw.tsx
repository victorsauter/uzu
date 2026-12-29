import { useLocalSearchParams } from 'expo-router';

import { useAdminOrganization } from '@/api/adminOrganizations';
import { useRefusedAtOpening } from '@/api/refusals';
import type { AdminOrganizationDetail } from '@/api/types';
import { AdminGate, BulletList, Card, DecisionForm, FormScreen, SectionHeader } from '@/components';
import { withdrawalReasonHint } from '@/lib/adminOrganizations';
import { confirmDestructive } from '@/lib/confirm';
import { useGuardedRouter } from '@/lib/navigation';
import { useRejection } from '@/lib/useRejection';
import { format, t } from '@/strings';

/**
 * « Retirer la validation » (V2 §4.14, mock-up A7): every effect, the reason, then a system
 * confirmation, because it also acts on the page, the registrations and the weekly walks.
 */
export default function WithdrawApprovalScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return (
    <AdminGate>
      <WithdrawApproval id={id ?? ''} />
    </AdminGate>
  );
}

function WithdrawApproval({ id }: { id: string }) {
  const router = useGuardedRouter();
  const organization = useAdminOrganization(id);
  const refused = useRefusedAtOpening(organization);
  const header = { title: t.adminOrganizations.withdraw, onCancel: () => router.back() };

  if (organization.isPending) return <FormScreen {...header} status="loading" />;
  // Only when there is nothing to withdraw (ADR 0079): once open, the form keeps the reason typed.
  if (organization.isLoadingError || refused) {
    return (
      <FormScreen
        {...header}
        status="error"
        error={{
          error: organization.error,
          notFoundTitle: t.organization.notFoundTitle,
          onRetry: () => organization.refetch(),
        }}
      />
    );
  }
  return <WithdrawForm organization={organization.data} page={organization} {...header} />;
}

function WithdrawForm({
  organization,
  page,
  title,
  onCancel,
}: {
  organization: AdminOrganizationDetail;
  page: ReturnType<typeof useAdminOrganization>;
  title: string;
  onCancel: () => void;
}) {
  const texts = t.adminOrganizations;
  // Withdrawn by someone else and sent again meanwhile, the same call would refuse the new sending.
  const rejection = useRejection(page, organization, 'Approved', texts.notToWithdraw);
  return (
    <DecisionForm
      title={title}
      onCancel={onCancel}
      placeholder={texts.withdrawPlaceholder}
      hint={withdrawalReasonHint}
      lines={3}
      submit={{ label: texts.withdraw, variant: 'dangerSoft' }}
      {...rejection}
      confirm={(send) =>
        confirmDestructive({
          title: texts.withdrawConfirmTitle,
          message: format(texts.withdrawConfirmMessage, { name: organization.name }),
          confirmLabel: texts.withdrawConfirm,
          onConfirm: send,
        })
      }
    >
      <SectionHeader first title={texts.withdrawEffectsTitle} />
      <Card>
        <BulletList items={texts.withdrawEffects} />
      </Card>
    </DecisionForm>
  );
}
