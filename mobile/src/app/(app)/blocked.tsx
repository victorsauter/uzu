import { useState } from 'react';

import { useGuardedRouter } from '@/lib/navigation';
import { useBlockedUsers, useUnblockUser } from '@/api/blocks';
import { errorMessage } from '@/api/errors';
import {
  Avatar,
  Banner,
  ListGroup,
  ListRow,
  ListScreen,
  SkeletonList,
  Text,
  TextLink,
} from '@/components';
import { usePullToRefresh } from '@/lib/hooks';
import { format, t } from '@/strings';

/** « Personnes bloquées »: the people I blocked, each with « Débloquer ». */
export default function BlockedUsersScreen() {
  const router = useGuardedRouter();
  const blocked = useBlockedUsers();
  const unblock = useUnblockUser();
  const pull = usePullToRefresh(() => blocked.refetch());
  const [error, setError] = useState<string | null>(null);

  const items = blocked.data ?? [];
  const status = blocked.isPending
    ? 'loading'
    : blocked.isError
      ? 'error'
      : items.length === 0
        ? 'empty'
        : 'ready';

  function unblockUser(id: string) {
    setError(null);
    unblock.mutate(id, { onError: (e) => setError(errorMessage(e)) });
  }

  return (
    <ListScreen
      edges={['left', 'right', 'bottom']}
      testID="blocked"
      scrollToTopOn={error}
      {...pull}
      status={status}
      loading={<SkeletonList shape="listItem" />}
      error={{ error: blocked.error, onRetry: () => blocked.refetch() }}
      empty={{ title: t.block.emptyTitle, message: t.block.emptyMessage }}
    >
      {error ? <Banner live message={error} /> : null}
      <Text color="textMuted">{t.block.listIntro}</Text>
      <ListGroup>
        {items.map((item) => {
          const unblockLabel = format(t.block.unblockA11y, { name: item.user.displayName });
          return (
            <ListRow
              key={item.user.id}
              title={item.user.displayName}
              avatar={<Avatar name={item.user.displayName} photo={item.user} />}
              chevron={false}
              trailing={
                <TextLink
                  label={t.block.unblock}
                  accessibilityLabel={unblockLabel}
                  accessibilityRole="button"
                  disabled={unblock.isPending && unblock.variables === item.user.id}
                  onPress={() => unblockUser(item.user.id)}
                />
              }
              // The row is one element: « Débloquer » is reached through its actions.
              accessibilityActions={[{ name: 'unblock', label: unblockLabel }]}
              onAccessibilityAction={() => unblockUser(item.user.id)}
              onPress={() => router.push({ pathname: '/users/[id]', params: { id: item.user.id } })}
            />
          );
        })}
      </ListGroup>
    </ListScreen>
  );
}
