import { useQueryClient } from '@tanstack/react-query';
import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, FlatList, RefreshControl, View } from 'react-native';

import { feedItemKey, feedItems, useFeed } from '@/api/feed';
import { feedVisitKeys, useVisitFeed, type LastFeedVisit } from '@/api/feedVisit';
import type { FeedFilter, FeedItem, GeoPoint } from '@/api/types';
import {
  AgendaButton,
  Button,
  EmptyState,
  ErrorState,
  FeedCard,
  FeedFilterChips,
  firstName,
  Mascot,
  Screen,
  SkeletonList,
  Text,
  useTabBarInset,
} from '@/components';
import { useSession } from '@/auth';
import { newCountCaption } from '@/lib/feedGreeting';
import { useUserLocation } from '@/lib/location';
import { useGuardedRouter } from '@/lib/navigation';
import { markLaunch } from '@/lib/perf';
import { format, t } from '@/strings';
import { useTheme } from '@/theme';

/**
 * The longest the first read waits for the device position: the API serves the feed without one
 * (it falls back to my area), so a slow position must not keep « Chargement… » on screen.
 */
export const FEED_POSITION_WAIT_MS = 1500;

/** Placeholders shaped like the feed cards, while there is nothing to show yet. */
function FeedSkeleton() {
  const { spacing } = useTheme();
  return (
    <SkeletonList shape="feed" count={3} testID="feed-skeleton" style={{ padding: spacing.lg }} />
  );
}

/**
 * The greeting row (charter 6.1): the happy mascot, « Bonjour Marie » in the display role and the
 * caption of what is new under it, then the agenda button at the right. The caption waits for the
 * answer of the visit, so that « Tu es à jour. » is never shown and then replaced.
 */
function Greeting({ caption }: { caption: string | null }) {
  const { spacing } = useTheme();
  const { user } = useSession();
  const title = user
    ? format(t.feed.greetingNamed, { name: firstName(user.displayName) })
    : t.feed.greeting;
  return (
    <View
      testID="feed-greeting"
      style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}
    >
      <Mascot expression="happy" size="md" />
      <View style={{ flex: 1 }}>
        <Text variant="display">{title}</Text>
        {caption !== null ? (
          <Text variant="body" color="textMuted" accessibilityLiveRegion="polite">
            {caption}
          </Text>
        ) : null}
      </View>
      <AgendaButton />
    </View>
  );
}

/**
 * « Fil » tab: the news around me, newest first (`GET /feed`): souvenirs, walks that were just
 * created, dogs that just arrived, birthdays. It opens on the greeting row (the happy mascot, « Bonjour
 * Marie » and what is new since the last visit, `useVisitFeed`); creating a souvenir goes through the
 * tab bar's create button. « Autour de moi » and « Mes amis » narrow the feed (one at a time, touching
 * the lit one again shows everything). The first new walk is the fawn coat block, the one strong
 * element of the screen; the feed ends on « Tu es à jour. ».
 * The device position goes along when there is one; without it the API uses my area, and the feed
 * answers all the same. The first read waits for the position for a second and a half at most (the last known one counts at once); a
 * position that comes later does not reload the list, the next refresh uses it. Pull to refresh, the next page loads at the end of the list.
 */
export default function FeedScreen() {
  const router = useGuardedRouter();
  const { colors, spacing } = useTheme();
  const tabBarInset = useTabBarInset();
  const location = useUserLocation();
  const [filter, setFilter] = useState<FeedFilter>('All');
  const [refreshing, setRefreshing] = useState(false);
  // The first read waits until the position is known or known to be missing, and for
  // `FEED_POSITION_WAIT_MS` at most. What it found is kept: a position arriving later is sent with
  // the next requests, but does not change the key, so the list stays as it is.
  const [waited, setWaited] = useState(false);
  const [started, setStarted] = useState<{ coords: GeoPoint | null } | null>(null);
  useEffect(() => {
    const timer = setTimeout(() => setWaited(true), FEED_POSITION_WAIT_MS);
    return () => clearTimeout(timer);
  }, []);
  const ready = location.status !== 'pending' || waited;
  // Settled during rendering (React's way of adjusting state to what just changed): no extra frame.
  if (ready && started === null) setStarted({ coords: location.coords });
  const feed = useFeed(filter, location.coords, started !== null, started?.coords != null);

  // A visit is recorded when the tab is shown, with the position the feed reads with; the hook
  // keeps the 30-minute rule and the 404 fallback. While it is under way the last answer stays.
  const visit = useVisitFeed();
  const { mutate: recordVisit } = visit;
  const startedCoords = started === null ? undefined : started.coords;
  useFocusEffect(
    useCallback(() => {
      if (startedCoords !== undefined) recordVisit(startedCoords);
    }, [startedCoords, recordVisit]),
  );
  const queryClient = useQueryClient();
  const lastVisit = queryClient.getQueryData<LastFeedVisit>(feedVisitKeys.last);
  const visitKnown = visit.data !== undefined || lastVisit !== undefined;
  const caption = visitKnown ? newCountCaption(visit.data ?? lastVisit?.visit ?? null) : null;
  const items = useMemo(() => feedItems(feed.data), [feed.data]);
  // At most one coat block per screen: the first new walk is it, the next ones are plain cards.
  const firstNewWalk = useMemo(() => items.find((item) => item.kind === 'NewWalk'), [items]);
  const { hasNextPage, isFetchingNextPage, isFetchNextPageError, fetchNextPage } = feed;
  // The first page on screen ends the launch timing (`[perf]` logs, see `src/lib/perf.ts`).
  const firstPageReady = feed.data !== undefined;
  useEffect(() => {
    if (firstPageReady) markLaunch('first-content');
  }, [firstPageReady]);

  // A page made only of cards this version cannot show leaves the list empty or short: read on.
  const hiddenPage = items.length === 0 && Boolean(feed.data);
  useEffect(() => {
    if (hiddenPage && hasNextPage && !isFetchingNextPage && !isFetchNextPageError) {
      void fetchNextPage();
    }
  }, [hiddenPage, hasNextPage, isFetchingNextPage, isFetchNextPageError, fetchNextPage]);

  async function refresh() {
    setRefreshing(true);
    try {
      await feed.refetch();
    } finally {
      setRefreshing(false);
    }
  }

  function loadMore() {
    if (hasNextPage && !isFetchingNextPage && !isFetchNextPageError) void fetchNextPage();
  }

  function empty() {
    if (hasNextPage) return <FeedSkeleton />;
    if (filter === 'Friends') {
      return (
        <EmptyState
          icon="group"
          title={t.feed.friendsEmptyTitle}
          message={t.feed.friendsEmptyMessage}
          action={{ label: t.feed.friendsEmptyAction, onPress: () => router.push('/friends') }}
        />
      );
    }
    return (
      <EmptyState
        icon="feed"
        title={t.feed.emptyTitle}
        message={t.feed.emptyMessage}
        action={{ label: t.feed.emptyPublish, onPress: () => router.push('/souvenirs/new') }}
        secondaryAction={{ label: t.feed.emptyFindWalk, onPress: () => router.navigate('/') }}
      />
    );
  }

  // The greeting row and the filter chips: above the loading and error states, and the first thing
  // the list scrolls.
  const header = (
    <View style={{ gap: spacing.sm }}>
      <Greeting caption={caption} />
      <FeedFilterChips value={filter} onChange={setFilter} />
    </View>
  );

  return (
    <Screen scroll={false} padded={false} edges={['top', 'left', 'right']}>
      {feed.isPending || (feed.isError && !feed.data) ? (
        // Loading and error states stay above the floating tab bar.
        <View style={{ flex: 1, paddingBottom: tabBarInset }}>
          <View style={{ paddingHorizontal: spacing.lg, paddingTop: spacing.lg }}>{header}</View>
          {feed.isPending ? (
            <FeedSkeleton />
          ) : (
            <ErrorState error={feed.error} onRetry={() => feed.refetch()} />
          )}
        </View>
      ) : (
        <FlatList<FeedItem>
          testID="feed-list"
          style={{ flex: 1 }}
          data={items}
          keyExtractor={feedItemKey}
          contentContainerStyle={{
            padding: spacing.lg,
            // The last card scrolls clear of the floating tab bar.
            paddingBottom: spacing.lg + tabBarInset,
            gap: spacing.md,
            flexGrow: 1,
          }}
          scrollIndicatorInsets={{ bottom: tabBarInset }}
          ListHeaderComponent={header}
          renderItem={({ item }) => <FeedCard item={item} coatBlock={item === firstNewWalk} />}
          onEndReached={loadMore}
          onEndReachedThreshold={0.5}
          ListEmptyComponent={empty()}
          ListFooterComponent={
            isFetchingNextPage ? (
              <ActivityIndicator
                accessibilityLabel={t.common.loading}
                color={colors.primary}
                style={{ paddingVertical: spacing.md }}
              />
            ) : isFetchNextPageError ? (
              <View style={{ gap: spacing.sm }}>
                <Text color="danger" accessibilityLiveRegion="polite">
                  {t.feed.loadMoreFailed}
                </Text>
                <Button
                  label={t.common.retry}
                  variant="tonal"
                  onPress={() => void fetchNextPage()}
                />
              </View>
            ) : items.length > 0 && !hasNextPage ? (
              // The end of the feed (charter 5.3, 6.1). No mascot: the greeting has the screen's one.
              <Text
                testID="feed-end"
                variant="caption"
                color="textMuted"
                align="center"
                style={{ paddingTop: spacing.md }}
              >
                {t.states.upToDate}
              </Text>
            ) : undefined
          }
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={refresh}
              tintColor={colors.primary}
              colors={[colors.primary]}
            />
          }
        />
      )}
    </Screen>
  );
}
