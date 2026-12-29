import { useLocalSearchParams } from 'expo-router';

import { useAdminChangeRequest, useDeclineChangeRequest } from '@/api/adminOrganizations';
import { useRefusedAtOpening } from '@/api/refusals';
import type { AdminChangeRequestDetail } from '@/api/types';
import { AdminGate, Banner, DecisionForm, FactGrid, FormScreen, SectionHeader } from '@/components';
import { requestedFacts } from '@/lib/adminOrganizations';
import { useGuardedRouter } from '@/lib/navigation';
import { t } from '@/strings';

/** « Refuser le changement » (V2 §4.14, mock-up A6): writing the reason is the confirmation. */
export default function DeclineChangeRequestScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return (
    <AdminGate>
      <DeclineChangeRequest id={id ?? ''} />
    </AdminGate>
  );
}

function DeclineChangeRequest({ id }: { id: string }) {
  const router = useGuardedRouter();
  const request = useAdminChangeRequest(id);
  const refused = useRefusedAtOpening(request);
  const header = { title: t.adminOrganizations.declineTitle, onCancel: () => router.back() };

  if (request.isPending) return <FormScreen {...header} status="loading" />;
  // Only when there is nothing to refuse (ADR 0079): once open, the form keeps the reason typed.
  if (request.isLoadingError || refused) {
    return (
      <FormScreen
        {...header}
        status="error"
        error={{ error: request.error, onRetry: () => request.refetch() }}
      />
    );
  }
  return <DeclineForm request={request.data} {...header} />;
}

function DeclineForm({
  request,
  title,
  onCancel,
}: {
  request: AdminChangeRequestDetail;
  title: string;
  onCancel: () => void;
}) {
  const texts = t.adminOrganizations;
  const decline = useDeclineChangeRequest(request.id);
  // Not the refusal just sent, which the page already shows while this screen leaves.
  const mine = decline.isPending || decline.isSuccess;
  const blocked =
    !mine && request.status !== 'Pending' ? t.errors['organization_change.not_pending'] : undefined;
  return (
    <DecisionForm
      title={title}
      onCancel={onCancel}
      placeholder={texts.declinePlaceholder}
      submit={{ label: texts.sendRefusal }}
      blocked={blocked}
      onSend={decline.mutateAsync}
    >
      <Banner tone="info" message={texts.declineExplanation} />
      <SectionHeader title={texts.declinedSection} />
      <FactGrid facts={requestedFacts(request)} />
    </DecisionForm>
  );
}
