import { Stack, useLocalSearchParams } from 'expo-router';
import { Children, useState, type ReactNode } from 'react';
import { View } from 'react-native';

import { errorMessage } from '@/api/errors';
import { enumLabel, format, plural, t } from '@/strings';
import {
  flattenPages,
  useAcceptFriendRequest,
  useCancelFriendRequest,
  useFriendRequests,
  useFriends,
  useFriendSuggestions,
  useIgnoreFriendRequest,
  useSendFriendRequest,
} from '@/api/friends';
import { usePublicUser } from '@/api/profile';
import type { FriendSuggestion } from '@/api/types';
import { useSession } from '@/auth';
import { Button, Card, ErrorState, FriendRow, LoadingState, Screen, Text } from '@/components';
import { useRefetchOnFocus } from '@/lib/hooks';
import { useGuardedRouter } from '@/lib/navigation';
import { reportHref } from '@/lib/report';
import { useTheme } from '@/theme';

/** Rows of one list in a card, a line between them. */
function RowList({ children }: { children: ReactNode }) {
  const { colors } = useTheme();
  return (
    <Card style={{ padding: 0, overflow: 'hidden', gap: 0 }}>
      {Children.toArray(children).map((child, index) => (
        <View
          key={index}
          style={index > 0 ? { borderTopWidth: 1, borderTopColor: colors.border } : undefined}
        >
          {child}
        </View>
      ))}
    </Card>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  const { spacing } = useTheme();
  return (
    <View style={{ gap: spacing.md }}>
      <Text variant="heading">{title}</Text>
      {children}
    </View>
  );
}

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
  return <Button label={t.friends.more} variant="secondary" loading={loading} onPress={onPress} />;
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

/** Two buttons that share the width of the row. */
function Half({ children }: { children: ReactNode }) {
  return <View style={{ flex: 1 }}>{children}</View>;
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
  const ignore = useIgnoreFriendRequest();
  const cancel = useCancelFriendRequest();
  const send = useSendFriendRequest();
  const [actionError, setActionError] = useState<string | null>(null);
  useRefetchOnFocus(received.refetch);
  useRefetchOnFocus(sent.refetch);
  useRefetchOnFocus(suggestions.refetch);
  useRefetchOnFocus(friends.refetch);

  const openProfile = (id: string) => router.push({ pathname: '/users/[id]', params: { id } });
  const options = {
    onError: (error: unknown) => setActionError(errorMessage(error)),
  };
  /** Runs a write, forgetting the last refusal first. */
  const write = (run: () => void) => {
    setActionError(null);
    run();
  };

  if (friends.isPending) {
    return (
      <Screen scroll={false}>
        <LoadingState />
      </Screen>
    );
  }
  if (friends.isError) {
    return (
      <Screen scroll={false}>
        <ErrorState error={friends.error} onRetry={() => friends.refetch()} />
      </Screen>
    );
  }

  const receivedItems = flattenPages(received.data);
  const sentItems = flattenPages(sent.data);
  const friendItems = flattenPages(friends.data);
  const suggestionItems = suggestions.data ?? [];
  const friendCount = publicMe.data?.friendCount ?? friendItems.length;

  return (
    <Screen edges={['left', 'right', 'bottom']}>
      {actionError ? (
        <Text color="danger" accessibilityLiveRegion="polite">
          {actionError}
        </Text>
      ) : null}

      {receivedItems.length > 0 ? (
        <Section title={t.friends.receivedTitle}>
          <RowList>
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
                    <Half>
                      <Button
                        label={t.friends.accept}
                        accessibilityLabel={format(t.friends.acceptA11y, {
                          name: request.user.displayName,
                        })}
                        disabled={accept.isPending || ignore.isPending}
                        onPress={() => write(() => accept.mutate(request.id, options))}
                      />
                    </Half>
                    <Half>
                      <Button
                        label={t.friends.ignore}
                        accessibilityLabel={format(t.friends.ignoreA11y, {
                          name: request.user.displayName,
                        })}
                        variant="secondary"
                        disabled={accept.isPending || ignore.isPending}
                        onPress={() => write(() => ignore.mutate(request.id, options))}
                      />
                    </Half>
                  </>
                }
              />
            ))}
          </RowList>
          <MoreButton
            visible={received.hasNextPage}
            loading={received.isFetchingNextPage}
            onPress={() => void received.fetchNextPage()}
          />
        </Section>
      ) : null}

      {suggestionItems.length > 0 ? (
        <Section title={t.friends.suggestionsTitle}>
          <RowList>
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
                    variant="secondary"
                    disabled={send.isPending}
                    onPress={() =>
                      write(() => send.mutate({ userId: suggestion.user.id }, options))
                    }
                  />
                }
              />
            ))}
          </RowList>
        </Section>
      ) : null}

      <Section title={format(t.friends.friendsCount, { count: friendCount })}>
        {friendItems.length === 0 ? (
          <Text color="textMuted">{t.friends.noFriends}</Text>
        ) : (
          <RowList>
            {friendItems.map((friend) => (
              <FriendRow
                key={friend.friendshipId}
                user={friend.user}
                onPress={() => openProfile(friend.user.id)}
              />
            ))}
          </RowList>
        )}
        <MoreButton
          visible={friends.hasNextPage}
          loading={friends.isFetchingNextPage}
          onPress={() => void friends.fetchNextPage()}
        />
      </Section>

      {sentItems.length > 0 ? (
        <Section title={t.friends.sentTitle}>
          <RowList>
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
                    variant="secondary"
                    disabled={cancel.isPending}
                    onPress={() => write(() => cancel.mutate(request.id, options))}
                  />
                }
              />
            ))}
          </RowList>
          <MoreButton
            visible={sent.hasNextPage}
            loading={sent.isFetchingNextPage}
            onPress={() => void sent.fetchNextPage()}
          />
        </Section>
      ) : null}
    </Screen>
  );
}

/** The friends of another member (the API answers 403 `friend.list_private` unless I am their friend). */
function FriendsOf({ userId }: { userId: string }) {
  const router = useGuardedRouter();
  const owner = usePublicUser(userId);
  const friends = useFriends(userId);
  const title = owner.data
    ? format(t.friends.titleOf, { name: owner.data.displayName })
    : t.friends.title;

  if (friends.isPending) {
    return (
      <Screen scroll={false}>
        <LoadingState />
      </Screen>
    );
  }
  if (friends.isError) {
    return (
      <Screen scroll={false}>
        <Stack.Screen options={{ title }} />
        <ErrorState error={friends.error} onRetry={() => friends.refetch()} />
      </Screen>
    );
  }
  const items = flattenPages(friends.data);
  return (
    <Screen edges={['left', 'right', 'bottom']}>
      <Stack.Screen options={{ title }} />
      {items.length === 0 ? (
        <Text color="textMuted">{t.friends.noFriendsOf}</Text>
      ) : (
        <RowList>
          {items.map((friend) => (
            <FriendRow
              key={friend.friendshipId}
              user={friend.user}
              onPress={() =>
                router.push({ pathname: '/users/[id]', params: { id: friend.user.id } })
              }
            />
          ))}
        </RowList>
      )}
      <MoreButton
        visible={friends.hasNextPage}
        loading={friends.isFetchingNextPage}
        onPress={() => void friends.fetchNextPage()}
      />
    </Screen>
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
