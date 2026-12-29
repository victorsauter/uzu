import { useLocalSearchParams } from 'expo-router';
import { useRef, useState } from 'react';

import { useGuardedRouter } from '@/lib/navigation';
import { ApiError } from '@/api/errors';
import {
  hasLockedNameAndKind,
  useOrganization,
  useUpdateOrganization,
  waitingChangeRequest,
} from '@/api/organizations';
import { useRefusedAtOpening } from '@/api/refusals';
import type { OrganizationDetail } from '@/api/types';
import { FormScreen, OrganizationForm } from '@/components';
import {
  organizationFormValues,
  toUpdateOrganizationRequest,
  type SavedNameAndKind,
} from '@/lib/forms';
import { useFocusedRouter } from '@/lib/hooks';
import { t } from '@/strings';

/**
 * The owner edits the showcase page: name, kind, description, city, point, contacts and photos. Once
 * the organisation was approved, the name and the kind are shown and change through a request, which
 * opens over the form (V2 §4.14): the two are independent.
 */
export default function EditOrganizationScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useGuardedRouter();
  const organization = useOrganization(id);
  const refused = useRefusedAtOpening(organization);

  if (organization.isPending) {
    return (
      <FormScreen
        title={t.organization.editTitle}
        onCancel={() => router.back()}
        status="loading"
      />
    );
  }
  // Only when there is nothing to edit (never read, or gone when the form opens): a page read again
  // under the form (a refused save does it) may fail, and what was typed stays.
  if (organization.isLoadingError || refused) {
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
  // The name and kind the form was opened with, kept while the page is read again under it. One that
  // was sent since is unknown (null): an attempt that got no answer may have been saved.
  const saved = useRef<SavedNameAndKind>({ name: organization.name, kind: organization.kind });

  // Nothing unlocks them (ADR 0078): an approval withdrawn while the form is open does not either.
  // A page saved without `approvedAt` does not say that an approval was withdrawn before: the refusal
  // of a save does.
  const [locked, setLocked] = useState(false);
  const lockedNow = locked || hasLockedNameAndKind(organization);
  if (lockedNow && !locked) setLocked(true);

  return (
    <OrganizationForm
      title={t.organization.editTitle}
      onCancel={() => router.back()}
      initial={organizationFormValues(organization)}
      page={{ id: organization.id, photos: organization.photos }}
      locked={
        lockedNow
          ? {
              name: organization.name,
              kind: organization.kind,
              approved: organization.status === 'Approved',
              waiting: waitingChangeRequest(organization) !== null,
              onAsk: () =>
                router.push({
                  pathname: '/organizations/[id]/change-request',
                  params: { id: organization.id },
                }),
            }
          : undefined
      }
      submitLabel={t.common.save}
      onSubmit={async (values) => {
        const before = saved.current;
        // Locked, they are never sent: `values` holds what the page has.
        const body = toUpdateOrganizationRequest(values, lockedNow ? values : before);
        saved.current = {
          name: body.name === undefined ? before.name : null,
          kind: body.kind === undefined ? before.kind : null,
        };
        try {
          await update.mutateAsync(body);
        } catch (error) {
          // The API refused it, so nothing of it was saved.
          if (error instanceof ApiError && error.isClientError) saved.current = before;
          // Approved once: they change through a request only, and the message names its button.
          if (error instanceof ApiError && error.code === 'organization.review_required') {
            setLocked(true);
          }
          throw error;
        }
        leave.back();
      }}
    />
  );
}
