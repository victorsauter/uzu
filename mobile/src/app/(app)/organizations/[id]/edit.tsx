import { useLocalSearchParams } from 'expo-router';

import { useGuardedRouter } from '@/lib/navigation';
import { useOrganization, useUpdateOrganization } from '@/api/organizations';
import { FormScreen, OrganizationForm } from '@/components';
import { organizationFormValues, toUpdateOrganizationRequest } from '@/lib/forms';
import { useFocusedRouter } from '@/lib/hooks';
import { t } from '@/strings';

/** The owner edits the showcase page: name, kind, description, city, point, contacts and photos. */
export default function EditOrganizationScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useGuardedRouter();
  // For what follows the save: the person may have left the form in the meantime.
  const leave = useFocusedRouter();
  const organization = useOrganization(id);
  const update = useUpdateOrganization(id);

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
  return (
    <OrganizationForm
      title={t.organization.editTitle}
      onCancel={() => router.back()}
      initial={organizationFormValues(organization.data)}
      page={{ id, photos: organization.data.photos }}
      submitLabel={t.common.save}
      onSubmit={async (values) => {
        await update.mutateAsync(toUpdateOrganizationRequest(values));
        leave.back();
      }}
    />
  );
}
