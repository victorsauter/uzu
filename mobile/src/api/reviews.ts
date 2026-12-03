import {
  skipToken,
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';

import { careChanged, useCareCandidates } from './care';
import { api, unwrap } from './client';
import { ApiError } from './errors';
import type { CareRequest, UserSummary } from './types';

/** Reviews per page of a profile's list. */
export const REVIEW_PAGE_SIZE = 20;

export const reviewKeys = {
  all: ['reviews'] as const,
  ofUser: (userId: string) => ['reviews', 'user', userId] as const,
  /** Marker: the API answered 409 `review.duplicate` for this request (see `useReviewDuplicateSeen`). */
  duplicate: (requestId: string) => ['reviews', 'duplicate', requestId] as const,
};

/**
 * The published reviews a person received (`GET /users/{id}/reviews`), newest first, an opaque
 * cursor (`next` goes back as `before`). 404 `user.not_found` for a person who is gone or hidden.
 */
export function useUserReviews(userId: string) {
  return useInfiniteQuery({
    queryKey: reviewKeys.ofUser(userId),
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam }) =>
      unwrap(
        api.GET('/api/v1/users/{id}/reviews', {
          params: { path: { id: userId }, query: { before: pageParam, limit: REVIEW_PAGE_SIZE } },
        }),
      ),
    getNextPageParam: (page) => page?.next ?? undefined,
  });
}

/**
 * `POST /care-requests/{id}/reviews { rating, text }` (201): the review stays private until both
 * parties wrote, or until the deadline (`publishedAt` null). 409 `review.duplicate` is remembered
 * for the session: an administrator may have removed my review, which `myReview` then hides, and
 * the button must not be offered again after that answer.
 */
export function useCreateCareReview(requestId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: { rating: number; text: string }) =>
      unwrap(
        api.POST('/api/v1/care-requests/{id}/reviews', {
          params: { path: { id: requestId } },
          body: { rating: body.rating, text: body.text.trim() },
        }),
      ),
    onSuccess: () => {
      careChanged(queryClient);
      void queryClient.invalidateQueries({ queryKey: reviewKeys.all });
      void queryClient.invalidateQueries({ queryKey: ['users'] });
    },
    onError: (error) => {
      if (error instanceof ApiError && error.code === 'review.duplicate') {
        queryClient.setQueryData(reviewKeys.duplicate(requestId), true);
        careChanged(queryClient);
      }
    },
  });
}

/** True once the API answered `review.duplicate` for this request during this session. */
export function useReviewDuplicateSeen(requestId: string): boolean {
  const { data } = useQuery<boolean>({
    queryKey: reviewKeys.duplicate(requestId),
    queryFn: skipToken,
    gcTime: Infinity,
  });
  return data === true;
}

/**
 * The person the review is about: the one I already reviewed (`myReview.subject`), else the
 * request's creator when I am the carer, else the accepted carer when I am the creator (read from
 * the candidates, which the request screen loads anyway). `null` while unknown.
 */
export function useReviewedPerson(
  request: Pick<CareRequest, 'id' | 'createdBy' | 'myReview' | 'reviewDeadline'>,
  meId: string | undefined,
): UserSummary | null {
  const isCreator = request.createdBy !== null && request.createdBy.id === meId;
  const needsCarer = isCreator && request.reviewDeadline !== null && request.myReview === null;
  const candidates = useCareCandidates(request.id, needsCarer);
  if (request.myReview) return request.myReview.subject;
  if (!isCreator) return request.createdBy;
  return candidates.data?.find((c) => c.application.status === 'Accepted')?.carer ?? null;
}
