import { Stack, useLocalSearchParams } from 'expo-router';

import { useCare } from '@/api/care';
import { useMyDogs } from '@/api/dogs';
import { useSession } from '@/auth';
import { CareJournal, ErrorState, LoadingState, Screen } from '@/components';
import { journalRights } from '@/lib/care';
import { t } from '@/strings';

/**
 * The whole care journal: the souvenirs linked to the care, newest first, more on demand. The care
 * screen shows the latest entries; this one is where they are all read, and where the carer or an
 * owner adds one (« Ajouter une nouvelle »).
 */
export default function CareJournalScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { user } = useSession();
  const care = useCare(id);
  const myDogs = useMyDogs();

  if (care.isPending) {
    return (
      <Screen scroll={false}>
        <LoadingState />
      </Screen>
    );
  }
  if (care.isError) {
    return (
      <Screen scroll={false}>
        <ErrorState error={care.error} onRetry={() => care.refetch()} />
      </Screen>
    );
  }
  const { canAdd, iAmCarer } = journalRights(care.data, user?.id, myDogs.data ?? []);
  return (
    <Screen edges={['left', 'right', 'bottom']}>
      <Stack.Screen options={{ title: t.careJournal.title }} />
      <CareJournal care={care.data} canAdd={canAdd} iAmCarer={iAmCarer} />
    </Screen>
  );
}
