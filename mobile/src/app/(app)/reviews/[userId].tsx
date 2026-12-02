import { Stack, useLocalSearchParams } from 'expo-router';
import { View } from 'react-native';

import { flattenPages } from '@/api/friends';
import { usePublicUser } from '@/api/profile';
import { useUserReviews } from '@/api/reviews';
import { useSession } from '@/auth';
import {
  Button,
  ErrorState,
  LoadingState,
  RatingSummary,
  ReviewRow,
  Screen,
  Text,
} from '@/components';
import { useGuardedRouter } from '@/lib/navigation';
import { reportHref } from '@/lib/report';
import { format, t } from '@/strings';
import { useTheme } from '@/theme';

/**
 * The published reviews a person received, newest first, with their average: author, rating, date
 * and text, each reportable except my own. Opened from the « avis » figure of a profile and from
 * the `review_published` notification (`uzu://reviews/{userId}`).
 */
export default function ReviewsScreen() {
  const { userId } = useLocalSearchParams<{ userId: string }>();
  const { spacing } = useTheme();
  const router = useGuardedRouter();
  const { user: me } = useSession();
  const reviews = useUserReviews(userId);
  const profile = usePublicUser(userId);
  const items = flattenPages(reviews.data);
  const itsMe = me?.id === userId;

  if (reviews.isPending) {
    return (
      <Screen scroll={false}>
        <LoadingState />
      </Screen>
    );
  }
  if (reviews.isError) {
    return (
      <Screen scroll={false}>
        <ErrorState
          error={reviews.error}
          notFoundTitle={t.review.notFoundTitle}
          onRetry={() => reviews.refetch()}
        />
      </Screen>
    );
  }
  const summary = profile.data?.reviews;
  return (
    <Screen edges={['left', 'right', 'bottom']}>
      <Stack.Screen options={{ title: t.review.listTitle }} />
      {summary && summary.count > 0 ? (
        <View style={{ gap: spacing.xs }}>
          {profile.data ? (
            <Text variant="heading">
              {itsMe
                ? t.review.aboutMe
                : format(t.review.aboutPerson, { name: profile.data.displayName })}
            </Text>
          ) : null}
          <RatingSummary summary={summary} />
        </View>
      ) : null}
      {items.length === 0 ? (
        <View style={{ gap: spacing.xs }}>
          <Text variant="heading">{t.review.emptyTitle}</Text>
          <Text color="textMuted">{itsMe ? t.review.emptyMine : t.review.emptyOther}</Text>
        </View>
      ) : (
        <>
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
          {reviews.hasNextPage ? (
            <Button
              label={t.review.loadMore}
              variant="secondary"
              loading={reviews.isFetchingNextPage}
              onPress={() => reviews.fetchNextPage()}
            />
          ) : null}
        </>
      )}
    </Screen>
  );
}
