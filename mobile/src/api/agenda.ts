import { startsWithin24Hours } from '@/lib/agendaSoon';
import { useRefetchOnFocusIfStale } from '@/lib/hooks';

import { useMyCares } from './care';
import { useMyWalks } from './walks';

function useFreshOnFocus(query: {
  refetch: () => unknown;
  dataUpdatedAt: number;
  isFetching: boolean;
}) {
  useRefetchOnFocusIfStale({
    refetch: query.refetch,
    dataUpdatedAt: query.dataUpdatedAt,
    enabled: true,
    busy: query.isFetching,
  });
}

/**
 * Whether a walk or a care of mine starts within the next 24 hours: the dot of the Agenda button.
 * It reads the same four queries as the Agenda's « Tout » segment (same keys, same cache: no
 * second request when the Agenda is open), and refreshes them when a tab regains the focus after
 * a while.
 */
export function useOutingSoon(): boolean {
  const organized = useMyWalks('Organizer', 'Upcoming');
  const joined = useMyWalks('Participant', 'Upcoming');
  const ownerCares = useMyCares('Owner', 'Upcoming');
  const carerCares = useMyCares('Carer', 'Upcoming');
  useFreshOnFocus(organized);
  useFreshOnFocus(joined);
  useFreshOnFocus(ownerCares);
  useFreshOnFocus(carerCares);
  return startsWithin24Hours([
    ...(organized.data ?? []),
    ...(joined.data ?? []),
    ...(ownerCares.data ?? []),
    ...(carerCares.data ?? []),
  ]);
}
