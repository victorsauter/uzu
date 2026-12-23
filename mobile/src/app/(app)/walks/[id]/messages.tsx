import { Stack, useLocalSearchParams } from 'expo-router';
import { useMemo } from 'react';

import { isRefusedForGood } from '@/api/refusals';
import type { WalkDetail } from '@/api/types';
import { useWalk } from '@/api/walks';
import { EmptyState, ErrorState, MessageThread, Screen, SkeletonList } from '@/components';
import { canUseThread } from '@/lib/thread';
import { t } from '@/strings';

/** « Discussion de la balade »: messages by day, composer above the keyboard. */
export default function WalkThreadScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const walk = useWalk(id);

  if (walk.isPending) {
    return (
      <Screen scroll={false}>
        <SkeletonList shape="thread" count={3} gap={0} testID="thread-skeleton" />
      </Screen>
    );
  }
  // Read again under what is being written, it may fail: the page stays, unless it is gone or hidden.
  if (walk.isLoadingError || isRefusedForGood(walk)) {
    return (
      <Screen scroll={false}>
        <ErrorState
          error={walk.error}
          notFoundTitle={t.walk.notFoundTitle}
          onRetry={() => walk.refetch()}
        />
      </Screen>
    );
  }
  if (!canUseThread(walk.data)) {
    return (
      <Screen scroll={false}>
        <Stack.Screen options={{ title: t.thread.title }} />
        <EmptyState title={t.thread.title} message={t.thread.hiddenReason} />
      </Screen>
    );
  }
  return <Thread walk={walk.data} />;
}

/**
 * The walk's discussion is also the walk's conversation (same id, spec V2 §4.13): its messages keep
 * the walk endpoints, and opening it marks the conversation as read in the Discussions tab.
 */
function Thread({ walk }: { walk: WalkDetail }) {
  const source = useMemo(() => ({ kind: 'walk' as const, id: walk.id }), [walk.id]);
  return (
    <>
      <Stack.Screen options={{ title: t.thread.title }} />
      <MessageThread
        source={source}
        notice={walk.status === 'Cancelled' ? { text: t.thread.readOnly, tone: 'danger' } : null}
        emptyTitle={t.thread.emptyTitle}
        emptyMessage={t.thread.emptyMessage}
        notFoundTitle={t.walk.notFoundTitle}
        refusal={{
          code: 'message.forbidden',
          title: t.thread.title,
          message: t.thread.hiddenReason,
        }}
      />
    </>
  );
}
