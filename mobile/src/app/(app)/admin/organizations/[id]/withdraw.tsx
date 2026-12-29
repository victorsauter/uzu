import { useLocalSearchParams } from 'expo-router';

import { useAdminOrganization, useRejectOrganization } from '@/api/adminOrganizations';
import { useRefusedAtOpening } from '@/api/refusals';
import type { AdminOrganizationDetail } from '@/api/types';
import { AdminGate, BulletList, Card, DecisionForm, FormScreen, SectionHeader } from '@/components';
import { withdrawalReasonHint } from '@/lib/adminOrganizations';
import { confirmDestructive } from '@/lib/confirm';
import { useGuardedRouter } from '@/lib/navigation';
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
  return (
    <WithdrawForm
      organization={organization.data}
      readAgain={() => organization.refetch({ throwOnError: true })}
      {...header}
    />
  );
}

function WithdrawForm({
  organization,
  readAgain,
  title,
  onCancel,
}: {
  organization: AdminOrganizationDetail;
  readAgain: () => Promise<{ data?: AdminOrganizationDetail }>;
  title: string;
  onCancel: () => void;
}) {
  const texts = t.adminOrganizations;
  const reject = useRejectOrganization(organization.id);
  // Not the withdrawal just sent, which the page already shows while this screen leaves.
  const mine = reject.isPending || reject.isSuccess;
  // Withdrawn by someone else and sent again meanwhile, the same call would refuse the new sending.
  const whyNot = (page?: AdminOrganizationDetail) =>
    page?.status === 'Approved' ? undefined : texts.notToWithdraw;
  return (
    <DecisionForm
      title={title}
      onCancel={onCancel}
      placeholder={texts.withdrawPlaceholder}
      hint={withdrawalReasonHint}
      lines={3}
      submit={{ label: texts.withdraw, variant: 'dangerSoft' }}
      blocked={mine ? undefined : whyNot(organization)}
      checkFirst={async () => whyNot((await readAgain()).data)}
      confirm={(send) =>
        confirmDestructive({
          title: texts.withdrawConfirmTitle,
          message: format(texts.withdrawConfirmMessage, { name: organization.name }),
          confirmLabel: texts.withdrawConfirm,
          onConfirm: send,
        })
      }
      onSend={reject.mutateAsync}
    >
      <SectionHeader first title={texts.withdrawEffectsTitle} />
      <Card>
        <BulletList items={texts.withdrawEffects} />
      </Card>
    </DecisionForm>
  );
}
