import { Stack, useLocalSearchParams } from 'expo-router';

import { useCare, useCareJournal } from '@/api/care';
import { useMyDogs } from '@/api/dogs';
import { useSession } from '@/auth';
import { CareJournal, DetailScreen, ErrorState, SkeletonList } from '@/components';
import { journalRights } from '@/lib/care';
import { usePullToRefresh } from '@/lib/hooks';
import { useGuardedRouter } from '@/lib/navigation';
import { t } from '@/strings';

/**
 * The whole care journal: the souvenirs linked to the care, newest first, more on demand. The care
 * screen shows the latest entries; this one is where they are all read, and where the carer or an
 * owner adds one: « Ajouter une nouvelle » is the one primary action, docked at the bottom. The
 * journal has no composer of its own (the news is a souvenir, written on its own screen), so the
 * docked bar is the action bar of the detail template, not a message dock.
 */
export default function CareJournalScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { user } = useSession();
  const router = useGuardedRouter();
  const care = useCare(id);
  const myDogs = useMyDogs();
  const journal = useCareJournal(id);
  const pull = usePullToRefresh(() =>
    Promise.all([care.refetch(), myDogs.refetch(), journal.refetch()]),
  );

  if (care.isPending) {
    return (
      <DetailScreen
        status="loading"
        loading={<SkeletonList shape="card" count={1} testID="care-journal-skeleton" />}
      />
    );
  }
  if (care.isError) {
    return (
      <DetailScreen
        status="error"
        error={
          <ErrorState
            error={care.error}
            notFoundTitle={t.care.notFoundTitle}
            onRetry={() => care.refetch()}
          />
        }
      />
    );
  }
  const { canAdd, iAmCarer } = journalRights(care.data, user?.id, myDogs.data ?? []);
  return (
    <DetailScreen
      testID="care-journal"
      {...pull}
      actionBar={
        canAdd
          ? {
              primary: {
                label: t.careJournal.add,
                accessibilityLabel: t.careJournal.addA11y,
                onPress: () =>
                  router.push({ pathname: '/souvenirs/new', params: { careId: care.data.id } }),
              },
            }
          : undefined
      }
    >
      <Stack.Screen options={{ title: t.careJournal.title }} />
      <CareJournal care={care.data} canAdd={canAdd} iAmCarer={iAmCarer} addDocked hideTitle />
    </DetailScreen>
  );
}
