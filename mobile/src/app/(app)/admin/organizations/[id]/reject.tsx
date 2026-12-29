import { useLocalSearchParams } from 'expo-router';

import { useAdminOrganization } from '@/api/adminOrganizations';
import { useRefusedAtOpening } from '@/api/refusals';
import type { AdminOrganizationDetail } from '@/api/types';
import { AdminGate, Banner, DecisionForm, FactGrid, FormScreen, SectionHeader } from '@/components';
import { useGuardedRouter } from '@/lib/navigation';
import { useRejection } from '@/lib/useRejection';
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
  return <RejectForm organization={organization.data} page={organization} {...header} />;
}

function RejectForm({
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
  // Validated by someone else meanwhile, the API would refuse the call: the form says so earlier.
  const rejection = useRejection(page, organization, 'Pending', texts.notToRefuse);
  return (
    <DecisionForm
      title={title}
      onCancel={onCancel}
      placeholder={texts.refusePlaceholder}
      submit={{ label: texts.sendRefusal }}
      {...rejection}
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
