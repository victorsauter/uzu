import { useLocalSearchParams } from 'expo-router';

import { useRefusedAtOpening } from '@/api/refusals';
import { useUpdateWalk, useWalk } from '@/api/walks';
import { FormScreen, WalkForm } from '@/components';
import { walkTiming } from '@/lib/dates';
import { toUpdateWalkRequest, walkFormFrom } from '@/lib/forms';
import { useFocusedRouter } from '@/lib/hooks';
import { t } from '@/strings';

/** Edit a walk: organizer only, before it starts (spec §4.2). */
export default function EditWalkScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useFocusedRouter();
  const walk = useWalk(id);
  const updateWalk = useUpdateWalk(id);
  const refused = useRefusedAtOpening(walk);

  if (walk.isPending) {
    return <FormScreen title={t.walk.editTitle} onCancel={() => router.back()} status="loading" />;
  }
  // Only when there is nothing to edit (never read, or gone when the form opens): a walk read again
  // under the form (a refused save does it) may fail, and what was typed stays.
  if (walk.isLoadingError || refused) {
    return (
      <FormScreen
        title={t.walk.editTitle}
        onCancel={() => router.back()}
        status="error"
        error={{
          error: walk.error,
          notFoundTitle: t.walk.notFoundTitle,
          onRetry: () => walk.refetch(),
        }}
      />
    );
  }
  const editable = walk.data.status === 'Scheduled' && walkTiming(walk.data) === 'upcoming';
  if (!walk.data.isOrganizer || !editable) {
    return (
      <FormScreen
        title={t.walk.editTitle}
        onCancel={() => router.back()}
        status="error"
        error={{ message: walk.data.isOrganizer ? t.walk.notEditable : t.walk.notOrganizer }}
      />
    );
  }
  return (
    <WalkForm
      key={walk.data.id}
      title={t.walk.editTitle}
      onCancel={() => router.back()}
      initial={walkFormFrom(walk.data)}
      pinPlaced
      submitLabel={t.common.save}
      onSubmit={async (values) => {
        await updateWalk.mutateAsync(toUpdateWalkRequest(values));
        router.back();
      }}
    />
  );
}
