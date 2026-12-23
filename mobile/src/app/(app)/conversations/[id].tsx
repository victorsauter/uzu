import { Redirect, Stack, useLocalSearchParams } from 'expo-router';
import { useMemo } from 'react';

import { useConversation } from '@/api/conversations';
import { isRefusedForGood } from '@/api/refusals';
import type { Conversation } from '@/api/types';
import { ErrorState, ListGroup, ListRow, MessageThread, Screen, SkeletonList } from '@/components';
import { useRefetchOnFocus } from '@/lib/hooks';
import { useGuardedRouter } from '@/lib/navigation';
import { t } from '@/strings';

/**
 * A conversation (`uzu://conversations/{id}`, the link of every `message_posted`). A walk
 * conversation goes to the walk's « Discussion de la balade » (same id); a private or care one opens
 * here, like the walk discussion: bubbles, composer, older messages on demand, report by long press,
 * read again every 15 s while open. When sending is closed (a friend removed without a shared walk
 * or care), the messages stay readable and the composer gives way to the reason. An unknown
 * conversation and one a block hides both show « Discussion introuvable », never the reason.
 */
export default function ConversationScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  // Opened from the inbox: the thread shows at once, the composer waits for the conversation itself.
  const conversation = useConversation(id, { fromLists: true });
  useRefetchOnFocus(conversation.refetch);

  if (conversation.isPending) {
    return (
      <Screen scroll={false}>
        <SkeletonList shape="thread" count={3} gap={0} testID="conversation-skeleton" />
      </Screen>
    );
  }
  // Read again under what is being written, it may fail: the page stays, unless it is gone or hidden.
  if (conversation.isLoadingError || isRefusedForGood(conversation)) {
    return (
      <Screen scroll={false}>
        <Stack.Screen options={{ title: t.conversation.title }} />
        <ErrorState
          error={conversation.error}
          notFoundTitle={t.conversation.notFoundTitle}
          onRetry={() => conversation.refetch()}
        />
      </Screen>
    );
  }
  const data = conversation.data;
  if (data.kind === 'Walk') {
    return (
      <Redirect
        href={{ pathname: '/walks/[id]/messages', params: { id: data.walkId ?? data.id } }}
      />
    );
  }
  return <ConversationThread conversation={data} settled={!conversation.isPlaceholderData} />;
}

function ConversationThread({
  conversation,
  settled,
}: {
  conversation: Conversation;
  /** False while the conversation is only its row of the inbox: whether I may write is not known yet. */
  settled: boolean;
}) {
  const router = useGuardedRouter();
  const source = useMemo(
    () => ({ kind: 'conversation' as const, id: conversation.id }),
    [conversation.id],
  );
  const { careRequestId } = conversation;
  return (
    <>
      <Stack.Screen options={{ title: conversation.title }} />
      <MessageThread
        source={source}
        notice={
          settled && !conversation.canSend ? { text: t.conversation.closed, tone: 'muted' } : null
        }
        holdComposer={!settled}
        header={
          careRequestId ? (
            <ListGroup>
              <ListRow
                title={t.conversation.seeCareRequest}
                onPress={() =>
                  router.push({ pathname: '/care-requests/[id]', params: { id: careRequestId } })
                }
              />
            </ListGroup>
          ) : undefined
        }
        emptyTitle={t.conversation.emptyTitle}
        emptyMessage={t.conversation.emptyMessage}
        notFoundTitle={t.conversation.notFoundTitle}
      />
    </>
  );
}
