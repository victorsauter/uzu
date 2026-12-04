import { View } from 'react-native';

import { useCareJournal } from '@/api/care';
import { flattenPages } from '@/api/friends';
import type { Care } from '@/api/types';
import { dogNames } from '@/lib/care';
import { useGuardedRouter } from '@/lib/navigation';
import { format, t } from '@/strings';
import { useTheme } from '@/theme';

import { Banner } from './Banner';
import { Button } from './Button';
import { EmptyState } from './EmptyState';
import { SectionHeader } from './SectionHeader';
import { SkeletonList } from './Skeleton';
import { firstName } from './SocialProof';
import { SouvenirCard } from './SouvenirCard';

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
  /**
   * The screen docks « Ajouter une nouvelle » itself (the whole journal does, as the one primary
   * action of its screen): the inline button is left out.
   */
  addDocked?: boolean;
  /** The section header is the screen's own (the whole journal has its title in the header). */
  hideTitle?: boolean;
}

/**
 * « Carnet de garde »: the souvenirs of the care, newest first, as the news the carer gives to the
 * owner (they are visible to the carer and the humans of the dogs whatever their audience).
 * « Ajouter une nouvelle » opens the souvenir composer with the care and its dogs preselected. The
 * entries are souvenir cards 12 apart (charter 5.3); « Voir tout le carnet » is the action of the
 * section header.
 */
export function CareJournal({
  care,
  canAdd,
  iAmCarer,
  preview = false,
  addDocked = false,
  hideTitle = false,
}: CareJournalProps) {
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
    <View>
      {hideTitle ? null : (
        <SectionHeader
          title={t.careJournal.title}
          action={
            hasMore && shown.length > 0
              ? {
                  label: t.careJournal.seeAll,
                  onPress: () =>
                    router.push({ pathname: '/cares/[id]/journal', params: { id: care.id } }),
                }
              : undefined
          }
        />
      )}
      <View style={{ gap: spacing.md }}>
        {canAdd && !addDocked ? (
          <Button
            label={t.careJournal.add}
            accessibilityLabel={t.careJournal.addA11y}
            variant="tonal"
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
            {!preview && journal.hasNextPage ? (
              <Button
                label={t.careJournal.loadMore}
                variant="tonal"
                loading={journal.isFetchingNextPage}
                onPress={() => journal.fetchNextPage()}
              />
            ) : null}
          </>
        ) : journal.isPending ? (
          <SkeletonList shape="card" count={1} testID="care-journal-skeleton" />
        ) : journal.isError ? (
          <Banner
            tone="danger"
            message={t.careJournal.loadFailed}
            action={{ label: t.common.retry, onPress: () => journal.refetch() }}
          />
        ) : (
          <EmptyState compact message={emptyMessage} />
        )}
      </View>
    </View>
  );
}
