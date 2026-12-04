import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, FlatList, RefreshControl, View } from 'react-native';

import { feedItemKey, feedItems, useFeed } from '@/api/feed';
import type { FeedFilter, FeedItem, GeoPoint } from '@/api/types';
import {
  AgendaButton,
  Button,
  EmptyState,
  ErrorState,
  FeedCard,
  FeedFilterChips,
  Screen,
  SkeletonList,
  Text,
  useTabBarInset,
} from '@/components';
import { useUserLocation } from '@/lib/location';
import { useGuardedRouter } from '@/lib/navigation';
import { markLaunch } from '@/lib/perf';
import { t } from '@/strings';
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
 * « Fil » tab: the news around me, newest first (`GET /feed`): souvenirs, walks that were just
 * created, dogs that just arrived, birthdays. « + Souvenir » opens the composer; « Autour de moi »
 * and « Mes amis » narrow the feed (one at a time, touching the lit one again shows everything).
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
  const items = useMemo(() => feedItems(feed.data), [feed.data]);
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

  return (
    <Screen scroll={false} padded={false} edges={['top', 'left', 'right']}>
      <View style={{ paddingHorizontal: spacing.lg, paddingTop: spacing.sm, gap: spacing.sm }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
          <Text variant="title" style={{ flex: 1 }}>
            {t.feed.title}
          </Text>
          <Button
            label={t.souvenir.add}
            accessibilityLabel={t.souvenir.addA11y}
            variant="tonal"
            onPress={() => router.push('/souvenirs/new')}
          />
          <AgendaButton />
        </View>
        <FeedFilterChips value={filter} onChange={setFilter} />
      </View>
      {feed.isPending || (feed.isError && !feed.data) ? (
        // Loading and error states stay above the floating tab bar.
        <View style={{ flex: 1, paddingBottom: tabBarInset }}>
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
          renderItem={({ item }) => <FeedCard item={item} />}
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
