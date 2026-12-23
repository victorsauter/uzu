import { useState } from 'react';

import { useGuardedRouter } from '@/lib/navigation';
import { useOrganizationSearch } from '@/api/organizations';
import { ListScreen, OrganizationCard, SkeletonList, TextField } from '@/components';
import { limits } from '@/lib/forms';
import { useDebouncedValue, usePullToRefresh } from '@/lib/hooks';
import { t } from '@/strings';

/**
 * Search for approved organisations by name or city (`GET /organizations?query`), on the list
 * template (charter 5.3): the search field where the filters go, the cards 12 apart, each one the
 * whole target. The title is the navigation bar's.
 */
export default function FindOrganizationScreen() {
  const router = useGuardedRouter();
  const [text, setText] = useState('');
  const query = useDebouncedValue(text.trim(), 400);
  const results = useOrganizationSearch(query);
  const pull = usePullToRefresh(() => results.refetch());

  const status = results.isPending
    ? 'loading'
    : results.isError
      ? 'error'
      : results.data.length === 0
        ? 'empty'
        : 'ready';

  return (
    <ListScreen
      edges={['left', 'right', 'bottom']}
      filters={
        <TextField
          label={t.organization.searchLabel}
          value={text}
          onChangeText={setText}
          hint={t.organization.searchHint}
          autoCapitalize="none"
          autoCorrect={false}
          returnKeyType="search"
          maxLength={limits.organizationSearch}
        />
      }
      testID="organizations"
      {...pull}
      status={status}
      loading={<SkeletonList shape="card" count={3} testID="organizations-skeleton" />}
      error={{ error: results.error, onRetry: () => results.refetch() }}
      empty={{
        title: t.organization.searchEmptyTitle,
        message: t.organization.searchEmptyMessage,
      }}
    >
      {(results.data ?? []).map((organization) => (
        <OrganizationCard
          key={organization.id}
          organization={organization}
          onPress={() =>
            router.push({ pathname: '/organizations/[id]', params: { id: organization.id } })
          }
        />
      ))}
    </ListScreen>
  );
}
