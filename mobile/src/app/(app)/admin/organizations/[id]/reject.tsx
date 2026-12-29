import { useLocalSearchParams } from 'expo-router';

import { useAdminOrganization, useRejectOrganization } from '@/api/adminOrganizations';
import { useRefusedAtOpening } from '@/api/refusals';
import type { AdminOrganizationDetail } from '@/api/types';
import { AdminGate, Banner, DecisionForm, FactGrid, FormScreen, SectionHeader } from '@/components';
import { useGuardedRouter } from '@/lib/navigation';
import { enumLabel, t } from '@/strings';

/** « Refuser l’organisation » (V2 §4.14, mock-up A6): writing the reason is the confirmation. */
export default function RejectOrganizationScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return (
    <AdminGate>
      <RejectOrganization id={id ?? ''} />
    </AdminGate>
  );
}

function RejectOrganization({ id }: { id: string }) {
  const router = useGuardedRouter();
  const organization = useAdminOrganization(id);
  const refused = useRefusedAtOpening(organization);
  const header = { title: t.adminOrganizations.refuseTitle, onCancel: () => router.back() };

  if (organization.isPending) return <FormScreen {...header} status="loading" />;
  // Only when there is nothing to refuse (ADR 0079): once open, the form keeps the reason typed.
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
    <RejectForm
      organization={organization.data}
      readAgain={() => organization.refetch({ throwOnError: true })}
      {...header}
    />
  );
}

function RejectForm({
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
  // Not the refusal just sent, which the page already shows while this screen leaves.
  const mine = reject.isPending || reject.isSuccess;
  // Validated by someone else meanwhile, the same call would withdraw that approval, unasked.
  const whyNot = (page?: AdminOrganizationDetail) =>
    page?.status === 'Pending' ? undefined : texts.notToRefuse;
  return (
    <DecisionForm
      title={title}
      onCancel={onCancel}
      placeholder={texts.refusePlaceholder}
      submit={{ label: texts.sendRefusal }}
      blocked={mine ? undefined : whyNot(organization)}
      checkFirst={async () => whyNot((await readAgain()).data)}
      onSend={reject.mutateAsync}
    >
      <Banner tone="info" message={texts.refuseExplanation} />
      <SectionHeader title={texts.refusedSection} />
      <FactGrid
        facts={[
          { label: texts.refusedName, value: organization.name },
          { label: texts.refusedKind, value: enumLabel('OrganizationKind', organization.kind) },
        ]}
      />
    </DecisionForm>
  );
}
