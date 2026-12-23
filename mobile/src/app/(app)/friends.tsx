import { Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';

import { errorMessage } from '@/api/errors';
import { enumLabel, format, plural, t } from '@/strings';
import {
  useAcceptFriendRequest,
  useCancelFriendRequest,
  useFriendRequests,
  useFriends,
  useFriendSuggestions,
  useIgnoreFriendRequest,
  useSendFriendRequest,
} from '@/api/friends';
import { flattenPages } from '@/api/paging';
import { usePublicUser } from '@/api/profile';
import type { FriendSuggestion } from '@/api/types';
import { useSession } from '@/auth';
import {
  Banner,
  Button,
  EmptyState,
  FriendRow,
  ListGroup,
  ListScreen,
  SectionHeader,
  SkeletonList,
  TextLink,
  useToast,
} from '@/components';
import { usePullToRefresh, useRefetchOnFocus } from '@/lib/hooks';
import { useGuardedRouter } from '@/lib/navigation';
import { reportHref } from '@/lib/report';

function MoreButton({
  visible,
  loading,
  onPress,
}: {
  visible: boolean;
  loading: boolean;
  onPress: () => void;
}) {
  if (!visible) return null;
  return (
    <TextLink
      label={t.friends.more}
      accessibilityRole="button"
      disabled={loading}
      onPress={onPress}
    />
  );
}

/** The text under a suggestion: why this person is proposed. */
function suggestionReason(suggestion: FriendSuggestion): string {
  const mutual =
    suggestion.mutualFriendCount > 0
      ? plural(t.friends.mutualFriends, suggestion.mutualFriendCount)
      : null;
  if (suggestion.reason === 'WalkedTogether') {
    const walked = enumLabel('FriendSuggestionReason', 'WalkedTogether');
    return mutual ? `${walked} · ${mutual}` : walked;
  }
  return mutual ?? enumLabel('FriendSuggestionReason', 'FriendsOfFriends');
}

/** My friends, the requests I received and sent, and the people I may want to add. */
function MyFriends() {
  const router = useGuardedRouter();
  const { user: me } = useSession();
  const received = useFriendRequests('Received');
  const sent = useFriendRequests('Sent');
  const suggestions = useFriendSuggestions();
  const friends = useFriends();
  const publicMe = usePublicUser(me?.id ?? '');
  const accept = useAcceptFriendRequest();
  const toast = useToast();
  const ignore = useIgnoreFriendRequest();
  const cancel = useCancelFriendRequest();
  const send = useSendFriendRequest();
  const [actionError, setActionError] = useState<string | null>(null);
  useRefetchOnFocus(received.refetch);
  useRefetchOnFocus(sent.refetch);
  useRefetchOnFocus(suggestions.refetch);
  useRefetchOnFocus(friends.refetch);

  const pull = usePullToRefresh(() =>
    Promise.all([
      received.refetch(),
      sent.refetch(),
      suggestions.refetch(),
      friends.refetch(),
      publicMe.refetch(),
    ]),
  );

  const openProfile = (id: string) => router.push({ pathname: '/users/[id]', params: { id } });
  const options = {
    onError: (error: unknown) => setActionError(errorMessage(error)),
  };
  /** Runs a write, forgetting the last refusal first. */
  const write = (run: () => void) => {
    setActionError(null);
    run();
  };

  const status = friends.isPending ? 'loading' : friends.isError ? 'error' : 'ready';
  const receivedItems = flattenPages(received.data);
  const sentItems = flattenPages(sent.data);
  const friendItems = flattenPages(friends.data);
  const suggestionItems = suggestions.data ?? [];
  const friendCount = publicMe.data?.friendCount ?? friendItems.length;
  // A section that could not be read says so in its place: a request must not just be missing.
  const receivedFailed = received.isError && !received.data;
  const suggestionsFailed = suggestions.isError && !suggestions.data;
  const sentFailed = sent.isError && !sent.data;
  const receivedShown = receivedItems.length > 0 || receivedFailed;
  const suggestionsShown = suggestionItems.length > 0 || suggestionsFailed;
  const answering = accept.isPending || ignore.isPending;

  return (
    <ListScreen
      edges={['left', 'right', 'bottom']}
      status={status}
      loading={<SkeletonList shape="listItem" />}
      error={{ error: friends.error, onRetry: () => friends.refetch() }}
      testID="friends"
      scrollToTopOn={actionError}
      {...pull}
    >
      {actionError ? <Banner live message={actionError} /> : null}

      {receivedFailed ? (
        <Banner
          tone="warning"
          message={t.friends.receivedFailed}
          action={{ label: t.common.retry, onPress: () => void received.refetch() }}
        />
      ) : null}

      {receivedItems.length > 0 ? (
        <>
          <SectionHeader first title={t.friends.receivedTitle} />
          <ListGroup>
            {receivedItems.map((request) => (
              <FriendRow
                key={request.id}
                user={request.user}
                message={request.message}
                onPress={() => openProfile(request.user.id)}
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
                      disabled={answering}
                      onPress={() =>
                        write(() =>
                          accept.mutate(request.id, {
                            ...options,
                            onSuccess: () => toast.show({ message: t.toast.friendAccepted }),
                          }),
                        )
                      }
                    />
                    <Button
                      label={t.friends.ignore}
                      accessibilityLabel={format(t.friends.ignoreA11y, {
                        name: request.user.displayName,
                      })}
                      variant="plain"
                      size="sm"
                      disabled={answering}
                      onPress={() => write(() => ignore.mutate(request.id, options))}
                    />
                  </>
                }
              />
            ))}
          </ListGroup>
          <MoreButton
            visible={received.hasNextPage}
            loading={received.isFetchingNextPage}
            onPress={() => void received.fetchNextPage()}
          />
        </>
      ) : null}

      {suggestionsFailed ? (
        <Banner
          tone="warning"
          message={t.friends.suggestionsFailed}
          action={{ label: t.common.retry, onPress: () => void suggestions.refetch() }}
        />
      ) : null}
      {suggestionItems.length > 0 ? (
        <>
          <SectionHeader first={!receivedShown} title={t.friends.suggestionsTitle} />
          <ListGroup>
            {suggestionItems.map((suggestion) => (
              <FriendRow
                key={suggestion.user.id}
                user={suggestion.user}
                subtitle={suggestionReason(suggestion)}
                onPress={() => openProfile(suggestion.user.id)}
                actions={
                  <Button
                    label={t.friends.add}
                    accessibilityLabel={format(t.friends.addA11y, {
                      name: suggestion.user.displayName,
                    })}
                    variant="tonal"
                    size="sm"
                    disabled={send.isPending}
                    onPress={() =>
                      write(() => send.mutate({ userId: suggestion.user.id }, options))
                    }
                  />
                }
              />
            ))}
          </ListGroup>
        </>
      ) : null}

      <SectionHeader
        first={!receivedShown && !suggestionsShown}
        title={format(t.friends.friendsCount, { count: friendCount })}
      />
      {friendItems.length === 0 ? (
        <EmptyState compact message={t.friends.noFriends} />
      ) : (
        <ListGroup>
          {friendItems.map((friend) => (
            <FriendRow
              key={friend.friendshipId}
              user={friend.user}
              onPress={() => openProfile(friend.user.id)}
            />
          ))}
        </ListGroup>
      )}
      <MoreButton
        visible={friends.hasNextPage}
        loading={friends.isFetchingNextPage}
        onPress={() => void friends.fetchNextPage()}
      />

      {sentFailed ? (
        <Banner
          tone="warning"
          message={t.friends.sentFailed}
          action={{ label: t.common.retry, onPress: () => void sent.refetch() }}
        />
      ) : null}
      {sentItems.length > 0 ? (
        <>
          <SectionHeader title={t.friends.sentTitle} />
          <ListGroup>
            {sentItems.map((request) => (
              <FriendRow
                key={request.id}
                user={request.user}
                subtitle={enumLabel('FriendshipState', 'RequestSent')}
                onPress={() => openProfile(request.user.id)}
                actions={
                  <Button
                    label={t.friends.cancel}
                    accessibilityLabel={format(t.friends.cancelA11y, {
                      name: request.user.displayName,
                    })}
                    variant="plain"
                    size="sm"
                    disabled={cancel.isPending}
                    onPress={() => write(() => cancel.mutate(request.id, options))}
                  />
                }
              />
            ))}
          </ListGroup>
          <MoreButton
            visible={sent.hasNextPage}
            loading={sent.isFetchingNextPage}
            onPress={() => void sent.fetchNextPage()}
          />
        </>
      ) : null}
    </ListScreen>
  );
}

/** The friends of another member (the API answers 403 `friend.list_private` unless I am their friend). */
function FriendsOf({ userId }: { userId: string }) {
  const router = useGuardedRouter();
  const owner = usePublicUser(userId);
  const friends = useFriends(userId);
  const title = owner.data
    ? format(t.friends.titleOf, { name: owner.data.displayName })
    : t.friends.titleOther;
  const pull = usePullToRefresh(() => Promise.all([owner.refetch(), friends.refetch()]));
  const items = flattenPages(friends.data);
  const status = friends.isPending
    ? 'loading'
    : friends.isError
      ? 'error'
      : items.length === 0
        ? 'empty'
        : 'ready';

  return (
    <>
      <Stack.Screen options={{ title }} />
      <ListScreen
        edges={['left', 'right', 'bottom']}
        status={status}
        loading={<SkeletonList shape="listItem" />}
        error={{ error: friends.error, onRetry: () => friends.refetch() }}
        empty={{ message: t.friends.noFriendsOf }}
        testID="friends-of"
        {...pull}
      >
        <ListGroup>
          {items.map((friend) => (
            <FriendRow
              key={friend.friendshipId}
              user={friend.user}
              onPress={() =>
                router.push({ pathname: '/users/[id]', params: { id: friend.user.id } })
              }
            />
          ))}
        </ListGroup>
        <MoreButton
          visible={friends.hasNextPage}
          loading={friends.isFetchingNextPage}
          onPress={() => void friends.fetchNextPage()}
        />
      </ListScreen>
    </>
  );
}

/**
 * « Mes amis »: the requests I received (with their message), suggestions, my friends with their
 * count, and the requests I sent. With a `userId`, the friend list of that member instead.
 */
export default function FriendsScreen() {
  const { userId } = useLocalSearchParams<{ userId?: string }>();
  const { user: me } = useSession();
  return userId && userId !== me?.id ? <FriendsOf userId={userId} /> : <MyFriends />;
}
