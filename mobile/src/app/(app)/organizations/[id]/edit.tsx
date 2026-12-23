import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';

import { useGuardedRouter } from '@/lib/navigation';
import { useOrganization, useUpdateOrganization } from '@/api/organizations';
import type { OrganizationDetail } from '@/api/types';
import { FormScreen, OrganizationForm } from '@/components';
import { organizationFormValues, toUpdateOrganizationRequest } from '@/lib/forms';
import { useFocusedRouter } from '@/lib/hooks';
import { t } from '@/strings';

/** The owner edits the showcase page: name, kind, description, city, point, contacts and photos. */
export default function EditOrganizationScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useGuardedRouter();
  const organization = useOrganization(id);

  if (organization.isPending) {
    return (
      <FormScreen
        title={t.organization.editTitle}
        onCancel={() => router.back()}
        status="loading"
      />
    );
  }
  if (organization.isError) {
    return (
      <FormScreen
        title={t.organization.editTitle}
        onCancel={() => router.back()}
        status="error"
        error={{
          error: organization.error,
          notFoundTitle: t.organization.notFoundTitle,
          onRetry: () => organization.refetch(),
        }}
      />
    );
  }
  return <EditOrganizationForm organization={organization.data} />;
}

function EditOrganizationForm({ organization }: { organization: OrganizationDetail }) {
  const router = useGuardedRouter();
  // For what follows the save: the person may have left the form in the meantime.
  const leave = useFocusedRouter();
  const update = useUpdateOrganization(organization.id);
  // Kept while the page is read again under the form: what the person changed is measured from here.
  const [opened] = useState(() => organizationFormValues(organization));

  return (
    <OrganizationForm
      title={t.organization.editTitle}
      onCancel={() => router.back()}
      initial={opened}
      page={{ id: organization.id, photos: organization.photos }}
      submitLabel={t.common.save}
      onSubmit={async (values) => {
        await update.mutateAsync(toUpdateOrganizationRequest(values, opened));
        leave.back();
      }}
    />
  );
}
