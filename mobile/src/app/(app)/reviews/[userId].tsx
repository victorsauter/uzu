import { Stack, useLocalSearchParams } from 'expo-router';

import { flattenPages } from '@/api/friends';
import { usePublicUser } from '@/api/profile';
import { useUserReviews } from '@/api/reviews';
import { useSession } from '@/auth';
import {
  ListGroup,
  ListScreen,
  RatingSummary,
  ReviewRow,
  SectionHeader,
  SkeletonList,
  TextLink,
} from '@/components';
import { usePullToRefresh } from '@/lib/hooks';
import { useGuardedRouter } from '@/lib/navigation';
import { reportHref } from '@/lib/report';
import { format, t } from '@/strings';

/**
 * The published reviews a person received, newest first, with their average: author, rating, date
 * and text, each reportable except my own. Opened from the « avis » figure of a profile and from
 * the `review_published` notification (`uzu://reviews/{userId}`).
 */
export default function ReviewsScreen() {
  const { userId } = useLocalSearchParams<{ userId: string }>();
  const router = useGuardedRouter();
  const { user: me } = useSession();
  const reviews = useUserReviews(userId);
  const profile = usePublicUser(userId);
  const pull = usePullToRefresh(() => Promise.all([reviews.refetch(), profile.refetch()]));
  const items = flattenPages(reviews.data);
  const itsMe = me?.id === userId;
  const summary = profile.data?.reviews;

  const status = reviews.isPending
    ? 'loading'
    : reviews.isError
      ? 'error'
      : items.length === 0
        ? 'empty'
        : 'ready';
  return (
    <>
      <Stack.Screen options={{ title: t.review.listTitle }} />
      <ListScreen
        edges={['left', 'right', 'bottom']}
        testID="reviews"
        {...pull}
        status={status}
        loading={<SkeletonList shape="listItem" testID="reviews-skeleton" />}
        error={{
          error: reviews.error,
          notFoundTitle: t.review.notFoundTitle,
          onRetry: () => reviews.refetch(),
        }}
        empty={{
          title: t.review.emptyTitle,
          message: itsMe ? t.review.emptyMine : t.review.emptyOther,
        }}
      >
        {summary && summary.count > 0 && profile.data ? (
          <>
            <SectionHeader
              first
              title={
                itsMe
                  ? t.review.aboutMe
                  : format(t.review.aboutPerson, { name: profile.data.displayName })
              }
            />
            <RatingSummary summary={summary} />
          </>
        ) : null}
        <ListGroup>
          {items.map((review) => (
            <ReviewRow
              key={review.id}
              review={review}
              onOpenAuthor={
                review.author && review.author.id !== me?.id
                  ? () =>
                      router.push({ pathname: '/users/[id]', params: { id: review.author!.id } })
                  : undefined
              }
              onReport={
                review.author !== null && review.author.id === me?.id
                  ? undefined
                  : () =>
                      router.push(
                        reportHref(
                          'review',
                          review.id,
                          review.author?.displayName ?? t.review.reportDeletedAuthor,
                        ),
                      )
              }
            />
          ))}
        </ListGroup>
        {reviews.hasNextPage ? (
          <TextLink
            label={t.review.loadMore}
            accessibilityRole="button"
            disabled={reviews.isFetchingNextPage}
            onPress={() => reviews.fetchNextPage()}
          />
        ) : null}
      </ListScreen>
    </>
  );
}
