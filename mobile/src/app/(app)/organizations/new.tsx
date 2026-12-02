import { Stack } from 'expo-router';
import { Alert } from 'react-native';

import { useGuardedRouter } from '@/lib/navigation';
import { useAddOrganizationPhoto, useCreateOrganization } from '@/api/organizations';
import { OrganizationForm, Screen } from '@/components';
import { emptyOrganizationValues, toCreateOrganizationRequest } from '@/lib/forms';
import { t } from '@/strings';

/** Ask for a new organisation: the Uzu team validates it before it becomes visible. */
export default function NewOrganizationScreen() {
  const router = useGuardedRouter();
  const create = useCreateOrganization();
  const attachPhoto = useAddOrganizationPhoto();

  return (
    <Screen edges={['left', 'right', 'bottom']}>
      <Stack.Screen options={{ title: t.organization.createTitle }} />
      <OrganizationForm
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
          router.replace({ pathname: '/organizations/[id]', params: { id: organization.id } });
          if (failed) Alert.alert(t.organization.photosAttachFailed);
        }}
      />
    </Screen>
  );
}
