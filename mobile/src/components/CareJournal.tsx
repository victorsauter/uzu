import { View } from 'react-native';

import { useCareJournal } from '@/api/care';
import { flattenPages } from '@/api/friends';
import type { Care } from '@/api/types';
import { dogNames } from '@/lib/care';
import { useGuardedRouter } from '@/lib/navigation';
import { format, t } from '@/strings';
import { useTheme } from '@/theme';

import { Button } from './Button';
import { firstName } from './SocialProof';
import { SouvenirCard } from './SouvenirCard';
import { Text } from './Text';

/** Entries shown on the care screen before « Voir tout le carnet ». */
export const JOURNAL_PREVIEW = 3;

export interface CareJournalProps {
  care: Care;
  /** The carer and the owners of the care's dogs add entries (never on a cancelled care). */
  canAdd: boolean;
  /** I am the carer: the empty journal invites me to give news, otherwise it says none came yet. */
  iAmCarer: boolean;
  /** The care screen shows the latest entries and a link to the whole journal. */
  preview?: boolean;
}

/**
 * « Carnet de garde »: the souvenirs of the care, newest first, as the news the carer gives to the
 * owner (they are visible to the carer and the humans of the dogs whatever their audience).
 * « Ajouter une nouvelle » opens the souvenir composer with the care and its dogs preselected.
 */
export function CareJournal({ care, canAdd, iAmCarer, preview = false }: CareJournalProps) {
  const { spacing } = useTheme();
  const router = useGuardedRouter();
  const journal = useCareJournal(care.id);
  const items = flattenPages(journal.data);
  const shown = preview ? items.slice(0, JOURNAL_PREVIEW) : items;
  const hasMore = preview ? items.length > JOURNAL_PREVIEW || journal.hasNextPage : false;

  const emptyMessage = iAmCarer
    ? format(t.careJournal.emptyCarer, { dogs: dogNames(care.dogs) })
    : care.carer
      ? format(t.careJournal.emptyOwner, { name: firstName(care.carer.displayName) })
      : t.careJournal.emptyOwnerNoName;

  return (
    <View style={{ gap: spacing.md }}>
      <Text variant="heading">{t.careJournal.title}</Text>
      {canAdd ? (
        <Button
          label={t.careJournal.add}
          accessibilityLabel={t.careJournal.addA11y}
          variant="secondary"
          onPress={() => router.push({ pathname: '/souvenirs/new', params: { careId: care.id } })}
        />
      ) : null}
      {shown.length > 0 ? (
        <>
          {shown.map((souvenir) => (
            <SouvenirCard
              key={souvenir.id}
              souvenir={souvenir}
              onOpen={() =>
                router.push({ pathname: '/souvenirs/[id]', params: { id: souvenir.id } })
              }
            />
          ))}
          {hasMore ? (
            <Button
              label={t.careJournal.seeAll}
              variant="secondary"
              onPress={() =>
                router.push({ pathname: '/cares/[id]/journal', params: { id: care.id } })
              }
            />
          ) : null}
          {!preview && journal.hasNextPage ? (
            <Button
              label={t.careJournal.loadMore}
              variant="secondary"
              loading={journal.isFetchingNextPage}
              onPress={() => journal.fetchNextPage()}
            />
          ) : null}
        </>
      ) : journal.isPending ? (
        <Text color="textMuted">{t.common.loading}</Text>
      ) : journal.isError ? (
        <View style={{ gap: spacing.sm }}>
          <Text color="danger" accessibilityLiveRegion="polite">
            {t.careJournal.loadFailed}
          </Text>
          <Button label={t.common.retry} variant="secondary" onPress={() => journal.refetch()} />
        </View>
      ) : (
        <Text color="textMuted">{emptyMessage}</Text>
      )}
    </View>
  );
}
