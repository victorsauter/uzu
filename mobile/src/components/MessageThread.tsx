import { useQueryClient } from '@tanstack/react-query';
import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  Alert,
  FlatList,
  RefreshControl,
  View,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from 'react-native';

import { markConversationRead } from '@/api/conversations';
import { ApiError } from '@/api/errors';
import { useSendThreadMessage, useThreadMessages } from '@/api/messages';
import { isRefusedForGood } from '@/api/refusals';
import type { Message } from '@/api/types';
import { usePullToRefresh } from '@/lib/hooks';
import { useGuardedRouter } from '@/lib/navigation';
import { reportHref } from '@/lib/report';
import {
  newestOthersMessageId,
  withDayHeaders,
  type ThreadRow,
  type ThreadSource,
} from '@/lib/thread';
import { useHeaderInsetBehavior } from '@/lib/stackHeader';
import { format, t } from '@/strings';
import { useTheme } from '@/theme';

import { Button } from './Button';
import { EmptyState } from './EmptyState';
import { ErrorState } from './ErrorState';
import { MessageBubble, PendingBubble } from './MessageBubble';
import { MessageComposer, ThreadDock } from './MessageComposer';
import { Screen } from './Screen';
import { SkeletonList } from './Skeleton';
import { Text } from './Text';

export interface MessageThreadProps {
  source: ThreadSource;
  /**
   * Replaces the composer with this sentence: a cancelled walk (`danger`), a conversation whose
   * sending is closed (`muted`). The messages stay readable.
   */
  notice?: { text: string; tone: 'danger' | 'muted' } | null;
  /**
   * Shows neither the composer nor a notice: whether sending is open is not known yet (the
   * conversation is only its row of the inbox). The messages are read and shown as usual.
   */
  holdComposer?: boolean;
  /** Above the messages, scrolled with them (a link to the care request). */
  header?: ReactNode;
  emptyTitle: string;
  emptyMessage: string;
  /** Title of the error state when the API answers 404. */
  notFoundTitle?: string;
  /**
   * A refusal of the API that is not an error to retry (`message.forbidden` on a walk): the
   * explanation shown instead of the messages.
   */
  refusal?: { code: string; title: string; message: string };
}

/**
 * The messages of a walk discussion or of a conversation: by day, the newest at the bottom, older
 * ones on demand, report by long press on someone else's message, composer above the keyboard.
 * No real time (ADR 0008): read when the screen gets focus, on pull to refresh and every 15 s while
 * it has focus. The conversation is marked as read when it is opened and whenever a new message from
 * someone else is shown, while the screen has focus.
 */
export function MessageThread({
  source,
  notice,
  holdComposer = false,
  header,
  emptyTitle,
  emptyMessage,
  notFoundTitle,
  refusal,
}: MessageThreadProps) {
  const router = useGuardedRouter();
  const queryClient = useQueryClient();
  const { colors, spacing } = useTheme();
  const [focused, setFocused] = useState(false);
  const { latest, items, hasMore, loadOlder, loadingOlder, olderError } = useThreadMessages(
    source,
    focused,
  );
  const { pending, send, retry, discard } = useSendThreadMessage(source);
  const headerInset = useHeaderInsetBehavior();
  const listRef = useRef<FlatList<ThreadRow>>(null);
  const stickToBottom = useRef(true);

  // Refetch when the screen gets focus; poll only while it is focused.
  const { refetch } = latest;
  const pull = usePullToRefresh(() => refetch());
  useFocusEffect(
    useCallback(() => {
      setFocused(true);
      void refetch();
      return () => setFocused(false);
    }, [refetch]),
  );

  // Read on opening, and again when someone else's new message shows while I look at it.
  const loaded = latest.isSuccess;
  const newest = newestOthersMessageId(items);
  const conversationId = source.id;
  useEffect(() => {
    if (!focused || !loaded) return;
    void markConversationRead(queryClient, conversationId);
  }, [focused, loaded, newest, queryClient, conversationId]);

  const rows = useMemo(() => {
    const list = withDayHeaders(items);
    for (const item of pending)
      list.push({ kind: 'pending', key: item.localId, localId: item.localId });
    return list;
  }, [items, pending]);

  const openAuthor = (userId: string) =>
    router.push({ pathname: '/users/[id]', params: { id: userId } });

  // Long press on someone else's message: a menu with « Signaler », which opens the report of that message.
  const reportMessage = (message: Message) => {
    const name = message.author?.displayName ?? t.thread.deletedAccount;
    Alert.alert(format(t.thread.messageActionsTitle, { name }), undefined, [
      {
        text: t.report.action,
        onPress: () => router.push(reportHref('message', message.id, name)),
      },
      { text: t.common.cancel, style: 'cancel' },
    ]);
  };

  // The scroll view's `scrollToEnd` uses the real content height; the list's
  // own estimates the rows not measured yet (a long message) and stopped short.
  // It runs again on the next frame: on Android, `contentSizeChange` arrives
  // before the native scroll view knows the new height, so the first call
  // stopped at the old end and a message just sent stayed below the composer
  // (seen on the emulator: no scroll at all after « Envoyer »).
  function scrollToNewest() {
    const scroll = () => {
      const scrollView = listRef.current?.getNativeScrollRef();
      if (scrollView) scrollView.scrollToEnd({ animated: false });
      else listRef.current?.scrollToEnd({ animated: false });
    };
    scroll();
    requestAnimationFrame(scroll);
  }

  // Only the person's own scrolling decides whether the list sticks to the
  // newest message: scroll events also fire while the first pages lay out (and
  // when the list keeps its position), which used to unstick it before the
  // newest message was shown.
  function onUserScrollEnd(event: NativeSyntheticEvent<NativeScrollEvent>) {
    const { contentOffset, contentSize, layoutMeasurement } = event.nativeEvent;
    stickToBottom.current = contentSize.height - (contentOffset.y + layoutMeasurement.height) < 80;
  }

  let body;
  if (latest.isPending) {
    body = <SkeletonList shape="thread" count={3} gap={0} testID="thread-skeleton" />;
  } else if (latest.isLoadingError || isRefusedForGood(latest)) {
    // Read again every 15 s, they may fail: what is on screen stays (a message not sent included),
    // unless the thread is gone or closed to me.
    const refused =
      refusal !== undefined &&
      latest.error instanceof ApiError &&
      latest.error.code === refusal.code;
    body = refused ? (
      <EmptyState title={refusal.title} message={refusal.message} />
    ) : (
      <ErrorState
        error={latest.error}
        notFoundTitle={notFoundTitle}
        onRetry={() => latest.refetch()}
      />
    );
  } else {
    body = (
      <FlatList
        ref={listRef}
        testID="thread-list"
        data={rows}
        keyExtractor={(row) => row.key}
        contentContainerStyle={{ padding: spacing.lg, gap: spacing.md, flexGrow: 1 }}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="interactive"
        // iOS: the oldest message starts below the glass header, then scrolls under it.
        contentInsetAdjustmentBehavior={headerInset}
        maintainVisibleContentPosition={{ minIndexForVisible: 1 }}
        onScrollEndDrag={onUserScrollEnd}
        onMomentumScrollEnd={onUserScrollEnd}
        onContentSizeChange={() => {
          if (stickToBottom.current) scrollToNewest();
        }}
        // The keyboard opening shrinks the list: keep the newest message in view.
        onLayout={() => {
          if (stickToBottom.current) scrollToNewest();
        }}
        refreshControl={<RefreshControl {...pull} tintColor={colors.primary} />}
        ListHeaderComponent={
          hasMore || header ? (
            <View style={{ gap: spacing.xs, paddingBottom: spacing.md }}>
              {header}
              {hasMore ? (
                <Button
                  label={t.thread.loadOlder}
                  variant="tonal"
                  loading={loadingOlder}
                  onPress={() => {
                    stickToBottom.current = false;
                    void loadOlder();
                  }}
                />
              ) : null}
              {olderError ? (
                <Text variant="caption" color="danger" align="center">
                  {olderError}
                </Text>
              ) : null}
            </View>
          ) : undefined
        }
        ListEmptyComponent={<EmptyState title={emptyTitle} message={emptyMessage} />}
        renderItem={({ item }) => {
          if (item.kind === 'day') {
            return (
              <Text
                variant="captionStrong"
                color="textMuted"
                align="center"
                accessibilityRole="header"
              >
                {item.label}
              </Text>
            );
          }
          if (item.kind === 'message') {
            const { message } = item;
            return (
              <MessageBubble
                message={message}
                onOpenAuthor={openAuthor}
                onReport={message.isMine ? undefined : reportMessage}
              />
            );
          }
          const entry = pending.find((p) => p.localId === item.localId);
          return entry ? (
            <PendingBubble
              pending={entry}
              onRetry={() => retry(entry.localId)}
              onDiscard={() => discard(entry.localId)}
            />
          ) : null;
        }}
      />
    );
  }

  // The bottom of the screen holds one bar: the composer, or the reason why sending is closed.
  const footer = notice ? (
    <ThreadDock>
      <View accessibilityRole="alert">
        <Text color={notice.tone === 'danger' ? 'danger' : 'text'} variant="label">
          {notice.text}
        </Text>
      </View>
    </ThreadDock>
  ) : holdComposer ? undefined : (
    <MessageComposer
      onSend={(text) => {
        stickToBottom.current = true;
        send(text);
      }}
    />
  );

  return (
    <Screen
      scroll={false}
      edges={['left', 'right', 'bottom']}
      padded={false}
      contentStyle={{ gap: 0 }}
      footer={footer}
      footerGap="none"
    >
      <View style={{ flex: 1 }}>{body}</View>
    </Screen>
  );
}
