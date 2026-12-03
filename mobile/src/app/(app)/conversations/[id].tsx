import { Redirect, Stack, useLocalSearchParams } from 'expo-router';
import { useMemo } from 'react';

import { useConversation } from '@/api/conversations';
import type { Conversation } from '@/api/types';
import { ErrorState, Icon, ListItem, SkeletonList, MessageThread, Screen } from '@/components';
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
        <SkeletonList shape="conversation" count={6} gap={0} testID="conversation-skeleton" />
      </Screen>
    );
  }
  if (conversation.isError) {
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
    <Screen
      scroll={false}
      edges={['left', 'right', 'bottom']}
      padded={false}
      contentStyle={{ gap: 0 }}
    >
      <Stack.Screen options={{ title: conversation.title }} />
      <MessageThread
        source={source}
        notice={
          settled && !conversation.canSend ? { text: t.conversation.closed, tone: 'muted' } : null
        }
        holdComposer={!settled}
        header={
          careRequestId ? (
            <ListItem
              title={t.conversation.seeCareRequest}
              right={<Icon name="chevron" size={16} color="textMuted" />}
              onPress={() =>
                router.push({ pathname: '/care-requests/[id]', params: { id: careRequestId } })
              }
            />
          ) : undefined
        }
        emptyTitle={t.conversation.emptyTitle}
        emptyMessage={t.conversation.emptyMessage}
        notFoundTitle={t.conversation.notFoundTitle}
      />
    </Screen>
  );
}
