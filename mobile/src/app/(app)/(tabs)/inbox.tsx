import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useMemo, useState } from 'react';
import { ActivityIndicator, FlatList, RefreshControl, View } from 'react-native';

import {
  conversationKeys,
  findDirectConversation,
  inboxItems,
  useInbox,
} from '@/api/conversations';
import { useNextWalk } from '@/api/agenda';
import { errorMessage } from '@/api/errors';
import { useAcceptFriendRequest, useFriendRequests, useIgnoreFriendRequest } from '@/api/friends';
import { flattenPages } from '@/api/paging';
import type { ConversationFilter, ConversationSummary, FriendRequest } from '@/api/types';
import {
  AgendaButton,
  Banner,
  Button,
  ConversationRow,
  EmptyState,
  ErrorState,
  FriendRow,
  InboxFilters,
  ListGroup,
  NextWalkCard,
  Screen,
  SectionHeader,
  SkeletonList,
  Text,
  useTabBarInset,
  useToast,
} from '@/components';
import { useSession } from '@/auth';
import { usePullToRefresh, useRefetchOnFocus } from '@/lib/hooks';
import { inboxCaption, unreadConversations } from '@/lib/inbox';
import { useGuardedRouter } from '@/lib/navigation';
import { reportHref } from '@/lib/report';
import { format, t } from '@/strings';
import { useTheme } from '@/theme';

const emptyTexts: Record<ConversationFilter, { title: string; message: string }> = {
  All: { title: t.inbox.emptyAllTitle, message: t.inbox.emptyAllMessage },
  Walks: { title: t.inbox.emptyWalksTitle, message: t.inbox.emptyWalksMessage },
  Direct: { title: t.inbox.emptyDirectTitle, message: t.inbox.emptyDirectMessage },
  Care: { title: t.inbox.emptyCareTitle, message: t.inbox.emptyCareMessage },
};

/** The next walk of mine is shown above every conversation and above the walk ones. */
const showsNextWalk = (filter: ConversationFilter) => filter === 'All' || filter === 'Walks';

/** The friend requests appear under every conversation and under the private ones. */
const showsRequests = (filter: ConversationFilter) => filter === 'All' || filter === 'Direct';

/** Placeholders shaped like the conversation rows, while there is nothing to show yet. */
function InboxSkeleton() {
  const { spacing } = useTheme();
  return (
    <ListGroup style={{ marginHorizontal: spacing.lg, marginTop: spacing.md }}>
      <SkeletonList shape="conversation" count={6} gap={0} testID="inbox-skeleton" />
    </ListGroup>
  );
}

/**
 * « Discussions » tab (ADR 0052): one inbox for the walk discussions, the private conversations and
 * the care conversations, newest activity first (one grouped card of rows of 68, charter 6.5), narrowed by « Toutes », « Balades », « Privées »
 * and « Gardes ». A walk discussion opens the walk's « Discussion de la balade », any other
 * conversation its own screen. At the top of the list, « Demandes d’ami »: the friend requests I
 * received, with their message; accepting one opens the conversation it starts. No real time (ADR 0008): read
 * again when the tab comes back in front and on pull to refresh.
 */
export default function InboxScreen() {
  const router = useGuardedRouter();
  const queryClient = useQueryClient();
  const { colors, spacing, screenCaption } = useTheme();
  const { user } = useSession();
  const tabBarInset = useTabBarInset();
  const [filter, setFilter] = useState<ConversationFilter>('All');
  const [actionError, setActionError] = useState<string | null>(null);
  const inbox = useInbox(filter);
  const requests = useFriendRequests('Received');
  const accept = useAcceptFriendRequest();
  const toast = useToast();
  const ignore = useIgnoreFriendRequest();
  const nextWalk = useNextWalk();
  const items = useMemo(() => inboxItems(inbox.data), [inbox.data]);
  const requestItems = flattenPages(requests.data);
  const { hasNextPage, isFetchingNextPage, isFetchNextPageError, fetchNextPage } = inbox;

  // Back in front: the conversations, the badge and the requests may have changed meanwhile.
  const { refetch: refetchInbox } = inbox;
  const { refetch: refetchRequests } = requests;
  const { reload: reloadNextWalk } = nextWalk;
  const refreshAll = useCallback(
    () =>
      Promise.all([
        refetchInbox(),
        refetchRequests(),
        queryClient.invalidateQueries({ queryKey: conversationKeys.unread }),
      ]),
    [refetchInbox, refetchRequests, queryClient],
  );
  useRefetchOnFocus(refreshAll);

  const pull = usePullToRefresh(() => Promise.all([refreshAll(), reloadNextWalk()]));

  function loadMore() {
    if (hasNextPage && !isFetchingNextPage && !isFetchNextPageError) void fetchNextPage();
  }

  function openWalkThread(id: string) {
    router.push({ pathname: '/walks/[id]/messages', params: { id } });
  }

  function open(conversation: ConversationSummary) {
    if (conversation.kind === 'Walk') {
      router.push({
        pathname: '/walks/[id]/messages',
        params: { id: conversation.walkId ?? conversation.id },
      });
    } else {
      router.push({ pathname: '/conversations/[id]', params: { id: conversation.id } });
    }
  }

  const onError = (error: unknown) => setActionError(errorMessage(error));

  /** Accepting makes us friends and opens our conversation, with the request's message in it. */
  function acceptRequest(request: FriendRequest) {
    setActionError(null);
    accept.mutate(request.id, {
      onError,
      onSuccess: async () => {
        toast.show({ message: t.toast.friendAccepted });
        let conversationId: string | null = null;
        try {
          conversationId = await findDirectConversation(request.user.id);
        } catch {
          conversationId = null;
        }
        void queryClient.invalidateQueries({ queryKey: conversationKeys.all });
        if (conversationId) {
          router.push({ pathname: '/conversations/[id]', params: { id: conversationId } });
        } else {
          router.push({ pathname: '/users/[id]', params: { id: request.user.id } });
        }
      },
    });
  }

  // « Ta prochaine balade », when a walk of mine is coming: the first block of the list.
  const upcoming = nextWalk.walk;
  const nextWalkCard =
    showsNextWalk(filter) && upcoming ? (
      <View style={{ marginHorizontal: spacing.lg, marginBottom: spacing.md }}>
        <NextWalkCard
          title={upcoming.title}
          startsAt={upcoming.startsAt}
          onPress={() => openWalkThread(upcoming.id)}
        />
      </View>
    ) : null;

  const requestsSection = !showsRequests(filter) ? null : requests.isError && !requests.data ? (
    // The requests could not be read: said in their place, a request must not just be missing.
    <View style={{ paddingHorizontal: spacing.lg, paddingBottom: spacing.lg }}>
      <Banner
        tone="warning"
        message={t.friends.receivedFailed}
        action={{ label: t.common.retry, onPress: () => void refetchRequests() }}
      />
    </View>
  ) : requestItems.length > 0 ? (
    <View style={{ paddingHorizontal: spacing.lg, paddingBottom: spacing.lg }}>
      <SectionHeader first title={t.inbox.requestsTitle} />
      <ListGroup>
        {requestItems.map((request) => (
          <FriendRow
            key={request.id}
            user={request.user}
            subtitle={format(t.inbox.requestCaption, { name: request.user.displayName })}
            message={request.message}
            onPress={() =>
              router.push({ pathname: '/users/[id]', params: { id: request.user.id } })
            }
            onReport={() =>
              router.push(reportHref('friendRequest', request.id, request.user.displayName))
            }
            actions={
              <>
                <Button
                  label={t.friends.accept}
                  accessibilityLabel={format(t.friends.acceptA11y, {
                    name: request.user.displayName,
                  })}
                  variant="tonal"
                  size="sm"
                  disabled={accept.isPending || ignore.isPending}
                  onPress={() => acceptRequest(request)}
                />
                <Button
                  label={t.friends.ignore}
                  accessibilityLabel={format(t.friends.ignoreA11y, {
                    name: request.user.displayName,
                  })}
                  variant="plain"
                  size="sm"
                  disabled={accept.isPending || ignore.isPending}
                  onPress={() => {
                    setActionError(null);
                    ignore.mutate(request.id, { onError });
                  }}
                />
              </>
            }
          />
        ))}
      </ListGroup>
    </View>
  ) : null;

  function empty() {
    if (hasNextPage) return <InboxSkeleton />;
    const { title, message } = emptyTexts[filter];
    return (
      <EmptyState
        title={title}
        message={message}
        action={
          filter === 'Walks'
            ? { label: t.inbox.findWalk, onPress: () => router.navigate('/') }
            : undefined
        }
      />
    );
  }

  return (
    <Screen scroll={false} padded={false} edges={['top', 'left', 'right']}>
      <View style={{ paddingHorizontal: spacing.lg, paddingTop: spacing.sm, gap: spacing.lg }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text variant="display" accessibilityRole="header">
              {t.inbox.title}
            </Text>
            {inbox.data ? (
              <Text color="textMuted" style={screenCaption} testID="inbox-caption">
                {inboxCaption(unreadConversations(items))}
              </Text>
            ) : null}
          </View>
          <AgendaButton />
        </View>
        <InboxFilters value={filter} onChange={setFilter} />
        {actionError ? <Banner live message={actionError} /> : null}
      </View>
      {inbox.isPending || (inbox.isError && !inbox.data) ? (
        // Loading and error states stay above the floating tab bar.
        <View style={{ flex: 1, paddingBottom: tabBarInset }}>
          {inbox.isPending ? (
            <InboxSkeleton />
          ) : (
            <ErrorState error={inbox.error} onRetry={() => inbox.refetch()} />
          )}
        </View>
      ) : (
        // One grouped card holds every row (charter 4.8), so the list has a single cell: the
        // conversations load a page at a time, which keeps the group small.
        <FlatList<ConversationSummary[]>
          testID="inbox-list"
          style={{ flex: 1 }}
          data={items.length > 0 ? [items] : []}
          keyExtractor={() => 'conversations'}
          contentContainerStyle={{
            paddingTop: spacing.lg,
            // The last row scrolls clear of the floating tab bar.
            paddingBottom: spacing.md + tabBarInset,
            flexGrow: 1,
          }}
          scrollIndicatorInsets={{ bottom: tabBarInset }}
          ListHeaderComponent={
            nextWalkCard || requestsSection ? (
              <>
                {nextWalkCard}
                {requestsSection}
              </>
            ) : undefined
          }
          renderItem={({ item: group }) => (
            <ListGroup style={{ marginHorizontal: spacing.lg }}>
              {group.map((conversation) => (
                <ConversationRow
                  key={conversation.id}
                  conversation={conversation}
                  meName={user?.displayName}
                  onPress={() => open(conversation)}
                />
              ))}
            </ListGroup>
          )}
          onEndReached={loadMore}
          onEndReachedThreshold={0.5}
          ListEmptyComponent={empty()}
          ListFooterComponent={
            <View>
              {isFetchingNextPage ? (
                <ActivityIndicator
                  accessibilityLabel={t.common.loading}
                  color={colors.primary}
                  style={{ paddingVertical: spacing.md }}
                />
              ) : isFetchNextPageError ? (
                <View style={{ gap: spacing.sm, paddingHorizontal: spacing.lg }}>
                  <Text color="danger" accessibilityLiveRegion="polite">
                    {t.inbox.loadMoreFailed}
                  </Text>
                  <Button
                    label={t.common.retry}
                    variant="tonal"
                    onPress={() => void fetchNextPage()}
                  />
                </View>
              ) : null}
            </View>
          }
          refreshControl={
            <RefreshControl {...pull} tintColor={colors.primary} colors={[colors.primary]} />
          }
        />
      )}
    </Screen>
  );
}
