import { Alert } from 'react-native';

import { useGuardedRouter } from '@/lib/navigation';
import { useAddOrganizationPhoto, useCreateOrganization } from '@/api/organizations';
import { OrganizationForm } from '@/components';
import { emptyOrganizationValues, toCreateOrganizationRequest } from '@/lib/forms';
import { useFocusedRouter } from '@/lib/hooks';
import { t } from '@/strings';

/** Ask for a new organisation: the Uzu team validates it before it becomes visible. */
export default function NewOrganizationScreen() {
  const router = useGuardedRouter();
  // For what follows the save: the person may have left the form in the meantime.
  const leave = useFocusedRouter();
  const create = useCreateOrganization();
  const attachPhoto = useAddOrganizationPhoto();

  return (
    <OrganizationForm
      title={t.organization.createTitle}
      onCancel={() => router.back()}
      initial={emptyOrganizationValues}
      explanation={t.organization.createExplanation}
      submitLabel={t.organization.createSubmit}
      onSubmit={async (values, photoIds) => {
        const organization = await create.mutateAsync(toCreateOrganizationRequest(values));
        // The photos wait for the page: one after the other, in the chosen order. A failure does
        // not undo the page (it exists now): the owner is told, and adds them when editing.
        let failed = false;
        for (const photoId of photoIds) {
          try {
            await attachPhoto.mutateAsync({ organizationId: organization.id, photoId });
          } catch {
            failed = true;
          }
        }
        leave.replace({ pathname: '/organizations/[id]', params: { id: organization.id } });
        if (failed) Alert.alert(t.organization.photosAttachFailed);
      }}
    />
  );
}
