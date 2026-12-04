import { Stack, useLocalSearchParams } from 'expo-router';

import { useCare } from '@/api/care';
import { useMyDogs } from '@/api/dogs';
import { useSession } from '@/auth';
import { CareJournal, DetailScreen, ErrorState } from '@/components';
import { journalRights } from '@/lib/care';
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

  if (care.isPending) return <DetailScreen status="loading" />;
  if (care.isError) {
    return (
      <DetailScreen
        status="error"
        error={<ErrorState error={care.error} onRetry={() => care.refetch()} />}
      />
    );
  }
  const { canAdd, iAmCarer } = journalRights(care.data, user?.id, myDogs.data ?? []);
  return (
    <DetailScreen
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
